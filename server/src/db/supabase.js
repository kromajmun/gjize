import { createClient } from '@supabase/supabase-js';
import WebSocket from 'ws';
import crypto from 'node:crypto';
import { writeFile, readFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { config } from '../config.js';
import { sourceKey } from '../lib/sourceKey.js';
import { DIETS, SEASONS, profileFromGrade, sanitizeTags } from '../pipeline/tags.js';
import { sanitizeTimes } from '../pipeline/times.js';
import { validAisle } from '../catalog/aisles.js';
import {
  GROUP_ID_PREFIX,
  groupByKey,
  groupOf,
  isHiddenIngredient,
  normalizeName,
} from '../catalog/ingredientGroups.js';

const THUMBNAIL_BUCKET = 'thumbnails';
const SECRETS_BUCKET = 'secrets';
const COOKIES_CACHE_TTL_MS = 60_000; // 1 min — assez court pour que la rotation soit prise en compte rapidement
const COOKIES_OBJECT_BY_PLATFORM = {
  instagram: 'instagram_cookies.txt',
  youtube: 'youtube_cookies.txt',
};

const EXTENSION_BY_MIME = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

// Cookie de session sans lequel le fichier ne vaut rien : sert de garde-fou
// avant de renvoyer dans Storage un fichier réécrit par yt-dlp.
const SESSION_COOKIES_BY_PLATFORM = {
  instagram: ['sessionid'],
  youtube: ['SID', '__Secure-1PSID', '__Secure-3PSID'],
};

// Cache par plateforme : on retient le dernier chemin local + un timestamp.
// `localPath: null` mis en cache aussi → évite de re-tenter Storage en boucle si
// le fichier n'existe pas (cas YouTube quand l'utilisateur n'a pas de cookies).
// `baseText` = contenu Storage dont dérive le fichier local. yt-dlp réécrit le
// fichier local avec les cookies renouvelés par la plateforme : tant que Storage
// n'a pas bougé, le fichier local est donc plus frais que Storage.
const cookiesCache = {
  instagram: { fetchedAt: 0, localPath: null, baseText: null },
  youtube: { fetchedAt: 0, localPath: null, baseText: null },
};

let client = null;

export function getSupabase() {
  if (!config.supabase.enabled) return null;
  if (!client) {
    client = createClient(config.supabase.url, config.supabase.serviceKey, {
      auth: { persistSession: false },
      // Node 20 n'a pas de WebSocket natif (arrivé en Node 22).
      // Supabase v2.45+ exige un transport explicite, sinon le module realtime
      // throw au chargement du client — même si on ne l'utilise pas.
      realtime: { transport: WebSocket },
    });
  }
  return client;
}

/**
 * Normalise un canonical_name : trim, lowercase, espaces multiples → simple.
 * On garde les accents (différencier "epinard" et "épinard" est trop fragile).
 */
function normalizeCanonical(raw) {
  return String(raw ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
}

/**
 * Capitalise la première lettre pour l'affichage UI ("courgette" → "Courgette").
 */
function toDisplayName(canonical) {
  if (!canonical) return '';
  return canonical.charAt(0).toUpperCase() + canonical.slice(1);
}

/**
 * Upsert d'un ingrédient dans le catalogue. Renvoie l'id existant ou nouveau.
 * Utilise une transaction logique : SELECT puis INSERT si manquant.
 */
async function upsertIngredient(supabase, canonicalRaw) {
  const canonical = normalizeCanonical(canonicalRaw);
  if (!canonical) return null;

  const { data: existing, error: selErr } = await supabase
    .from('ingredients')
    .select('id')
    .eq('canonical_name', canonical)
    .maybeSingle();

  if (selErr) throw new Error(`Erreur ingredients select : ${selErr.message}`);
  if (existing) return existing.id;

  const { data: inserted, error: insErr } = await supabase
    .from('ingredients')
    .insert({ canonical_name: canonical, display_name: toDisplayName(canonical) })
    .select('id')
    .single();

  // Race condition possible si 2 imports concurrents : on retombe sur SELECT.
  if (insErr) {
    if (insErr.code === '23505') {
      const { data: retry } = await supabase
        .from('ingredients')
        .select('id')
        .eq('canonical_name', canonical)
        .single();
      return retry?.id ?? null;
    }
    throw new Error(`Erreur ingredients insert : ${insErr.message}`);
  }
  return inserted.id;
}

/**
 * Lie un tableau d'ingrédients (issu de l'extraction Claude) à une recette.
 * Pour chaque ingrédient : upsert dans `ingredients` + insert dans `recipe_ingredients`.
 */
async function linkRecipeIngredients(supabase, recipeId, ingredients) {
  const rows = [];
  for (let i = 0; i < ingredients.length; i++) {
    const ing = ingredients[i];
    const ingredientId = await upsertIngredient(supabase, ing.canonical_name ?? ing.name);
    if (!ingredientId) continue;
    rows.push({
      recipe_id: recipeId,
      ingredient_id: ingredientId,
      raw_name: ing.name ?? null,
      quantity: typeof ing.quantity === 'number' ? ing.quantity : null,
      unit: ing.unit ?? null,
      position: i,
    });
  }
  if (rows.length === 0) return;
  const { error } = await supabase.from('recipe_ingredients').insert(rows);
  if (error) throw new Error(`Erreur recipe_ingredients insert : ${error.message}`);
}

/**
 * Sauvegarde une recette dans Supabase. No-op si Supabase n'est pas configuré.
 * Renvoie la ligne insérée, ou null si DB désactivée.
 *
 * Alimente aussi le catalogue normalisé (ingredients + recipe_ingredients) pour
 * la recherche par ingrédient. Le jsonb `ingredients` reste source de vérité
 * pour l'affichage de la fiche.
 */
export async function saveRecipe({ userId, sourceUrl, sourcePlatform, recipe, transcript }) {
  const supabase = getSupabase();
  if (!supabase) return null;

  const row = {
    user_id: userId ?? null,
    source_url: sourceUrl,
    source_platform: sourcePlatform,
    title: recipe.title,
    meal_type: recipe.meal_type ?? 'plat',
    ...sanitizeTags(recipe),
    servings: Number.isInteger(recipe.servings) && recipe.servings > 0 && recipe.servings <= 100 ? recipe.servings : null,
    ...sanitizeTimes(recipe),
    ingredients: recipe.ingredients,
    steps: recipe.steps,
    thumbnail_url: recipe.thumbnailUrl ?? null,
    raw_transcript: transcript,
    // status omis volontairement → la DB applique le défaut 'to_test'.
  };
  const author = recipe.sourceAuthor;
  if (author?.name) {
    row.source_author = String(author.name).slice(0, 100);
    row.source_author_url = author.url ?? null;
  }

  let { data, error } = await supabase.from('recipes').insert(row).select().single();
  // Colonnes auteur pas encore créées (SQL V2.7 non exécuté) : on enregistre
  // la recette sans elles plutôt que de perdre l'import.
  if (error && 'source_author' in row && /source_author/.test(error.message)) {
    console.warn('[saveRecipe] colonnes source_author absentes — exécuter le SQL V2.7 de schema.sql');
    delete row.source_author;
    delete row.source_author_url;
    ({ data, error } = await supabase.from('recipes').insert(row).select().single());
  }

  if (error) throw new Error(`Erreur Supabase : ${error.message}`);

  // Catalogue normalisé : best-effort. En cas d'échec, la recette reste créée
  // (le jsonb sur `recipes` couvre l'affichage), seule la recherche dégrade.
  try {
    await linkRecipeIngredients(supabase, data.id, recipe.ingredients ?? []);
  } catch (linkErr) {
    console.warn(`[saveRecipe] catalogue ingrédients : ${linkErr.message}`);
  }

  return data;
}

/**
 * Liste les recettes (V1 : toutes, ordre antéchronologique).
 * Le payload exclut volontairement raw_transcript pour rester léger côté liste.
 */
// Colonnes renvoyées par les listes (sans transcript ni étapes, pour rester léger).
const RECIPE_SUMMARY_COLUMNS =
  'id, title, source_url, source_platform, thumbnail_url, prep_time_minutes, cook_time_minutes, rest_time_minutes, times_estimated, servings, meal_type, status, is_favorite, seasons, diets, nutrition, source_author, source_author_url, created_at, ' +
  // Seule la lettre du Nutri-Score, pas le détail nutritionnel (trop lourd pour une liste).
  'nutriscore_grade:nutrition_facts->nutriscore->>grade, ' +
  'kcal_per_serving:nutrition_facts->per_serving->kcal';

export async function listRecipes({ limit = 1000 } = {}) {
  const supabase = getSupabase();
  if (!supabase) return [];

  const { data, error } = await supabase
    .from('recipes')
    .select(`${RECIPE_SUMMARY_COLUMNS}, ingredients`)
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error) throw new Error(`Erreur Supabase : ${error.message}`);
  const avatars = await listAccountAvatars();
  // La recherche texte de l'app porte aussi sur les ingrédients : on n'envoie
  // que leurs noms (affiché + générique), pas les quantités.
  return (data ?? []).map(({ ingredients, ...recipe }) => {
    const names = new Set();
    for (const ing of ingredients ?? []) {
      if (ing?.name) names.add(ing.name);
      if (ing?.canonical_name) names.add(ing.canonical_name);
    }
    const avatarKey = recipe.source_author ? `${recipe.source_platform}:${recipe.source_author.toLowerCase()}` : null;
    return {
      ...recipe,
      ingredient_names: [...names],
      ingredient_count: (ingredients ?? []).filter((ing) => ing?.name).length,
      source_author_avatar_url: (avatarKey && avatars.get(avatarKey)) || null,
    };
  });
}

// --- Photos de profil des comptes sources (table source_accounts) ----------

/** Carte « plateforme:pseudo » → URL de la photo. Vide si la table n'existe pas encore. */
export async function listAccountAvatars() {
  const supabase = getSupabase();
  if (!supabase) return new Map();
  const { data, error } = await supabase.from('source_accounts').select('platform, handle, avatar_url').not('avatar_url', 'is', null);
  if (error) {
    if (!/source_accounts/.test(error.message)) console.warn(`[avatars] ${error.message}`);
    return new Map();
  }
  return new Map(data.map((r) => [`${r.platform}:${r.handle}`, r.avatar_url]));
}

/** Ligne d'un compte déjà vérifié, ou null. */
export async function getAccountAvatar(platform, handle) {
  const supabase = getSupabase();
  if (!supabase) return null;
  const { data, error } = await supabase
    .from('source_accounts')
    .select('avatar_url, checked_at')
    .eq('platform', platform)
    .eq('handle', handle)
    .maybeSingle();
  if (error) throw new Error(`Erreur Supabase : ${error.message}`);
  return data;
}

export async function saveAccountAvatar(platform, handle, avatarUrl) {
  const supabase = getSupabase();
  if (!supabase) return;
  const { error } = await supabase
    .from('source_accounts')
    .upsert({ platform, handle, avatar_url: avatarUrl, checked_at: new Date().toISOString() });
  if (error) throw new Error(`Erreur Supabase : ${error.message}`);
}

/**
 * Récupère une recette par ID, avec ingrédients (jointure recipe_ingredients +
 * ingredients pour avoir les ingredient_id navigables) et étapes complets.
 *
 * Si la recette n'a pas encore été migrée vers le catalogue normalisé, le tableau
 * recipe_ingredients sera vide et l'app retombera sur le jsonb `ingredients`.
 */
export async function getRecipeById(id) {
  const supabase = getSupabase();
  if (!supabase) return null;

  const { data, error } = await supabase
    .from('recipes')
    .select(
      `*,
       recipe_ingredients (
         id, ingredient_id, raw_name, quantity, unit, position,
         ingredients ( id, canonical_name, display_name )
       )`,
    )
    .eq('id', id)
    .maybeSingle();

  if (error) throw new Error(`Erreur Supabase : ${error.message}`);
  if (data?.recipe_ingredients) {
    data.recipe_ingredients.sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
  }
  return data;
}

/**
 * Recette déjà importée depuis ce lien (variantes du même lien comprises),
 * ou null. Sert à ne pas réimporter — ni repayer Whisper / Claude.
 */
export async function findRecipeBySourceUrl(url) {
  const supabase = getSupabase();
  const target = sourceKey(url);
  if (!supabase || !target) return null;

  const { data, error } = await supabase
    .from('recipes')
    .select('id, source_url, created_at')
    .ilike('source_url', `%${target.needle.replace(/[%_]/g, '\\$&')}%`)
    .order('created_at', { ascending: true })
    .limit(20);
  if (error) throw new Error(`Erreur Supabase : ${error.message}`);

  const match = (data ?? []).find((r) => sourceKey(r.source_url)?.key === target.key);
  return match ? getRecipeById(match.id) : null;
}

/** Supprime une recette par ID. */
export async function deleteRecipe(id) {
  const supabase = getSupabase();
  if (!supabase) return false;

  const { error } = await supabase.from('recipes').delete().eq('id', id);
  if (error) throw new Error(`Erreur Supabase : ${error.message}`);
  return true;
}

/**
 * Télécharge le fichier de cookies (Netscape) d'une plateforme depuis le bucket
 * privé `secrets` et l'écrit dans /tmp/. Renvoie le chemin local, ou null si le
 * fichier n'existe pas dans Storage (cookies optionnels selon les plateformes).
 *
 * Cache TTL court (60s) par plateforme pour éviter de retélécharger à chaque
 * appel — la rotation est donc prise en compte au pire après 1 min.
 *
 * Pour rotater : remplace le fichier dans Supabase Dashboard > Storage >
 * secrets > {platform}_cookies.txt (drag-and-drop / Replace).
 */
export async function getCookiesPath(platform) {
  const objectName = COOKIES_OBJECT_BY_PLATFORM[platform];
  if (!objectName) return null;

  const supabase = getSupabase();
  if (!supabase) return null;

  const cache = cookiesCache[platform];
  const now = Date.now();
  if (now - cache.fetchedAt < COOKIES_CACHE_TTL_MS) {
    return cache.localPath; // peut être null (absent confirmé) → pas de retry tant que TTL non expiré
  }

  const { data, error } = await supabase.storage.from(SECRETS_BUCKET).download(objectName);

  if (error) {
    // 404 attendu si le fichier n'a jamais été uploadé.
    console.warn(`[cookies:${platform}] indisponibles dans Storage : ${error.message}`);
    cookiesCache[platform] = { fetchedAt: now, localPath: null, baseText: null };
    return null;
  }

  const text = await data.text();

  // Storage n'a pas bougé depuis notre dernière lecture : le fichier local
  // (éventuellement rafraîchi par yt-dlp) est au moins aussi frais → on le garde.
  if (cache.localPath && text === cache.baseText) {
    cookiesCache[platform] = { ...cache, fetchedAt: now };
    return cache.localPath;
  }

  const dir = path.join(tmpdir(), 'gjize-secrets');
  await mkdir(dir, { recursive: true });
  const localPath = path.join(dir, objectName);
  await writeFile(localPath, text, 'utf8');

  cookiesCache[platform] = { fetchedAt: now, localPath, baseText: text };
  return localPath;
}

/** Force le prochain getCookiesPath(platform) à retélécharger depuis Storage. */
export function invalidateCookiesCache(platform) {
  if (cookiesCache[platform]) {
    cookiesCache[platform] = { fetchedAt: 0, localPath: null, baseText: null };
  }
}

/** Le fichier ressemble-t-il à un jar Netscape contenant une session ? */
function looksLikeValidCookieJar(platform, text) {
  if (!/^# (Netscape )?HTTP Cookie File/m.test(text)) return false;
  const names = new Set(
    text
      .split('\n')
      .filter((line) => line && (!line.startsWith('#') || line.startsWith('#HttpOnly_')))
      .map((line) => line.split('\t')[5])
      .filter(Boolean),
  );
  const required = SESSION_COOKIES_BY_PLATFORM[platform] ?? [];
  return required.length === 0 || required.some((name) => names.has(name));
}

/**
 * Renvoie dans Storage les cookies que yt-dlp a réécrits localement.
 *
 * Pourquoi : YouTube et Instagram renouvellent certains cookies de session au
 * fil des requêtes. yt-dlp enregistre ces nouvelles valeurs dans le fichier
 * local, mais sans ce renvoi elles étaient perdues à la rotation du cache —
 * et la session finissait par être invalidée côté plateforme.
 *
 * À n'appeler qu'après un import RÉUSSI : un fichier réécrit après un échec
 * d'auth peut contenir une session morte qu'on ne veut pas propager.
 *
 * Ne remplace jamais un fichier que l'utilisateur vient d'uploader à la main :
 * si Storage a changé depuis notre lecture, on s'abstient.
 */
export async function persistRefreshedCookies(platform) {
  const objectName = COOKIES_OBJECT_BY_PLATFORM[platform];
  const cache = cookiesCache[platform];
  const supabase = getSupabase();
  if (!objectName || !cache?.localPath || cache.baseText == null || !supabase) return;

  const localText = await readFile(cache.localPath, 'utf8');
  if (localText === cache.baseText) return; // rien de renouvelé

  if (!looksLikeValidCookieJar(platform, localText)) {
    console.warn(`[cookies:${platform}] fichier réécrit par yt-dlp suspect (session absente) — non renvoyé`);
    return;
  }

  const { data, error: readError } = await supabase.storage.from(SECRETS_BUCKET).download(objectName);
  if (readError) {
    console.warn(`[cookies:${platform}] relecture Storage impossible, renvoi annulé : ${readError.message}`);
    return;
  }
  if ((await data.text()) !== cache.baseText) {
    console.log(`[cookies:${platform}] Storage modifié entre-temps (upload manuel ?) — renvoi annulé`);
    return;
  }

  const { error } = await supabase.storage
    .from(SECRETS_BUCKET)
    .upload(objectName, localText, { upsert: true, contentType: 'text/plain' });
  if (error) {
    console.warn(`[cookies:${platform}] renvoi dans Storage échoué : ${error.message}`);
    return;
  }

  cookiesCache[platform] = { ...cookiesCache[platform], baseText: localText };
  console.log(`[cookies:${platform}] cookies renouvelés renvoyés dans Storage`);
}

/**
 * Renvoie la liste des canonical_name existants (triés, déduplés).
 * Utilisé pour injecter le catalogue dans le prompt Claude et éviter les doublons.
 */
export async function listCanonicalNames() {
  const supabase = getSupabase();
  if (!supabase) return [];

  const { data, error } = await supabase
    .from('ingredients')
    .select('canonical_name')
    .order('canonical_name', { ascending: true });

  if (error) {
    console.warn(`[listCanonicalNames] ${error.message}`);
    return [];
  }
  return (data ?? []).map((r) => r.canonical_name);
}

/**
 * Liste les ingrédients pour la page « Ingrédients » : variantes regroupées
 * (« Chocolat noir » → Chocolat, id `g-<clé>`), ingrédients sans intérêt pour
 * la recherche masqués (eau, sel…), avec le nombre de recettes distinctes.
 * Si `query` est fourni, filtre par sous-chaîne (sans accents) sur le nom
 * affiché ou sur le nom d'un des ingrédients regroupés.
 */
export async function listIngredients({ query } = {}) {
  const supabase = getSupabase();
  if (!supabase) return [];

  const { data, error } = await supabase
    .from('ingredients')
    .select('id, canonical_name, display_name, recipe_ingredients(recipe_id)')
    .order('canonical_name', { ascending: true });
  if (error) throw new Error(`Erreur Supabase : ${error.message}`);

  const entries = new Map();
  for (const row of data ?? []) {
    const recipeIds = (row.recipe_ingredients ?? []).map((ri) => ri.recipe_id);
    if (recipeIds.length === 0) continue; // on n'expose que ceux liés à au moins 1 recette
    if (isHiddenIngredient(row.canonical_name)) continue;

    const group = groupOf(row.canonical_name);
    const id = group ? `${GROUP_ID_PREFIX}${group.key}` : row.id;
    let entry = entries.get(id);
    if (!entry) {
      entry = {
        id,
        canonical_name: group ? group.canonical : row.canonical_name,
        display_name: group ? group.label : row.display_name,
        members: [],
        recipeIds: new Set(),
      };
      entries.set(id, entry);
    }
    entry.members.push(row.display_name);
    recipeIds.forEach((r) => entry.recipeIds.add(r));
  }

  const q = normalizeName(query);
  return [...entries.values()]
    .filter(
      (e) =>
        !q ||
        normalizeName(e.display_name).includes(q) ||
        e.members.some((m) => normalizeName(m).includes(q)),
    )
    .map((e) => ({
      id: e.id,
      canonical_name: e.canonical_name,
      display_name: e.display_name,
      recipe_count: e.recipeIds.size,
      // Ingrédients regroupés sous cette entrée (un seul s'il n'y a pas de groupe).
      members: e.members,
    }))
    .sort((a, b) => normalizeName(a.display_name).localeCompare(normalizeName(b.display_name)));
}

/**
 * Entrée de la page Ingrédients à partir de son id : groupe (`g-<clé>`) ou
 * ingrédient seul (uuid). Renvoie { ingredient, ingredientIds } ou null.
 */
export async function resolveIngredientEntry(id) {
  const supabase = getSupabase();
  if (!supabase) return null;

  if (id.startsWith(GROUP_ID_PREFIX)) {
    const group = groupByKey(id.slice(GROUP_ID_PREFIX.length));
    if (!group) return null;
    const { data, error } = await supabase.from('ingredients').select('id, canonical_name');
    if (error) throw new Error(`Erreur Supabase : ${error.message}`);
    const ingredientIds = (data ?? [])
      .filter((r) => groupOf(r.canonical_name)?.key === group.key)
      .map((r) => r.id);
    return {
      ingredient: { id, canonical_name: group.canonical, display_name: group.label },
      ingredientIds,
    };
  }

  const ingredient = await getIngredientById(id);
  return ingredient ? { ingredient, ingredientIds: [ingredient.id] } : null;
}

/** Détail d'un ingrédient. */
export async function getIngredientById(id) {
  const supabase = getSupabase();
  if (!supabase) return null;

  const { data, error } = await supabase
    .from('ingredients')
    .select('id, canonical_name, display_name')
    .eq('id', id)
    .maybeSingle();

  if (error) throw new Error(`Erreur Supabase : ${error.message}`);
  return data;
}

/**
 * Liste les recettes utilisant un ingrédient (ou l'un des ingrédients d'un
 * groupe), mêmes colonnes que listRecipes.
 */
export async function listRecipesByIngredient(ingredientIds, { limit = 200 } = {}) {
  const ids = Array.isArray(ingredientIds) ? ingredientIds : [ingredientIds];
  if (ids.length === 0) return [];
  const supabase = getSupabase();
  if (!supabase) return [];

  const { data, error } = await supabase
    .from('recipe_ingredients')
    .select(
      `recipes(${RECIPE_SUMMARY_COLUMNS})`,
    )
    .in('ingredient_id', ids)
    .limit(limit);

  if (error) throw new Error(`Erreur Supabase : ${error.message}`);

  // Dédupliquer si une recette utilise plusieurs fois le même ingrédient.
  const seen = new Set();
  const out = [];
  for (const row of data ?? []) {
    const r = row.recipes;
    if (!r || seen.has(r.id)) continue;
    seen.add(r.id);
    out.push(r);
  }
  out.sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
  return out;
}

/**
 * « Avec ce que j'ai dans le frigo » : recettes triées par pourcentage de
 * correspondance avec les entrées cochées (ids de la page Ingrédients : groupe
 * `g-<clé>` ou uuid).
 *
 * Correspondance = entrées de la recette que j'ai / entrées de la recette.
 * Les ingrédients masqués (sel, huile, eau…) ne comptent pas : on les a
 * toujours sous la main. Les recettes rejetées sont exclues.
 */
export async function matchRecipesByIngredients(entryIds, { limit = 100 } = {}) {
  const selected = new Set(entryIds);
  if (selected.size === 0) return [];
  const supabase = getSupabase();
  if (!supabase) return [];

  // Même lecture que listIngredients (passe par `ingredients`, < 1000 lignes).
  const { data, error } = await supabase
    .from('ingredients')
    .select('id, canonical_name, display_name, recipe_ingredients(recipe_id)');
  if (error) throw new Error(`Erreur Supabase : ${error.message}`);

  // recipe_id → Map(entryId → nom affiché)
  const byRecipe = new Map();
  for (const row of data ?? []) {
    if (isHiddenIngredient(row.canonical_name)) continue;
    const group = groupOf(row.canonical_name);
    const entryId = group ? `${GROUP_ID_PREFIX}${group.key}` : row.id;
    const label = group ? group.label : row.display_name;
    for (const { recipe_id } of row.recipe_ingredients ?? []) {
      let entries = byRecipe.get(recipe_id);
      if (!entries) byRecipe.set(recipe_id, (entries = new Map()));
      entries.set(entryId, label);
    }
  }

  const scored = [];
  for (const [recipeId, entries] of byRecipe) {
    const matched = [];
    const missing = [];
    for (const [entryId, label] of entries) (selected.has(entryId) ? matched : missing).push(label);
    if (matched.length === 0) continue;
    scored.push({
      recipeId,
      matched,
      missing,
      match_percent: Math.round((matched.length / entries.size) * 100),
    });
  }
  if (scored.length === 0) return [];

  const { data: recipes, error: recipesError } = await supabase
    .from('recipes')
    .select(RECIPE_SUMMARY_COLUMNS)
    .in('id', scored.map((s) => s.recipeId))
    .neq('status', 'rejected');
  if (recipesError) throw new Error(`Erreur Supabase : ${recipesError.message}`);
  const recipesById = new Map((recipes ?? []).map((r) => [r.id, r]));

  return scored
    .filter((s) => recipesById.has(s.recipeId))
    .sort(
      (a, b) =>
        b.match_percent - a.match_percent ||
        b.matched.length - a.matched.length ||
        a.missing.length - b.missing.length,
    )
    .slice(0, limit)
    .map(({ recipeId, matched, missing, match_percent }) => ({
      recipe: recipesById.get(recipeId),
      match_percent,
      matched,
      missing,
    }));
}

const ALLOWED_STATUS = new Set(['to_test', 'planned', 'validated', 'rejected']);
const ALLOWED_MEAL_TYPE = new Set(['plat', 'dessert', 'sauce', 'boisson']);

/**
 * Met à jour partiellement une recette (status, meal_type, saisons, régimes, profil).
 * Renvoie la ligne mise à jour, ou null si Supabase est désactivé / id introuvable.
 */
export async function updateRecipe(id, { status, mealType, seasons, diets, isFavorite } = {}) {
  const supabase = getSupabase();
  if (!supabase) return null;

  const patch = { updated_at: new Date().toISOString() };
  if (status !== undefined) {
    if (!ALLOWED_STATUS.has(status)) {
      throw new Error(`status invalide (attendu: to_test | planned | validated | rejected, reçu: ${status})`);
    }
    patch.status = status;
  }
  if (mealType !== undefined) {
    if (!ALLOWED_MEAL_TYPE.has(mealType)) {
      throw new Error(`meal_type invalide (attendu: plat | dessert | sauce | boisson, reçu: ${mealType})`);
    }
    patch.meal_type = mealType;
  }
  if (seasons !== undefined) {
    if (!Array.isArray(seasons) || seasons.some((s) => !SEASONS.includes(s))) {
      throw new Error(`seasons invalide (attendu: tableau parmi ${SEASONS.join(' | ')})`);
    }
    patch.seasons = [...new Set(seasons)];
  }
  if (diets !== undefined) {
    if (!Array.isArray(diets) || diets.some((d) => !DIETS.includes(d))) {
      throw new Error(`diets invalide (attendu: tableau parmi ${DIETS.join(' | ')})`);
    }
    patch.diets = [...new Set(diets)];
  }
  if (isFavorite !== undefined) {
    if (typeof isFavorite !== 'boolean') {
      throw new Error(`is_favorite invalide (attendu: true | false, reçu: ${isFavorite})`);
    }
    patch.is_favorite = isFavorite;
  }

  const { data, error } = await supabase
    .from('recipes')
    .update(patch)
    .eq('id', id)
    .select()
    .maybeSingle();

  if (error) throw new Error(`Erreur Supabase : ${error.message}`);
  return data;
}

/**
 * Enregistre une modification de la recette proposée par le chat Claude :
 * titre, portions, ingrédients et/ou étapes (champs absents = inchangés).
 * Quand les ingrédients changent, le catalogue normalisé (recipe_ingredients)
 * est reconstruit pour que la recherche par ingrédient reste juste.
 */
export async function applyRecipeChanges(id, { title, servings, ingredients, steps } = {}) {
  const supabase = getSupabase();
  if (!supabase) return null;

  const patch = { updated_at: new Date().toISOString() };
  if (title !== undefined) {
    if (typeof title !== 'string' || !title.trim()) throw new Error('title invalide (texte non vide attendu).');
    patch.title = title.trim().slice(0, 200);
  }
  if (servings !== undefined) {
    if (!Number.isInteger(servings) || servings <= 0 || servings > 100) {
      throw new Error('servings invalide (entier entre 1 et 100 attendu).');
    }
    patch.servings = servings;
  }
  if (ingredients !== undefined) {
    if (!Array.isArray(ingredients) || !ingredients.length || ingredients.some((i) => !i?.name)) {
      throw new Error('ingredients invalide (liste non vide d\'objets { name, canonical_name, quantity, unit }).');
    }
    patch.ingredients = ingredients.map((i) => {
      const ing = {
        name: String(i.name).trim(),
        canonical_name: String(i.canonical_name || i.name).trim().toLowerCase(),
        quantity: typeof i.quantity === 'number' && Number.isFinite(i.quantity) ? i.quantity : null,
      };
      if (typeof i.unit === 'string' && i.unit.trim()) ing.unit = i.unit.trim();
      return ing;
    });
  }
  if (steps !== undefined) {
    if (!Array.isArray(steps) || !steps.length || steps.some((st) => typeof st !== 'string' || !st.trim())) {
      throw new Error('steps invalide (liste non vide de textes attendue).');
    }
    patch.steps = steps.map((st) => st.trim());
  }
  if (Object.keys(patch).length === 1) throw new Error('Aucune modification à enregistrer.');

  const { data, error } = await supabase.from('recipes').update(patch).eq('id', id).select('id').maybeSingle();
  if (error) throw new Error(`Erreur Supabase : ${error.message}`);
  if (!data) return null;

  if (patch.ingredients) {
    const { error: delError } = await supabase.from('recipe_ingredients').delete().eq('recipe_id', id);
    if (delError) throw new Error(`Erreur recipe_ingredients delete : ${delError.message}`);
    await linkRecipeIngredients(supabase, id, patch.ingredients);
  }
  return getRecipeById(id);
}

/**
 * Télécharge une miniature depuis son URL d'origine (CDN YouTube/Instagram) et
 * la ré-upload dans Supabase Storage. Retourne l'URL publique stable, ou null
 * si l'opération échoue (auquel cas l'appelant garde l'URL originale).
 *
 * Nom de fichier = sha256(source_url) tronqué → idempotent : ré-importer la
 * même URL écrase le fichier précédent.
 */
export async function uploadThumbnailFromUrl(sourceUrl, thumbnailUrl) {
  const supabase = getSupabase();
  if (!supabase || !thumbnailUrl) return null;

  try {
    const response = await fetch(thumbnailUrl, { redirect: 'follow' });
    if (!response.ok) {
      console.warn(`[thumbnail] fetch ${response.status} sur ${thumbnailUrl}`);
      return null;
    }
    const contentType = (response.headers.get('content-type') ?? 'image/jpeg')
      .split(';')[0]
      .trim()
      .toLowerCase();
    const ext = EXTENSION_BY_MIME[contentType] ?? 'jpg';
    const buffer = Buffer.from(await response.arrayBuffer());

    // L'URL de l'image entre dans le nom : remplacer la miniature d'une recette
    // crée un nouveau fichier au lieu d'écraser l'ancien, que le CDN garderait
    // en cache 7 jours.
    const hash = crypto
      .createHash('sha256')
      .update(`${sourceUrl}|${thumbnailUrl}`)
      .digest('hex')
      .slice(0, 16);
    const objectPath = `${hash}.${ext}`;

    const { error: uploadErr } = await supabase.storage
      .from(THUMBNAIL_BUCKET)
      .upload(objectPath, buffer, {
        contentType,
        upsert: true,
        cacheControl: '604800', // 7 jours côté CDN Supabase
      });

    if (uploadErr) {
      console.warn(`[thumbnail] upload échec : ${uploadErr.message}`);
      return null;
    }

    const { data } = supabase.storage.from(THUMBNAIL_BUCKET).getPublicUrl(objectPath);
    return data?.publicUrl ?? null;
  } catch (err) {
    console.warn(`[thumbnail] erreur : ${err.message}`);
    return null;
  }
}

// ----------------------------------------------------------------------------
// Planning des repas (table meal_plans).
// ----------------------------------------------------------------------------

const ALLOWED_SLOT = new Set(['midi', 'soir']);
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MEAL_PLAN_SELECT =
  'id, recipe_id, planned_date, slot, servings, shopping_excluded, created_at, recipes ( id, title, thumbnail_url, meal_type, status, servings, prep_time_minutes, cook_time_minutes, rest_time_minutes )';

/** Portions d'un repas planifié : entier 1–50, ou null (= celles de la recette). */
function parseServings(value) {
  if (value == null || value === '') return null;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1 || n > 50) throw new Error('servings attendu entre 1 et 50.');
  return n;
}

/** Liste les repas planifiés entre deux dates incluses (YYYY-MM-DD). */
export async function listMealPlans({ from, to }) {
  const supabase = getSupabase();
  if (!supabase) return [];
  if (!DATE_RE.test(from) || !DATE_RE.test(to)) {
    throw new Error('Paramètres from/to attendus au format YYYY-MM-DD.');
  }

  const { data, error } = await supabase
    .from('meal_plans')
    .select(MEAL_PLAN_SELECT)
    .gte('planned_date', from)
    .lte('planned_date', to)
    .order('planned_date', { ascending: true })
    .order('created_at', { ascending: true });

  if (error) throw new Error(`Erreur Supabase : ${error.message}`);
  return data ?? [];
}

/** Planifie une recette à une date et un créneau donnés. */
export async function createMealPlan({ recipeId, date, slot = 'soir', servings = null }) {
  const supabase = getSupabase();
  if (!supabase) throw new Error('Supabase non configuré.');
  if (!recipeId) throw new Error('recipe_id manquant.');
  if (!DATE_RE.test(date ?? '')) throw new Error('date attendue au format YYYY-MM-DD.');
  if (!ALLOWED_SLOT.has(slot)) throw new Error(`slot invalide (attendu: midi | soir, reçu: ${slot})`);

  const { data, error } = await supabase
    .from('meal_plans')
    .insert({ recipe_id: recipeId, planned_date: date, slot, servings: parseServings(servings) })
    .select(MEAL_PLAN_SELECT)
    .single();

  if (error) throw new Error(`Erreur Supabase : ${error.message}`);

  const status = await syncPlannedStatus(recipeId);
  if (status && data?.recipes) data.recipes.status = status;
  return data;
}

/**
 * Modifie un repas planifié : portions et/ou retrait de la liste de courses.
 * Seules les clés présentes dans `patch` sont modifiées.
 */
export async function updateMealPlan(id, patch = {}) {
  const supabase = getSupabase();
  if (!supabase) throw new Error('Supabase non configuré.');

  const update = {};
  if ('servings' in patch) update.servings = parseServings(patch.servings);
  if ('shopping_excluded' in patch) update.shopping_excluded = Boolean(patch.shopping_excluded);
  if (!Object.keys(update).length) throw new Error('Rien à modifier (servings, shopping_excluded).');

  const { data, error } = await supabase
    .from('meal_plans')
    .update(update)
    .eq('id', id)
    .select(MEAL_PLAN_SELECT)
    .maybeSingle();
  if (error) throw new Error(`Erreur Supabase : ${error.message}`);
  if (!data) throw new Error('Repas planifié introuvable.');
  return data;
}

/** Retire une recette du planning. */
export async function deleteMealPlan(id) {
  const supabase = getSupabase();
  if (!supabase) return false;

  const { data, error } = await supabase
    .from('meal_plans')
    .delete()
    .eq('id', id)
    .select('recipe_id');
  if (error) throw new Error(`Erreur Supabase : ${error.message}`);

  const recipeId = data?.[0]?.recipe_id;
  if (recipeId) await syncPlannedStatus(recipeId);
  return true;
}

/**
 * Statut « Planifiée » automatique, piloté par le planning :
 *  - la recette a au moins un créneau planifié et est « À tester » → « Planifiée » ;
 *  - la recette n'a plus aucun créneau et est « Planifiée » → retour à « À tester ».
 * Les statuts posés à la main (Validée / Non validée) ne sont jamais écrasés.
 * Renvoie le statut courant de la recette (ou null si introuvable).
 */
async function syncPlannedStatus(recipeId) {
  const supabase = getSupabase();
  if (!supabase) return null;

  const { count, error: countErr } = await supabase
    .from('meal_plans')
    .select('id', { count: 'exact', head: true })
    .eq('recipe_id', recipeId);
  if (countErr) throw new Error(`Erreur Supabase : ${countErr.message}`);

  const [from, to] = count > 0 ? ['to_test', 'planned'] : ['planned', 'to_test'];
  const { error: updErr } = await supabase
    .from('recipes')
    .update({ status: to, updated_at: new Date().toISOString() })
    .eq('id', recipeId)
    .eq('status', from);
  if (updErr) throw new Error(`Erreur Supabase : ${updErr.message}`);

  const { data, error } = await supabase.from('recipes').select('status').eq('id', recipeId).maybeSingle();
  if (error) throw new Error(`Erreur Supabase : ${error.message}`);
  return data?.status ?? null;
}


// ----------------------------------------------------------------------------
// Liste de courses : sources (planning) + état de la semaine (shopping_items).
// ----------------------------------------------------------------------------

const SHOPPING_PLAN_SELECT = `id, recipe_id, planned_date, slot, servings, shopping_excluded,
  recipes ( id, title, thumbnail_url, servings,
    recipe_ingredients ( ingredient_id, raw_name, quantity, unit, position,
      ingredients ( canonical_name, display_name, aisle ) ) )`;

/** Repas planifiés d'une période, avec les lignes d'ingrédients de chaque recette. */
export async function listShoppingPlans({ from, to }) {
  const supabase = getSupabase();
  if (!supabase) return [];
  if (!DATE_RE.test(from) || !DATE_RE.test(to)) {
    throw new Error('Paramètres from/to attendus au format YYYY-MM-DD.');
  }

  const { data, error } = await supabase
    .from('meal_plans')
    .select(SHOPPING_PLAN_SELECT)
    .gte('planned_date', from)
    .lte('planned_date', to)
    .order('planned_date', { ascending: true })
    .order('slot', { ascending: true })
    .order('created_at', { ascending: true });

  if (error) throw new Error(`Erreur Supabase : ${error.message}`);
  return data ?? [];
}

const SHOPPING_ITEM_SELECT = 'id, week_start, item_key, label, checked, aisle, created_at';

function assertWeek(weekStart) {
  if (!DATE_RE.test(weekStart ?? '')) throw new Error('week attendu au format YYYY-MM-DD.');
}

/**
 * État sauvegardé de la liste (cases cochées + ajouts manuels).
 *
 * La liste glisse d'un jour à l'autre (aujourd'hui + 6 jours) et chaque
 * ouverture écrit sous la date du jour. Pour que les cases restent cochées
 * le lendemain, on relit aussi les listes des `lookbackDays` jours précédents :
 *  - case d'ingrédient : la valeur la plus récente l'emporte ;
 *  - article ajouté à la main : repris tel quel (il garde sa ligne d'origine).
 */
export async function listShoppingItems(weekStart, { lookbackDays = 6 } = {}) {
  const supabase = getSupabase();
  if (!supabase) return [];
  assertWeek(weekStart);

  const since = new Date(`${weekStart}T00:00:00Z`);
  since.setUTCDate(since.getUTCDate() - lookbackDays);

  const { data, error } = await supabase
    .from('shopping_items')
    .select(SHOPPING_ITEM_SELECT)
    .gte('week_start', since.toISOString().slice(0, 10))
    .lte('week_start', weekStart)
    .order('week_start', { ascending: true });
  if (error) throw new Error(`Erreur Supabase : ${error.message}`);

  // Une seule ligne par ingrédient : la plus récente (tri croissant → la
  // dernière écrase les précédentes).
  const latestByKey = new Map();
  const extras = [];
  for (const row of data ?? []) {
    if (row.item_key) latestByKey.set(row.item_key, row);
    else extras.push(row);
  }
  return [...latestByKey.values(), ...extras];
}

/** Coche ou décoche un ingrédient de la liste générée. */
export async function setShoppingCheck({ weekStart, itemKey, checked }) {
  const supabase = getSupabase();
  if (!supabase) throw new Error('Supabase non configuré.');
  assertWeek(weekStart);
  if (!itemKey) throw new Error('key manquant.');

  const { error } = await supabase
    .from('shopping_items')
    .upsert(
      { week_start: weekStart, item_key: String(itemKey), checked: Boolean(checked) },
      { onConflict: 'week_start,item_key' },
    );
  if (error) throw new Error(`Erreur Supabase : ${error.message}`);
  return true;
}

/** Ajoute un article hors recettes (PQ, café…). */
export async function addShoppingExtra({ weekStart, label }) {
  const supabase = getSupabase();
  if (!supabase) throw new Error('Supabase non configuré.');
  assertWeek(weekStart);
  const text = String(label ?? '').trim().replace(/\s+/g, ' ');
  if (!text || text.length > 120) throw new Error('Article attendu (1 à 120 caractères).');

  const { data, error } = await supabase
    .from('shopping_items')
    // Un article ajouté à la main arrive dans « Autres » ; on le glisse ensuite où on veut.
    .insert({ week_start: weekStart, label: text, aisle: 'autres' })
    .select(SHOPPING_ITEM_SELECT)
    .single();
  if (error) throw new Error(`Erreur Supabase : ${error.message}`);
  return data;
}

/** Coche ou décoche un article ajouté à la main. */
export async function updateShoppingExtra(id, patch = {}) {
  const supabase = getSupabase();
  if (!supabase) throw new Error('Supabase non configuré.');

  // Seules les clés présentes changent : `checked`, et/ou `aisle` (clé de
  // rayon ; null = rayon par défaut, « Autres »).
  const update = {};
  if ('checked' in patch) update.checked = Boolean(patch.checked);
  if ('aisle' in patch) update.aisle = patch.aisle == null ? null : requireAisle(patch.aisle);
  if (!Object.keys(update).length) throw new Error('Rien à modifier (checked, aisle).');

  const { data, error } = await supabase
    .from('shopping_items')
    .update(update)
    .eq('id', id)
    .is('item_key', null)
    .select(SHOPPING_ITEM_SELECT)
    .maybeSingle();
  if (error) throw new Error(`Erreur Supabase : ${error.message}`);
  if (!data) throw new Error('Article introuvable.');
  return data;
}

function requireAisle(key) {
  const aisle = validAisle(key);
  if (!aisle) throw new Error(`Rayon inconnu : ${key}`);
  return aisle;
}

/**
 * Range un ingrédient du catalogue dans un rayon choisi à la main, pour
 * toutes les semaines. `aisle` null = revenir au rayon déduit des règles.
 */
export async function setIngredientAisle(ingredientId, aisle) {
  const supabase = getSupabase();
  if (!supabase) throw new Error('Supabase non configuré.');
  const value = aisle == null ? null : requireAisle(aisle);

  const { data, error } = await supabase
    .from('ingredients')
    .update({ aisle: value })
    .eq('id', ingredientId)
    .select('id, aisle')
    .maybeSingle();
  if (error) throw new Error(`Erreur Supabase : ${error.message}`);
  if (!data) throw new Error('Ingrédient introuvable.');
  return data;
}

/** Supprime un article ajouté à la main. */
export async function deleteShoppingExtra(id) {
  const supabase = getSupabase();
  if (!supabase) return false;

  const { error } = await supabase.from('shopping_items').delete().eq('id', id).is('item_key', null);
  if (error) throw new Error(`Erreur Supabase : ${error.message}`);
  return true;
}

const COMMENT_SELECT = 'id, recipe_id, body, created_at';
const COMMENT_MAX_LENGTH = 2000;

/** Commentaires d'une recette, du plus ancien au plus récent. */
export async function listRecipeComments(recipeId) {
  const supabase = getSupabase();
  if (!supabase) return [];

  const { data, error } = await supabase
    .from('recipe_comments')
    .select(COMMENT_SELECT)
    .eq('recipe_id', recipeId)
    .order('created_at', { ascending: true });

  if (error) throw new Error(`Erreur Supabase : ${error.message}`);
  return data ?? [];
}

/** Ajoute un commentaire à une recette. */
export async function createRecipeComment({ recipeId, body }) {
  const supabase = getSupabase();
  if (!supabase) throw new Error('Supabase non configuré.');
  const text = typeof body === 'string' ? body.trim() : '';
  if (!text) throw new Error('Commentaire vide.');
  if (text.length > COMMENT_MAX_LENGTH) {
    throw new Error(`Commentaire trop long (${COMMENT_MAX_LENGTH} caractères max).`);
  }

  const { data, error } = await supabase
    .from('recipe_comments')
    .insert({ recipe_id: recipeId, body: text })
    .select(COMMENT_SELECT)
    .single();

  if (error) throw new Error(`Erreur Supabase : ${error.message}`);
  return data;
}

/** Supprime un commentaire (rattaché à sa recette pour éviter les suppressions croisées). */
export async function deleteRecipeComment({ recipeId, commentId }) {
  const supabase = getSupabase();
  if (!supabase) return false;

  const { error } = await supabase
    .from('recipe_comments')
    .delete()
    .eq('id', commentId)
    .eq('recipe_id', recipeId);
  if (error) throw new Error(`Erreur Supabase : ${error.message}`);
  return true;
}

// --- Valeurs nutritionnelles -------------------------------------------------

/**
 * Codes CIQUAL déjà retenus pour ces ingrédients (canonical_name → code).
 * Sert d'indice à Claude pour rester cohérent d'une recette à l'autre.
 */
export async function getKnownCiqualCodes(canonicalNames) {
  const supabase = getSupabase();
  const names = [...new Set((canonicalNames ?? []).map(normalizeCanonical).filter(Boolean))];
  if (!supabase || names.length === 0) return new Map();

  const { data, error } = await supabase
    .from('ingredients')
    .select('canonical_name, ciqual_code')
    .in('canonical_name', names)
    .not('ciqual_code', 'is', null);

  if (error) {
    console.warn(`[getKnownCiqualCodes] ${error.message}`);
    return new Map();
  }
  return new Map(data.map((r) => [r.canonical_name, r.ciqual_code]));
}

/**
 * Enregistre les valeurs nutritionnelles d'une recette et mémorise, dans le
 * catalogue, le code CIQUAL des ingrédients qui n'en avaient pas encore.
 */
export async function saveRecipeNutrition(recipeId, facts, codes = new Map()) {
  const supabase = getSupabase();
  if (!supabase) return null;

  const { data, error } = await supabase
    .from('recipes')
    // Le profil Healthy / Équilibré / Gourmand suit toujours le Nutri-Score.
    .update({ nutrition_facts: facts, nutrition: profileFromGrade(facts?.nutriscore?.grade) })
    .eq('id', recipeId)
    .select('id, nutrition_facts')
    .maybeSingle();
  if (error) throw new Error(`Erreur Supabase : ${error.message}`);

  for (const [canonical, code] of codes) {
    const { error: ingErr } = await supabase
      .from('ingredients')
      .update({ ciqual_code: code })
      .eq('canonical_name', normalizeCanonical(canonical))
      .is('ciqual_code', null);
    if (ingErr) console.warn(`[saveRecipeNutrition] ingrédient ${canonical} : ${ingErr.message}`);
  }
  return data;
}
