import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ShoppingItem, ShoppingList } from './api';
import { addDays, today, toISODate } from './dates';

/**
 * Liste de courses d'une semaine (lundi = `week`), recalculée par le serveur
 * depuis le planning à chaque ouverture : seules les cases cochées et les
 * articles ajoutés à la main sont sauvegardés.
 */
export function useShoppingList(week: string, from: string) {
  return useQuery({
    queryKey: ['shopping', week, from],
    queryFn: () => api.getShoppingList(week, from),
    retry: false,
  });
}

/**
 * Mutations « optimistes » : au magasin on coche vite, l'écran réagit tout de
 * suite et le serveur suit. En cas d'échec, on revient à l'état précédent.
 */
function useOptimistic<V>(
  week: string,
  from: string,
  mutationFn: (vars: V) => Promise<unknown>,
  apply: (list: ShoppingList, vars: V) => ShoppingList,
  { refetch = false }: { refetch?: boolean } = {},
) {
  const queryClient = useQueryClient();
  const key = ['shopping', week, from];
  return useMutation({
    mutationFn,
    onMutate: async (vars: V) => {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<ShoppingList>(key);
      if (previous) queryClient.setQueryData(key, apply(previous, vars));
      return { previous };
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.previous) queryClient.setQueryData(key, ctx.previous);
    },
    onSettled: () => {
      if (refetch) queryClient.invalidateQueries({ queryKey: ['shopping'] });
    },
  });
}

export function useToggleItem(week: string, from: string) {
  return useOptimistic(
    week,
    from,
    (v: { key: string; checked: boolean }) => api.setShoppingCheck({ week, ...v }),
    (list, v) => ({
      ...list,
      aisles: list.aisles.map((a) => ({
        ...a,
        items: a.items.map((i) => (i.key === v.key ? { ...i, checked: v.checked } : i)),
      })),
    }),
  );
}

export function useToggleExtra(week: string, from: string) {
  return useOptimistic(
    week,
    from,
    (v: { id: string; checked: boolean }) => api.updateShoppingExtra(v.id, { checked: v.checked }),
    (list, v) => ({
      ...list,
      extras: list.extras.map((e) => (e.id === v.id ? { ...e, checked: v.checked } : e)),
      // Un ajout manuel rangé dans un rayon y apparaît comme un article.
      aisles: list.aisles.map((a) => ({
        ...a,
        items: a.items.map((i) => (i.extra_id === v.id ? { ...i, checked: v.checked } : i)),
      })),
    }),
  );
}

export function useDeleteExtra(week: string, from: string) {
  return useOptimistic(
    week,
    from,
    (id: string) => api.deleteShoppingExtra(id),
    (list, id) => ({
      ...list,
      extras: list.extras.filter((e) => e.id !== id),
      aisles: list.aisles
        .map((a) => ({ ...a, items: a.items.filter((i) => i.extra_id !== id) }))
        .filter((a) => a.items.length > 0),
    }),
  );
}

export function useAddExtra(week: string, from: string) {
  return useOptimistic(
    week,
    from,
    (label: string) => api.addShoppingExtra({ week, label }),
    // L'article arrive dans « Autres » (comme côté serveur).
    (list, label) =>
      putInAisle(list, 'autres', {
        key: `x:tmp-${Date.now()}`,
        name: label,
        quantity: null,
        sources: [],
        checked: false,
        extra_id: null,
      }),
    { refetch: true },
  );
}

/**
 * Ranger un article dans un autre rayon. Ingrédient des recettes : pour toutes
 * les semaines ; ajout manuel : pour cette liste.
 */
export type MoveTarget = { key: string; extraId: string | null; to: string };

export function useMoveItem(week: string, from: string) {
  return useOptimistic(
    week,
    from,
    (v: MoveTarget) =>
      v.extraId ? api.updateShoppingExtra(v.extraId, { aisle: v.to }) : api.setShoppingAisle(v.key, v.to),
    (list, v) => moveInList(list, v),
    { refetch: true },
  );
}

function moveInList(list: ShoppingList, v: MoveTarget): ShoppingList {
  let item: ShoppingItem | undefined;
  for (const a of list.aisles) item ??= a.items.find((i) => i.key === v.key);
  if (!item) return list;
  const without = {
    ...list,
    aisles: list.aisles
      .map((a) => ({ ...a, items: a.items.filter((i) => i.key !== v.key) }))
      .filter((a) => a.items.length > 0),
  };
  return putInAisle(without, v.to, item);
}

/** Ajoute un article dans un rayon (créé à sa place dans l'ordre du magasin s'il manque). */
function putInAisle(list: ShoppingList, key: string, item: ShoppingItem): ShoppingList {
  const opt = list.aisle_options.find((o) => o.key === key);
  if (!opt) return list;
  const byName = (x: ShoppingItem, y: ShoppingItem) => x.name.localeCompare(y.name, 'fr');
  const order = list.aisle_options.map((o) => o.key);
  const exists = list.aisles.some((a) => a.key === key);
  const aisles = exists
    ? list.aisles.map((a) => (a.key === key ? { ...a, items: [...a.items, item].sort(byName) } : a))
    : [...list.aisles, { ...opt, pantry: key === 'placard', items: [item] }].sort(
        (x, y) => order.indexOf(x.key) - order.indexOf(y.key),
      );
  return { ...list, aisles };
}

/** Retirer / remettre un repas, ou changer ses portions : la liste est recalculée. */
export function useUpdateMeal(week: string, from: string) {
  const queryClient = useQueryClient();
  return useOptimistic(
    week,
    from,
    (v: { id: string; shopping_excluded?: boolean; servings?: number | null }) => {
      const { id, ...patch } = v;
      return api.updateMealPlan(id, patch).then((r) => {
        queryClient.invalidateQueries({ queryKey: ['meal-plans'] });
        return r;
      });
    },
    (list, v) => ({
      ...list,
      meals: list.meals.map((m) =>
        m.id === v.id
          ? {
              ...m,
              excluded: v.shopping_excluded ?? m.excluded,
              servings: v.servings !== undefined ? v.servings : m.servings,
            }
          : m,
      ),
    }),
    { refetch: true },
  );
}

/** Texte brut de la liste, pour l'envoyer par SMS / messagerie. */
export function shoppingListText(list: ShoppingList, title: string): string {
  const lines = [`🛒 ${title}`];
  for (const a of list.aisles) {
    const todo = a.items.filter((i) => !i.checked);
    if (!todo.length) continue;
    lines.push('', `${a.emoji} ${a.label}`);
    for (const i of todo) lines.push(`- ${i.name}${i.quantity ? ` · ${i.quantity}` : ''}`);
  }
  const extras = list.extras.filter((e) => !e.checked);
  if (extras.length) {
    lines.push('', '➕ En plus');
    for (const e of extras) lines.push(`- ${e.label}`);
  }
  return lines.join('\n');
}

/**
 * Lien vers la liste de la semaine qui commence `weekStart` (depuis le
 * planning). Semaine en cours : à partir d'aujourd'hui (on ne rachète pas les
 * repas passés) ; semaine passée ou future : toute la semaine.
 */
export function shoppingHref(weekStart: Date) {
  const now = today();
  const end = addDays(weekStart, 6);
  const from = now >= weekStart && now <= end ? now : weekStart;
  return { pathname: '/courses' as const, params: { week: toISODate(weekStart), from: toISODate(from) } };
}

/**
 * Drive Leclerc où l'on fait les courses (Saint-Herblain Atlantis). Leclerc
 * n'a pas d'API pour remplir un panier : chaque article ouvre simplement la
 * recherche du Drive sur ce produit. Surchargeable par EXPO_PUBLIC_LECLERC_DRIVE_URL
 * (adresse du magasin, sans « /recherche.aspx »).
 */
const LECLERC_DRIVE_URL = (
  process.env.EXPO_PUBLIC_LECLERC_DRIVE_URL ??
  'https://fd8-courses.leclercdrive.fr/magasin-224401-001040-Saint-Herblain---Atlantis'
).replace(/\/$/, '');

/** Recherche d'un article sur le Drive Leclerc (« Chou blanc » → ?TexteRecherche=chou%20blanc). */
export function leclercSearchUrl(name: string): string {
  return `${LECLERC_DRIVE_URL}/recherche.aspx?TexteRecherche=${encodeURIComponent(name.trim().toLowerCase())}`;
}
