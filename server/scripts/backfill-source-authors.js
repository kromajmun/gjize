// Rattrapage de l'auteur de la source (compte Instagram, chaîne YouTube) sur les
// recettes importées avant qu'on l'enregistre. Il sert au petit lien « @compte »
// sous la photo de la fiche recette.
//
// Gratuit : juste les métadonnées yt-dlp (pas de téléchargement, pas de Claude).
// Les recettes déjà renseignées ne sont jamais modifiées. Une recette à la fois,
// avec une pause entre deux, pour ne pas se faire limiter par Instagram.
//
// Prérequis : SQL V2.7 de supabase/schema.sql exécuté (colonnes source_author*).
//
// Usage : depuis server/
//   node scripts/backfill-source-authors.js            → recettes sans auteur
//   node scripts/backfill-source-authors.js --dry-run  → affiche sans écrire en base
//   node scripts/backfill-source-authors.js --limit=5  → n'en traite que 5 (pour tester)

import 'dotenv/config';
import youtubeDlExec from 'youtube-dl-exec';
import { getCookiesPath, getSupabase } from '../src/db/supabase.js';
import { authorFromInfo } from '../src/lib/sourceAuthor.js';

const DRY_RUN = process.argv.includes('--dry-run');
const LIMIT = Number(process.argv.find((a) => a.startsWith('--limit='))?.split('=')[1]) || null;
const PAUSE_MS = 2500;

const supabase = getSupabase();
if (!supabase) {
  console.error('Supabase non configuré.');
  process.exit(1);
}

let query = supabase
  .from('recipes')
  .select('id, title, source_url, source_platform')
  .is('source_author', null)
  .in('source_platform', ['instagram', 'youtube'])
  .order('created_at', { ascending: false });
if (LIMIT) query = query.limit(LIMIT);
const { data: recipes, error } = await query;
if (error) {
  console.error('Erreur lecture recipes :', error.message);
  if (/source_author/.test(error.message)) console.error('→ Exécute d\'abord le SQL V2.7 de supabase/schema.sql.');
  process.exit(1);
}
console.log(`${recipes.length} recette(s) sans auteur${DRY_RUN ? ' (dry-run)' : ''}.`);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const cookiesByPlatform = {};
let ok = 0;
let failed = 0;

for (const [i, recipe] of recipes.entries()) {
  const platform = recipe.source_platform;
  try {
    if (!(platform in cookiesByPlatform)) {
      cookiesByPlatform[platform] = await getCookiesPath(platform).catch(() => null);
    }
    const cookies = cookiesByPlatform[platform];
    const info = await youtubeDlExec(recipe.source_url, {
      dumpSingleJson: true,
      skipDownload: true,
      noWarnings: true,
      ...(cookies ? { cookies } : {}),
    });
    const author = authorFromInfo(platform, info);
    if (!author) throw new Error('auteur introuvable dans les métadonnées');
    console.log(`[${i + 1}/${recipes.length}] ${recipe.title} → ${author.name}`);
    if (!DRY_RUN) {
      const { error: upErr } = await supabase
        .from('recipes')
        .update({ source_author: author.name.slice(0, 100), source_author_url: author.url })
        .eq('id', recipe.id)
        .is('source_author', null);
      if (upErr) throw new Error(upErr.message);
    }
    ok++;
  } catch (err) {
    failed++;
    const msg = String(err?.stderr || err?.message || err).trim().split('\n').slice(-1)[0];
    console.warn(`[${i + 1}/${recipes.length}] ${recipe.title} → échec : ${msg.slice(0, 200)}`);
  }
  if (i < recipes.length - 1) await sleep(PAUSE_MS);
}

console.log(`Terminé : ${ok} auteur(s) ${DRY_RUN ? 'trouvé(s)' : 'enregistré(s)'}, ${failed} échec(s).`);
