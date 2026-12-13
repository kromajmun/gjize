import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { ArrowLeftIcon, CloseIcon, MoreIcon } from './Icons';
import { colors, fonts, spacing } from '../lib/theme';

/**
 * En-tête mobile de la fiche recette : la photo en pleine largeur, avec le
 * retour et le bouton « ⋯ » (qui déplie le bandeau d'actions) en haut, le type de plat et le titre en bas, posés sur
 * un dégradé sombre pour rester lisibles quelle que soit la photo.
 */
export function RecipePhotoHeader({
  uri,
  title,
  mealLabel,
  onBack,
  actions,
  seal,
  wide,
  children,
}: {
  uri: string;
  title: string;
  mealLabel: string;
  onBack: () => void;
  actions: React.ReactNode; // boutons du bandeau (planifier, partager, favori)
  seal?: React.ReactNode; // sceau « validée », en bas à droite de la photo
  wide?: boolean; // grand écran : bandeau paysage aux coins arrondis, titre plus grand
  children?: React.ReactNode; // sous le titre (icônes saisons / régime)
}) {
  const insets = useSafeAreaInsets();
  const [actionsOpen, setActionsOpen] = useState(false);
  // Largeur des boutons du bandeau, mesurée : le bandeau s'ouvre de la droite
  // vers la gauche en passant de la taille du bouton « ⋯ » à toute sa largeur.
  const [actionsWidth, setActionsWidth] = useState(0);
  const progress = useRef(new Animated.Value(0)).current;
  const setActions = (next: boolean) => {
    setActionsOpen(next);
    Animated.timing(progress, {
      toValue: next ? 1 : 0,
      duration: 260,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();
  };
  const toggleActions = () => setActions(!actionsOpen);
  // Ordinateur : le bandeau s'ouvre au survol et se referme peu après que la
  // souris l'a quitté (le petit délai évite qu'il claque en frôlant le bord).
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clearCloseTimer = () => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    closeTimer.current = null;
  };
  useEffect(() => clearCloseTimer, []);
  // Souris détectée (ordinateur) : le bandeau vit au survol, sans croix.
  const [hoverMode, setHoverMode] = useState(false);
  const onPillHoverIn = () => {
    clearCloseTimer();
    if (!hoverMode) setHoverMode(true);
    if (!actionsOpen) setActions(true);
  };
  const onPillHoverOut = () => {
    clearCloseTimer();
    closeTimer.current = setTimeout(() => setActions(false), 350);
  };

  // Flèche retour : glisse un peu vers la gauche au survol, un peu plus à l'appui.
  const arrowShift = useRef(new Animated.Value(0)).current;
  const nudgeArrow = (to: number) =>
    Animated.spring(arrowShift, { toValue: to, speed: 28, bounciness: 10, useNativeDriver: false }).start();
  // Ouvert : les actions, plus la croix au toucher ; au survol, juste les actions
  // (la croix ne servirait à rien : il suffit de sortir du bandeau pour le fermer).
  const pillWidth = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [BUTTON, actionsWidth + (hoverMode ? HOVER_END_PADDING : BUTTON)],
  });
  const toggleOpacity = progress.interpolate({ inputRange: [0, 0.6, 1], outputRange: [1, 0, 0] });
  return (
    <View style={[styles.wrap, wide && styles.wrapWide]}>
      <Image source={{ uri }} style={StyleSheet.absoluteFill} />
      {/* Dégradé : transparent en haut, sombre en bas, sous le titre. */}
      <Svg width="100%" height="100%" preserveAspectRatio="none" style={StyleSheet.absoluteFill} pointerEvents="none">
        <Defs>
          <LinearGradient id="photoHeaderShade" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#000" stopOpacity={0.3} />
            <Stop offset="0.2" stopColor="#000" stopOpacity={0} />
            <Stop offset="0.38" stopColor="#2A0812" stopOpacity={0} />
            <Stop offset="0.7" stopColor="#2A0812" stopOpacity={0.6} />
            <Stop offset="1" stopColor="#2A0812" stopOpacity={0.92} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill="url(#photoHeaderShade)" />
      </Svg>

      <View style={[styles.topBar, wide && styles.topBarWide, { top: insets.top + (wide ? spacing.xl : spacing.md) }]}>
        <Pressable
          onPress={onBack}
          onHoverIn={() => nudgeArrow(-4)}
          onHoverOut={() => nudgeArrow(0)}
          onPressIn={() => nudgeArrow(-7)}
          onPressOut={() => nudgeArrow(0)}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Retour"
          style={({ pressed }) => [styles.roundButton, pressed && { opacity: 0.7 }]}
        >
          <Animated.View style={{ transform: [{ translateX: arrowShift }] }}>
            <ArrowLeftIcon color={colors.accent} size={22} />
          </Animated.View>
        </Pressable>
        {/* Survol géré par pointerenter / pointerleave : un Pressable parent ne
            reçoit pas le survol quand ses enfants sont eux-mêmes des Pressable. */}
        <Animated.View
          style={[styles.pill, { width: pillWidth }]}
          {...({
            onPointerEnter: (e: { nativeEvent: { pointerType?: string } }) => {
              if (e.nativeEvent.pointerType === 'mouse') onPillHoverIn();
            },
            onPointerLeave: (e: { nativeEvent: { pointerType?: string } }) => {
              if (e.nativeEvent.pointerType === 'mouse') onPillHoverOut();
            },
          } as object)}
        >
          <View
            style={[styles.pillActions, { marginRight: hoverMode ? HOVER_END_PADDING : BUTTON }]}
            onLayout={(e) => setActionsWidth(e.nativeEvent.layout.width)}
            pointerEvents={actionsOpen ? 'auto' : 'none'}
            accessibilityElementsHidden={!actionsOpen}
            importantForAccessibility={actionsOpen ? 'auto' : 'no-hide-descendants'}
          >
            {actions}
          </View>
          {hoverMode ? (
            // Ordinateur : « ⋯ » s'efface pendant que les actions glissent dessous.
            <Animated.View
              style={[styles.pillToggle, styles.toggleOverlay, styles.toggleCover, { opacity: toggleOpacity }]}
              pointerEvents="none"
              accessibilityElementsHidden
            >
              <MoreIcon color={colors.accent} size={20} />
            </Animated.View>
          ) : (
            <Pressable
              onPress={toggleActions}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={actionsOpen ? 'Fermer les actions' : 'Actions'}
              accessibilityState={{ expanded: actionsOpen }}
              style={({ pressed }) => [styles.pillToggle, styles.toggleOverlay, pressed && { opacity: 0.7 }]}
            >
              {/* Les deux icônes restent montées (on joue sur l'opacité) : retirer
                  l'élément sous la souris ferait croire au navigateur qu'elle est
                  sortie du bandeau. */}
              <View style={[styles.toggleIcon, { opacity: actionsOpen ? 0 : 1 }]}>
                <MoreIcon color={colors.accent} size={20} />
              </View>
              <View style={[styles.toggleIcon, { opacity: actionsOpen ? 1 : 0 }]}>
                <CloseIcon color={colors.accent} size={18} />
              </View>
            </Pressable>
          )}
        </Animated.View>
      </View>

      <View style={[styles.bottom, wide && styles.bottomWide]}>
        <Text style={styles.eyebrow}>{mealLabel}</Text>
        <Text style={[styles.title, wide && styles.titleWide]}>{title}</Text>
        {/* Le sceau est sur la ligne des icônes : on lui laisse la place à droite. */}
        {children ? <View style={[styles.below, seal ? { paddingRight: 48 } : null]}>{children}</View> : null}
      </View>
      {seal ? <View style={[styles.seal, wide && styles.sealWide]}>{seal}</View> : null}
    </View>
  );
}

const BUTTON = 44;
const HOVER_END_PADDING = 6;

const styles = StyleSheet.create({
  toggleIcon: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  wrap: {
    width: '100%',
    aspectRatio: 4 / 5,
    backgroundColor: colors.accentMuted,
    borderBottomLeftRadius: 32,
    borderBottomRightRadius: 32,
    overflow: 'hidden',
    justifyContent: 'flex-end',
  },
  // Grand écran : photo recadrée en paysage dans la colonne, coins arrondis.
  wrapWide: {
    aspectRatio: 16 / 10,
    borderRadius: 32,
    marginTop: spacing.lg,
    marginHorizontal: spacing.lg,
    width: 'auto',
  },
  topBarWide: { left: spacing.xl, right: spacing.xl },
  bottomWide: { paddingHorizontal: spacing.xl, paddingBottom: spacing.xl },
  titleWide: { fontSize: 42, lineHeight: 46, letterSpacing: -0.9 },
  sealWide: { right: spacing.xl, bottom: spacing.xl - 4 },
  topBar: {
    zIndex: 5,
    position: 'absolute',
    left: spacing.lg,
    right: spacing.lg,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  // Bandeau d'actions : fermé, c'est un simple bouton rond « ⋯ » ; ouvert, il
  // s'étire vers la gauche et dévoile les boutons, la croix restant à droite.
  pill: {
    height: BUTTON,
    borderRadius: BUTTON / 2,
    backgroundColor: 'rgba(253, 236, 239, 0.94)',
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    overflow: 'hidden',
  },
  pillActions: { flexDirection: 'row', alignItems: 'center', paddingLeft: 6, flexShrink: 0 },
  // Posé à droite par-dessus les actions (elles glissent dessous à l'ouverture).
  toggleOverlay: { position: 'absolute', right: 0, top: 0 },
  toggleCover: { backgroundColor: 'rgb(253, 236, 239)', borderRadius: BUTTON / 2 },
  pillToggle: { width: BUTTON, height: BUTTON, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  roundButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(253, 236, 239, 0.94)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bottom: { padding: spacing.lg, paddingBottom: spacing.xl, gap: spacing.sm },
  below: { marginTop: spacing.xs },
  seal: { position: 'absolute', right: spacing.lg, bottom: spacing.xl - 4 },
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
    color: '#FFF8F6',
    lineHeight: 35,
    letterSpacing: -0.6,
  },
});
