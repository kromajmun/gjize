import { useLocalSearchParams, useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  Vibration,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { api, Recipe } from '../../lib/api';
import {
  durationSeconds,
  formatCountdown,
  formatIngredient,
  highlightStep,
  markIngredients,
} from '../../lib/recipes';
import { ChevronLeftIcon, ChevronRightIcon, CloseIcon, PauseIcon, PlayIcon, TimerIcon } from '../../components/Icons';
import { colors, fonts, radii, shadows, spacing } from '../../lib/theme';
import { exitWebFullscreen } from '../../lib/fullscreen';
import { ingredientEmoji } from '../../lib/ingredientEmoji';

/**
 * Mode cuisine : une étape à la fois en gros caractères, écran maintenu allumé,
 * minuteurs lancés d'un tap sur une durée (« 10 min ») et ingrédients de
 * l'étape juste en dessous. Les minuteurs vivent le temps de la session : ils
 * continuent quand on change d'étape, pas quand on quitte le mode cuisine.
 */

type CookIngredient = { key: string; qty: string; name: string; names: (string | null | undefined)[] };

type Timer = {
  key: string; // `${étape}-${segment}` : une durée du texte = un minuteur
  label: string; // texte de la durée (« 10 min »)
  step: number;
  total: number; // secondes
  endsAt: number | null; // null = en pause
  left: number; // secondes restantes au moment de la pause
  done: boolean;
};

const remainingOf = (t: Timer, now: number) => (t.endsAt ? Math.max(0, (t.endsAt - now) / 1000) : t.left);

export default function CookModeScreen() {
  const { id, servings: servingsParam } = useLocalSearchParams<{ id: string; servings?: string }>();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const wide = width >= 768;

  const { data: recipe, isLoading, error } = useQuery({
    queryKey: ['recipe', id],
    queryFn: () => api.getRecipe(id),
  });

  const [index, setIndex] = useState(0);
  const [timers, setTimers] = useState<Timer[]>([]);
  const [now, setNow] = useState(() => Date.now());

  useScreenAwake();

  const steps = recipe?.steps ?? [];
  const last = Math.max(0, steps.length - 1);
  const step = steps[index] ?? '';

  const exit = useCallback(() => {
    exitWebFullscreen();
    if (router.canGoBack()) router.back();
    else router.replace(`/recipe/${id}`);
  }, [router, id]);
  const goTo = useCallback((i: number) => setIndex(Math.min(last, Math.max(0, i))), [last]);

  // Clavier (web / tablette) : ← → pour changer d'étape, Échap pour quitter.
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') setIndex((i) => Math.min(last, i + 1));
      else if (e.key === 'ArrowLeft') setIndex((i) => Math.max(0, i - 1));
      else if (e.key === 'Escape') exit();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [last, exit]);

  // Horloge des minuteurs : ne tourne que si l'un d'eux décompte. Les minuteurs
  // gardent leur heure de fin, donc rien ne dérive si l'app passe en arrière-plan.
  const anyRunning = timers.some((t) => t.endsAt && !t.done);
  useEffect(() => {
    if (!anyRunning) return;
    setNow(Date.now());
    const h = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(h);
  }, [anyRunning]);

  useEffect(() => {
    if (timers.some((t) => t.endsAt && !t.done && t.endsAt <= now)) {
      setTimers((prev) => prev.map((t) => (t.endsAt && !t.done && t.endsAt <= now ? { ...t, done: true, left: 0 } : t)));
    }
  }, [now, timers]);

  // Alarme tant qu'un minuteur terminé n'a pas été acquitté.
  const ringing = timers.some((t) => t.done);
  useEffect(() => {
    if (!ringing) return;
    const ring = () => {
      Vibration.vibrate([0, 500, 200, 500]);
      beep();
    };
    ring();
    const h = setInterval(ring, 2500);
    return () => {
      clearInterval(h);
      Vibration.cancel();
    };
  }, [ringing]);

  const onDurationPress = (key: string, label: string, seconds: number) => {
    unlockAudio();
    const existing = timers.find((t) => t.key === key);
    if (!existing) {
      setNow(Date.now());
      setTimers((prev) => [
        ...prev,
        { key, label, step: index, total: seconds, endsAt: Date.now() + seconds * 1000, left: seconds, done: false },
      ]);
    } else if (existing.done) {
      removeTimer(key);
    } else {
      togglePause(key);
    }
  };
  const togglePause = (key: string) =>
    setTimers((prev) =>
      prev.map((t) => {
        if (t.key !== key || t.done) return t;
        if (t.endsAt) return { ...t, endsAt: null, left: remainingOf(t, Date.now()) };
        return { ...t, endsAt: Date.now() + t.left * 1000 };
      }),
    );
  const addMinute = (key: string) =>
    setTimers((prev) =>
      prev.map((t) => {
        if (t.key !== key) return t;
        if (t.done) return { ...t, done: false, endsAt: Date.now() + 60_000, left: 60 };
        return t.endsAt ? { ...t, endsAt: t.endsAt + 60_000 } : { ...t, left: t.left + 60 };
      }),
    );
  const removeTimer = (key: string) => setTimers((prev) => prev.filter((t) => t.key !== key));

  const ingredients = useMemo(() => (recipe ? cookIngredients(recipe, servingsParam) : []), [recipe, servingsParam]);
  const ingredientNames = useMemo(() => ingredients.map((ing) => ing.names), [ingredients]);
  // Ingrédients cités dans l'étape, dans l'ordre du texte : les mêmes que ceux colorés.
  const forStep = useMemo(() => {
    const seen = new Set<number>();
    for (const part of highlightStep(step)) {
      if (part.strong) continue;
      for (const seg of markIngredients(part.text, ingredientNames)) if (seg.ingredient != null) seen.add(seg.ingredient);
    }
    return [...seen].map((i) => ingredients[i]);
  }, [step, ingredients, ingredientNames]);

  // Le défilement repart du haut à chaque étape.
  const scrollRef = useRef<ScrollView>(null);
  useEffect(() => {
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  }, [index]);

  if (isLoading) {
    return (
      <SafeAreaView style={styles.center}>
        <ActivityIndicator color={colors.accent} />
      </SafeAreaView>
    );
  }
  if (error || !recipe || steps.length === 0) {
    return (
      <SafeAreaView style={styles.center}>
        <Text style={styles.emptyText}>
          {error ? 'Impossible de charger la recette.' : 'Cette recette ne détaille aucune étape.'}
        </Text>
        <Pressable onPress={exit} style={[styles.navButton, styles.navPrimary, { flex: 0, paddingHorizontal: spacing.xl }]}>
          <Text style={styles.navPrimaryText}>Revenir à la recette</Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  const parts = highlightStep(step);
  const stepSize = wide ? 38 : 29;
  const ghostSize = wide ? 260 : 190;
  const dotSize = steps.length > 14 ? 7 : 9;

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar hidden />
      <View style={[styles.inner, wide && styles.innerWide]}>
        <View style={styles.header}>
          <Pressable
            onPress={exit}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="Quitter le mode cuisine"
            style={({ pressed }) => [styles.iconButton, pressed && { opacity: 0.5 }]}
          >
            <CloseIcon color={colors.accent} size={26} strokeWidth={2.6} />
          </Pressable>
          <Pressable
            onPress={() => goTo(index - 1)}
            disabled={index === 0}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="Étape précédente"
            style={({ pressed }) => [styles.iconButton, index === 0 && { opacity: 0.25 }, pressed && { opacity: 0.5 }]}
          >
            <ChevronLeftIcon color={colors.accent} size={26} />
          </Pressable>
          {/* Points de progression : l'étape en cours s'étire en pilule. */}
          <View style={styles.dots}>
            {steps.map((_, i) => (
              <Pressable
                key={i}
                onPress={() => goTo(i)}
                hitSlop={{ top: 14, bottom: 14, left: 2, right: 2 }}
                accessibilityRole="button"
                accessibilityLabel={`Aller à l'étape ${i + 1}`}
                accessibilityState={{ selected: i === index }}
                style={[
                  styles.dot,
                  { width: dotSize, height: dotSize },
                  i < index && styles.dotDone,
                  i === index && [styles.dotCurrent, { width: dotSize * 3 }],
                ]}
              />
            ))}
          </View>
          <Pressable
            onPress={() => goTo(index + 1)}
            disabled={index === last}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="Étape suivante"
            style={({ pressed }) => [styles.iconButton, index === last && { opacity: 0.25 }, pressed && { opacity: 0.5 }]}
          >
            <ChevronRightIcon color={colors.accent} size={26} />
          </Pressable>
          {/* Place équivalente à la croix pour garder les points centrés */}
          <View style={styles.iconButton} />
        </View>

        <ScrollView ref={scrollRef} style={styles.scroll} contentContainerStyle={styles.body}>
          {/* Numéro d'étape géant en filigrane, derrière le texte */}
          <Text
            style={[styles.ghost, { fontSize: ghostSize, lineHeight: ghostSize }]}
            aria-hidden
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            pointerEvents="none"
          >
            {String(index + 1).padStart(2, '0')}
          </Text>
          <Text style={[styles.stepText, { fontSize: stepSize, lineHeight: Math.round(stepSize * 1.4) }]}>
            {parts.map((part, j) => {
              const seconds = part.strong ? durationSeconds(part.text) : null;
              if (seconds) {
                const key = `${index}-${j}`;
                const t = timers.find((x) => x.key === key);
                return (
                  <Text
                    key={j}
                    onPress={() => onDurationPress(key, part.text, seconds)}
                    accessibilityRole="button"
                    accessibilityLabel={t ? `Minuteur ${part.text}` : `Lancer un minuteur de ${part.text}`}
                    style={[styles.durationChip, t && styles.durationChipActive, t?.done && styles.durationChipDone]}
                  >
                    {' ⏱ '}
                    {t ? (t.done ? 'Prêt !' : formatCountdown(remainingOf(t, now))) : part.text}{' '}
                  </Text>
                );
              }
              if (part.strong) {
                return (
                  <Text key={j} style={styles.stepStrong}>
                    {part.text}
                  </Text>
                );
              }
              return markIngredients(part.text, ingredientNames).map((seg, k) => {
                if (seg.ingredient == null) return seg.text;
                return (
                  <Text key={`${j}-${k}`} style={styles.stepIngredient}>
                    {seg.text}
                  </Text>
                );
              });
            })}
          </Text>

          {forStep.length > 0 ? (
            <View style={styles.tiles}>
              {forStep.map((ing) => (
                <IngredientTile key={ing.key} ing={ing} />
              ))}
            </View>
          ) : null}
        </ScrollView>

        {timers.length > 0 ? (
          <View style={styles.timers}>
            {timers.map((t) => (
              <TimerCard
                key={t.key}
                timer={t}
                remaining={remainingOf(t, now)}
                onToggle={() => togglePause(t.key)}
                onAddMinute={() => addMinute(t.key)}
                onRemove={() => removeTimer(t.key)}
                onGoToStep={() => goTo(t.step)}
              />
            ))}
          </View>
        ) : null}

        <View style={styles.nav}>
          <Pressable
            onPress={() => goTo(index - 1)}
            disabled={index === 0}
            accessibilityRole="button"
            accessibilityLabel="Étape précédente"
            style={({ pressed }) => [
              styles.navButton,
              styles.navSecondary,
              index === 0 && { opacity: 0.35 },
              pressed && styles.navPressed,
            ]}
          >
            <ChevronLeftIcon color={colors.accent} size={22} />
            <Text style={styles.navSecondaryText}>Précédente</Text>
          </Pressable>
          <Pressable
            onPress={() => (index === last ? exit() : goTo(index + 1))}
            accessibilityRole="button"
            accessibilityLabel={index === last ? 'Terminer' : 'Étape suivante'}
            style={({ pressed }) => [styles.navButton, styles.navPrimary, pressed && styles.navPressed]}
          >
            <Text style={styles.navPrimaryText}>{index === last ? 'Terminé !' : 'Suivante'}</Text>
            {index === last ? null : <ChevronRightIcon color={colors.onAccent} size={22} />}
          </Pressable>
        </View>
      </View>
    </SafeAreaView>
  );
}

/** Pastille façon Jow : emoji dans un rond, quantité puis nom en dessous. */
function IngredientTile({ ing }: { ing: CookIngredient }) {
  const qty = shortUnits(ing.qty);
  const name = ing.name.replace(/\s*\([^)]*\)/g, '').trim();
  return (
    <View style={styles.tile} accessible accessibilityLabel={`${qty} ${name}`.trim()}>
      <View style={styles.tileCircle}>
        <Text style={styles.tileEmoji}>{ingredientEmoji(ing.names)}</Text>
      </View>
      {qty ? <Text style={styles.tileQty}>{qty}</Text> : null}
      <Text style={styles.tileName} numberOfLines={2}>
        {name}
      </Text>
    </View>
  );
}

/** Unités raccourcies pour tenir sous une pastille : « 3 c. à s. » plutôt que « 3 cuillères à soupe ». */
const shortUnits = (qty: string) =>
  qty
    .replace(/cuill[eè]res?\s+à\s+soupe/i, 'c. à s.')
    .replace(/cuill[eè]res?\s+à\s+caf[eé]/i, 'c. à c.');

function TimerCard({
  timer,
  remaining,
  onToggle,
  onAddMinute,
  onRemove,
  onGoToStep,
}: {
  timer: Timer;
  remaining: number;
  onToggle: () => void;
  onAddMinute: () => void;
  onRemove: () => void;
  onGoToStep: () => void;
}) {
  const paused = !timer.endsAt && !timer.done;
  const fg = timer.done ? colors.onAccent : colors.accent;
  return (
    <View style={[styles.timerCard, timer.done && styles.timerCardDone]}>
      <Pressable onPress={onGoToStep} style={styles.timerInfo} accessibilityLabel={`Aller à l'étape ${timer.step + 1}`}>
        <TimerIcon color={fg} size={22} />
        <View>
          <Text style={[styles.timerLabel, timer.done && { color: colors.onAccent }]}>
            Étape {timer.step + 1} · {timer.label}
          </Text>
          <Text style={[styles.timerValue, timer.done && { color: colors.onAccent }]}>
            {timer.done ? "C'est prêt !" : formatCountdown(remaining)}
            {paused ? <Text style={styles.timerPaused}> en pause</Text> : null}
          </Text>
        </View>
      </Pressable>
      <View style={styles.timerActions}>
        {timer.done ? null : (
          <TimerAction label={paused ? 'Reprendre' : 'Mettre en pause'} onPress={onToggle}>
            {paused ? <PlayIcon color={fg} size={18} /> : <PauseIcon color={fg} size={18} />}
          </TimerAction>
        )}
        <TimerAction label="Ajouter une minute" onPress={onAddMinute} inverted={timer.done}>
          <Text style={[styles.timerPlus, { color: fg }]}>+1</Text>
        </TimerAction>
        <TimerAction label={timer.done ? 'Arrêter' : 'Supprimer le minuteur'} onPress={onRemove} inverted={timer.done}>
          {timer.done ? <Text style={[styles.timerPlus, { color: fg }]}>OK</Text> : <CloseIcon color={fg} size={18} />}
        </TimerAction>
      </View>
    </View>
  );
}

function TimerAction({
  label,
  onPress,
  inverted,
  children,
}: {
  label: string;
  onPress: () => void;
  inverted?: boolean;
  children: React.ReactNode;
}) {
  return (
    <Pressable
      onPress={onPress}
      hitSlop={4}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [
        styles.timerAction,
        inverted && styles.timerActionInverted,
        pressed && { opacity: 0.6 },
      ]}
    >
      {children}
    </Pressable>
  );
}

/** Ingrédients aux quantités des portions choisies sur la fiche (param `servings`). */
function cookIngredients(recipe: Recipe, servingsParam?: string): CookIngredient[] {
  const chosen = Number(servingsParam);
  const factor = recipe.servings && chosen > 0 ? chosen / recipe.servings : 1;
  if (recipe.recipe_ingredients && recipe.recipe_ingredients.length > 0) {
    return recipe.recipe_ingredients.map((link) => {
      const display = link.raw_name ?? link.ingredients.display_name;
      return {
        key: link.id,
        ...formatIngredient(link.quantity, link.unit, display, factor),
        names: [link.raw_name, link.ingredients.display_name, link.ingredients.canonical_name],
      };
    });
  }
  return recipe.ingredients.map((ing, i) => ({
    key: `${ing.name}-${i}`,
    ...formatIngredient(ing.quantity, ing.unit, ing.name, factor),
    names: [ing.name, ing.canonical_name],
  }));
}

/**
 * Écran maintenu allumé tant que le mode cuisine est ouvert. Sur le web (Wake
 * Lock API), le navigateur relâche le verrou quand l'onglet passe en arrière-plan :
 * on le reprend au retour. Navigateur non compatible : on n'insiste pas.
 */
function useScreenAwake() {
  useEffect(() => {
    const tag = 'gjize-cook-mode';
    const acquire = () => {
      activateKeepAwakeAsync(tag).catch(() => {});
    };
    acquire();
    const onVisible = () => {
      if (document.visibilityState === 'visible') acquire();
    };
    if (Platform.OS === 'web') document.addEventListener('visibilitychange', onVisible);
    return () => {
      if (Platform.OS === 'web') document.removeEventListener('visibilitychange', onVisible);
      deactivateKeepAwake(tag).catch(() => {});
    };
  }, []);
}

// Bip du minuteur sur le web (sur mobile natif : vibration). Le navigateur
// n'autorise le son qu'après un geste : on « déverrouille » au lancement du minuteur.
let audioCtx: AudioContext | null = null;
function unlockAudio() {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return;
  const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return;
  audioCtx ??= new Ctx();
  audioCtx.resume().catch(() => {});
}
function beep() {
  const ctx = audioCtx;
  if (!ctx) return;
  for (const offset of [0, 0.3, 0.6]) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = 880;
    osc.connect(gain);
    gain.connect(ctx.destination);
    const t = ctx.currentTime + offset;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.35, t + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
    osc.start(t);
    osc.stop(t + 0.25);
  }
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.lg, padding: spacing.xl, backgroundColor: colors.bg },
  emptyText: { fontFamily: fonts.medium, fontSize: 18, color: colors.textMuted, textAlign: 'center' },
  inner: { flex: 1, paddingHorizontal: spacing.lg, paddingTop: spacing.sm, paddingBottom: spacing.md, gap: spacing.md },
  innerWide: { width: '100%', maxWidth: 820, alignSelf: 'center', paddingHorizontal: spacing.xl },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, marginHorizontal: -spacing.sm },
  iconButton: { width: 40, height: 44, alignItems: 'center', justifyContent: 'center' },
  dots: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', gap: 6 },
  dot: { borderRadius: radii.pill, backgroundColor: colors.border },
  dotDone: { backgroundColor: colors.pop },
  dotCurrent: { backgroundColor: colors.accent },
  // Le filigrane ne doit jamais élargir la zone : sinon le navigateur la fait défiler de côté.
  scroll: { flex: 1, overflow: 'hidden' },
  body: { paddingTop: spacing.xl, paddingBottom: spacing.lg, gap: spacing.lg },
  ghost: {
    position: 'absolute',
    top: -spacing.md,
    right: 0,
    fontFamily: fonts.display,
    // Plus pâle que le rose poudré des pastilles : le chiffre reste un fond,
    // jamais confondu avec une durée posée dessus.
    color: '#FCE6E9',
    letterSpacing: -8,
  },
  stepText: { fontFamily: fonts.medium, color: colors.text },
  stepStrong: { fontFamily: fonts.bold, color: colors.accent },
  stepIngredient: { fontFamily: fonts.semibold, color: colors.accent },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: spacing.md },
  tile: { width: 92, alignItems: 'center', gap: 2 },
  tileCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    marginBottom: spacing.xs,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
    ...shadows.soft,
  },
  tileEmoji: { fontSize: 32, lineHeight: 40 },
  tileQty: { fontFamily: fonts.bold, fontSize: 15, color: colors.accent, textAlign: 'center' },
  tileName: { fontFamily: fonts.medium, fontSize: 14, lineHeight: 18, color: colors.text, textAlign: 'center' },
  durationChip: {
    fontFamily: fonts.bold,
    color: colors.text,
    backgroundColor: colors.pop,
    borderRadius: radii.sm,
    fontVariant: ['tabular-nums'],
  },
  durationChipActive: { backgroundColor: colors.accent, color: colors.onAccent },
  durationChipDone: { backgroundColor: colors.success, color: colors.onAccent },
  timers: { gap: spacing.sm },
  timerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radii.md,
    borderWidth: 1.5,
    borderColor: colors.accent,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
  },
  timerCardDone: { backgroundColor: colors.success, borderColor: colors.success },
  timerInfo: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  timerLabel: { fontFamily: fonts.medium, fontSize: 13, color: colors.textMuted },
  timerValue: { fontFamily: fonts.display, fontSize: 26, color: colors.text, fontVariant: ['tabular-nums'] },
  timerPaused: { fontFamily: fonts.medium, fontSize: 14, color: colors.textMuted },
  timerActions: { flexDirection: 'row', gap: spacing.sm },
  timerAction: {
    width: 44,
    height: 44,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.accentMuted,
  },
  timerActionInverted: { backgroundColor: 'rgba(255,255,255,0.22)' },
  timerPlus: { fontFamily: fonts.bold, fontSize: 15 },
  nav: { flexDirection: 'row', gap: spacing.md },
  navButton: {
    flex: 1,
    minHeight: 64,
    borderRadius: radii.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  navSecondary: { backgroundColor: colors.surface, borderWidth: 1.5, borderColor: colors.border },
  navPrimary: { flex: 1.4, backgroundColor: colors.accent, ...shadows.button },
  navPressed: { transform: [{ translateY: 2 }], boxShadow: 'none' },
  navSecondaryText: { fontFamily: fonts.bold, fontSize: 18, color: colors.accent },
  navPrimaryText: { fontFamily: fonts.bold, fontSize: 18, color: colors.onAccent },
});
