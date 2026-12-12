import { useEffect, useMemo, useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { api, groupedMembers, IngredientSummary } from '../../lib/api';
import { colors, focusRing, radii, spacing, fonts, shadows } from '../../lib/theme';
import { useFocus } from '../../lib/useFocus';
import { getSeasons, Season, SEASON_LABELS } from '../../lib/seasons';
import { IngredientModal } from '../../components/IngredientModal';
import { SeasonTags } from '../../components/SeasonTags';

const SEASON_FILTERS: Season[] = ['printemps', 'ete', 'automne', 'hiver'];

export default function IngredientsScreen() {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const searchFocus = useFocus();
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

  const { data, isLoading, error, refetch, isRefetching } = useQuery({
    queryKey: ['ingredients', query],
    queryFn: () => api.listIngredients(query),
  });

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
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={
          <View style={styles.header}>
            <Text style={styles.headerTitle}>Ingrédients</Text>
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Rechercher un ingrédient…"
              placeholderTextColor={colors.textMuted}
              autoCapitalize="none"
              autoCorrect={false}
              {...searchFocus.focusProps}
              style={[styles.search, focusRing.none, searchFocus.focused && focusRing.borderless]}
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
  search: {
    backgroundColor: colors.surface,
    borderRadius: radii.pill,
    ...shadows.soft,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    fontFamily: fonts.regular,
    fontSize: 16,
    color: colors.text,
  },
  filters: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  chip: {
    borderRadius: radii.pill,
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
    borderRadius: radii.pill,
    overflow: 'hidden',
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    fontFamily: fonts.bold,
  },
});
