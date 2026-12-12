import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Pressable,
  StyleProp,
  StyleSheet,
  Text,
  TextInput,
  View,
  ViewStyle,
} from 'react-native';
import { SearchIcon } from './Icons';
import { colors, focusRing, fonts, radii, spacing } from '../lib/theme';
import { useFocus } from '../lib/useFocus';

/**
 * Barre de recherche commune : champ rose poudré qui passe en blanc avec un
 * liseré bordeaux au focus, et un texte d'exemple qui défile (« Une envie de
 * « gnocchis »… ») tant que le champ est vide et sans focus.
 */

const ROTATE_MS = 2600;
const MAX_EXAMPLES = 12;

/** « Leche Horneada (lait cuit au four) » → « leche Horneada » : court et sans parenthèses. */
export function exampleFromTitle(title: string, maxLength = 24) {
  let s = title
    .replace(/\s*[([].*?[)\]]/g, '')
    .split(/[,:–—-]/)[0]
    .trim();
  if (s.length > maxLength) {
    s = s.slice(0, maxLength).replace(/\s+\S*$/, '');
    // Pas de mot de liaison en fin de coupe (« curry japonais de » → « curry japonais »).
    s = s.replace(/(\s+(de|du|des|d'|à|au|aux|et|la|le|les|l'|en|un|une|avec|sans|façon))+$/i, '');
  }
  return s ? s.charAt(0).toLowerCase() + s.slice(1) : '';
}

function shuffle<T>(items: T[]) {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function SearchBar({
  value,
  onChangeText,
  placeholder,
  examples = [],
  template = 'Une envie de « {x} »…',
  compact = false,
  style,
}: {
  value: string;
  onChangeText: (text: string) => void;
  /** Texte fixe quand il n'y a pas (encore) d'exemples ; sert aussi de libellé accessible. */
  placeholder: string;
  /** Exemples qui défilent dans le champ vide (titres de recettes, ingrédients…). */
  examples?: string[];
  /** Phrase d'exemple, `{x}` étant remplacé par l'exemple courant. */
  template?: string;
  compact?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const focus = useFocus();
  const inputRef = useRef<TextInput>(null);

  // Tirage fixé au montage (et quand la liste change) pour ne pas sauter à chaque rendu.
  const key = examples.join('|');
  const pool = useMemo(
    () => shuffle([...new Set(examples.filter(Boolean))]).slice(0, MAX_EXAMPLES),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key],
  );

  const [index, setIndex] = useState(0);
  const opacity = useRef(new Animated.Value(1)).current;
  const showHint = !value && !focus.focused;
  const rotating = showHint && pool.length > 1;

  useEffect(() => {
    if (!rotating) return;
    const timer = setInterval(() => {
      Animated.timing(opacity, { toValue: 0, duration: 220, useNativeDriver: true }).start(() => {
        setIndex((i) => (i + 1) % pool.length);
        Animated.timing(opacity, { toValue: 1, duration: 260, useNativeDriver: true }).start();
      });
    }, ROTATE_MS);
    return () => clearInterval(timer);
  }, [rotating, pool.length, opacity]);

  const example = pool.length > 0 ? pool[index % pool.length] : null;
  const [before, after] = template.split('{x}');

  return (
    <Pressable
      onPress={() => inputRef.current?.focus()}
      style={[
        styles.wrap,
        compact && styles.wrapCompact,
        focus.focused && styles.wrapFocused,
        style,
      ]}
    >
      <SearchIcon color={colors.accent} size={compact ? 16 : 18} strokeWidth={2.4} />
      <View style={styles.field}>
        <TextInput
          ref={inputRef}
          value={value}
          onChangeText={onChangeText}
          // Au focus, l'exemple animé laisse place au texte fixe.
          placeholder={focus.focused || !example ? placeholder : ''}
          placeholderTextColor={colors.textMuted}
          accessibilityLabel={placeholder}
          autoCapitalize="none"
          autoCorrect={false}
          {...focus.focusProps}
          style={[styles.input, compact && styles.inputCompact, focusRing.none]}
        />
        {showHint && example ? (
          <Animated.Text
            pointerEvents="none"
            numberOfLines={1}
            style={[styles.hint, compact && styles.hintCompact, { opacity }]}
          >
            {before}
            <Text style={styles.hintStrong}>{example}</Text>
            {after}
          </Animated.Text>
        ) : null}
      </View>
      {value ? (
        <Pressable
          onPress={() => onChangeText('')}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Effacer la recherche"
          style={({ pressed }) => [styles.clear, pressed && { opacity: 0.6 }]}
        >
          <Text style={styles.clearText}>✕</Text>
        </Pressable>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm + 2,
    backgroundColor: colors.accentMuted,
    borderRadius: radii.chip + 2,
    borderWidth: 1.5,
    borderColor: 'transparent',
    paddingHorizontal: spacing.md + 2,
  },
  wrapCompact: { borderRadius: radii.chip, paddingHorizontal: spacing.md },
  wrapFocused: {
    backgroundColor: colors.surface,
    borderColor: colors.accent,
    boxShadow: `0px 0px 0px 3px ${colors.accentMuted}`,
  },
  field: { flex: 1, justifyContent: 'center' },
  input: {
    // Sur le web, un <input> a une largeur minimale par défaut qui écrase la loupe.
    minWidth: 0,
    paddingVertical: spacing.md,
    fontFamily: fonts.regular,
    fontSize: 16,
    color: colors.text,
  },
  inputCompact: { paddingVertical: spacing.sm + 1, fontSize: 15 },
  hint: {
    position: 'absolute',
    left: 0,
    right: 0,
    fontFamily: fonts.regular,
    fontSize: 16,
    color: colors.textMuted,
  },
  hintCompact: { fontSize: 15 },
  hintStrong: { fontFamily: fonts.semibold, color: colors.accent },
  clear: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.border,
  },
  clearText: { fontSize: 11, fontFamily: fonts.bold, color: colors.text },
});
