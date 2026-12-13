import { useRef, useState } from 'react';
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
  children,
}: {
  uri: string;
  title: string;
  mealLabel: string;
  onBack: () => void;
  actions: React.ReactNode; // boutons du bandeau (planifier, partager, favori)
  seal?: React.ReactNode; // sceau « validée », en bas à droite de la photo
  children?: React.ReactNode; // sous le titre (icônes saisons / régime)
}) {
  const insets = useSafeAreaInsets();
  const [actionsOpen, setActionsOpen] = useState(false);
  // Largeur des boutons du bandeau, mesurée : le bandeau s'ouvre de la droite
  // vers la gauche en passant de la taille du bouton « ⋯ » à toute sa largeur.
  const [actionsWidth, setActionsWidth] = useState(0);
  const progress = useRef(new Animated.Value(0)).current;
  const toggleActions = () => {
    const next = !actionsOpen;
    setActionsOpen(next);
    Animated.timing(progress, {
      toValue: next ? 1 : 0,
      duration: 260,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();
  };
  const pillWidth = progress.interpolate({ inputRange: [0, 1], outputRange: [BUTTON, BUTTON + actionsWidth] });
  return (
    <View style={styles.wrap}>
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

      <View style={[styles.topBar, { top: insets.top + spacing.md }]}>
        <Pressable
          onPress={onBack}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Retour"
          style={({ pressed }) => [styles.roundButton, pressed && { opacity: 0.7 }]}
        >
          <ArrowLeftIcon color={colors.accent} size={22} />
        </Pressable>
        <Animated.View style={[styles.pill, { width: pillWidth }]}>
          <View
            style={styles.pillActions}
            onLayout={(e) => setActionsWidth(e.nativeEvent.layout.width)}
            pointerEvents={actionsOpen ? 'auto' : 'none'}
            accessibilityElementsHidden={!actionsOpen}
            importantForAccessibility={actionsOpen ? 'auto' : 'no-hide-descendants'}
          >
            {actions}
          </View>
          <Pressable
            onPress={toggleActions}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={actionsOpen ? 'Fermer les actions' : 'Actions'}
            accessibilityState={{ expanded: actionsOpen }}
            style={({ pressed }) => [styles.pillToggle, pressed && { opacity: 0.7 }]}
          >
            {actionsOpen ? <CloseIcon color={colors.accent} size={18} /> : <MoreIcon color={colors.accent} size={20} />}
          </Pressable>
        </Animated.View>
      </View>

      <View style={styles.bottom}>
        <Text style={styles.eyebrow}>{mealLabel}</Text>
        <Text style={styles.title}>{title}</Text>
        {/* Le sceau est sur la ligne des icônes : on lui laisse la place à droite. */}
        {children ? <View style={[styles.below, seal ? { paddingRight: 48 } : null]}>{children}</View> : null}
      </View>
      {seal ? <View style={styles.seal}>{seal}</View> : null}
    </View>
  );
}

const BUTTON = 44;

const styles = StyleSheet.create({
  wrap: {
    width: '100%',
    aspectRatio: 4 / 5,
    backgroundColor: colors.accentMuted,
    borderBottomLeftRadius: 32,
    borderBottomRightRadius: 32,
    overflow: 'hidden',
    justifyContent: 'flex-end',
  },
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
