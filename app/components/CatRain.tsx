import { ReactNode, useEffect, useMemo, useRef } from 'react';
import { Animated, Easing, Platform, StyleSheet, useWindowDimensions, View } from 'react-native';
import { ChefCatIcon } from './Icons';
import { colors } from '../lib/theme';

const CAT_COUNT = 18;
const CAT_COLORS = [colors.pop, colors.onAccent, colors.accentMuted];

type Drop = {
  kind: number; // index de l'icône tirée (pour IconRain)
  x: number;
  size: number;
  duration: number;
  delay: number;
  spin: number;
  opacity: number;
};

/**
 * Pluie de petits chats en fond (derrière la modale « On mange quoi ? ») :
 * chaque chat tombe en boucle du haut vers le bas en tournant un peu.
 * Purement décoratif, ne capte aucun toucher.
 */
export function CatRain() {
  return (
    <IconRain
      count={CAT_COUNT}
      kinds={CAT_COLORS.length}
      renderIcon={(kind, size) => <ChefCatIcon color={CAT_COLORS[kind]} size={size} />}
    />
  );
}

/**
 * Même pluie, avec n'importe quelles icônes : `renderIcon(kind, size)` dessine
 * l'icône n° `kind` (tirée au hasard parmi `kinds`, ou selon `weights`).
 */
export function IconRain({
  count = 18,
  kinds,
  weights,
  minSize = 20,
  maxSize = 46,
  renderIcon,
}: {
  count?: number;
  kinds: number;
  weights?: number[]; // fréquence relative de chaque icône
  minSize?: number;
  maxSize?: number;
  renderIcon: (kind: number, size: number) => ReactNode;
}) {
  const { width, height } = useWindowDimensions();

  const drops = useMemo<Drop[]>(
    () =>
      Array.from({ length: count }, () => ({
        kind: pickKind(kinds, weights),
        x: Math.random(),
        size: minSize + Math.random() * (maxSize - minSize),
        duration: 6000 + Math.random() * 6000,
        delay: Math.random() * 6000,
        spin: (Math.random() - 0.5) * 120,
        opacity: 0.35 + Math.random() * 0.45,
      })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {drops.map((drop, i) => (
        <FallingIcon key={i} drop={drop} width={width} height={height}>
          {renderIcon(drop.kind, drop.size)}
        </FallingIcon>
      ))}
    </View>
  );
}

function pickKind(kinds: number, weights?: number[]) {
  if (!weights) return Math.floor(Math.random() * kinds);
  const total = weights.reduce((a, b) => a + b, 0);
  let r = Math.random() * total;
  for (let i = 0; i < weights.length; i++) {
    r -= weights[i];
    if (r < 0) return i;
  }
  return weights.length - 1;
}

function FallingIcon({
  drop,
  width,
  height,
  children,
}: {
  drop: Drop;
  width: number;
  height: number;
  children: ReactNode;
}) {
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.timing(progress, {
        toValue: 1,
        duration: drop.duration,
        easing: Easing.linear,
        useNativeDriver: Platform.OS !== 'web',
      }),
    );
    // Départs décalés pour que les chats ne tombent pas tous en même temps.
    const timer = setTimeout(() => loop.start(), drop.delay);
    return () => {
      clearTimeout(timer);
      loop.stop();
    };
  }, [progress, drop]);

  const translateY = progress.interpolate({ inputRange: [0, 1], outputRange: [-drop.size * 2, height + drop.size] });
  const rotate = progress.interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${drop.spin}deg`] });

  return (
    <Animated.View
      style={{
        position: 'absolute',
        top: 0,
        left: drop.x * (width - drop.size),
        opacity: drop.opacity,
        transform: [{ translateY }, { rotate }],
      }}
    >
      {children}
    </Animated.View>
  );
}
