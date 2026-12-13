import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ActivityIndicator,
  useWindowDimensions,
  FlatList,
  Image,
  LayoutChangeEvent,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  ViewToken,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api, Recipe, RecipeSummary } from '../lib/api';
import { formatDuration, shuffle, totalMinutesOf } from '../lib/recipes';
import { ClockIcon, HeartIcon, PotIcon } from '../components/Icons';
import { colors, fonts, radii, shadows, spacing } from '../lib/theme';
import { SEASON_LABELS } from '../lib/seasons';
import { CatRain } from '../components/CatRain';

// Nombre de recettes ajoutées à chaque fois qu'on approche de la fin du paquet.
const REFILL_THRESHOLD = 3;
// Dimensions max de la carte de la modale (sur grand écran).
const CARD_MAX_WIDTH = 560;
const CARD_MAX_HEIGHT = 880;

/**
 * « On mange quoi ? » : une recette au hasard par page, plein écran, et on
 * swipe latéralement pour passer à la suivante. Le paquet est re-mélangé et
 * rallongé à l'infini (sans répéter deux fois la même recette d'affilée).
 */
export default function InspirationScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const listRef = useRef<FlatList<string>>(null);
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const [index, setIndex] = useState(0);
  const [deck, setDeck] = useState<string[]>([]);

  const { data, isLoading } = useQuery({
    queryKey: ['recipes'],
    queryFn: api.listRecipes,
  });

  const byId = useMemo(() => new Map((data ?? []).map((r) => [r.id, r])), [data]);

  // On pioche dans les plats (pas les sauces/boissons), hors recettes recalées.
  // Repli sur tout le reste si aucun plat n'est classé.
  const pool = useMemo(() => {
    const ok = (data ?? []).filter((r) => r.status !== 'rejected');
    const plats = ok.filter((r) => r.meal_type === 'plat');
    return (plats.length > 0 ? plats : ok).map((r) => r.id);
  }, [data]);

  const refill = useCallback(
    (current: string[]) => {
      if (pool.length === 0) return current;
      let next = shuffle(pool);
      // Évite deux fois la même recette à la jonction de deux paquets.
      if (next.length > 1 && next[0] === current[current.length - 1]) {
        next = [...next.slice(1), next[0]];
      }
      return [...current, ...next];
    },
    [pool],
  );

  // Le paquet n'est créé qu'une fois : un rafraîchissement de la liste (ex.
  // après un ♥) ne doit pas re-mélanger sous le doigt.
  useEffect(() => {
    if (deck.length === 0 && pool.length > 0) setDeck(refill([]));
  }, [pool, deck.length, refill]);

  useEffect(() => {
    if (deck.length > 0 && index >= deck.length - REFILL_THRESHOLD) setDeck((d) => refill(d));
  }, [index, deck.length, refill]);

  const onViewableItemsChanged = useRef(({ viewableItems }: { viewableItems: ViewToken[] }) => {
    const first = viewableItems[0];
    if (first?.index != null) setIndex(first.index);
  }).current;

  const favoriteMutation = useMutation({
    mutationFn: ({ id, value }: { id: string; value: boolean }) => api.updateRecipe(id, { is_favorite: value }),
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

  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (!size || size.width !== width || size.height !== height) setSize({ width, height });
  };

  const goNext = () => listRef.current?.scrollToIndex({ index: index + 1, animated: true });
  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));

  const window = useWindowDimensions();
  const cardStyle = {
    width: Math.min(window.width - spacing.lg * 2, CARD_MAX_WIDTH),
    height: Math.min(window.height - insets.top - insets.bottom - spacing.xxl * 2.5, CARD_MAX_HEIGHT),
  };

  return (
    <View style={[styles.overlay, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
      {/* Toucher le fond sombre ferme la modale */}
      <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityLabel="Fermer" />
      <CatRain />

      <View style={[styles.card, cardStyle]} onLayout={onLayout}>
        {isLoading || !size ? (
          <ActivityIndicator style={StyleSheet.absoluteFill} color={colors.accent} />
        ) : deck.length === 0 ? (
          <View style={[StyleSheet.absoluteFill, styles.center]}>
            <Text style={styles.emptyText}>Aucune recette à proposer pour l'instant.</Text>
          </View>
        ) : (
          <FlatList
            ref={listRef}
            data={deck}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            keyExtractor={(id, i) => `${i}-${id}`}
            getItemLayout={(_, i) => ({
              length: size.width,
              offset: size.width * i,
              index: i,
            })}
            onViewableItemsChanged={onViewableItemsChanged}
            viewabilityConfig={{ itemVisiblePercentThreshold: 60 }}
            windowSize={3}
            initialNumToRender={2}
            renderItem={({ item, index: i }) => {
              const recipe = byId.get(item);
              if (!recipe) return <View style={{ width: size.width }} />;
              return (
                <InspirationPage
                  recipe={recipe}
                  width={size.width}
                  height={size.height}
                  topInset={0}
                  bottomInset={0}
                  // Ne charge le détail (ingrédients) que de la page visible et de ses voisines.
                  active={Math.abs(i - index) <= 1}
                  onOpen={() => router.push(`/recipe/${recipe.id}`)}
                  onToggleFavorite={() =>
                    favoriteMutation.mutate({
                      id: recipe.id,
                      value: !recipe.is_favorite,
                    })
                  }
                  onNext={goNext}
                />
              );
            }}
          />
        )}

        {/* Bouton fermer, au-dessus de la photo */}
        <Pressable
          onPress={close}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="Fermer"
          style={[styles.close, { top: spacing.md }]}
        >
          <Text style={styles.closeText}>✕</Text>
        </Pressable>
      </View>

      <Text style={styles.hint} pointerEvents="none">
        Swipe pour découvrir d'autres idées →
      </Text>
    </View>
  );
}

function InspirationPage({
  recipe,
  width,
  height,
  topInset,
  bottomInset,
  active,
  onOpen,
  onToggleFavorite,
  onNext,
}: {
  recipe: RecipeSummary;
  width: number;
  height: number;
  topInset: number;
  bottomInset: number;
  active: boolean;
  onOpen: () => void;
  onToggleFavorite: () => void;
  onNext: () => void;
}) {
  const { data: detail } = useQuery({
    queryKey: ['recipe', recipe.id],
    queryFn: () => api.getRecipe(recipe.id),
    enabled: active,
  });
  const ingredients = detail ? ingredientLabels(detail) : null;
  const minutes = totalMinutesOf(recipe);
  const imageHeight = Math.round(height * 0.42);

  return (
    <View style={{ width, height }}>
      {/* La photo et le titre ouvrent aussi la recette */}
      <Pressable onPress={onOpen} accessibilityRole="link" accessibilityLabel={`Voir la recette ${recipe.title}`}>
        {recipe.thumbnail_url ? (
          <Image source={{ uri: recipe.thumbnail_url }} style={[styles.image, { height: imageHeight }]} />
        ) : (
          <View style={[styles.image, styles.center, { height: imageHeight, paddingTop: topInset }]}>
            <PotIcon color={colors.accent} size={72} strokeWidth={1.4} />
          </View>
        )}
      </Pressable>

      <View style={[styles.sheet, { paddingBottom: bottomInset + spacing.lg }]}>
        <Pressable onPress={onOpen}>
          <Text style={styles.title} numberOfLines={3}>
            {recipe.title}
          </Text>
        </Pressable>
        <View style={styles.metaRow}>
          {minutes ? (
            <View style={styles.metaItem}>
              <ClockIcon color={colors.textMuted} size={15} />
              <Text style={styles.metaText}>{formatDuration(minutes)}</Text>
            </View>
          ) : null}
          {recipe.servings ? <Text style={styles.metaText}>{recipe.servings} pers.</Text> : null}
          {ingredients ? <Text style={styles.metaText}>{ingredients.length} ingrédients</Text> : null}
        </View>

        {/* Saisons : une seule pastille « Toute l'année » quand les 4 y sont */}
        {recipe.seasons && recipe.seasons.length > 0 ? (
          <View style={styles.seasonRow}>
            {recipe.seasons.length === 4 ? (
              <View style={[styles.seasonChip, { backgroundColor: colors.successMuted }]}>
                <Text style={[styles.seasonText, { color: colors.success }]}>🗓️ Toute l'année</Text>
              </View>
            ) : (
              (['printemps', 'ete', 'automne', 'hiver'] as const)
                .filter((s) => recipe.seasons!.includes(s))
                .map((s) => (
                  <View key={s} style={[styles.seasonChip, { backgroundColor: SEASON_LABELS[s].bg }]}>
                    <Text style={[styles.seasonText, { color: SEASON_LABELS[s].color }]}>
                      {SEASON_LABELS[s].emoji} {SEASON_LABELS[s].label}
                    </Text>
                  </View>
                ))
            )}
          </View>
        ) : null}

        <Text style={styles.sectionLabel}>Il te faut</Text>
        <ScrollView style={styles.ingredientsBox} contentContainerStyle={styles.ingredients} nestedScrollEnabled>
          {ingredients === null ? (
            <ActivityIndicator color={colors.accent} />
          ) : ingredients.length === 0 ? (
            <Text style={styles.metaText}>Ingrédients non renseignés</Text>
          ) : (
            ingredients.map((ing, i) => (
              <View key={i} style={styles.chip}>
                <Text style={styles.chipName}>{ing.name}</Text>
                {ing.quantity ? <Text style={styles.chipQty}>{ing.quantity}</Text> : null}
              </View>
            ))
          )}
        </ScrollView>

        <View style={styles.actions}>
          <Pressable
            onPress={onToggleFavorite}
            accessibilityRole="button"
            accessibilityLabel={recipe.is_favorite ? 'Retirer des favoris' : 'Ajouter aux favoris'}
            style={({ pressed }) => [styles.roundButton, pressed && styles.pressed]}
          >
            <HeartIcon color={colors.accent} filled={recipe.is_favorite} size={22} />
          </Pressable>
          <Pressable
            onPress={onOpen}
            accessibilityRole="button"
            style={({ pressed }) => [styles.primary, pressed && styles.primaryPressed]}
          >
            <Text style={styles.primaryText}>Voir la recette</Text>
          </Pressable>
          <Pressable
            onPress={onNext}
            accessibilityRole="button"
            accessibilityLabel="Recette suivante"
            style={({ pressed }) => [styles.roundButton, pressed && styles.pressed]}
          >
            <Text style={styles.nextText}>→</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

/** Ingrédients à afficher : catalogue normalisé si dispo, sinon le jsonb brut. */
function ingredientLabels(recipe: Recipe): { name: string; quantity: string | null }[] {
  const fmt = (q: number | null | undefined, unit: string | null | undefined) =>
    q != null ? `${q}${unit ? ` ${unit}` : ''}` : unit || null;
  if (recipe.recipe_ingredients && recipe.recipe_ingredients.length > 0) {
    return [...recipe.recipe_ingredients]
      .sort((a, b) => a.position - b.position)
      .map((l) => ({
        name: l.raw_name ?? l.ingredients.display_name,
        quantity: fmt(l.quantity, l.unit),
      }));
  }
  return recipe.ingredients.map((i) => ({
    name: i.name,
    quantity: fmt(i.quantity, i.unit),
  }));
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.md,
    // Plus sombre que colors.overlay : on doit bien sentir la modale.
    backgroundColor: 'rgba(59, 10, 24, 0.7)',
  },
  card: {
    borderRadius: radii.lg,
    overflow: 'hidden',
    backgroundColor: colors.bg,
    boxShadow: `0px 6px 0px ${colors.text}`,
  },
  hint: {
    fontFamily: fonts.semibold,
    fontSize: 14,
    color: colors.onAccent,
    opacity: 0.9,
  },
  center: { alignItems: 'center', justifyContent: 'center' },
  emptyText: { fontFamily: fonts.medium, color: colors.textMuted },
  close: {
    position: 'absolute',
    left: spacing.lg,
    width: 40,
    height: 40,
    borderRadius: radii.sm + 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.92)',
  },
  closeText: { fontSize: 18, color: colors.text, fontFamily: fonts.bold },

  image: { width: '100%', backgroundColor: colors.accentMuted },
  // Feuille crème qui remonte légèrement sur la photo.
  sheet: {
    flex: 1,
    marginTop: -radii.lg,
    borderTopLeftRadius: radii.lg,
    borderTopRightRadius: radii.lg,
    backgroundColor: colors.bg,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.xl,
  },
  title: {
    fontFamily: fonts.display,
    fontSize: 28,
    lineHeight: 32,
    letterSpacing: -0.5,
    color: colors.text,
  },
  seasonRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs + 2, marginTop: spacing.sm },
  seasonChip: { paddingHorizontal: spacing.sm + 2, paddingVertical: 3, borderRadius: radii.tag },
  seasonText: { fontFamily: fonts.semibold, fontSize: 12 },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginTop: spacing.sm,
  },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  metaText: { fontFamily: fonts.medium, fontSize: 14, color: colors.textMuted },
  sectionLabel: {
    marginTop: spacing.lg,
    marginBottom: spacing.sm,
    fontFamily: fonts.bold,
    fontSize: 12,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    color: colors.accent,
  },
  ingredientsBox: { flex: 1 },
  ingredients: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chip: {
    maxWidth: '100%',
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 6,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: radii.chip,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipName: {
    flexShrink: 1,
    fontFamily: fonts.semibold,
    fontSize: 14,
    color: colors.text,
  },
  chipQty: { fontFamily: fonts.regular, fontSize: 12, color: colors.textMuted },

  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginTop: spacing.lg,
  },
  roundButton: {
    width: 52,
    height: 52,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  nextText: { fontFamily: fonts.display, fontSize: 22, color: colors.accent },
  pressed: { transform: [{ scale: 0.92 }] },
  primary: {
    flex: 1,
    height: 52,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.accent,
    ...shadows.button,
  },
  primaryPressed: {
    transform: [{ translateY: 3 }],
    boxShadow: `0px 1px 0px ${colors.text}`,
  },
  primaryText: { fontFamily: fonts.bold, fontSize: 16, color: colors.onAccent },
});
