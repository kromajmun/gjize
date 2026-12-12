// Valeurs nutritionnelles d'une recette : calories et protéines par portion,
// Nutri-Score estimé.
//
// 1. Chaque ligne d'ingrédient est rattachée à un aliment de la table CIQUAL
//    (ANSES) et convertie en grammes. C'est le seul travail confié à Claude,
//    qui choisit parmi une courte liste de candidats présélectionnés ici.
// 2. Tout le reste est un calcul déterministe : somme pondérée par le poids,
//    ramenée à la portion et aux 100 g, puis Nutri-Score 2023.
//
// Limites assumées (affichées comme « estimé » dans l'app) : poids crus,
// sans perte d'eau à la cuisson ; quantités « à volonté » estimées.

import { readFileSync, existsSync } from 'node:fs';
import { createMessage } from '../lib/claude.js';
import { config } from '../config.js';
import { computeNutriScore } from './nutriscore.js';
import { getKnownCiqualCodes, saveRecipeNutrition } from '../db/supabase.js';

const CIQUAL_PATH = new URL('../../data/ciqual.json', import.meta.url);
// Aliments courants absents de CIQUAL (skyr, halloumi…) : valeurs moyennes
// d'étiquette, signalées « hors CIQUAL » dans leur nom.
const EXTRA_FOODS_PATH = new URL('../../data/extra-foods.json', import.meta.url);
const CANDIDATES_PER_LINE = 15;
export const NUTRITION_VERSION = 1;


// --- Table CIQUAL ------------------------------------------------------------

let ciqual = null;

/**
 * Charge data/ciqual.json (généré par scripts/build-ciqual.js).
 * Format : { version, foods: [{ code, name, group, subgroup, fvl, kcal, kj,
 *            protein, sugars, sat_fat, salt, fiber }] } — valeurs pour 100 g.
 */
export function loadCiqual() {
  if (ciqual) return ciqual;
  if (!existsSync(CIQUAL_PATH)) {
    throw new Error('Table CIQUAL absente (server/data/ciqual.json) : lance scripts/build-ciqual.js.');
  }
  const raw = JSON.parse(readFileSync(CIQUAL_PATH, 'utf8'));
  const extra = existsSync(EXTRA_FOODS_PATH) ? JSON.parse(readFileSync(EXTRA_FOODS_PATH, 'utf8')).foods : [];
  const byCode = new Map();
  const df = new Map(); // nombre d'aliments contenant chaque mot → mots rares = plus discriminants
  const indexed = [...raw.foods, ...extra].map((f) => {
    const entry = { ...f, tokens: tokenize(f.name), raw: new Set(normalize(f.name).split(' ')) };
    byCode.set(String(f.code), entry);
    for (const t of new Set(entry.tokens)) df.set(t, (df.get(t) ?? 0) + 1);
    return entry;
  });
  ciqual = { version: raw.version, foods: indexed, byCode, df };
  return ciqual;
}

const STOPWORDS = new Set([
  'de', 'du', 'des', 'la', 'le', 'les', 'l', 'd', 'a', 'au', 'aux', 'en', 'et', 'ou', 'un', 'une',
  'pour', 'avec', 'sans', 'sur', 'type', 'aliment', 'moyen',
]);

function normalize(text) {
  return String(text ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/œ/g, 'oe')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Mots significatifs, au singulier grossier (« tomates » → « tomate »). */
function tokenize(text) {
  return normalize(text)
    .split(' ')
    .filter((w) => w.length > 1 && !STOPWORDS.has(w))
    .map((w) => (w.length > 3 ? w.replace(/(s|x)$/, '') : w));
}

/**
 * Présélection des aliments CIQUAL les plus proches d'un nom d'ingrédient :
 * recouvrement de mots, bonus si le nom CIQUAL commence par le premier mot,
 * léger malus pour les noms très longs (plats préparés, recettes).
 */
// Termes de cuisine courants absents des libellés CIQUAL.
const SYNONYMS = [
  [/\bcreme fraiche\b/, 'creme 30% mg epaisse'],
  [/\bcreme (liquide|entiere)\b/, 'creme 30% mg fluide'],
  [/\bfromage rape\b/, 'emmental rape'],
  [/\bgruyere rape\b/, 'emmental rape'],
  [/\bblanc de poulet\b/, 'poulet filet'],
  [/^(farine ?)+$/, 'farine ble tendre froment t65'], // « farine » seule = farine de blé
  [/\bmaizena\b/, 'amidon mais fecule'],
  [/\b(poudre d amandes?|amandes? en poudre)\b/, 'amande emondee'],
  [/\bpate (de )?miso\b|\bmiso (blond|blanc|brun)\b/, 'miso'],
];

export function searchCiqual(query, limit = CANDIDATES_PER_LINE) {
  const { foods, df } = loadCiqual();
  let expanded = normalize(query);
  for (const [re, add] of SYNONYMS) if (re.test(expanded)) expanded = `${add} ${expanded}`;
  query = expanded;
  const q = tokenize(query);
  if (q.length === 0) return [];
  const rawQuery = normalize(query).split(' ').filter((w) => w.length > 1 && !STOPWORDS.has(w));
  // Poids de chaque mot : un mot rare (« miso », « agave ») compte plus qu'un
  // mot fréquent (« poudre », « pâte », « sirop »).
  const weight = (w) => Math.log((foods.length + 1) / ((df.get(w) ?? 0) + 1));
  const totalWeight = q.reduce((sum, w) => sum + weight(w), 0) || 1;
  const matches = (w, t) => t === w || (w.length > 3 && t.startsWith(w)) || (t.length > 3 && w.startsWith(t));
  const scored = [];
  for (const food of foods) {
    if (food.kcal === null) continue; // énergie inconnue : inutilisable pour le calcul
    let hitWeight = 0;
    for (const w of q) if (food.tokens.some((t) => matches(w, t))) hitWeight += weight(w);
    if (hitWeight === 0) continue;
    let score = hitWeight / totalWeight;
    if (q.some((w) => matches(w, food.tokens[0]))) score += 0.3;
    // Même forme exacte (« pâtes » ≠ « pâte ») : départage singulier/pluriel.
    score += 0.3 * (rawQuery.filter((w) => food.raw.has(w)).length / rawQuery.length);
    // Plats composés et produits industriels : rarement l'ingrédient brut voulu.
    if (food.group === '01') score -= 0.3;
    if (/preemball/.test(normalize(food.name))) score -= 0.15;
    if (/\bcru(e|s)?\b/.test(normalize(food.name))) score += 0.1;
    score -= food.tokens.length * 0.02;
    scored.push({ food, score });
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit).map((s) => s.food);
}

// --- Rattachement CIQUAL + grammes (Claude) ----------------------------------

const MATCH_SYSTEM = `Tu prépares le calcul nutritionnel d'une recette. Pour chaque ligne d'ingrédient, tu reçois des aliments candidats de la table CIQUAL (ANSES), sous la forme "code | nom".

Pour chaque ligne :
1. **ciqual_code** — Choisis le candidat qui correspond le mieux à l'ingrédient TEL QU'IL ENTRE dans la recette, AVANT cuisson. Même si la recette le fait rôtir, griller ou cuire (« courgettes rôties », « poulet grillé »), prends la version CRUE quand elle est proposée : le calcul se fait sur les poids crus. Donc légume ou viande « cru(e) », pâtes/riz « secs, crus », farine, lait « demi-écrémé » si non précisé, beurre « doux » par défaut, etc. Si seule la version cuite existe (pâtes, riz, semoule…), choisis-la et donne le poids CUIT (pâtes et riz secs × 2,5 ; semoule × 2). Un candidat proche vaut mieux que rien (« courgette jaune » → courgette crue). Si aucun candidat ne convient vraiment (ex. levure chimique face à des levures de bière), réponds null.
2. **grams** — Poids total en grammes de la ligne telle qu'écrite. Repères : 1 œuf ≈ 55 g ; 1 cuillère à soupe ≈ 15 g de liquide ou de sucre, 10 g d'huile, 8 g de farine ; 1 cuillère à café ≈ un tiers de la cuillère à soupe ; 1 pincée ≈ 0,5 g ; 1 gousse d'ail ≈ 5 g ; 1 cl = 10 g pour l'eau/le lait. Pièces (poids brut moyen) : oignon 100 g, échalote 30 g, courgette 200 g, aubergine 300 g, tomate 120 g, carotte 100 g, poireau 150 g, pomme de terre 150 g, poivron 150 g, citron 100 g (jus seul 40 g), pomme 150 g, banane 120 g, avocat 150 g, blanc de poulet 150 g. Formats du commerce : bloc de feta 200 g, boule de mozzarella 125 g, pot de yaourt 125 g (yaourt à la grecque 150 g), brique de crème 200 g, boîte de conserve 400 g (240 g égouttée), petite boîte de concentré de tomate 70 g, plaquette de beurre 250 g, sachet de levure 11 g, sachet de sucre vanillé 7,5 g, pâte feuilletée/brisée 230 g, tablette de chocolat 200 g. Si la quantité est absente (« sel », « poivre à volonté », « huile pour la cuisson »), estime une quantité réaliste pour la recette entière. Pour l'eau de cuisson des pâtes ou une huile de friture non absorbée, mets 0.

Puis **servings_estimate** : si le nombre de portions n'est pas fourni, estime-le d'après les quantités totales (≈ 350-450 g par portion de plat complet, 200-250 g par portion d'accompagnement ou d'entrée, 100-150 g par part de dessert). S'il est fourni, recopie-le.

Appelle TOUJOURS le tool "save_nutrition_match".`;

const MATCH_TOOL = {
  name: 'save_nutrition_match',
  description: 'Enregistre, pour chaque ligne, l\'aliment CIQUAL retenu et le poids en grammes.',
  input_schema: {
    type: 'object',
    properties: {
      lines: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            index: { type: 'integer' },
            ciqual_code: { type: ['string', 'null'], description: 'Code CIQUAL choisi parmi les candidats, ou null.' },
            grams: { type: 'number', description: 'Poids total de la ligne en grammes.' },
          },
          required: ['index', 'ciqual_code', 'grams'],
        },
      },
      servings_estimate: { type: 'integer', description: 'Nombre de portions (fourni ou estimé).' },
    },
    required: ['lines', 'servings_estimate'],
  },
};

const formatLine = (ing) =>
  [ing.quantity, ing.unit, ing.name].filter((x) => x !== null && x !== undefined && x !== '').join(' ');

/**
 * @param {object} recipe - { title, servings, ingredients: [{ name, canonical_name, quantity, unit }] }
 * @param {Map<string,string>} [knownCodes] - canonical_name → code CIQUAL déjà validé
 */
async function matchIngredients(recipe, knownCodes = new Map()) {
  const { byCode } = loadCiqual();
  const blocks = recipe.ingredients.map((ing, index) => {
    const known = knownCodes.get(ing.canonical_name);
    let candidates = searchCiqual(`${ing.canonical_name ?? ''} ${ing.name ?? ''}`);
    if (candidates.length < 5 && ing.canonical_name) {
      candidates = [...candidates, ...searchCiqual(ing.canonical_name)].slice(0, CANDIDATES_PER_LINE);
    }
    if (known && byCode.has(known)) {
      candidates = [byCode.get(known), ...candidates.filter((c) => String(c.code) !== known)];
    }
    const list = candidates.map((c) => `   ${c.code} | ${c.name}`).join('\n') || '   (aucun candidat)';
    return `[${index}] ${formatLine(ing)}  (ingrédient : ${ing.canonical_name ?? ing.name})\n${list}`;
  });

  const header = [`Recette : ${recipe.title}`];
  header.push(recipe.servings ? `Portions : ${recipe.servings}` : 'Portions : non précisé');

  const response = await createMessage('nutrition', {
    // Haiku : choisir dans une liste courte et estimer des grammes ne demande
    // pas Sonnet, pour un coût bien moindre. Réflexion coupée : inutile ici, et
    // incompatible avec un appel d'outil imposé (tool_choice).
    model: config.anthropicNutritionModel,
    thinking: { type: 'disabled' },
    max_tokens: 4096,
    system: [{ type: 'text', text: MATCH_SYSTEM, cache_control: { type: 'ephemeral' } }],
    tools: [MATCH_TOOL],
    tool_choice: { type: 'tool', name: 'save_nutrition_match' },
    messages: [{ role: 'user', content: `${header.join('\n')}\n\nIngrédients :\n\n${blocks.join('\n\n')}` }],
  });

  const toolUse = response.content.find((b) => b.type === 'tool_use');
  if (!toolUse) throw new Error("Claude n'a pas appelé le tool save_nutrition_match.");
  return toolUse.input;
}

// --- Calcul ------------------------------------------------------------------

const round = (v, d = 1) => (v === null || v === undefined ? null : Math.round(v * 10 ** d) / 10 ** d);

/**
 * Calcul pur à partir des lignes rattachées.
 * @param {Array<{ name: string, ciqual_code: string|null, grams: number }>} lines
 * @param {{ servings: number, servingsEstimated: boolean, beverage: boolean }} opts
 */
export function computeNutrition(lines, { servings, servingsEstimated, beverage }) {
  const { byCode, version } = loadCiqual();
  const totals = { kcal: 0, kj: 0, protein: 0, sugars: 0, sat_fat: 0, salt: 0, fiber: 0, fvl: 0 };
  let totalWeight = 0;
  let mappedWeight = 0;

  const details = lines.map((line) => {
    const grams = Math.max(0, Number(line.grams) || 0);
    const food = line.ciqual_code ? byCode.get(String(line.ciqual_code)) : null;
    totalWeight += grams;
    if (food) {
      mappedWeight += grams;
      const k = grams / 100;
      totals.kcal += (food.kcal ?? 0) * k;
      totals.kj += (food.kj ?? (food.kcal ?? 0) * 4.184) * k;
      totals.protein += (food.protein ?? 0) * k;
      totals.sugars += (food.sugars ?? 0) * k;
      totals.sat_fat += (food.sat_fat ?? 0) * k;
      totals.salt += (food.salt ?? 0) * k;
      totals.fiber += (food.fiber ?? 0) * k;
      if (food.fvl) totals.fvl += grams;
    }
    return {
      name: line.name,
      ciqual_code: food ? String(food.code) : null,
      ciqual_name: food?.name ?? null,
      grams: round(grams, 0),
    };
  });

  if (totalWeight <= 0) return null;

  // Ramené au poids total (les lignes non rattachées comptent dans le poids :
  // elles diluent plutôt que d'être ignorées).
  const per100 = {
    kcal: (totals.kcal / totalWeight) * 100,
    energy_kj: (totals.kj / totalWeight) * 100,
    protein_g: (totals.protein / totalWeight) * 100,
    sugars_g: (totals.sugars / totalWeight) * 100,
    sat_fat_g: (totals.sat_fat / totalWeight) * 100,
    salt_g: (totals.salt / totalWeight) * 100,
    fiber_g: (totals.fiber / totalWeight) * 100,
    fvl_pct: (totals.fvl / totalWeight) * 100,
  };
  const coverage = mappedWeight / totalWeight;
  const portions = servings > 0 ? servings : 1;

  return {
    version: NUTRITION_VERSION,
    source: `CIQUAL ${version}`,
    computed_at: new Date().toISOString(),
    servings: portions,
    servings_estimated: servingsEstimated,
    total_weight_g: round(totalWeight, 0),
    coverage: round(coverage, 2),
    per_serving: {
      kcal: round(totals.kcal / portions, 0),
      protein_g: round(totals.protein / portions, 1),
      weight_g: round(totalWeight / portions, 0),
    },
    per_100g: Object.fromEntries(Object.entries(per100).map(([k, v]) => [k, round(v, 2)])),
    // Moins de 70 % du poids rattaché : le score ne veut plus dire grand-chose.
    nutriscore: coverage >= 0.7 ? computeNutriScore(per100, { beverage }) : null,
    lines: details,
  };
}

/**
 * Pipeline complet pour une recette : rattachement Claude puis calcul.
 * @returns {Promise<{ facts: object|null, codes: Map<string,string> }>}
 *   codes = canonical_name → code CIQUAL retenu (à mémoriser dans le catalogue).
 */
export async function analyzeRecipeNutrition(recipe, knownCodes = new Map()) {
  const ingredients = recipe.ingredients ?? [];
  if (ingredients.length === 0) return { facts: null, codes: new Map() };

  const match = await matchIngredients({ ...recipe, ingredients }, knownCodes);
  const byIndex = new Map((match.lines ?? []).map((l) => [l.index, l]));
  const { byCode } = loadCiqual();

  const codes = new Map();
  const lines = ingredients.map((ing, i) => {
    const m = byIndex.get(i);
    const code = m?.ciqual_code && byCode.has(String(m.ciqual_code)) ? String(m.ciqual_code) : null;
    if (code && ing.canonical_name) codes.set(ing.canonical_name, code);
    return { name: formatLine(ing), ciqual_code: code, grams: m?.grams ?? 0 };
  });

  const servingsEstimated = !(recipe.servings > 0);
  const servings = servingsEstimated ? match.servings_estimate : recipe.servings;
  const facts = computeNutrition(lines, {
    servings,
    servingsEstimated,
    beverage: recipe.meal_type === 'boisson',
  });
  return { facts, codes };
}

/**
 * Calcule et enregistre les valeurs nutritionnelles d'une recette en base.
 * @param {object} recipe - ligne `recipes` (id, title, servings, meal_type, ingredients)
 */
export async function refreshRecipeNutrition(recipe) {
  const known = await getKnownCiqualCodes((recipe.ingredients ?? []).map((i) => i.canonical_name));
  const { facts, codes } = await analyzeRecipeNutrition(recipe, known);
  if (!facts) return null;
  await saveRecipeNutrition(recipe.id, facts, codes);
  return facts;
}
