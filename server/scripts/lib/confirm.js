// Garde-fou des scripts qui appellent Claude : annonce le nombre d'appels et le
// coût estimé, puis attend un « o » avant de lancer. `--yes` saute la question
// (utile hors terminal interactif). Affiche le coût réel à la fin.

import readline from 'node:readline/promises';
import { formatUsd, usageSummary } from '../../src/lib/claude.js';

/**
 * @param {{ count: number, perItemUsd: number, model: string, what: string }} opts
 *   count      : nombre d'appels à Claude prévus
 *   perItemUsd : coût moyen estimé d'un appel, en dollars
 *   what       : ce qui est traité (« recette(s) », « appel »…)
 */
export async function confirmRun({ count, perItemUsd, model, what = 'recette(s)' }) {
  if (count === 0) return;
  console.log(
    `\n→ ${count} ${what} à envoyer à Claude (${model}), environ ${formatUsd(perItemUsd)} chacune : ` +
      `≈ ${formatUsd(count * perItemUsd)} au total (estimation).`,
  );
  if (process.argv.includes('--dry-run')) {
    console.log('  --dry-run : rien n\'est écrit en base, mais les appels à Claude sont bien facturés.');
  }
  if (process.argv.includes('--yes')) return;
  if (!process.stdin.isTTY) {
    console.error('Pas de terminal interactif pour confirmer : relance avec --yes pour lancer quand même.');
    process.exit(1);
  }
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const answer = (await rl.question('Continuer ? (o/N) ')).trim().toLowerCase();
  rl.close();
  if (!['o', 'oui', 'y', 'yes'].includes(answer)) {
    console.log('Annulé, aucun appel à Claude.');
    process.exit(0);
  }
}

/** Coût réel cumulé, à appeler en fin de script. */
export function printCostSummary() {
  const { calls, usd } = usageSummary();
  console.log(`Coût Claude réel : ${formatUsd(usd)} pour ${calls} appel(s).`);
}
