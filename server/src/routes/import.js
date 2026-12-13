import { Router } from 'express';
import { downloadAudio, detectPlatform } from '../pipeline/download.js';
import { transcribeAudio } from '../pipeline/transcribe.js';
import { extractRecipe, extractRecipeFromJsonLd } from '../pipeline/extract.js';
import { scrapeRecipePage } from '../pipeline/scrape.js';
import { refreshRecipeNutrition } from '../pipeline/nutrition.js';
import { refreshAccountAvatar } from '../pipeline/avatars.js';
import { saveRecipe, uploadThumbnailFromUrl, listCanonicalNames } from '../db/supabase.js';

export const importRouter = Router();

importRouter.post('/import-recipe', async (req, res) => {
  const { url, userId, notes } = req.body ?? {};

  if (!url || typeof url !== 'string') {
    return res.status(400).json({ error: 'Le champ "url" est requis (string).' });
  }

  const platform = detectPlatform(url);
  if (platform === 'unknown') {
    return res.status(400).json({ error: 'URL invalide (http/https attendu).' });
  }

  // Notes libres optionnelles, capées à 2000 caractères pour limiter le bruit
  // dans le prompt Claude. null si vide → la fonction extract n'ajoute alors
  // aucun bloc "Notes utilisateur" et le cache prompt reste hit.
  const trimmedNotes = typeof notes === 'string' ? notes.trim().slice(0, 2000) : '';
  const notesArg = trimmedNotes || null;

  let cleanup = null;
  try {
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
        transcript = await transcribeAudio(audioFiles, metadata);
        console.log(`[import] transcrit (${transcript.length} caractères)`);
      }

      console.log('[import] extraction Claude…');
      recipe = await extractRecipe(transcript, metadata, notesArg, canonicals);
    }

    console.log(
      `[import] extrait : "${recipe.title}" (${recipe.ingredients.length} ingrédients, ${recipe.steps.length} étapes)`,
    );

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
      return res.status(422).json({
        error: reason,
        transcript_excerpt: transcript ? transcript.slice(0, 200) : undefined,
      });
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
        sourceUrl: url,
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
    return res.json({
      recipe: {
        ...recipe,
        source_url: url,
        source_platform: platform,
        thumbnail_url: stableThumbnailUrl,
        // status est appliqué côté DB (défaut 'to_test'), on le renvoie pour cohérence UI.
        status: saved?.status ?? 'to_test',
        nutrition_facts: nutritionFacts,
      },
      saved_id: saved?.id ?? null,
    });
  } catch (err) {
    console.error('[import] erreur :', err);
    return res.status(500).json({ error: err.message ?? 'Erreur interne.' });
  } finally {
    if (cleanup) {
      cleanup().catch((e) => console.warn('[import] cleanup échec :', e.message));
    }
  }
});
