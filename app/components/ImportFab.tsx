import { useRef } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text } from 'react-native';
import { PlusIcon } from './Icons';
import { colors, fonts, radii, shadows, spacing } from '../lib/theme';

// Largeur max du libellé « Importer » quand le bouton est déplié.
const FAB_LABEL_WIDTH = 84;

/**
 * Bouton rond « + » qui se déplie en « + Importer » au survol (ou au focus
 * clavier). Sur mobile, pas de survol : il reste un simple « + ».
 */
export function ImportFab({ onPress }: { onPress: () => void }) {
  const open = useRef(new Animated.Value(0)).current;
  const animate = (to: number) =>
    Animated.timing(open, {
      toValue: to,
      duration: 220,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();

  return (
    <Pressable
      onPress={onPress}
      onHoverIn={() => animate(1)}
      onHoverOut={() => animate(0)}
      onFocus={() => animate(1)}
      onBlur={() => animate(0)}
      accessibilityRole="button"
      accessibilityLabel="Importer une recette"
      style={({ pressed }) => [styles.fab, pressed && styles.fabPressed]}
    >
      <PlusIcon color={colors.text} size={22} />
      <Animated.View
        style={{
          overflow: 'hidden',
          maxWidth: open.interpolate({ inputRange: [0, 1], outputRange: [0, FAB_LABEL_WIDTH] }),
          marginLeft: open.interpolate({ inputRange: [0, 1], outputRange: [0, spacing.sm] }),
          opacity: open,
        }}
      >
        <Text style={styles.fabText} numberOfLines={1}>
          Importer
        </Text>
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fab: {
    position: 'absolute',
    bottom: spacing.lg,
    right: spacing.xl,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.pop,
    // 22 (icône) + 2 × 17 = 56 : un carré arrondi quand le bouton est replié.
    height: 56,
    minWidth: 56,
    paddingHorizontal: 17,
    borderRadius: radii.md + 2,
    ...shadows.pop,
    zIndex: 10,
  },
  fabPressed: { opacity: 0.85 },
  fabText: { color: colors.text, fontSize: 16, fontFamily: fonts.bold },
});
