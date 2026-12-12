import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, MealPlan, MealSlot } from './api';

export const SLOT_LABEL: Record<MealSlot, string> = {
  midi: 'Midi',
  soir: 'Soir',
};

export const SLOTS: MealSlot[] = ['midi', 'soir'];

/** Repas planifiés entre deux dates incluses (YYYY-MM-DD). */
export function useMealPlans(from: string, to: string) {
  return useQuery({
    queryKey: ['meal-plans', from, to],
    queryFn: () => api.listMealPlans(from, to),
    retry: false,
  });
}

/** Regroupe par date puis par créneau : map['2026-12-11'].soir = [...]. */
export function groupByDay(plans: MealPlan[] | undefined) {
  const map: Record<string, Record<MealSlot, MealPlan[]>> = {};
  for (const p of plans ?? []) {
    map[p.planned_date] ??= { midi: [], soir: [] };
    map[p.planned_date][p.slot].push(p);
  }
  return map;
}

export function useCreateMealPlan() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: api.createMealPlan,
    // Le serveur bascule aussi le statut (À tester ↔ Planifiée) : on rafraîchit
    // le planning, la liste et les fiches recettes.
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['meal-plans'] });
      queryClient.invalidateQueries({ queryKey: ['recipes'] });
      queryClient.invalidateQueries({ queryKey: ['recipe'] });
      queryClient.invalidateQueries({ queryKey: ['shopping'] });
    },
  });
}

export function useDeleteMealPlan() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: api.deleteMealPlan,
    // Le serveur bascule aussi le statut (À tester ↔ Planifiée) : on rafraîchit
    // le planning, la liste et les fiches recettes.
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['meal-plans'] });
      queryClient.invalidateQueries({ queryKey: ['recipes'] });
      queryClient.invalidateQueries({ queryKey: ['recipe'] });
      queryClient.invalidateQueries({ queryKey: ['shopping'] });
    },
  });
}
