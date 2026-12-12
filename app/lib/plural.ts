// Accord en nombre des noms d'ingrédients et des unités (« 1 œuf », « 2 gousses »).
// Règle française : singulier en dessous de 2 (« 1 ½ oignon »), pluriel à partir de 2.
//
// Heuristique volontairement simple : on accorde le groupe nominal de tête
// (« oignon jaune » → « oignons jaunes ») et on s'arrête au premier complément
// (« gousses d'ail », « jaunes d'œuf », « piment (facultatif) »).

/** Mots qui ne changent pas au pluriel (finissent déjà par s / x / z). */
const INVARIABLE = new Set([
  'pois', 'radis', 'anis', 'maïs', 'jus', 'riz', 'noix', 'ananas', 'cassis', 'brocolis',
  'frais', 'gros', 'épais', 'gras', 'bio', 'extra', 'mix', 'mi', 'demi',
  // adverbes
  'trop', 'très', 'bien', 'peu', 'assez', 'plus', 'moins', 'bon', 'bonne',
]);
/** -ou qui prennent un x. */
const OU_X = new Set(['chou', 'genou', 'caillou', 'bijou', 'hibou', 'joujou', 'pou']);
/** Mots qui arrêtent l'accord : prépositions, articles, conjonctions. */
const STOP = new Set(['de', 'du', 'des', 'à', 'au', 'aux', 'en', 'pour', 'avec', 'sans', 'et', 'ou', 'la', 'le', 'les', 'sur']);

const isStop = (word: string) => STOP.has(word.toLowerCase()) || /^[dl]['’]/i.test(word) || /[(),;:/]/.test(word);
/** On ne touche ni aux abréviations (c., cs, g) ni aux nombres. */
const isWord = (word: string) => /^[\p{L}-]{2,}$/u.test(word) && !/\./.test(word);

function pluralizeWord(word: string): string {
  const lower = word.toLowerCase();
  if (INVARIABLE.has(lower) || /[sxz]$/i.test(word)) return word;
  if (/(eau|eu|au)$/i.test(word)) return `${word}x`;
  if (OU_X.has(lower)) return `${word}x`;
  if (/al$/i.test(word) && !/^(bal|carnaval|festival|régal)$/i.test(word)) return `${word.slice(0, -2)}aux`;
  return `${word}s`;
}

function singularizeWord(word: string): string {
  const lower = word.toLowerCase();
  if (INVARIABLE.has(lower)) return word;
  if (/(eaux|eux|aux)$/i.test(word) && /(eau|eu)x$/i.test(word)) return word.slice(0, -1);
  if (OU_X.has(lower.slice(0, -1)) && /x$/i.test(word)) return word.slice(0, -1);
  // « anglais », « épais », « ananas », « jus » : le s fait partie du mot.
  if (/[^s]s$/i.test(word) && !/(is|us|os|as)$/i.test(word) && word.length > 3) return word.slice(0, -1);
  return word;
}

const agreeWord = (word: string, plural: boolean) =>
  // Mots composés : chaque partie s'accorde (« choux-fleurs »).
  word
    .split('-')
    .map((part) => {
      if (INVARIABLE.has(part.toLowerCase()) || !/^\p{L}{2,}$/u.test(part)) return part;
      return plural ? pluralizeWord(part) : singularizeWord(part);
    })
    .join('-');

/** Accorde le groupe nominal de tête de `text` au nombre `count`. */
export function agree(text: string, count: number): string {
  // Nom de marque (« Kinder Country ») : on n'y touche pas.
  if ((text.match(/(^|\s)\p{Lu}/gu) ?? []).length >= 2) return text;
  const plural = Math.abs(count) >= 2;
  const words = text.split(' ');
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (isStop(w)) {
      // « tomates allongées, coupées » : on accorde le mot avant la virgule puis on s'arrête.
      const m = w.match(/^([\p{L}-]{2,})([,;:])$/u);
      if (m) words[i] = agreeWord(m[1], plural) + m[2];
      break;
    }
    if (!isWord(w)) continue;
    words[i] = agreeWord(w, plural);
  }
  return words.join(' ');
}
