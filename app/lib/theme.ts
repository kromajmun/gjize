// Direction « Confiture » : crème rosée, bordeaux pour l'action, framboise en
// accent, formes très arrondies (boutons pilule, cartes 24 px) et une petite
// ombre pleine sous les actions principales.
export const colors = {
  bg: '#FFF4F2', // crème rosée
  surface: '#FFFFFF',
  border: '#F1D3D8',
  text: '#3B0A18', // lie de vin
  textMuted: '#8A4A5A',
  accent: '#7A1631', // bordeaux
  accentMuted: '#FBD9DE', // rose poudré
  pop: '#F29CAE', // framboise
  onAccent: '#FFFFFF',
  success: '#4F7A55', // basilic
  successMuted: '#E7F0E4',
  danger: '#B3261E',
  dangerMuted: '#FBE1DE',
  overlay: 'rgba(59, 10, 24, 0.45)',
};

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
};

export const radii = {
  sm: 10,
  md: 16,
  lg: 24,
  pill: 999,
  // Pastilles « carré arrondi » : filtres, tags, ingrédients à cocher…
  chip: 10,
  // Petits badges (saisons, type de plat, compteurs, %).
  tag: 6,
};

// Chaque graisse est une famille distincte (expo-google-fonts) : on passe par
// fontFamily plutôt que fontWeight.
export const fonts = {
  display: 'BricolageGrotesque_800ExtraBold',
  displaySemi: 'BricolageGrotesque_600SemiBold',
  regular: 'DMSans_400Regular',
  medium: 'DMSans_500Medium',
  semibold: 'DMSans_600SemiBold',
  bold: 'DMSans_700Bold',
};

// Ombre pleine, sans flou, sous les boutons d'action (« on a envie d'appuyer »).
export const shadows = {
  button: { boxShadow: `0px 4px 0px ${colors.text}` },
  pop: { boxShadow: `0px 4px 0px ${colors.accent}` },
  soft: { boxShadow: `0px 2px 0px ${colors.border}` },
};

// Focus des champs de saisie : jamais le contour bleu du navigateur.
//  - `bordered` : champ avec bordure → bordure bordeaux + halo rose poudré ;
//  - `borderless` : champ sans bordure (ombre douce) → anneau bordeaux.
// `none` est à mettre sur le TextInput lui-même pour couper l'outline web.
export const focusRing = {
  none: { outlineStyle: 'none' } as object,
  bordered: { borderColor: colors.accent, boxShadow: `0px 0px 0px 3px ${colors.accentMuted}` },
  borderless: { boxShadow: `0px 0px 0px 2px ${colors.accent}` },
};
