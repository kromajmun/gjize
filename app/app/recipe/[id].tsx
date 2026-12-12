import { useLocalSearchParams, Stack, useRouter } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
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
  Diet,
  DIETS,
  Ingredient,
  MealType,
  Nutrition,
  NUTRITIONS,
  Recipe,
  RecipeIngredientLink,
  RecipePatch,
  RECIPE_STATUSES,
  RecipeStatus,
  Season,
  SEASONS,
} from '../../lib/api';
import {
  AutumnIcon,
  BalancedIcon,
  CalendarIcon,
  CheckIcon,
  ClockIcon,
  FlameIcon,
  GlobeIcon,
  MinusIcon,
  PeopleIcon,
  PlusIcon,
  VideoCameraIcon,
  WhiskIcon,
  GlutenFreeIcon,
  HealthyIcon,
  HeartIcon,
  HourglassIcon,
  IndulgentIcon,
  LactoseFreeIcon,
  OvenIcon,
  SpringIcon,
  SummerIcon,
  VeganIcon,
  VegetarianIcon,
  WinterIcon,
} from '../../components/Icons';
import { ShareMenu } from '../../components/ShareMenu';
import { IconButton } from '../../components/IconButton';
import { RecipeComments } from '../../components/RecipeComments';
import { NutritionCard } from '../../components/NutritionCard';
import { agree } from '../../lib/plural';
import { airFryerEquivalent, formatDuration, highlightStep, ovenTemperatures, totalMinutesOf } from '../../lib/recipes';
import { colors, radii, spacing, fonts, shadows } from '../../lib/theme';
import { PlanRecipeModal } from '../../components/PlanRecipeModal';

const MEAL_TYPE_LABEL: Record<MealType, string> = {
  plat: 'Plat',
  dessert: 'Dessert',
  sauce: 'Sauce',
  boisson: 'Boisson',
};

type TagIconComponent = (p: { size?: number; color: string }) => React.JSX.Element;

const SEASON_ICONS: Record<Season, TagIconComponent> = {
  printemps: SpringIcon,
  ete: SummerIcon,
  automne: AutumnIcon,
  hiver: WinterIcon,
};
const DIET_ICONS: Record<Diet, TagIconComponent> = {
  vegetarien: VegetarianIcon,
  vegan: VeganIcon,
  sans_gluten: GlutenFreeIcon,
  sans_lactose: LactoseFreeIcon,
};
const NUTRITION_ICONS: Record<Nutrition, TagIconComponent> = {
  healthy: HealthyIcon,
  equilibre: BalancedIcon,
  gourmand: IndulgentIcon,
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
  // Ingrédients cochés pendant la mise en place : volontairement non sauvegardé.
  const [checked, setChecked] = useState<Set<string>>(() => new Set());
  const [toast, setToast] = useState<string | null>(null);
  // Portions choisies pour adapter les quantités ; null = celles de la recette.
  const [servingsChoice, setServingsChoice] = useState<number | null>(null);
  const [tagsInline, setTagsInline] = useState(true);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3000);
    return () => clearTimeout(t);
  }, [toast]);

  const toggleChecked = (key: string) =>
    setChecked((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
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

  const totalMinutes = totalMinutesOf(recipe);
  // « ≈ » devant les temps estimés par Claude (la source ne les donnait pas).
  const approx = (minutes: number) => `${recipe.times_estimated ? '≈ ' : ''}${formatDuration(minutes)}`;
  const ovenTemps = ovenTemperatures(recipe.steps);
  const servings = servingsChoice ?? recipe.servings ?? 0;
  const factor = recipe.servings && servingsChoice ? servingsChoice / recipe.servings : 1;
  const airFryer = airFryerEquivalent(ovenTemps, recipe.cook_time_minutes);
  const airFryerTip = `AirFryer : ${airFryer.temps.join(' → ')} °C${
    airFryer.minutes ? ` · ≈ ${formatDuration(airFryer.minutes)}` : ''
  }`;
  const SourceIcon = recipe.source_platform === 'web' ? GlobeIcon : VideoCameraIcon;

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
          <View style={styles.topRow}>
            <Text style={styles.eyebrow}>{MEAL_TYPE_LABEL[recipe.meal_type]}</Text>
            <View style={styles.titleActions}>
              <IconButton
                label={recipe.source_platform === 'web' ? 'Voir la page source' : 'Voir la vidéo source'}
                tooltip="Voir la source"
                onPress={() => Linking.openURL(recipe.source_url)}
                icon={() => <SourceIcon color={colors.accent} size={20} />}
              />
              <ShareMenu recipeId={recipe.id} recipeTitle={recipe.title} onFeedback={setToast} />
              <IconButton
                label={recipe.is_favorite ? 'Retirer des favoris' : 'Ajouter aux favoris'}
                tooltip="Favoris"
                active={recipe.is_favorite}
                onPress={() => tagsMutation.mutate({ is_favorite: !recipe.is_favorite })}
                icon={({ active }) => (
                  <HeartIcon color={active ? colors.onAccent : colors.accent} filled={active} size={20} />
                )}
              />
            </View>
          </View>
          <Text style={styles.title}>{recipe.title}</Text>

          {/* Séparateurs seulement si les 3 groupes tiennent sur une ligne :
              sinon un trait se retrouverait en bout de ligne. */}
          <View
            style={styles.tagIcons}
            onLayout={(e) => setTagsInline(e.nativeEvent.layout.width >= TAGS_INLINE_WIDTH)}
          >
            <View style={styles.tagGroup}>
              {SEASONS.map((o) => {
                const active = recipe.seasons?.includes(o.value) ?? false;
                return (
                  <TagIcon
                    key={o.value}
                    Icon={SEASON_ICONS[o.value]}
                    label={o.label}
                    active={active}
                    onPress={() =>
                      tagsMutation.mutate({
                        seasons: active
                          ? (recipe.seasons ?? []).filter((x) => x !== o.value)
                          : [...(recipe.seasons ?? []), o.value],
                      })
                    }
                  />
                );
              })}
            </View>
            {tagsInline ? <View style={styles.tagDivider} /> : null}
            <View style={styles.tagGroup}>
              {DIETS.map((o) => {
                const active = recipe.diets?.includes(o.value) ?? false;
                return (
                  <TagIcon
                    key={o.value}
                    Icon={DIET_ICONS[o.value]}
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
            </View>
            {tagsInline ? <View style={styles.tagDivider} /> : null}
            <View style={styles.tagGroup}>
              {NUTRITIONS.map((o) => {
                const active = recipe.nutrition === o.value;
                return (
                  // Lecture seule : le profil suit le Nutri-Score (A-B, C, D-E).
                  <TagIcon
                    key={o.value}
                    Icon={NUTRITION_ICONS[o.value]}
                    label={`${o.label} · Nutri-Score ${o.grades}`}
                    active={active}
                  />
                );
              })}
            </View>
          </View>

          <View style={styles.statusRow}>
            {/* Sélecteur segmenté : une seule valeur possible, toutes visibles, un seul tap. */}
            <View style={styles.segmented} accessibilityRole="radiogroup" accessibilityLabel="Statut">
              {RECIPE_STATUSES.filter((opt) => !opt.auto || opt.value === recipe.status).map((opt) => {
                const active = opt.value === recipe.status;
                return (
                  <Pressable
                    key={opt.value}
                    onPress={() => statusMutation.mutate(opt.value)}
                    disabled={active || opt.auto || statusMutation.isPending}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: active }}
                    style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
                      styles.segment,
                      hovered && !active && styles.segmentHovered,
                      active && { backgroundColor: opt.color },
                      pressed && { opacity: 0.7 },
                    ]}
                  >
                    <Text style={[styles.segmentText, active && styles.segmentTextActive]}>{opt.label}</Text>
                  </Pressable>
                );
              })}
            </View>

            <Pressable
              onPress={() => setPlanOpen(true)}
              style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
                styles.planButton,
                hovered && styles.planButtonHovered,
                pressed && { opacity: 0.85 },
              ]}
            >
              <CalendarIcon color={colors.onAccent} size={16} />
              <Text style={styles.planButtonText}>Planifier</Text>
            </Pressable>
          </View>

          {(totalMinutes || ovenTemps.length > 0) && (
            <View style={styles.statsRow}>
              {/* Total seulement si préparation ET cuisson sont connues (0 compris) :
                  sinon il recopierait l'une des deux et serait trompeur. */}
              {recipe.prep_time_minutes != null && recipe.cook_time_minutes != null && totalMinutes ? (
                <Stat Icon={ClockIcon} label="Temps total" value={approx(totalMinutes)} />
              ) : null}
              {recipe.prep_time_minutes ? (
                <Stat Icon={WhiskIcon} label="Préparation" value={approx(recipe.prep_time_minutes)} />
              ) : null}
              {recipe.cook_time_minutes ? (
                <Stat Icon={FlameIcon} label="Cuisson" value={approx(recipe.cook_time_minutes)} />
              ) : null}
              {recipe.rest_time_minutes ? (
                <Stat Icon={HourglassIcon} label="Repos" value={formatDuration(recipe.rest_time_minutes)} />
              ) : null}
              {ovenTemps.length > 0 ? (
                <Stat
                  Icon={OvenIcon}
                  label="Four"
                  value={`${ovenTemps.join(' → ')} °C`}
                  tooltip={airFryerTip}
                />
              ) : null}
            </View>
          )}

          <Section title="Nutrition">
            <NutritionCard recipe={recipe} />
          </Section>

          <Section
            title="Ingrédients"
            action={
              checked.size > 0 ? (
                <Pressable onPress={() => setChecked(new Set())} hitSlop={8}>
                  <Text style={styles.sectionAction}>Tout décocher</Text>
                </Pressable>
              ) : null
            }
          >
            {recipe.servings ? (
              <ServingsStepper
                value={servings}
                base={recipe.servings}
                onChange={(n) => setServingsChoice(n === recipe.servings ? null : n)}
              />
            ) : null}
            {recipe.recipe_ingredients && recipe.recipe_ingredients.length > 0
              ? recipe.recipe_ingredients.map((link) => (
                  <LinkedIngredientRow
                    key={link.id}
                    link={link}
                    factor={factor}
                    checked={checked.has(link.id)}
                    onToggle={() => toggleChecked(link.id)}
                    onPress={() => router.push(`/ingredients/${link.ingredient_id}`)}
                  />
                ))
              : recipe.ingredients.map((ing, i) => {
                  const key = `${ing.name}-${i}`;
                  return (
                    <IngredientRow
                      key={key}
                      ingredient={ing}
                      factor={factor}
                      checked={checked.has(key)}
                      onToggle={() => toggleChecked(key)}
                    />
                  );
                })}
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
                  <Text style={styles.stepText}>
                    {highlightStep(step).map((part, j) =>
                      part.strong ? (
                        <Text key={j} style={styles.stepStrong}>
                          {part.text}
                        </Text>
                      ) : (
                        part.text
                      ),
                    )}
                  </Text>
                </View>
              ))
            )}
          </Section>

          <Section title="Commentaires">
            <RecipeComments recipeId={recipe.id} />
          </Section>
        </View>
      </ScrollView>
      {toast && (
        <View style={styles.toast} pointerEvents="none">
          <Text style={styles.toastText}>{toast}</Text>
        </View>
      )}
      <PlanRecipeModal
        visible={planOpen}
        recipeId={recipe.id}
        recipeTitle={recipe.title}
        onClose={() => setPlanOpen(false)}
      />
    </SafeAreaView>
  );
}

/**
 * Icône de classement cliquable. Libellé en infobulle au survol (web) ou à
 * l'appui long (mobile) ; les tags actifs sont aussi listés sous les icônes.
 */
function TagIcon({
  Icon,
  label,
  active,
  onPress,
}: {
  Icon: TagIconComponent;
  label: string;
  active: boolean;
  onPress?: () => void; // absent → pastille en lecture seule
}) {
  const [showTip, setShowTip] = useState(false);
  const readOnly = !onPress;
  return (
    <View style={[styles.tagIconWrap, showTip && { zIndex: 10 }]}>
      <Pressable
        onPress={onPress}
        onHoverIn={() => setShowTip(true)}
        onHoverOut={() => setShowTip(false)}
        onLongPress={() => setShowTip(true)}
        onPressOut={() => Platform.OS !== 'web' && setShowTip(false)}
        accessibilityRole={readOnly ? 'text' : 'button'}
        accessibilityLabel={label}
        accessibilityState={{ selected: active }}
        style={({ pressed }) => [
          styles.tagIcon,
          active && styles.tagIconActive,
          readOnly && styles.tagIconReadOnly,
          !readOnly && pressed && { opacity: 0.7, transform: [{ scale: 0.92 }] },
        ]}
      >
        <Icon color={active ? colors.onAccent : colors.textMuted} size={20} />
      </Pressable>
      {showTip && (
        <View style={styles.tooltip} pointerEvents="none">
          <Text style={styles.tooltipText} numberOfLines={1}>
            {label}
          </Text>
        </View>
      )}
    </View>
  );
}

function Stat({
  Icon,
  label,
  value,
  tooltip,
}: {
  Icon: TagIconComponent;
  label: string;
  value: string;
  tooltip?: string; // infobulle au survol (appui long sur mobile)
}) {
  const [showTip, setShowTip] = useState(false);
  return (
    <Pressable
      disabled={!tooltip}
      onHoverIn={() => tooltip && setShowTip(true)}
      onHoverOut={() => setShowTip(false)}
      onPress={() => tooltip && Platform.OS !== 'web' && setShowTip((v) => !v)}
      accessibilityHint={tooltip}
      style={[styles.stat, showTip && { zIndex: 10 }, tooltip ? ({ cursor: 'help' } as object) : null]}
    >
      <View style={styles.statIcon}>
        <Icon color={colors.accent} size={18} />
      </View>
      <View>
        <Text style={styles.statValue}>{value}</Text>
        <Text style={styles.statLabel}>{label}</Text>
      </View>
      {showTip && tooltip ? (
        <View style={styles.statTooltip} pointerEvents="none">
          <Text style={styles.tooltipText}>{tooltip}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

function Section({
  title,
  action,
  children,
}: {
  title: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <View style={[styles.section, styles.sectionSeparated]}>
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>{title}</Text>
        {action}
      </View>
      <View style={styles.sectionBody}>{children}</View>
    </View>
  );
}

function Checkbox({ checked, onToggle, label }: { checked: boolean; onToggle: () => void; label: string }) {
  return (
    <Pressable
      onPress={onToggle}
      hitSlop={10}
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      accessibilityLabel={label}
      style={({ pressed }) => [styles.checkbox, checked && styles.checkboxChecked, pressed && { opacity: 0.7 }]}
    >
      {checked && <CheckIcon color={colors.onAccent} size={14} />}
    </Pressable>
  );
}

const SERVINGS_MAX = 50;
/** Largeur des 11 icônes (40 px, 6 px d'écart) + 2 séparateurs et leurs marges. */
const TAGS_INLINE_WIDTH = 11 * 40 + 8 * 6 + 4 * 20 + 2;

/** Sélecteur − N portions + : change le nombre de portions, les quantités suivent. */
function ServingsStepper({ value, base, onChange }: { value: number; base: number; onChange: (n: number) => void }) {
  const changed = value !== base;
  return (
    <View style={styles.servingsRow}>
      <View style={styles.servingsStepper}>
        <StepperButton
          label="Retirer une portion"
          disabled={value <= 1}
          onPress={() => onChange(value - 1)}
          Icon={MinusIcon}
        />
        <View style={styles.servingsValue}>
          <PeopleIcon color={colors.accent} size={16} />
          <Text style={styles.servingsText}>
            {value} portion{value > 1 ? 's' : ''}
          </Text>
        </View>
        <StepperButton
          label="Ajouter une portion"
          disabled={value >= SERVINGS_MAX}
          onPress={() => onChange(value + 1)}
          Icon={PlusIcon}
        />
      </View>
      {changed ? (
        <Pressable onPress={() => onChange(base)} hitSlop={8}>
          <Text style={styles.sectionAction}>Revenir à {base}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function StepperButton({
  label,
  disabled,
  onPress,
  Icon,
}: {
  label: string;
  disabled: boolean;
  onPress: () => void;
  Icon: typeof PlusIcon;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
      style={(state) => {
        const hovered = (state as { hovered?: boolean }).hovered;
        return [
          styles.stepperButton,
          hovered && !disabled && styles.stepperButtonHovered,
          state.pressed && { opacity: 0.7 },
          disabled && { opacity: 0.35 },
        ];
      }}
    >
      <Icon color={colors.accent} size={16} />
    </Pressable>
  );
}

/** Arrondi lisible d'une quantité mise à l'échelle : 1,5 · 12 · 135 · 1 250. */
const roundQty = (q: number) => {
  if (q >= 100) return Math.round(q / 5) * 5;
  if (q >= 10) return Math.round(q);
  if (q >= 1) return Math.round(q * 4) / 4;
  return Math.round(q * 100) / 100;
};

const METRIC_UNIT = /^(m?g|kg|[mcd]?l)$/i;
const FRACTIONS: Record<string, string> = { '0.25': '¼', '0.5': '½', '0.75': '¾' };
const formatDecimal = (v: number) => v.toLocaleString('fr-FR', { maximumFractionDigits: 2 });
/** Hors grammes / litres, « ¼ oignon » ou « 1 ½ c. à soupe » se lisent mieux qu'un décimal. */
const formatFraction = (v: number) => {
  const whole = Math.floor(v);
  const frac = FRACTIONS[String(Math.round((v - whole) * 100) / 100)];
  if (!frac) return formatDecimal(v);
  return whole > 0 ? `${whole} ${frac}` : frac;
};

/**
 * Quantité affichée et nom accordé. « pièce » n'apporte rien devant le nom :
 * « 2 jaunes d'œuf » plutôt que « 2 pièce jaunes d'œuf ». Le nombre s'accorde
 * sur l'unité quand c'est un mot (« 2 gousses »), sinon sur le nom (« 1 œuf »).
 */
const formatIngredient = (
  quantity: number | null | undefined,
  rawUnit: string | null | undefined,
  name: string,
  factor = 1,
): { qty: string; name: string } => {
  const unit = (rawUnit && /^pi[eè]ces?$/i.test(rawUnit.trim()) ? '' : rawUnit?.trim()) ?? '';
  if (quantity == null) return { qty: unit, name };
  const value = factor === 1 ? quantity : roundQty(quantity * factor);
  if (METRIC_UNIT.test(unit)) return { qty: `${formatDecimal(value)} ${unit}`, name };
  const number = formatFraction(value);
  if (!unit) return { qty: number, name: agree(name, value) };
  return { qty: `${number} ${agree(unit, value)}`, name };
};

/** Ingrédient non relié au catalogue : toute la ligne coche / décoche. */
function IngredientRow({
  ingredient,
  factor,
  checked,
  onToggle,
}: {
  ingredient: Ingredient;
  factor: number;
  checked: boolean;
  onToggle: () => void;
}) {
  const { qty, name } = formatIngredient(ingredient.quantity, ingredient.unit, ingredient.name, factor);
  return (
    <Pressable onPress={onToggle} style={[styles.ingredientRow, checked && styles.ingredientRowChecked]}>
      <Checkbox checked={checked} onToggle={onToggle} label={ingredient.name} />
      <Text style={[styles.ingredientText, checked && styles.ingredientTextChecked]}>
        {qty ? <Text style={styles.ingredientQty}>{qty} </Text> : null}
        {name}
      </Text>
    </Pressable>
  );
}

/** Ingrédient du catalogue : la case coche, le nom ouvre la fiche ingrédient. */
function LinkedIngredientRow({
  link,
  factor,
  checked,
  onToggle,
  onPress,
}: {
  link: RecipeIngredientLink;
  factor: number;
  checked: boolean;
  onToggle: () => void;
  onPress: () => void;
}) {
  const display = link.raw_name ?? link.ingredients.display_name;
  const { qty, name } = formatIngredient(link.quantity, link.unit, display, factor);
  return (
    <View style={[styles.ingredientRow, checked && styles.ingredientRowChecked]}>
      <Checkbox checked={checked} onToggle={onToggle} label={display} />
      <Text style={[styles.ingredientText, checked && styles.ingredientTextChecked]}>
        {qty ? <Text style={styles.ingredientQty}>{qty} </Text> : null}
        <Text onPress={onPress} style={styles.ingredientNameLinked}>
          {name}
        </Text>
      </Text>
    </View>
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
    gap: 6,
    alignItems: 'center',
    backgroundColor: colors.accent,
    borderRadius: radii.pill,
    paddingHorizontal: spacing.lg,
    paddingVertical: 9,
    ...shadows.button,
    transitionDuration: '150ms',
    transitionProperty: 'transform, box-shadow',
  } as object,
  planButtonHovered: { transform: [{ translateY: -2 }], boxShadow: `0px 6px 0px ${colors.text}` },
  planButtonText: { color: colors.onAccent, fontSize: 14, fontFamily: fonts.bold },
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
  },
  title: {
    fontSize: 32,
    fontFamily: fonts.display,
    color: colors.accent,
    lineHeight: 35,
    letterSpacing: -0.6,
  },
  // zIndex : les infobulles des boutons doivent passer au-dessus du titre.
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md, zIndex: 5 },
  titleActions: { flexDirection: 'row', gap: spacing.sm },
  statusRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  segmented: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: radii.pill,
    padding: 3,
    gap: 2,
  },
  segment: { paddingHorizontal: spacing.md, paddingVertical: 6, borderRadius: radii.pill },
  segmentHovered: { backgroundColor: colors.accentMuted },
  segmentText: { fontFamily: fonts.semibold, fontSize: 12, color: colors.textMuted },
  segmentTextActive: { color: colors.onAccent },
  statsRow: {
    flexDirection: 'row',
    gap: spacing.md,
    flexWrap: 'wrap',
  },
  stat: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderRadius: radii.md,
    paddingLeft: spacing.sm,
    paddingRight: spacing.lg,
    paddingVertical: spacing.sm,
    ...shadows.soft,
  },
  statIcon: {
    width: 34,
    height: 34,
    borderRadius: radii.sm,
    backgroundColor: colors.accentMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statValue: { fontSize: 17, fontFamily: fonts.display, color: colors.accent },
  statLabel: { fontFamily: fonts.regular, fontSize: 11, color: colors.textMuted },
  section: { gap: spacing.sm },
  sectionSeparated: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.lg,
    marginTop: spacing.sm,
  },
  // zIndex : les infobulles des icônes passent au-dessus des statuts.
  tagIcons: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 20, rowGap: spacing.sm, zIndex: 4 },
  tagDivider: { width: 1, alignSelf: 'stretch', marginVertical: 6, backgroundColor: colors.border },
  tagGroup: { flexDirection: 'row', gap: 6 },
  tagIconWrap: { position: 'relative', alignItems: 'center' },
  tagIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  tagIconReadOnly: { cursor: 'default' } as any,
  tagIconActive: { backgroundColor: colors.accent, borderColor: colors.accent },
  tooltip: {
    position: 'absolute',
    bottom: 46,
    backgroundColor: colors.text,
    borderRadius: radii.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
  },
  statTooltip: {
    position: 'absolute',
    bottom: '100%',
    left: 0,
    marginBottom: 6,
    backgroundColor: colors.text,
    borderRadius: radii.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
  },
  tooltipText: { color: colors.onAccent, fontFamily: fonts.semibold, fontSize: 12, whiteSpace: 'nowrap' } as object,
  sectionHeader: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  sectionAction: { fontFamily: fonts.semibold, fontSize: 13, color: colors.accent, textDecorationLine: 'underline' },
  sectionTitle: {
    fontSize: 22,
    fontFamily: fonts.display,
    color: colors.text,
    marginBottom: spacing.xs,
  },
  sectionBody: { gap: spacing.sm },
  ingredientRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 3,
    gap: spacing.md,
  },
  ingredientText: { flex: 1, fontFamily: fonts.regular, fontSize: 15, color: colors.text, lineHeight: 21 },
  ingredientNameLinked: { color: colors.text },
  ingredientRowChecked: { opacity: 0.55 },
  ingredientTextChecked: { textDecorationLine: 'line-through' },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 7,
    borderWidth: 1.5,
    borderColor: colors.accent,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxChecked: { backgroundColor: colors.accent },
  ingredientQty: { fontFamily: fonts.bold, color: colors.accent },
  servingsRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginBottom: spacing.xs },
  servingsStepper: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.pill,
    backgroundColor: colors.surface,
    padding: 3,
  },
  stepperButton: {
    width: 30,
    height: 30,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    transitionDuration: '150ms',
  } as object,
  stepperButtonHovered: { backgroundColor: colors.accentMuted },
  servingsValue: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: spacing.sm, minWidth: 110, justifyContent: 'center' },
  servingsText: { fontFamily: fonts.semibold, fontSize: 14, color: colors.text },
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
  stepStrong: { fontFamily: fonts.semibold, color: colors.accent },
  stepsEmpty: { fontFamily: fonts.regular, fontSize: 15, color: colors.textMuted, lineHeight: 22, fontStyle: 'italic' },
  toast: {
    position: 'absolute',
    bottom: spacing.xl,
    alignSelf: 'center',
    maxWidth: '90%',
    backgroundColor: colors.text,
    borderRadius: radii.pill,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  toastText: { color: colors.onAccent, fontFamily: fonts.semibold, fontSize: 14, textAlign: 'center' },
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
