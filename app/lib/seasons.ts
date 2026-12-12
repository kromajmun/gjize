// Saisonnalité des fruits & légumes (France métropolitaine), pour afficher une
// étiquette à côté des ingrédients. Les ingrédients non saisonniers (sel,
// farine, pâtes…) n'ont pas d'étiquette.
//
// Source : calendrier ADEME / Impact CO2 (impactco2.fr/outils/fruitsetlegumes).
// Une saison compte si au moins 2 de ses 3 mois sont de saison (ou 1 mois si
// le produit n'a qu'une saison très courte). Printemps = mars–mai, été =
// juin–août, automne = sept.–nov., hiver = déc.–fév.
// Les produits absents de l'ADEME (herbes, pomme de terre…) restent estimés.

export type Season = 'printemps' | 'ete' | 'automne' | 'hiver';

export const SEASON_LABELS: Record<Season, { label: string; emoji: string; color: string; bg: string }> = {
  printemps: { label: 'Printemps', emoji: '🌱', color: '#3F6B3A', bg: '#E3F0DC' },
  ete: { label: 'Été', emoji: '☀️', color: '#8A5A00', bg: '#FFF0C7' },
  automne: { label: 'Automne', emoji: '🍂', color: '#8A3B12', bg: '#FBE2CF' },
  hiver: { label: 'Hiver', emoji: '❄️', color: '#2F5577', bg: '#DDEBF7' },
};

export const SEASON_ORDER: Season[] = ['printemps', 'ete', 'automne', 'hiver'];

const P: Season = 'printemps';
const E: Season = 'ete';
const A: Season = 'automne';
const H: Season = 'hiver';

// Clés normalisées : minuscules, sans accents, au singulier.
const SEASONS: Record<string, Season[]> = {
  // Légumes
  ail: [E, A],
  artichaut: [E],
  asperge: [P],
  aubergine: [E],
  avocat: [H, P], // novembre → avril
  betterave: [A, H],
  blette: [E, A],
  brocoli: [A],
  butternut: [A, H],
  carotte: [A, H],
  celeri: [A, H],
  'celeri-rave': [A, H],
  'celeri rave': [A, H],
  champignon: [A],
  'champignon de paris': [A],
  chataigne: [A],
  'chou-fleur': [A, H],
  'chou fleur': [A, H],
  'chou de bruxelles': [A, H],
  chou: [A, H],
  'chou rouge': [A, H],
  'chou kale': [H],
  kale: [H],
  ciboulette: [P, E],
  citrouille: [A, H],
  concombre: [E, A],
  courge: [A, H],
  courgette: [E, A],
  cresson: [P, E, A, H], // toute l'année
  echalote: [A],
  endive: [P, H],
  epinard: [P, A, H],
  'feve': [P],
  fenouil: [E, A],
  'haricot vert': [E, A],
  'haricot': [E],
  'haricot rouge': [],
  'haricot blanc': [],
  laitue: [E],
  mache: [A, H],
  mais: [E],
  navet: [P, A, H],
  oseille: [P],
  panais: [A, H],
  patate: [A],
  'patate douce': [A],
  'petit pois': [E],
  poireau: [P, A, H],
  poivron: [E],
  potimarron: [A, H],
  potiron: [A, H],
  'pomme de terre': [A],
  radis: [P],
  roquette: [P],
  salade: [E],
  salsifi: [H],
  'tomate': [E],
  'tomate cerise': [E],
  topinambour: [H],
  // Herbes
  basilic: [E],
  menthe: [E],
  persil: [P, E],
  coriandre: [E],
  aneth: [E],
  // Fruits
  abricot: [E],
  ananas: [P, E, A, H], // toute l'année
  banane: [P, E, A, H], // toute l'année
  cassis: [E],
  cerise: [E],
  citron: [H],
  'citron vert': [P, E, A, H], // importé, toute l'année
  clementine: [H],
  coing: [A],
  figue: [E, A],
  fraise: [E],
  framboise: [E],
  grenade: [H],
  groseille: [E],
  kiwi: [H],
  mandarine: [H],
  mangue: [P, E, A, H], // toute l'année
  melon: [E],
  mirabelle: [E],
  mure: [E, A],
  myrtille: [E],
  nectarine: [E, A],
  noisette: [A],
  noix: [A],
  'noix de coco': [],
  orange: [H],
  pamplemousse: [P],
  peche: [E],
  poire: [A, H],
  pomme: [P, A, H],
  prune: [E],
  raisin: [A],
  rhubarbe: [P],
  // Ajouts d'après le calendrier ADEME
  carambole: [H],
  datte: [A, H],
  'fruit de la passion': [P, E, A, H], // toute l'année
  kaki: [A, H],
  oignon: [P, A, H],
  'reine-claude': [A],
  pasteque: [E],
};

function normalize(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function singular(word: string): string {
  if (word.length > 3 && /(s|x)$/.test(word) && !word.endsWith('noix') && !word.endsWith('radis') && !word.endsWith('ananas') && !word.endsWith('cassis') && !word.endsWith('mais')) {
    return word.slice(0, -1);
  }
  return word;
}

function lookupKey<T>(table: Record<string, T>, key: string): T | undefined {
  const words = key.split(' ');
  const firstSingular = [singular(words[0]), ...words.slice(1)].join(' ');
  return table[key] ?? table[firstSingular] ?? table[words.map(singular).join(' ')];
}

/**
 * Cherche un nom d'ingrédient dans une table à clés normalisées (minuscules,
 * sans accents, singulier) : nom complet d'abord (« pomme de terre »), puis
 * premier mot (« carottes râpées » → carotte).
 */
export function lookupIngredient<T>(table: Record<string, T>, name: string): T | undefined {
  const n = normalize(name);
  if (!n) return undefined;
  return lookupKey(table, n) ?? lookupKey(table, n.split(' ')[0]);
}

// Produits transformés / secs : disponibles toute l'année, pas d'étiquette.
const PROCESSED = /\b(poudre|coco|seche?e?s?|grillee?s?|concentre|lyophilisee?|puree|sirop|huile|vinaigre|sauce|jus|confit|confite|surgelee?s?|en conserve|deshydratee?s?)\b/;

/** Saisons principales d'un ingrédient, ou [] s'il n'est pas saisonnier/inconnu. */
export function getSeasons(name: string): Season[] {
  if (PROCESSED.test(normalize(name))) return [];
  const found = lookupIngredient(SEASONS, name);
  if (!found) return [];
  return SEASON_ORDER.filter((s) => found.includes(s));
}
