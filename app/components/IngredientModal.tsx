import { useEffect, useMemo, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  ActivityIndicator,
  Animated,
  Easing,
  FlatList,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { api, groupedMembers, IngredientSummary } from '../lib/api';
import { getIngredientEmojis } from '../lib/ingredientEmoji';
import { colors, radii, spacing, fonts, shadows } from '../lib/theme';
import { RecipeCard } from './RecipeRowCard';
import { SeasonTags } from './SeasonTags';

const DROP_COUNT = 28;
const USE_NATIVE_DRIVER = Platform.OS !== 'web';

/**
 * Grande modale d'un ingrédient : les recettes qui l'utilisent, avec en fond
 * une pluie de l'emoji de l'ingrédient.
 */
export function IngredientModal({
  ingredient,
  onClose,
  onOpenRecipe,
}: {
  ingredient: IngredientSummary | null;
  onClose: () => void;
  onOpenRecipe: (recipeId: string) => void;
}) {
  const { width, height } = useWindowDimensions();
  const id = ingredient?.id;

  const { data, isLoading, error } = useQuery({
    queryKey: ['ingredient', id],
    queryFn: () => api.getIngredient(id!),
    enabled: !!id,
  });

  const name = ingredient?.display_name ?? '';
  const emojis = useMemo(() => getIngredientEmojis(ingredient?.canonical_name || name), [ingredient, name]);
  const recipes = data?.recipes ?? [];

  return (
    <Modal visible={!!ingredient} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        {ingredient ? (
          <EmojiRain key={ingredient.id} emojis={emojis} width={width} height={height} />
        ) : null}
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Fermer" />

        <View style={[styles.sheet, { maxHeight: height * 0.86 }]}>
          <View style={styles.header}>
            <Text style={styles.headerEmoji}>{emojis[0]}</Text>
            <View style={styles.headerText}>
              <Text style={styles.title} numberOfLines={2}>
                {name}
              </Text>
              <View style={styles.metaRow}>
                <Text style={styles.subtitle}>
                  {data
                    ? `${recipes.length} ${recipes.length > 1 ? 'recettes' : 'recette'}`
                    : `${ingredient?.recipe_count ?? 0} ${(ingredient?.recipe_count ?? 0) > 1 ? 'recettes' : 'recette'}`}
                </Text>
                {ingredient ? <SeasonTags name={ingredient.canonical_name || name} /> : null}
              </View>
              {ingredient && groupedMembers(ingredient) ? (
                <Text style={styles.members}>{groupedMembers(ingredient)!.join(' · ')}</Text>
              ) : null}
            </View>
            <Pressable
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Fermer"
              style={({ pressed }) => [styles.close, pressed && { opacity: 0.6 }]}
            >
              <Text style={styles.closeText}>✕</Text>
            </Pressable>
          </View>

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
              data={recipes}
              keyExtractor={(r) => r.id}
              initialNumToRender={Math.max(recipes.length, 10)}
              contentContainerStyle={styles.list}
              ListEmptyComponent={
                <View style={styles.center}>
                  <Text style={styles.emptyTitle}>Aucune recette liée</Text>
                </View>
              }
              renderItem={({ item }) => (
                <RecipeCard recipe={item} onPress={() => onOpenRecipe(item.id)} />
              )}
            />
          )}
        </View>
      </View>
    </Modal>
  );
}

/** Emojis qui tombent en boucle sur toute la hauteur de l'écran. */
function EmojiRain({ emojis, width, height }: { emojis: string[]; width: number; height: number }) {
  const drops = useMemo(
    () =>
      Array.from({ length: DROP_COUNT }, (_, i) => ({
        emoji: emojis[i % emojis.length],
        // Répartition régulière + un peu de hasard pour éviter les colonnes.
        left: ((i + Math.random()) / DROP_COUNT) * width - 16,
        size: 22 + Math.random() * 22,
        duration: 4200 + Math.random() * 3800,
        delay: Math.random() * 4000,
        spin: (Math.random() - 0.5) * 120,
      })),
    [emojis, width],
  );

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {drops.map((d, i) => (
        <Drop key={i} {...d} height={height} />
      ))}
    </View>
  );
}

function Drop({
  emoji,
  left,
  size,
  duration,
  delay,
  spin,
  height,
}: {
  emoji: string;
  left: number;
  size: number;
  duration: number;
  delay: number;
  spin: number;
  height: number;
}) {
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.timing(progress, {
        toValue: 1,
        duration,
        easing: Easing.linear,
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
    );
    const timer = setTimeout(() => loop.start(), delay);
    return () => {
      clearTimeout(timer);
      loop.stop();
    };
  }, [progress, duration, delay]);

  const translateY = progress.interpolate({ inputRange: [0, 1], outputRange: [-size * 2, height + size] });
  const rotate = progress.interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${spin}deg`] });

  return (
    <Animated.Text
      style={[
        styles.drop,
        { left, fontSize: size, lineHeight: size * 1.2, transform: [{ translateY }, { rotate }] },
      ]}
    >
      {emoji}
    </Animated.Text>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: colors.overlay,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
    overflow: 'hidden',
  },
  drop: {
    position: 'absolute',
    top: 0,
  },
  sheet: {
    width: '100%',
    maxWidth: 720,
    backgroundColor: colors.bg,
    borderRadius: radii.lg,
    overflow: 'hidden',
    ...shadows.button,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.lg,
    paddingBottom: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    backgroundColor: colors.surface,
  },
  headerEmoji: { fontSize: 44, lineHeight: 52 },
  headerText: { flex: 1, gap: spacing.xs },
  title: {
    fontFamily: fonts.display,
    fontSize: 28,
    letterSpacing: -0.5,
    color: colors.accent,
  },
  members: { fontFamily: fonts.regular, fontSize: 12, color: colors.textMuted },
  metaRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.xs + 2 },
  subtitle: { fontFamily: fonts.medium, fontSize: 13, color: colors.textMuted, marginRight: spacing.xs },
  close: {
    width: 36,
    height: 36,
    borderRadius: radii.sm,
    backgroundColor: colors.accentMuted,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'flex-start',
  },
  closeText: { fontFamily: fonts.bold, fontSize: 16, color: colors.accent },
  list: { padding: spacing.lg, gap: spacing.md },
  center: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
    gap: spacing.sm,
    minHeight: 200,
  },
  emptyTitle: { fontSize: 16, fontFamily: fonts.semibold, color: colors.text, textAlign: 'center' },
  emptyText: { fontFamily: fonts.regular, fontSize: 14, color: colors.textMuted, textAlign: 'center' },
});
