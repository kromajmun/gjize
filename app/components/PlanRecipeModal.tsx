import { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { MealSlot } from '../lib/api';
import { addDays, MONTHS, today, toISODate, WEEKDAYS_SHORT, weekdayIndex } from '../lib/dates';
import { SLOT_LABEL, SLOTS, useCreateMealPlan } from '../lib/mealPlans';
import { PortionsStepper } from './PortionsStepper';
import { colors, radii, spacing, fonts, shadows } from '../lib/theme';

const DAYS_AHEAD = 21;

/**
 * Planifier une recette depuis sa fiche : on choisit un jour (3 semaines à
 * venir), un créneau midi / soir et, si la recette les indique, les portions
 * (pré-remplies avec celles choisies sur la fiche) : la liste de courses
 * met les quantités à l'échelle.
 */
export function PlanRecipeModal({
  visible,
  recipeId,
  recipeTitle,
  recipeServings = null,
  initialServings = null,
  onClose,
}: {
  visible: boolean;
  recipeId: string;
  recipeTitle: string;
  recipeServings?: number | null;
  initialServings?: number | null;
  onClose: () => void;
}) {
  const start = today();
  const days = Array.from({ length: DAYS_AHEAD }, (_, i) => addDays(start, i));
  const [selected, setSelected] = useState(toISODate(start));
  const [slot, setSlot] = useState<MealSlot>('soir');
  const [servings, setServings] = useState<number | null>(initialServings ?? recipeServings);
  const create = useCreateMealPlan();

  // À chaque ouverture, on repart des portions choisies sur la fiche.
  useEffect(() => {
    if (visible) setServings(initialServings ?? recipeServings);
  }, [visible, initialServings, recipeServings]);

  const submit = () =>
    create.mutate(
      {
        recipe_id: recipeId,
        date: selected,
        slot,
        servings: servings && servings !== recipeServings ? servings : null,
      },
      { onSuccess: () => onClose() },
    );

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.sheet} onPress={() => {}}>
          <Text style={styles.eyebrow}>Planifier</Text>
          <Text style={styles.title} numberOfLines={2}>
            {recipeTitle}
          </Text>

          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.days}>
            {days.map((d) => {
              const iso = toISODate(d);
              const active = iso === selected;
              return (
                <Pressable
                  key={iso}
                  onPress={() => setSelected(iso)}
                  style={[styles.day, active && styles.dayActive]}
                >
                  <Text style={[styles.dayName, active && styles.dayTextActive]}>
                    {WEEKDAYS_SHORT[weekdayIndex(d)]}
                  </Text>
                  <Text style={[styles.dayNum, active && styles.dayTextActive]}>{d.getDate()}</Text>
                  <Text style={[styles.dayMonth, active && styles.dayTextActive]}>
                    {MONTHS[d.getMonth()].slice(0, 3)}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          <View style={styles.slotRow}>
            {SLOTS.map((s) => (
              <Pressable
                key={s}
                onPress={() => setSlot(s)}
                style={[styles.slotChip, slot === s && styles.slotChipActive]}
              >
                <Text style={[styles.slotChipText, slot === s && styles.slotChipTextActive]}>
                  {SLOT_LABEL[s]}
                </Text>
              </Pressable>
            ))}
          </View>

          {recipeServings ? (
            <View style={styles.portionsRow}>
              <Text style={styles.portionsLabel}>Portions</Text>
              <PortionsStepper value={servings ?? recipeServings} onChange={setServings} />
            </View>
          ) : null}

          {create.error && <Text style={styles.error}>{(create.error as Error).message}</Text>}

          <View style={styles.actions}>
            <Pressable onPress={onClose} style={styles.cancel}>
              <Text style={styles.cancelText}>Annuler</Text>
            </Pressable>
            <Pressable
              onPress={submit}
              disabled={create.isPending}
              style={({ pressed }) => [styles.confirm, (pressed || create.isPending) && { opacity: 0.7 }]}
            >
              <Text style={styles.confirmText}>{create.isPending ? 'Ajout…' : 'Ajouter au menu'}</Text>
            </Pressable>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: colors.overlay,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  sheet: {
    width: '100%',
    maxWidth: 480,
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    padding: spacing.lg,
    gap: spacing.md,
  },
  eyebrow: {
    fontSize: 11,
    fontFamily: fonts.bold,
    color: colors.accent,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  title: { fontSize: 20, fontFamily: fonts.display, color: colors.text, marginTop: -spacing.sm },
  days: { gap: spacing.sm, paddingVertical: spacing.xs },
  day: {
    width: 56,
    alignItems: 'center',
    paddingVertical: spacing.sm,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bg,
  },
  dayActive: { backgroundColor: colors.accent, borderColor: colors.accent },
  dayName: { fontSize: 11, color: colors.textMuted, textTransform: 'uppercase', fontFamily: fonts.semibold },
  dayNum: { fontSize: 20, fontFamily: fonts.bold, color: colors.text },
  dayMonth: { fontFamily: fonts.regular, fontSize: 11, color: colors.textMuted },
  dayTextActive: { color: colors.onAccent },
  slotRow: { flexDirection: 'row', gap: spacing.sm },
  slotChip: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: spacing.sm,
    borderRadius: radii.pill,
    borderWidth: 1.5,
    borderColor: colors.border,
  },
  slotChipActive: { backgroundColor: colors.accent, borderColor: colors.accent },
  slotChipText: { fontSize: 14, fontFamily: fonts.semibold, color: colors.text },
  slotChipTextActive: { color: colors.onAccent },
  portionsRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  portionsLabel: { fontFamily: fonts.semibold, fontSize: 14, color: colors.text },
  error: { color: colors.danger, fontFamily: fonts.regular, fontSize: 13 },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: spacing.sm },
  cancel: { paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
  cancelText: { color: colors.textMuted, fontFamily: fonts.semibold, fontSize: 15 },
  confirm: {
    backgroundColor: colors.accent,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderRadius: radii.pill,
    ...shadows.button,
  },
  confirmText: { color: colors.onAccent, fontFamily: fonts.bold, fontSize: 15 },
});
