// Rattrapage des valeurs nutritionnelles (calories, protéines, Nutri-Score)
// sur les recettes existantes.
//
// Par défaut, ne traite que les recettes sans valeurs (nutrition_facts NULL).
//
// Usage : depuis server/
//   node scripts/backfill-nutrition.js            → recettes sans valeurs
//   node scripts/backfill-nutrition.js --all      → recalcule toutes les recettes
//   node scripts/backfill-nutrition.js --dry-run  → affiche sans écrire en base
//   node scripts/backfill-nutrition.js --limit=3  → n'en traite que 3

import 'dotenv/config';
import { getSupabase, getKnownCiqualCodes, saveRecipeNutrition } from '../src/db/supabase.js';
import { analyzeRecipeNutrition } from '../src/pipeline/nutrition.js';
import { config } from '../src/config.js';
import { confirmRun, printCostSummary } from './lib/confirm.js';

const ALL = process.argv.includes('--all');
const DRY_RUN = process.argv.includes('--dry-run');
const LIMIT = Number(process.argv.find((a) => a.startsWith('--limit='))?.split('=')[1]) || null;
const supabase = getSupabase();
if (!supabase) {
  console.error('Supabase non configuré.');
  process.exit(1);
}

let query = supabase.from('recipes').select('id, title, servings, meal_type, ingredients').order('created_at');
if (!ALL) query = query.is('nutrition_facts', null);
if (LIMIT) query = query.limit(LIMIT);
const { data: recipes, error } = await query;
if (error) {
  console.error('Erreur lecture recipes :', error.message);
  if (/nutrition_facts/.test(error.message)) {
    console.error('→ Exécute d\'abord le bloc « V2.4 » de supabase/schema.sql dans le SQL Editor Supabase.');
  }
  process.exit(1);
}
console.log(`${recipes.length} recette(s) à calculer${DRY_RUN ? ' (dry-run)' : ''}.`);

await confirmRun({ count: recipes.length, perItemUsd: 0.0015, model: config.anthropicNutritionModel });

// Séquentiel : chaque recette mémorise ses codes CIQUAL, que la suivante réutilise.
let ok = 0;
for (const recipe of recipes) {
  try {
    const known = await getKnownCiqualCodes((recipe.ingredients ?? []).map((i) => i.canonical_name));
    const { facts, codes } = await analyzeRecipeNutrition(recipe, known);
    if (!facts) {
      console.log(`– ${recipe.title} : pas d'ingrédients`);
      continue;
    }
    const ns = facts.nutriscore?.grade ?? '—';
    console.log(
      `✓ ${recipe.title} : ${facts.per_serving.kcal} kcal, ${facts.per_serving.protein_g} g prot. / portion ` +
        `(${facts.servings}${facts.servings_estimated ? ' estimées' : ''}), Nutri-Score ${ns}, ` +
        `couverture ${Math.round(facts.coverage * 100)} %`,
    );
    if (DRY_RUN) {
      for (const l of facts.lines) console.log(`    ${l.grams} g  ${l.name}  →  ${l.ciqual_name ?? '(non rattaché)'}`);
    } else {
      await saveRecipeNutrition(recipe.id, facts, codes);
    }
    ok++;
  } catch (e) {
    console.error(`✗ ${recipe.title} : ${e.message}`);
  }
}
console.log(`Terminé : ${ok}/${recipes.length}.`);
printCostSummary();
