import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { colors, fonts, radii, spacing } from '../lib/theme';

const SIZE = 40;

/** Contour de sceau festonné (12 lobes), dans un carré de 44. */
const ROSETTE = (() => {
  const n = 12;
  const c = 22;
  const outer = 21.5;
  const inner = 18;
  const pt = (r: number, a: number) => `${(c + r * Math.cos(a)).toFixed(2)} ${(c + r * Math.sin(a)).toFixed(2)}`;
  const step = (2 * Math.PI) / n;
  let d = `M${pt(inner, -Math.PI / 2)}`;
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 + i * step;
    d += ` Q${pt(outer + 2.2, a + step / 2)} ${pt(inner, a + step)}`;
  }
  return `${d} Z`;
})();

/**
 * Petit sceau « recette validée », posé en bas à droite de la photo.
 * Non validée par défaut (sceau clair, coche grise) ; un toucher la valide
 * (sceau basilic, coche blanche), un second la remet « à tester ».
 */
export function ValidationSeal({
  validated,
  onToggle,
  disabled,
}: {
  validated: boolean;
  onToggle: () => void;
  disabled?: boolean;
}) {
  const [showTip, setShowTip] = useState(false);
  const label = validated ? 'Recette validée' : 'Non validée : toucher pour valider';
  return (
    <View style={styles.wrap}>
      <Pressable
        onPress={onToggle}
        disabled={disabled}
        onHoverIn={() => setShowTip(true)}
        onHoverOut={() => setShowTip(false)}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel={validated ? 'Recette validée. Toucher pour la remettre à tester' : 'Valider la recette'}
        accessibilityState={{ checked: validated }}
        style={({ pressed }) => [pressed && { transform: [{ scale: 0.9 }] }]}
      >
        <Svg width={SIZE} height={SIZE} viewBox="0 0 44 44">
          <Path
            d={ROSETTE}
            fill={validated ? colors.success : 'rgba(255, 252, 250, 0.92)'}
            stroke={validated ? '#FFFFFF' : 'rgba(138, 74, 90, 0.45)'}
            strokeWidth={1.4}
            strokeDasharray={validated ? undefined : '2.5 2.5'}
          />
          <Path
            d="M15.5 22.5l4.5 4.5 8.5-9"
            fill="none"
            stroke={validated ? '#FFFFFF' : 'rgba(138, 74, 90, 0.55)'}
            strokeWidth={2.6}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </Svg>
      </Pressable>
      {showTip && (
        <View style={styles.tooltip} pointerEvents="none">
          <Text style={styles.tooltipText}>{label}</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'relative', alignItems: 'flex-end' },
  tooltip: {
    position: 'absolute',
    bottom: SIZE + 6,
    right: 0,
    backgroundColor: colors.text,
    borderRadius: radii.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
  },
  tooltipText: { color: colors.onAccent, fontFamily: fonts.semibold, fontSize: 12, whiteSpace: 'nowrap' } as object,
});
