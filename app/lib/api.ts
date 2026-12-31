import { colors } from './theme';

const API_URL = process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:3000';

export type Ingredient = {
  name: string;
  canonical_name?: string;
  quantity?: number | null;
  unit?: string;
};

export type IngredientSummary = {
  id: string;
  canonical_name: string;
  display_name: string;
  recipe_count: number;
  // Ingrédients regroupés sous cette entrée (« Chocolat » ← Cacao, Chocolat noir…).
  members?: string[];
};

/** Ingrédients regroupés à afficher sous le nom, ou null si l'entrée n'est pas un groupe. */
export function groupedMembers(i: IngredientSummary): string[] | null {
  const m = i.members ?? [];
  return m.some((name) => name !== i.display_name) ? m : null;
}

/** Résultat « Avec ce que j'ai dans le frigo ». */
export type FridgeMatch = {
  recipe: RecipeSummary;
  match_percent: number;
  matched: string[];
  missing: string[];
};

export type IngredientDetail = {
  id: string;
  canonical_name: string;
  display_name: string;
};

export type MealType = 'plat' | 'dessert' | 'sauce' | 'boisson';
export type RecipeStatus = 'to_test' | 'planned' | 'validated' | 'rejected';

/**
 * Libellés + couleurs des statuts, partagés par les écrans liste / fiche / ingrédient.
 * `auto` : statut posé par le serveur (ajout au planning), pas choisi à la main.
 */
export const RECIPE_STATUSES: { value: RecipeStatus; label: string; color: string; auto?: boolean }[] = [
  { value: 'to_test', label: 'À tester', color: colors.accent },
  { value: 'planned', label: 'Planifiée', color: '#4A6A8A', auto: true },
  { value: 'validated', label: 'Validée', color: colors.success },
  { value: 'rejected', label: 'Non validée', color: colors.danger },
];

export type Season = 'printemps' | 'ete' | 'automne' | 'hiver';
export type Diet = 'vegetarien' | 'vegan' | 'sans_gluten' | 'sans_lactose';
export type Nutrition = 'healthy' | 'equilibre' | 'gourmand';

export const SEASONS: { value: Season; label: string }[] = [
  { value: 'printemps', label: 'Printemps' },
  { value: 'ete', label: 'Été' },
  { value: 'automne', label: 'Automne' },
  { value: 'hiver', label: 'Hiver' },
];

export const DIETS: { value: Diet; label: string }[] = [
  { value: 'vegetarien', label: 'Végétarien' },
  { value: 'vegan', label: 'Vegan' },
  { value: 'sans_gluten', label: 'Sans gluten' },
  { value: 'sans_lactose', label: 'Sans lactose' },
];

// Profil déduit du Nutri-Score par le serveur (pas modifiable à la main).
export const NUTRITIONS: { value: Nutrition; label: string; grades: string }[] = [
  { value: 'healthy', label: 'Healthy', grades: 'A-B' },
  { value: 'equilibre', label: 'Équilibré', grades: 'C' },
  { value: 'gourmand', label: 'Gourmand', grades: 'D-E' },
];

export const statusMeta = (s: RecipeStatus) => RECIPE_STATUSES.find((x) => x.value === s) ?? RECIPE_STATUSES[0];

export type RecipeSummary = {
  id: string;
  title: string;
  source_url: string;
  source_platform: 'youtube' | 'instagram' | 'web';
  thumbnail_url: string | null;
  prep_time_minutes: number | null;
  cook_time_minutes: number | null;
  // Attente passive (frigo, levée, marinade…) ; 0 = aucune, null = pas encore analysée.
  rest_time_minutes: number | null;
  // Vrai si la préparation ou la cuisson a été estimée par Claude (source muette).
  times_estimated: boolean;
  servings: number | null;
  meal_type: MealType;
  status: RecipeStatus;
  is_favorite: boolean;
  // Lettre du Nutri-Score estimé (listes uniquement), null si non calculé.
  nutriscore_grade?: NutriScoreGrade | null;
  // Calories par portion (calcul CIQUAL), liste /recipes uniquement.
  kcal_per_serving?: number | null;
  ingredient_count?: number;
  // Critères de recherche — null tant que la recette n'a pas été classée.
  seasons: Season[] | null;
  diets: Diet[] | null;
  nutrition: Nutrition | null;
  created_at: string;
  // Noms des ingrédients (liste /recipes uniquement), pour la recherche texte.
  ingredient_names?: string[];
  // Compte Instagram / chaîne YouTube de la vidéo source (null : inconnu).
  source_author?: string | null;
  source_author_url?: string | null;
  // Photo de profil du compte (chaînes YouTube seulement), liste /recipes uniquement.
  source_author_avatar_url?: string | null;
};

export type RecipePatch = {
  status?: RecipeStatus;
  meal_type?: MealType;
  seasons?: Season[];
  diets?: Diet[];
  is_favorite?: boolean;
};

export type RecipeIngredientLink = {
  id: string;
  ingredient_id: string;
  raw_name: string | null;
  quantity: number | null;
  unit: string | null;
  position: number;
  ingredients: { id: string; canonical_name: string; display_name: string };
};

export type Recipe = RecipeSummary & {
  ingredients: Ingredient[];
  steps: string[];
  raw_transcript: string | null;
  // Joint depuis le catalogue normalisé. Vide si la recette n'a pas encore
  // été migrée — dans ce cas l'UI retombe sur le tableau `ingredients` jsonb.
  recipe_ingredients?: RecipeIngredientLink[];
  // Auto-évaluation Claude renvoyée à l'import uniquement (non persistée DB).
  // Toujours absent sur GET /recipes/:id.
  fidelity?: 'high' | 'medium' | 'low';
  fidelity_comment?: string;
  // null tant que le calcul n'a pas été fait.
  nutrition_facts?: NutritionFacts | null;
};

// Valeurs nutritionnelles estimées par le serveur à partir de la table CIQUAL
// (ANSES). Poids crus, sans perte d'eau à la cuisson : à afficher comme estimation.
export type NutriScoreGrade = 'A' | 'B' | 'C' | 'D' | 'E';

export type NutritionFacts = {
  version: number;
  source: string;
  computed_at: string;
  servings: number;
  // Vrai si le nombre de portions n'était pas dans la recette et a été estimé.
  servings_estimated: boolean;
  total_weight_g: number;
  // Part du poids total rattachée à un aliment CIQUAL (0 à 1).
  coverage: number;
  per_serving: { kcal: number; protein_g: number; weight_g: number };
  per_100g: {
    kcal: number;
    energy_kj: number;
    protein_g: number;
    sugars_g: number;
    sat_fat_g: number;
    salt_g: number;
    fiber_g: number;
    fvl_pct: number;
  };
  // null si trop d'ingrédients n'ont pas pu être rattachés.
  nutriscore: { grade: NutriScoreGrade; score: number; beverage: boolean } | null;
  lines: { name: string; ciqual_code: string | null; ciqual_name: string | null; grams: number }[];
};

/** Message du chat « Discuter avec Claude » de la fiche recette. */
export type ChatMessage = { role: 'user' | 'assistant'; content: string };

/** Modification proposée par Claude (champs absents = inchangés). */
export type RecipeProposal = {
  summary: string;
  title?: string;
  servings?: number;
  ingredients?: Ingredient[];
  steps?: string[];
};

export type RecipeComment = {
  id: string;
  recipe_id: string;
  body: string;
  created_at: string;
};

export type MealSlot = 'midi' | 'soir';

export type MealPlan = {
  id: string;
  recipe_id: string;
  planned_date: string; // YYYY-MM-DD
  slot: MealSlot;
  // Portions prévues pour ce repas (null = celles de la recette).
  servings: number | null;
  // Repas retiré de la liste de courses.
  shopping_excluded: boolean;
  created_at: string;
  recipes: Pick<
    RecipeSummary,
    | 'id'
    | 'title'
    | 'thumbnail_url'
    | 'meal_type'
    | 'status'
    | 'servings'
    | 'prep_time_minutes'
    | 'cook_time_minutes'
    | 'rest_time_minutes'
  > | null;
};

export type ShoppingMeal = {
  id: string; // meal_plan id
  recipe_id: string;
  title: string;
  thumbnail_url: string | null;
  date: string; // YYYY-MM-DD
  slot: MealSlot;
  servings: number | null;
  recipe_servings: number | null;
  scale: number;
  excluded: boolean;
};

export type ShoppingItem = {
  key: string;
  name: string;
  quantity: string | null; // « 700 g + 2 c. à s. », null si aucune quantité
  sources: { meal_plan_id: string; recipe_id: string; title: string; date: string; slot: MealSlot; quantity: string | null }[];
  checked: boolean;
  // Article ajouté à la main et rangé dans ce rayon (sinon null : ingrédient des recettes).
  extra_id: string | null;
};

export type AisleOption = { key: string; label: string; emoji: string };

export type ShoppingAisle = {
  key: string;
  label: string;
  emoji: string;
  pantry: boolean; // « Placard », replié par défaut
  items: ShoppingItem[];
};

export type ShoppingExtra = { id: string; label: string; checked: boolean };

export type ShoppingList = {
  week: string; // lundi, YYYY-MM-DD
  from: string;
  to: string;
  meals: ShoppingMeal[];
  aisles: ShoppingAisle[];
  extras: ShoppingExtra[];
  // Rayons proposés pour « Ranger dans… », dans l'ordre du magasin.
  aisle_options: AisleOption[];
};

export type ImportResponse = {
  recipe: Recipe & { source_url: string; source_platform: string };
  saved_id: string | null;
  /** Lien déjà importé : `recipe` est la recette existante, rien n'a été créé. */
  already_imported?: boolean;
};

class ApiError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
    this.name = 'ApiError';
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...init?.headers,
    },
  });
  if (!res.ok) {
    let message = res.statusText;
    try {
      const body = await res.json();
      if (body?.error) message = body.error;
    } catch {}
    throw new ApiError(res.status, message);
  }
  return res.json() as Promise<T>;
}

export const api = {
  health: () => request<{ status: string }>('/health'),

  listRecipes: () =>
    request<{ recipes: RecipeSummary[] }>('/recipes').then((r) => r.recipes),

  getRecipe: (id: string) =>
    request<{ recipe: Recipe }>(`/recipes/${id}`).then((r) => r.recipe),

  // `importId` : renvoyer la même demande redonne le résultat du même import.
  importRecipe: (params: { importId: string; url: string; notes?: string }, signal?: AbortSignal) =>
    request<ImportResponse>('/import-recipe', {
      method: 'POST',
      body: JSON.stringify(params),
      signal,
    }),

  deleteRecipe: (id: string) =>
    request<{ ok: true }>(`/recipes/${id}`, { method: 'DELETE' }),

  updateRecipe: (id: string, patch: RecipePatch) =>
    request<{ recipe: Recipe }>(`/recipes/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }).then((r) => r.recipe),

  computeNutrition: (id: string) =>
    request<{ nutrition_facts: NutritionFacts | null }>(`/recipes/${id}/nutrition`, { method: 'POST' }).then(
      (r) => r.nutrition_facts,
    ),

  chatAboutRecipe: (recipeId: string, messages: ChatMessage[]) =>
    request<{ reply: string; proposal: RecipeProposal | null }>(`/recipes/${recipeId}/chat`, {
      method: 'POST',
      body: JSON.stringify({ messages }),
    }),

  applyRecipeChanges: (recipeId: string, changes: Omit<RecipeProposal, 'summary'>) =>
    request<{ recipe: Recipe }>(`/recipes/${recipeId}/apply-changes`, {
      method: 'POST',
      body: JSON.stringify(changes),
    }).then((r) => r.recipe),

  listComments: (recipeId: string) =>
    request<{ comments: RecipeComment[] }>(`/recipes/${recipeId}/comments`).then((r) => r.comments),

  addComment: (recipeId: string, body: string) =>
    request<{ comment: RecipeComment }>(`/recipes/${recipeId}/comments`, {
      method: 'POST',
      body: JSON.stringify({ body }),
    }).then((r) => r.comment),

  deleteComment: (recipeId: string, commentId: string) =>
    request<{ ok: true }>(`/recipes/${recipeId}/comments/${commentId}`, { method: 'DELETE' }),

  listMealPlans: (from: string, to: string) =>
    request<{ meal_plans: MealPlan[] }>(`/meal-plans?from=${from}&to=${to}`).then(
      (r) => r.meal_plans,
    ),

  createMealPlan: (params: { recipe_id: string; date: string; slot: MealSlot; servings?: number | null }) =>
    request<{ meal_plan: MealPlan }>('/meal-plans', {
      method: 'POST',
      body: JSON.stringify(params),
    }).then((r) => r.meal_plan),

  deleteMealPlan: (id: string) =>
    request<{ ok: true }>(`/meal-plans/${id}`, { method: 'DELETE' }),

  updateMealPlan: (id: string, patch: { servings?: number | null; shopping_excluded?: boolean }) =>
    request<{ meal_plan: MealPlan }>(`/meal-plans/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }).then((r) => r.meal_plan),

  getShoppingList: (week: string, from: string) =>
    request<ShoppingList>(`/shopping-list?week=${week}&from=${from}`),

  setShoppingCheck: (params: { week: string; key: string; checked: boolean }) =>
    request<{ ok: true }>('/shopping-list/checks', { method: 'PATCH', body: JSON.stringify(params) }),

  addShoppingExtra: (params: { week: string; label: string }) =>
    request<{ extra: ShoppingExtra }>('/shopping-list/extras', {
      method: 'POST',
      body: JSON.stringify(params),
    }).then((r) => r.extra),

  /** `aisle` : clé de rayon (null = rayon par défaut, « Autres »). */
  updateShoppingExtra: (id: string, patch: { checked?: boolean; aisle?: string | null }) =>
    request<{ extra: ShoppingExtra }>(`/shopping-list/extras/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }).then((r) => r.extra),

  /** Range un ingrédient dans un rayon pour toutes les semaines (null = rayon automatique). */
  setShoppingAisle: (key: string, aisle: string | null) =>
    request<{ ok: true }>('/shopping-list/aisle', { method: 'PATCH', body: JSON.stringify({ key, aisle }) }),

  deleteShoppingExtra: (id: string) =>
    request<{ ok: true }>(`/shopping-list/extras/${id}`, { method: 'DELETE' }),

  listIngredients: (query?: string) => {
    const qs = query && query.trim() ? `?q=${encodeURIComponent(query.trim())}` : '';
    return request<{ ingredients: IngredientSummary[] }>(`/ingredients${qs}`).then(
      (r) => r.ingredients,
    );
  },

  matchFridge: (ids: string[]) =>
    request<{ matches: FridgeMatch[] }>(`/ingredients/match`, {
      method: 'POST',
      body: JSON.stringify({ ids }),
    }).then((r) => r.matches),

  getIngredient: (id: string) =>
    request<{ ingredient: IngredientDetail; recipes: RecipeSummary[] }>(`/ingredients/${id}`),
};

export { ApiError, API_URL };
