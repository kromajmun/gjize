import { useState, type Ref } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, fonts, radii, spacing } from '../lib/theme';

/**
 * Bouton carré arrondi des actions de la fiche (source, partage, favori).
 * Au survol : fond rosé, petit saut vers le haut, ombre pleine bordeaux et
 * infobulle `tooltip` sous le bouton (masquée quand le bouton est `active`
 * avec `hideTooltipWhenActive`, ex. menu Partager ouvert).
 * `size="sm"` : version compacte, à côté du statut dans l'en-tête de la fiche.
 */
export function IconButton({
  icon,
  label,
  onPress,
  active = false,
  tooltip,
  hideTooltipWhenActive = false,
  size = 'md',
  bare = false,
  ref,
}: {
  icon: (state: { active: boolean; hovered: boolean }) => React.ReactNode;
  label: string;
  onPress: () => void;
  active?: boolean;
  tooltip?: string;
  hideTooltipWhenActive?: boolean;
  size?: 'md' | 'sm';
  bare?: boolean; // sans fond ni bordure (dans un bandeau)
  ref?: Ref<View>;
}) {
  const [hovered, setHovered] = useState(false);
  const showTip = Boolean(tooltip) && hovered && !(hideTooltipWhenActive && active);
  return (
    <View style={[styles.wrap, showTip && { zIndex: 10 }]}>
      <Pressable
        ref={ref}
        onPress={onPress}
        hitSlop={6}
        onHoverIn={() => setHovered(true)}
        onHoverOut={() => setHovered(false)}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ selected: active }}
        style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
          styles.button,
          size === 'sm' && styles.buttonSm,
          bare && styles.bare,
          hovered && (bare ? styles.bareHovered : styles.hovered),
          active && styles.active,
          pressed && styles.pressed,
        ]}
      >
        {icon({ active, hovered })}
      </Pressable>
      {showTip && (
        <View style={[styles.tooltip, size === 'sm' && styles.tooltipSm]} pointerEvents="none">
          <Text style={styles.tooltipText}>{tooltip}</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'relative', alignItems: 'center' },
  tooltip: {
    position: 'absolute',
    top: 50,
    backgroundColor: colors.text,
    borderRadius: radii.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
  },
  tooltipSm: { top: 40 },
  tooltipText: { color: colors.onAccent, fontFamily: fonts.semibold, fontSize: 12, whiteSpace: 'nowrap' } as object,
  button: {
    width: 42,
    height: 42,
    borderRadius: radii.sm + 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.border,
    transitionDuration: '150ms',
    transitionProperty: 'transform, box-shadow, background-color, border-color',
  } as object,
  buttonSm: { width: 34, height: 34, borderRadius: radii.sm },
  hovered: {
    backgroundColor: colors.accentMuted,
    borderColor: colors.accent,
    transform: [{ translateY: -2 }, { rotate: '-4deg' }],
    boxShadow: `0px 3px 0px ${colors.accent}`,
  },
  bare: { backgroundColor: 'transparent', borderColor: 'transparent', borderRadius: 17 },
  bareHovered: { backgroundColor: 'rgba(122, 22, 49, 0.08)' },
  active: { backgroundColor: colors.accent, borderColor: colors.accent },
  pressed: { transform: [{ translateY: 1 }, { scale: 0.94 }], boxShadow: 'none' },
});
