// Point de passage unique des appels à Claude : chaque appel est loggé avec ses
// tokens et son coût estimé, et le total depuis le démarrage du process est
// tenu à jour (affiché à la fin des scripts de rattrapage).
//
//   [claude] import          claude-sonnet-4-6  in 3 120 · out 1 480 · cache r 2 900 w 0  ≈ 0,032 $ (total 0,41 $)

import Anthropic from '@anthropic-ai/sdk';
import { config } from '../config.js';

const client = new Anthropic({ apiKey: config.anthropicApiKey });

// Tarifs en $ par million de tokens (grille Anthropic, décembre 2026).
// Cache : écriture = 1,25 × l'entrée, lecture = 0,1 × l'entrée.
// À mettre à jour si les prix ou les modèles changent.
const PRICES = {
  'claude-sonnet-4-6': { input: 3, output: 15 },
  'claude-haiku-5-5': { input: 0.1, output: 0.5 }, // jusqu'à 100K tokens de prompt
};

let totalUsd = 0;
let totalCalls = 0;

/** Coût estimé d'un appel, en dollars (null si le modèle n'est pas dans la grille). */
export function estimateCost(model, usage) {
  const p = PRICES[model];
  if (!p || !usage) return null;
  const perToken = (rate) => rate / 1_000_000;
  return (
    (usage.input_tokens ?? 0) * perToken(p.input) +
    (usage.cache_creation_input_tokens ?? 0) * perToken(p.input * 1.25) +
    (usage.cache_read_input_tokens ?? 0) * perToken(p.input * 0.1) +
    (usage.output_tokens ?? 0) * perToken(p.output)
  );
}

const n = (v) => (v ?? 0).toLocaleString('fr-FR');
export const formatUsd = (v) =>
  `${v.toLocaleString('fr-FR', { minimumFractionDigits: v < 0.1 ? 4 : 2, maximumFractionDigits: v < 0.1 ? 4 : 2 })} $`;

/**
 * client.messages.create + log du coût.
 * @param {string} label - ce que fait l'appel (« import », « nutrition »…)
 * @param {object} params - paramètres de messages.create
 */
export async function createMessage(label, params) {
  const response = await client.messages.create(params);
  const u = response.usage ?? {};
  const cost = estimateCost(params.model, u);
  totalCalls++;
  if (cost !== null) totalUsd += cost;
  console.log(
    `[claude] ${label.padEnd(14)} ${params.model}  in ${n(u.input_tokens)} · out ${n(u.output_tokens)} · ` +
      `cache r ${n(u.cache_read_input_tokens)} w ${n(u.cache_creation_input_tokens)}  ` +
      (cost !== null ? `≈ ${formatUsd(cost)} (total ${formatUsd(totalUsd)})` : '(tarif inconnu)'),
  );
  return response;
}

/** Total des appels depuis le démarrage du process. */
export function usageSummary() {
  return { calls: totalCalls, usd: totalUsd };
}
