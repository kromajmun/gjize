// Saisonnalité des fruits & légumes (France métropolitaine), pour afficher une
// étiquette à côté des ingrédients. On ne garde que la ou les saisons
// principales ; les ingrédients non saisonniers (sel, farine, pâtes…) n'ont
// pas d'étiquette.

export type Season = 'printemps' | 'ete' | 'automne' | 'hiver';

export const SEASON_LABELS: Record<Season, { label: string; emoji: string; color: string; bg: string }> = {
  printemps: { label: 'Printemps', emoji: '🌱', color: '#3F6B3A', bg: '#E3F0DC' },
  ete: { label: 'Été', emoji: '☀️', color: '#8A5A00', bg: '#FFF0C7' },
  automne: { label: 'Automne', emoji: '🍂', color: '#8A3B12', bg: '#FBE2CF' },
  hiver: { label: 'Hiver', emoji: '❄️', color: '#2F5577', bg: '#DDEBF7' },
};

const SEASON_ORDER: Season[] = ['printemps', 'ete', 'automne', 'hiver'];

const P: Season = 'printemps';
const E: Season = 'ete';
const A: Season = 'automne';
const H: Season = 'hiver';

// Clés normalisées : minuscules, sans accents, au singulier.
const SEASONS: Record<string, Season[]> = {
  // Légumes
  ail: [E],
  artichaut: [P, E],
  asperge: [P],
  aubergine: [E],
  avocat: [H],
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
  'chou de bruxelles': [H],
  chou: [A, H],
  'chou rouge': [A, H],
  'chou kale': [H],
  kale: [H],
  ciboulette: [P, E],
  citrouille: [A],
  concombre: [E],
  courge: [A, H],
  courgette: [E],
  cresson: [P],
  echalote: [E],
  endive: [H],
  epinard: [P],
  'feve': [P],
  fenouil: [E],
  'haricot vert': [E],
  'haricot': [E],
  'haricot rouge': [],
  'haricot blanc': [],
  laitue: [P, E],
  mache: [H],
  mais: [E],
  navet: [A, H],
  oseille: [P],
  panais: [A, H],
  patate: [A],
  'patate douce': [A],
  'petit pois': [P],
  poireau: [A, H],
  poivron: [E],
  potimarron: [A],
  potiron: [A],
  'pomme de terre': [A],
  radis: [P],
  roquette: [P],
  salade: [P, E],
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
  ananas: [H],
  banane: [H],
  cassis: [E],
  cerise: [E],
  citron: [H],
  'citron vert': [H],
  clementine: [H],
  coing: [A],
  figue: [E, A],
  fraise: [P],
  framboise: [E],
  grenade: [A],
  groseille: [E],
  kiwi: [H],
  mandarine: [H],
  mangue: [P],
  melon: [E],
  mirabelle: [E],
  mure: [E],
  myrtille: [E],
  nectarine: [E],
  noisette: [A],
  noix: [A],
  'noix de coco': [],
  orange: [H],
  pamplemousse: [H],
  peche: [E],
  poire: [A],
  pomme: [A],
  prune: [E],
  raisin: [A],
  rhubarbe: [P],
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

function lookup(key: string): Season[] | undefined {
  const words = key.split(' ');
  const firstSingular = [singular(words[0]), ...words.slice(1)].join(' ');
  return SEASONS[key] ?? SEASONS[firstSingular] ?? SEASONS[words.map(singular).join(' ')];
}

// Produits transformés / secs : disponibles toute l'année, pas d'étiquette.
const PROCESSED = /\b(poudre|coco|seche?e?s?|grillee?s?|concentre|lyophilisee?|puree|sirop|huile|vinaigre|sauce|jus|confit|confite|surgelee?s?|en conserve|deshydratee?s?)\b/;

/** Saisons principales d'un ingrédient, ou [] s'il n'est pas saisonnier/inconnu. */
export function getSeasons(name: string): Season[] {
  const n = normalize(name);
  if (!n) return [];
  // 1. Nom complet (« pomme de terre », « tomates cerises »)
  // 2. Premier mot (« carottes râpées » → carotte)
  if (PROCESSED.test(n)) return [];
  const found = lookup(n) ?? lookup(n.split(' ')[0]);
  if (!found) return [];
  return SEASON_ORDER.filter((s) => found.includes(s));
}
