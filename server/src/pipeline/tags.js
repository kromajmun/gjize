// Critères de recherche d'une recette : saisons et régimes (classés par Claude),
// profil nutritionnel (déduit du Nutri-Score, voir profileFromGrade).
// Partagé par l'extraction à l'import, le script de rattrapage et la route PATCH.

export const SEASONS = ['printemps', 'ete', 'automne', 'hiver'];
export const DIETS = ['vegetarien', 'vegan', 'sans_gluten', 'sans_lactose'];
export const NUTRITIONS = ['healthy', 'equilibre', 'gourmand'];

/** Règles de classement, à ajouter au prompt système d'extraction. */
export const TAGS_PROMPT = `**Critères de recherche** — Renseigne OBLIGATOIREMENT "seasons" et "diets", déduits des ingrédients et de la nature du plat (ce n'est pas de l'invention, c'est du classement : pas besoin de le justifier dans fidelity_comment).
   - "seasons" : saisons où la recette est la plus pertinente, d'après la saisonnalité des produits frais en France (tomate, courgette, fruits rouges → été ; courge, champignons, pomme → automne ; poireau, chou, agrumes, plats mijotés/gratins/raclette → hiver ; asperge, petits pois, radis, fraise → printemps) et l'envie (salade fraîche → printemps/été ; soupe chaude, plat réconfortant → automne/hiver). Une recette sans produit de saison marqué (pâtes au pesto, cookies, sauce soja…) → les 4 saisons.
   - "diets_check" : AVANT de remplir "diets", passe en revue CHAQUE ingrédient et note ceux qui contiennent de la viande/du poisson, un produit animal (œuf, lait, miel), du gluten ou du lactose. Ex : "lait → lactose ; couscous → gluten (blé) ; œuf → animal".
   - "diets" : régimes respectés par la recette TELLE QU'ÉCRITE (pas une variante possible), déduits de "diets_check" : un seul ingrédient fautif exclut le régime. "vegetarien" = ni viande, ni poisson, ni fruits de mer, ni bouillon de viande/poisson, ni gélatine (les œufs et le lait sont autorisés). "vegan" = végétarien ET sans œuf, lait, beurre, crème, fromage, yaourt, miel (ajoute aussi "vegetarien"). "sans_gluten" = ni blé, farine (sauf maïs, riz, sarrasin, pois chiche…), pâtes, pain, pâte feuilletée/brisée, chapelure, semoule, couscous, boulgour, orge, seigle, épeautre, sauce soja classique. "sans_lactose" = ni lait, beurre, crème, fromage (même frais ou feta), yaourt, lait concentré — de vache, chèvre ou brebis, sauf mention « sans lactose » ou lait végétal. Tableau vide si aucun.`;

/** Propriétés à ajouter au schéma du tool save_recipe. */
export const TAGS_SCHEMA_PROPERTIES = {
  seasons: {
    type: 'array',
    items: { type: 'string', enum: SEASONS },
    description: 'Saisons où la recette est la plus pertinente (les 4 si elle convient toute l\'année).',
  },
  diets_check: {
    type: 'string',
    description: 'Revue des ingrédients fautifs pour chaque régime (viande/poisson, produit animal, gluten, lactose), à remplir avant diets.',
  },
  diets: {
    type: 'array',
    items: { type: 'string', enum: DIETS },
    description: 'Régimes respectés par la recette telle qu\'écrite. Vide si aucun.',
  },
};

/**
 * Profil nutritionnel déduit de la lettre du Nutri-Score, pour que le filtre
 * Healthy / Équilibré / Gourmand ne contredise jamais le score affiché.
 * A-B → healthy, C → equilibre, D-E → gourmand ; null sans Nutri-Score.
 */
export function profileFromGrade(grade) {
  if (grade === 'A' || grade === 'B') return 'healthy';
  if (grade === 'C') return 'equilibre';
  if (grade === 'D' || grade === 'E') return 'gourmand';
  return null;
}

const pick = (values, allowed) =>
  Array.isArray(values) ? [...new Set(values.filter((v) => allowed.includes(v)))] : null;

/**
 * Ne garde que les valeurs connues. Renvoie null pour un critère absent, pour
 * que la recette reste « non classée » plutôt que d'enregistrer un faux vide.
 */
export function sanitizeTags({ seasons, diets } = {}) {
  const cleanDiets = pick(diets, DIETS);
  if (cleanDiets?.includes('vegan') && !cleanDiets.includes('vegetarien')) cleanDiets.push('vegetarien');
  const cleanSeasons = pick(seasons, SEASONS);
  return {
    seasons: cleanSeasons && cleanSeasons.length > 0 ? cleanSeasons : cleanSeasons ? [...SEASONS] : null,
    diets: cleanDiets,
  };
}
