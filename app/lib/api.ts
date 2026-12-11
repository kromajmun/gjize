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

export const NUTRITIONS: { value: Nutrition; label: string }[] = [
  { value: 'healthy', label: 'Healthy' },
  { value: 'equilibre', label: 'Équilibré' },
  { value: 'gourmand', label: 'Gourmand' },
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
  servings: number | null;
  meal_type: MealType;
  status: RecipeStatus;
  is_favorite: boolean;
  // Critères de recherche — null tant que la recette n'a pas été classée.
  seasons: Season[] | null;
  diets: Diet[] | null;
  nutrition: Nutrition | null;
  created_at: string;
  // Noms des ingrédients (liste /recipes uniquement), pour la recherche texte.
  ingredient_names?: string[];
};

export type RecipePatch = {
  status?: RecipeStatus;
  meal_type?: MealType;
  seasons?: Season[];
  diets?: Diet[];
  nutrition?: Nutrition | null;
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
};

export type MealSlot = 'midi' | 'soir';

export type MealPlan = {
  id: string;
  recipe_id: string;
  planned_date: string; // YYYY-MM-DD
  slot: MealSlot;
  created_at: string;
  recipes: Pick<
    RecipeSummary,
    'id' | 'title' | 'thumbnail_url' | 'meal_type' | 'status' | 'prep_time_minutes' | 'cook_time_minutes'
  > | null;
};

export type ImportResponse = {
  recipe: Recipe & { source_url: string; source_platform: string };
  saved_id: string | null;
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

  importRecipe: (params: { url: string; notes?: string }) =>
    request<ImportResponse>('/import-recipe', {
      method: 'POST',
      body: JSON.stringify(params),
    }),

  deleteRecipe: (id: string) =>
    request<{ ok: true }>(`/recipes/${id}`, { method: 'DELETE' }),

  updateRecipe: (id: string, patch: RecipePatch) =>
    request<{ recipe: Recipe }>(`/recipes/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }).then((r) => r.recipe),

  listMealPlans: (from: string, to: string) =>
    request<{ meal_plans: MealPlan[] }>(`/meal-plans?from=${from}&to=${to}`).then(
      (r) => r.meal_plans,
    ),

  createMealPlan: (params: { recipe_id: string; date: string; slot: MealSlot }) =>
    request<{ meal_plan: MealPlan }>('/meal-plans', {
      method: 'POST',
      body: JSON.stringify(params),
    }).then((r) => r.meal_plan),

  deleteMealPlan: (id: string) =>
    request<{ ok: true }>(`/meal-plans/${id}`, { method: 'DELETE' }),

  listIngredients: (query?: string) => {
    const qs = query && query.trim() ? `?q=${encodeURIComponent(query.trim())}` : '';
    return request<{ ingredients: IngredientSummary[] }>(`/ingredients${qs}`).then(
      (r) => r.ingredients,
    );
  },

  getIngredient: (id: string) =>
    request<{ ingredient: IngredientDetail; recipes: RecipeSummary[] }>(`/ingredients/${id}`),
};

export { ApiError, API_URL };
