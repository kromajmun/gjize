// Rayons de la liste de courses.
//
// Chaque ingrédient du catalogue est rangé dans un rayon d'après son nom
// canonique normalisé (minuscules, sans accents) : règles simples, gratuites et
// prévisibles, qui s'appliquent aussi aux ingrédients des futurs imports. Un
// ingrédient qu'aucune règle ne reconnaît tombe dans « Autres ».
//
// L'ordre du tableau = l'ordre d'affichage, calqué sur un parcours de magasin.
// Pour les règles, c'est l'ordre `RULES` qui compte : première règle qui
// correspond = rayon retenu (ex. « poudre d'amandes » avant « amande »).

import { normalizeName } from './ingredientGroups.js';

export const AISLES = [
  { key: 'fruits-legumes', label: 'Fruits & légumes', emoji: '🥕' },
  { key: 'boucherie', label: 'Boucherie & traiteur', emoji: '🥩' },
  { key: 'cremerie', label: 'Crèmerie & fromages', emoji: '🧀' },
  { key: 'boulangerie', label: 'Boulangerie', emoji: '🥖' },
  { key: 'epicerie-salee', label: 'Épicerie salée', emoji: '🥫' },
  { key: 'epicerie-sucree', label: 'Épicerie sucrée', emoji: '🍫' },
  { key: 'monde', label: 'Saveurs du monde', emoji: '🥢' },
  { key: 'surgeles', label: 'Surgelés', emoji: '🧊' },
  { key: 'boissons', label: 'Boissons', emoji: '🍷' },
  { key: 'droguerie', label: 'Droguerie & hygiène', emoji: '🧴' },
  { key: 'autres', label: 'Autres', emoji: '🛍️' },
  // Placard : ce qu'on a presque toujours chez soi. Coché d'office dans l'app.
  { key: 'placard', label: 'Placard', emoji: '🧂', pantry: true },
];

/** Jamais dans la liste : on ne les achète pas. */
const NEVER = [/^eau$/, /^glacons?$/];

const RULES = [
  // Placard d'abord : sel, poivre, huiles, épices, herbes séchées, vinaigres,
  // farines, sucres, levures, bouillon… (les « eau de cornichon » et autres
  // restes de bocal aussi).
  {
    aisle: 'placard',
    match: [
      /^(fleur de )?sel$/,
      /^poivre( noir| blanc)?$/,
      /^huile/,
      /^vinaigre/,
      /^(farine|fecule|maizena)/,
      /^sucres?$/,
      /^(vergeoise|cassonade|sucrant)/,
      /^levure (chimique|boulangere)/,
      /^bouillon/,
      /^(cumin|curcuma|cannelle|paprika|sumac|zaatar|origan|herbes)/,
      /^(coriandre|gingembre) en poudre/,
      /^poudre (d'|de )/,
      /^(flocons? de piment|piment d'espelette)/,
      /^graines? (de|d')/,
      /^(arome|extrait) /,
      /^eau de /,
      /^oignon lyophilise/,
    ],
    except: [/^poudre d'amandes?/, /^poudre de betterave/],
  },
  {
    aisle: 'fruits-legumes',
    match: [
      /^(ail|echalotes?|oignons?|poireaux?|carottes?|courgettes?|concombres?|celeri|brocolis?|chou|epinards?)( |$|-)/,
      /^(tomates?|poivrons?|champignons?|pommes? de terre|potirons?|courges?|avocats?|aubergines?)( |$)/,
      /^(citrons?|bananes?|mangues?|melons?|pasteques?|fraises?|prunes?|rhubarbe|pommes?|poires?|kiwis?|oranges?|framboises?|myrtilles?)( |$)/,
      /^(basilic|persil|menthe|aneth|ciboulette|coriandre|romarin|thym)( fraiche?)?$/,
      /^gingembre( frais)?$/,
      /^petits? pois$/,
    ],
    except: [/sechees?$/, /grille$/],
  },
  {
    aisle: 'boucherie',
    match: [/poulet/, /^boeuf/, /^(bacon|jambon|mortadelle|lardons?)/, /^chair a saucisse/, /^(saumon|thon|crevettes?)/],
  },
  {
    aisle: 'cremerie',
    match: [
      /^oeufs?$/,
      /^(lait|beurre|creme)( |$)/,
      /^(yaourt|skyr|cottage cheese|saint moret)/,
      /^(fromage|feta|burrata|mozzarella|parmesan|cheddar|halloumi|scamorza|kackavall)/,
      /^tofu/,
      /^(pate )?filo/,
    ],
    except: [/^lait concentre/, /^lait vegetal/, /^beurre de cacahuete/],
  },
  { aisle: 'boulangerie', match: [/^pain/, /^(tortillas?|wraps?)( |$)/] },
  {
    aisle: 'monde',
    match: [
      /^sauce (soja|de poisson)/,
      /^pate (de curry|miso)/,
      /^(tahini|harissa|huile pimentee)/,
      /^vermicelles? de riz/,
      /^chapelure panko/,
      /^levure nutritionnelle/,
      /^proteines? de soja/,
    ],
  },
  {
    aisle: 'epicerie-sucree',
    match: [
      /^(chocolat|cacao|caramel|compote|miel|lait concentre)/,
      /^sirop/,
      /^(beurre|puree) de (cacahuete|noisette|cajou)/,
      /^(amandes?|noisettes?|pistaches?|cacahuetes?|pignons)/,
      /^poudre d'amandes?/,
      /^noix de coco/,
      /^gousse de vanille/,
      /^proteines? (a la|en poudre)/,
    ],
  },
  {
    aisle: 'epicerie-salee',
    match: [
      /^(pates?|spaghettis?|feuilles? de lasagne|orzo|tortellinis?|semoule|riz|chapelure)( |$)/,
      /^(lentilles?|pois chiches?|haricots?)( |$)/,
      /^(concentre de tomate|sauce tomate|tomates? sechees?|poivrons? grilles?)/,
      /^(cornichons?|olives?|moutarde|sauce)( |$)/,
      /^lait vegetal/,
      /^poudre de betterave/,
    ],
  },
  { aisle: 'surgeles', match: [/surgele/, /^glaces?( |$)/] },
  { aisle: 'boissons', match: [/^(vin|rhum|biere|the|cafe|jus|matcha)( |$)/] },
];

const AISLE_BY_KEY = new Map(AISLES.map((a) => [a.key, a]));

/** Rayon d'un ingrédient (clé de `AISLES`), ou null s'il ne s'achète pas (eau). */
export function aisleOf(canonicalName) {
  const n = normalizeName(canonicalName);
  if (NEVER.some((re) => re.test(n))) return null;
  const rule = RULES.find(
    (r) => r.match.some((re) => re.test(n)) && !(r.except ?? []).some((re) => re.test(n)),
  );
  return rule?.aisle ?? 'autres';
}

/** Clé de rayon valide (pour un choix fait à la main), sinon null. */
export function validAisle(key) {
  return typeof key === 'string' && AISLE_BY_KEY.has(key) ? key : null;
}

export function aisleByKey(key) {
  return AISLE_BY_KEY.get(key) ?? AISLE_BY_KEY.get('autres');
}
