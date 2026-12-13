import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ShoppingList } from './api';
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
    (v: { id: string; checked: boolean }) => api.updateShoppingExtra(v.id, v.checked),
    (list, v) => ({ ...list, extras: list.extras.map((e) => (e.id === v.id ? { ...e, checked: v.checked } : e)) }),
  );
}

export function useDeleteExtra(week: string, from: string) {
  return useOptimistic(
    week,
    from,
    (id: string) => api.deleteShoppingExtra(id),
    (list, id) => ({ ...list, extras: list.extras.filter((e) => e.id !== id) }),
  );
}

export function useAddExtra(week: string, from: string) {
  return useOptimistic(
    week,
    from,
    (label: string) => api.addShoppingExtra({ week, label }),
    (list, label) => ({
      ...list,
      extras: [...list.extras, { id: `tmp-${Date.now()}`, label, checked: false }],
    }),
    { refetch: true },
  );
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
