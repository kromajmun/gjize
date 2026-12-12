// Rattrapage du nombre de portions sur les recettes qui n'en ont pas, via Claude.
// Il sert au sélecteur de portions de la fiche recette (mise à l'échelle des quantités).
// Les portions déjà enregistrées ne sont jamais modifiées.
//
// Usage : depuis server/
//   node scripts/backfill-servings.js            → recettes sans portions
//   node scripts/backfill-servings.js --dry-run  → affiche sans écrire en base
//   node scripts/backfill-servings.js --limit=5  → n'en traite que 5 (pour tester)

import 'dotenv/config';
import { createMessage } from '../src/lib/claude.js';
import { confirmRun, printCostSummary } from './lib/confirm.js';
import { getSupabase } from '../src/db/supabase.js';
import { config } from '../src/config.js';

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
  .select('id, title, meal_type, ingredients, steps')
  .is('servings', null)
  .order('created_at', { ascending: false });
if (LIMIT) query = query.limit(LIMIT);
const { data: recipes, error } = await query;
if (error) {
  console.error('Erreur lecture recipes :', error.message);
  process.exit(1);
}
console.log(`${recipes.length} recette(s) sans portions${DRY_RUN ? ' (dry-run)' : ''}.`);

const SYSTEM = `Tu estimes le nombre de portions de recettes de cuisine. Tu reçois le titre, le type, les ingrédients et les étapes.

- Si les étapes ou le titre indiquent le nombre de portions ou de pièces servies (« pour 4 », « 12 cookies », « 2 bols »), reprends-le.
- Sinon ESTIME-LE d'après les quantités : ≈ 350-450 g par portion de plat, une part de dessert ≈ 100-150 g, un moule à gâteau ≈ 8 parts, une boisson = un verre.
- Un entier entre 1 et 24.

Appelle TOUJOURS le tool "save_servings".`;

const TOOL = {
  name: 'save_servings',
  description: 'Enregistre le nombre de portions.',
  input_schema: {
    type: 'object',
    properties: { servings: { type: 'integer', description: 'Nombre de portions.' } },
    required: ['servings'],
  },
};

async function estimate(recipe) {
  const ingredients = (recipe.ingredients ?? [])
    .map((i) => [i.quantity, i.unit, i.name].filter((x) => x !== null && x !== undefined && x !== '').join(' '))
    .join('\n- ');
  const steps = (recipe.steps ?? []).map((s, i) => `${i + 1}. ${s}`).join('\n');
  const response = await createMessage('portions', {
    model: config.anthropicModel,
    max_tokens: 128,
    system: [{ type: 'text', text: SYSTEM, cache_control: { type: 'ephemeral' } }],
    tools: [TOOL],
    tool_choice: { type: 'tool', name: 'save_servings' },
    messages: [
      {
        role: 'user',
        content: [
          `Titre : ${recipe.title}`,
          `Type : ${recipe.meal_type}`,
          `\nIngrédients :\n- ${ingredients}`,
          `\nÉtapes :\n${steps || '(aucune étape)'}`,
        ].join('\n'),
      },
    ],
  });
  const toolUse = response.content.find((b) => b.type === 'tool_use');
  const n = toolUse?.input?.servings;
  if (!Number.isInteger(n) || n < 1 || n > 24) throw new Error(`réponse invalide : ${JSON.stringify(toolUse?.input)}`);
  return n;
}

let done = 0;
let failed = 0;
const queue = [...recipes];
async function worker() {
  while (queue.length > 0) {
    const recipe = queue.shift();
    try {
      const servings = await estimate(recipe);
      if (!DRY_RUN) {
        // .is('servings', null) : ne jamais écraser une valeur posée entre-temps.
        const { error: upErr } = await supabase.from('recipes').update({ servings }).eq('id', recipe.id).is('servings', null);
        if (upErr) throw new Error(upErr.message);
      }
      done++;
      console.log(`✓ [${done + failed}/${recipes.length}] ${recipe.title} → ${servings} portion(s)`);
    } catch (err) {
      failed++;
      console.error(`✗ [${done + failed}/${recipes.length}] ${recipe.title} : ${err.message}`);
    }
  }
}
await confirmRun({ count: recipes.length, perItemUsd: 0.005, model: config.anthropicModel });
await Promise.all(Array.from({ length: CONCURRENCY }, worker));
console.log(`\nTerminé : ${done} recette(s), ${failed} échec(s).`);
printCostSummary();
