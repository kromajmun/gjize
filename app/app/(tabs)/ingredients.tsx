import { useEffect, useMemo, useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import {
  ActivityIndicator,
  FlatList,
  Image,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { api, groupedMembers, IngredientSummary } from '../../lib/api';
import { colors, radii, spacing, fonts, shadows } from '../../lib/theme';
import { getSeasons, Season, SEASON_LABELS } from '../../lib/seasons';
import { IngredientModal } from '../../components/IngredientModal';
import { SearchBar } from '../../components/SearchBar';
import { SeasonTags } from '../../components/SeasonTags';

const catFridge = require('../../assets/images/cat-fridge.png');
const CAT_FRIDGE_RATIO = 320 / 421;
const CTA_CAT_WIDTH = 96;

const SEASON_FILTERS: Season[] = ['printemps', 'ete', 'automne', 'hiver'];

export default function IngredientsScreen() {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [season, setSeason] = useState<Season | null>(null);
  const [opened, setOpened] = useState<IngredientSummary | null>(null);

  // Lien depuis la bannière de saison de l'accueil : /ingredients?saison=hiver.
  const { saison } = useLocalSearchParams<{ saison?: string }>();
  useEffect(() => {
    if (saison && (SEASON_FILTERS as string[]).includes(saison)) {
      setSeason(saison as Season);
      setQuery('');
      router.setParams({ saison: undefined });
    }
  }, [saison]);

  // Sur mobile le titre du bouton tient sur deux lignes : le bouton est plus
  // haut et le frigo dépasse à peine, inutile de lui laisser autant de place.
  const narrow = useWindowDimensions().width < 640;

  const { data, isLoading, error, refetch, isRefetching } = useQuery({
    queryKey: ['ingredients', query],
    queryFn: () => api.listIngredients(query),
  });
  // Liste complète (même cache que la modale frigo), pour des exemples stables pendant la saisie.
  const { data: allIngredients } = useQuery({
    queryKey: ['ingredients', ''],
    queryFn: () => api.listIngredients(),
  });

  // Exemples qui défilent dans la barre de recherche.
  const searchExamples = useMemo(
    () => (allIngredients ?? []).map((i) => i.display_name.toLowerCase()),
    [allIngredients],
  );

  const ingredients = useMemo(
    () =>
      season
        ? (data ?? []).filter((i) =>
            getSeasons(i.canonical_name || i.display_name).includes(season),
          )
        : (data ?? []),
    [data, season],
  );

  return (
    <SafeAreaView style={styles.container} edges={[]}>
      <FlatList
        data={ingredients}
        keyExtractor={(i) => i.id}
        // Tout rendre d'emblée (~100 lignes de texte, c'est léger) : avec le
        // rendu progressif par défaut, l'élan du scroll sur iPhone butait sur
        // la fin des lignes déjà affichées et le défilement s'arrêtait net.
        initialNumToRender={Math.max(ingredients.length, 10)}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={
          <View style={styles.header}>
            <Text style={styles.headerTitle}>Ingrédients</Text>
            <Pressable
              onPress={() => router.push('/frigo-choix')}
              accessibilityRole="button"
              style={({ pressed }) => [styles.cta, narrow && styles.ctaNarrow, pressed && styles.ctaPressed]}
            >
              {/* Le chat au frigo dépasse du bouton, comme sur « On mange quoi ? » */}
              <Image source={catFridge} style={styles.ctaCat} resizeMode="contain" />
              <View style={{ flex: 1 }}>
                <Text style={styles.ctaTitle}>On a quoi dans le frigo{'\u00a0'}?</Text>
                <Text style={styles.ctaSubtitle}>Coche ce que tu as, on te trouve des recettes</Text>
              </View>
              <Text style={styles.ctaArrow}>→</Text>
            </Pressable>
            <SearchBar
              value={query}
              onChangeText={setQuery}
              placeholder="Rechercher un ingrédient…"
              examples={searchExamples}
              template="Rechercher « {x} »…"
            />
            <View style={styles.filters}>
              <FilterChip label="Toutes" active={season === null} onPress={() => setSeason(null)} />
              {SEASON_FILTERS.map((s) => {
                const meta = SEASON_LABELS[s];
                return (
                  <FilterChip
                    key={s}
                    label={`${meta.emoji} ${meta.label}`}
                    active={season === s}
                    activeColor={meta.color}
                    activeBg={meta.bg}
                    onPress={() => setSeason(season === s ? null : s)}
                  />
                );
              })}
            </View>
          </View>
        }
        contentContainerStyle={[styles.listContent, { paddingBottom: spacing.xl }]}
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
              <Text style={styles.emptyTitle}>Impossible de charger</Text>
              <Text style={styles.emptyText}>{(error as Error).message}</Text>
            </View>
          ) : season && (data?.length ?? 0) > 0 ? (
            <View style={styles.empty}>
              <Text style={styles.emptyTitle}>
                Aucun ingrédient de saison « {SEASON_LABELS[season].label} »
                {query ? ` pour « ${query} »` : ''}
              </Text>
            </View>
          ) : query ? (
            <View style={styles.empty}>
              <Text style={styles.emptyTitle}>Aucun résultat pour « {query} »</Text>
            </View>
          ) : (
            <View style={styles.empty}>
              <Text style={styles.emptyTitle}>Aucun ingrédient pour l'instant</Text>
              <Text style={styles.emptyText}>
                Importe quelques recettes pour remplir le catalogue.
              </Text>
            </View>
          )
        }
        renderItem={({ item }) => (
          <IngredientRow ingredient={item} onPress={() => setOpened(item)} />
        )}
      />
      <IngredientModal
        ingredient={opened}
        onClose={() => setOpened(null)}
        onOpenRecipe={(recipeId) => {
          setOpened(null);
          router.push(`/recipe/${recipeId}`);
        }}
      />
    </SafeAreaView>
  );
}

function FilterChip({
  label,
  active,
  activeColor = colors.onAccent,
  activeBg = colors.accent,
  onPress,
}: {
  label: string;
  active: boolean;
  activeColor?: string;
  activeBg?: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      style={({ pressed }) => [
        styles.chip,
        active && { backgroundColor: activeBg, borderColor: activeColor },
        pressed && styles.rowPressed,
      ]}
    >
      <Text style={[styles.chipText, active && { color: activeColor }]}>{label}</Text>
    </Pressable>
  );
}

function IngredientRow({
  ingredient,
  onPress,
}: {
  ingredient: IngredientSummary;
  onPress: () => void;
}) {
  const members = groupedMembers(ingredient);
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
    >
      <View style={styles.rowText}>
        <View style={styles.rowMain}>
          <Text style={styles.rowName}>{ingredient.display_name}</Text>
          <SeasonTags name={ingredient.canonical_name || ingredient.display_name} />
        </View>
        {members ? (
          <Text style={styles.rowMembers} numberOfLines={1}>
            {members.join(' · ')}
          </Text>
        ) : null}
      </View>
      <Text style={styles.rowCount}>
        {ingredient.recipe_count} {ingredient.recipe_count > 1 ? 'recettes' : 'recette'}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  header: {
    paddingTop: spacing.lg,
    paddingBottom: spacing.xs,
    gap: spacing.md,
  },
  headerTitle: {
    fontFamily: fonts.display,
    fontSize: 34,
    letterSpacing: -0.6,
    color: colors.accent,
  },
  cta: {
    // Place pour le haut du frigo qui dépasse au-dessus du bouton.
    marginTop: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.lg + 2,
    paddingRight: spacing.xl,
    paddingLeft: CTA_CAT_WIDTH + spacing.lg * 2,
    borderRadius: radii.md,
    backgroundColor: colors.accent,
    ...shadows.button,
  },
  ctaNarrow: { marginTop: spacing.sm },
  ctaPressed: { transform: [{ translateY: 3 }], boxShadow: `0px 1px 0px ${colors.text}` },
  ctaCat: {
    position: 'absolute',
    left: spacing.lg,
    bottom: -6,
    width: CTA_CAT_WIDTH,
    height: CTA_CAT_WIDTH / CAT_FRIDGE_RATIO,
    transform: [{ rotate: '-4deg' }],
  },
  ctaTitle: { fontFamily: fonts.display, fontSize: 22, color: colors.onAccent, letterSpacing: -0.3 },
  ctaSubtitle: { fontFamily: fonts.medium, fontSize: 13, color: colors.accentMuted, marginTop: 1 },
  ctaArrow: { fontFamily: fonts.display, fontSize: 24, color: colors.onAccent },
  filters: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  chip: {
    borderRadius: radii.chip,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
  },
  chipText: {
    fontSize: 13,
    fontFamily: fonts.semibold,
    color: colors.textMuted,
  },
  listContent: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.xl,
    gap: spacing.sm,
    flexGrow: 1,
    width: '100%',
    maxWidth: 720,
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
    fontSize: 16,
    fontFamily: fonts.semibold,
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
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radii.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: 14,
  },
  rowPressed: { opacity: 0.7 },
  rowText: { flex: 1, gap: 3, marginRight: spacing.sm },
  rowMembers: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.textMuted,
  },
  rowMain: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing.xs + 2,
    marginRight: spacing.sm,
  },
  rowName: {
    fontSize: 15,
    fontFamily: fonts.medium,
    color: colors.text,
    marginRight: spacing.xs,
  },
  rowCount: {
    fontSize: 12,
    color: colors.accent,
    backgroundColor: colors.accentMuted,
    borderRadius: radii.tag,
    overflow: 'hidden',
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    fontFamily: fonts.bold,
  },
});
