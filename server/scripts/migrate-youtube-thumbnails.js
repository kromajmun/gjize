// Remplace la miniature des recettes YouTube déjà importées par l'image au
// format d'origine (`oardefault`). Pour un Short, la miniature par défaut est
// une vignette 16:9 où la vidéo verticale est posée sur un fond flou.
//
// Usage : depuis server/ → `node scripts/migrate-youtube-thumbnails.js [--dry-run]`
// Le script lit server/.env (credentials Supabase) et tape la DB de prod.
// Les anciens fichiers restent dans le bucket : on ne change que thumbnail_url.

import 'dotenv/config';
import { getSupabase, uploadThumbnailFromUrl } from '../src/db/supabase.js';
import { youtubeOriginalThumbnailUrls } from '../src/pipeline/download.js';

const dryRun = process.argv.includes('--dry-run');

const supabase = getSupabase();
if (!supabase) {
  console.error('Supabase non configuré (SUPABASE_URL / SUPABASE_SERVICE_KEY manquants).');
  process.exit(1);
}

/** Identifiant de vidéo depuis une URL YouTube (shorts, watch, youtu.be, embed). */
function youtubeVideoId(url) {
  try {
    const u = new URL(url);
    if (u.hostname === 'youtu.be') return u.pathname.slice(1) || null;
    const fromQuery = u.searchParams.get('v');
    if (fromQuery) return fromQuery;
    const m = u.pathname.match(/\/(?:shorts|embed|live)\/([\w-]{6,})/);
    return m ? m[1] : null;
  } catch {
    return null;
  }
}

const { data: rows, error } = await supabase
  .from('recipes')
  .select('id, title, source_url, thumbnail_url')
  .eq('source_platform', 'youtube');

if (error) {
  console.error('Erreur récupération recettes :', error.message);
  process.exit(1);
}

console.log(`${rows.length} recette(s) YouTube${dryRun ? ' (dry run)' : ''}.`);

let migrated = 0;
let failed = 0;
let skipped = 0;

for (const row of rows) {
  const videoId = youtubeVideoId(row.source_url);
  if (!videoId) {
    failed += 1;
    console.warn(`✗ ${row.title} : identifiant vidéo introuvable dans ${row.source_url}`);
    continue;
  }
  const candidates = youtubeOriginalThumbnailUrls(videoId);

  if (dryRun) {
    let found = null;
    for (const c of candidates) {
      if ((await fetch(c, { method: 'HEAD' })).ok) { found = c; break; }
    }
    console.log(`${found ? '✓' : '–'} ${row.title}${found ? ` → ${found}` : ' : vidéo classique, inchangée'}`);
    continue;
  }

  let newUrl = null;
  for (const c of candidates) {
    newUrl = await uploadThumbnailFromUrl(row.source_url, c);
    if (newUrl) break;
  }
  if (!newUrl) {
    skipped += 1;
    console.log(`– ${row.title} : pas d'image au format d'origine (vidéo classique), inchangée.`);
    continue;
  }

  const { error: updateErr } = await supabase
    .from('recipes')
    .update({ thumbnail_url: newUrl })
    .eq('id', row.id);

  if (updateErr) {
    failed += 1;
    console.warn(`✗ ${row.title} : update DB échec : ${updateErr.message}`);
    continue;
  }

  migrated += 1;
  console.log(`✓ ${row.title}`);
}

if (!dryRun) console.log(`\nTerminé : ${migrated} migrée(s), ${skipped} inchangée(s), ${failed} échec(s).`);
