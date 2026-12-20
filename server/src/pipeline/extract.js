import { createMessage } from '../lib/claude.js';
import { config } from '../config.js';
import { TAGS_PROMPT, TAGS_SCHEMA_PROPERTIES } from './tags.js';
import { TIMES_PROMPT, TIMES_REQUIRED, TIMES_SCHEMA_PROPERTIES } from './times.js';



/**
 * Construit le bloc à injecter dans le prompt système pour orienter Claude vers
 * les canonical_name déjà en base. Renvoie '' si la liste est vide (DB off).
 */
function buildCanonicalHint(existingCanonicals) {
  if (!existingCanonicals || existingCanonicals.length === 0) return '';
  return `\n\n**Catalogue existant** — Voici les canonical_name déjà en base. Ce sont les noms génériques au singulier, lowercase, sans qualificatif. Cela sert à regrouper les recettes : "courgettes jaunes" et "courgette" doivent toutes deux donner "courgette". "oignon rouge" et "oignon nouveau" → "oignon". "huile d'olive extra vierge" et "huile d'olive" → "huile d'olive" (déjà au bon niveau, on ne sur-simplifie pas en "huile"). Pour les ingrédients composés (sauce soja, pâte de curry, lait de coco), garde le terme courant en cuisine. Pas d'accents typographiques exotiques, pas de majuscule. Réutilise-les en priorité avant d'en créer un nouveau. Si l'ingrédient correspond à l'un d'eux, utilise EXACTEMENT la même chaîne. Ne crée un nouveau canonical_name que si aucun ne correspond.\n${existingCanonicals.join(', ')}.`;
}

const SYSTEM_PROMPT = `Tu es un assistant qui extrait des recettes de cuisine depuis des transcriptions de vidéos.

Tu reçois la transcription parlée d'une vidéo de cuisine (parfois accompagnée du titre et de la description de la vidéo). Ton travail est d'extraire la recette de façon structurée et propre, en français.

Règles strictes :

1. **Titre** — Extrais ou déduis un titre clair et appétissant. Si la vidéo a un titre fourni, tu peux t'en inspirer mais nettoie-le (enlève les hashtags, emojis, "TUTO", "RECETTE FACILE", etc.).

2. **Ingrédients** — Liste tous les ingrédients mentionnés avec leur quantité quand elle est précisée.
   - "name" : le nom tel qu'il apparaît dans la recette ("courgettes jaunes", "oignon rouge", "huile d'olive extra vierge").
   - "canonical_name" : le nom générique au singulier, lowercase, sans qualificatif. Cela sert à regrouper les recettes : "courgettes jaunes" et "courgette" doivent toutes deux donner "courgette". "oignon rouge" et "oignon nouveau" → "oignon". "huile d'olive extra vierge" et "huile d'olive" → "huile d'olive" (déjà au bon niveau, on ne sur-simplifie pas en "huile"). Pour les ingrédients composés (sauce soja, pâte de curry, lait de coco), garde le terme courant en cuisine. Pas d'accents typographiques exotiques, pas de majuscule.
   - "quantity" : un nombre (3, 1.5, 0.5) ou null si non précisé ("à goût", "selon goût"). Quand une fourchette est donnée (ex: "5-10 g"), utilise la borne basse comme quantity et précise la fourchette dans le name (ex: name="sucrant au choix (5 à 10 g selon le goût)", quantity=5, unit="g").
   - "unit" : "g", "kg", "ml", "L", "cl", "cuillère à soupe", "cuillère à café", "pincée", "gousse", "pièce", etc.

3. **Étapes** — Une étape par phrase d'instruction, dans l'ordre, à l'impératif ("Préchauffer le four à 200°C.", "Mélanger les œufs et le sucre."). Pas de numérotation dans le texte (l'ordre du tableau suffit). Reformule pour être clair et concis — n'invente PAS d'étapes qui ne sont pas dans la transcription.

4. **Portions** — Renseigne OBLIGATOIREMENT servings. Si la vidéo le mentionne, reprends-le. Sinon ESTIME-LE d'après les quantités d'ingrédients (≈ 350-450 g par portion de plat, une part de dessert ≈ 100-150 g, un moule à gâteau ≈ 8 parts) : ne laisse jamais ce champ vide.
   ${TIMES_PROMPT}

5. **Si la transcription ne contient PAS de recette** (vlog, tutoriel non culinaire, etc.) — appelle quand même save_recipe mais avec title="Pas une recette" et ingredients=[], steps=[]. Le serveur détectera ce cas.

6. **Sources complémentaires** — La transcription ET la description sont des sources valides. Si un ingrédient ou une étape apparaît dans l'une mais pas l'autre, inclus-le quand même. N'invente jamais une quantité, une étape ou un ingrédient absent des DEUX sources. Si tu hésites, omets plutôt qu'inventer.

7. **meal_type** — Catégorise la recette dans une (et une seule) des valeurs suivantes :
   - "plat" : tout ce qui est salé (entrée, plat principal, accompagnement, apéro, petit-déjeuner salé, sandwich, soupe…)
   - "dessert" : tout ce qui est sucré (gâteau, biscuit, crème, fruit cuit sucré, glace, viennoiserie…)
   - "sauce" : sauce, vinaigrette, condiment, marinade qui se prépare seul
   - "boisson" : cocktail, smoothie, boisson chaude, jus, infusion
   En cas d'ambiguïté, choisis "plat" par défaut.

8. **Notes utilisateur** — Si un bloc "Notes utilisateur" est fourni en bas du message, il a priorité sur la transcription/description. Cas d'usage typiques :
   - **Recette dans un commentaire** : la vidéo ne parle pas de la recette mais l'utilisateur la recopie dans les notes → utilise les notes comme source principale.
   - **Adaptation** : "remplace le beurre par de l'huile", "version sans gluten" → applique le remplacement dans les ingrédients et les étapes.
   - **Exclusion** : "ignore l'étape de glaçage", "sans oignons" → omets l'ingrédient/étape.
   - **Précision** : "4 personnes", "prep 15 min" → utilise ces valeurs.
   Règle d'or : applique fidèlement les notes, mais N'INVENTE PAS de quantité ou d'étape qui n'est ni dans la vidéo ni dans les notes.

9. **Auto-évaluation de fidélité** — Remplis OBLIGATOIREMENT "fidelity" et "fidelity_comment" :
   - "fidelity" = "high" si tu as recopié sans rien inférer ; "medium" si tu as complété/reformulé quelques détails (quantités floues, étapes implicites) ; "low" si tu as dû combler beaucoup de trous ou que la source était lacunaire.
   - "fidelity_comment" = 1-2 phrases honnêtes qui décrivent ce que tu as inféré ("la vidéo ne donnait pas la quantité de sucre, je l'ai laissée vide", "j'ai déduit le meal_type du contexte"). Si tout vient de la source, écris-le franchement ("Tout extrait directement de la transcription, sans inférence.").
   Un commentaire utile vaut mieux qu'un score flatteur — sois lucide, c'est cet avis qui sera affiché à l'utilisateur.

10. ${TAGS_PROMPT}

Appelle TOUJOURS le tool "save_recipe" avec ta réponse — ne réponds jamais en texte libre.`;

const SAVE_RECIPE_TOOL = {
  name: 'save_recipe',
  description: 'Sauvegarde la recette extraite au format structuré.',
  input_schema: {
    type: 'object',
    properties: {
      title: { type: 'string', description: 'Titre clair de la recette en français' },
      meal_type: {
        type: 'string',
        enum: ['plat', 'dessert', 'sauce', 'boisson'],
        description: 'Catégorie de la recette : "plat" pour tout ce qui est salé, "dessert" pour tout ce qui est sucré, "sauce" pour les sauces/condiments seuls, "boisson" pour les cocktails et boissons.',
      },
      servings: { type: 'integer', description: 'Nombre de portions (donné par la source, sinon estimé).' },
      ...TIMES_SCHEMA_PROPERTIES,
      ingredients: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            name: { type: 'string', description: "Nom tel qu'il apparaît dans la recette (ex: 'courgettes jaunes')." },
            canonical_name: {
              type: 'string',
              description: "Nom générique singulier lowercase pour regrouper (ex: 'courgette', 'oignon', 'huile d'olive'). Ne pas sur-simplifier les composés.",
            },
            quantity: { type: ['number', 'null'], description: 'Quantité numérique, ou null si non précisé' },
            unit: { type: 'string', description: 'Unité (g, ml, cuillère à soupe, etc.)' },
          },
          required: ['name', 'canonical_name'],
        },
      },
      steps: {
        type: 'array',
        items: { type: 'string', description: "Une étape, à l'impératif" },
      },
      fidelity: {
        type: 'string',
        enum: ['high', 'medium', 'low'],
        description:
          "Auto-évaluation de la fidélité de l'extraction par rapport à la source. high = tout vient de la source, medium = quelques détails inférés/reformulés, low = beaucoup d'inférences faute de source claire.",
      },
      fidelity_comment: {
        type: 'string',
        description:
          "1 à 2 phrases en français qui listent honnêtement ce qui a été inféré, complété ou reformulé (quantités manquantes, étapes déduites, meal_type devine, etc.). Si tout vient de la source, dis-le clairement.",
      },
      ...TAGS_SCHEMA_PROPERTIES,
      source_chapter_start: {
        type: ['integer', 'null'],
        description:
          "Début (en secondes) du chapitre de la vidéo où se trouve la recette extraite. À remplir UNIQUEMENT si une liste de chapitres est fournie ET que la vidéo contient plusieurs recettes dont l'utilisateur a demandé une seule dans ses notes : reprends alors le début exact du chapitre de cette recette. null dans tous les autres cas.",
      },
    },
    required: [
      'title',
      'meal_type',
      'servings',
      'ingredients',
      'steps',
      'fidelity',
      'fidelity_comment',
      ...TIMES_REQUIRED,
      'seasons',
      'diets_check',
      'diets',
    ],
  },
};

/**
 * Extrait une recette structurée depuis une transcription.
 *
 * @param {string|null} transcript - Transcription brute, ou null si le média n'a pas d'audio
 * @param {object} [metadata] - Métadonnées optionnelles { title, description }
 * @returns {Promise<{
 *   title: string,
 *   meal_type: 'plat' | 'dessert' | 'sauce' | 'boisson',
 *   servings?: number,
 *   prep_time_minutes?: number,
 *   cook_time_minutes?: number,
 *   ingredients: Array<{name: string, canonical_name: string, quantity?: number|null, unit?: string}>,
 *   steps: string[],
 *   isRecipe: boolean
 * }>}
 */
export async function extractRecipe(transcript, metadata = {}, notes = null, existingCanonicals = []) {
  const hasTranscript = typeof transcript === 'string' && transcript.trim().length >= 20;
  const hasDescription = (metadata.description ?? '').trim().length >= 20;
  // Une des deux sources suffit : un post sans piste audio (photo, carrousel,
  // vidéo muette) reste importable si sa description porte la recette.
  if (!hasTranscript && !hasDescription) {
    throw new Error('Aucune source exploitable : ni transcription ni description.');
  }

  const userParts = [];
  if (metadata.title) userParts.push(`Titre de la vidéo : ${metadata.title}`);
  if (metadata.description) {
    userParts.push(`Description : ${metadata.description}`);
  }
  if (metadata.chapters?.length > 1) {
    const fmt = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    userParts.push(
      `Chapitres de la vidéo (début en secondes — titre) :\n${metadata.chapters
        .map((c) => `${c.start} (${fmt(c.start)}) — ${c.title}`)
        .join('\n')}\n(Sert uniquement à remplir source_chapter_start, voir sa description.)`,
    );
  }
  if (hasTranscript) {
    userParts.push(`Transcription parlée :\n${transcript}`);
  } else {
    // Consigne dans le message utilisateur et non dans le prompt système : le
    // système reste identique d'un import à l'autre, donc le cache reste hit.
    userParts.push(
      "Transcription parlée : aucune — le média n'a pas de piste audio (photo, carrousel ou vidéo muette). Extrais la recette depuis le titre, la description et les éventuelles notes utilisateur uniquement. N'invente rien qui n'y figure pas : s'il manque des quantités ou des étapes, laisse-les vides et dis-le dans fidelity_comment.",
    );
  }
  if (notes) {
    userParts.push(`Notes utilisateur (à appliquer en priorité sur la transcription) :\n${notes}`);
  }

  const response = await createMessage('import', {
    model: config.anthropicModel,
    max_tokens: 4096,
    system: [
      {
        type: 'text',
        text: SYSTEM_PROMPT + buildCanonicalHint(existingCanonicals),
        cache_control: { type: 'ephemeral' },
      },
    ],
    tools: [SAVE_RECIPE_TOOL],
    tool_choice: { type: 'tool', name: 'save_recipe' },
    messages: [{ role: 'user', content: userParts.join('\n\n') }],
  });

  const toolUse = response.content.find((block) => block.type === 'tool_use');
  if (!toolUse) {
    throw new Error("Claude n'a pas appelé le tool save_recipe (réponse inattendue).");
  }

  const recipe = toolUse.input;
  // Sans transcription, la consigne ci-dessus interdit de deviner les étapes :
  // une légende qui ne liste que les ingrédients donne donc légitimement
  // steps=[]. Exiger des étapes ici renverrait un 422 et ferait perdre la
  // liste d'ingrédients, qui est justement ce qu'on pouvait sauver.
  const stepsRequired = hasTranscript;
  const isRecipe =
    recipe.title !== 'Pas une recette' &&
    Array.isArray(recipe.ingredients) &&
    recipe.ingredients.length > 0 &&
    Array.isArray(recipe.steps) &&
    (!stepsRequired || recipe.steps.length > 0);

  return { ...recipe, isRecipe };
}

const JSONLD_SYSTEM_PROMPT = `Tu reçois une recette déjà extraite depuis le JSON-LD schema.org/Recipe d'une page web. Ton travail est de la normaliser au format Gjize — PAS de la ré-extraire ni de l'inventer.

Tu recevras un titre, parfois une description, une liste d'ingrédients en texte brut ("200 g de farine", "2 œufs", "1 pincée de sel"), une liste d'étapes, et parfois servings / prep_time_minutes / cook_time_minutes déjà fournis.

Règles strictes :

1. **Titre** — Reprends-le tel quel. Nettoie uniquement les hashtags, emojis ou suffixes promotionnels ("TUTO", "FACILE", "EN 5 MIN").

2. **Ingrédients** — Pour chaque ligne brute, produis un objet structuré :
   - "name" : le nom tel qu'il apparaît, sans la quantité ni l'unité ("farine", "œufs", "huile d'olive extra vierge").
   - "canonical_name" : nom générique singulier lowercase pour regrouper les recettes. "courgettes jaunes" et "courgette" → "courgette". "oignon rouge" et "oignon nouveau" → "oignon". "huile d'olive extra vierge" et "huile d'olive" → "huile d'olive" (déjà au bon niveau, ne pas sur-simplifier en "huile"). Pour les composés cuisinés (sauce soja, pâte de curry, lait de coco), garde le terme courant en cuisine. Pas de majuscule, pas d'accent typographique exotique.
   - "quantity" : un nombre (200, 3, 1.5, 0.5) ou null si non précisé. Quand une fourchette est donnée (ex: "5-10 g"), utilise la borne basse comme quantity et précise la fourchette dans le name (ex: name="sucrant au choix (5 à 10 g selon le goût)", quantity=5, unit="g").
   - "unit" : "g", "kg", "ml", "L", "cl", "cuillère à soupe", "cuillère à café", "pincée", "gousse", "pièce", etc. Omet le champ si la ligne n'a pas d'unité (ex: "2 œufs" → unit absent).
   - **IGNORE les lignes qui sont des titres de section** ("Pour la pâte", "Montage", "Pour la sauce", "Garniture") — ce ne sont PAS des ingrédients, ne les inclus pas dans le tableau.

3. **Étapes** — Reprends les étapes telles quelles, dans l'ordre. Corrige les fautes de frappe évidentes ("Préchuaffez" → "Préchauffez") mais n'invente RIEN. Pas de numérotation dans le texte (l'ordre du tableau suffit).

4. **Portions** — Renseigne OBLIGATOIREMENT servings. Reprends-le s'il est fourni dans l'input, en extrayant juste l'entier ("4 personnes" → 4, "4-6" → 4). Sinon ESTIME-LE d'après les quantités d'ingrédients (≈ 350-450 g par portion de plat, une part de dessert ≈ 100-150 g, un moule à gâteau ≈ 8 parts) : ne laisse jamais ce champ vide.
   ${TIMES_PROMPT}

5. **meal_type** — Catégorise en UNE seule valeur :
   - "plat" : tout ce qui est salé (entrée, plat principal, accompagnement, apéro, sandwich, soupe, salade…)
   - "dessert" : tout ce qui est sucré (gâteau, crumble, tarte sucrée, biscuit, crème, glace, viennoiserie…)
   - "sauce" : sauce, vinaigrette, condiment, marinade qui se prépare seule
   - "boisson" : cocktail, smoothie, boisson chaude, jus, infusion
   En cas d'ambiguïté, "plat" par défaut.

6. **Notes utilisateur** — Si un bloc "Notes utilisateur" est fourni en bas du message, il a priorité sur la source JSON-LD. Cas typiques :
   - **Adaptation** : "remplace le beurre par de l'huile", "version vegan" → applique le remplacement.
   - **Exclusion** : "ignore l'étape de glaçage", "sans oignons" → omets l'ingrédient/étape.
   - **Précision** : "6 personnes" → utilise la valeur fournie.
   Règle d'or : applique fidèlement les notes, mais N'INVENTE PAS de détails (quantité, étape) qui ne sont ni dans la source ni dans les notes.

7. **Auto-évaluation de fidélité** — Remplis OBLIGATOIREMENT "fidelity" et "fidelity_comment" :
   - "fidelity" = "high" si tu as recopié le JSON-LD sans inférence ; "medium" si tu as normalisé/reformulé quelques détails (canonical_name, sections filtrées) ; "low" si le JSON-LD était lacunaire et tu as dû compléter beaucoup.
   - "fidelity_comment" = 1-2 phrases honnêtes qui listent ce que tu as inféré ("j'ai filtré 2 lignes de titre de section", "j'ai déduit meal_type=dessert"). Si tout vient du JSON-LD, écris-le franchement.
   Un commentaire utile vaut mieux qu'un score flatteur — c'est cet avis qui sera affiché à l'utilisateur.

8. ${TAGS_PROMPT}

Appelle TOUJOURS le tool "save_recipe".`;

/**
 * Normalise une recette déjà extraite depuis le JSON-LD schema.org en passant
 * par Claude pour structurer les ingrédients (canonical_name + quantity + unit)
 * et déduire le meal_type. Le titre, les étapes et les durées du JSON-LD sont
 * réutilisés tels quels (Claude doit les recopier sans inventer).
 *
 * @param {object} scrapedRecipe - Sortie de scrapeRecipePage().recipe
 * @param {object} [metadata]
 * @returns Même structure que extractRecipe()
 */
export async function extractRecipeFromJsonLd(scrapedRecipe, metadata = {}, notes = null, existingCanonicals = []) {
  if (!scrapedRecipe || !Array.isArray(scrapedRecipe.ingredients) || scrapedRecipe.ingredients.length === 0) {
    throw new Error('JSON-LD vide ou invalide.');
  }

  const parts = [`Titre : ${scrapedRecipe.title}`];
  if (scrapedRecipe.description) {
    parts.push(`Description : ${scrapedRecipe.description}`);
  }
  if (scrapedRecipe.servings) parts.push(`recipeYield (servings) : ${scrapedRecipe.servings}`);
  if (typeof scrapedRecipe.prepTimeMinutes === 'number') {
    parts.push(`prep_time_minutes : ${scrapedRecipe.prepTimeMinutes}`);
  }
  if (typeof scrapedRecipe.cookTimeMinutes === 'number') {
    parts.push(`cook_time_minutes : ${scrapedRecipe.cookTimeMinutes}`);
  }
  parts.push(
    `Ingrédients (texte brut, une ligne par item) :\n${scrapedRecipe.ingredients.map((l) => `- ${l}`).join('\n')}`,
  );
  parts.push(
    `Étapes (à recopier dans l'ordre) :\n${scrapedRecipe.steps.map((s, i) => `${i + 1}. ${s}`).join('\n')}`,
  );
  if (notes) {
    parts.push(`Notes utilisateur (à appliquer en priorité sur le JSON-LD) :\n${notes}`);
  }

  const response = await createMessage('import web', {
    model: config.anthropicModel,
    max_tokens: 4096,
    system: [
      {
        type: 'text',
        text: JSONLD_SYSTEM_PROMPT + buildCanonicalHint(existingCanonicals),
        cache_control: { type: 'ephemeral' },
      },
    ],
    tools: [SAVE_RECIPE_TOOL],
    tool_choice: { type: 'tool', name: 'save_recipe' },
    messages: [{ role: 'user', content: parts.join('\n\n') }],
  });

  const toolUse = response.content.find((block) => block.type === 'tool_use');
  if (!toolUse) {
    throw new Error("Claude n'a pas appelé le tool save_recipe (réponse inattendue).");
  }

  const recipe = toolUse.input;
  const isRecipe =
    recipe.title !== 'Pas une recette' &&
    Array.isArray(recipe.ingredients) &&
    recipe.ingredients.length > 0 &&
    Array.isArray(recipe.steps) &&
    recipe.steps.length > 0;

  return { ...recipe, isRecipe };
}
