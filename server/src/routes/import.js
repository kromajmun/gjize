import { Router } from 'express';
import { downloadAudio, detectPlatform } from '../pipeline/download.js';
import { transcribeAudio } from '../pipeline/transcribe.js';
import { extractRecipe, extractRecipeFromJsonLd } from '../pipeline/extract.js';
import { scrapeRecipePage } from '../pipeline/scrape.js';
import { refreshRecipeNutrition } from '../pipeline/nutrition.js';
import { refreshAccountAvatar } from '../pipeline/avatars.js';
import { saveRecipe, uploadThumbnailFromUrl, listCanonicalNames, findRecipeBySourceUrl } from '../db/supabase.js';
import { sourceKey } from '../lib/sourceKey.js';

export const importRouter = Router();

// Imports en cours, par lien normalisé. Un second import du même lien lancé
// pendant le premier (double clic, retry) attend sa fin puis renvoie la
// recette créée, au lieu de créer un doublon : la vérification en base seule
// ne voit pas une recette pas encore sauvegardée.
const inFlight = new Map();

// Imports lancés par l'app, par identifiant (importId) : en cours ou terminés
// depuis peu. Si la connexion coupe (changement d'appli, écran verrouillé),
// l'app renvoie la même demande et reçoit le résultat du premier import, avec
// ou sans notes. En mémoire : perdu si le serveur redémarre.
const jobs = new Map();
const JOB_TTL_MS = 2 * 60 * 60 * 1000; // > délai de reprise côté app (1 h)

/** Lien YouTube qui démarre à `seconds` (remplace un éventuel t= existant). */
function withTimecode(url, seconds) {
  try {
    const u = new URL(url);
    u.searchParams.set('t', `${seconds}s`);
    return u.toString();
  } catch {
    return url;
  }
}

importRouter.post('/import-recipe', async (req, res) => {
  const { importId } = req.body ?? {};
  const id = typeof importId === 'string' && importId.length <= 64 ? importId : null;

  let job = id ? jobs.get(id) : null;
  if (job) {
    console.log('[import] reprise d\'un import déjà lancé');
  } else {
    job = runImport(req.body ?? {});
    if (id) {
      jobs.set(id, job);
      const forget = () => setTimeout(() => jobs.delete(id), JOB_TTL_MS).unref();
      job.then(forget, forget);
    }
  }

  const { status, body } = await job;
  return res.status(status).json(body);
});

/** Import complet. Renvoie la réponse HTTP à envoyer : { status, body }. */
async function runImport({ url, userId, notes }) {
  if (!url || typeof url !== 'string') {
    return { status: 400, body: { error: 'Le champ "url" est requis (string).' } };
  }

  const platform = detectPlatform(url);
  if (platform === 'unknown') {
    return { status: 400, body: { error: 'URL invalide (http/https attendu).' } };
  }

  // Notes libres optionnelles, capées à 2000 caractères pour limiter le bruit
  // dans le prompt Claude. null si vide → la fonction extract n'ajoute alors
  // aucun bloc "Notes utilisateur" et le cache prompt reste hit.
  const trimmedNotes = typeof notes === 'string' ? notes.trim().slice(0, 2000) : '';
  const notesArg = trimmedNotes || null;

  const key = sourceKey(url)?.key;
  let release = null;
  if (key) {
    while (inFlight.has(key)) {
      console.log('[import] même lien déjà en cours d\'import — on attend sa fin');
      await inFlight.get(key);
    }
    // Pas d'await entre la fin de l'attente et l'enregistrement : aucun
    // autre import du même lien ne peut se glisser entre les deux.
    inFlight.set(key, new Promise((resolve) => (release = resolve)));
  }

  let cleanup = null;
  try {
    // Lien déjà importé (même sous une autre forme) : on renvoie la recette
    // existante plutôt que d'en créer un doublon et de repayer Whisper / Claude.
    // Sauf avec des notes : elles servent notamment à importer une autre recette
    // d'une vidéo qui en contient plusieurs.
    // Best-effort : si la recherche échoue, on importe normalement.
    try {
      const existing = notesArg ? null : await findRecipeBySourceUrl(url);
      if (existing) {
        console.log(`[import] déjà importée : "${existing.title}" (${existing.id}) — pas de nouvel import`);
        return { status: 200, body: { recipe: existing, saved_id: existing.id, already_imported: true } };
      }
    } catch (e) {
      console.warn(`[import] recherche de doublon échouée : ${e.message}`);
    }

    let recipe;
    let metadata;
    let transcript = null;
    let noAudio = false;

    // Charger le catalogue existant pour guider Claude sur les canonical_name.
    // Best-effort : si ça échoue, on continue sans (liste vide → pas de hint).
    let canonicals = [];
    try {
      canonicals = await listCanonicalNames();
    } catch (e) {
      console.warn(`[import] listCanonicalNames échoué : ${e.message}`);
    }

    if (platform === 'web') {
      console.log('[import] web — scraping JSON-LD…');
      const scraped = await scrapeRecipePage(url);
      metadata = scraped.metadata;
      console.log(
        `[import] JSON-LD : "${scraped.recipe.title}" (${scraped.recipe.ingredients.length} ingrédients bruts, ${scraped.recipe.steps.length} étapes)`,
      );
      console.log('[import] normalisation Claude…');
      recipe = await extractRecipeFromJsonLd(scraped.recipe, metadata, notesArg, canonicals);
    } else {
      console.log(`[import] ${platform} — téléchargement audio…`);
      const downloadResult = await downloadAudio(url);
      cleanup = downloadResult.cleanup;
      const { audioFiles } = downloadResult;
      metadata = downloadResult.metadata;
      noAudio = downloadResult.noAudio;

      if (noAudio) {
        // Média sans piste audio (photo, carrousel, vidéo muette) : pas de
        // Whisper à appeler, mais la légende Instagram porte souvent la
        // recette complète. On enchaîne sur la description seule.
        console.log('[import] aucune piste audio — extraction depuis la description seule');
      } else {
        console.log(`[import] téléchargé (${audioFiles.length} chunk${audioFiles.length > 1 ? 's' : ''})`);
        console.log('[import] transcription Whisper…');
        transcript = await transcribeAudio(audioFiles);
        console.log(`[import] transcrit (${transcript.length} caractères)`);
      }

      console.log('[import] extraction Claude…');
      recipe = await extractRecipe(transcript, metadata, notesArg, canonicals);
    }

    console.log(
      `[import] extrait : "${recipe.title}" (${recipe.ingredients.length} ingrédients, ${recipe.steps.length} étapes)`,
    );

    // Une recette choisie parmi plusieurs d'une vidéo YouTube : le lien source
    // pointe sur son chapitre (« Voir la source » ouvre au bon moment).
    // On n'accepte qu'un début de chapitre réel, et seulement avec des notes.
    let sourceUrl = url;
    const chapterStart = recipe.source_chapter_start;
    if (
      platform === 'youtube' &&
      notesArg &&
      Number.isInteger(chapterStart) &&
      chapterStart > 0 &&
      metadata.chapters?.some((c) => c.start === chapterStart)
    ) {
      sourceUrl = withTimecode(url, chapterStart);
      console.log(`[import] recette au chapitre ${chapterStart} s → ${sourceUrl}`);
    }

    if (!recipe.isRecipe) {
      // Cas typique : recette écrite à l'écran sur fond de musique, légende
      // faite de hashtags. On ne lit pas les images : seules les notes peuvent
      // sauver l'import.
      let reason = notesArg
        ? "Pas de recette trouvée, même avec tes notes. Recopie-y les ingrédients (avec les quantités) et les étapes pour l'importer."
        : "Pas de recette trouvée dans ce qui est dit dans la vidéo ni dans sa description. Si la recette est écrite à l'écran, recopie les ingrédients et les étapes dans les notes pour l'importer quand même.";
      if (platform === 'web') {
        reason = 'La page ne semble pas contenir une recette de cuisine.';
      } else if (noAudio) {
        reason =
          "Ce média n'a pas de piste audio (photo, carrousel ou vidéo muette) et sa description ne contient pas de recette exploitable. Ajoute la recette dans les notes pour l'importer quand même.";
      }
      return {
        status: 422,
        body: {
          error: reason,
          transcript_excerpt: transcript ? transcript.slice(0, 200) : undefined,
        },
      };
    }

    const thumbnailCandidates = metadata.thumbnailUrls?.length
      ? metadata.thumbnailUrls
      : [metadata.thumbnailUrl].filter(Boolean);
    let stableThumbnailUrl = metadata.thumbnailUrl ?? thumbnailCandidates[0] ?? null;
    for (const candidate of thumbnailCandidates) {
      console.log('[import] upload thumbnail dans Supabase Storage…');
      const stored = await uploadThumbnailFromUrl(url, candidate);
      if (stored) {
        stableThumbnailUrl = stored;
        console.log('[import] thumbnail uploadée');
        break;
      }
    }
    if (thumbnailCandidates.length && !stableThumbnailUrl?.includes('/storage/v1/')) {
      console.warn('[import] thumbnail non uploadée, fallback sur URL CDN d\'origine');
    }

    let saved = null;
    try {
      saved = await saveRecipe({
        userId,
        sourceUrl,
        sourcePlatform: platform,
        recipe: { ...recipe, thumbnailUrl: stableThumbnailUrl, sourceAuthor: metadata.author ?? null },
        transcript,
      });
      if (saved) console.log(`[import] sauvegardé en DB : ${saved.id}`);
      // Photo du compte (YouTube, ou Instagram si l'API Graph est configurée), en arrière-plan : n'allonge pas l'import.
      if (saved && metadata.author?.name) {
        refreshAccountAvatar({ platform, handle: metadata.author.name, url: metadata.author.url });
      }
      else console.log('[import] DB désactivée — recette renvoyée sans sauvegarde');
    } catch (dbErr) {
      console.warn(`[import] sauvegarde DB échouée (recette renvoyée quand même) : ${dbErr.message}`);
    }

    // Valeurs nutritionnelles : best-effort, un échec ne bloque pas l'import
    // (rattrapable avec POST /recipes/:id/nutrition).
    let nutritionFacts = null;
    if (saved) {
      try {
        console.log('[import] valeurs nutritionnelles (CIQUAL)…');
        nutritionFacts = await refreshRecipeNutrition(saved);
        if (nutritionFacts) {
          console.log(
            `[import] ${nutritionFacts.per_serving.kcal} kcal / portion, Nutri-Score ${nutritionFacts.nutriscore?.grade ?? '—'}`,
          );
        }
      } catch (nutErr) {
        console.warn(`[import] valeurs nutritionnelles échouées : ${nutErr.message}`);
      }
    }

    console.log('[import] terminé ✓');
    return {
      status: 200,
      body: {
        recipe: {
          ...recipe,
          source_url: sourceUrl,
          source_platform: platform,
          thumbnail_url: stableThumbnailUrl,
          // status est appliqué côté DB (défaut 'to_test'), on le renvoie pour cohérence UI.
          status: saved?.status ?? 'to_test',
          nutrition_facts: nutritionFacts,
        },
        saved_id: saved?.id ?? null,
      },
    };
  } catch (err) {
    console.error('[import] erreur :', err);
    return { status: 500, body: { error: err.message ?? 'Erreur interne.' } };
  } finally {
    // Libéré à la fin réelle du traitement, pas à la fermeture de la connexion :
    // si le client coupe (écran verrouillé, réseau, refresh), l'import continue
    // côté serveur et un second essai doit encore l'attendre.
    if (release) {
      inFlight.delete(key);
      release();
    }
    if (cleanup) {
      cleanup().catch((e) => console.warn('[import] cleanup échec :', e.message));
    }
  }
}
