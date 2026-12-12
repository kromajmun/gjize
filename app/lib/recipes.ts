import type { RecipeSummary, Season } from './api';
import { agree } from './plural';

/** Durée totale (préparation + cuisson + repos) en minutes, ou null si inconnue. */
export const totalMinutesOf = (
  r: Pick<RecipeSummary, 'prep_time_minutes' | 'cook_time_minutes'> & { rest_time_minutes?: number | null },
) => (r.prep_time_minutes ?? 0) + (r.cook_time_minutes ?? 0) + (r.rest_time_minutes ?? 0) || null;

/** Saison météorologique du jour (mars–mai = printemps, etc.). */
export const currentSeason = (date = new Date()): Season => {
  const m = date.getMonth(); // 0 = janvier
  if (m >= 2 && m <= 4) return 'printemps';
  if (m >= 5 && m <= 7) return 'ete';
  if (m >= 8 && m <= 10) return 'automne';
  return 'hiver';
};

/** Copie mélangée (Fisher–Yates). */
export function shuffle<T>(items: readonly T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}


/**
 * Température du four, lue dans les étapes (« Préchauffer le four à 200°C »,
 * « thermostat 6 », « 180 degrés »). Pas de colonne dédiée : l'extraction
 * écrit déjà la température dans les étapes, ça marche donc aussi pour les
 * recettes existantes. Renvoie les températures distinctes en °C, dans l'ordre
 * d'apparition (ex. [220, 180] pour « saisir à 220 puis baisser à 180 »),
 * ou [] si la recette ne passe pas au four.
 */
export function ovenTemperatures(steps: readonly string[]): number[] {
  const temps: number[] = [];
  const push = (t: number) => {
    if (t >= 50 && t <= 300 && !temps.includes(t)) temps.push(t);
  };
  for (const step of steps) {
    const s = step.toLowerCase();
    // Les °C d'une étape sans four (sucre cuit, friture, sous-vide…) ne comptent pas.
    const ovenContext = /four|enfourn|préchauff|prechauff|thermostat|chaleur tournante/.test(s);
    if (!ovenContext) continue;
    for (const m of s.matchAll(/(\d{2,3})\s*(?:°|degrés|degres)\s*c?/g)) push(Number(m[1]));
    for (const m of s.matchAll(/(?:thermostat|th\.?)\s*(\d{1,2})(?![\d°])/g)) push(Number(m[1]) * 30);
  }
  return temps;
}

// Durées (« 15 minutes », « 1 h 30 », « 5 à 10 min », « 30 secondes »),
// températures (« 180 °C », « 200 degrés », « thermostat 6 ») et niveaux de feu
// (« feu moyen-vif », « à feu doux »).
const NUM = String.raw`\d+(?:[.,]\d+)?`;
const RANGE = String.raw`${NUM}(?:\s*(?:à|-|–|ou)\s*${NUM})?`;
const DURATION = String.raw`${RANGE}\s*(?:h(?:eures?)?(?:\s*\d{1,2}(?:\s*min(?:utes?)?)?)?|min(?:utes?)?|mn|s(?:ec(?:ondes?)?)?)\b`;
const TEMPERATURE = String.raw`${RANGE}\s*(?:°\s*C?|degrés(?:\s*C)?|degres)|(?:thermostat|th\.)\s*${RANGE}`;
const HEAT = String.raw`feu\s+(?:très\s+)?(?:doux|moyen(?:-(?:doux|vif|fort))?|vif|fort|moyen\s+(?:doux|vif|fort))`;
const HIGHLIGHT_RE = new RegExp(`(${TEMPERATURE}|${DURATION}|${HEAT})`, 'gi');

/**
 * Découpe une étape en segments, `strong` sur les informations clés (durées,
 * températures, niveaux de feu) pour les repérer d'un coup d'œil en cuisine.
 */
export function highlightStep(step: string): { text: string; strong: boolean }[] {
  const out: { text: string; strong: boolean }[] = [];
  let last = 0;
  for (const m of step.matchAll(HIGHLIGHT_RE)) {
    const start = m.index ?? 0;
    // Évite de couper un mot (« 2 sachets » ne doit pas matcher « 2 s »).
    const after = step[start + m[0].length];
    if (after && /[a-zà-ÿ]/i.test(after)) continue;
    if (start > last) out.push({ text: step.slice(last, start), strong: false });
    out.push({ text: m[0], strong: true });
    last = start + m[0].length;
  }
  if (last < step.length) out.push({ text: step.slice(last), strong: false });
  return out;
}

/** Durée lisible : 45 → « 45 min », 60 → « 1 h », 90 → « 1 h 30 ». */
export function formatDuration(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `${h} h ${String(m).padStart(2, '0')}` : `${h} h`;
}

/**
 * Équivalent AirFryer d'une cuisson au four, règle d'usage : −20 °C (plafonné à
 * 200 °C, le maximum courant) et environ −20 % de temps, en surveillant la fin.
 */
export function airFryerEquivalent(ovenTemps: number[], cookMinutes: number | null | undefined) {
  const temps = ovenTemps.map((t) => Math.min(200, Math.round((t - 20) / 5) * 5));
  const minutes = cookMinutes ? Math.max(1, Math.round(cookMinutes * 0.8)) : null;
  return { temps, minutes };
}

/** Arrondi lisible d'une quantité mise à l'échelle : 1,5 · 12 · 135 · 1 250. */
const roundQty = (q: number) => {
  if (q >= 100) return Math.round(q / 5) * 5;
  if (q >= 10) return Math.round(q);
  if (q >= 1) return Math.round(q * 4) / 4;
  return Math.round(q * 100) / 100;
};

const METRIC_UNIT = /^(m?g|kg|[mcd]?l)$/i;
const FRACTIONS: Record<string, string> = { '0.25': '¼', '0.5': '½', '0.75': '¾' };
const formatDecimal = (v: number) => v.toLocaleString('fr-FR', { maximumFractionDigits: 2 });
/** Hors grammes / litres, « ¼ oignon » ou « 1 ½ c. à soupe » se lisent mieux qu'un décimal. */
const formatFraction = (v: number) => {
  const whole = Math.floor(v);
  const frac = FRACTIONS[String(Math.round((v - whole) * 100) / 100)];
  if (!frac) return formatDecimal(v);
  return whole > 0 ? `${whole} ${frac}` : frac;
};

/**
 * Quantité affichée et nom accordé. « pièce » n'apporte rien devant le nom :
 * « 2 jaunes d'œuf » plutôt que « 2 pièce jaunes d'œuf ». Le nombre s'accorde
 * sur l'unité quand c'est un mot (« 2 gousses »), sinon sur le nom (« 1 œuf »).
 */
export const formatIngredient = (
  quantity: number | null | undefined,
  rawUnit: string | null | undefined,
  name: string,
  factor = 1,
): { qty: string; name: string } => {
  const unit = (rawUnit && /^pi[eè]ces?$/i.test(rawUnit.trim()) ? '' : rawUnit?.trim()) ?? '';
  if (quantity == null) return { qty: unit, name };
  const value = factor === 1 ? quantity : roundQty(quantity * factor);
  if (METRIC_UNIT.test(unit)) return { qty: `${formatDecimal(value)} ${unit}`, name };
  const number = formatFraction(value);
  if (!unit) return { qty: number, name: agree(name, value) };
  return { qty: `${number} ${agree(unit, value)}`, name };
};

/**
 * Durée en secondes d'un segment repéré par `highlightStep` (« 10 min »,
 * « 1 h 30 », « 30 secondes »), ou null si ce n'est pas une durée (température,
 * feu). Pour une fourchette (« 5 à 10 min ») on garde la borne basse : c'est
 * le moment où il faut aller vérifier.
 */
export function durationSeconds(text: string): number | null {
  const t = text.toLowerCase().replace(/,/g, '.');
  const m = t.match(/^(\d+(?:\.\d+)?)(?:\s*(?:à|-|–|ou)\s*\d+(?:\.\d+)?)?\s*(h|mi|mn|s)\D*(\d{1,2})?/);
  if (!m) return null;
  const n = Number(m[1]);
  const seconds = m[2] === 'h' ? n * 3600 + (m[3] ? Number(m[3]) * 60 : 0) : m[2] === 's' ? n : n * 60;
  return seconds > 0 ? Math.round(seconds) : null;
}

/** Compte à rebours lisible : 95 → « 1:35 », 3725 → « 1:02:05 ». */
export function formatCountdown(totalSeconds: number): string {
  const s = Math.max(0, Math.ceil(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}

const normalizeWords = (s: string) =>
  s
    .toLowerCase()
    .replace(/œ/g, 'oe')
    .replace(/æ/g, 'ae')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .split(/[^a-z]+/)
    .filter(Boolean);
const NAME_FILLERS = new Set([
  'de', 'du', 'des', 'la', 'le', 'les', 'un', 'une', 'et', 'ou', 'au', 'aux', 'en', 'pour', 'avec', 'sans',
  'sur', 'frais', 'fraiche', 'fraiches', 'gros', 'grosse', 'petit', 'petite', 'petits', 'bio', 'extra', 'fin', 'fine',
]);
const stem = (w: string) => (w.length > 3 ? w.replace(/[sx]$/, '') : w);
/** Mot de tête d'un nom d'ingrédient (« jaunes d'œuf » → « jaune », « gros sel » → « sel »). */
const headWord = (name: string) => normalizeWords(name).find((w) => w.length >= 3 && !NAME_FILLERS.has(w));

/**
 * L'étape mentionne-t-elle cet ingrédient ? On cherche le mot de tête de l'un
 * de ses noms (brut, catalogue…) dans l'étape, accents, casse et pluriel
 * ignorés : « Ajouter les oignons émincés » ↔ « oignon jaune ».
 */
export function stepMentions(step: string, names: (string | null | undefined)[]): boolean {
  const words = new Set(normalizeWords(step).map(stem));
  return names.some((n) => {
    const head = n ? headWord(n) : undefined;
    return head ? words.has(stem(head)) : false;
  });
}

/** Normalisation d'un mot pour la comparaison (minuscules, sans accents, œ → oe). */
const normWord = (w: string) =>
  w.toLowerCase().replace(/œ/g, 'oe').replace(/æ/g, 'ae').normalize('NFD').replace(/[̀-ͯ]/g, '');
const LINKERS = new Set(['de', 'd', 'du', 'des', 'l', 'la', 'le', 'a', 'au', 'aux', 'en']);

/**
 * Découpe un texte en segments ; `ingredient` donne, pour un nom d'ingrédient
 * cité, sa position dans `ingredientNames` (null ailleurs)
 * (« les **pois chiches** soient dorés »). On part du mot de tête d'un nom
 * (cf. `stepMentions`) et on prolonge tant que les mots suivants appartiennent
 * au même nom, en traversant « de / d' » s'il y a un mot du nom derrière
 * (« **jaunes d'œufs** »).
 */
export function markIngredients(
  text: string,
  ingredientNames: (string | null | undefined)[][],
): { text: string; ingredient: number | null }[] {
  const words = [...text.matchAll(/\p{L}+/gu)].map((m) => ({
    start: m.index ?? 0,
    end: (m.index ?? 0) + m[0].length,
    stem: stem(normWord(m[0])),
  }));
  const vocab = ingredientNames.map((names) => {
    const heads = new Set<string>();
    const all = new Set<string>();
    for (const n of names) {
      if (!n) continue;
      const head = headWord(n);
      if (head) heads.add(stem(head));
      for (const w of normalizeWords(n)) if (!NAME_FILLERS.has(w) && w.length >= 2) all.add(stem(w));
    }
    return { heads, all };
  });
  // Entre deux mots d'un même nom, seuls des espaces, apostrophes ou tirets.
  const joined = (a: number, b: number) => /^[\s'’-]*$/.test(text.slice(words[a].end, words[b].start));

  const spans: [number, number, number][] = [];
  for (let i = 0; i < words.length; i++) {
    const vi = vocab.findIndex((x) => x.heads.has(words[i].stem));
    if (vi < 0) continue;
    const v = vocab[vi];
    let last = i;
    for (let j = i + 1; j < words.length && joined(j - 1, j); j++) {
      if (v.all.has(words[j].stem)) last = j;
      else if (!LINKERS.has(words[j].stem)) break;
    }
    spans.push([words[i].start, words[last].end, vi]);
    i = last;
  }

  const out: { text: string; ingredient: number | null }[] = [];
  let pos = 0;
  for (const [a, b, vi] of spans) {
    if (a > pos) out.push({ text: text.slice(pos, a), ingredient: null });
    out.push({ text: text.slice(a, b), ingredient: vi });
    pos = b;
  }
  if (pos < text.length) out.push({ text: text.slice(pos), ingredient: null });
  return out;
}
