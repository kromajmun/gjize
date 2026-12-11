import { useLocalSearchParams, Stack, useRouter } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  api,
  DIETS,
  Ingredient,
  MealType,
  NUTRITIONS,
  Recipe,
  RecipeIngredientLink,
  RecipePatch,
  RECIPE_STATUSES,
  RecipeStatus,
  SEASONS,
} from '../../lib/api';
import { CalendarIcon, HeartIcon } from '../../components/Icons';
import { colors, radii, spacing, fonts, shadows } from '../../lib/theme';
import { PlanRecipeModal } from '../../components/PlanRecipeModal';

const MEAL_TYPE_LABEL: Record<MealType, string> = {
  plat: 'Plat',
  dessert: 'Dessert',
  sauce: 'Sauce',
  boisson: 'Boisson',
};

export default function RecipeScreen() {
  const params = useLocalSearchParams<{
    id: string;
    fidelity?: 'high' | 'medium' | 'low';
    fidelity_comment?: string;
  }>();
  const { id } = params;
  const router = useRouter();
  const queryClient = useQueryClient();
  // Bandeau de fidélité affiché uniquement quand on arrive depuis l'import
  // (les params ne sont jamais récupérés depuis la liste). Dismissable.
  const [planOpen, setPlanOpen] = useState(false);
  const [showFidelity, setShowFidelity] = useState(
    Boolean(params.fidelity && params.fidelity_comment),
  );

  const { data: recipe, isLoading, error } = useQuery({
    queryKey: ['recipe', id],
    queryFn: () => api.getRecipe(id),
  });

  const deleteMutation = useMutation({
    mutationFn: () => api.deleteRecipe(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['recipes'] });
      router.back();
    },
  });

  const statusMutation = useMutation({
    mutationFn: (next: RecipeStatus) => api.updateRecipe(id, { status: next }),
    onMutate: async (next) => {
      // Optimistic update : on bascule l'UI immédiatement, le rollback gérera l'échec.
      await queryClient.cancelQueries({ queryKey: ['recipe', id] });
      const previous = queryClient.getQueryData<Recipe>(['recipe', id]);
      if (previous) {
        queryClient.setQueryData<Recipe>(['recipe', id], { ...previous, status: next });
      }
      return { previous };
    },
    onError: (_err, _next, ctx) => {
      if (ctx?.previous) queryClient.setQueryData(['recipe', id], ctx.previous);
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['recipes'] });
      queryClient.invalidateQueries({ queryKey: ['recipe', id] });
    },
  });

  // Saisons / régimes / profil : même principe optimiste que le statut.
  const tagsMutation = useMutation({
    mutationFn: (patch: RecipePatch) => api.updateRecipe(id, patch),
    onMutate: async (patch) => {
      await queryClient.cancelQueries({ queryKey: ['recipe', id] });
      const previous = queryClient.getQueryData<Recipe>(['recipe', id]);
      if (previous) {
        queryClient.setQueryData<Recipe>(['recipe', id], { ...previous, ...patch } as Recipe);
      }
      return { previous };
    },
    onError: (_err, _patch, ctx) => {
      if (ctx?.previous) queryClient.setQueryData(['recipe', id], ctx.previous);
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['recipes'] });
      queryClient.invalidateQueries({ queryKey: ['recipe', id] });
    },
  });

  const confirmDelete = () => {
    if (Platform.OS === 'web') {
      if (window.confirm('Supprimer cette recette ?')) deleteMutation.mutate();
      return;
    }
    Alert.alert('Supprimer', 'Supprimer cette recette ?', [
      { text: 'Annuler', style: 'cancel' },
      { text: 'Supprimer', style: 'destructive', onPress: () => deleteMutation.mutate() },
    ]);
  };

  if (isLoading) {
    return (
      <SafeAreaView style={styles.center}>
        <ActivityIndicator color={colors.accent} />
      </SafeAreaView>
    );
  }

  if (error || !recipe) {
    return (
      <SafeAreaView style={styles.center}>
        <Text style={styles.errorTitle}>Recette introuvable</Text>
        <Text style={styles.errorText}>
          {(error as Error)?.message ?? 'Cette recette a peut-être été supprimée.'}
        </Text>
      </SafeAreaView>
    );
  }

  const totalMinutes =
    (recipe.prep_time_minutes ?? 0) + (recipe.cook_time_minutes ?? 0) || null;

  return (
    <SafeAreaView style={styles.container} edges={['bottom']}>
      <Stack.Screen
        options={{
          headerRight: () => (
            <Pressable onPress={confirmDelete} hitSlop={12} style={({ pressed }) => pressed && { opacity: 0.6 }}>
              <Text style={styles.deleteHeader}>Supprimer</Text>
            </Pressable>
          ),
        }}
      />
      <ScrollView contentContainerStyle={styles.content}>
        {recipe.thumbnail_url && (
          <Image source={{ uri: recipe.thumbnail_url }} style={styles.hero} />
        )}

        <View style={styles.body}>
          {showFidelity && params.fidelity && params.fidelity_comment && (
            <FidelityBanner
              level={params.fidelity}
              comment={params.fidelity_comment}
              onDismiss={() => setShowFidelity(false)}
            />
          )}
          <Text style={styles.eyebrow}>{MEAL_TYPE_LABEL[recipe.meal_type]}</Text>
          <View style={styles.titleRow}>
            <Text style={[styles.title, styles.titleText]}>{recipe.title}</Text>
            <Pressable
              onPress={() => tagsMutation.mutate({ is_favorite: !recipe.is_favorite })}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel={recipe.is_favorite ? 'Retirer des favoris' : 'Ajouter aux favoris'}
              accessibilityState={{ selected: recipe.is_favorite }}
              style={({ pressed }) => [
                styles.favoriteButton,
                recipe.is_favorite && styles.favoriteButtonActive,
                pressed && { opacity: 0.7, transform: [{ scale: 0.92 }] },
              ]}
            >
              <HeartIcon color={recipe.is_favorite ? colors.onAccent : colors.accent} filled={recipe.is_favorite} size={22} />
            </Pressable>
          </View>

          <View style={styles.metaRow}>
            <Pressable onPress={() => Linking.openURL(recipe.source_url)}>
              <Text style={styles.sourceLink}>Voir la source ↗</Text>
            </Pressable>
          </View>

          <View style={styles.statusRow}>
            {RECIPE_STATUSES.filter((opt) => !opt.auto || opt.value === recipe.status).map((opt) => {
              const active = opt.value === recipe.status;
              return (
                <Pressable
                  key={opt.value}
                  onPress={() => statusMutation.mutate(opt.value)}
                  disabled={active || opt.auto || statusMutation.isPending}
                  style={({ pressed }) => [
                    styles.statusChip,
                    active && { backgroundColor: opt.color, borderColor: opt.color },
                    pressed && { opacity: 0.7 },
                  ]}
                >
                  <Text style={[styles.statusChipText, active && styles.statusChipTextActive]}>
                    {active ? '✓ ' : ''}
                    {opt.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Pressable
            onPress={() => setPlanOpen(true)}
            style={({ pressed }) => [styles.planButton, pressed && { opacity: 0.85 }]}
          >
            <CalendarIcon color={colors.onAccent} size={20} />
            <Text style={styles.planButtonText}>Planifier cette recette</Text>
          </Pressable>

          {(totalMinutes || recipe.servings) && (
            <View style={styles.statsRow}>
              {recipe.prep_time_minutes ? (
                <Stat label="Préparation" value={`${recipe.prep_time_minutes} min`} />
              ) : null}
              {recipe.cook_time_minutes ? (
                <Stat label="Cuisson" value={`${recipe.cook_time_minutes} min`} />
              ) : null}
              {recipe.servings ? <Stat label="Portions" value={String(recipe.servings)} /> : null}
            </View>
          )}

          <Section title="Classement">
            {recipe.nutrition === null && (
              <Text style={styles.tagsHint}>
                Pas encore classée : choisis ci-dessous pour la retrouver avec les filtres.
              </Text>
            )}
            <TagRow label="Saison">
              {SEASONS.map((o) => {
                const active = recipe.seasons?.includes(o.value) ?? false;
                return (
                  <TagChip
                    key={o.value}
                    label={o.label}
                    active={active}
                    onPress={() =>
                      tagsMutation.mutate({
                        seasons: active
                          ? (recipe.seasons ?? []).filter((s) => s !== o.value)
                          : [...(recipe.seasons ?? []), o.value],
                      })
                    }
                  />
                );
              })}
            </TagRow>
            <TagRow label="Régime">
              {DIETS.map((o) => {
                const active = recipe.diets?.includes(o.value) ?? false;
                return (
                  <TagChip
                    key={o.value}
                    label={o.label}
                    active={active}
                    onPress={() =>
                      tagsMutation.mutate({
                        diets: active
                          ? (recipe.diets ?? []).filter((d) => d !== o.value)
                          : [...(recipe.diets ?? []), o.value],
                      })
                    }
                  />
                );
              })}
            </TagRow>
            <TagRow label="Profil">
              {NUTRITIONS.map((o) => {
                const active = recipe.nutrition === o.value;
                return (
                  <TagChip
                    key={o.value}
                    label={o.label}
                    active={active}
                    onPress={() => tagsMutation.mutate({ nutrition: active ? null : o.value })}
                  />
                );
              })}
            </TagRow>
          </Section>

          <Section title="Ingrédients">
            {recipe.recipe_ingredients && recipe.recipe_ingredients.length > 0
              ? recipe.recipe_ingredients.map((link) => (
                  <LinkedIngredientRow
                    key={link.id}
                    link={link}
                    onPress={() => router.push(`/ingredients/${link.ingredient_id}`)}
                  />
                ))
              : recipe.ingredients.map((ing, i) => (
                  <IngredientRow key={`${ing.name}-${i}`} ingredient={ing} />
                ))}
          </Section>

          <Section title="Étapes">
            {recipe.steps.length === 0 ? (
              // Import sans audio dont la source ne décrivait aucune préparation :
              // on préfère l'assumer plutôt que de laisser Claude deviner les étapes.
              <Text style={styles.stepsEmpty}>
                La source ne détaillait aucune étape de préparation.
              </Text>
            ) : (
              recipe.steps.map((step, i) => (
                <View key={i} style={styles.stepRow}>
                  <Text style={styles.stepNumber}>{i + 1}</Text>
                  <Text style={styles.stepText}>{step}</Text>
                </View>
              ))
            )}
          </Section>
        </View>
      </ScrollView>
      <PlanRecipeModal
        visible={planOpen}
        recipeId={recipe.id}
        recipeTitle={recipe.title}
        onClose={() => setPlanOpen(false)}
      />
    </SafeAreaView>
  );
}

function TagRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={styles.tagRow}>
      <Text style={styles.tagRowLabel}>{label}</Text>
      <View style={styles.tagRowChips}>{children}</View>
    </View>
  );
}

function TagChip({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.tagChip, active && styles.tagChipActive, pressed && { opacity: 0.7 }]}
    >
      <Text style={[styles.tagChipText, active && styles.tagChipTextActive]}>{label}</Text>
    </Pressable>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      <View style={styles.sectionBody}>{children}</View>
    </View>
  );
}

function IngredientRow({ ingredient }: { ingredient: Ingredient }) {
  const qty =
    ingredient.quantity != null
      ? `${ingredient.quantity}${ingredient.unit ? ` ${ingredient.unit}` : ''}`
      : ingredient.unit ?? '';
  return (
    <View style={styles.ingredientRow}>
      <Text style={styles.ingredientName}>{ingredient.name}</Text>
      {qty ? <Text style={styles.ingredientQty}>{qty}</Text> : null}
    </View>
  );
}

function LinkedIngredientRow({
  link,
  onPress,
}: {
  link: RecipeIngredientLink;
  onPress: () => void;
}) {
  const display = link.raw_name ?? link.ingredients.display_name;
  const qty =
    link.quantity != null
      ? `${link.quantity}${link.unit ? ` ${link.unit}` : ''}`
      : link.unit ?? '';
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.ingredientRow, pressed && { opacity: 0.6 }]}
    >
      <Text style={[styles.ingredientName, styles.ingredientNameLinked]}>{display}</Text>
      {qty ? <Text style={styles.ingredientQty}>{qty}</Text> : null}
    </Pressable>
  );
}

const FIDELITY_CONFIG: Record<
  'high' | 'medium' | 'low',
  { label: string; color: string; bg: string }
> = {
  high: { label: '✓ Extraction fidèle', color: colors.success, bg: colors.successMuted },
  medium: { label: '◐ Extraction partielle', color: colors.accent, bg: colors.accentMuted },
  low: { label: '! Extraction incertaine', color: colors.danger, bg: colors.dangerMuted },
};

function FidelityBanner({
  level,
  comment,
  onDismiss,
}: {
  level: 'high' | 'medium' | 'low';
  comment: string;
  onDismiss: () => void;
}) {
  const cfg = FIDELITY_CONFIG[level];
  return (
    <View style={[styles.fidelity, { borderLeftColor: cfg.color, backgroundColor: cfg.bg }]}>
      <View style={styles.fidelityHeader}>
        <Text style={[styles.fidelityLabel, { color: cfg.color }]}>{cfg.label}</Text>
        <Pressable onPress={onDismiss} hitSlop={12}>
          <Text style={styles.fidelityClose}>✕</Text>
        </Pressable>
      </View>
      <Text style={styles.fidelityComment}>{comment}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  planButton: {
    flexDirection: 'row',
    gap: spacing.sm,
    justifyContent: 'center',
    backgroundColor: colors.accent,
    borderRadius: radii.pill,
    paddingVertical: 16,
    alignItems: 'center',
    ...shadows.button,
  },
  planButtonText: { color: colors.onAccent, fontSize: 16, fontFamily: fonts.bold },
  container: { flex: 1, backgroundColor: colors.bg },
  center: {
    flex: 1,
    backgroundColor: colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
    gap: spacing.sm,
  },
  errorTitle: { fontSize: 18, fontFamily: fonts.semibold, color: colors.text },
  errorText: { fontFamily: fonts.regular, fontSize: 14, color: colors.textMuted, textAlign: 'center' },
  content: {
    paddingBottom: spacing.xxl,
    width: '100%',
    maxWidth: 720,
    alignSelf: 'center',
  },
  hero: {
    width: '100%',
    aspectRatio: 16 / 9,
    backgroundColor: colors.accentMuted,
    borderBottomLeftRadius: 32,
    borderBottomRightRadius: 32,
  },
  body: { padding: spacing.lg, gap: spacing.lg },
  eyebrow: {
    alignSelf: 'flex-start',
    fontSize: 11,
    fontFamily: fonts.bold,
    color: colors.text,
    backgroundColor: colors.pop,
    borderRadius: 7,
    overflow: 'hidden',
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    transform: [{ rotate: '-3deg' }],
    marginBottom: -spacing.sm,
  },
  title: {
    fontSize: 32,
    fontFamily: fonts.display,
    color: colors.accent,
    lineHeight: 35,
    letterSpacing: -0.6,
  },
  titleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
  titleText: { flex: 1 },
  favoriteButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.border,
  },
  favoriteButtonActive: { backgroundColor: colors.accent, borderColor: colors.accent },
  metaRow: { marginTop: -spacing.sm },
  sourceLink: { color: colors.accent, fontSize: 14, fontFamily: fonts.semibold, textDecorationLine: 'underline' },
  statusRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  statusChip: {
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.border,
    paddingHorizontal: spacing.lg,
    paddingVertical: 9,
    borderRadius: radii.pill,
  },
  statusChipText: {
    color: colors.text,
    fontSize: 13,
    fontFamily: fonts.semibold,
  },
  statusChipTextActive: {
    color: colors.onAccent,
  },
  statsRow: {
    flexDirection: 'row',
    gap: spacing.md,
    flexWrap: 'wrap',
  },
  stat: {
    backgroundColor: colors.surface,
    borderRadius: radii.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    minWidth: 96,
    ...shadows.soft,
  },
  statValue: { fontSize: 22, fontFamily: fonts.display, color: colors.accent },
  statLabel: { fontFamily: fonts.regular, fontSize: 11, color: colors.textMuted, marginTop: 2 },
  section: { gap: spacing.sm },
  tagsHint: { fontFamily: fonts.regular, fontSize: 13, color: colors.textMuted, fontStyle: 'italic' },
  tagRow: { gap: 6, marginBottom: spacing.xs },
  tagRowLabel: {
    fontFamily: fonts.semibold,
    fontSize: 11,
    color: colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  tagRowChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  tagChip: {
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: radii.pill,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  tagChipActive: { backgroundColor: colors.accentMuted, borderColor: colors.accent },
  tagChipText: { fontFamily: fonts.medium, fontSize: 13, color: colors.textMuted },
  tagChipTextActive: { fontFamily: fonts.semibold, color: colors.accent },
  sectionTitle: {
    fontSize: 22,
    fontFamily: fonts.display,
    color: colors.text,
    marginBottom: spacing.xs,
  },
  sectionBody: { gap: spacing.sm },
  ingredientRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    gap: spacing.md,
  },
  ingredientName: { flex: 1, fontFamily: fonts.regular, fontSize: 15, color: colors.text },
  ingredientNameLinked: { color: colors.accent, fontFamily: fonts.medium },
  ingredientQty: { fontSize: 14, color: colors.textMuted, fontFamily: fonts.medium },
  stepRow: {
    flexDirection: 'row',
    gap: spacing.md,
    paddingVertical: spacing.sm,
  },
  stepNumber: {
    width: 30,
    height: 30,
    borderRadius: 15,
    overflow: 'hidden',
    backgroundColor: colors.accentMuted,
    color: colors.accent,
    fontFamily: fonts.display,
    fontSize: 15,
    textAlign: 'center',
    lineHeight: 30,
  },
  stepText: { flex: 1, fontFamily: fonts.regular, fontSize: 15, color: colors.text, lineHeight: 22 },
  stepsEmpty: { fontFamily: fonts.regular, fontSize: 15, color: colors.textMuted, lineHeight: 22, fontStyle: 'italic' },
  deleteHeader: { color: colors.danger, fontSize: 15, fontFamily: fonts.medium, marginRight: 12 },
  fidelity: {
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    borderRadius: radii.md,
    gap: spacing.xs,
  },
  fidelityHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  fidelityLabel: {
    fontSize: 11,
    fontFamily: fonts.bold,
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  fidelityClose: {
    fontFamily: fonts.regular,
    fontSize: 16,
    color: colors.textMuted,
    paddingHorizontal: spacing.xs,
  },
  fidelityComment: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.text,
    lineHeight: 18,
  },
});
