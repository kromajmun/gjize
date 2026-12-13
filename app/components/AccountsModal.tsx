import { useEffect, useMemo, useState } from 'react';
import {
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { Account, PLATFORM_LABEL } from '../lib/accounts';
import { CheckIcon, CloseIcon, GlobeIcon, InstagramLogo, YouTubeLogo } from './Icons';
import { SearchBar } from './SearchBar';
import { IconRain } from './CatRain';
import { colors, fonts, radii, shadows, spacing } from '../lib/theme';

const TOP_COUNT = 5;

// Palette douce pour l'avatar provisoire (initiale), choisie à partir du nom
// pour qu'un compte garde toujours la même couleur.
const AVATAR_COLORS = ['#F29CAE', '#F6C177', '#9CC5A1', '#9DB7E0', '#C3A6E0', '#E8A87C'];
const avatarColor = (name: string) => {
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return AVATAR_COLORS[h % AVATAR_COLORS.length];
};

const normalize = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/^@/, '');

/**
 * Modale « Comptes » : les plus gros comptes de l'app, une recherche pour
 * trouver les autres, sélection multiple appliquée à la validation.
 */
export function AccountsModal({
  visible,
  accounts,
  selected,
  onApply,
  onClose,
  countFor,
}: {
  visible: boolean;
  accounts: Account[];
  selected: string[];
  onApply: (keys: string[]) => void;
  onClose: () => void;
  countFor: (keys: string[]) => number; // nombre de recettes si on valide cette sélection
}) {
  const [draft, setDraft] = useState<string[]>(selected);
  const [query, setQuery] = useState('');
  const { width } = useWindowDimensions();
  const centered = width >= 700;

  // Chaque ouverture repart de la sélection en vigueur.
  useEffect(() => {
    if (visible) {
      setDraft(selected);
      setQuery('');
    }
  }, [visible]);

  const shown = useMemo(() => {
    const q = normalize(query.trim());
    if (q) return accounts.filter((a) => normalize(a.name).includes(q));
    // Sans recherche : les comptes cochés (même petits) puis les plus gros.
    const top = accounts.slice(0, TOP_COUNT);
    const extra = accounts.filter((a) => draft.includes(a.key) && !top.includes(a));
    return [...extra, ...top];
  }, [accounts, query, draft]);

  const toggle = (key: string) =>
    setDraft((d) => (d.includes(key) ? d.filter((k) => k !== key) : [...d, key]));

  const resultCount = countFor(draft);
  // Exemples qui défilent dans la recherche : les comptes les plus présents.
  const examples = useMemo(
    () => accounts.slice(0, 12).map((a) => (a.platform === 'web' ? a.name : `@${a.name}`)),
    [accounts],
  );
  // Pluie de logos à l'image des comptes : surtout Instagram, un peu de YouTube et de web.
  const rainWeights = useMemo(() => {
    const n = { instagram: 0, youtube: 0, web: 0 };
    for (const a of accounts) n[a.platform]++;
    // Chaque réseau présent garde au moins un peu de visibilité.
    return [n.instagram, n.youtube, n.web].map((v) => (v > 0 ? Math.max(v, accounts.length * 0.15) : 0));
  }, [accounts]);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={[styles.backdrop, centered && styles.backdropCentered]} onPress={onClose}>
        {visible && (
          <IconRain
            count={20}
            kinds={3}
            weights={rainWeights}
            minSize={18}
            maxSize={40}
            renderIcon={(kind, size) =>
              kind === 0 ? (
                <InstagramLogo size={size} />
              ) : kind === 1 ? (
                <YouTubeLogo size={size} />
              ) : (
                <GlobeIcon size={size} color={colors.onAccent} />
              )
            }
          />
        )}
        <Pressable style={[styles.sheet, centered && styles.sheetCentered]} onPress={() => {}}>
          <View style={styles.header}>
            <Text style={styles.title}>Comptes</Text>
            <Pressable onPress={onClose} hitSlop={12} accessibilityLabel="Fermer">
              <CloseIcon color={colors.textMuted} size={20} />
            </Pressable>
          </View>
          <SearchBar
            value={query}
            onChangeText={setQuery}
            placeholder={`Chercher parmi ${accounts.length} comptes…`}
            examples={examples}
            template="Un compte comme « {x} »…"
            compact
            style={styles.searchBar}
          />
          <ScrollView contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled">
            {!query.trim() && <Text style={styles.sectionTitle}>Les plus présents</Text>}
            {shown.length === 0 ? (
              <Text style={styles.empty}>Aucun compte ne correspond à « {query.trim()} ».</Text>
            ) : (
              shown.map((a) => (
                <AccountRow key={a.key} account={a} checked={draft.includes(a.key)} onPress={() => toggle(a.key)} />
              ))
            )}
          </ScrollView>
          <View style={styles.footer}>
            <Pressable
              onPress={() => setDraft([])}
              disabled={draft.length === 0}
              style={({ pressed }) => [styles.reset, draft.length === 0 && { opacity: 0.4 }, pressed && { opacity: 0.7 }]}
            >
              <Text style={styles.resetText}>Tout décocher</Text>
            </Pressable>
            <Pressable
              onPress={() => {
                onApply(draft);
                onClose();
              }}
              style={({ pressed }) => [styles.apply, pressed && { opacity: 0.85 }]}
            >
              <Text style={styles.applyText}>
                {draft.length === 0
                  ? 'Tous les comptes'
                  : `Voir ${resultCount} recette${resultCount > 1 ? 's' : ''}`}
              </Text>
            </Pressable>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function AccountRow({ account, checked, onPress }: { account: Account; checked: boolean; onPress: () => void }) {
  const Logo =
    account.platform === 'instagram' ? (
      <InstagramLogo size={14} />
    ) : account.platform === 'youtube' ? (
      <YouTubeLogo size={14} />
    ) : (
      <GlobeIcon size={12} color={colors.textMuted} />
    );
  const display = account.platform === 'web' ? account.name : `@${account.name}`;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      accessibilityLabel={`${display}, ${PLATFORM_LABEL[account.platform]}, ${account.recipeCount} recette${account.recipeCount > 1 ? 's' : ''}`}
      style={(state) => [
        styles.row,
        checked && styles.rowChecked,
        (state as { hovered?: boolean }).hovered && !checked && styles.rowHovered,
        state.pressed && { opacity: 0.75 },
      ]}
    >
      {/* Photo de profil (YouTube) ou, à défaut, initiale sur une pastille de couleur ; logo du réseau en médaillon. */}
      <View style={[styles.avatar, { backgroundColor: avatarColor(account.name) }]}>
        {account.avatarUrl ? (
          <Image source={{ uri: account.avatarUrl }} style={styles.avatarImage} />
        ) : (
          <Text style={styles.avatarText}>{account.name.replace(/^[^a-zA-Z0-9]+/, '').charAt(0).toUpperCase() || '?'}</Text>
        )}
        <View style={styles.avatarBadge}>{Logo}</View>
      </View>
      <View style={styles.rowText}>
        <Text style={styles.rowName} numberOfLines={1}>
          {display}
        </Text>
        <Text style={styles.rowMeta} numberOfLines={1}>
          {PLATFORM_LABEL[account.platform]} · {account.recipeCount} recette{account.recipeCount > 1 ? 's' : ''}
        </Text>
      </View>
      <View style={[styles.checkbox, checked && styles.checkboxChecked]}>
        {checked ? <CheckIcon color={colors.onAccent} size={14} /> : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: colors.overlay,
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  backdropCentered: { justifyContent: 'center', padding: spacing.xl },
  sheet: {
    width: '100%',
    maxWidth: 560,
    maxHeight: '88%',
    backgroundColor: colors.bg,
    borderTopLeftRadius: radii.lg,
    borderTopRightRadius: radii.lg,
  },
  sheetCentered: { maxWidth: 460, maxHeight: '90%', borderRadius: radii.lg, overflow: 'hidden' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
    paddingBottom: spacing.md,
  },
  title: { fontFamily: fonts.display, fontSize: 26, color: colors.accent, letterSpacing: -0.4 },
  searchBar: { marginHorizontal: spacing.lg },
  list: { padding: spacing.lg, paddingTop: spacing.md, gap: spacing.xs },
  sectionTitle: {
    fontFamily: fonts.semibold,
    fontSize: 12,
    color: colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginBottom: spacing.xs,
  },
  empty: { fontFamily: fonts.regular, fontSize: 14, color: colors.textMuted, paddingVertical: spacing.lg, textAlign: 'center' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.sm,
    paddingRight: spacing.md,
    borderRadius: radii.md,
    borderWidth: 1.5,
    borderColor: 'transparent',
  },
  rowHovered: { backgroundColor: colors.surface },
  rowChecked: { backgroundColor: colors.surface, borderColor: colors.accent },
  avatar: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarImage: { width: 46, height: 46, borderRadius: 23 },
  avatarText: { fontFamily: fonts.display, fontSize: 19, color: colors.text },
  avatarBadge: {
    position: 'absolute',
    right: -3,
    bottom: -3,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadows.soft,
  },
  rowText: { flex: 1, minWidth: 0, gap: 2 },
  rowName: { fontFamily: fonts.semibold, fontSize: 15, color: colors.text },
  rowMeta: { fontFamily: fonts.regular, fontSize: 12, color: colors.textMuted },
  checkbox: {
    width: 24,
    height: 24,
    borderRadius: 7,
    borderWidth: 2,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxChecked: { backgroundColor: colors.accent, borderColor: colors.accent },
  footer: {
    flexDirection: 'row',
    gap: spacing.sm,
    padding: spacing.lg,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  reset: {
    paddingHorizontal: spacing.lg,
    paddingVertical: 14,
    borderRadius: radii.pill,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  resetText: { fontFamily: fonts.semibold, fontSize: 15, color: colors.text },
  apply: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 14,
    borderRadius: radii.pill,
    backgroundColor: colors.accent,
    ...shadows.button,
  },
  applyText: { fontFamily: fonts.bold, fontSize: 15, color: colors.onAccent },
});
