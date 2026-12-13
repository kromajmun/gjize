import { Linking, Pressable, StyleProp, StyleSheet, Text, ViewStyle } from 'react-native';
import type { Recipe } from '../lib/api';
import { GlobeIcon, InstagramLogo, YouTubeLogo } from './Icons';
import { colors, fonts, radii, spacing } from '../lib/theme';

/** Nom de domaine lisible d'une page web (« marmiton.org »). */
function hostOf(url: string): { host: string; origin: string } | null {
  try {
    const u = new URL(url);
    return { host: u.hostname.replace(/^www\./, ''), origin: u.origin };
  } catch {
    return null;
  }
}

/**
 * Petit lien vers l'auteur de la recette, sous la photo : logo de la plateforme
 * + compte (Instagram, YouTube) ou site (page web). Rien si l'auteur est inconnu.
 */
export function SourceAuthorChip({ recipe, style }: { recipe: Recipe; style?: StyleProp<ViewStyle> }) {
  let label: string | null = null;
  let url: string | null = null;
  if (recipe.source_platform === 'web') {
    const site = hostOf(recipe.source_url);
    if (site) {
      label = site.host;
      url = site.origin;
    }
  } else if (recipe.source_author) {
    label = recipe.source_author;
    url = recipe.source_author_url || recipe.source_url;
  }
  if (!label || !url) return null;

  const Logo =
    recipe.source_platform === 'instagram' ? (
      <InstagramLogo size={18} />
    ) : recipe.source_platform === 'youtube' ? (
      <YouTubeLogo size={18} />
    ) : (
      <GlobeIcon size={15} color={colors.textMuted} />
    );

  return (
    <Pressable
      onPress={() => Linking.openURL(url)}
      accessibilityRole="link"
      accessibilityLabel={`Voir ${label}`}
      style={(state) => [
        styles.chip,
        style,
        (state as { hovered?: boolean }).hovered && styles.chipHovered,
        state.pressed && { opacity: 0.7 },
      ]}
    >
      {Logo}
      <Text style={styles.label} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

// Discret, comme une légende de photo : fond neutre à peine visible, pas de bordure.
const styles = StyleSheet.create({
  chip: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    maxWidth: '100%',
    backgroundColor: 'rgba(60, 20, 30, 0.05)',
    borderRadius: radii.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: 5,
    transitionDuration: '150ms',
  } as object,
  chipHovered: { backgroundColor: 'rgba(60, 20, 30, 0.09)' },
  label: { fontFamily: fonts.medium, fontSize: 13, color: colors.text, flexShrink: 1 },
});
