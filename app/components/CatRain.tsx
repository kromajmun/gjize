import { useEffect, useMemo, useRef } from 'react';
import { Animated, Easing, Platform, StyleSheet, useWindowDimensions, View } from 'react-native';
import { ChefCatIcon } from './Icons';
import { colors } from '../lib/theme';

const CAT_COUNT = 18;
const CAT_COLORS = [colors.pop, colors.onAccent, colors.accentMuted];

type Drop = {
  x: number;
  size: number;
  color: string;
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
  const { width, height } = useWindowDimensions();

  const drops = useMemo<Drop[]>(
    () =>
      Array.from({ length: CAT_COUNT }, () => ({
        x: Math.random(),
        size: 20 + Math.random() * 26,
        color: CAT_COLORS[Math.floor(Math.random() * CAT_COLORS.length)],
        duration: 6000 + Math.random() * 6000,
        delay: Math.random() * 6000,
        spin: (Math.random() - 0.5) * 120,
        opacity: 0.35 + Math.random() * 0.45,
      })),
    [],
  );

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {drops.map((drop, i) => (
        <FallingCat key={i} drop={drop} width={width} height={height} />
      ))}
    </View>
  );
}

function FallingCat({ drop, width, height }: { drop: Drop; width: number; height: number }) {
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
      <ChefCatIcon color={drop.color} size={drop.size} />
    </Animated.View>
  );
}
