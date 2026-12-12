import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api, IngredientSummary } from '../lib/api';
import { CloseIcon } from '../components/Icons';
import { colors, focusRing, fonts, radii, shadows, spacing } from '../lib/theme';
import { useFocus } from '../lib/useFocus';

/**
 * « On a quoi dans le frigo ? » : grande modale où l'on coche les ingrédients
 * qu'on a sous la main, puis on ouvre les recettes triées par correspondance
 * (écran `frigo`).
 */

const catFridge = require('../assets/images/cat-fridge.png');
const CAT_FRIDGE_RATIO = 320 / 421;
const CARD_MAX_WIDTH = 720;
const CARD_MAX_HEIGHT = 900;

/** Minuscules, sans accents, « œ » → « oe » : « oeuf » trouve « Œuf ». */
const normalizeSearch = (s: string) =>
  s
    .trim()
    .toLowerCase()
    .replace(/œ/g, 'oe')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

export default function FridgePickerModal() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  const [query, setQuery] = useState('');
  const searchFocus = useFocus();
  const [selected, setSelected] = useState<IngredientSummary[]>([]);
  const selectedIds = useMemo(() => new Set(selected.map((i) => i.id)), [selected]);

  // Toute la liste une fois, filtrée côté client (réactif à chaque lettre).
  const { data, isLoading, error } = useQuery({
    queryKey: ['ingredients', ''],
    queryFn: () => api.listIngredients(),
  });

  const visible = useMemo(() => {
    const q = normalizeSearch(query);
    const all = data ?? [];
    if (!q) return all;
    return all.filter(
      (i) =>
        normalizeSearch(i.display_name).includes(q) ||
        (i.members ?? []).some((m) => normalizeSearch(m).includes(q)),
    );
  }, [data, query]);

  const toggle = (item: IngredientSummary) =>
    setSelected((cur) =>
      cur.some((i) => i.id === item.id) ? cur.filter((i) => i.id !== item.id) : [...cur, item],
    );

  const close = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/ingredients');
  };

  const showRecipes = () =>
    router.replace({
      pathname: '/frigo',
      params: {
        ids: selected.map((i) => i.id).join(','),
        noms: selected.map((i) => i.display_name).join('|'),
      },
    });

  const cardStyle = {
    width: Math.min(window.width - spacing.lg * 2, CARD_MAX_WIDTH),
    height: Math.min(window.height - insets.top - insets.bottom - spacing.xl * 2, CARD_MAX_HEIGHT),
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={[styles.overlay, { paddingTop: insets.top, paddingBottom: insets.bottom }]}
    >
      {/* Toucher le fond sombre ferme la modale */}
      <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityLabel="Fermer" />

      <View style={[styles.card, cardStyle]}>
        <View style={styles.header}>
          <Image source={catFridge} style={styles.headerCat} resizeMode="contain" />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={styles.title}>On a quoi dans le frigo{'\u00a0'}?</Text>
            <Text style={styles.subtitle}>
              Coche ce que tu as sous la main, on te trouve des recettes.
            </Text>
          </View>
          <Pressable
            onPress={close}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="Fermer"
            style={({ pressed }) => [styles.close, pressed && styles.pressed]}
          >
            <Text style={styles.closeText}>✕</Text>
          </Pressable>
        </View>

        <View style={styles.searchWrap}>
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Rechercher un ingrédient…"
            placeholderTextColor={colors.textMuted}
            autoCapitalize="none"
            autoCorrect={false}
            {...searchFocus.focusProps}
            style={[styles.search, focusRing.none, searchFocus.focused && focusRing.bordered]}
          />
        </View>

        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          {isLoading ? (
            <ActivityIndicator color={colors.accent} style={{ marginTop: spacing.xl }} />
          ) : error ? (
            <Text style={styles.emptyText}>{(error as Error).message}</Text>
          ) : visible.length === 0 ? (
            <Text style={styles.emptyText}>Aucun ingrédient pour « {query} »</Text>
          ) : (
            <View style={styles.chips}>
              {visible.map((i) => {
                const on = selectedIds.has(i.id);
                return (
                  <Pressable
                    key={i.id}
                    onPress={() => toggle(i)}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: on }}
                    style={({ pressed }) => [
                      styles.chip,
                      on && styles.chipOn,
                      pressed && styles.pressed,
                    ]}
                  >
                    <Text style={[styles.chipText, on && styles.chipTextOn]}>{i.display_name}</Text>
                  </Pressable>
                );
              })}
            </View>
          )}
        </ScrollView>

        <View style={styles.footer}>
          {selected.length > 0 ? (
            <View style={styles.selectedRow}>
              {selected.map((i) => (
                <Pressable
                  key={i.id}
                  onPress={() => toggle(i)}
                  accessibilityLabel={`Retirer ${i.display_name}`}
                  style={({ pressed }) => [styles.selectedChip, pressed && styles.pressed]}
                >
                  <Text style={styles.selectedChipText}>{i.display_name}</Text>
                  <CloseIcon size={12} color={colors.accent} strokeWidth={2.6} />
                </Pressable>
              ))}
            </View>
          ) : null}
          <Pressable
            onPress={showRecipes}
            disabled={selected.length === 0}
            accessibilityRole="button"
            style={({ pressed }) => [
              styles.cta,
              selected.length === 0 && styles.ctaDisabled,
              pressed && styles.ctaPressed,
            ]}
          >
            <Text style={styles.ctaText}>
              {selected.length === 0
                ? 'Coche au moins un ingrédient'
                : `Voir les recettes (${selected.length} ${
                    selected.length > 1 ? 'ingrédients' : 'ingrédient'
                  })`}
            </Text>
          </Pressable>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    // Même fond que « On mange quoi ? » et l'import.
    backgroundColor: 'rgba(59, 10, 24, 0.7)',
  },
  card: {
    borderRadius: radii.lg,
    overflow: 'hidden',
    backgroundColor: colors.bg,
    boxShadow: `0px 6px 0px ${colors.text}`,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.xl,
    paddingBottom: spacing.md,
  },
  headerCat: { width: 56, height: 56 / CAT_FRIDGE_RATIO },
  title: { fontFamily: fonts.display, fontSize: 26, letterSpacing: -0.4, color: colors.accent },
  subtitle: { fontFamily: fonts.regular, fontSize: 14, color: colors.textMuted },
  close: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.border,
    alignSelf: 'flex-start',
  },
  closeText: { fontSize: 18, color: colors.text, fontFamily: fonts.bold },
  searchWrap: { paddingHorizontal: spacing.xl, paddingBottom: spacing.md },
  search: {
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: radii.pill,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    fontFamily: fonts.regular,
    fontSize: 16,
    color: colors.text,
  },
  content: { paddingHorizontal: spacing.xl, paddingBottom: spacing.lg },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chip: {
    borderRadius: radii.chip,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.md,
    paddingVertical: 7,
  },
  chipOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  chipText: { fontFamily: fonts.medium, fontSize: 14, color: colors.text },
  chipTextOn: { color: colors.onAccent, fontFamily: fonts.semibold },
  pressed: { opacity: 0.7 },
  emptyText: {
    fontFamily: fonts.regular,
    fontSize: 14,
    color: colors.textMuted,
    textAlign: 'center',
    marginTop: spacing.xl,
  },
  footer: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.lg,
    gap: spacing.md,
  },
  selectedRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs + 2 },
  selectedChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.accentMuted,
    borderRadius: radii.chip,
    paddingHorizontal: spacing.md,
    paddingVertical: 5,
  },
  selectedChipText: { fontFamily: fonts.semibold, fontSize: 13, color: colors.accent },
  cta: {
    backgroundColor: colors.accent,
    borderRadius: radii.pill,
    paddingVertical: 16,
    alignItems: 'center',
    ...shadows.button,
  },
  ctaDisabled: { opacity: 0.45 },
  ctaPressed: { transform: [{ translateY: 3 }], boxShadow: `0px 1px 0px ${colors.text}` },
  ctaText: { fontFamily: fonts.bold, fontSize: 16, color: colors.onAccent },
});
