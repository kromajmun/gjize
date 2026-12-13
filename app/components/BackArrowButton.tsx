import { useRef } from 'react';
import { Animated, Pressable, StyleSheet } from 'react-native';
import { ArrowLeftIcon } from './Icons';
import { colors } from '../lib/theme';

/**
 * Bouton retour rond avec une flèche : la flèche glisse un peu vers la gauche
 * au survol, un peu plus à l'appui. `background` : fond du rond (rose clair
 * translucide par défaut, pensé pour passer sur une photo).
 */
export function BackArrowButton({
  onPress,
  label = 'Retour',
  background = 'rgba(253, 236, 239, 0.94)',
}: {
  onPress: () => void;
  label?: string;
  background?: string;
}) {
  const shift = useRef(new Animated.Value(0)).current;
  const nudge = (to: number) =>
    Animated.spring(shift, { toValue: to, speed: 28, bounciness: 10, useNativeDriver: false }).start();
  return (
    <Pressable
      onPress={onPress}
      onHoverIn={() => nudge(-4)}
      onHoverOut={() => nudge(0)}
      onPressIn={() => nudge(-7)}
      onPressOut={() => nudge(0)}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [styles.button, { backgroundColor: background }, pressed && { opacity: 0.7 }]}
    >
      <Animated.View style={{ transform: [{ translateX: shift }] }}>
        <ArrowLeftIcon color={colors.accent} size={22} />
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
