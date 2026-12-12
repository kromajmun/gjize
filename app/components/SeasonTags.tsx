import { StyleSheet, Text } from 'react-native';
import { getSeasons, SEASON_LABELS } from '../lib/seasons';
import { colors, radii, spacing, fonts } from '../lib/theme';

/**
 * Étiquettes de saison d'un ingrédient. Une seule pastille « Toute l'année »
 * quand il est de saison les 4 saisons.
 */
export function SeasonTags({ name }: { name: string }) {
  const seasons = getSeasons(name);
  if (seasons.length === 4) {
    return (
      <Text style={[styles.tag, { color: colors.success, backgroundColor: colors.successMuted }]}>
        🗓️ Toute l'année
      </Text>
    );
  }
  return (
    <>
      {seasons.map((s) => (
        <Text
          key={s}
          style={[styles.tag, { color: SEASON_LABELS[s].color, backgroundColor: SEASON_LABELS[s].bg }]}
        >
          {SEASON_LABELS[s].emoji} {SEASON_LABELS[s].label}
        </Text>
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  tag: {
    fontSize: 11,
    fontFamily: fonts.semibold,
    borderRadius: radii.pill,
    overflow: 'hidden',
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
  },
});
