import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, LayoutChangeEvent, Platform, StyleSheet, Text, View } from 'react-native';
import { colors, fonts, spacing } from '../lib/theme';

const DOT = 5;
const GAP = 11; // pas entre deux points
const ROWS = 11;
const HEIGHT = ROWS * GAP;
const WAVE_MS = 2600;
// Largeur de la vague (en fraction de la largeur) et marge pour qu'elle entre
// et sorte complètement de la grille.
const WAVE_WIDTH = 0.22;
const OVERSHOOT = 0.35;

type Dot = { x: number; y: number; base: number; phase: number };

/**
 * Grille de points sur laquelle passe une vague framboise, en boucle, avec un
 * titre et un sous-titre posés dessus. Les points s'estompent vers les bords
 * (enveloppe elliptique) pour que le texte reste lisible au centre.
 */
export function DotWaveLoader({ title, subtitle }: { title: string; subtitle?: string }) {
  const [width, setWidth] = useState(0);
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.timing(progress, {
        toValue: 1,
        duration: WAVE_MS,
        easing: Easing.inOut(Easing.quad),
        useNativeDriver: Platform.OS !== 'web',
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [progress]);

  const dots = useMemo<Dot[]>(() => {
    if (!width) return [];
    const cols = Math.floor(width / GAP);
    const out: Dot[] = [];
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < cols; c++) {
        const nx = cols > 1 ? c / (cols - 1) : 0.5;
        const ny = r / (ROWS - 1);
        // Enveloppe : plein au centre, nul sur le bord de l'ellipse.
        const d = Math.hypot((nx - 0.5) / 0.5, (ny - 0.5) / 0.5);
        const base = Math.max(0, 1 - d * d);
        if (base < 0.04) continue;
        // Vague légèrement en diagonale.
        out.push({ x: c * GAP, y: r * GAP, base, phase: nx * 0.85 + ny * 0.15 });
      }
    }
    return out;
  }, [width]);

  const onLayout = (e: LayoutChangeEvent) => {
    const w = Math.round(e.nativeEvent.layout.width);
    if (w !== width) setWidth(w);
  };

  const span = 1 + OVERSHOOT * 2;

  return (
    <View style={styles.container} onLayout={onLayout} accessibilityRole="progressbar" accessibilityLabel={title}>
      <View style={styles.grid} pointerEvents="none">
        {dots.map((dot, i) => {
          // Moment (0→1) où le centre de la vague passe sur ce point.
          const center = (dot.phase + OVERSHOOT) / span;
          const half = WAVE_WIDTH / span;
          const glow = progress.interpolate({
            inputRange: [center - half, center, center + half],
            outputRange: [0, 1, 0],
            extrapolate: 'clamp',
          });
          return (
            <View key={i} style={[styles.dotWrap, { left: dot.x, top: dot.y, opacity: dot.base }]}>
              <View style={[styles.dot, styles.dotBase]} />
              <Animated.View style={[styles.dot, styles.dotGlow, { opacity: glow }]} />
            </View>
          );
        })}
      </View>
      <View style={styles.text} pointerEvents="none">
        <Text style={styles.title}>{title}</Text>
        {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    height: HEIGHT,
    marginTop: spacing.md,
    justifyContent: 'center',
    alignItems: 'center',
  },
  grid: { ...StyleSheet.absoluteFillObject },
  dotWrap: { position: 'absolute', width: DOT, height: DOT },
  dot: { ...StyleSheet.absoluteFillObject, borderRadius: DOT / 2 },
  dotBase: { backgroundColor: colors.border },
  dotGlow: { backgroundColor: colors.pop },
  text: { alignItems: 'center', gap: spacing.xs, paddingHorizontal: spacing.lg },
  title: {
    fontFamily: fonts.bold,
    fontSize: 20,
    color: colors.accent,
    textAlign: 'center',
  },
  subtitle: {
    fontFamily: fonts.regular,
    fontSize: 15,
    color: colors.textMuted,
    textAlign: 'center',
  },
});
