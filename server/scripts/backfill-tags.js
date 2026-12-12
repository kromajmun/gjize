// Rattrapage des critères de recherche (saisons, régimes)
// sur les recettes existantes, via Claude.
//
// Par défaut, ne traite que les recettes pas encore classées (seasons NULL).
// Le profil Healthy / Équilibré / Gourmand vient du Nutri-Score (backfill-nutrition.js).
// Idempotent : on peut le relancer sans risque.
//
// Usage : depuis server/
//   node scripts/backfill-tags.js            → recettes non classées
//   node scripts/backfill-tags.js --all      → reclasse toutes les recettes
//   node scripts/backfill-tags.js --dry-run  → affiche sans écrire en base

import 'dotenv/config';
import { createMessage } from '../src/lib/claude.js';
import { confirmRun, printCostSummary } from './lib/confirm.js';
import { getSupabase } from '../src/db/supabase.js';
import { config } from '../src/config.js';
import { TAGS_PROMPT, TAGS_SCHEMA_PROPERTIES, sanitizeTags } from '../src/pipeline/tags.js';

const ALL = process.argv.includes('--all');
const DRY_RUN = process.argv.includes('--dry-run');
const CONCURRENCY = 4;

const supabase = getSupabase();
if (!supabase) {
  console.error('Supabase non configuré.');
  process.exit(1);
}

let query = supabase.from('recipes').select('id, title, meal_type, ingredients, steps');
if (!ALL) query = query.is('seasons', null);
const { data: recipes, error } = await query;
if (error) {
  console.error('Erreur lecture recipes :', error.message);
  if (/column .* does not exist/.test(error.message)) {
    console.error('→ Exécute d\'abord le bloc « V2.1 » de supabase/schema.sql dans le SQL Editor Supabase.');
  }
  process.exit(1);
}
console.log(`${recipes.length} recette(s) à classer${DRY_RUN ? ' (dry-run)' : ''}.`);

const SYSTEM = `Tu classes des recettes de cuisine pour un moteur de recherche. Tu reçois le titre, le type, les ingrédients et les étapes d'une recette.

${TAGS_PROMPT}

Appelle TOUJOURS le tool "classify_recipe".`;

const TOOL = {
  name: 'classify_recipe',
  description: 'Enregistre les critères de recherche de la recette.',
  input_schema: {
    type: 'object',
    properties: TAGS_SCHEMA_PROPERTIES,
    required: ['seasons', 'diets_check', 'diets'],
  },
};

async function classify(recipe) {
  const ingredients = (recipe.ingredients ?? [])
    .map((i) => [i.quantity, i.unit, i.name].filter((x) => x !== null && x !== undefined && x !== '').join(' '))
    .join('\n- ');
  const steps = (recipe.steps ?? []).map((s, i) => `${i + 1}. ${s}`).join('\n');
  const response = await createMessage('tags', {
    model: config.anthropicModel,
    max_tokens: 1024,
    system: [{ type: 'text', text: SYSTEM, cache_control: { type: 'ephemeral' } }],
    tools: [TOOL],
    tool_choice: { type: 'tool', name: 'classify_recipe' },
    messages: [
      {
        role: 'user',
        content: `Titre : ${recipe.title}\nType : ${recipe.meal_type}\n\nIngrédients :\n- ${ingredients}\n\nÉtapes :\n${steps}`,
      },
    ],
  });
  const toolUse = response.content.find((b) => b.type === 'tool_use');
  if (!toolUse) throw new Error('pas de tool_use');
  return sanitizeTags(toolUse.input);
}

let done = 0;
let failed = 0;
const queue = [...recipes];
async function worker() {
  while (queue.length > 0) {
    const recipe = queue.shift();
    try {
      const tags = await classify(recipe);
      if (!DRY_RUN) {
        const { error: upErr } = await supabase.from('recipes').update(tags).eq('id', recipe.id);
        if (upErr) throw new Error(upErr.message);
      }
      done++;
      console.log(
        `✓ [${done + failed}/${recipes.length}] ${recipe.title} → ${tags.seasons.join(', ')} · ${tags.diets.join(', ') || '—'}`,
      );
    } catch (err) {
      failed++;
      console.error(`✗ [${done + failed}/${recipes.length}] ${recipe.title} : ${err.message}`);
    }
  }
}
await confirmRun({ count: recipes.length, perItemUsd: 0.014, model: config.anthropicModel });
await Promise.all(Array.from({ length: CONCURRENCY }, worker));
console.log(`\nTerminé : ${done} classée(s), ${failed} échec(s).`);
printCostSummary();
