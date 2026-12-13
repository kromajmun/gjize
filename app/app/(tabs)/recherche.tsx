import { useEffect, useRef, useState, useMemo } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ActivityIndicator,
  Animated,
  Easing,
  FlatList,
  Image,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  api,
  Diet,
  DIETS,
  MealType,
  Nutrition,
  NUTRITIONS,
  RecipeStatus,
  RecipeSummary,
  Season,
  SEASONS,
  statusMeta,
} from '../../lib/api';
import { currentSeason, formatDuration, totalMinutesOf } from '../../lib/recipes';
import {
  AutumnIcon,
  CheckIcon,
  ClockIcon,
  FilterIcon,
  HeartIcon,
  HourglassIcon,
  PersonIcon,
  PlusIcon,
  PotIcon,
  SortIcon,
  SpringIcon,
  SummerIcon,
  VeganIcon,
  VegetarianIcon,
  WinterIcon,
} from '../../components/Icons';
import { exampleFromTitle, SearchBar } from '../../components/SearchBar';
import { GRADE_COLORS } from '../../components/NutritionCard';
import { AccountsModal } from '../../components/AccountsModal';
import { accountOf, listAccounts } from '../../lib/accounts';
import { colors, radii, spacing, fonts, shadows } from '../../lib/theme';

type StatusFilter = 'all' | RecipeStatus;
type MealTypeFilter = 'all' | MealType;
type TimeFilter = 'all' | 'express' | 'medium' | 'long';
type SortBy = 'recent' | 'oldest' | 'alpha';

// Grille de cartes façon catalogue : 2 colonnes sur téléphone, jusqu'à 4 sur
// grand écran. Le contenu est plafonné à MAX_WIDTH et centré.
const MAX_WIDTH = 1200;
const GRID_GAP = spacing.md;
const columnsFor = (width: number) => (width >= 1000 ? 4 : width >= 700 ? 3 : 2);

const MEAL_TYPE_LABEL: Record<MealType, string> = {
  plat: 'Plat',
  dessert: 'Dessert',
  sauce: 'Sauce',
  boisson: 'Boisson',
};

const STATUS_OPTIONS: { value: StatusFilter; label: string }[] = [
  { value: 'all', label: 'Toutes' },
  { value: 'to_test', label: 'À tester' },
  { value: 'planned', label: 'Planifiées' },
  { value: 'validated', label: 'Validées' },
  { value: 'rejected', label: 'Non validées' },
];

const MEAL_TYPE_OPTIONS: { value: MealTypeFilter; label: string }[] = [
  { value: 'all', label: 'Tous types' },
  { value: 'plat', label: 'Plats' },
  { value: 'dessert', label: 'Desserts' },
  { value: 'sauce', label: 'Sauces' },
  { value: 'boisson', label: 'Boissons' },
];

const TIME_OPTIONS: { value: TimeFilter; label: string; max?: number; min?: number }[] = [
  { value: 'all', label: 'Peu importe' },
  { value: 'express', label: 'Express (≤ 20 min)', max: 20 },
  { value: 'medium', label: '≤ 45 min', max: 45 },
  { value: 'long', label: 'Plus de 45 min', min: 46 },
];

const SORT_OPTIONS: { value: SortBy; label: string }[] = [
  { value: 'recent', label: 'Plus récentes' },
  { value: 'oldest', label: 'Plus anciennes' },
  { value: 'alpha', label: 'A → Z' },
];

type Filters = {
  status: StatusFilter;
  mealType: MealTypeFilter;
  seasons: Season[]; // au moins une des saisons cochées
  diets: Diet[]; // tous les régimes cochés
  nutritions: Nutrition[]; // un des profils cochés
  time: TimeFilter;
  accounts: string[]; // clés de comptes (« instagram:pseudo »), une recette d'un des comptes
};

const EMPTY_FILTERS: Filters = {
  status: 'all',
  mealType: 'all',
  seasons: [],
  diets: [],
  nutritions: [],
  time: 'all',
  accounts: [],
};

const countActive = (f: Filters) =>
  (f.status !== 'all' ? 1 : 0) +
  (f.mealType !== 'all' ? 1 : 0) +
  f.seasons.length +
  f.diets.length +
  f.nutritions.length +
  (f.time !== 'all' ? 1 : 0);

const toggle = <T,>(arr: T[], v: T) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);

// Recherche insensible aux accents et à la casse : « pate a choux » trouve « Pâte à choux ».
const normalize = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

// Les comptes ont leur propre icône (et leur propre compteur) : pas dans countActive.
function matchesFilters(r: RecipeSummary, f: Filters) {
  if (f.accounts.length > 0) {
    const key = accountOf(r)?.key;
    if (!key || !f.accounts.includes(key)) return false;
  }
  if (f.status !== 'all' && r.status !== f.status) return false;
  if (f.mealType !== 'all' && r.meal_type !== f.mealType) return false;
  if (f.seasons.length > 0 && !f.seasons.some((s) => r.seasons?.includes(s))) return false;
  if (f.diets.length > 0 && !f.diets.every((d) => r.diets?.includes(d))) return false;
  if (f.nutritions.length > 0 && !(r.nutrition && f.nutritions.includes(r.nutrition))) return false;
  if (f.time !== 'all') {
    const opt = TIME_OPTIONS.find((o) => o.value === f.time)!;
    const total = totalMinutesOf(r);
    if (total === null) return false;
    if (opt.max !== undefined && total > opt.max) return false;
    if (opt.min !== undefined && total < opt.min) return false;
  }
  return true;
}

// État des filtres persisté au niveau module pour survivre aux navigations
// (le composant se remonte quand on revient de la fiche recette).
const persisted = {
  filters: EMPTY_FILTERS,
  sortBy: 'recent' as SortBy,
  search: '',
  favoritesOnly: false,
};

export default function SearchScreen() {
  const router = useRouter();
  const { width: windowWidth } = useWindowDimensions();
  const numColumns = columnsFor(windowWidth);
  const contentWidth = Math.min(windowWidth, MAX_WIDTH) - spacing.lg * 2;
  const cardWidth = (contentWidth - GRID_GAP * (numColumns - 1)) / numColumns;
  const [filters, _setFilters] = useState<Filters>(persisted.filters);
  const [sortBy, _setSortBy] = useState<SortBy>(persisted.sortBy);
  const [search, _setSearch] = useState(persisted.search);
  const [favoritesOnly, _setFavoritesOnly] = useState(persisted.favoritesOnly);
  const [panelOpen, setPanelOpen] = useState(false);
  const [accountsOpen, setAccountsOpen] = useState(false);
  const queryClient = useQueryClient();

  const setFilters = (v: Filters) => { persisted.filters = v; _setFilters(v); };
  const setSortBy = (v: SortBy) => { persisted.sortBy = v; _setSortBy(v); };
  const setSearch = (v: string) => { persisted.search = v; _setSearch(v); };
  const setFavoritesOnly = (v: boolean) => { persisted.favoritesOnly = v; _setFavoritesOnly(v); };

  // « Tout voir » depuis l'accueil : /recherche?favoris=1 active le filtre favoris.
  const { favoris } = useLocalSearchParams<{ favoris?: string }>();
  useEffect(() => {
    if (favoris === '1') {
      setFavoritesOnly(true);
      router.setParams({ favoris: undefined });
    }
  }, [favoris]);

  const { data, isLoading, error, refetch, isRefetching } = useQuery({
    queryKey: ['recipes'],
    queryFn: api.listRecipes,
  });

  // Exemples qui défilent dans la barre de recherche : titres de recettes raccourcis.
  const searchExamples = useMemo(
    () => (data ?? []).map((r) => exampleFromTitle(r.title)).filter(Boolean),
    [data],
  );

  // Bascule favori depuis une carte : mise à jour optimiste de la liste.
  const favoriteMutation = useMutation({
    mutationFn: ({ id, value }: { id: string; value: boolean }) =>
      api.updateRecipe(id, { is_favorite: value }),
    onMutate: async ({ id, value }) => {
      await queryClient.cancelQueries({ queryKey: ['recipes'] });
      const previous = queryClient.getQueryData<RecipeSummary[]>(['recipes']);
      if (previous) {
        queryClient.setQueryData<RecipeSummary[]>(
          ['recipes'],
          previous.map((r) => (r.id === id ? { ...r, is_favorite: value } : r)),
        );
      }
      return { previous };
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.previous) queryClient.setQueryData(['recipes'], ctx.previous);
    },
    onSettled: (_data, _err, { id }) => {
      queryClient.invalidateQueries({ queryKey: ['recipes'] });
      queryClient.invalidateQueries({ queryKey: ['recipe', id] });
    },
  });

  // Texte cherchable de chaque recette (titre + ingrédients), normalisé une fois.
  const haystacks = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of data ?? []) {
      // Titre + ingrédients + compte source (« armand » trouve les recettes d'@armand_…).
      map.set(r.id, normalize([r.title, ...(r.ingredient_names ?? []), accountOf(r)?.name ?? ''].join(' ')));
    }
    return map;
  }, [data]);

  const matchesSearch = useMemo(() => {
    const words = normalize(search).split(/\s+/).filter(Boolean);
    return (r: RecipeSummary) => {
      if (words.length === 0) return true;
      const hay = haystacks.get(r.id) ?? '';
      return words.every((w) => hay.includes(w));
    };
  }, [search, haystacks]);

  const accounts = useMemo(() => listAccounts(data ?? []), [data]);
  // Nombre de recettes si on appliquait cette sélection de comptes (bouton de la modale).
  const countForAccounts = (keys: string[]) =>
    (data ?? []).filter(
      (r) =>
        (!favoritesOnly || r.is_favorite) && matchesSearch(r) && matchesFilters(r, { ...filters, accounts: keys }),
    ).length;

  const filtered = useMemo(() => {
    if (!data) return [];
    const sorted = data.filter(
      (r) => (!favoritesOnly || r.is_favorite) && matchesSearch(r) && matchesFilters(r, filters),
    );
    if (sortBy === 'recent') {
      sorted.sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
    } else if (sortBy === 'oldest') {
      sorted.sort((a, b) => (a.created_at < b.created_at ? -1 : 1));
    } else {
      // localeCompare 'fr' gère correctement l'ordre des accents (é < f).
      sorted.sort((a, b) => a.title.localeCompare(b.title, 'fr', { sensitivity: 'base' }));
    }
    return sorted;
  }, [data, filters, sortBy, matchesSearch, favoritesOnly]);

  const activeCount = countActive(filters);
  const showControls = !!data && data.length > 0;
  const noMatch = !!data && data.length > 0 && filtered.length === 0;
  const noFavorites = favoritesOnly && !!data && !data.some((r) => r.is_favorite);
  const unclassified = (data ?? []).filter((r) => r.seasons === null).length;

  // Pastilles des filtres actifs, chacune retirable d'un tap.
  const activeChips: { key: string; label: string; remove: () => void }[] = [];
  if (filters.status !== 'all') {
    activeChips.push({
      key: 'status',
      label: STATUS_OPTIONS.find((o) => o.value === filters.status)!.label,
      remove: () => setFilters({ ...filters, status: 'all' }),
    });
  }
  if (filters.mealType !== 'all') {
    activeChips.push({
      key: 'meal',
      label: MEAL_TYPE_OPTIONS.find((o) => o.value === filters.mealType)!.label,
      remove: () => setFilters({ ...filters, mealType: 'all' }),
    });
  }
  for (const s of filters.seasons) {
    activeChips.push({
      key: `s-${s}`,
      label: SEASONS.find((o) => o.value === s)!.label,
      remove: () => setFilters({ ...filters, seasons: toggle(filters.seasons, s) }),
    });
  }
  for (const d of filters.diets) {
    activeChips.push({
      key: `d-${d}`,
      label: DIETS.find((o) => o.value === d)!.label,
      remove: () => setFilters({ ...filters, diets: toggle(filters.diets, d) }),
    });
  }
  for (const n of filters.nutritions) {
    activeChips.push({
      key: `n-${n}`,
      label: NUTRITIONS.find((o) => o.value === n)!.label,
      remove: () => setFilters({ ...filters, nutritions: toggle(filters.nutritions, n) }),
    });
  }
  for (const key of filters.accounts) {
    const account = accounts.find((a) => a.key === key);
    activeChips.push({
      key: `a-${key}`,
      label: account ? (account.platform === 'web' ? account.name : `@${account.name}`) : key,
      remove: () => setFilters({ ...filters, accounts: filters.accounts.filter((k) => k !== key) }),
    });
  }
  if (filters.time !== 'all') {
    activeChips.push({
      key: 'time',
      label: TIME_OPTIONS.find((o) => o.value === filters.time)!.label,
      remove: () => setFilters({ ...filters, time: 'all' }),
    });
  }

  return (
    <SafeAreaView style={styles.container} edges={[]}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Mes recettes</Text>
        {data && data.length > 0 ? (
          <Text style={styles.headerCount}>
            {filtered.length === data.length ? data.length : `${filtered.length} / ${data.length}`}
          </Text>
        ) : null}
      </View>
      {showControls && (
        <View style={styles.controls}>
          <View style={styles.searchRow}>
            <SearchBar
              value={search}
              onChangeText={setSearch}
              placeholder={windowWidth < 500 ? 'Rechercher…' : 'Une recette, un ingrédient…'}
              examples={searchExamples}
              style={{ flex: 1 }}
            />
            {/* Icônes seules, bordeaux et sans fond : une pastille/un point signale un réglage actif. */}
            <HeaderIconButton
              label={activeCount > 0 ? `Filtres (${activeCount} actif${activeCount > 1 ? 's' : ''})` : 'Filtres'}
              onPress={() => setPanelOpen(true)}
              badge={activeCount > 0 ? String(activeCount) : undefined}
            >
              <FilterIcon color={colors.accent} size={22} />
            </HeaderIconButton>
            <HeaderIconButton
              label={
                filters.accounts.length > 0
                  ? `Comptes (${filters.accounts.length} sélectionné${filters.accounts.length > 1 ? 's' : ''})`
                  : 'Comptes'
              }
              onPress={() => setAccountsOpen(true)}
              badge={filters.accounts.length > 0 ? String(filters.accounts.length) : undefined}
            >
              <PersonIcon color={colors.accent} size={22} />
            </HeaderIconButton>
            <Dropdown
              title="Tri"
              options={SORT_OPTIONS}
              value={sortBy}
              onChange={setSortBy}
              renderTrigger={(open) => (
                <HeaderIconButton
                  label={`Tri : ${SORT_OPTIONS.find((o) => o.value === sortBy)!.label}`}
                  onPress={open}
                  dot={sortBy !== 'recent'}
                >
                  <SortIcon color={colors.accent} size={22} />
                </HeaderIconButton>
              )}
            />
            <HeaderIconButton
              label={favoritesOnly ? 'Afficher toutes les recettes' : 'Afficher seulement les favoris'}
              onPress={() => setFavoritesOnly(!favoritesOnly)}
              selected={favoritesOnly}
            >
              <HeartIcon color={colors.accent} filled={favoritesOnly} size={22} />
            </HeaderIconButton>
          </View>
          {activeChips.length > 0 && (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.activeChipsRow}
            >
              {activeChips.map((chip) => (
                <Pressable
                  key={chip.key}
                  onPress={chip.remove}
                  style={({ pressed }) => [styles.activeChip, pressed && { opacity: 0.7 }]}
                >
                  <Text style={styles.activeChipText}>{chip.label}</Text>
                  <Text style={styles.activeChipClose}>✕</Text>
                </Pressable>
              ))}
              <Pressable onPress={() => setFilters(EMPTY_FILTERS)} hitSlop={8}>
                <Text style={styles.clearAll}>Tout effacer</Text>
              </Pressable>
            </ScrollView>
          )}
        </View>
      )}
      <FlatList
        key={`grid-${numColumns}`}
        data={filtered}
        keyExtractor={(r) => r.id}
        numColumns={numColumns}
        columnWrapperStyle={styles.gridRow}
        contentContainerStyle={[styles.listContent, { paddingBottom: 96 }]}
        refreshControl={
          <RefreshControl refreshing={isRefetching} onRefresh={refetch} tintColor={colors.accent} />
        }
        ListEmptyComponent={
          isLoading ? (
            <View style={styles.empty}>
              <ActivityIndicator color={colors.accent} />
            </View>
          ) : error ? (
            <View style={styles.empty}>
              <Text style={styles.emptyTitle}>Impossible de joindre le serveur</Text>
              <Text style={styles.emptyText}>{(error as Error).message}</Text>
              <Text style={styles.emptyHint}>
                Vérifie que le backend tourne et que EXPO_PUBLIC_API_URL pointe au bon endroit.
              </Text>
            </View>
          ) : data && data.length === 0 ? (
            <View style={styles.empty}>
              <Text style={styles.emptyTitle}>Aucune recette pour l'instant</Text>
              <Text style={styles.emptyText}>
                Colle un lien YouTube ou Instagram pour importer ta première recette.
              </Text>
            </View>
          ) : noFavorites ? (
            <View style={styles.empty}>
              <Text style={styles.emptyTitle}>Pas encore de favoris</Text>
              <Text style={styles.emptyText}>
                Touche le cœur d'une recette pour la retrouver ici.
              </Text>
            </View>
          ) : noMatch ? (
            <View style={styles.empty}>
              <Text style={styles.emptyTitle}>Rien ne correspond</Text>
              <Text style={styles.emptyText}>
                Essaie d'élargir tes filtres ou de modifier ta recherche.
              </Text>
            </View>
          ) : null
        }
        renderItem={({ item }) => (
          <RecipeCard
            recipe={item}
            width={cardWidth}
            onPress={() => router.push(`/recipe/${item.id}`)}
            onToggleFavorite={() => favoriteMutation.mutate({ id: item.id, value: !item.is_favorite })}
          />
        )}
      />
      <ImportFab onPress={() => router.push('/import')} />
      <AccountsModal
        visible={accountsOpen}
        accounts={accounts}
        selected={filters.accounts}
        onApply={(keys) => setFilters({ ...filters, accounts: keys })}
        onClose={() => setAccountsOpen(false)}
        countFor={countForAccounts}
      />
      <FilterPanel
        visible={panelOpen}
        filters={filters}
        onChange={setFilters}
        onClose={() => setPanelOpen(false)}
        resultCount={filtered.length}
        unclassified={unclassified}
      />
    </SafeAreaView>
  );
}

function FilterPanel({
  visible,
  filters,
  onChange,
  onClose,
  resultCount,
  unclassified,
}: {
  visible: boolean;
  filters: Filters;
  onChange: (f: Filters) => void;
  onClose: () => void;
  resultCount: number;
  unclassified: number;
}) {
  const nowSeason = currentSeason();
  // Saison en cours d'abord, puis les suivantes dans l'ordre de l'année
  // (en hiver : Hiver, Printemps, Été, Automne).
  const start = SEASONS.findIndex((o) => o.value === nowSeason);
  const orderedSeasons = [...SEASONS.slice(start), ...SEASONS.slice(0, start)];
  // Téléphone : panneau collé en bas. Grand écran : fenêtre centrée.
  const { width } = useWindowDimensions();
  const centered = width >= 700;
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={[styles.sheetBackdrop, centered && styles.sheetBackdropCentered]} onPress={onClose}>
        <Pressable style={[styles.sheet, centered && styles.sheetCentered]} onPress={() => {}}>
          <View style={styles.sheetHeader}>
            <Text style={styles.sheetTitle}>Filtres</Text>
            <Pressable onPress={onClose} hitSlop={12}>
              <Text style={styles.sheetClose}>✕</Text>
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={styles.sheetBody}>
            <FilterSection title="Saison">
              {orderedSeasons.map((o) => (
                <Chip
                  key={o.value}
                  label={o.value === nowSeason ? `${o.label} · en ce moment` : o.label}
                  active={filters.seasons.includes(o.value)}
                  onPress={() => onChange({ ...filters, seasons: toggle(filters.seasons, o.value) })}
                />
              ))}
            </FilterSection>
            <FilterSection title="Régime">
              {DIETS.map((o) => (
                <Chip
                  key={o.value}
                  label={o.label}
                  active={filters.diets.includes(o.value)}
                  onPress={() => onChange({ ...filters, diets: toggle(filters.diets, o.value) })}
                />
              ))}
            </FilterSection>
            <FilterSection title="Profil · d'après le Nutri-Score">
              {NUTRITIONS.map((o) => (
                <Chip
                  key={o.value}
                  label={`${o.label} · ${o.grades}`}
                  active={filters.nutritions.includes(o.value)}
                  onPress={() => onChange({ ...filters, nutritions: toggle(filters.nutritions, o.value) })}
                />
              ))}
            </FilterSection>
            <FilterSection title="Temps total">
              {TIME_OPTIONS.map((o) => (
                <Chip
                  key={o.value}
                  label={o.label}
                  active={filters.time === o.value}
                  onPress={() => onChange({ ...filters, time: o.value })}
                />
              ))}
            </FilterSection>
            <FilterSection title="Type">
              {MEAL_TYPE_OPTIONS.map((o) => (
                <Chip
                  key={o.value}
                  label={o.label}
                  active={filters.mealType === o.value}
                  onPress={() => onChange({ ...filters, mealType: o.value })}
                />
              ))}
            </FilterSection>
            <FilterSection title="Statut">
              {STATUS_OPTIONS.map((o) => (
                <Chip
                  key={o.value}
                  label={o.label}
                  active={filters.status === o.value}
                  onPress={() => onChange({ ...filters, status: o.value })}
                />
              ))}
            </FilterSection>
            {unclassified > 0 && (
              <Text style={styles.sheetHint}>
                {unclassified} recette{unclassified > 1 ? 's' : ''} pas encore classée
                {unclassified > 1 ? 's' : ''} (saison, régime) : elle
                {unclassified > 1 ? 's' : ''} n'apparai{unclassified > 1 ? 'ssent' : 't'} pas avec ces filtres.
              </Text>
            )}
          </ScrollView>
          <View style={styles.sheetFooter}>
            <Pressable
              onPress={() => onChange({ ...EMPTY_FILTERS, accounts: filters.accounts })}
              style={({ pressed }) => [styles.sheetReset, pressed && { opacity: 0.7 }]}
            >
              <Text style={styles.sheetResetText}>Réinitialiser</Text>
            </Pressable>
            <Pressable
              onPress={onClose}
              style={({ pressed }) => [styles.sheetApply, pressed && { opacity: 0.85 }]}
            >
              <Text style={styles.sheetApplyText}>
                Voir {resultCount} recette{resultCount > 1 ? 's' : ''}
              </Text>
            </Pressable>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function FilterSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={styles.filterSection}>
      <Text style={styles.filterSectionTitle}>{title}</Text>
      <View style={styles.chipWrap}>{children}</View>
    </View>
  );
}

function Chip({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.chip, active && styles.chipActive, pressed && { opacity: 0.7 }]}
    >
      <Text style={[styles.chipText, active && styles.chipTextActive]}>
        {active ? '✓ ' : ''}
        {label}
      </Text>
    </Pressable>
  );
}

function HeaderIconButton({
  label,
  onPress,
  children,
  badge,
  dot = false,
  selected,
}: {
  label: string;
  onPress: () => void;
  children: React.ReactNode;
  badge?: string;
  dot?: boolean;
  selected?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      hitSlop={4}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={selected === undefined ? undefined : { selected }}
      style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
        styles.iconButton,
        hovered && styles.iconButtonHovered,
        pressed && styles.iconButtonPressed,
      ]}
    >
      {children}
      {badge ? (
        <View style={styles.iconBadge}>
          <Text style={styles.iconBadgeText}>{badge}</Text>
        </View>
      ) : dot ? (
        <View style={styles.iconDot} />
      ) : null}
    </Pressable>
  );
}

function Dropdown<T extends string>({
  title,
  options,
  value,
  onChange,
  renderTrigger,
}: {
  title: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  renderTrigger?: (open: () => void) => React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const current = options.find((o) => o.value === value)?.label ?? '';

  return (
    <>
      {renderTrigger ? renderTrigger(() => setOpen(true)) : (
      <Pressable
        onPress={() => setOpen(true)}
        style={({ pressed }) => [styles.dropdownButton, pressed && styles.dropdownButtonPressed]}
      >
        <Text style={styles.dropdownLabel} numberOfLines={1}>
          {current}
        </Text>
        <Text style={styles.dropdownChevron}>▾</Text>
      </Pressable>
      )}
      <Modal
        visible={open}
        transparent
        animationType="fade"
        onRequestClose={() => setOpen(false)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setOpen(false)}>
          {/* Pressable interne stoppe la propagation du tap pour ne pas fermer la modal en cliquant dans la carte. */}
          <Pressable style={styles.modalCard} onPress={() => {}}>
            <Text style={styles.modalTitle}>{title}</Text>
            {options.map((opt) => {
              const active = opt.value === value;
              return (
                <Pressable
                  key={opt.value}
                  onPress={() => {
                    onChange(opt.value);
                    setOpen(false);
                  }}
                  style={({ pressed }) => [
                    styles.modalOption,
                    active && styles.modalOptionActive,
                    pressed && styles.modalOptionPressed,
                  ]}
                >
                  <Text style={[styles.modalOptionText, active && styles.modalOptionTextActive]}>
                    {opt.label}
                  </Text>
                  {active && <Text style={styles.modalOptionCheck}>✓</Text>}
                </Pressable>
              );
            })}
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

function RecipeCard({
  recipe,
  width,
  onPress,
  onToggleFavorite,
}: {
  recipe: RecipeSummary;
  width: number;
  onPress: () => void;
  onToggleFavorite: () => void;
}) {
  const compact = width < 220;
  // Temps « actif » (préparation + cuisson) et repos affichés à part : 20 min de
  // travail + 2 h de frigo ne se lisent pas comme « 2 h 20 ».
  const activeMinutes = (recipe.prep_time_minutes ?? 0) + (recipe.cook_time_minutes ?? 0) || null;
  const restMinutes = recipe.rest_time_minutes || null;
  const veggie = recipe.diets?.includes('vegan') ? 'Vegan' : recipe.diets?.includes('vegetarien') ? 'Végé' : null;
  const ingredientCount = recipe.ingredient_count ?? 0;
  // « De saison » seulement si la recette est marquée pour quelques saisons
  // dont celle en cours (toute l'année : pas d'intérêt à le signaler).
  const season = currentSeason();
  const inSeason = !!recipe.seasons && recipe.seasons.length < 4 && recipe.seasons.includes(season);
  // Statut : seuls « Validée » et « Planifiée » apportent une info (« À tester » est le cas général).
  const statusBadge =
    recipe.status === 'validated' || recipe.status === 'planned' ? statusMeta(recipe.status) : null;
  const iconSize = compact ? 13 : 15;

  return (
    <Pressable
      style={({ pressed }) => [styles.card, { width }, pressed && styles.cardPressed]}
      onPress={onPress}
    >
      <View>
        {recipe.thumbnail_url ? (
          <Image source={{ uri: recipe.thumbnail_url }} style={styles.cardImage} />
        ) : (
          <View style={[styles.cardImage, styles.cardImagePlaceholder]}>
            <PotIcon color={colors.accent} size={40} strokeWidth={1.6} />
          </View>
        )}
        <Text style={styles.cardMealType}>{MEAL_TYPE_LABEL[recipe.meal_type]}</Text>
        <Pressable
          onPress={onToggleFavorite}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={recipe.is_favorite ? 'Retirer des favoris' : 'Ajouter aux favoris'}
          style={({ pressed }) => [styles.cardFavorite, pressed && { transform: [{ scale: 0.88 }] }]}
        >
          <HeartIcon color={colors.accent} filled={recipe.is_favorite} size={compact ? 17 : 19} />
        </Pressable>
        {recipe.nutriscore_grade || recipe.kcal_per_serving ? (
          <View
            style={styles.cardNutriscore}
            accessibilityLabel={[
              recipe.nutriscore_grade && `Nutri-Score ${recipe.nutriscore_grade}`,
              recipe.kcal_per_serving && `${recipe.kcal_per_serving} kilocalories par portion`,
            ]
              .filter(Boolean)
              .join(', ')}
          >
            {recipe.nutriscore_grade ? (
              <View style={[styles.cardGrade, { backgroundColor: GRADE_COLORS[recipe.nutriscore_grade] }]}>
                <Text style={styles.cardGradeText}>{recipe.nutriscore_grade}</Text>
              </View>
            ) : null}
            {recipe.kcal_per_serving ? (
              <Text style={[styles.cardKcal, !recipe.nutriscore_grade && { paddingLeft: 4 }]}>
                {Math.round(recipe.kcal_per_serving)} kcal
              </Text>
            ) : null}
          </View>
        ) : null}
        {statusBadge ? (
          <View style={[styles.cardStatusBadge, { backgroundColor: statusBadge.color }]}>
            {recipe.status === 'validated' && <CheckIcon color={colors.onAccent} size={10} strokeWidth={3.4} />}
            <Text style={styles.cardStatusBadgeText}>{statusBadge.label.toUpperCase()}</Text>
          </View>
        ) : inSeason ? (
          <View style={styles.cardSeason}>
            <SeasonIcon season={season} color={colors.success} size={13} />
            <Text style={styles.cardSeasonText}>De saison</Text>
          </View>
        ) : null}
      </View>
      <View style={[styles.cardBody, compact && styles.cardBodyCompact]}>
        <Text style={[styles.cardTitle, compact && styles.cardTitleCompact]} numberOfLines={3}>
          {recipe.title}
        </Text>
        <View style={styles.cardInfo}>
          <View style={styles.cardMeta}>
            {[
              activeMinutes ? (
                <View key="time" style={styles.cardMetaItem}>
                  <ClockIcon color={colors.text} size={iconSize} />
                  <Text style={styles.cardMetaText}>{formatDuration(activeMinutes)}</Text>
                </View>
              ) : null,
              restMinutes ? (
                <View key="rest" style={[styles.cardMetaItem, { gap: 1 }]} accessibilityLabel={`plus ${formatDuration(restMinutes)} de repos`}>
                  <HourglassIcon color={colors.text} size={iconSize} />
                  <Text style={styles.cardMetaText}>+ {formatDuration(restMinutes)}</Text>
                </View>
              ) : null,
              veggie ? (
                <View key="veggie" style={styles.cardMetaItem}>
                  {veggie === 'Vegan' ? (
                    <VeganIcon color={colors.success} size={iconSize} />
                  ) : (
                    <VegetarianIcon color={colors.success} size={iconSize} />
                  )}
                  <Text style={[styles.cardMetaText, { color: colors.success }]}>{veggie}</Text>
                </View>
              ) : null,
            ]
              .filter(Boolean)
              .flatMap((item, i) =>
                i === 0
                  ? [item]
                  : [
                      <Text key={`sep${i}`} style={styles.cardMetaSep} accessibilityElementsHidden importantForAccessibility="no">
                        ·
                      </Text>,
                      item,
                    ],
              )}
          </View>
          {ingredientCount > 0 ? (
            <Text style={styles.cardMetaMuted}>
              {ingredientCount} ingrédient{ingredientCount > 1 ? 's' : ''}
            </Text>
          ) : null}
        </View>
      </View>
    </Pressable>
  );
}

function SeasonIcon({ season, ...props }: { season: Season; color: string; size: number }) {
  const Icon = { printemps: SpringIcon, ete: SummerIcon, automne: AutumnIcon, hiver: WinterIcon }[season];
  return <Icon {...props} />;
}

// Largeur max du libellé « Importer » quand le bouton est déplié.
const FAB_LABEL_WIDTH = 84;

/**
 * Bouton rond « + » qui se déplie en « + Importer » au survol (ou au focus
 * clavier). Sur mobile, pas de survol : il reste un simple « + ».
 */
function ImportFab({ onPress }: { onPress: () => void }) {
  const open = useRef(new Animated.Value(0)).current;
  const animate = (to: number) =>
    Animated.timing(open, {
      toValue: to,
      duration: 220,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();

  return (
    <Pressable
      onPress={onPress}
      onHoverIn={() => animate(1)}
      onHoverOut={() => animate(0)}
      onFocus={() => animate(1)}
      onBlur={() => animate(0)}
      accessibilityRole="button"
      accessibilityLabel="Importer une recette"
      style={({ pressed }) => [styles.fab, pressed && styles.fabPressed]}
    >
      <PlusIcon color={colors.text} size={22} />
      <Animated.View
        style={{
          overflow: 'hidden',
          maxWidth: open.interpolate({ inputRange: [0, 1], outputRange: [0, FAB_LABEL_WIDTH] }),
          marginLeft: open.interpolate({ inputRange: [0, 1], outputRange: [0, spacing.sm] }),
          opacity: open,
        }}
      >
        <Text style={styles.fabText} numberOfLines={1}>
          Importer
        </Text>
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: spacing.lg,
    paddingHorizontal: spacing.lg,
    width: '100%',
    maxWidth: MAX_WIDTH,
    alignSelf: 'center',
  },
  headerTitle: {
    fontFamily: fonts.display,
    fontSize: 34,
    letterSpacing: -0.6,
    color: colors.accent,
  },
  headerCount: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.accent,
    backgroundColor: colors.accentMuted,
    borderRadius: radii.tag,
    overflow: 'hidden',
    paddingHorizontal: spacing.md,
    paddingVertical: 5,
  },
  controls: {
    paddingTop: spacing.md,
    // Marge sous la recherche : les cartes qui défilent s'arrêtent avant la barre
    // au lieu d'être coupées pile contre elle (compensée par le haut de la liste).
    paddingBottom: spacing.sm,
    paddingHorizontal: spacing.lg,
    gap: spacing.sm,
    width: '100%',
    maxWidth: MAX_WIDTH,
    alignSelf: 'center',
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  iconButton: {
    width: 44,
    height: 44,
    borderRadius: radii.sm + 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconButtonHovered: { backgroundColor: colors.accentMuted },
  iconButtonPressed: { opacity: 0.6, transform: [{ scale: 0.92 }] },
  iconBadge: {
    position: 'absolute',
    top: 4,
    right: 3,
    minWidth: 17,
    height: 17,
    borderRadius: 9,
    paddingHorizontal: 4,
    backgroundColor: colors.accent,
    borderWidth: 2,
    borderColor: colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconBadgeText: { fontFamily: fonts.bold, fontSize: 9, lineHeight: 11, color: colors.onAccent },
  iconDot: {
    position: 'absolute',
    top: 9,
    right: 8,
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: colors.accent,
    borderWidth: 1.5,
    borderColor: colors.bg,
  },
  dropdownButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    borderRadius: radii.pill,
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.border,
    gap: spacing.xs,
  },
  dropdownButtonPressed: { opacity: 0.7 },
  activeChipsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingVertical: 2,
  },
  activeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.accentMuted,
    paddingLeft: spacing.md,
    paddingRight: spacing.sm,
    paddingVertical: 6,
    borderRadius: radii.chip,
  },
  activeChipText: { fontFamily: fonts.semibold, fontSize: 12, color: colors.accent },
  activeChipClose: { fontFamily: fonts.bold, fontSize: 11, color: colors.accent },
  clearAll: {
    fontFamily: fonts.semibold,
    fontSize: 12,
    color: colors.textMuted,
    textDecorationLine: 'underline',
    marginLeft: spacing.xs,
  },
  sheetBackdrop: {
    flex: 1,
    backgroundColor: colors.overlay,
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  sheet: {
    width: '100%',
    maxWidth: 560,
    maxHeight: '88%',
    backgroundColor: colors.bg,
    borderTopLeftRadius: radii.lg,
    borderTopRightRadius: radii.lg,
  },
  sheetBackdropCentered: {
    justifyContent: 'center',
    padding: spacing.xl,
  },
  sheetCentered: {
    maxWidth: 520,
    maxHeight: '90%',
    borderRadius: radii.lg,
    overflow: 'hidden',
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
    paddingBottom: spacing.sm,
  },
  sheetTitle: { fontFamily: fonts.display, fontSize: 26, color: colors.accent, letterSpacing: -0.4 },
  sheetClose: { fontFamily: fonts.bold, fontSize: 18, color: colors.textMuted },
  sheetBody: { paddingHorizontal: spacing.lg, paddingBottom: spacing.lg, gap: spacing.lg },
  sheetHint: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.textMuted,
    fontStyle: 'italic',
    lineHeight: 17,
  },
  sheetFooter: {
    flexDirection: 'row',
    gap: spacing.sm,
    padding: spacing.lg,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  sheetReset: {
    paddingHorizontal: spacing.lg,
    paddingVertical: 14,
    borderRadius: radii.pill,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  sheetResetText: { fontFamily: fonts.semibold, fontSize: 15, color: colors.text },
  sheetApply: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 14,
    borderRadius: radii.pill,
    backgroundColor: colors.accent,
    ...shadows.button,
  },
  sheetApplyText: { fontFamily: fonts.bold, fontSize: 15, color: colors.onAccent },
  filterSection: { gap: spacing.sm },
  filterSectionTitle: {
    fontFamily: fonts.semibold,
    fontSize: 12,
    color: colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chip: {
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
    borderRadius: radii.chip,
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.border,
  },
  chipActive: { backgroundColor: colors.accent, borderColor: colors.accent },
  chipText: { fontFamily: fonts.semibold, fontSize: 13, color: colors.text },
  chipTextActive: { color: colors.onAccent },
  dropdownLabel: {
    flex: 1,
    fontSize: 13,
    fontFamily: fonts.semibold,
    color: colors.accent,
  },
  dropdownChevron: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.textMuted,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: colors.overlay,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  modalCard: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    padding: spacing.md,
    gap: spacing.xs,
  },
  modalTitle: {
    fontSize: 12,
    fontFamily: fonts.semibold,
    color: colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    paddingHorizontal: spacing.sm,
    paddingTop: spacing.xs,
    paddingBottom: spacing.sm,
  },
  modalOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    borderRadius: radii.md,
  },
  modalOptionActive: {
    backgroundColor: colors.accentMuted,
  },
  modalOptionPressed: {
    backgroundColor: colors.bg,
  },
  modalOptionText: {
    fontFamily: fonts.regular,
    fontSize: 15,
    color: colors.text,
  },
  modalOptionTextActive: {
    fontFamily: fonts.semibold,
    color: colors.accent,
  },
  modalOptionCheck: {
    fontSize: 15,
    fontFamily: fonts.bold,
    color: colors.accent,
  },
  listContent: {
    padding: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: 96,
    gap: spacing.md,
    flexGrow: 1,
    width: '100%',
    maxWidth: MAX_WIDTH,
    alignSelf: 'center',
  },
  empty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
    gap: spacing.sm,
    minHeight: 240,
  },
  emptyTitle: {
    fontSize: 20,
    fontFamily: fonts.display,
    color: colors.text,
    textAlign: 'center',
  },
  emptyText: {
    fontFamily: fonts.regular,
    fontSize: 14,
    color: colors.textMuted,
    textAlign: 'center',
    lineHeight: 20,
  },
  emptyHint: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.textMuted,
    textAlign: 'center',
    marginTop: spacing.sm,
    fontStyle: 'italic',
  },
  gridRow: {
    gap: GRID_GAP,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    overflow: 'hidden',
    ...shadows.soft,
  },
  cardPressed: { opacity: 0.8, transform: [{ scale: 0.98 }] },
  cardImage: {
    width: '100%',
    aspectRatio: 1.06,
    backgroundColor: colors.accentMuted,
  },
  cardImagePlaceholder: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardMealType: {
    position: 'absolute',
    top: spacing.sm,
    right: spacing.sm,
    fontSize: 10,
    fontFamily: fonts.bold,
    color: colors.onAccent,
    backgroundColor: colors.text,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    borderRadius: radii.tag,
    overflow: 'hidden',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  cardNutriscore: {
    position: 'absolute',
    bottom: spacing.sm,
    left: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.surface,
    borderRadius: radii.sm,
    padding: 3,
    paddingRight: 8,
    ...shadows.soft,
  },
  cardGrade: {
    width: 22,
    height: 22,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardGradeText: { color: '#FFFFFF', fontFamily: fonts.bold, fontSize: 13 },
  cardKcal: { fontFamily: fonts.bold, fontSize: 12, color: colors.text },
  cardSeason: {
    position: 'absolute',
    top: spacing.sm,
    left: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderRadius: 7,
  },
  cardSeasonText: { fontFamily: fonts.bold, fontSize: 10, color: colors.success, letterSpacing: 0.3 },
  cardFavorite: {
    position: 'absolute',
    bottom: spacing.sm,
    right: spacing.sm,
    width: 34,
    height: 34,
    borderRadius: radii.sm,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
    ...shadows.soft,
  },
  cardStatusBadge: {
    position: 'absolute',
    top: spacing.sm,
    left: spacing.sm,
    backgroundColor: colors.accent,
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderRadius: 7,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    transform: [{ rotate: '-4deg' }],
  },
  cardStatusBadgeText: {
    color: colors.onAccent,
    fontSize: 10,
    fontFamily: fonts.bold,
    letterSpacing: 0.4,
  },
  cardBody: {
    flex: 1,
    padding: spacing.lg,
    gap: spacing.sm,
    justifyContent: 'space-between',
  },
  cardBodyCompact: {
    padding: spacing.md,
  },
  cardTitle: {
    fontSize: 19,
    lineHeight: 22,
    letterSpacing: -0.3,
    fontFamily: fonts.display,
    color: colors.text,
  },
  cardTitleCompact: {
    fontSize: 15,
    lineHeight: 18,
  },
  cardMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    columnGap: 5,
    rowGap: 2,
  },
  cardMetaItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  cardMetaText: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.text,
  },
  cardInfo: { gap: 4 },
  cardMetaSep: { fontFamily: fonts.bold, fontSize: 13, color: colors.textMuted },
  cardMetaMuted: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.textMuted,
  },
  fab: {
    position: 'absolute',
    bottom: spacing.lg,
    right: spacing.xl,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.pop,
    // 22 (icône) + 2 × 17 = 56 : un carré arrondi quand le bouton est replié.
    height: 56,
    minWidth: 56,
    paddingHorizontal: 17,
    borderRadius: radii.md + 2,
    ...shadows.pop,
    zIndex: 10,
  },
  fabPressed: { opacity: 0.85 },
  fabText: { color: colors.text, fontSize: 16, fontFamily: fonts.bold },
});
