import { useLocalSearchParams, useRouter } from 'expo-router';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ShoppingAisle, ShoppingItem, ShoppingList, ShoppingMeal } from '../lib/api';
import { fromISODate, MONTHS, startOfWeek, today, toISODate, WEEKDAYS_SHORT, weekdayIndex } from '../lib/dates';
import { SLOT_LABEL } from '../lib/mealPlans';
import {
  leclercSearchUrl,
  shoppingListText,
  useAddExtra,
  useDeleteExtra,
  useShoppingList,
  useToggleExtra,
  useToggleItem,
  useUpdateMeal,
} from '../lib/shopping';
import * as Linking from 'expo-linking';
import { CartIcon, CheckIcon, ChevronDownIcon, CloseIcon } from '../components/Icons';
import { PortionsStepper } from '../components/PortionsStepper';
import { TextShareMenu } from '../components/ShareMenu';
import { colors, focusRing, fonts, radii, shadows, spacing } from '../lib/theme';

/**
 * Liste de courses d'une semaine, générée depuis le planning : ingrédients
 * fusionnés et rangés par rayon, à cocher au magasin (écran maintenu allumé).
 *
 * Paramètres : `week` (lundi, YYYY-MM-DD) et `from` (premier jour pris en
 * compte : aujourd'hui pour la semaine en cours, on ne rachète pas le passé).
 */

const catEmpty = require('../assets/images/cat-ramen-bowl.png');

/** « sam. 12 » */
function shortDay(iso: string) {
  const d = fromISODate(iso);
  return `${WEEKDAYS_SHORT[weekdayIndex(d)]}. ${d.getDate()}`;
}

/** « du sam. 12 au dim. 13 décembre » */
function periodLabel(from: string, to: string) {
  const a = fromISODate(from);
  const b = fromISODate(to);
  if (from === to) return `${shortDay(from)} ${MONTHS[b.getMonth()]}`;
  const left = a.getMonth() === b.getMonth() ? shortDay(from) : `${shortDay(from)} ${MONTHS[a.getMonth()]}`;
  return `du ${left} au ${shortDay(to)} ${MONTHS[b.getMonth()]}`;
}

/** Version courte pour l'en-tête : « sam. 12 – dim. 13 déc. » */
function periodShort(from: string, to: string) {
  const b = fromISODate(to);
  const month = MONTHS[b.getMonth()];
  const abbr = month === 'juillet' ? 'juil.' : month.length > 4 ? `${month.slice(0, 3)}.` : month;
  if (from === to) return `${shortDay(from)} ${abbr}`;
  return `${shortDay(from)} – ${shortDay(to)} ${abbr}`;
}

/** Semaine par défaut si l'écran est ouvert sans paramètre (lien direct). */
function defaultParams() {
  const now = today();
  return { week: toISODate(startOfWeek(now)), from: toISODate(now) };
}

export default function ShoppingListScreen() {
  const params = useLocalSearchParams<{ week?: string; from?: string }>();
  const router = useRouter();
  const fallback = defaultParams();
  const week = params.week ?? fallback.week;
  const from = params.from ?? (params.week ? params.week : fallback.from);

  const { data, isLoading, error, refetch } = useShoppingList(week, from);
  useScreenAwake();

  const [toast, setToast] = useState<string | null>(null);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3000);
    return () => clearTimeout(t);
  }, [toast]);

  const close = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/planning');
  };

  const title = data ? `Courses ${periodLabel(data.from, data.to)}` : 'Liste de courses';

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <View style={styles.topBar}>
        <Pressable
          onPress={close}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="Fermer la liste de courses"
          style={({ pressed }) => [styles.closeButton, pressed && { opacity: 0.5 }]}
        >
          <CloseIcon color={colors.accent} size={26} strokeWidth={2.6} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={styles.eyebrow}>Liste de courses</Text>
          <Text style={styles.title} numberOfLines={1}>
            {data ? capitalize(periodShort(data.from, data.to)) : '…'}
          </Text>
        </View>
        {data && (
          <TextShareMenu
            buttonLabel="Partager la liste de courses"
            copyLabel="Copier la liste"
            title={title}
            getText={() => shoppingListText(data, title)}
            onFeedback={setToast}
          />
        )}
      </View>

      {isLoading ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.accent} />
        </View>
      ) : error || !data ? (
        <View style={styles.center}>
          <Text style={styles.errorTitle}>Impossible de charger la liste</Text>
          <Text style={styles.errorText}>{(error as Error | null)?.message ?? ''}</Text>
          <Pressable onPress={() => refetch()} style={styles.retry}>
            <Text style={styles.retryText}>Réessayer</Text>
          </Pressable>
        </View>
      ) : (
        <ListBody list={data} week={week} from={from} />
      )}

      {toast && (
        <View style={styles.toast} pointerEvents="none">
          <Text style={styles.toastText}>{toast}</Text>
        </View>
      )}
    </SafeAreaView>
  );
}

function ListBody({ list, week, from }: { list: ShoppingList; week: string; from: string }) {
  const toggleItem = useToggleItem(week, from);
  const toggleExtra = useToggleExtra(week, from);
  const deleteExtra = useDeleteExtra(week, from);
  const addExtra = useAddExtra(week, from);
  const updateMeal = useUpdateMeal(week, from);

  // Le placard (sel, huile, épices…) se replie par défaut : on l'a presque toujours.
  const [openPantry, setOpenPantry] = useState(false);
  const [mealsOpen, setMealsOpen] = useState(false);

  const shopping = list.aisles.filter((a) => !a.pantry);
  const pantry = list.aisles.find((a) => a.pantry);
  const all = [...shopping.flatMap((a) => a.items), ...list.extras];
  const done = all.filter((i) => i.checked).length;
  const activeMeals = list.meals.filter((m) => !m.excluded);

  if (list.meals.length === 0) {
    return (
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.empty}>
          <Image source={catEmpty} style={styles.emptyCat} resizeMode="contain" />
          <Text style={styles.emptyTitle}>Rien de planifié {periodLabel(list.from, list.to)}</Text>
          <Text style={styles.emptyText}>Ajoute des recettes à tes menus : leurs ingrédients arriveront ici, rangés par rayon.</Text>
        </View>
        <ExtrasCard list={list} onAdd={(l) => addExtra.mutate(l)} onToggle={(e) => toggleExtra.mutate(e)} onDelete={(id) => deleteExtra.mutate(id)} />
      </ScrollView>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      {/* Avancement */}
      <View style={styles.progressCard}>
        <View style={styles.progressRow}>
          <Text style={styles.progressText}>
            {done === all.length && all.length > 0
              ? 'Tout est dans le panier ! 🎉'
              : `${done} / ${all.length} dans le panier`}
          </Text>
        </View>
        <View style={styles.progressTrack}>
          <View style={[styles.progressFill, { width: `${all.length ? (done / all.length) * 100 : 0}%` }]} />
        </View>
      </View>

      {/* Repas pris en compte */}
      <View style={styles.card}>
        <Pressable onPress={() => setMealsOpen((o) => !o)} style={styles.cardHeader} accessibilityRole="button">
          <Text style={styles.cardEmoji}>🍽️</Text>
          <View style={{ flex: 1 }}>
            <Text style={styles.cardTitle}>
              {activeMeals.length} repas pris en compte
            </Text>
            <Text style={styles.cardSub} numberOfLines={1}>
              {list.meals.length - activeMeals.length > 0
                ? `${list.meals.length - activeMeals.length} retiré${list.meals.length - activeMeals.length > 1 ? 's' : ''} · `
                : ''}
              Retirer un repas, changer les portions
            </Text>
          </View>
          <View style={{ transform: [{ rotate: mealsOpen ? '180deg' : '0deg' }] }}>
            <ChevronDownIcon color={colors.textMuted} />
          </View>
        </Pressable>
        {mealsOpen &&
          list.meals.map((m) => (
            <MealRow
              key={m.id}
              meal={m}
              onToggle={() => updateMeal.mutate({ id: m.id, shopping_excluded: !m.excluded })}
              onServings={(n) => updateMeal.mutate({ id: m.id, servings: n === m.recipe_servings ? null : n })}
            />
          ))}
      </View>

      {shopping.map((a) => (
        <AisleCard key={a.key} aisle={a} onToggle={(i) => toggleItem.mutate({ key: i.key, checked: !i.checked })} />
      ))}

      <ExtrasCard
        list={list}
        onAdd={(l) => addExtra.mutate(l)}
        onToggle={(e) => toggleExtra.mutate(e)}
        onDelete={(id) => deleteExtra.mutate(id)}
      />

      {pantry && (
        <AisleCard
          aisle={pantry}
          collapsed={!openPantry}
          onToggleCollapsed={() => setOpenPantry((o) => !o)}
          onToggle={(i) => toggleItem.mutate({ key: i.key, checked: !i.checked })}
        />
      )}
    </ScrollView>
  );
}

function MealRow({
  meal,
  onToggle,
  onServings,
}: {
  meal: ShoppingMeal;
  onToggle: () => void;
  onServings: (n: number) => void;
}) {
  return (
    <View style={[styles.mealRow, meal.excluded && { opacity: 0.5 }]}>
      <Pressable onPress={onToggle} style={styles.mealMain} accessibilityRole="checkbox" accessibilityState={{ checked: !meal.excluded }}>
        <Checkbox checked={!meal.excluded} />
        {meal.thumbnail_url ? (
          <Image source={{ uri: meal.thumbnail_url }} style={styles.mealThumb} />
        ) : (
          <View style={[styles.mealThumb, { backgroundColor: colors.accentMuted }]} />
        )}
        <View style={{ flex: 1 }}>
          <Text style={styles.mealWhen}>
            {capitalize(shortDay(meal.date))} · {SLOT_LABEL[meal.slot]}
          </Text>
          <Text style={[styles.mealTitle, meal.excluded && styles.struck]} numberOfLines={1}>
            {meal.title}
          </Text>
        </View>
      </Pressable>
      {meal.recipe_servings && !meal.excluded ? (
        <PortionsStepper compact value={meal.servings ?? meal.recipe_servings} onChange={onServings} />
      ) : null}
    </View>
  );
}

function AisleCard({
  aisle,
  collapsed = false,
  onToggleCollapsed,
  onToggle,
}: {
  aisle: ShoppingAisle;
  collapsed?: boolean;
  onToggleCollapsed?: () => void;
  onToggle: (item: ShoppingItem) => void;
}) {
  // Les articles cochés descendent en bas du rayon.
  const items = useMemo(
    () => [...aisle.items.filter((i) => !i.checked), ...aisle.items.filter((i) => i.checked)],
    [aisle.items],
  );
  const left = aisle.items.filter((i) => !i.checked).length;
  const allDone = left === 0;

  const header = (
    <>
      <Text style={styles.cardEmoji}>{aisle.emoji}</Text>
      <View style={{ flex: 1 }}>
        <Text style={[styles.cardTitle, allDone && { color: colors.success }]}>{aisle.label}</Text>
        {aisle.pantry ? (
          <Text style={styles.cardSub} numberOfLines={collapsed ? 1 : undefined}>
            {collapsed
              ? `Vérifie tes placards : ${aisle.items.map((i) => i.name.toLowerCase()).join(', ')}`
              : 'Coché d’office : décoche ce qui manque'}
          </Text>
        ) : null}
      </View>
      <Text style={[styles.count, allDone && { color: colors.success }]}>{allDone ? '✓' : left}</Text>
      {onToggleCollapsed && (
        <View style={{ transform: [{ rotate: collapsed ? '0deg' : '180deg' }] }}>
          <ChevronDownIcon color={colors.textMuted} />
        </View>
      )}
    </>
  );

  return (
    <View style={[styles.card, aisle.pantry && styles.pantryCard]}>
      {onToggleCollapsed ? (
        <Pressable onPress={onToggleCollapsed} style={styles.cardHeader} accessibilityRole="button">
          {header}
        </Pressable>
      ) : (
        <View style={styles.cardHeader}>{header}</View>
      )}
      {!collapsed && items.map((i) => <ItemRow key={i.key} item={i} onToggle={() => onToggle(i)} />)}
    </View>
  );
}

function ItemRow({ item, onToggle }: { item: ShoppingItem; onToggle: () => void }) {
  const [open, setOpen] = useState(false);
  const several = item.sources.length > 1;
  return (
    <View>
      <View style={styles.itemRow}>
        <Pressable
          onPress={onToggle}
          style={({ pressed }) => [styles.itemMain, pressed && { opacity: 0.6 }]}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: item.checked }}
        >
          <Checkbox checked={item.checked} />
          <Text style={[styles.itemName, item.checked && styles.itemDone]} numberOfLines={2}>
            {item.name}
          </Text>
          {item.quantity ? (
            <Text style={[styles.itemQty, item.checked && styles.itemDone]}>{item.quantity}</Text>
          ) : null}
        </Pressable>
        <DriveButton name={item.name} dimmed={item.checked} />
        <Pressable
          onPress={() => setOpen((o) => !o)}
          hitSlop={8}
          style={styles.sourcesBtn}
          accessibilityLabel={`Recettes qui utilisent ${item.name}`}
        >
          {several ? <Text style={styles.sourcesCount}>×{item.sources.length}</Text> : null}
          <View style={{ transform: [{ rotate: open ? '180deg' : '0deg' }] }}>
            <ChevronDownIcon color={colors.textMuted} size={12} />
          </View>
        </Pressable>
      </View>
      {open && (
        <View style={styles.sources}>
          {item.sources.map((s, idx) => (
            <Text key={`${s.meal_plan_id}-${idx}`} style={styles.sourceText} numberOfLines={1}>
              {capitalize(shortDay(s.date))} {SLOT_LABEL[s.slot].toLowerCase()} · {s.title}
              {s.quantity ? ` · ${s.quantity}` : ''}
            </Text>
          ))}
        </View>
      )}
    </View>
  );
}

function ExtrasCard({
  list,
  onAdd,
  onToggle,
  onDelete,
}: {
  list: ShoppingList;
  onAdd: (label: string) => void;
  onToggle: (v: { id: string; checked: boolean }) => void;
  onDelete: (id: string) => void;
}) {
  const [text, setText] = useState('');
  const [focused, setFocused] = useState(false);
  const submit = () => {
    const label = text.trim();
    if (!label) return;
    onAdd(label);
    setText('');
  };
  const extras = [...list.extras.filter((e) => !e.checked), ...list.extras.filter((e) => e.checked)];

  return (
    <View style={styles.card}>
      <View style={styles.cardHeader}>
        <Text style={styles.cardEmoji}>➕</Text>
        <Text style={[styles.cardTitle, { flex: 1 }]}>En plus</Text>
      </View>
      {extras.map((e) => (
        <View key={e.id} style={styles.itemRow}>
          <Pressable
            onPress={() => !e.id.startsWith('tmp-') && onToggle({ id: e.id, checked: !e.checked })}
            style={({ pressed }) => [styles.itemMain, pressed && { opacity: 0.6 }]}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: e.checked }}
          >
            <Checkbox checked={e.checked} />
            <Text style={[styles.itemName, e.checked && styles.itemDone]}>{e.label}</Text>
          </Pressable>
          <DriveButton name={e.label} dimmed={e.checked} />
          <Pressable
            onPress={() => !e.id.startsWith('tmp-') && onDelete(e.id)}
            hitSlop={8}
            style={styles.sourcesBtn}
            accessibilityLabel={`Supprimer ${e.label}`}
          >
            <CloseIcon color={colors.textMuted} size={14} />
          </Pressable>
        </View>
      ))}
      <View style={[styles.addRow, focused && focusRing.bordered]}>
        <TextInput
          value={text}
          onChangeText={setText}
          onSubmitEditing={submit}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          placeholder="Ajouter un article (café, PQ…)"
          placeholderTextColor={colors.textMuted}
          returnKeyType="done"
          blurOnSubmit={false}
          maxLength={120}
          style={[styles.addInput, focusRing.none]}
        />
        {text.trim() ? (
          <Pressable onPress={submit} style={styles.addBtn}>
            <Text style={styles.addBtnText}>Ajouter</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

/** Ouvre la recherche de l'article sur le Drive Leclerc (nouvel onglet sur le web). */
function DriveButton({ name, dimmed }: { name: string; dimmed: boolean }) {
  const open = () => {
    const url = leclercSearchUrl(name);
    if (Platform.OS === 'web') window.open(url, '_blank', 'noopener');
    else Linking.openURL(url).catch(() => {});
  };
  return (
    <Pressable
      onPress={open}
      hitSlop={6}
      accessibilityRole="link"
      accessibilityLabel={`Chercher ${name} sur le Drive Leclerc`}
      style={({ pressed }) => [styles.driveBtn, dimmed && { opacity: 0.35 }, pressed && { opacity: 0.6 }]}
    >
      <CartIcon color={colors.accent} size={17} />
    </Pressable>
  );
}

function Checkbox({ checked }: { checked: boolean }) {
  return (
    <View style={[styles.checkbox, checked && styles.checkboxOn]}>
      {checked ? <CheckIcon color={colors.onAccent} size={13} /> : null}
    </View>
  );
}

/** Écran allumé tant que la liste est ouverte (on la regarde en marchant). */
function useScreenAwake() {
  useEffect(() => {
    const tag = 'gjize-shopping';
    const acquire = () => {
      activateKeepAwakeAsync(tag).catch(() => {});
    };
    acquire();
    const onVisible = () => {
      if (document.visibilityState === 'visible') acquire();
    };
    if (Platform.OS === 'web') document.addEventListener('visibilitychange', onVisible);
    return () => {
      if (Platform.OS === 'web') document.removeEventListener('visibilitychange', onVisible);
      deactivateKeepAwake(tag).catch(() => {});
    };
  }, []);
}

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  // zIndex : l'infobulle « Partager » doit passer au-dessus de la liste.
  topBar: {
    zIndex: 5,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
  },
  // Même croix que le mode cuisine : icône seule, sans pastille.
  closeButton: { width: 40, height: 44, alignItems: 'center', justifyContent: 'center', marginLeft: -spacing.sm },
  toast: {
    position: 'absolute',
    bottom: spacing.xl,
    alignSelf: 'center',
    maxWidth: '90%',
    backgroundColor: colors.text,
    borderRadius: radii.pill,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  toastText: { color: colors.onAccent, fontFamily: fonts.semibold, fontSize: 14, textAlign: 'center' },
  eyebrow: {
    fontSize: 11,
    fontFamily: fonts.bold,
    color: colors.accent,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  title: { fontSize: 20, fontFamily: fonts.display, color: colors.text },
  content: {
    padding: spacing.lg,
    paddingTop: spacing.sm,
    gap: spacing.md,
    paddingBottom: spacing.xxl,
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
  },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xl, gap: spacing.sm },
  errorTitle: { fontFamily: fonts.bold, fontSize: 16, color: colors.danger },
  errorText: { fontFamily: fonts.regular, fontSize: 13, color: colors.textMuted, textAlign: 'center' },
  retry: { marginTop: spacing.sm, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, borderRadius: radii.pill, backgroundColor: colors.accentMuted },
  retryText: { fontFamily: fonts.semibold, color: colors.accent },

  progressCard: { gap: spacing.sm, paddingHorizontal: spacing.xs },
  progressRow: { flexDirection: 'row', justifyContent: 'space-between' },
  progressText: { fontFamily: fonts.semibold, fontSize: 14, color: colors.text },
  progressTrack: { height: 8, borderRadius: radii.pill, backgroundColor: colors.accentMuted, overflow: 'hidden' },
  progressFill: { height: '100%', borderRadius: radii.pill, backgroundColor: colors.accent },

  card: {
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    ...shadows.soft,
  },
  // Placard : carte blanche comme les autres rayons, bordure en pointillés pour le distinguer.
  pantryCard: { borderWidth: 1.5, borderColor: colors.border, borderStyle: 'dashed', boxShadow: 'none' } as object,
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.sm },
  cardEmoji: { fontSize: 20 },
  cardTitle: { fontFamily: fonts.display, fontSize: 16, color: colors.text },
  cardSub: { fontFamily: fonts.regular, fontSize: 12, color: colors.textMuted, marginTop: 1 },
  count: { fontFamily: fonts.bold, fontSize: 13, color: colors.textMuted, minWidth: 18, textAlign: 'right' },

  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  itemMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: 12, minHeight: 48 },
  itemName: { flex: 1, fontFamily: fonts.medium, fontSize: 15, color: colors.text },
  itemQty: { fontFamily: fonts.semibold, fontSize: 14, color: colors.accent, textAlign: 'right', flexShrink: 0, maxWidth: '45%' },
  itemDone: { color: colors.textMuted, textDecorationLine: 'line-through', opacity: 0.7 },
  driveBtn: {
    width: 32,
    height: 32,
    marginLeft: spacing.sm,
    borderRadius: radii.pill,
    backgroundColor: colors.accentMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sourcesBtn: { flexDirection: 'row', alignItems: 'center', gap: 2, paddingLeft: spacing.sm, paddingVertical: spacing.sm, minWidth: 28, justifyContent: 'flex-end' },
  sourcesCount: { fontFamily: fonts.semibold, fontSize: 11, color: colors.textMuted },
  sources: { paddingLeft: 34, paddingBottom: spacing.sm, gap: 2 },
  sourceText: { fontFamily: fonts.regular, fontSize: 12, color: colors.textMuted },

  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 7,
    borderWidth: 2,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
  },
  checkboxOn: { backgroundColor: colors.success, borderColor: colors.success },

  mealRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    paddingVertical: spacing.sm,
  },
  mealMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  mealThumb: { width: 36, height: 36, borderRadius: 10 },
  mealWhen: { fontFamily: fonts.semibold, fontSize: 11, color: colors.textMuted, textTransform: 'uppercase', letterSpacing: 0.4 },
  mealTitle: { fontFamily: fonts.medium, fontSize: 14, color: colors.text },
  struck: { textDecorationLine: 'line-through' },

  addRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.xs,
    marginBottom: spacing.sm,
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: radii.pill,
    paddingLeft: spacing.lg,
    paddingRight: 4,
    // Fond blanc comme le champ des commentaires : il ne se confond pas avec le Placard.
    backgroundColor: colors.surface,
  },
  addInput: { flex: 1, fontFamily: fonts.regular, fontSize: 15, color: colors.text, paddingVertical: 10 },
  addBtn: { backgroundColor: colors.accent, borderRadius: radii.pill, paddingHorizontal: spacing.md, paddingVertical: 7 },
  addBtnText: { color: colors.onAccent, fontFamily: fonts.bold, fontSize: 13 },

  empty: { alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.xl },
  emptyCat: { width: 140, height: 140 },
  emptyTitle: { fontFamily: fonts.display, fontSize: 18, color: colors.text, textAlign: 'center' },
  emptyText: { fontFamily: fonts.regular, fontSize: 14, color: colors.textMuted, textAlign: 'center', maxWidth: 320 },
});
