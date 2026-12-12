// Rattrapage des temps (préparation, cuisson, repos) sur les recettes existantes,
// via Claude. Les temps déjà enregistrés (donnés par la source) sont conservés :
// Claude ne remplit que les manquants et lit le repos dans les étapes.
//
// Par défaut, ne traite que les recettes jamais analysées (rest_time_minutes NULL).
// Idempotent : on peut le relancer sans risque.
//
// Usage : depuis server/
//   node scripts/backfill-times.js            → recettes pas encore analysées
//   node scripts/backfill-times.js --all      → toutes les recettes
//   node scripts/backfill-times.js --dry-run  → affiche sans écrire en base
//   node scripts/backfill-times.js --limit=5  → n'en traite que 5 (pour tester)

import 'dotenv/config';
import { createMessage } from '../src/lib/claude.js';
import { confirmRun, printCostSummary } from './lib/confirm.js';
import { getSupabase } from '../src/db/supabase.js';
import { config } from '../src/config.js';
import { TIMES_PROMPT, TIMES_REQUIRED, TIMES_SCHEMA_PROPERTIES, sanitizeTimes } from '../src/pipeline/times.js';

const ALL = process.argv.includes('--all');
const DRY_RUN = process.argv.includes('--dry-run');
const LIMIT = Number(process.argv.find((a) => a.startsWith('--limit='))?.split('=')[1]) || null;
const CONCURRENCY = 4;

const supabase = getSupabase();
if (!supabase) {
  console.error('Supabase non configuré.');
  process.exit(1);
}

let query = supabase
  .from('recipes')
  .select('id, title, meal_type, servings, prep_time_minutes, cook_time_minutes, ingredients, steps')
  .order('created_at', { ascending: false });
if (!ALL) query = query.is('rest_time_minutes', null);
if (LIMIT) query = query.limit(LIMIT);
const { data: recipes, error } = await query;
if (error) {
  console.error('Erreur lecture recipes :', error.message);
  if (/rest_time_minutes/.test(error.message)) {
    console.error('→ Exécute d\'abord le bloc « V2.4 » de supabase/schema.sql dans le SQL Editor Supabase.');
  }
  process.exit(1);
}
console.log(`${recipes.length} recette(s) à analyser${DRY_RUN ? ' (dry-run)' : ''}.`);

const SYSTEM = `Tu estimes les temps de recettes de cuisine. Tu reçois le titre, le type, les portions, les ingrédients, les étapes et les temps déjà connus d'une recette.

Les temps marqués « connu » viennent de la source : recopie-les à l'identique.

${TIMES_PROMPT}

Appelle TOUJOURS le tool "save_times".`;

const TOOL = {
  name: 'save_times',
  description: 'Enregistre les temps de la recette.',
  input_schema: { type: 'object', properties: TIMES_SCHEMA_PROPERTIES, required: TIMES_REQUIRED },
};

const known = (v) => (v == null ? 'inconnu' : `${v} min (connu)`);

async function estimate(recipe) {
  const ingredients = (recipe.ingredients ?? [])
    .map((i) => [i.quantity, i.unit, i.name].filter((x) => x !== null && x !== undefined && x !== '').join(' '))
    .join('\n- ');
  const steps = (recipe.steps ?? []).map((s, i) => `${i + 1}. ${s}`).join('\n');
  const response = await createMessage('temps', {
    model: config.anthropicModel,
    max_tokens: 512,
    system: [{ type: 'text', text: SYSTEM, cache_control: { type: 'ephemeral' } }],
    tools: [TOOL],
    tool_choice: { type: 'tool', name: 'save_times' },
    messages: [
      {
        role: 'user',
        content: [
          `Titre : ${recipe.title}`,
          `Type : ${recipe.meal_type}`,
          `Portions : ${recipe.servings ?? 'inconnu'}`,
          `Préparation : ${known(recipe.prep_time_minutes)}`,
          `Cuisson : ${known(recipe.cook_time_minutes)}`,
          `\nIngrédients :\n- ${ingredients}`,
          `\nÉtapes :\n${steps || '(aucune étape)'}`,
        ].join('\n'),
      },
    ],
  });
  const toolUse = response.content.find((b) => b.type === 'tool_use');
  if (!toolUse) throw new Error('pas de tool_use');
  const t = sanitizeTimes(toolUse.input);

  // Les temps de la source restent la référence, quoi que réponde Claude.
  const prep = recipe.prep_time_minutes ?? t.prep_time_minutes;
  const cook = recipe.cook_time_minutes ?? t.cook_time_minutes;
  return {
    prep_time_minutes: prep,
    cook_time_minutes: cook,
    rest_time_minutes: t.rest_time_minutes ?? 0,
    times_estimated:
      (recipe.prep_time_minutes == null && prep != null) || (recipe.cook_time_minutes == null && cook != null),
  };
}

const fmt = (v, was) => `${v ?? '?'}${was == null && v != null ? '*' : ''}`;

let done = 0;
let failed = 0;
const queue = [...recipes];
async function worker() {
  while (queue.length > 0) {
    const recipe = queue.shift();
    try {
      const times = await estimate(recipe);
      if (!DRY_RUN) {
        const { error: upErr } = await supabase.from('recipes').update(times).eq('id', recipe.id);
        if (upErr) throw new Error(upErr.message);
      }
      done++;
      console.log(
        `✓ [${done + failed}/${recipes.length}] ${recipe.title} → prépa ${fmt(times.prep_time_minutes, recipe.prep_time_minutes)} · cuisson ${fmt(times.cook_time_minutes, recipe.cook_time_minutes)} · repos ${times.rest_time_minutes}`,
      );
    } catch (err) {
      failed++;
      console.error(`✗ [${done + failed}/${recipes.length}] ${recipe.title} : ${err.message}`);
    }
  }
}
await confirmRun({ count: recipes.length, perItemUsd: 0.011, model: config.anthropicModel });
await Promise.all(Array.from({ length: CONCURRENCY }, worker));
console.log(`\nTerminé : ${done} recette(s), ${failed} échec(s). (* = estimé)`);
printCostSummary();
