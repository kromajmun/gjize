import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import {
  ActivityIndicator,
  FlatList,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { api, MealType, RecipeSummary, statusMeta } from '../../lib/api';
import { PotIcon } from '../../components/Icons';
import { colors, radii, spacing, fonts, shadows } from '../../lib/theme';
import { formatDuration, totalMinutesOf } from '../../lib/recipes';

const MEAL_TYPE_LABEL: Record<MealType, string> = {
  plat: 'Plat',
  dessert: 'Dessert',
  sauce: 'Sauce',
  boisson: 'Boisson',
};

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

function RecipeCard({ recipe, onPress }: { recipe: RecipeSummary; onPress: () => void }) {
  const totalMinutes = totalMinutesOf(recipe);

  return (
    <Pressable
      style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
      onPress={onPress}
    >
      <View>
        {recipe.thumbnail_url ? (
          <Image source={{ uri: recipe.thumbnail_url }} style={styles.cardImage} />
        ) : (
          <View style={[styles.cardImage, styles.cardImagePlaceholder]}>
            <PotIcon color={colors.accent} size={36} strokeWidth={1.6} />
          </View>
        )}
        {recipe.status !== 'validated' && (
          <View
            style={[
              styles.cardStatusBadge,
              recipe.status === 'to_test'
                ? styles.cardStatusBadgeToTest
                : { backgroundColor: statusMeta(recipe.status).color },
            ]}
          >
            <Text
              style={[
                styles.cardStatusBadgeText,
                recipe.status === 'to_test' && { color: colors.text },
              ]}
            >
              {statusMeta(recipe.status).label.toUpperCase()}
            </Text>
          </View>
        )}
      </View>
      <View style={styles.cardBody}>
        <View style={styles.cardTopRow}>
          <Text style={styles.cardMealType}>{MEAL_TYPE_LABEL[recipe.meal_type]}</Text>
        </View>
        <Text style={styles.cardTitle} numberOfLines={2}>
          {recipe.title}
        </Text>
        <View style={styles.cardMeta}>
          <Text style={styles.cardMetaText}>{recipe.source_platform}</Text>
          {totalMinutes ? (
            <>
              <Text style={styles.cardMetaSep}>·</Text>
              <Text style={styles.cardMetaText}>{formatDuration(totalMinutes)}</Text>
            </>
          ) : null}
          {recipe.servings ? (
            <>
              <Text style={styles.cardMetaSep}>·</Text>
              <Text style={styles.cardMetaText}>{recipe.servings} pers.</Text>
            </>
          ) : null}
        </View>
      </View>
    </Pressable>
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
  card: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    padding: spacing.sm,
    ...shadows.soft,
  },
  cardPressed: { opacity: 0.7 },
  cardImage: {
    width: 96,
    height: 96,
    borderRadius: radii.md,
    backgroundColor: colors.accentMuted,
  },
  cardImagePlaceholder: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardImagePlaceholderText: { fontFamily: fonts.regular, fontSize: 32 },
  cardStatusBadge: {
    position: 'absolute',
    top: spacing.xs,
    left: spacing.xs,
    backgroundColor: colors.accent,
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderRadius: 7,
    transform: [{ rotate: '-4deg' }],
  },
  cardStatusBadgeToTest: { backgroundColor: colors.pop },
  cardStatusBadgeText: {
    color: colors.onAccent,
    fontSize: 10,
    fontFamily: fonts.bold,
    letterSpacing: 0.4,
  },
  cardBody: {
    flex: 1,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    justifyContent: 'space-between',
  },
  cardTopRow: {
    flexDirection: 'row',
    marginBottom: spacing.xs,
  },
  cardMealType: {
    fontSize: 11,
    fontFamily: fonts.semibold,
    color: colors.accent,
    backgroundColor: colors.accentMuted,
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderRadius: radii.pill,
    overflow: 'hidden',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  cardTitle: {
    fontSize: 17,
    lineHeight: 20,
    fontFamily: fonts.display,
    color: colors.text,
  },
  cardMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    marginTop: spacing.xs,
  },
  cardMetaText: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.textMuted,
  },
  cardMetaSep: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.textMuted,
  },
});
