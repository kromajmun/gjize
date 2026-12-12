import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { ActivityIndicator, FlatList, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { api } from '../../lib/api';
import { RecipeCard } from '../../components/RecipeRowCard';
import { colors, spacing, fonts } from '../../lib/theme';

export default function IngredientDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();

  const { data, isLoading, error } = useQuery({
    queryKey: ['ingredient', id],
    queryFn: () => api.getIngredient(id),
  });

  return (
    <SafeAreaView style={styles.container} edges={['bottom']}>
      <Stack.Screen options={{ title: data?.ingredient.display_name ?? '' }} />
      {isLoading ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.accent} />
        </View>
      ) : error ? (
        <View style={styles.center}>
          <Text style={styles.emptyTitle}>Impossible de charger</Text>
          <Text style={styles.emptyText}>{(error as Error).message}</Text>
        </View>
      ) : (
        <FlatList
          data={data?.recipes ?? []}
          keyExtractor={(r) => r.id}
          contentContainerStyle={styles.listContent}
          ListHeaderComponent={
            <View style={styles.pageHeader}>
              <Text style={styles.pageTitle}>{data?.ingredient.display_name}</Text>
              <Text style={styles.subtitle}>
              {(data?.recipes.length ?? 0) > 1
                ? `${data?.recipes.length} recettes utilisent ${data?.ingredient.display_name.toLowerCase()}`
                : `1 recette utilise ${data?.ingredient.display_name.toLowerCase()}`}
              </Text>
            </View>
          }
          ListEmptyComponent={
            <View style={styles.center}>
              <Text style={styles.emptyTitle}>Aucune recette liée</Text>
            </View>
          }
          renderItem={({ item }) => (
            <RecipeCard recipe={item} onPress={() => router.push(`/recipe/${item.id}`)} />
          )}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
    gap: spacing.sm,
  },
  emptyTitle: { fontSize: 18, fontFamily: fonts.semibold, color: colors.text },
  emptyText: { fontFamily: fonts.regular, fontSize: 14, color: colors.textMuted, textAlign: 'center' },
  listContent: {
    padding: spacing.lg,
    gap: spacing.md,
    width: '100%',
    maxWidth: 720,
    alignSelf: 'center',
  },
  pageHeader: { gap: spacing.xs, marginBottom: spacing.xs },
  pageTitle: {
    fontFamily: fonts.display,
    fontSize: 30,
    letterSpacing: -0.5,
    color: colors.accent,
  },
  subtitle: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.textMuted,
    marginBottom: spacing.xs,
  },
});
