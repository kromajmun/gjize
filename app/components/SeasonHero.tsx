import { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  LayoutChangeEvent,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Svg, { Circle, Defs, G, Line, LinearGradient, Rect, Stop } from 'react-native-svg';
import type { Season } from '../lib/api';
import { fonts, radii, spacing } from '../lib/theme';

// Bannière « Saison » de l'accueil : dégradé aux couleurs de la saison,
// particules (neige, pollen, poussière de soleil, feuilles) et grand motif
// décoratif à droite, façon carte de bienvenue.
type Theme = {
  from: string;
  to: string;
  text: string;
  sub: string;
  particle: string;
  title: string;
  tagline: string;
  emoji: string;
};

const THEMES: Record<Season, Theme> = {
  hiver: {
    from: '#1F4F8F',
    to: '#79B3E3',
    text: '#FFFFFF',
    sub: '#DCEBFA',
    particle: '#FFFFFF',
    title: 'Hiver',
    tagline: 'Soupes, gratins et plats qui réchauffent',
    emoji: '❄️',
  },
  printemps: {
    from: '#3F7A44',
    to: '#A9D79A',
    text: '#FFFFFF',
    sub: '#E6F4DF',
    particle: '#FBD9E6',
    title: 'Printemps',
    tagline: 'Asperges, petits pois et premières fraises',
    emoji: '🌱',
  },
  ete: {
    from: '#D9731A',
    to: '#FFD36B',
    text: '#FFFFFF',
    sub: '#FFF1D2',
    particle: '#FFF6DA',
    title: 'Été',
    tagline: 'Tomates, courgettes et repas en terrasse',
    emoji: '☀️',
  },
  automne: {
    from: '#7A2E12',
    to: '#E0954A',
    text: '#FFFFFF',
    sub: '#FBE2CF',
    particle: '#F6C07A',
    title: 'Automne',
    tagline: 'Courges, champignons et plats mijotés',
    emoji: '🍂',
  },
};

// Positions fixes (en % de la bannière) pour que la neige ne « saute » pas
// à chaque rendu. [x, y, rayon]
const PARTICLES: [number, number, number][] = [
  [4, 18, 2], [9, 72, 3], [14, 40, 1.5], [19, 88, 2], [23, 10, 2.5], [28, 58, 1.5],
  [33, 30, 3], [37, 80, 2], [42, 14, 1.5], [46, 50, 2.5], [51, 90, 1.5], [55, 25, 2],
  [59, 66, 3], [63, 8, 1.5], [66, 44, 2], [70, 84, 2.5], [74, 20, 1.5], [78, 60, 2],
  [83, 12, 3], [87, 76, 1.5], [91, 36, 2], [95, 92, 2.5], [97, 54, 1.5], [12, 6, 1.5],
];

// Petits flocons dessinés (6 branches) parmi les particules, en hiver.
const FLAKES: [number, number, number][] = [
  // Gardés hors de la zone du texte (gauche, milieu en hauteur).
  [52, 80, 6], [58, 14, 5], [36, 9, 5], [3, 92, 4], [68, 88, 5],
];

function Snowflake({ cx, cy, r, color, width = 1.6 }: { cx: number; cy: number; r: number; color: string; width?: number }) {
  const arms = [0, 60, 120];
  const branch = r * 0.38;
  return (
    <G stroke={color} strokeWidth={width} strokeLinecap="round">
      {arms.map((deg) => {
        const a = (deg * Math.PI) / 180;
        const dx = Math.cos(a) * r;
        const dy = Math.sin(a) * r;
        return <Line key={deg} x1={cx - dx} y1={cy - dy} x2={cx + dx} y2={cy + dy} />;
      })}
      {/* Petites branches en V au bout de chaque bras */}
      {[0, 60, 120, 180, 240, 300].map((deg) => {
        const a = (deg * Math.PI) / 180;
        const tx = cx + Math.cos(a) * r * 0.62;
        const ty = cy + Math.sin(a) * r * 0.62;
        return [-45, 45].map((off) => {
          const b = ((deg + off) * Math.PI) / 180;
          return (
            <Line
              key={`${deg}${off}`}
              x1={tx}
              y1={ty}
              x2={tx + Math.cos(b) * branch}
              y2={ty + Math.sin(b) * branch}
            />
          );
        });
      })}
    </G>
  );
}

// Durée d'un « tour » de l'horloge de la neige : un flocon lent traverse la
// bannière une fois par tour, un rapide deux fois.
const SNOW_CYCLE_MS = 16000;

/**
 * Neige qui tombe en boucle, avec un léger balancement. Une seule horloge
 * (0 → 1) pilote tous les flocons ; chacun part d'une hauteur différente et
 * revient en haut grâce au modulo, sans à-coup.
 * Rien ne bouge si l'appareil demande de réduire les animations.
 */
function Snowfall({ width, height, color }: { width: number; height: number; color: string }) {
  const clock = useRef(new Animated.Value(0)).current;
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setReduceMotion).catch(() => {});
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (reduceMotion) return;
    const loop = Animated.loop(
      Animated.timing(clock, {
        toValue: 1,
        duration: SNOW_CYCLE_MS,
        easing: Easing.linear,
        useNativeDriver: Platform.OS !== 'web',
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [clock, reduceMotion]);

  // Position 0 → 1 du flocon dans sa chute (vitesse entière pour boucler net).
  const progressOf = (offset: number, speed: number) =>
    Animated.modulo(Animated.add(Animated.multiply(clock, speed), offset), 1);

  const dots = PARTICLES.map(([x, y, r], i) => ({ x, y, r, i, flake: false }));
  const flakes = FLAKES.map(([x, y, r], i) => ({ x, y, r, i: i + dots.length, flake: true }));

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {[...dots, ...flakes].map(({ x, y, r, i, flake }) => {
        const p = progressOf(y / 100, flake ? 1 : i % 3 === 0 ? 2 : 1);
        const sway = 3 + (i % 3) * 2;
        const box = flake ? r * 2 + 4 : r * 2;
        const transform = [
          { translateY: p.interpolate({ inputRange: [0, 1], outputRange: [-box - 4, height + 4] }) },
          {
            translateX: p.interpolate({
              inputRange: [0, 0.25, 0.5, 0.75, 1],
              outputRange: [0, sway, 0, -sway, 0],
            }),
          },
          // Flocon à 6 branches : un sixième de tour boucle sans saut visible.
          ...(flake ? [{ rotate: p.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '60deg'] }) }] : []),
        ];
        return (
          <Animated.View
            key={i}
            style={{
              position: 'absolute',
              top: 0,
              left: (x / 100) * width - box / 2,
              width: box,
              height: box,
              opacity: flake ? 0.9 : 0.55 + (i % 3) * 0.15,
              transform,
            }}
          >
            {flake ? (
              <Svg width={box} height={box}>
                <Snowflake cx={box / 2} cy={box / 2} r={r} color={color} width={1.3} />
              </Svg>
            ) : (
              <View style={{ width: box, height: box, borderRadius: r, backgroundColor: color }} />
            )}
          </Animated.View>
        );
      })}
    </View>
  );
}

export function SeasonHero({ season, onPress }: { season: Season; onPress?: () => void }) {
  const theme = THEMES[season];
  const [size, setSize] = useState({ width: 0, height: 0 });
  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (width !== size.width || height !== size.height) setSize({ width, height });
  };
  const { width: w, height: h } = size;
  // Grand motif décoratif, ancré à droite et à moitié hors du cadre.
  const compact = w < 520;
  const big = h * (compact ? 0.5 : 0.62);
  // Sur téléphone, le motif dépasse davantage du bord pour laisser place au texte.
  const bigX = w - big * (compact ? 0.3 : 0.75);
  const bigY = h / 2;

  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole="link"
      accessibilityLabel={`Voir les ingrédients de saison : ${theme.title}`}
      style={({ pressed }) => [styles.hero, pressed && styles.pressed]}
      onLayout={onLayout}
    >
      {w > 0 ? (
        <Svg width={w} height={h} style={StyleSheet.absoluteFill}>
          <Defs>
            <LinearGradient id="seasonBg" x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor={theme.from} />
              <Stop offset="1" stopColor={theme.to} />
            </LinearGradient>
          </Defs>
          <Rect x={0} y={0} width={w} height={h} fill="url(#seasonBg)" />

          {/* Halos concentriques à droite */}
          <Circle cx={bigX} cy={bigY} r={big * 1.25} fill="#FFFFFF" fillOpacity={0.08} />
          <Circle cx={bigX} cy={bigY} r={big} fill="#FFFFFF" fillOpacity={0.12} />
          <Circle cx={bigX} cy={bigY} r={big * 0.74} fill="#FFFFFF" fillOpacity={0.14} />

          {season !== 'hiver' && PARTICLES.map(([x, y, r], i) => (
            <Circle
              key={i}
              cx={(x / 100) * w}
              cy={(y / 100) * h}
              r={r}
              fill={theme.particle}
              fillOpacity={0.55 + (i % 3) * 0.15}
            />
          ))}

          {season === 'hiver' ? (
            <>
              <Snowflake cx={bigX} cy={bigY} r={big * 0.5} color="#FFFFFF" width={Math.max(3, big * 0.05)} />
            </>
          ) : null}
        </Svg>
      ) : null}

      {season === 'hiver' && w > 0 ? <Snowfall width={w} height={h} color={theme.particle} /> : null}

      {/* Emoji central pour les saisons sans motif dessiné */}
      {season !== 'hiver' && w > 0 ? (
        <Text
          style={[
            styles.bigEmoji,
            { left: bigX - big * 0.4, top: bigY - big * 0.45, fontSize: big * 0.6 },
          ]}
        >
          {theme.emoji}
        </Text>
      ) : null}

      <View style={[styles.textBlock, compact && styles.textBlockCompact]}>
        <Text style={[styles.kicker, { color: theme.sub }, compact && { fontSize: 17 }]}>
          De saison en ce moment,
        </Text>
        <Text style={[styles.title, { color: theme.text }, compact && { fontSize: 40, lineHeight: 44 }]}>
          {theme.title}
        </Text>
        <Text style={[styles.tagline, { color: theme.sub }]} numberOfLines={2}>
          {theme.tagline}
        </Text>
        {onPress ? (
          <Text style={[styles.more, { color: theme.text }]}>Voir les produits de saison →</Text>
        ) : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  hero: {
    minHeight: 200,
    borderRadius: radii.lg,
    overflow: 'hidden',
    justifyContent: 'center',
  },
  textBlock: { paddingHorizontal: spacing.xxl + spacing.sm, paddingVertical: spacing.xl, maxWidth: '70%' },
  textBlockCompact: { paddingHorizontal: spacing.xl, maxWidth: '78%' },
  kicker: { fontFamily: fonts.medium, fontSize: 28, letterSpacing: -0.3 },
  title: { fontFamily: fonts.display, fontSize: 52, lineHeight: 58, letterSpacing: -1 },
  tagline: { fontFamily: fonts.medium, fontSize: 15, marginTop: spacing.xs },
  bigEmoji: { position: 'absolute', opacity: 0.9 },
  pressed: { opacity: 0.92, transform: [{ scale: 0.99 }] },
  more: { fontFamily: fonts.bold, fontSize: 14, marginTop: spacing.md },
});
