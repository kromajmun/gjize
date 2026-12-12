// Regroupements d'ingrédients pour la page « Ingrédients » de l'app.
//
// Le but de cette page est de retrouver des recettes, pas d'être précis sur
// l'ingrédient : on fusionne les variantes (« Chocolat noir » → Chocolat) et
// on masque les ingrédients inutiles pour chercher (eau, sel…). La précision
// reste dans la recette elle-même : rien n'est modifié en base, ni dans
// `recipes.ingredients` ni dans le catalogue `ingredients` (utilisé aussi pour
// la nutrition).
//
// Les règles portent sur le nom canonique normalisé (minuscules, sans
// accents) et s'appliquent aussi aux ingrédients des futurs imports.
// Première règle qui correspond = groupe retenu.

/** Ingrédients masqués : présents partout, aucun intérêt pour chercher une recette. */
const HIDDEN = [
  /^eau$/,
  /^glacons?$/,
  /^(fleur de )?sel$/,
  /^poivre( noir| blanc)?$/,
  /^huile (d'olive|vegetale|neutre|de tournesol|de colza)$/,
  /^sauce$/, // « sauce » sans précision
  /^sauce de poisson/,
  /^huile de sesame/,
  /^ail$/,
  /^beurre$/,
  /^bouillon/,
  /^coriandre en poudre/,
  /^creme liquide/,
  /^echalotes?$/,
  /^(pate )?filo/,
  /^gingembre/,
  /^graines? (de|d')/,
  /^levures?( |$)/,
  /^persil/,
  /^sucrant/,
  // Anciens groupes jugés inutiles pour chercher une recette
  /^fecule/,
  /^maizena/,
  /^herbes/,
  /^origan/,
  /^vinaigre/,
  /^sucres?( |$)/,
  /^vergeoise/,
  /^cassonade/,
];

/**
 * Groupes : `key` stable (sert d'identifiant `g-<key>`), `label` affiché,
 * `canonical` utilisé par l'app pour la saison et l'emoji.
 */
const GROUPS = [
  { key: 'vanille', label: 'Vanille', canonical: 'vanille', match: [/vanille/], except: [/proteine/] },
  { key: 'chocolat', label: 'Chocolat', canonical: 'chocolat', match: [/^chocolat/, /^cacao/] },
  { key: 'cornichon', label: 'Cornichon', canonical: 'cornichon', match: [/cornichon/] },
  { key: 'chapelure', label: 'Chapelure', canonical: 'chapelure', match: [/^chapelure/] },
  {
    key: 'pates',
    label: 'Pâtes',
    canonical: 'pate',
    match: [
      /^pates?$/,
      /^feuilles? de lasagne/,
      /^lasagnes?$/,
      /^spaghettis?$/,
      /^tagliatelles?$/,
      /^penne/,
      /^fusilli/,
      /^linguine/,
      /^orzo$/,
      /^tortellinis?$/,
      /^raviolis?$/,
      /^vermicelles?/,
      /^nouilles?/,
    ],
  },
  {
    key: 'tomate-transformee',
    label: 'Sauce tomate & concentré',
    canonical: 'sauce tomate',
    match: [/^concentre de tomate/, /^sauce tomate/, /^tomates? sechees?/, /^coulis de tomate/, /^passata/],
  },
  { key: 'poivron', label: 'Poivron', canonical: 'poivron', match: [/^poivrons?/] },
  { key: 'oignon', label: 'Oignon', canonical: 'oignon', match: [/^oignons?( |$)/, /^poudre d'oignon/] },
  { key: 'paprika', label: 'Paprika', canonical: 'paprika', match: [/^paprika/] },
  {
    key: 'piment',
    label: 'Piment',
    canonical: 'piment',
    match: [/piment/, /cayenne/],
  },
  { key: 'yaourt', label: 'Yaourt', canonical: 'yaourt', match: [/^yaourts?/] },
  { key: 'fromage', label: 'Fromage', canonical: 'fromage', match: [/^fromages?( |$)/] },
  { key: 'amande', label: 'Amande', canonical: 'amande', match: [/amandes?$/] },
  { key: 'noisette', label: 'Noisette', canonical: 'noisette', match: [/noisettes?$/] },
  { key: 'cacahuete', label: 'Cacahuète', canonical: 'cacahuete', match: [/cacahuetes?$/] },
  { key: 'noix-de-coco', label: 'Noix de coco', canonical: 'noix de coco', match: [/^noix de coco/, /^coco rape/] },
  { key: 'betterave', label: 'Betterave', canonical: 'betterave', match: [/betteraves?/] },
  { key: 'poulet', label: 'Poulet', canonical: 'poulet', match: [/poulet/] },
  {
    key: 'proteine-poudre',
    label: 'Protéine en poudre',
    canonical: 'proteine',
    match: [/^proteines? (a la |en poudre|whey)/, /^whey/],
  },
];

export function normalizeName(name) {
  return String(name ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function isHiddenIngredient(canonicalName) {
  const n = normalizeName(canonicalName);
  return HIDDEN.some((re) => re.test(n));
}

/** Groupe d'un ingrédient, ou null s'il reste seul. */
export function groupOf(canonicalName) {
  const n = normalizeName(canonicalName);
  return (
    GROUPS.find(
      (g) => g.match.some((re) => re.test(n)) && !(g.except ?? []).some((re) => re.test(n)),
    ) ?? null
  );
}

export const GROUP_ID_PREFIX = 'g-';

export function groupByKey(key) {
  return GROUPS.find((g) => g.key === key) ?? null;
}
