import { useLocalSearchParams, useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { ActivityIndicator, FlatList, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { api, FridgeMatch } from '../lib/api';
import { RecipeCard } from '../components/RecipeRowCard';
import { colors, fonts, radii, spacing } from '../lib/theme';

/**
 * « Avec ce que j'ai dans le frigo » : recettes triées par pourcentage de
 * correspondance avec les ingrédients cochés dans l'onglet Ingrédients.
 *
 * Paramètres : `ids` (ids d'entrées séparés par des virgules) et `noms`
 * (noms affichés séparés par « | », pour le rappel en haut d’écran).
 */
export default function FridgeScreen() {
  const router = useRouter();
  const { ids, noms } = useLocalSearchParams<{ ids?: string; noms?: string }>();
  const idList = (ids ?? '').split(',').filter(Boolean);
  const names = (noms ?? '').split('|').filter(Boolean);

  const { data, isLoading, error } = useQuery({
    queryKey: ['fridge', idList.join(',')],
    queryFn: () => api.matchFridge(idList),
    enabled: idList.length > 0,
  });

  return (
    <SafeAreaView style={styles.container} edges={[]}>
      <FlatList
        data={data ?? []}
        keyExtractor={(m) => m.recipe.id}
        contentContainerStyle={styles.listContent}
        ListHeaderComponent={
          names.length > 0 ? (
            <View style={styles.header}>
              <Text style={styles.headerLabel}>Dans ton frigo</Text>
              <View style={styles.chips}>
                {names.map((n) => (
                  <Text key={n} style={styles.chip}>
                    {n}
                  </Text>
                ))}
              </View>
            </View>
          ) : null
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
          ) : (
            <View style={styles.empty}>
              <Text style={styles.emptyTitle}>Aucune recette avec ces ingrédients</Text>
              <Text style={styles.emptyText}>Essaie d'en cocher d'autres.</Text>
            </View>
          )
        }
        renderItem={({ item }) => (
          <MatchItem match={item} onPress={() => router.push(`/recipe/${item.recipe.id}`)} />
        )}
      />
    </SafeAreaView>
  );
}

function MatchItem({ match, onPress }: { match: FridgeMatch; onPress: () => void }) {
  const full = match.match_percent === 100;
  return (
    <View style={styles.item}>
      <RecipeCard recipe={match.recipe} onPress={onPress} />
      <View style={styles.matchRow}>
        <Text style={[styles.percent, full && styles.percentFull]}>{match.match_percent} %</Text>
        <Text style={styles.matchText} numberOfLines={2}>
          {full ? (
            'Tu as tout ce qu’il faut !'
          ) : (
            <>
              <Text style={styles.matchLabel}>Il te manque : </Text>
              {match.missing.join(', ')}
            </>
          )}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  listContent: {
    padding: spacing.lg,
    gap: spacing.lg,
    flexGrow: 1,
    width: '100%',
    maxWidth: 720,
    alignSelf: 'center',
  },
  header: { gap: spacing.sm },
  headerLabel: { fontFamily: fonts.semibold, fontSize: 13, color: colors.textMuted },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs + 2 },
  chip: {
    fontFamily: fonts.semibold,
    fontSize: 13,
    color: colors.accent,
    backgroundColor: colors.accentMuted,
    borderRadius: radii.chip,
    overflow: 'hidden',
    paddingHorizontal: spacing.md,
    paddingVertical: 5,
  },
  item: { gap: spacing.sm },
  matchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.xs,
  },
  percent: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.accent,
    backgroundColor: colors.accentMuted,
    borderRadius: radii.tag,
    overflow: 'hidden',
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
  },
  percentFull: { color: colors.success, backgroundColor: colors.successMuted },
  matchText: { flex: 1, fontFamily: fonts.regular, fontSize: 13, color: colors.text },
  matchLabel: { fontFamily: fonts.semibold, color: colors.textMuted },
  empty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
    gap: spacing.sm,
    minHeight: 240,
  },
  emptyTitle: { fontSize: 16, fontFamily: fonts.semibold, color: colors.text, textAlign: 'center' },
  emptyText: {
    fontFamily: fonts.regular,
    fontSize: 14,
    color: colors.textMuted,
    textAlign: 'center',
    lineHeight: 20,
  },
});
