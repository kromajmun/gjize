import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api, ChatMessage, Ingredient, Recipe, RecipeProposal } from '../lib/api';
import { formatIngredient } from '../lib/recipes';
import { colors, fonts, focusRing, radii, spacing } from '../lib/theme';
import { CheckIcon, CloseIcon } from './Icons';

const ROBOT_CAT = require('../assets/images/cat-robot.png');

const PANEL_MAX_WIDTH = 400;
const PANEL_MAX_HEIGHT = 580;
const FAB_SIZE = 60;
const PANEL_GAP = 12; // entre le panneau et le bouton

const SUGGESTIONS = [
  'Adapte la recette pour 2 personnes',
  'Par quoi remplacer la crème ?',
  'Fais-en une version végétarienne',
];

type Turn = ChatMessage & {
  proposal?: RecipeProposal | null;
  applied?: boolean;
  error?: boolean;
};

/**
 * Bouton « petit chat robot » de la fiche : ouvre, ancré dessous, un chat avec
 * Claude sur la recette. Claude répond aux questions et peut proposer une
 * modification (titre, portions, ingrédients, étapes) qu'un bouton enregistre
 * dans la recette. La conversation reste en mémoire tant que la fiche est ouverte.
 */
export function RecipeChat({
  recipe,
  right,
  bottom,
  onFeedback,
}: {
  recipe: Recipe;
  right: number; // distance du bouton au bord droit de l'écran
  bottom: number; // distance du bouton au bas de l'écran
  onFeedback: (message: string) => void;
}) {
  const queryClient = useQueryClient();
  const { width: viewportWidth, height: viewportHeight } = useWindowDimensions();
  const scrollRef = useRef<ScrollView>(null);
  const [opened, setOpened] = useState(false);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState('');
  const [focused, setFocused] = useState(false);
  const [pending, setPending] = useState(false);
  const [applying, setApplying] = useState<number | null>(null);

  // Autre recette (navigation dans la même pile) : on repart de zéro.
  useEffect(() => {
    setTurns([]);
    setDraft('');
  }, [recipe.id]);

  const insets = useSafeAreaInsets();
  const fullScreen = viewportWidth < 520;
  const close = () => setOpened(false);

  // Échap ferme le chat (web).
  useEffect(() => {
    if (!opened || Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpened(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [opened]);

  // Panneau posé au-dessus du bouton, sans voile : la fiche reste utilisable
  // et défilable derrière. Le parent place le bouton à `right` du bord de l'écran.
  const panelWidth = Math.min(PANEL_MAX_WIDTH, viewportWidth - 2 * right);
  const panelHeight = Math.max(280, Math.min(PANEL_MAX_HEIGHT, viewportHeight - bottom - FAB_SIZE - PANEL_GAP - spacing.xl));

  const send = async (text: string) => {
    const content = text.trim();
    if (!content || pending) return;
    const next: Turn[] = [...turns.filter((t) => !t.error), { role: 'user', content }];
    setTurns(next);
    setDraft('');
    setPending(true);
    try {
      // Les propositions sont résumées dans l'historique envoyé à Claude.
      const history: ChatMessage[] = next.map((t) => ({
        role: t.role,
        content: t.proposal
          ? `${t.content}\n\n[Modification proposée : ${t.proposal.summary} — ${t.applied ? 'enregistrée' : 'pas enregistrée'}]`
          : t.content,
      }));
      const { reply, proposal } = await api.chatAboutRecipe(recipe.id, history);
      setTurns((prev) => [...prev, { role: 'assistant', content: reply, proposal }]);
    } catch (err) {
      setTurns((prev) => [...prev, { role: 'assistant', content: (err as Error).message, error: true }]);
    } finally {
      setPending(false);
    }
  };

  const apply = async (index: number) => {
    const proposal = turns[index]?.proposal;
    if (!proposal || applying !== null) return;
    setApplying(index);
    try {
      const { summary: _summary, ...changes } = proposal;
      const updated = await api.applyRecipeChanges(recipe.id, changes);
      queryClient.setQueryData(['recipe', recipe.id], updated);
      queryClient.invalidateQueries({ queryKey: ['recipes'] });
      setTurns((prev) => prev.map((t, i) => (i === index ? { ...t, applied: true } : t)));
      onFeedback('Recette mise à jour ✓');
    } catch (err) {
      onFeedback((err as Error).message);
    } finally {
      setApplying(null);
    }
  };

  const onKeyPress = (e: { nativeEvent: { key: string; shiftKey?: boolean }; preventDefault?: () => void }) => {
    // Web : Entrée envoie, Maj + Entrée passe à la ligne.
    if (Platform.OS === 'web' && e.nativeEvent.key === 'Enter' && !e.nativeEvent.shiftKey) {
      e.preventDefault?.();
      send(draft);
    }
  };

  const panel = (
          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
            style={
              fullScreen
                ? [styles.fullScreen, { paddingTop: insets.top, paddingBottom: insets.bottom }]
                : [styles.panel, { width: panelWidth, height: panelHeight }]
            }
          >
            <View style={styles.header}>
              <Image source={ROBOT_CAT} style={styles.headerCat} accessibilityElementsHidden />
              <View style={{ flex: 1 }}>
                <Text style={styles.headerTitle}>Clawde</Text>
                <Text style={styles.headerSubtitle} numberOfLines={1}>
                  Chef robot à moustaches
                </Text>
              </View>
              <Pressable
                onPress={close}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="Fermer le chat"
                style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
                  styles.closeButton,
                  (pressed || hovered) && { backgroundColor: colors.accentMuted },
                ]}
              >
                <CloseIcon color={colors.accent} size={18} />
              </Pressable>
            </View>

            <ScrollView
              ref={scrollRef}
              style={styles.thread}
              contentContainerStyle={styles.threadContent}
              onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: true })}
              keyboardShouldPersistTaps="handled"
            >
              <Bubble role="assistant">
                Miaou ! Clawde, à ton service. Une question sur la recette ou une envie de la modifier ? Je griffonne
                une nouvelle version, tu valides.
              </Bubble>
              {turns.length === 0 && (
                <View style={styles.suggestions}>
                  {SUGGESTIONS.map((s) => (
                    <Pressable
                      key={s}
                      onPress={() => send(s)}
                      style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
                        styles.suggestion,
                        (pressed || hovered) && styles.suggestionActive,
                      ]}
                    >
                      <Text style={styles.suggestionText}>{s}</Text>
                    </Pressable>
                  ))}
                </View>
              )}
              {turns.map((t, i) => (
                <View key={i} style={{ gap: spacing.sm }}>
                  <Bubble role={t.role} error={t.error}>
                    {t.content}
                  </Bubble>
                  {t.proposal && (
                    <ProposalCard
                      proposal={t.proposal}
                      recipe={recipe}
                      applied={Boolean(t.applied)}
                      applying={applying === i}
                      onApply={() => apply(i)}
                    />
                  )}
                </View>
              ))}
              {pending && <TypingIndicator />}
            </ScrollView>

            <View style={styles.composer}>
              <TextInput
                value={draft}
                onChangeText={setDraft}
                onKeyPress={onKeyPress as never}
                onFocus={() => setFocused(true)}
                onBlur={() => setFocused(false)}
                placeholder="Ta question ou ta modif…"
                placeholderTextColor={colors.textMuted}
                multiline
                autoFocus={Platform.OS === 'web'}
                style={[styles.input, focusRing.none, focused && focusRing.bordered]}
              />
              <Pressable
                onPress={() => send(draft)}
                disabled={!draft.trim() || pending}
                accessibilityRole="button"
                accessibilityLabel="Envoyer"
                style={({ pressed }) => [
                  styles.sendButton,
                  (!draft.trim() || pending) && styles.sendDisabled,
                  pressed && { transform: [{ translateY: 1 }] },
                ]}
              >
                <Text style={styles.sendText}>Envoyer</Text>
              </Pressable>
            </View>
          </KeyboardAvoidingView>
  );

  // Téléphone : le chat prend tout l'écran (le bouton est caché dessous) ;
  // ailleurs, panneau posé au-dessus du bouton, la fiche reste défilable.
  if (fullScreen) {
    return (
      <>
        <FloatingCatButton active={opened} onPress={() => setOpened(true)} />
        <Modal visible={opened} animationType="slide" onRequestClose={close}>
          {panel}
        </Modal>
      </>
    );
  }
  return (
    <>
      <FloatingCatButton active={opened} onPress={() => setOpened((v) => !v)} />
      {opened && panel}
    </>
  );
}

const CHAT_TOOLTIP = 'Tchatche avec Clawde sur la recette';

/** Bouton rond flottant : la tête du chat robot, infobulle à sa gauche au survol. */
function FloatingCatButton({
  active,
  onPress,
}: {
  active: boolean;
  onPress: () => void;
}) {
  const [hovered, setHovered] = useState(false);
  return (
    <View style={[styles.roundWrap, hovered && { zIndex: 10 }]}>
      <Pressable
        onPress={onPress}
        hitSlop={6}
        onHoverIn={() => setHovered(true)}
        onHoverOut={() => setHovered(false)}
        accessibilityRole="button"
        accessibilityLabel={active ? 'Fermer le chat' : CHAT_TOOLTIP}
        accessibilityState={{ expanded: active }}
        style={({ pressed }) => [
          styles.round,
          (hovered || active) && styles.roundHovered,
          pressed && { transform: [{ scale: 0.94 }] },
        ]}
      >
        <Image source={ROBOT_CAT} style={styles.roundCat} accessibilityElementsHidden />
      </Pressable>
      {hovered && !active && (
        <View style={styles.roundTooltip} pointerEvents="none">
          <Text style={styles.roundTooltipText}>{CHAT_TOOLTIP}</Text>
        </View>
      )}
    </View>
  );
}

/** Bulle de message ; le **gras** de Claude est rendu, le reste en texte brut. */
function Bubble({ role, error, children }: { role: ChatMessage['role']; error?: boolean; children: string | string[] }) {
  const text = Array.isArray(children) ? children.join('') : children;
  const mine = role === 'user';
  return (
    <View style={[styles.bubble, mine ? styles.bubbleMine : styles.bubbleClaude, error && styles.bubbleError]}>
      <Text style={[styles.bubbleText, mine && { color: colors.onAccent }, error && { color: colors.danger }]}>
        {text.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
          part.startsWith('**') && part.endsWith('**') ? (
            <Text key={i} style={{ fontFamily: fonts.bold }}>
              {part.slice(2, -2)}
            </Text>
          ) : (
            part
          ),
        )}
      </Text>
    </View>
  );
}

function TypingIndicator() {
  const progress = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.timing(progress, { toValue: 1, duration: 1200, easing: Easing.linear, useNativeDriver: false }),
    );
    loop.start();
    return () => loop.stop();
  }, [progress]);
  return (
    <View style={[styles.bubble, styles.bubbleClaude, styles.typing]} accessibilityLabel="Clawde réfléchit">
      {[0, 1, 2].map((i) => (
        <Animated.View
          key={i}
          style={[
            styles.typingDot,
            {
              opacity: progress.interpolate({
                inputRange: [0, (i + 0.5) / 4, (i + 1.5) / 4, 1],
                outputRange: [0.3, 1, 0.3, 0.3],
                extrapolate: 'clamp',
              }),
            },
          ]}
        />
      ))}
    </View>
  );
}

const key = (name: string) => name.trim().toLowerCase();
const line = (i: Ingredient) => {
  const { qty, name } = formatIngredient(i.quantity, i.unit, i.name);
  return qty ? `${qty} ${name}` : name;
};

/** Ce que la proposition change par rapport à la recette enregistrée. */
function ProposalCard({
  proposal,
  recipe,
  applied,
  applying,
  onApply,
}: {
  proposal: RecipeProposal;
  recipe: Recipe;
  applied: boolean;
  applying: boolean;
  onApply: () => void;
}) {
  const [showSteps, setShowSteps] = useState(false);
  const rows: { label: string; tone: 'add' | 'remove' | 'change' }[] = [];

  if (proposal.title && proposal.title !== recipe.title) {
    rows.push({ label: `Titre : ${proposal.title}`, tone: 'change' });
  }
  if (proposal.servings && proposal.servings !== recipe.servings) {
    rows.push({ label: `Portions : ${recipe.servings ?? '?'} → ${proposal.servings}`, tone: 'change' });
  }
  let unchanged = 0;
  if (proposal.ingredients) {
    const before = new Map((recipe.ingredients ?? []).map((i) => [key(i.name), i]));
    const after = new Set(proposal.ingredients.map((i) => key(i.name)));
    for (const ing of proposal.ingredients) {
      const old = before.get(key(ing.name));
      if (!old) rows.push({ label: line(ing), tone: 'add' });
      else if ((old.quantity ?? null) !== (ing.quantity ?? null) || (old.unit ?? '') !== (ing.unit ?? '')) {
        rows.push({ label: `${line(old)} → ${line(ing)}`, tone: 'change' });
      } else unchanged++;
    }
    for (const old of recipe.ingredients ?? []) {
      if (!after.has(key(old.name))) rows.push({ label: line(old), tone: 'remove' });
    }
  }
  const changedSteps = proposal.steps
    ? proposal.steps
        .map((s, i) => ({ n: i + 1, text: s }))
        .filter(({ n, text }) => recipe.steps?.[n - 1] !== text)
    : [];
  const removedSteps = proposal.steps ? Math.max(0, (recipe.steps?.length ?? 0) - proposal.steps.length) : 0;

  return (
    <View style={styles.proposal}>
      <Text style={styles.proposalTitle}>✨ {proposal.summary}</Text>
      {rows.map((r, i) => (
        <Text
          key={i}
          style={[
            styles.proposalRow,
            r.tone === 'add' && { color: colors.success },
            r.tone === 'remove' && { color: colors.danger, textDecorationLine: 'line-through' },
          ]}
        >
          {r.tone === 'add' ? '+ ' : r.tone === 'remove' ? '− ' : '• '}
          {r.label}
        </Text>
      ))}
      {unchanged > 0 && rows.length > 0 && (
        <Text style={styles.proposalMuted}>
          {unchanged} ingrédient{unchanged > 1 ? 's' : ''} inchangé{unchanged > 1 ? 's' : ''}
        </Text>
      )}
      {(changedSteps.length > 0 || removedSteps > 0) && (
        <>
          <Pressable onPress={() => setShowSteps((v) => !v)} hitSlop={6}>
            <Text style={styles.proposalLink}>
              {changedSteps.length > 0
                ? `${changedSteps.length} étape${changedSteps.length > 1 ? 's' : ''} modifiée${changedSteps.length > 1 ? 's' : ''}`
                : ''}
              {changedSteps.length > 0 && removedSteps > 0 ? ', ' : ''}
              {removedSteps > 0 ? `${removedSteps} retirée${removedSteps > 1 ? 's' : ''}` : ''}
              {changedSteps.length > 0 ? (showSteps ? ' ▴' : ' ▾') : ''}
            </Text>
          </Pressable>
          {showSteps &&
            changedSteps.map(({ n, text }) => (
              <Text key={n} style={styles.proposalStep}>
                <Text style={{ fontFamily: fonts.bold }}>{n}. </Text>
                {text}
              </Text>
            ))}
        </>
      )}
      {applied ? (
        <View style={styles.appliedRow}>
          <CheckIcon color={colors.success} size={14} />
          <Text style={styles.appliedText}>Enregistré dans la recette</Text>
        </View>
      ) : (
        <Pressable
          onPress={onApply}
          disabled={applying}
          accessibilityRole="button"
          style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
            styles.applyButton,
            hovered && { transform: [{ translateY: -1 }] },
            pressed && { transform: [{ translateY: 1 }], boxShadow: 'none' },
          ]}
        >
          {applying ? (
            <ActivityIndicator color={colors.onAccent} size="small" />
          ) : (
            <Text style={styles.applyText}>Enregistrer dans la recette</Text>
          )}
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  roundWrap: { position: 'relative', alignItems: 'center', justifyContent: 'center' },
  round: {
    width: FAB_SIZE,
    height: FAB_SIZE,
    borderRadius: FAB_SIZE / 2,
    overflow: 'hidden',
    borderWidth: 2.5,
    borderColor: colors.surface,
    boxShadow: `0px 4px 0px ${colors.accent}`,
    transitionDuration: '150ms',
    transitionProperty: 'transform, box-shadow',
  } as object,
  roundHovered: { transform: [{ translateY: -3 }, { rotate: '-6deg' }], boxShadow: `0px 6px 0px ${colors.accent}` },
  roundCat: { width: '100%', height: '100%' },
  // À gauche du bouton : il est collé au bord droit de l'écran.
  roundTooltip: {
    position: 'absolute',
    right: 72,
    backgroundColor: colors.text,
    borderRadius: radii.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
  },
  roundTooltipText: { color: colors.onAccent, fontFamily: fonts.semibold, fontSize: 12, whiteSpace: 'nowrap' } as object,
  fullScreen: { flex: 1, backgroundColor: colors.bg },
  panel: {
    position: 'absolute',
    right: 0,
    bottom: FAB_SIZE + PANEL_GAP,
    backgroundColor: colors.bg,
    borderRadius: radii.lg,
    borderWidth: 1.5,
    borderColor: colors.border,
    boxShadow: `0px 4px 0px ${colors.border}`,
    overflow: 'hidden',
  } as object,
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    backgroundColor: colors.surface,
    borderBottomWidth: 1.5,
    borderBottomColor: colors.border,
  },
  headerCat: { width: 40, height: 40, borderRadius: 20, borderWidth: 1.5, borderColor: colors.border },
  headerTitle: { fontFamily: fonts.display, fontSize: 18, color: colors.text },
  headerSubtitle: { fontFamily: fonts.medium, fontSize: 13, color: colors.textMuted },
  closeButton: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  thread: { flex: 1 },
  threadContent: { padding: spacing.lg, gap: spacing.md },
  bubble: { maxWidth: '88%', borderRadius: radii.md, paddingHorizontal: spacing.md, paddingVertical: spacing.sm + 2 },
  bubbleClaude: {
    alignSelf: 'flex-start',
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.border,
    borderBottomLeftRadius: 4,
  },
  bubbleMine: { alignSelf: 'flex-end', backgroundColor: colors.accent, borderBottomRightRadius: 4 },
  bubbleError: { backgroundColor: colors.dangerMuted, borderColor: colors.dangerMuted },
  bubbleText: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 21, color: colors.text },
  typing: { flexDirection: 'row', gap: 5, paddingVertical: spacing.md },
  typingDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.pop },
  suggestions: { gap: spacing.sm, alignItems: 'flex-start' },
  suggestion: {
    borderWidth: 1.5,
    borderColor: colors.accent,
    borderRadius: radii.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    backgroundColor: colors.surface,
  },
  suggestionActive: { backgroundColor: colors.accentMuted },
  suggestionText: { fontFamily: fonts.semibold, fontSize: 13, color: colors.accent },
  proposal: {
    alignSelf: 'flex-start',
    width: '92%',
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.pop,
    borderRadius: radii.md,
    padding: spacing.md,
    gap: 4,
  },
  proposalTitle: { fontFamily: fonts.bold, fontSize: 14, color: colors.text, marginBottom: 2 },
  proposalRow: { fontFamily: fonts.medium, fontSize: 14, lineHeight: 20, color: colors.text },
  proposalMuted: { fontFamily: fonts.regular, fontSize: 13, color: colors.textMuted },
  proposalLink: { fontFamily: fonts.semibold, fontSize: 13, color: colors.accent, marginTop: 2 },
  proposalStep: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 19, color: colors.text },
  applyButton: {
    marginTop: spacing.sm,
    alignSelf: 'flex-start',
    backgroundColor: colors.accent,
    borderRadius: radii.pill,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    minWidth: 120,
    alignItems: 'center',
    boxShadow: `0px 3px 0px ${colors.text}`,
  } as object,
  applyText: { fontFamily: fonts.bold, fontSize: 14, color: colors.onAccent },
  appliedRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: spacing.sm },
  appliedText: { fontFamily: fonts.semibold, fontSize: 14, color: colors.success },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: spacing.sm,
    padding: spacing.md,
    backgroundColor: colors.surface,
    borderTopWidth: 1.5,
    borderTopColor: colors.border,
  },
  input: {
    flex: 1,
    maxHeight: 110,
    minHeight: 42,
    backgroundColor: colors.bg,
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    fontFamily: fonts.regular,
    fontSize: 15,
    color: colors.text,
  },
  sendButton: {
    height: 42,
    paddingHorizontal: spacing.lg,
    borderRadius: radii.pill,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendDisabled: { opacity: 0.4 },
  sendText: { fontFamily: fonts.bold, fontSize: 14, color: colors.onAccent },
});
