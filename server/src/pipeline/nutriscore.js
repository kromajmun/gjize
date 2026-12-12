// Nutri-Score — algorithme 2023 (mise à jour du comité scientifique, en
// vigueur depuis 2024). Seuils repris de l'implémentation de référence
// d'Open Food Facts (lib/ProductOpener/Nutriscore.pm, *_2023).
//
// Toutes les valeurs d'entrée sont pour 100 g (ou 100 ml pour une boisson).
// On n'implémente que les algorithmes « aliments généraux » et « boissons » :
// la catégorie « matières grasses, noix et graines » vise les produits bruts
// (huiles, beurre), pas des recettes.

const THRESHOLDS = {
  energy: [335, 670, 1005, 1340, 1675, 2010, 2345, 2680, 3015, 3350], // kJ
  sugars: [3.4, 6.8, 10, 14, 17, 20, 24, 27, 31, 34, 37, 41, 44, 48, 51], // g
  saturated_fat: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], // g
  salt: [0.2, 0.4, 0.6, 0.8, 1, 1.2, 1.4, 1.6, 1.8, 2, 2.2, 2.4, 2.6, 2.8, 3, 3.2, 3.4, 3.6, 3.8, 4], // g
  fruits_vegetables_legumes: [40, 60, 80, 80, 80], // % → 0, 1, 2 ou 5 points
  fiber: [3.0, 4.1, 5.2, 6.3, 7.4], // g
  proteins: [2.4, 4.8, 7.2, 9.6, 12, 14, 17], // g
};

const BEVERAGE_THRESHOLDS = {
  ...THRESHOLDS,
  energy: [30, 90, 150, 210, 240, 270, 300, 330, 360, 390],
  sugars: [0.5, 2, 3.5, 5, 6, 7, 8, 9, 10, 11],
  fruits_vegetables_legumes: [40, 40, 60, 60, 80, 80],
  proteins: [1.2, 1.5, 1.8, 2.1, 2.4, 2.7, 3.0],
};

/** Nombre de seuils strictement dépassés. */
const points = (value, thresholds) => thresholds.filter((t) => (value ?? 0) > t).length;

/**
 * @param {object} per100 - { energy_kj, sugars_g, sat_fat_g, salt_g, fiber_g, protein_g, fvl_pct }
 * @param {{ beverage?: boolean }} [opts]
 * @returns {{ score: number, grade: 'A'|'B'|'C'|'D'|'E', beverage: boolean, negative: number, positive: number }}
 */
export function computeNutriScore(per100, { beverage = false } = {}) {
  const t = beverage ? BEVERAGE_THRESHOLDS : THRESHOLDS;

  const negative =
    points(per100.energy_kj, t.energy) +
    points(per100.sugars_g, t.sugars) +
    points(per100.sat_fat_g, t.saturated_fat) +
    points(per100.salt_g, t.salt);

  // Les protéines ne comptent que si les points négatifs restent sous 11
  // (toujours pour une boisson).
  const countProteins = beverage || negative < 11;
  const positive =
    points(per100.fiber_g, t.fiber) +
    points(per100.fvl_pct, t.fruits_vegetables_legumes) +
    (countProteins ? points(per100.protein_g, t.proteins) : 0);

  const score = negative - positive;
  return { score, grade: grade(score, beverage), beverage, negative, positive };
}

function grade(score, beverage) {
  if (beverage) {
    if (score <= 2) return 'B'; // A est réservé à l'eau
    if (score <= 6) return 'C';
    if (score <= 9) return 'D';
    return 'E';
  }
  if (score <= 0) return 'A';
  if (score <= 2) return 'B';
  if (score <= 10) return 'C';
  if (score <= 18) return 'D';
  return 'E';
}
