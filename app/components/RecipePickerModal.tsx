import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  ActivityIndicator,
  FlatList,
  Image,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { api, MealSlot, RecipeSummary } from '../lib/api';
import { relativeDayLabel } from '../lib/dates';
import { SLOT_LABEL, SLOTS } from '../lib/mealPlans';
import { PotIcon } from './Icons';
import { colors, focusRing, radii, spacing, fonts } from '../lib/theme';
import { useFocus } from '../lib/useFocus';

/**
 * Choisir une recette à planifier sur un jour donné (ouvert depuis le calendrier).
 */
export function RecipePickerModal({
  visible,
  date,
  initialSlot = 'soir',
  onClose,
  onPick,
  pending,
  error,
}: {
  visible: boolean;
  date: Date | null;
  initialSlot?: MealSlot;
  onClose: () => void;
  onPick: (recipe: RecipeSummary, slot: MealSlot) => void;
  pending?: boolean;
  error?: string | null;
}) {
  const [search, setSearch] = useState('');
  const searchFocus = useFocus();
  const [slot, setSlot] = useState<MealSlot>(initialSlot);
  const [lastKey, setLastKey] = useState('');

  // Réinitialise le créneau à chaque ouverture sur un nouveau jour/créneau.
  const key = `${visible}-${date?.toDateString()}-${initialSlot}`;
  if (key !== lastKey) {
    setLastKey(key);
    setSlot(initialSlot);
    if (visible) setSearch('');
  }

  const { data, isLoading } = useQuery({
    queryKey: ['recipes'],
    queryFn: api.listRecipes,
    enabled: visible,
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const arr = data ?? [];
    return q ? arr.filter((r) => r.title.toLowerCase().includes(q)) : arr;
  }, [data, search]);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.sheet} onPress={() => {}}>
          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <Text style={styles.eyebrow}>Ajouter au menu</Text>
              <Text style={styles.title}>{date ? relativeDayLabel(date) : ''}</Text>
            </View>
            <Pressable onPress={onClose} hitSlop={12}>
              <Text style={styles.close}>✕</Text>
            </Pressable>
          </View>

          <View style={styles.slotRow}>
            {SLOTS.map((s) => (
              <Pressable
                key={s}
                onPress={() => setSlot(s)}
                style={[styles.slotChip, slot === s && styles.slotChipActive]}
              >
                <Text style={[styles.slotChipText, slot === s && styles.slotChipTextActive]}>
                  {SLOT_LABEL[s]}
                </Text>
              </Pressable>
            ))}
          </View>

          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Rechercher une recette…"
            placeholderTextColor={colors.textMuted}
            {...searchFocus.focusProps}
            style={[styles.search, focusRing.none, searchFocus.focused && focusRing.bordered]}
            autoCapitalize="none"
            autoCorrect={false}
          />

          {error ? <Text style={styles.error}>{error}</Text> : null}

          {isLoading ? (
            <ActivityIndicator color={colors.accent} style={{ marginVertical: spacing.xl }} />
          ) : (
            <FlatList
              data={filtered}
              keyExtractor={(r) => r.id}
              style={styles.list}
              contentContainerStyle={{ gap: spacing.xs }}
              ListEmptyComponent={<Text style={styles.empty}>Aucune recette trouvée.</Text>}
              renderItem={({ item }) => (
                <Pressable
                  disabled={pending}
                  onPress={() => onPick(item, slot)}
                  style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.bg }]}
                >
                  {item.thumbnail_url ? (
                    <Image source={{ uri: item.thumbnail_url }} style={styles.thumb} />
                  ) : (
                    <View style={[styles.thumb, styles.thumbPlaceholder]}>
                      <PotIcon color={colors.accent} size={24} strokeWidth={1.8} />
                    </View>
                  )}
                  <Text style={styles.rowTitle} numberOfLines={2}>
                    {item.title}
                  </Text>
                  <Text style={styles.add}>+</Text>
                </Pressable>
              )}
            />
          )}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: colors.overlay,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  sheet: {
    width: '100%',
    maxWidth: 480,
    maxHeight: '85%',
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    padding: spacing.lg,
    gap: spacing.md,
  },
  header: { flexDirection: 'row', alignItems: 'flex-start' },
  eyebrow: {
    fontSize: 11,
    fontFamily: fonts.bold,
    color: colors.accent,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  title: { fontSize: 22, fontFamily: fonts.display, color: colors.text, marginTop: 2 },
  close: { fontFamily: fonts.regular, fontSize: 18, color: colors.textMuted },
  slotRow: { flexDirection: 'row', gap: spacing.sm },
  slotChip: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: spacing.sm,
    borderRadius: radii.chip,
    borderWidth: 1.5,
    borderColor: colors.border,
  },
  slotChipActive: { backgroundColor: colors.accent, borderColor: colors.accent },
  slotChipText: { fontSize: 14, fontFamily: fonts.semibold, color: colors.text },
  slotChipTextActive: { color: colors.onAccent },
  search: {
    backgroundColor: colors.bg,
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: radii.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    fontFamily: fonts.regular,
    fontSize: 15,
    color: colors.text,
  },
  list: { flexGrow: 0 },
  error: { color: colors.danger, fontFamily: fonts.regular, fontSize: 13 },
  empty: { textAlign: 'center', color: colors.textMuted, padding: spacing.lg },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.xs,
    borderRadius: radii.md,
  },
  thumb: { width: 48, height: 48, borderRadius: radii.sm, backgroundColor: colors.accentMuted },
  thumbPlaceholder: { alignItems: 'center', justifyContent: 'center' },
  rowTitle: { flex: 1, fontSize: 15, fontFamily: fonts.medium, color: colors.text },
  add: { fontFamily: fonts.regular, fontSize: 22, color: colors.accent, paddingHorizontal: spacing.sm },
});
