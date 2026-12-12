// Temps d'une recette : préparation, cuisson, repos. Partagé par l'extraction
// à l'import et le script de rattrapage (scripts/backfill-times.js).

/** Règles pour le prompt système. */
export const TIMES_PROMPT = `**Temps** — Renseigne OBLIGATOIREMENT prep_time_minutes, cook_time_minutes, rest_time_minutes et times_estimated.
   - Si la source donne explicitement un temps, reprends-le tel quel.
   - Sinon ESTIME-LE de façon réaliste pour une personne qui cuisine à la maison, à partir des ingrédients et des étapes : c'est attendu, pas de l'invention. Ne mentionne pas l'estimation des temps dans fidelity_comment.
   - "prep_time_minutes" : temps actif hors cuisson (éplucher, couper, mélanger, façonner, dresser). Minimum 5.
   - "cook_time_minutes" : temps de cuisson (four, poêle, casserole, friteuse, airfryer, ébullition). Somme des cuissons successives si plusieurs. 0 si la recette ne cuit pas (salade, tartare, smoothie).
   - "rest_time_minutes" : attente passive écrite dans les étapes ou la source (frigo, congélateur, levée de pâte, marinade, infusion, refroidissement, prise). Prends la durée minimale indiquée (« au moins 2 heures » → 120, « une nuit » → 480). 0 si aucune attente n'est mentionnée : n'invente pas de repos.
   - "times_estimated" : true si tu as estimé prep_time_minutes ou cook_time_minutes (au moins l'un des deux n'était pas donné par la source), false sinon.`;

/** Propriétés du schéma de tool. */
export const TIMES_SCHEMA_PROPERTIES = {
  prep_time_minutes: { type: 'integer', description: 'Temps de préparation active en minutes (donné par la source, sinon estimé).' },
  cook_time_minutes: { type: 'integer', description: 'Temps de cuisson en minutes (donné, sinon estimé ; 0 si aucune cuisson).' },
  rest_time_minutes: { type: 'integer', description: 'Temps de repos/attente passive en minutes écrit dans la recette (0 si aucun).' },
  times_estimated: { type: 'boolean', description: 'true si la préparation ou la cuisson a été estimée.' },
};

export const TIMES_REQUIRED = ['prep_time_minutes', 'cook_time_minutes', 'rest_time_minutes', 'times_estimated'];

const minutes = (v, max) => (Number.isInteger(v) && v >= 0 && v <= max ? v : null);

/** Ne garde que des durées plausibles (entiers positifs, bornés). */
export function sanitizeTimes({ prep_time_minutes, cook_time_minutes, rest_time_minutes, times_estimated } = {}) {
  return {
    prep_time_minutes: minutes(prep_time_minutes, 24 * 60),
    cook_time_minutes: minutes(cook_time_minutes, 24 * 60),
    rest_time_minutes: minutes(rest_time_minutes, 7 * 24 * 60),
    times_estimated: times_estimated === true,
  };
}
