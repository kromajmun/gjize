import { useLocalSearchParams, useRouter } from 'expo-router';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { ReactNode, useContext, useEffect, useMemo, useRef, useState } from 'react';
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
  useMoveItem,
  shoppingListText,
  useAddExtra,
  useDeleteExtra,
  useShoppingList,
  useToggleExtra,
  useToggleItem,
  useUpdateMeal,
} from '../lib/shopping';
import * as Linking from 'expo-linking';
import {
  canDrop,
  DragContext,
  DragGhost,
  DragHandle,
  EmptyAislesTray,
  useAisleDrag,
} from '../components/AisleDrag';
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
        <ListBody list={data} week={week} from={from} onFeedback={setToast} />
      )}

      {toast && (
        <View style={styles.toast} pointerEvents="none">
          <Text style={styles.toastText}>{toast}</Text>
        </View>
      )}
    </SafeAreaView>
  );
}

function ListBody({
  list,
  week,
  from,
  onFeedback,
}: {
  list: ShoppingList;
  week: string;
  from: string;
  onFeedback: (msg: string) => void;
}) {
  const toggleItem = useToggleItem(week, from);
  const toggleExtra = useToggleExtra(week, from);
  const deleteExtra = useDeleteExtra(week, from);
  const addExtra = useAddExtra(week, from);
  const updateMeal = useUpdateMeal(week, from);

  const moveItem = useMoveItem(week, from);
  const [mealsOpen, setMealsOpen] = useState(false);

  // Un rayon dont tout est coché se replie (placard compris : il reste ouvert
  // tant qu'un article manque). Ouvrir / fermer à la main reste possible ; ce
  // choix tient jusqu'à ce que le rayon change d'état (tout coché ou non).
  const [folded, setFolded] = useState<Record<string, boolean>>({});
  const isDone = (a: ShoppingAisle) => a.items.every((i) => i.checked);
  const isCollapsed = (a: ShoppingAisle) => folded[`${a.key}:${isDone(a)}`] ?? isDone(a);
  const toggleFolded = (a: ShoppingAisle) =>
    setFolded((f) => ({ ...f, [`${a.key}:${isDone(a)}`]: !isCollapsed(a) }));

  const onToggleItem = (i: ShoppingItem) =>
    i.extra_id
      ? toggleExtra.mutate({ id: i.extra_id, checked: !i.checked })
      : i.key.startsWith('x:tmp-')
        ? undefined // ajout en cours d'enregistrement
      : toggleItem.mutate({ key: i.key, checked: !i.checked });

  // Glisser un article (par sa poignée ⠿) sur un autre rayon pour l'y ranger.
  const labelOf = (zone: string) => list.aisle_options.find((o) => o.key === zone)?.label ?? zone;
  const drag = useAisleDrag((item, zone) => {
    moveItem.mutate({ key: item.key, extraId: item.extraId, to: zone });
    // Le rayon d'arrivée s'ouvre pour montrer l'article.
    setFolded((f) => ({ ...f, [`${zone}:true`]: false, [`${zone}:false`]: false }));
    onFeedback(
      item.extraId
        ? `${item.name} rangé dans « ${labelOf(zone)} »`
        : `${item.name} rangé dans « ${labelOf(zone)} », aussi les prochaines semaines`,
    );
  });

  const aisleProps = (a: ShoppingAisle) => ({
    aisle: a,
    collapsed: isCollapsed(a),
    onToggleCollapsed: () => toggleFolded(a),
    onToggle: onToggleItem,
    onDelete: (id: string) => deleteExtra.mutate(id),
  });

  // Rayons dans l'ordre du magasin (placard en dernier). Les articles ajoutés à
  // la main arrivent dans « Autres ». Pendant un glissé, les rayons vides s'affichent dans un bandeau en bas.
  const zoneFor = (key: string, node: ReactNode) => (
    <DropZone key={key} zone={key} drag={drag}>
      {node}
    </DropZone>
  );
  const zones = list.aisle_options.flatMap((o) => {
    const nodes: ReactNode[] = [];
    const a = list.aisles.find((x) => x.key === o.key);
    if (a) nodes.push(zoneFor(a.key, <AisleCard {...aisleProps(a)} />));
    return nodes;
  });
  const emptyAisles = drag.dragging
    ? list.aisle_options.filter((o) => !list.aisles.some((a) => a.key === o.key) && canDrop(drag.dragging!, o.key))
    : [];

  const shopping = list.aisles.filter((a) => !a.pantry);
  const all = shopping.flatMap((a) => a.items);
  const done = all.filter((i) => i.checked).length;
  const activeMeals = list.meals.filter((m) => !m.excluded);

  if (list.meals.length === 0 && list.aisles.length === 0) {
    return (
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <AddItemInput onAdd={(l) => addExtra.mutate(l)} />
        <View style={styles.empty}>
          <Image source={catEmpty} style={styles.emptyCat} resizeMode="contain" />
          <Text style={styles.emptyTitle}>Rien de planifié {periodLabel(list.from, list.to)}</Text>
          <Text style={styles.emptyText}>Ajoute des recettes à tes menus : leurs ingrédients arriveront ici, rangés par rayon.</Text>
        </View>
      </ScrollView>
    );
  }

  return (
    <DragContext.Provider value={drag.ctx}>
      <View {...drag.frameProps}>
        <ScrollView {...drag.scrollProps} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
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

          <AddItemInput onAdd={(l) => addExtra.mutate(l)} />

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

          {zones}
        </ScrollView>
        {drag.dragging && (
          <EmptyAislesTray options={emptyAisles} target={drag.target} trayRef={drag.trayRef} zoneRef={drag.zoneRef} />
        )}
        {drag.dragging && <DragGhost item={drag.dragging} pointer={drag.pointer} box={drag.box} trayY={drag.trayY} />}
      </View>
    </DragContext.Provider>
  );
}

/** Carte d'un rayon qui accepte les dépôts : s'allume quand on la survole. */
function DropZone({ zone, drag, children }: { zone: string; drag: ReturnType<typeof useAisleDrag>; children: ReactNode }) {
  const active = drag.target === zone;
  return (
    <View ref={drag.zoneRef(zone)}>
      {children}
      {active && <View pointerEvents="none" style={styles.dropTarget} />}
    </View>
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
  collapsed,
  onToggleCollapsed,
  onToggle,
  onDelete,
}: {
  aisle: ShoppingAisle;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  onToggle: (item: ShoppingItem) => void;
  onDelete: (extraId: string) => void;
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
        ) : collapsed && allDone ? (
          <Text style={styles.cardSub} numberOfLines={1}>
            {aisle.items.length > 1 ? `${aisle.items.length} articles dans le panier` : '1 article dans le panier'}
          </Text>
        ) : null}
      </View>
      <Text style={[styles.count, allDone && { color: colors.success }]}>{allDone ? '✓' : left}</Text>
      <View style={{ transform: [{ rotate: collapsed ? '0deg' : '180deg' }] }}>
        <ChevronDownIcon color={colors.textMuted} />
      </View>
    </>
  );

  return (
    <View style={[styles.card, aisle.pantry && styles.pantryCard]}>
      <Pressable
        onPress={onToggleCollapsed}
        style={styles.cardHeader}
        accessibilityRole="button"
        accessibilityState={{ expanded: !collapsed }}
      >
        {header}
      </Pressable>
      {!collapsed &&
        items.map((i) => (
          <ItemRow
            key={i.key}
            item={i}
            aisleKey={aisle.key}
            onToggle={() => onToggle(i)}
            onDelete={i.extra_id ? () => onDelete(i.extra_id!) : undefined}
          />
        ))}
    </View>
  );
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Un ingrédient sans fiche au catalogue n'a pas de rayon enregistrable. */
const movable = (key: string, extraId: string | null) => extraId !== null || UUID_RE.test(key);

/** Détail d'un ingrédient : les recettes qui l'utilisent. */
function ItemDetails({ sources }: { sources: ShoppingItem['sources'] }) {
  return (
    <View style={styles.sources}>
      {sources.map((s, idx) => (
        <Text key={`${s.meal_plan_id}-${idx}`} style={styles.sourceText} numberOfLines={1}>
          {capitalize(shortDay(s.date))} {SLOT_LABEL[s.slot].toLowerCase()} · {s.title}
          {s.quantity ? ` · ${s.quantity}` : ''}
        </Text>
      ))}
    </View>
  );
}

function ItemRow({
  item,
  aisleKey,
  onToggle,
  onDelete,
}: {
  item: ShoppingItem;
  aisleKey: string;
  onToggle: () => void;
  onDelete?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const several = item.sources.length > 1;
  const dragged = useContext(DragContext)?.dragging?.key === item.key;
  const rowRef = useRef<View>(null);
  return (
    <View style={dragged && styles.dragged}>
      <View ref={rowRef} style={styles.itemRow}>
        {movable(item.key, item.extra_id) ? (
          <DragHandle
            rowRef={rowRef}
            item={{
              key: item.key,
              extraId: item.extra_id,
              name: item.name,
              quantity: item.quantity,
              checked: item.checked,
              from: aisleKey,
            }}
          />
        ) : (
          <View style={styles.handleSpace} />
        )}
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
        {onDelete ? (
          // Ajout manuel : pas de recettes à montrer, on le supprime directement.
          <Pressable onPress={onDelete} hitSlop={8} style={styles.sourcesBtn} accessibilityLabel={`Supprimer ${item.name}`}>
            <CloseIcon color={colors.textMuted} size={14} />
          </Pressable>
        ) : (
          <Pressable
            onPress={() => setOpen((o) => !o)}
            hitSlop={8}
            style={styles.sourcesBtn}
            accessibilityLabel={`Détails de ${item.name}`}
          >
            {several ? <Text style={styles.sourcesCount}>×{item.sources.length}</Text> : null}
            <View style={{ transform: [{ rotate: open ? '180deg' : '0deg' }] }}>
              <ChevronDownIcon color={colors.textMuted} size={12} />
            </View>
          </Pressable>
        )}
      </View>
      {open && (
        <ItemDetails sources={item.sources} />
      )}
    </View>
  );
}

/** Champ « Ajouter un article », en haut de la liste. L'article arrive dans « Autres ». */
function AddItemInput({ onAdd }: { onAdd: (label: string) => void }) {
  const [text, setText] = useState('');
  const [focused, setFocused] = useState(false);
  const submit = () => {
    const label = text.trim();
    if (!label) return;
    onAdd(label);
    setText('');
  };
  return (
    <View style={[styles.addRow, focused && focusRing.bordered]}>
      <Text style={styles.addPlus}>＋</Text>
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
    borderRadius: radii.sm,
    backgroundColor: colors.accentMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sourcesBtn: { flexDirection: 'row', alignItems: 'center', gap: 2, paddingLeft: spacing.sm, paddingVertical: spacing.sm, minWidth: 28, justifyContent: 'flex-end' },
  sourcesCount: { fontFamily: fonts.semibold, fontSize: 11, color: colors.textMuted },
  sources: { paddingLeft: 34, paddingBottom: spacing.sm, gap: 2 },
  handleSpace: { width: 16 },
  dragged: { opacity: 0.3 },
  dropTarget: {
    position: 'absolute',
    top: -3,
    left: -3,
    right: -3,
    bottom: -3,
    borderRadius: radii.lg + 3,
    borderWidth: 2.5,
    borderColor: colors.accent,
  },
  emptyAisle: { borderWidth: 1.5, borderColor: colors.border, borderStyle: 'dashed', boxShadow: 'none', backgroundColor: 'transparent' },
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
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: radii.pill,
    paddingLeft: spacing.md,
    paddingRight: 4,
    // Fond blanc comme le champ des commentaires.
    backgroundColor: colors.surface,
  },
  addPlus: { fontFamily: fonts.bold, fontSize: 18, color: colors.accent },
  addInput: { flex: 1, fontFamily: fonts.regular, fontSize: 15, color: colors.text, paddingVertical: 10 },
  addBtn: { backgroundColor: colors.accent, borderRadius: radii.pill, paddingHorizontal: spacing.md, paddingVertical: 7 },
  addBtnText: { color: colors.onAccent, fontFamily: fonts.bold, fontSize: 13 },

  empty: { alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.xl },
  emptyCat: { width: 140, height: 140 },
  emptyTitle: { fontFamily: fonts.display, fontSize: 18, color: colors.text, textAlign: 'center' },
  emptyText: { fontFamily: fonts.regular, fontSize: 14, color: colors.textMuted, textAlign: 'center', maxWidth: 320 },
});
