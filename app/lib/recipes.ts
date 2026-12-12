import type { RecipeSummary, Season } from './api';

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
