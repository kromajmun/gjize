// Rattrapage des photos de profil des comptes déjà présents.
// Gratuit : yt-dlp pour YouTube, API Graph de Meta pour Instagram (si
// INSTAGRAM_GRAPH_TOKEN et INSTAGRAM_BUSINESS_ID sont définis), aucun appel Claude.
// Voir src/pipeline/avatars.js.
//
// Usage : depuis server/
//   node scripts/backfill-avatars.js         → comptes jamais vérifiés
//   node scripts/backfill-avatars.js --all   → revérifie tout (photo changée)

import 'dotenv/config';
import { getSupabase } from '../src/db/supabase.js';
import { refreshAccountAvatar, instagramGraphConfigured } from '../src/pipeline/avatars.js';

const ALL = process.argv.includes('--all');
const supabase = getSupabase();
if (!supabase) {
  console.error('Supabase non configuré.');
  process.exit(1);
}

const { error: tableErr } = await supabase.from('source_accounts').select('handle').limit(1);
if (tableErr) {
  console.error(`Erreur : ${tableErr.message}\n→ Exécute d'abord le bloc « V2.8 » de supabase/schema.sql dans le SQL Editor Supabase.`);
  process.exit(1);
}

const { data, error } = await supabase
  .from('recipes')
  .select('source_platform, source_author, source_author_url')
  .in('source_platform', instagramGraphConfigured() ? ['youtube', 'instagram'] : ['youtube'])
  .not('source_author', 'is', null);
if (error) {
  console.error(error.message);
  process.exit(1);
}

const accounts = new Map();
for (const r of data) {
  accounts.set(`${r.source_platform}:${r.source_author.toLowerCase()}`, {
    platform: r.source_platform,
    handle: r.source_author,
    url: r.source_author_url,
  });
}
if (!instagramGraphConfigured()) console.log('Instagram ignoré : INSTAGRAM_GRAPH_TOKEN / INSTAGRAM_BUSINESS_ID absents.');
console.log(`${accounts.size} compte(s).`);

let found = 0;
for (const { platform, handle, url } of accounts.values()) {
  const avatar = await refreshAccountAvatar({ platform, handle, url }, { force: ALL });
  if (avatar) found++;
  console.log(`${avatar ? '✓' : '·'} ${platform} @${handle}${avatar ? '' : ' — pas de photo'}`);
}
console.log(`\nTerminé : ${found}/${accounts.size} photo(s).`);
