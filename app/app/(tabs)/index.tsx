import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import {
  ActivityIndicator,
  Animated,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { api, RecipeSummary } from '../../lib/api';
import { getPendingImport } from '../../lib/pendingImport';
import { currentSeason, formatDuration, shuffle, totalMinutesOf } from '../../lib/recipes';
import { SEASON_LABELS } from '../../lib/seasons';
import { ImportFab } from '../../components/ImportFab';
import { SeasonHero } from '../../components/SeasonHero';
import { ClockIcon, HeartIcon, PotIcon } from '../../components/Icons';
import { colors, fonts, radii, shadows, spacing } from '../../lib/theme';

const catRamen = require('../../assets/images/cat-ramen.png');
// Largeur / hauteur du visuel (297 × 388 px) et largeur affichée dans le bouton.
const CAT_RAMEN_RATIO = 297 / 388;
const CTA_CAT_WIDTH = 92;

const MAX_WIDTH = 1200;
const WIDE_BREAKPOINT = 900;
const SIDEBAR_WIDTH = 340;
const FAVORITES_PREVIEW = 8;
const SEASONAL_COUNT = 3;

// Accueil, en deux colonnes sur grand écran :
// - au centre, la bannière de saison, 3 recettes de saison et « On mange quoi ? » ;
// - à droite, la liste verticale des favoris.
// Sur téléphone, tout s'empile (favoris en dernier).
export default function HomeScreen() {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const wide = width >= WIDE_BREAKPOINT;

  // Appli relancée pendant un import : on rouvre l'écran d'import, qui le reprend.
  useEffect(() => {
    if (getPendingImport()) router.push('/import');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const { data, isLoading, error, refetch, isRefetching } = useQuery({
    queryKey: ['recipes'],
    queryFn: api.listRecipes,
  });

  const favorites = useMemo(() => (data ?? []).filter((r) => r.is_favorite), [data]);

  const season = currentSeason();
  const seasonal = useMemo(
    () => (data ?? []).filter((r) => r.status !== 'rejected' && r.seasons?.includes(season)),
    [data, season],
  );
  // Tirage au hasard de 3 recettes de saison, refait à chaque chargement de
  // la page (et au « tirer pour rafraîchir »). On garde les ids tirés pour
  // qu'un simple rechargement de la liste (ex. après un ♥) ne re-mélange pas.
  const [pickIds, setPickIds] = useState<string[]>([]);
  useEffect(() => {
    if (pickIds.length === 0 && seasonal.length > 0) {
      setPickIds(shuffle(seasonal).slice(0, SEASONAL_COUNT).map((r) => r.id));
    }
  }, [pickIds.length, seasonal]);
  const seasonPicks = useMemo(() => {
    const byId = new Map(seasonal.map((r) => [r.id, r]));
    return pickIds.map((id) => byId.get(id)).filter((r): r is RecipeSummary => !!r);
  }, [pickIds, seasonal]);

  const onRefresh = () => {
    setPickIds([]);
    refetch();
  };

  const openRecipe = (id: string) => router.push(`/recipe/${id}`);

  if (isLoading) {
    return (
      <View style={[styles.container, styles.center]}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }

  const main = (
    <View style={styles.main}>
      {error ? (
        <Text style={styles.error}>Impossible de charger les recettes : {(error as Error).message}</Text>
      ) : null}

      <SeasonHero season={season} onPress={() => router.navigate(`/ingredients?saison=${season}`)} />

      {/* 3 recettes de saison */}
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>À cuisiner cet {SEASON_LABELS[season].label.toLowerCase()}</Text>
      </View>
      {seasonPicks.length > 0 ? (
        <View style={styles.seasonRow}>
          {seasonPicks.map((r) => (
            <SeasonRecipeCard key={r.id} recipe={r} compact={!wide} onPress={() => openRecipe(r.id)} />
          ))}
          {/* Cases vides pour garder la largeur des cartes s'il y en a moins de 3 */}
          {Array.from({ length: SEASONAL_COUNT - seasonPicks.length }, (_, i) => (
            <View key={`pad${i}`} style={{ flex: 1 }} />
          ))}
        </View>
      ) : (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyEmoji}>{SEASON_LABELS[season].emoji}</Text>
          <Text style={styles.emptyText}>
            Aucune recette taguée « {SEASON_LABELS[season].label} » pour l'instant.
          </Text>
        </View>
      )}

      {/* On mange quoi ? */}
      <Pressable
        onPress={() => router.push('/inspiration')}
        disabled={!data || data.length === 0}
        accessibilityRole="button"
        style={({ pressed }) => [
          styles.cta,
          !wide && styles.ctaCompact,
          pressed && styles.ctaPressed,
          (!data || data.length === 0) && { opacity: 0.5 },
        ]}
      >
        {/* Le chat aux ramens dépasse du bouton, comme un écusson cousu dessus */}
        <Image source={catRamen} style={styles.ctaCat} resizeMode="contain" />
        <View style={{ flex: 1 }}>
          <Text style={[styles.ctaTitle, !wide && styles.ctaTitleCompact]} numberOfLines={1}>
            On mange quoi ?
          </Text>
          <Text style={styles.ctaSubtitle}>Panne d'inspi ? Swipe des idées au hasard</Text>
        </View>
        <Text style={styles.ctaArrow}>→</Text>
      </Pressable>
    </View>
  );

  const sidebar = (
    <FavoritesPanel
      favorites={favorites}
      style={wide ? styles.sidebarWide : styles.sidebarStacked}
      onOpen={openRecipe}
      onSeeAll={() => router.navigate('/recherche?favoris=1')}
    />
  );

  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={[styles.content, wide && styles.contentWide]}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={onRefresh} tintColor={colors.accent} />}
      >
        {main}
        {sidebar}
      </ScrollView>
      <ImportFab onPress={() => router.push('/import')} />
    </View>
  );
}

function Thumbnail({ uri, style, iconSize }: { uri: string | null; style: object; iconSize: number }) {
  return uri ? (
    <Image source={{ uri }} style={style} />
  ) : (
    <View style={[style, styles.placeholder]}>
      <PotIcon color={colors.accent} size={iconSize} strokeWidth={1.6} />
    </View>
  );
}

function SeasonRecipeCard({
  recipe,
  compact,
  onPress,
}: {
  recipe: RecipeSummary;
  compact: boolean;
  onPress: () => void;
}) {
  const minutes = totalMinutesOf(recipe);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="link"
      accessibilityLabel={recipe.title}
      style={({ pressed }) => [styles.seasonCard, pressed && styles.pressed]}
    >
      <Thumbnail
        uri={recipe.thumbnail_url}
        style={[styles.seasonImage, !compact && { aspectRatio: 4 / 3 }]}
        iconSize={compact ? 28 : 40}
      />
      <View style={[styles.seasonBody, compact && styles.seasonBodyCompact]}>
        <Text style={[styles.seasonTitle, compact && styles.seasonTitleCompact]} numberOfLines={compact ? 3 : 2}>
          {recipe.title}
        </Text>
        {minutes ? (
          <View style={styles.metaItem}>
            <ClockIcon color={colors.textMuted} size={compact ? 12 : 14} />
            <Text style={[styles.metaText, compact && { fontSize: 11 }]}>{formatDuration(minutes)}</Text>
          </View>
        ) : null}
      </View>
    </Pressable>
  );
}

function FavoritesPanel({
  favorites,
  style,
  onOpen,
  onSeeAll,
}: {
  favorites: RecipeSummary[];
  style: object;
  onOpen: (id: string) => void;
  onSeeAll: () => void;
}) {
  return (
    <View style={[styles.panel, style]}>
      <View style={styles.panelHeader}>
        <Text style={styles.panelTitle}>Favoris</Text>
        {favorites.length > 0 ? (
          <Pressable onPress={onSeeAll} hitSlop={8} accessibilityRole="link">
            <Text style={styles.panelLink}>Tout voir ({favorites.length})</Text>
          </Pressable>
        ) : null}
      </View>
      {favorites.length === 0 ? (
        <View style={styles.panelEmpty}>
          <HeartIcon color={colors.accent} size={20} />
          <Text style={styles.emptyText}>
            Touche le cœur d'une recette pour l'épingler ici.
          </Text>
        </View>
      ) : (
        <View style={styles.favList}>
          {favorites.slice(0, FAVORITES_PREVIEW).map((r) => (
            <FavoriteRow key={r.id} recipe={r} onPress={() => onOpen(r.id)} />
          ))}
        </View>
      )}
    </View>
  );
}

// Ligne de favori : au survol (ou au toucher sur mobile) la ligne s'éclaire et
// le petit carré « → » se déploie en pastille « C'est parti ! → ».
const GO_LABEL_WIDTH = 92;

function FavoriteRow({ recipe, onPress }: { recipe: RecipeSummary; onPress: () => void }) {
  const [active, setActive] = useState(false);
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(progress, {
      toValue: active ? 1 : 0,
      duration: 180,
      useNativeDriver: false, // largeur et couleurs : pas animables nativement
    }).start();
  }, [active, progress]);

  const labelWidth = progress.interpolate({ inputRange: [0, 1], outputRange: [0, GO_LABEL_WIDTH] });
  const goBg = progress.interpolate({ inputRange: [0, 1], outputRange: [colors.bg, colors.accent] });
  const rowBg = progress.interpolate({ inputRange: [0, 1], outputRange: [colors.surface, colors.bg] });
  const rowBorder = progress.interpolate({ inputRange: [0, 1], outputRange: [colors.border, colors.pop] });
  const arrowColor = active ? colors.onAccent : colors.accent;

  return (
    <Pressable
      onPress={onPress}
      onHoverIn={() => setActive(true)}
      onHoverOut={() => setActive(false)}
      onPressIn={() => setActive(true)}
      onPressOut={() => setActive(false)}
      accessibilityRole="link"
      accessibilityLabel={`${recipe.title}, c'est parti !`}
    >
      <Animated.View style={[styles.favRow, { backgroundColor: rowBg, borderColor: rowBorder }]}>
        <Thumbnail uri={recipe.thumbnail_url} style={styles.favThumb} iconSize={18} />
        <Text style={styles.favTitle} numberOfLines={1}>
          {recipe.title}
        </Text>
        <Animated.View style={[styles.favGo, { backgroundColor: goBg }]}>
          <Animated.View style={{ width: labelWidth, opacity: progress, overflow: 'hidden' }}>
            <Text style={styles.favGoLabel} numberOfLines={1}>
              C'est parti !
            </Text>
          </Animated.View>
          <Text style={[styles.favGoText, { color: arrowColor }]}>→</Text>
        </Animated.View>
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  center: { alignItems: 'center', justifyContent: 'center' },
  content: {
    width: '100%',
    maxWidth: MAX_WIDTH,
    alignSelf: 'center',
    padding: spacing.lg,
    // Place sous le dernier bloc pour le bouton flottant d'import.
    paddingBottom: 96,
    gap: spacing.xl,
  },
  contentWide: { flexDirection: 'row', alignItems: 'flex-start', padding: spacing.xl, paddingBottom: 96 },
  main: { flex: 1, minWidth: 0 },
  error: { color: colors.danger, fontFamily: fonts.medium, marginBottom: spacing.md },
  pressed: { opacity: 0.85, transform: [{ scale: 0.98 }] },
  placeholder: { alignItems: 'center', justifyContent: 'center', backgroundColor: colors.accentMuted },

  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: spacing.md,
    marginTop: spacing.xl,
    marginBottom: spacing.md,
  },
  sectionTitle: {
    flexShrink: 1,
    fontFamily: fonts.display,
    fontSize: 22,
    letterSpacing: -0.4,
    color: colors.accent,
  },

  emptyCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: radii.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderStyle: 'dashed',
  },
  emptyEmoji: { fontSize: 22 },
  emptyText: { flex: 1, fontFamily: fonts.regular, fontSize: 14, color: colors.textMuted, lineHeight: 20 },

  // 3 recettes de saison côte à côte
  seasonRow: { flexDirection: 'row', gap: spacing.md },
  seasonCard: {
    flex: 1,
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    overflow: 'hidden',
    ...shadows.soft,
  },
  seasonImage: { width: '100%', aspectRatio: 4 / 5, backgroundColor: colors.accentMuted },
  seasonBody: { flex: 1, padding: spacing.md, gap: spacing.xs + 2, justifyContent: 'space-between' },
  seasonBodyCompact: { padding: spacing.sm },
  seasonTitle: { fontFamily: fonts.displaySemi, fontSize: 16, lineHeight: 21, color: colors.text },
  seasonTitleCompact: { fontSize: 13, lineHeight: 17 },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  metaText: { fontFamily: fonts.medium, fontSize: 13, color: colors.textMuted },

  cta: {
    // Place pour la tête du chat qui dépasse au-dessus du bouton.
    marginTop: spacing.xl + 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.lg + 2,
    paddingRight: spacing.xl,
    paddingLeft: CTA_CAT_WIDTH + spacing.lg * 2,
    borderRadius: radii.md,
    backgroundColor: colors.accent,
    ...shadows.button,
  },
  // Téléphone : bouton plus bas, la tête du chat dépasse d'environ 35 px.
  ctaCompact: { marginTop: spacing.lg + 36, paddingVertical: spacing.md, paddingRight: spacing.lg },
  ctaTitleCompact: { fontSize: 20 },
  ctaPressed: { transform: [{ translateY: 3 }], boxShadow: `0px 1px 0px ${colors.text}` },
  ctaCat: {
    position: 'absolute',
    left: spacing.lg,
    bottom: -6,
    width: CTA_CAT_WIDTH,
    height: CTA_CAT_WIDTH / CAT_RAMEN_RATIO,
    transform: [{ rotate: '-6deg' }],
  },
  ctaTitle: { fontFamily: fonts.display, fontSize: 22, color: colors.onAccent, letterSpacing: -0.3 },
  ctaSubtitle: { fontFamily: fonts.medium, fontSize: 13, color: colors.accentMuted, marginTop: 1 },
  ctaArrow: { fontFamily: fonts.display, fontSize: 24, color: colors.onAccent },

  // Panneau favoris (colonne de droite sur grand écran)
  panel: {
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    padding: spacing.xl,
    ...shadows.soft,
  },
  sidebarWide: { width: SIDEBAR_WIDTH, alignSelf: 'stretch' },
  sidebarStacked: { padding: spacing.lg },
  panelHeader: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    marginBottom: spacing.lg,
  },
  panelTitle: { fontFamily: fonts.display, fontSize: 22, letterSpacing: -0.4, color: colors.text },
  panelLink: { fontFamily: fonts.semibold, fontSize: 14, color: colors.textMuted },
  panelEmpty: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  favList: { gap: spacing.sm },
  favRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.sm,
    paddingRight: spacing.sm,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  favThumb: { width: 40, height: 40, borderRadius: radii.sm, backgroundColor: colors.accentMuted },
  favTitle: { flex: 1, fontFamily: fonts.semibold, fontSize: 14, color: colors.text },
  favGo: {
    minWidth: 30,
    height: 30,
    paddingHorizontal: 8,
    borderRadius: radii.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.bg,
  },
  favGoText: { fontFamily: fonts.bold, fontSize: 15, color: colors.accent },
  favGoLabel: { fontFamily: fonts.bold, fontSize: 13, color: colors.onAccent, width: GO_LABEL_WIDTH },
});
