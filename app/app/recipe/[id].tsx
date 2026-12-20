import { useLocalSearchParams, Stack, useRouter } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Fragment, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  api,
  Diet,
  DIETS,
  Ingredient,
  MealType,
  Recipe,
  RecipeIngredientLink,
  RecipePatch,
  RecipeStatus,
  Season,
  SEASONS,
} from '../../lib/api';
import {
  AutumnIcon,
  CalendarIcon,
  CheckIcon,
  ClockIcon,
  FlameIcon,
  GlobeIcon,
  MinusIcon,
  PencilIcon,
  TrashIcon,
  ArrowLeftIcon,
  ArrowUpRightIcon,
  PeopleIcon,
  PlusIcon,
  VideoCameraIcon,
  WhiskIcon,
  GlutenFreeIcon,
  HeartIcon,
  HourglassIcon,
  LactoseFreeIcon,
  OvenIcon,
  SpringIcon,
  SummerIcon,
  VeganIcon,
  VegetarianIcon,
  WinterIcon,
} from '../../components/Icons';
import { DeleteRecipeModal } from '../../components/DeleteRecipeModal';
import { ValidationSeal } from '../../components/ValidationSeal';
import { ShareMenu } from '../../components/ShareMenu';
import { IconButton } from '../../components/IconButton';
import { SourceAuthorChip } from '../../components/SourceAuthorChip';
import { RecipePhotoHeader } from '../../components/RecipePhotoHeader';
import { NOTES_ALONE_TITLE_OFFSET, RecipeComments } from '../../components/RecipeComments';
import { NutritionCard } from '../../components/NutritionCard';
import { RecipeChat } from '../../components/RecipeChat';
import {
  airFryerEquivalent,
  formatDuration,
  formatIngredient,
  highlightStep,
  ovenTemperatures,
  totalMinutesOf,
} from '../../lib/recipes';
import { colors, radii, spacing, fonts, shadows } from '../../lib/theme';
import { PlanRecipeModal } from '../../components/PlanRecipeModal';
import { enterWebFullscreen } from '../../lib/fullscreen';

const catRamenCook = require('../../assets/images/cat-chef-cook.png');
const COOK_CAT_RATIO = 475 / 600;
const COOK_CAT_WIDTH = 84;
const CONTENT_MAX_WIDTH = 720;
const CHAT_FAB_BOTTOM = spacing.xl;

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

// Texte et pictos clairs posés sur la photo (en-tête mobile).
const PHOTO_TEXT = '#FFF8F6';
// Essai : en-tête photo aussi sur ordinateur et tablette.
const PHOTO_HEADER_ON_DESKTOP = true;

export default function RecipeScreen() {
  // Sur téléphone, les temps passent en cartes compactes, 3 par ligne.
  const { width: windowWidth } = useWindowDimensions();
  const compactStats = windowWidth < 520;
  // Bouton du chat Claude : coin bas droit de la page.
  const chatFabRight = compactStats ? spacing.lg : spacing.xl;
  // Assez large pour poser la photo en colonne à côté du titre plutôt qu'au-dessus.
  const wideHeader = windowWidth >= 640;
  const params = useLocalSearchParams<{
    id: string;
    fidelity?: 'high' | 'medium' | 'low';
    fidelity_comment?: string;
    already_imported?: string;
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
  const [editingTags, setEditingTags] = useState(false);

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
  // Arrivée depuis un import dont le lien existait déjà : on le signale.
  const [showAlready, setShowAlready] = useState(params.already_imported === '1');

  const { data: recipe, isLoading, error } = useQuery({
    queryKey: ['recipe', id],
    queryFn: () => api.getRecipe(id),
  });
  // Même requête que le bloc notes (cache partagé) : sert à placer son titre.
  const { data: notes } = useQuery({
    queryKey: ['recipe-comments', id],
    queryFn: () => api.listComments(id),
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

  const [deleteOpen, setDeleteOpen] = useState(false);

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

  // Essai mobile : photo en en-tête avec type, titre, retour et poubelle posés dessus.
  // En-tête photo (titre, icônes, sceau et actions posés sur la photo) : sur
  // mobile, et à l'essai sur grand écran (PHOTO_HEADER_ON_DESKTOP).
  const photoHeader = (compactStats || PHOTO_HEADER_ON_DESKTOP) && Boolean(recipe.thumbnail_url);
  // Ancienne mise en page grand écran : photo en colonne à côté du titre.
  const sideHeader = Boolean(recipe.thumbnail_url) && wideHeader && !photoHeader;
  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/'));

  // Statut affiché comme un sceau sur la photo : validée ou non (« à tester »,
  // « planifiée », « non validée » comptent comme non validée). Un toucher bascule.
  const validated = recipe.status === 'validated';
  const toggleValidated = () => {
    const next: RecipeStatus = validated ? 'to_test' : 'validated';
    statusMutation.mutate(next);
    setToast(next === 'validated' ? 'Recette validée ✓' : 'Recette remise à tester');
  };
  const seal = (
    <ValidationSeal validated={validated} onToggle={toggleValidated} disabled={statusMutation.isPending} />
  );

  const statusBlock = (
    <View style={styles.topLeft}>
      {!photoHeader && <Text style={styles.eyebrow}>{MEAL_TYPE_LABEL[recipe.meal_type]}</Text>}
      {/* Sans photo, le sceau prend la place de l'ancien sélecteur. */}
      {!recipe.thumbnail_url && seal}
    </View>
  );
  // Petits boutons, sur la même ligne que le statut.
  const actionsBlock = (
    <View style={styles.titleActions}>
      <IconButton
        label="Planifier la recette"
        tooltip="Planifier la recette"
        size="sm"
        bare={photoHeader}
        onPress={() => setPlanOpen(true)}
        icon={() => <CalendarIcon color={colors.accent} size={16} />}
      />
      {/* En-tête photo mobile : la source est un lien sous la photo, à côté de l'auteur. */}
      {!photoHeader && (
        <IconButton
          label={recipe.source_platform === 'web' ? 'Voir la page source' : 'Voir la vidéo source'}
          tooltip="Voir la source"
          size="sm"
          onPress={() => Linking.openURL(recipe.source_url)}
          icon={() => <SourceIcon color={colors.accent} size={16} />}
        />
      )}
      <ShareMenu recipeId={recipe.id} recipeTitle={recipe.title} onFeedback={setToast} size="sm" bare={photoHeader} />
      <IconButton
        label={recipe.is_favorite ? 'Retirer des favoris' : 'Ajouter aux favoris'}
        tooltip="Favoris"
        size="sm"
        bare={photoHeader}
        active={recipe.is_favorite}
        onPress={() => tagsMutation.mutate({ is_favorite: !recipe.is_favorite })}
        icon={({ active }) => (
          <HeartIcon color={active ? colors.onAccent : colors.accent} filled={active} size={16} />
        )}
      />
    </View>
  );

  // Catégories actives (le stylo ouvre l'édition) et temps : dans la colonne de
  // droite à côté de la photo sur grand écran, sous le titre sinon.
  const tagsBlock = editingTags ? (
    // Séparateurs seulement si les 3 groupes tiennent sur une ligne :
    // sinon un trait se retrouverait en bout de ligne.
    <View
      style={styles.tagIcons}
      onLayout={(e) => setTagsInline(e.nativeEvent.layout.width >= TAGS_INLINE_WIDTH)}
    >
      <View style={styles.tagGroup}>
        {SEASONS.map((o) => {
          const active = recipe.seasons?.includes(o.value) ?? false;
          return (
            <TagIcon
              onPhoto={photoHeader}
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
      {tagsInline ? <View style={[styles.tagDivider, photoHeader && styles.tagDividerOnPhoto]} /> : null}
      <View style={styles.tagGroup}>
        {DIETS.map((o) => {
          const active = recipe.diets?.includes(o.value) ?? false;
          return (
            <TagIcon
              onPhoto={photoHeader}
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
      <TagEditButton editing onPhoto={photoHeader} onPress={() => setEditingTags(false)} />
    </View>
  ) : (
    <View style={styles.tagIcons}>
      {[
        SEASONS.filter((o) => recipe.seasons?.includes(o.value)).map((o) => (
          <TagIcon onPhoto={photoHeader} key={o.value} Icon={SEASON_ICONS[o.value]} label={o.label} active />
        )),
        DIETS.filter((o) => recipe.diets?.includes(o.value)).map((o) => (
          <TagIcon onPhoto={photoHeader} key={o.value} Icon={DIET_ICONS[o.value]} label={o.label} active />
        )),
      ]
        .filter((group) => group.length > 0)
        .map((group, i) => (
          <Fragment key={i}>
            {i > 0 ? <View style={[styles.tagDivider, photoHeader && styles.tagDividerOnPhoto]} /> : null}
            <View style={styles.tagGroup}>{group}</View>
          </Fragment>
        ))}
      <TagEditButton
        editing={false}
        onPhoto={photoHeader}
        empty={!recipe.seasons?.length && !recipe.diets?.length}
        onPress={() => setEditingTags(true)}
      />
    </View>
  );
  // Dans la colonne de droite, les temps passent aussi en cartes compactes.
  const statsCompact = compactStats || sideHeader;
  const statsBlock = (totalMinutes || ovenTemps.length > 0) && (
    <View style={[styles.statsRow, statsCompact && styles.statsRowCompact]}>
      {/* Total seulement si préparation ET cuisson sont connues (0 compris) :
          sinon il recopierait l'une des deux et serait trompeur. */}
      {recipe.prep_time_minutes != null && recipe.cook_time_minutes != null && totalMinutes ? (
        <Stat compact={statsCompact} Icon={ClockIcon} label="Temps total" value={approx(totalMinutes)} />
      ) : null}
      {recipe.prep_time_minutes ? (
        <Stat compact={statsCompact} Icon={WhiskIcon} label="Préparation" value={approx(recipe.prep_time_minutes)} />
      ) : null}
      {recipe.cook_time_minutes ? (
        <Stat compact={statsCompact} Icon={FlameIcon} label="Cuisson" value={approx(recipe.cook_time_minutes)} />
      ) : null}
      {recipe.rest_time_minutes ? (
        <Stat compact={statsCompact} Icon={HourglassIcon} label="Repos" value={formatDuration(recipe.rest_time_minutes)} />
      ) : null}
      {ovenTemps.length > 0 ? (
        <Stat
          compact={statsCompact}
          Icon={OvenIcon}
          label="Four"
          value={`${ovenTemps.join(' → ')} °C`}
          tooltip={airFryerTip}
        />
      ) : null}
    </View>
  );

  return (
    <SafeAreaView style={styles.container} edges={['bottom']}>
      <Stack.Screen
        options={{
          headerShown: !photoHeader,
          // Pas de logo ici : juste la flèche retour et la poubelle, pour
          // laisser la place à la recette.
          headerTitle: () => null,
          // Page ouverte directement (rechargement, lien partagé) : pas
          // d'historique, donc pas de flèche native. On en met une qui ramène
          // à l'accueil, sinon on resterait coincé (pas de barre d'onglets ici).
          ...(router.canGoBack()
            ? {}
            : {
                headerLeft: () => (
                  <Pressable
                    onPress={() => router.replace('/')}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel="Retour à l'accueil"
                    style={({ pressed }) => [styles.homeBack, pressed && { opacity: 0.6 }]}
                  >
                    <ArrowLeftIcon color={colors.accent} size={24} />
                  </Pressable>
                ),
              }),
          headerRight: () => (
            <DeleteHeaderButton onPress={() => setDeleteOpen(true)} />
          ),
        }}
      />
      <DeleteRecipeModal
        visible={deleteOpen}
        recipeTitle={recipe.title}
        pending={deleteMutation.isPending}
        error={deleteMutation.error ? (deleteMutation.error as Error).message : null}
        onCancel={() => {
          setDeleteOpen(false);
          deleteMutation.reset();
        }}
        onConfirm={() => deleteMutation.mutate()}
      />
      <ScrollView contentContainerStyle={styles.content}>
        {recipe.thumbnail_url && photoHeader && (
          <>
            <RecipePhotoHeader
              uri={recipe.thumbnail_url}
              title={recipe.title}
              mealLabel={MEAL_TYPE_LABEL[recipe.meal_type]}
              onBack={goBack}
              actions={actionsBlock}
              seal={seal}
              wide={!compactStats}
            >
              {tagsBlock}
            </RecipePhotoHeader>
            <View style={styles.heroSourceRow}>
              <SourceAuthorChip recipe={recipe} />
              <Pressable
                onPress={() => Linking.openURL(recipe.source_url)}
                accessibilityRole="link"
                accessibilityLabel={recipe.source_platform === 'web' ? 'Voir la page source' : 'Voir la vidéo source'}
                hitSlop={8}
                style={({ pressed }) => [styles.sourceLink, pressed && { opacity: 0.6 }]}
              >
                <Text style={styles.sourceLinkText}>Voir la source</Text>
                <ArrowUpRightIcon color={colors.accent} size={14} />
              </Pressable>
            </View>
          </>
        )}
        {recipe.thumbnail_url && !wideHeader && !photoHeader && (
          <>
            <View>
              <Image source={{ uri: recipe.thumbnail_url }} style={styles.hero} />
              <View style={styles.sealOnHero}>{seal}</View>
            </View>
            <SourceAuthorChip recipe={recipe} style={styles.heroAuthor} />
          </>
        )}
        {sideHeader && recipe.thumbnail_url && (
          <View style={styles.headerWide}>
            <View style={styles.heroSideColumn}>
              <View>
                <Image source={{ uri: recipe.thumbnail_url }} style={styles.heroSideImage} />
                <View style={styles.sealOnSide}>{seal}</View>
              </View>
              <SourceAuthorChip recipe={recipe} />
            </View>
            <View style={styles.headerWideInfo}>
              <View style={styles.topRow}>
                {statusBlock}
                {actionsBlock}
              </View>
              <Text style={styles.title}>{recipe.title}</Text>
              {tagsBlock}
              {statsBlock}
            </View>
          </View>
        )}

        <View style={styles.body}>
          {showAlready && (
            <FidelityBanner
              level="already"
              comment={`Ce lien est déjà dans tes recettes${
                recipe?.created_at
                  ? ` (importé le ${new Date(recipe.created_at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })})`
                  : ''
              } : voici la fiche existante, sans nouvel import.`}
              onDismiss={() => setShowAlready(false)}
            />
          )}
          {showFidelity && params.fidelity && params.fidelity_comment && (
            <FidelityBanner
              level={params.fidelity}
              comment={params.fidelity_comment}
              onDismiss={() => setShowFidelity(false)}
            />
          )}
          {!sideHeader && (
            <>
              {!photoHeader && (
                <View style={styles.topRow}>
                  {statusBlock}
                  {actionsBlock}
                </View>
              )}
              {!photoHeader && <Text style={styles.title}>{recipe.title}</Text>}
            </>
          )}

          {/* Seules les catégories actives sont affichées ; le stylo ouvre l'édition
              (toutes les icônes, cliquables). Pas de profil healthy / gourmand ici :
              il doublonnerait le Nutri-Score de la section Nutrition. */}
          {!sideHeader && (
            <>
              {!photoHeader && tagsBlock}
              {statsBlock}
            </>
          )}

          {recipe.steps.length > 0 ? (
            <Pressable
              onPress={() => {
                // Plein écran demandé ici : le navigateur l'exige dans le tap.
                enterWebFullscreen();
                router.push({
                  pathname: '/cuisine/[id]',
                  params: servingsChoice ? { id: recipe.id, servings: String(servingsChoice) } : { id: recipe.id },
                });
              }}
              accessibilityRole="button"
              accessibilityLabel="Lancer le mode cuisine"
              style={({ pressed }) => [styles.cookButton, wideHeader && styles.cookButtonWide, pressed && styles.cookButtonPressed]}
            >
              {/* Le chat aux ramens dépasse du bouton, comme sur « On mange quoi ? » */}
              <Image source={catRamenCook} style={styles.cookSticker} resizeMode="contain" />
              <View style={{ flex: 1 }}>
                <Text style={styles.cookButtonText}>Mode cuisine</Text>
                <Text style={styles.cookButtonSubtitle}>Une étape à la fois, minuteurs compris</Text>
              </View>
              <Text style={styles.cookButtonArrow}>→</Text>
            </Pressable>
          ) : null}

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

          <Section
            title="Notes perso"
            headerStyle={notes && !notes.length ? { marginTop: NOTES_ALONE_TITLE_OFFSET } : undefined}
          >
            <RecipeComments
              recipeId={recipe.id}
              // En-tête photo mobile : plus de poubelle en haut, la suppression
              // devient un lien discret à gauche du bouton « Ajouter ».
              extraAction={
                photoHeader ? (
                  <Pressable
                    onPress={() => setDeleteOpen(true)}
                    accessibilityRole="button"
                    style={({ pressed }) => [styles.deleteLink, pressed && { opacity: 0.6 }]}
                  >
                    <TrashIcon color={colors.danger} size={14} />
                    <Text style={styles.deleteLinkText}>Supprimer la recette</Text>
                  </Pressable>
                ) : undefined
              }
            />
          </Section>

        </View>
      </ScrollView>
      {/* Chat Claude : bouton fixe en bas à droite de la page, qui reste là au défilement. */}
      <View style={[styles.chatFab, { right: chatFabRight }]} pointerEvents="box-none">
        <RecipeChat recipe={recipe} right={chatFabRight} bottom={CHAT_FAB_BOTTOM} onFeedback={setToast} />
      </View>
      {toast && (
        <View style={styles.toast} pointerEvents="none">
          <Text style={styles.toastText}>{toast}</Text>
        </View>
      )}
      <PlanRecipeModal
        visible={planOpen}
        recipeId={recipe.id}
        recipeTitle={recipe.title}
        recipeServings={recipe.servings}
        initialServings={servingsChoice}
        onClose={() => setPlanOpen(false)}
      />
    </SafeAreaView>
  );
}

/**
 * Icône de classement cliquable. Libellé en infobulle au survol (web) ou à
 * l'appui long (mobile) ; les tags actifs sont aussi listés sous les icônes.
 */
// Infobulle d'icône ouverte au toucher (une seule à la fois).
let closeOpenTagTip: (() => void) | null = null;

function TagIcon({
  Icon,
  label,
  active,
  onPhoto,
  onPress,
}: {
  Icon: TagIconComponent;
  label: string;
  active: boolean;
  onPhoto?: boolean; // posée sur la photo (en-tête mobile) : picto blanc, sans fond
  onPress?: () => void; // absent → pastille en lecture seule
}) {
  const [showTip, setShowTip] = useState(false);
  const readOnly = !onPress;
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hovered = useRef(false); // souris dessus : le survol affiche déjà l'infobulle
  useEffect(() => () => {
    if (hideTimer.current) clearTimeout(hideTimer.current);
  }, []);
  // En lecture (pas d'édition) : un toucher affiche le nom quelques secondes,
  // pour le mobile où il n'y a pas de survol.
  const showTipBriefly = () => {
    if (hovered.current) return;
    if (hideTimer.current) clearTimeout(hideTimer.current);
    // Une seule infobulle à la fois : toucher une autre icône ferme la précédente.
    closeOpenTagTip?.();
    const hide = () => setShowTip(false);
    closeOpenTagTip = hide;
    setShowTip(true);
    hideTimer.current = setTimeout(hide, 1200);
  };
  return (
    <View style={[styles.tagIconWrap, showTip && { zIndex: 10 }]}>
      <Pressable
        onPress={onPress ?? showTipBriefly}
        onHoverIn={() => {
          hovered.current = true;
          setShowTip(true);
        }}
        onHoverOut={() => {
          hovered.current = false;
          setShowTip(false);
        }}
        onLongPress={() => setShowTip(true)}
        onPressOut={() => Platform.OS !== 'web' && !readOnly && setShowTip(false)}
        accessibilityRole={readOnly ? 'text' : 'button'}
        accessibilityLabel={label}
        accessibilityState={{ selected: active }}
        style={({ pressed }) => [
          styles.tagIcon,
          active && styles.tagIconActive,
          onPhoto && styles.tagIconOnPhoto,
          onPhoto && !active && { opacity: 0.4 },
          readOnly && styles.tagIconReadOnly,
          !readOnly && pressed && { opacity: 0.7, transform: [{ scale: 0.92 }] },
        ]}
      >
        <Icon color={onPhoto ? PHOTO_TEXT : active ? colors.onAccent : colors.textMuted} size={onPhoto ? 19 : 16} />
      </Pressable>
      {showTip && (
        <View style={[styles.tooltip, onPhoto && styles.tooltipOnPhoto]} pointerEvents="none">
          <Text style={styles.tooltipText} numberOfLines={1}>
            {label}
          </Text>
        </View>
      )}
    </View>
  );
}

/** Bouton poubelle de l'en-tête, avec l'infobulle « Supprimer » au survol. */
function DeleteHeaderButton({ onPress }: { onPress: () => void }) {
  const [showTip, setShowTip] = useState(false);
  return (
    <View style={styles.deleteHeaderWrap}>
      <Pressable
        onPress={onPress}
        onHoverIn={() => setShowTip(true)}
        onHoverOut={() => setShowTip(false)}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel="Supprimer la recette"
        style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
          styles.deleteHeader,
          hovered && styles.deleteHeaderHovered,
          pressed && { opacity: 0.7 },
        ]}
      >
        <TrashIcon color={colors.danger} size={15} />
      </Pressable>
      {showTip && (
        <View style={styles.deleteTooltip} pointerEvents="none">
          <Text style={styles.tooltipText}>Supprimer</Text>
        </View>
      )}
    </View>
  );
}

/** Stylo pour ouvrir l'édition des catégories, coche pour la fermer. */
function TagEditButton({
  editing,
  empty,
  onPhoto,
  onPress,
}: {
  editing: boolean;
  empty?: boolean;
  onPhoto?: boolean; // posé sur la photo (en-tête mobile) : version claire
  onPress: () => void;
}) {
  const [showTip, setShowTip] = useState(false);
  const label = editing ? 'Terminer' : 'Modifier les catégories';
  return (
    <View style={[styles.tagIconWrap, showTip && { zIndex: 10 }]}>
      <Pressable
        onPress={onPress}
        onHoverIn={() => setShowTip(true)}
        onHoverOut={() => setShowTip(false)}
        accessibilityRole="button"
        accessibilityLabel={label}
        style={(state) => {
          const hovered = (state as { hovered?: boolean }).hovered;
          return [
            styles.tagEdit,
            empty && !editing && styles.tagEditWide,
            onPhoto && styles.tagEditOnPhoto,
            editing && styles.tagEditDone,
            hovered && (editing ? styles.tagEditDoneHovered : styles.tagEditHovered),
            state.pressed && { opacity: 0.7 },
          ];
        }}
      >
        {editing ? (
          <CheckIcon color={colors.success} size={16} />
        ) : (
          <>
            <PencilIcon color={onPhoto ? PHOTO_TEXT : colors.accent} size={16} />
            {empty ? (
              <Text style={[styles.tagEditText, onPhoto && { color: PHOTO_TEXT }]}>Ajouter des catégories</Text>
            ) : null}
          </>
        )}
      </Pressable>
      {showTip && !(empty && !editing) && (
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
  compact,
}: {
  compact?: boolean; // carte empilée (icône au-dessus) pour tenir à 3 par ligne
  Icon: TagIconComponent;
  label: string;
  value: string;
  tooltip?: string; // infobulle au survol, ou au toucher sur mobile
}) {
  const [showTip, setShowTip] = useState(false);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hovered = useRef(false); // souris dessus : le survol gère déjà l'infobulle
  useEffect(() => () => {
    if (hideTimer.current) clearTimeout(hideTimer.current);
  }, []);
  // Au toucher (mobile, web compris : pas de survol) : l'infobulle s'affiche
  // quelques secondes. Un second toucher la referme.
  const onPress = () => {
    if (!tooltip || hovered.current) return;
    if (hideTimer.current) clearTimeout(hideTimer.current);
    if (showTip) {
      setShowTip(false);
      return;
    }
    setShowTip(true);
    hideTimer.current = setTimeout(() => setShowTip(false), 4000);
  };
  return (
    <Pressable
      disabled={!tooltip}
      onHoverIn={() => {
        hovered.current = true;
        if (tooltip) setShowTip(true);
      }}
      onHoverOut={() => {
        hovered.current = false;
        setShowTip(false);
      }}
      onPress={onPress}
      accessibilityHint={tooltip}
      style={[
        styles.stat,
        compact && styles.statCompact,
        showTip && { zIndex: 10 },
        tooltip ? ({ cursor: 'help' } as object) : null,
      ]}
    >
      <View style={[styles.statIcon, compact && styles.statIconCompact]}>
        <Icon color={colors.accent} size={compact ? 16 : 18} />
      </View>
      <View>
        <Text style={[styles.statValue, compact && styles.statValueCompact]}>{value}</Text>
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
  headerStyle,
  children,
}: {
  title: string;
  action?: React.ReactNode;
  headerStyle?: object;
  children: React.ReactNode;
}) {
  return (
    <View style={[styles.section, styles.sectionSeparated]}>
      <View style={[styles.sectionHeader, headerStyle]}>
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
/** Largeur des 8 icônes (32 px, 5 px d'écart) + le séparateur, le bouton et leurs marges. */
const TAGS_INLINE_WIDTH = 8 * 32 + 6 * 5 + 3 * 14 + 1 + 28;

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
  'high' | 'medium' | 'low' | 'already',
  { label: string; color: string; bg: string }
> = {
  high: { label: '✓ Extraction fidèle', color: colors.success, bg: colors.successMuted },
  medium: { label: '◐ Extraction partielle', color: colors.accent, bg: colors.accentMuted },
  low: { label: '! Extraction incertaine', color: colors.danger, bg: colors.dangerMuted },
  already: { label: '↺ Recette déjà importée', color: colors.accent, bg: colors.accentMuted },
};

function FidelityBanner({
  level,
  comment,
  onDismiss,
}: {
  level: keyof typeof FIDELITY_CONFIG;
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
    // Place sous le dernier bloc pour le bouton flottant du chat.
    paddingBottom: spacing.xxl + 72,
    width: '100%',
    maxWidth: CONTENT_MAX_WIDTH,
    alignSelf: 'center',
  },
  // 4:5 : les vidéos de recettes sont verticales, le plat reste entier au centre.
  hero: {
    width: '100%',
    aspectRatio: 4 / 5,
    backgroundColor: colors.accentMuted,
    borderBottomLeftRadius: 32,
    borderBottomRightRadius: 32,
  },
  body: { padding: spacing.lg, gap: spacing.lg },
  deleteLink: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingVertical: spacing.sm, marginTop: spacing.xl },
  deleteLinkText: { fontFamily: fonts.semibold, fontSize: 13, color: colors.danger },
  sealOnHero: { position: 'absolute', right: spacing.lg, bottom: spacing.lg },
  sealOnSide: { position: 'absolute', right: spacing.md, bottom: spacing.md },
  heroSourceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginTop: spacing.sm,
    marginHorizontal: spacing.lg,
  },
  sourceLink: { marginLeft: 'auto', flexDirection: 'row', alignItems: 'center', gap: 3, flexShrink: 0 },
  sourceLinkText: { fontFamily: fonts.semibold, fontSize: 13, color: colors.accent, textDecorationLine: 'underline' },
  heroAuthor: { marginTop: spacing.sm, marginLeft: spacing.lg },
  // zIndex : le menu du statut doit passer au-dessus du contenu en dessous.
  headerWide: {
    flexDirection: 'row',
    gap: spacing.xl,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
    alignItems: 'flex-start',
    zIndex: 5,
  },
  // Photo + lien vers l'auteur juste en dessous.
  heroSideColumn: { width: '40%', gap: spacing.sm },
  heroSideImage: {
    width: '100%',
    aspectRatio: 4 / 5,
    borderRadius: 28,
    backgroundColor: colors.accentMuted,
  },
  headerWideInfo: { flex: 1, gap: spacing.lg, paddingTop: spacing.sm, zIndex: 5 },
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
  titleActions: { flexDirection: 'row', gap: 6 },
  topLeft: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing.sm, flexShrink: 1 },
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
  statsRowCompact: { gap: spacing.sm },
  // 3 par ligne : chaque carte part de 30 % et grandit pour remplir la ligne
  // (plafonnée à un tiers, pour que la dernière ligne garde la même largeur).
  statCompact: {
    flexBasis: '30%',
    flexGrow: 1,
    maxWidth: '33.33%',
    flexDirection: 'column',
    alignItems: 'flex-start',
    gap: 6,
    paddingHorizontal: spacing.sm,
    paddingRight: spacing.sm,
  },
  statIconCompact: { width: 28, height: 28 },
  statValueCompact: { fontSize: 15 },
  statLabel: { fontFamily: fonts.regular, fontSize: 11, color: colors.textMuted },
  section: { gap: spacing.sm },
  sectionSeparated: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.lg,
    marginTop: spacing.sm,
  },
  // zIndex : les infobulles des icônes passent au-dessus des statuts.
  tagIcons: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 14, rowGap: spacing.sm, zIndex: 4 },
  tagDivider: { width: 1, alignSelf: 'stretch', marginVertical: 6, backgroundColor: colors.border },
  tagGroup: { flexDirection: 'row', gap: 5 },
  tagIconWrap: { position: 'relative', alignItems: 'center' },
  tagIcon: {
    width: 32,
    height: 32,
    borderRadius: radii.sm,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  tagEdit: {
    height: 28,
    minWidth: 28,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 6,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: colors.border,
    transitionDuration: '150ms',
  } as object,
  tagEditWide: { paddingHorizontal: spacing.md },
  tagEditOnPhoto: { borderColor: 'rgba(255, 248, 246, 0.6)' },
  tagDividerOnPhoto: { backgroundColor: 'rgba(255, 248, 246, 0.35)' },
  tagEditHovered: { borderColor: colors.accent, backgroundColor: colors.accentMuted },
  // Même pastille pointillée que le stylo, en vert basilic.
  tagEditDone: { borderColor: '#B7CDB2', width: 28 },
  tagEditDoneHovered: { borderColor: colors.success, backgroundColor: colors.successMuted },
  tagEditText: { fontFamily: fonts.semibold, fontSize: 13, color: colors.accent },
  tagIconReadOnly: { cursor: 'default' } as any,
  tagIconOnPhoto: { backgroundColor: 'transparent', borderColor: 'transparent', width: 26 },
  tagIconActive: { backgroundColor: colors.accent, borderColor: colors.accent },
  tooltip: {
    position: 'absolute',
    bottom: 38,
    backgroundColor: colors.text,
    borderRadius: radii.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
  },
  // Icônes sans fond sur la photo : l'infobulle se rapproche.
  tooltipOnPhoto: { bottom: 28 },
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
    borderRadius: radii.sm,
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
  cookButton: {
    // Place pour la tête du chat qui dépasse au-dessus du bouton (≈ 28 px), plus un peu d'air.
    marginTop: spacing.lg + 20,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.lg + 2,
    paddingRight: spacing.xl,
    paddingLeft: COOK_CAT_WIDTH + spacing.lg * 2,
    borderRadius: radii.md,
    backgroundColor: colors.accent,
    ...shadows.button,
  },
  // Grand écran : le chat dépasse sous la photo (colonne de gauche, plus courte
  // que les stats) : pas besoin de lui réserver autant de place.
  cookButtonWide: { marginTop: spacing.lg + 8 },
  cookButtonPressed: { transform: [{ translateY: 3 }], boxShadow: `0px 1px 0px ${colors.text}` },
  cookSticker: {
    position: 'absolute',
    left: spacing.lg,
    bottom: 6,
    width: COOK_CAT_WIDTH,
    height: COOK_CAT_WIDTH / COOK_CAT_RATIO,
    transform: [{ rotate: '-6deg' }],
  },
  cookButtonText: { fontFamily: fonts.display, fontSize: 22, color: colors.onAccent, letterSpacing: -0.3 },
  cookButtonSubtitle: { fontFamily: fonts.medium, fontSize: 13, color: colors.accentMuted, marginTop: 1 },
  cookButtonArrow: { fontFamily: fonts.display, fontSize: 22, color: colors.onAccent },
  stepsEmpty: { fontFamily: fonts.regular, fontSize: 15, color: colors.textMuted, lineHeight: 22, fontStyle: 'italic' },
  chatFab: { position: 'absolute', bottom: CHAT_FAB_BOTTOM, zIndex: 20 },
  toast: {
    position: 'absolute',
    // Au-dessus du bouton flottant du chat.
    bottom: spacing.xl + 76,
    alignSelf: 'center',
    maxWidth: '90%',
    backgroundColor: colors.text,
    borderRadius: radii.pill,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  toastText: { color: colors.onAccent, fontFamily: fonts.semibold, fontSize: 14, textAlign: 'center' },
  deleteHeader: {
    width: 30,
    height: 30,
    borderRadius: radii.sm,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.dangerMuted,
    transitionDuration: '150ms',
  } as object,
  deleteHeaderHovered: { backgroundColor: '#F7CCC7' },
  homeBack: { paddingHorizontal: spacing.md, paddingVertical: spacing.xs },
  deleteHeaderWrap: { position: 'relative', marginRight: 12 },
  // Sous le bouton (il est en haut de l'écran), aligné à droite.
  deleteTooltip: {
    position: 'absolute',
    top: 36,
    right: 0,
    backgroundColor: colors.text,
    borderRadius: radii.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
  },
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
