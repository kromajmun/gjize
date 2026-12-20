import { useMemo, useState } from 'react';
import { useRouter } from 'expo-router';
import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MealPlan, MealSlot } from '../../lib/api';
import {
  addDays,
  addMonths,
  formatDayLong,
  formatMonth,
  formatWeekRange,
  isSameDay,
  monthGrid,
  relativeDayLabel,
  startOfMonth,
  today,
  toISODate,
  WEEKDAYS_SHORT,
} from '../../lib/dates';
import {
  groupByDay,
  SLOT_LABEL,
  SLOTS,
  useCreateMealPlan,
  useDeleteMealPlan,
  useMealPlans,
} from '../../lib/mealPlans';
import { nextSevenDays, shoppingHref } from '../../lib/shopping';
import { RecipePickerModal } from '../../components/RecipePickerModal';
import { PotIcon } from '../../components/Icons';
import { colors, radii, spacing, fonts, shadows } from '../../lib/theme';

type View_ = 'week' | 'month';

const catShopping = require('../../assets/images/cat-shopping.png');
const CAT_SHOPPING_RATIO = 550 / 560;
const SHOPPING_CAT_WIDTH = 110;

// Vue et période persistées au niveau module pour survivre aux navigations
// (comme les filtres de la recherche).
const persisted = { view: 'week' as View_, anchor: toISODate(today()) };

export default function PlanningScreen() {
  const router = useRouter();
  const now = today();
  const [view, _setView] = useState<View_>(persisted.view);
  const [anchor, _setAnchor] = useState<Date>(() => {
    const [y, m, d] = persisted.anchor.split('-').map(Number);
    return new Date(y, m - 1, d);
  });
  const [selectedDay, setSelectedDay] = useState<Date>(now);
  const [picker, setPicker] = useState<{ date: Date; slot: MealSlot } | null>(null);

  const setView = (v: View_) => {
    persisted.view = v;
    _setView(v);
    // La vue « 7 jours » repart toujours d'aujourd'hui.
    if (v === 'week') setAnchor(now);
  };
  const setAnchor = (d: Date) => { persisted.anchor = toISODate(d); _setAnchor(d); };

  // Période affichée : 7 jours glissants à partir d'anchor (aujourd'hui par
  // défaut) ou grille du mois (6 semaines).
  const weekStart = anchor;
  const grid = useMemo(() => monthGrid(anchor), [anchor]);
  const rangeFrom = view === 'week' ? weekStart : grid[0];
  const rangeTo = view === 'week' ? addDays(weekStart, 6) : grid[grid.length - 1];

  const { data, error } = useMealPlans(toISODate(rangeFrom), toISODate(rangeTo));
  // Aujourd'hui peut sortir de la période affichée : requête dédiée (cache partagé).
  const todayIso = toISODate(now);
  const { data: todayData } = useMealPlans(todayIso, todayIso);
  // La liste de courses porte toujours sur les 7 prochains jours.
  const shoppingRange = nextSevenDays();
  const { data: shoppingPlans } = useMealPlans(shoppingRange.from, shoppingRange.to);
  const shoppingCount = shoppingPlans?.length ?? 0;
  const byDay = groupByDay(data);
  const todayPlans = groupByDay(todayData)[todayIso];

  const create = useCreateMealPlan();
  const remove = useDeleteMealPlan();

  const openRecipe = (id: string) => router.push(`/recipe/${id}`);
  const openPicker = (date: Date, slot: MealSlot = 'soir') => setPicker({ date, slot });

  const shift = (dir: -1 | 1) =>
    setAnchor(view === 'week' ? addDays(anchor, 7 * dir) : addMonths(anchor, dir));

  const showingCurrent =
    view === 'week'
      ? isSameDay(weekStart, now)
      : isSameDay(startOfMonth(anchor), startOfMonth(now));
  const periodLabel =
    view === 'week'
      ? showingCurrent
        ? 'Les 7 prochains jours'
        : formatWeekRange(weekStart)
      : formatMonth(anchor);

  const plannedThisPeriod = data?.length ?? 0;

  return (
    <SafeAreaView style={styles.container} edges={[]}>
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: spacing.xl }]}>
        {/* En-tête */}
        <View style={styles.hero}>
          <Text style={styles.heroDate}>{capitalize(formatDayLong(now))}</Text>
          <Text style={styles.heroTitle}>Qu'est-ce qu'on mange ?</Text>
        </View>

        {/* Aujourd'hui */}
        <View style={styles.todayCard}>
          <Text style={styles.todayLabel}>Au menu aujourd'hui</Text>
          <View style={styles.todaySlots}>
            {SLOTS.map((slot) => {
              const plans = todayPlans?.[slot] ?? [];
              return (
                <View key={slot} style={styles.todaySlot}>
                  <Text style={styles.todaySlotLabel}>{SLOT_LABEL[slot]}</Text>
                  {plans.length === 0 ? (
                    <Pressable
                      onPress={() => openPicker(now, slot)}
                      style={({ pressed }) => [styles.todayEmpty, pressed && { opacity: 0.7 }]}
                    >
                      <Text style={styles.todayEmptyText}>+ Choisir une recette</Text>
                    </Pressable>
                  ) : (
                    plans.map((p) => (
                      <Pressable
                        key={p.id}
                        onPress={() => p.recipes && openRecipe(p.recipes.id)}
                        style={({ pressed }) => [styles.todayMeal, pressed && { opacity: 0.8 }]}
                      >
                        <Thumb uri={p.recipes?.thumbnail_url} size={44} />
                        <Text style={styles.todayMealTitle} numberOfLines={2}>
                          {p.recipes?.title ?? 'Recette supprimée'}
                        </Text>
                      </Pressable>
                    ))
                  )}
                </View>
              );
            })}
          </View>
        </View>

        {/* Barre de navigation du calendrier */}
        <View style={styles.toolbar}>
          <View style={styles.segment}>
            {(['week', 'month'] as View_[]).map((v) => (
              <Pressable
                key={v}
                onPress={() => setView(v)}
                style={[styles.segmentItem, view === v && styles.segmentItemActive]}
              >
                <Text style={[styles.segmentText, view === v && styles.segmentTextActive]}>
                  {v === 'week' ? 'Semaine' : 'Mois'}
                </Text>
              </Pressable>
            ))}
          </View>
          {!showingCurrent && (
            <Pressable onPress={() => { setAnchor(now); setSelectedDay(now); }} hitSlop={8}>
              <Text style={styles.todayLink}>Aujourd'hui</Text>
            </Pressable>
          )}
        </View>

        <View style={styles.periodRow}>
          <Pressable onPress={() => shift(-1)} hitSlop={12} style={styles.arrow}>
            <Text style={styles.arrowText}>‹</Text>
          </Pressable>
          <View style={{ alignItems: 'center' }}>
            <Text style={styles.periodLabel}>{periodLabel}</Text>
            {view === 'week' && (
              <Text style={styles.periodSub}>
                {plannedThisPeriod === 0
                  ? 'Rien de prévu pour l’instant'
                  : `${plannedThisPeriod} repas prévu${plannedThisPeriod > 1 ? 's' : ''}`}
              </Text>
            )}
          </View>
          <Pressable onPress={() => shift(1)} hitSlop={12} style={styles.arrow}>
            <Text style={styles.arrowText}>›</Text>
          </Pressable>
        </View>

        {shoppingCount > 0 && (
          <Pressable
            onPress={() => router.push(shoppingHref())}
            accessibilityRole="button"
            accessibilityLabel="Ouvrir la liste de courses des 7 prochains jours"
            style={({ pressed }) => [styles.shoppingCta, pressed && styles.shoppingCtaPressed]}
          >
            {/* Le chat au caddie dépasse du bouton, comme sur « On mange quoi ? » */}
            <Image source={catShopping} style={styles.shoppingCat} resizeMode="contain" />
            <View style={{ flex: 1 }}>
              <Text style={styles.shoppingTitle}>Liste de courses</Text>
              <Text style={styles.shoppingSubtitle}>
                {shoppingCount} repas sur les 7 prochains jours, rangés par rayon
              </Text>
            </View>
            <Text style={styles.shoppingArrow}>→</Text>
          </Pressable>
        )}

        {error && (
          <View style={styles.errorBox}>
            <Text style={styles.errorTitle}>Impossible de charger les menus</Text>
            <Text style={styles.errorText}>{(error as Error).message}</Text>
          </View>
        )}

        {view === 'week' ? (
          <View style={styles.weekList}>
            {Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)).map((d) => (
              <DayCard
                key={toISODate(d)}
                date={d}
                plans={byDay[toISODate(d)]}
                isToday={isSameDay(d, now)}
                isPast={d < now}
                onAdd={(slot) => openPicker(d, slot)}
                onOpen={openRecipe}
                onRemove={(id) => remove.mutate(id)}
              />
            ))}
          </View>
        ) : (
          <>
            <MonthGrid
              grid={grid}
              month={anchor}
              byDay={byDay}
              now={now}
              selected={selectedDay}
              onSelect={setSelectedDay}
            />
            <DayCard
              date={selectedDay}
              plans={byDay[toISODate(selectedDay)]}
              isToday={isSameDay(selectedDay, now)}
              isPast={selectedDay < now}
              onAdd={(slot) => openPicker(selectedDay, slot)}
              onOpen={openRecipe}
              onRemove={(id) => remove.mutate(id)}
            />
          </>
        )}
      </ScrollView>

      <RecipePickerModal
        visible={!!picker}
        date={picker?.date ?? null}
        initialSlot={picker?.slot}
        pending={create.isPending}
        error={create.error ? (create.error as Error).message : null}
        onClose={() => { setPicker(null); create.reset(); }}
        onPick={(recipe, slot) => {
          if (!picker) return;
          create.mutate(
            { recipe_id: recipe.id, date: toISODate(picker.date), slot },
            { onSuccess: () => setPicker(null) },
          );
        }}
      />
    </SafeAreaView>
  );
}

function DayCard({
  date,
  plans,
  isToday,
  isPast,
  onAdd,
  onOpen,
  onRemove,
}: {
  date: Date;
  plans?: Record<MealSlot, MealPlan[]>;
  isToday: boolean;
  isPast: boolean;
  onAdd: (slot: MealSlot) => void;
  onOpen: (recipeId: string) => void;
  onRemove: (planId: string) => void;
}) {
  return (
    <View style={[styles.dayCard, isToday && styles.dayCardToday, isPast && !isToday && styles.dayCardPast]}>
      <View style={styles.dayHeader}>
        <Text style={[styles.dayTitle, isToday && { color: colors.accent }]}>
          {relativeDayLabel(date)}
        </Text>
        {(isToday || Math.abs(date.getTime() - today().getTime()) <= 86_400_000) && (
          <Text style={styles.daySub}>{formatDayLong(date)}</Text>
        )}
      </View>
      {SLOTS.map((slot) => {
        const list = plans?.[slot] ?? [];
        return (
          <View key={slot} style={styles.slotRow}>
            <Text style={styles.slotLabel}>{SLOT_LABEL[slot]}</Text>
            <View style={styles.slotItems}>
              {list.map((p) => (
                <View key={p.id} style={styles.mealChip}>
                  <Pressable
                    onPress={() => p.recipes && onOpen(p.recipes.id)}
                    style={({ pressed }) => [styles.mealChipMain, pressed && { opacity: 0.7 }]}
                  >
                    <Thumb uri={p.recipes?.thumbnail_url} size={28} />
                    <Text style={styles.mealChipText} numberOfLines={1}>
                      {p.recipes?.title ?? 'Recette supprimée'}
                    </Text>
                  </Pressable>
                  <Pressable onPress={() => onRemove(p.id)} hitSlop={8} style={styles.mealChipRemove}>
                    <Text style={styles.mealChipRemoveText}>✕</Text>
                  </Pressable>
                </View>
              ))}
              <Pressable
                onPress={() => onAdd(slot)}
                style={({ pressed }) => [styles.addChip, pressed && { opacity: 0.6 }]}
              >
                <Text style={styles.addChipText}>{list.length === 0 ? '+ Ajouter' : '+'}</Text>
              </Pressable>
            </View>
          </View>
        );
      })}
    </View>
  );
}

function MonthGrid({
  grid,
  month,
  byDay,
  now,
  selected,
  onSelect,
}: {
  grid: Date[];
  month: Date;
  byDay: Record<string, Record<MealSlot, MealPlan[]>>;
  now: Date;
  selected: Date;
  onSelect: (d: Date) => void;
}) {
  return (
    <View style={styles.monthCard}>
      <View style={styles.monthRow}>
        {WEEKDAYS_SHORT.map((w) => (
          <Text key={w} style={styles.monthWeekday}>
            {w}
          </Text>
        ))}
      </View>
      {Array.from({ length: 6 }, (_, row) => (
        <View key={row} style={styles.monthRow}>
          {grid.slice(row * 7, row * 7 + 7).map((d) => {
            const iso = toISODate(d);
            const plans = byDay[iso];
            const all = plans ? [...plans.midi, ...plans.soir] : [];
            const inMonth = d.getMonth() === month.getMonth();
            const isSel = isSameDay(d, selected);
            const isToday = isSameDay(d, now);
            return (
              <Pressable
                key={iso}
                onPress={() => onSelect(d)}
                style={[styles.monthCell, isSel && styles.monthCellSelected]}
              >
                <View style={[styles.monthNum, isToday && styles.monthNumToday]}>
                  <Text
                    style={[
                      styles.monthNumText,
                      !inMonth && { color: colors.border },
                      isToday && { color: colors.onAccent },
                    ]}
                  >
                    {d.getDate()}
                  </Text>
                </View>
                <View style={styles.monthThumbs}>
                  {all.slice(0, 2).map((p) => (
                    <Thumb key={p.id} uri={p.recipes?.thumbnail_url} size={18} round />
                  ))}
                  {all.length > 2 && <Text style={styles.monthMore}>+{all.length - 2}</Text>}
                </View>
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

function Thumb({ uri, size, round }: { uri?: string | null; size: number; round?: boolean }) {
  const style = {
    width: size,
    height: size,
    borderRadius: round ? size / 2 : radii.sm,
    backgroundColor: colors.accentMuted,
  };
  return uri ? (
    <Image source={{ uri }} style={style} />
  ) : (
    <View style={[style, { alignItems: 'center', justifyContent: 'center' }]}>
      <PotIcon color={colors.accent} size={size * 0.7} strokeWidth={1.8} />
    </View>
  );
}

function capitalize(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  content: {
    padding: spacing.lg,
    paddingBottom: 110,
    gap: spacing.lg,
    width: '100%',
    maxWidth: 720,
    alignSelf: 'center',
  },
  hero: { paddingTop: spacing.sm, gap: spacing.xs },
  heroDate: {
    fontSize: 13,
    fontFamily: fonts.semibold,
    color: colors.accent,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  heroTitle: {
    fontSize: 34,
    fontFamily: fonts.display,
    color: colors.accent,
    letterSpacing: -0.6,
    lineHeight: 38,
  },

  todayCard: {
    backgroundColor: colors.accent,
    borderRadius: radii.lg,
    padding: spacing.lg,
    ...shadows.button,
    gap: spacing.md,
  },
  todayLabel: { color: colors.onAccent, fontSize: 20, fontFamily: fonts.display },
  todaySlots: { flexDirection: 'row', gap: spacing.md, flexWrap: 'wrap' },
  todaySlot: { flex: 1, minWidth: 200, gap: spacing.sm },
  todaySlotLabel: {
    color: 'rgba(255,255,255,0.75)',
    fontSize: 11,
    fontFamily: fonts.bold,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  todayEmpty: {
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: colors.pop,
    borderRadius: radii.pill,
    paddingVertical: spacing.md,
    alignItems: 'center',
  },
  todayEmptyText: { color: colors.onAccent, fontFamily: fonts.semibold, fontSize: 14 },
  todayMeal: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: 'rgba(255,255,255,0.15)',
    borderRadius: radii.md,
    padding: spacing.xs,
  },
  todayMealTitle: { flex: 1, color: colors.onAccent, fontFamily: fonts.semibold, fontSize: 14 },

  toolbar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  segment: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 999,
    padding: 3,
  },
  segmentItem: { paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, borderRadius: 999 },
  segmentItemActive: { backgroundColor: colors.text },
  segmentText: { fontSize: 14, fontFamily: fonts.semibold, color: colors.textMuted },
  segmentTextActive: { color: colors.onAccent },
  todayLink: { color: colors.accent, fontFamily: fonts.semibold, fontSize: 14 },

  periodRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: -spacing.sm,
  },
  arrow: {
    width: 36,
    height: 36,
    borderRadius: radii.sm,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  arrowText: { fontFamily: fonts.regular, fontSize: 22, color: colors.text, lineHeight: 24 },
  periodLabel: { fontSize: 20, fontFamily: fonts.display, color: colors.text },
  periodSub: { fontFamily: fonts.regular, fontSize: 12, color: colors.textMuted, marginTop: 2 },

  errorBox: {
    backgroundColor: colors.accentMuted,
    borderRadius: radii.md,
    padding: spacing.md,
    gap: spacing.xs,
  },
  errorTitle: { fontFamily: fonts.bold, color: colors.danger },
  errorText: { color: colors.text, fontFamily: fonts.regular, fontSize: 13 },

  weekList: { gap: spacing.md },
  shoppingCta: {
    marginTop: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.lg + 2,
    paddingRight: spacing.xl,
    paddingLeft: SHOPPING_CAT_WIDTH + spacing.lg + spacing.sm,
    borderRadius: radii.md,
    backgroundColor: colors.accent,
    ...shadows.button,
  },
  shoppingCtaPressed: { transform: [{ translateY: 3 }], boxShadow: `0px 1px 0px ${colors.text}` },
  shoppingCat: {
    position: 'absolute',
    left: spacing.sm,
    bottom: -4,
    width: SHOPPING_CAT_WIDTH,
    height: SHOPPING_CAT_WIDTH / CAT_SHOPPING_RATIO,
    transform: [{ rotate: '-5deg' }],
  },
  shoppingTitle: { fontFamily: fonts.display, fontSize: 22, color: colors.onAccent, letterSpacing: -0.3 },
  shoppingSubtitle: { fontFamily: fonts.medium, fontSize: 13, color: colors.accentMuted, marginTop: 1 },
  shoppingArrow: { fontFamily: fonts.display, fontSize: 24, color: colors.onAccent },
  dayCard: {
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    gap: spacing.sm,
  },
  dayCardToday: { borderColor: colors.accent, borderWidth: 2 },
  dayCardPast: { opacity: 0.6 },
  dayHeader: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm },
  dayTitle: { fontSize: 17, fontFamily: fonts.display, color: colors.text },
  daySub: { fontFamily: fonts.regular, fontSize: 12, color: colors.textMuted },
  slotRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
  slotLabel: {
    width: 36,
    paddingTop: 8,
    fontSize: 11,
    fontFamily: fonts.bold,
    color: colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  slotItems: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  mealChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.bg,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    maxWidth: '100%',
  },
  mealChipMain: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: 3,
    paddingRight: spacing.xs,
    flexShrink: 1,
  },
  mealChipText: { fontSize: 14, fontFamily: fonts.medium, color: colors.text, flexShrink: 1 },
  mealChipRemove: { paddingHorizontal: spacing.sm },
  mealChipRemoveText: { fontFamily: fonts.regular, fontSize: 11, color: colors.textMuted },
  addChip: {
    borderRadius: radii.md,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.border,
    paddingHorizontal: spacing.md,
    height: 36,
    justifyContent: 'center',
  },
  addChipText: { fontSize: 13, color: colors.textMuted, fontFamily: fonts.semibold },

  monthCard: {
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.sm,
  },
  monthRow: { flexDirection: 'row' },
  monthWeekday: {
    flex: 1,
    textAlign: 'center',
    fontSize: 11,
    fontFamily: fonts.bold,
    color: colors.textMuted,
    textTransform: 'uppercase',
    paddingVertical: spacing.sm,
  },
  monthCell: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: spacing.xs,
    minHeight: 58,
    borderRadius: radii.md,
    gap: 3,
  },
  monthCellSelected: { backgroundColor: colors.accentMuted },
  monthNum: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthNumToday: { backgroundColor: colors.accent },
  monthNumText: { fontSize: 13, fontFamily: fonts.semibold, color: colors.text },
  monthThumbs: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  monthMore: { fontSize: 10, color: colors.textMuted, fontFamily: fonts.semibold },
});
