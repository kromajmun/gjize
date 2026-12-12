import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { MealType, RecipeSummary, statusMeta } from '../lib/api';
import { PotIcon } from './Icons';
import { NutriScoreMini } from './NutritionCard';
import { colors, radii, spacing, fonts, shadows } from '../lib/theme';
import { formatDuration, totalMinutesOf } from '../lib/recipes';

const MEAL_TYPE_LABEL: Record<MealType, string> = {
  plat: 'Plat',
  dessert: 'Dessert',
  sauce: 'Sauce',
  boisson: 'Boisson',
};

/** Carte horizontale d'une recette (vignette + titre + méta), pour les listes d'ingrédient. */
export function RecipeCard({ recipe, onPress }: { recipe: RecipeSummary; onPress: () => void }) {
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
        {recipe.nutriscore_grade ? (
          <View style={styles.cardNutriscore}>
            <NutriScoreMini grade={recipe.nutriscore_grade} compact />
          </View>
        ) : null}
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
  cardNutriscore: {
    position: 'absolute',
    bottom: spacing.xs,
    left: spacing.xs,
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
