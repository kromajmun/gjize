import { Pressable, StyleSheet, Text, View } from 'react-native';
import { MinusIcon, PeopleIcon, PlusIcon } from './Icons';
import { colors, fonts, radii } from '../lib/theme';

const MAX = 50;

/** Petit sélecteur − 👥 N + des portions d'un repas planifié. */
export function PortionsStepper({
  value,
  onChange,
  compact = false,
}: {
  value: number;
  onChange: (n: number) => void;
  compact?: boolean;
}) {
  const size = compact ? 26 : 32;
  return (
    <View style={styles.row}>
      <Pressable
        accessibilityLabel="Retirer une portion"
        disabled={value <= 1}
        onPress={() => onChange(value - 1)}
        hitSlop={6}
        style={[styles.btn, { width: size, height: size }, value <= 1 && styles.disabled]}
      >
        <MinusIcon color={colors.accent} size={compact ? 14 : 16} />
      </Pressable>
      <View style={styles.value}>
        <PeopleIcon color={colors.accent} size={compact ? 13 : 15} />
        <Text style={[styles.text, compact && { fontSize: 13 }]}>{value}</Text>
      </View>
      <Pressable
        accessibilityLabel="Ajouter une portion"
        disabled={value >= MAX}
        onPress={() => onChange(value + 1)}
        hitSlop={6}
        style={[styles.btn, { width: size, height: size }, value >= MAX && styles.disabled]}
      >
        <PlusIcon color={colors.accent} size={compact ? 14 : 16} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  btn: {
    borderRadius: radii.pill,
    backgroundColor: colors.accentMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabled: { opacity: 0.4 },
  value: { flexDirection: 'row', alignItems: 'center', gap: 3, minWidth: 34, justifyContent: 'center' },
  text: { fontFamily: fonts.semibold, fontSize: 14, color: colors.text },
});
