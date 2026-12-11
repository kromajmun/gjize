import type { RecipeSummary, Season } from './api';

/** Durée totale (préparation + cuisson) en minutes, ou null si inconnue. */
export const totalMinutesOf = (r: Pick<RecipeSummary, 'prep_time_minutes' | 'cook_time_minutes'>) =>
  (r.prep_time_minutes ?? 0) + (r.cook_time_minutes ?? 0) || null;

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

