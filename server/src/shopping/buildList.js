// Liste de courses calculée depuis le planning (aucun appel externe).
//
// Entrée : les repas planifiés d'une période (avec leur recette et ses lignes
// d'ingrédients du catalogue) + l'état sauvegardé de la semaine (cases cochées,
// articles ajoutés à la main). Sortie : les ingrédients fusionnés, rangés par
// rayon.
//
// Fusion : une ligne par ingrédient du catalogue. Les quantités s'additionnent
// par famille d'unités (g + kg, ml + cl + L, pièces, cuillères…) ; deux
// familles différentes restent côte à côte (« 200 g + 1 pièce »). On ne
// convertit jamais une pièce en grammes.
//
// Portions : si le repas planifié a ses propres portions et que la recette
// indique les siennes, les quantités sont mises à l'échelle.

import { AISLES, aisleOf, validAisle } from '../catalog/aisles.js';
import { normalizeName } from '../catalog/ingredientGroups.js';

/** Famille d'unités : unité affichée + facteur vers cette unité. */
const UNIT_FAMILIES = [
  { unit: 'g', match: /^(g|gr|grammes?)$/, factor: 1 },
  { unit: 'g', match: /^(kg|kilos?|kilogrammes?)$/, factor: 1000 },
  { unit: 'ml', match: /^(ml|millilitres?)$/, factor: 1 },
  { unit: 'ml', match: /^(cl|centilitres?)$/, factor: 10 },
  { unit: 'ml', match: /^(l|litres?)$/, factor: 1000 },
  { unit: 'pièce', match: /^(|pieces?|unites?)$/, factor: 1 },
  { unit: 'c. à s.', match: /^(cuilleres? a soupe|c\.? ?a\.? ?s\.?|cas|cs)$/, factor: 1 },
  { unit: 'c. à c.', match: /^(cuilleres? a cafe|c\.? ?a\.? ?c\.?|cac|cc)$/, factor: 1 },
  { unit: 'tasse', match: /^(tasses?|cups?)$/, factor: 1 },
];

/** Unités qui ne disent rien de la quantité à acheter. */
const TO_TASTE = /^(a|selon) (votre )?gouts?$/;

/** Unités qu'on n'accorde pas au pluriel. */
const INVARIABLE = new Set(['g', 'ml', 'pièce', 'c. à s.', 'c. à c.']);

function unitFamily(rawUnit) {
  const n = normalizeName(rawUnit);
  if (TO_TASTE.test(n)) return null;
  const fam = UNIT_FAMILIES.find((f) => f.match.test(n));
  if (fam) return fam;
  // Unité libre (gousse, pincée, sachet, tranche…) : famille à part, au singulier.
  const singular = n.replace(/s$/, '');
  return { unit: singular, factor: 1 };
}

const nf = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });

/** Arrondi « de courses » : on achète des pièces entières, des grammes ronds. */
function formatAmount(unit, value) {
  if (unit === 'g' || unit === 'ml') {
    if (value >= 1000) return `${nf.format(Math.round(value / 100) / 10)} ${unit === 'g' ? 'kg' : 'L'}`;
    const rounded = value < 20 ? Math.round(value) || 1 : Math.round(value / 5) * 5;
    return `${rounded} ${unit}`;
  }
  if (unit === 'pièce') return String(Math.ceil(value - 1e-9));
  const v = Math.max(0.5, Math.round(value * 2) / 2);
  const plural = v > 1 && !INVARIABLE.has(unit) && !/[sx]$/.test(unit) ? `${unit}s` : unit;
  return `${nf.format(v)} ${plural}`;
}

/** « 700 g + 2 c. à s. », ou null si aucune quantité exploitable. */
function formatTotals(totals) {
  const parts = [...totals.entries()].map(([unit, value]) => formatAmount(unit, value));
  return parts.length ? parts.join(' + ') : null;
}

/** Quantité d'une seule ligne de recette, pour le détail « pour quelles recettes ». */
function formatLine(quantity, rawUnit, scale) {
  const fam = unitFamily(rawUnit);
  if (quantity == null || !fam) return null;
  return formatAmount(fam.unit, Number(quantity) * fam.factor * scale);
}

/** Facteur d'échelle d'un repas planifié (1 si les portions sont inconnues). */
export function scaleOf(plan) {
  const recipeServings = plan.recipes?.servings;
  if (!plan.servings || !recipeServings) return 1;
  return plan.servings / recipeServings;
}

/**
 * @param {object} params
 * @param {Array} params.plans    repas planifiés (meal_plans + recipes + recipe_ingredients)
 * @param {Array} params.state    lignes shopping_items de la semaine
 */
export function buildShoppingList({ plans, state }) {
  // État sauvegardé des cases : absent = jamais touchée. Le placard (sel, huile,
  // épices…) est coché par défaut : on l'a presque toujours, on décoche ce qui manque.
  const saved = new Map(state.filter((s) => s.item_key).map((s) => [s.item_key, s.checked]));
  const items = new Map();

  for (const plan of plans) {
    if (plan.shopping_excluded || !plan.recipes) continue;
    const scale = scaleOf(plan);

    for (const line of plan.recipes.recipe_ingredients ?? []) {
      const canonical = line.ingredients?.canonical_name ?? line.raw_name;
      // Rayon choisi à la main (ingredients.aisle), sinon déduit des règles.
      const aisle = validAisle(line.ingredients?.aisle) ?? aisleOf(canonical);
      if (!aisle) continue;

      const key = line.ingredient_id ?? `n:${normalizeName(canonical)}`;
      let item = items.get(key);
      if (!item) {
        item = {
          key,
          name: line.ingredients?.display_name ?? canonical,
          aisle,
          totals: new Map(),
          sources: [],
        };
        items.set(key, item);
      }

      const fam = unitFamily(line.unit);
      if (line.quantity != null && fam) {
        item.totals.set(fam.unit, (item.totals.get(fam.unit) ?? 0) + Number(line.quantity) * fam.factor * scale);
      }
      item.sources.push({
        meal_plan_id: plan.id,
        recipe_id: plan.recipe_id,
        title: plan.recipes.title,
        date: plan.planned_date,
        slot: plan.slot,
        quantity: formatLine(line.quantity, line.unit, scale),
      });
    }
  }

  // Articles ajoutés à la main : dans leur rayon, « Autres » par défaut.
  const extrasRows = state
    .filter((s) => !s.item_key)
    .sort((x, y) => x.created_at.localeCompare(y.created_at));
  for (const e of extrasRows) {
    const aisle = validAisle(e.aisle) ?? 'autres';
    items.set(`x:${e.id}`, {
      key: `x:${e.id}`,
      name: e.label,
      aisle,
      totals: new Map(),
      sources: [],
      extraId: e.id,
      extraChecked: e.checked,
    });
  }

  const collator = new Intl.Collator('fr', { sensitivity: 'base' });
  const aisles = AISLES.map((a) => ({
    ...a,
    pantry: Boolean(a.pantry),
    items: [...items.values()]
      .filter((i) => i.aisle === a.key)
      .sort((x, y) => collator.compare(x.name, y.name))
      .map(({ key, name, totals, sources, extraId, extraChecked }) => ({
        key,
        name,
        quantity: formatTotals(totals),
        sources,
        checked: extraId ? extraChecked : saved.has(key) ? saved.get(key) : Boolean(a.pantry),
        extra_id: extraId ?? null,
      })),
  })).filter((a) => a.items.length > 0);

  // Plus d'« En plus » : tout ajout est rangé dans un rayon. Champ gardé vide
  // pour les anciennes versions de l'app.
  const extras = [];

  // Rayons où l'on peut glisser un article (dans l'ordre du magasin).
  const aisle_options = AISLES.map(({ key, label, emoji }) => ({ key, label, emoji }));

  return { aisles, extras, aisle_options };
}
