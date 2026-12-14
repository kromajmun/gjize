import { useLocalSearchParams, useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  GestureResponderEvent,
  Animated,
  Easing,
  Image,
  Modal,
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
import Svg, { Circle, Path } from 'react-native-svg';
import { api, Recipe } from '../../lib/api';
import {
  durationSeconds,
  formatCountdown,
  formatIngredient,
  highlightStep,
  markIngredients,
} from '../../lib/recipes';
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  CloseIcon,
  PauseIcon,
  PlayIcon,
  SpeakerIcon,
  SpeakerOffIcon,
  TimerIcon,
} from '../../components/Icons';
import {
  FrenchVoice,
  frenchVoices,
  getChosenVoice,
  getRate,
  loadVoicePref,
  onVoicesChanged,
  RATES,
  saveVoicePref,
  setChosenVoice,
  setRate,
  speak,
  stepSpeech,
  stopSpeaking,
  toSpeech,
} from '../../lib/speech';
import { colors, fonts, radii, shadows, spacing } from '../../lib/theme';
import { exitWebFullscreen } from '../../lib/fullscreen';
import { startLockScreenTimer, stopLockScreenTimer, updateLockScreenTimer } from '../../lib/lockScreenTimer';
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

const catBonAppetit = require('../../assets/images/cat-bon-appetit.png');
const CAT_RATIO = 448 / 640;
const NATIVE_DRIVER = Platform.OS !== 'web';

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
  const [finished, setFinished] = useState(false);
  const [voiceOn, setVoiceOn] = useState(loadVoicePref);
  const [voiceMenu, setVoiceMenu] = useState(false);
  // Les voix se chargent dès l'ouverture, pour que la première lecture parte tout de suite.
  useEffect(() => {
    frenchVoices();
  }, []);
  const [timers, setTimers] = useState<Timer[]>([]);
  const [now, setNow] = useState(() => Date.now());

  useScreenAwake();

  const steps = recipe?.steps ?? [];
  const last = Math.max(0, steps.length - 1);
  const step = steps[index] ?? '';

  const exit = useCallback(() => {
    stopSpeaking();
    exitWebFullscreen();
    if (router.canGoBack()) router.back();
    else router.replace(`/recipe/${id}`);
  }, [router, id]);
  const goTo = useCallback((i: number) => setIndex(Math.min(last, Math.max(0, i))), [last]);
  // Avancer : étape suivante, ou écran de fin après la dernière.
  const next = useCallback(() => {
    if (index >= last) {
      unlockAudio(); // le jingle de fin a besoin du son déverrouillé par ce tap
      setFinished(true);
    }
    else setIndex(index + 1);
  }, [index, last]);
  const prev = useCallback(() => setIndex((i) => Math.max(0, i - 1)), []);

  // Glisser vers la gauche = étape suivante, vers la droite = précédente : plus
  // facile qu'un bouton à viser avec les mains prises. Seul un geste nettement
  // horizontal compte, pour laisser le défilement vertical tranquille. Écouter
  // le début et la fin du toucher suffit, sans disputer le geste au défilement.
  const touchStart = useRef<{ x: number; y: number; t: number } | null>(null);
  // Position du doigt qui vient de bouger (changedTouches : seule source fiable en fin de geste, sur le web aussi).
  const touchPoint = (e: GestureResponderEvent) => {
    const t = e.nativeEvent.changedTouches?.[0] ?? e.nativeEvent;
    return { x: t.pageX, y: t.pageY };
  };
  const onTouchStart = (e: GestureResponderEvent) => {
    touchStart.current = { ...touchPoint(e), t: Date.now() };
  };
  const onTouchEnd = (e: GestureResponderEvent) => {
    const start = touchStart.current;
    touchStart.current = null;
    if (!start) return;
    const end = touchPoint(e);
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const fast = Date.now() - start.t < 300;
    if (Math.abs(dx) < (fast ? 30 : 60) || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    if (dx < 0) next();
    else prev();
  };

  // Petite glissade du texte à chaque changement d'étape, dans le sens du geste.
  const slide = useRef(new Animated.Value(0)).current;
  const prevIndex = useRef(index);
  useEffect(() => {
    if (prevIndex.current === index) return;
    slide.setValue(index > prevIndex.current ? 40 : -40);
    prevIndex.current = index;
    Animated.timing(slide, { toValue: 0, duration: 220, easing: Easing.out(Easing.cubic), useNativeDriver: NATIVE_DRIVER }).start();
  }, [index, slide]);
  // Une glissade interrompue par l'écran de fin resterait figée en cours de route.
  useEffect(() => {
    slide.stopAnimation();
    slide.setValue(0);
  }, [finished, slide]);

  // Clavier (web / tablette) : ← → pour changer d'étape, Échap pour quitter.
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight' || e.key === ' ') next();
      else if (e.key === 'ArrowLeft') prev();
      else if (e.key === 'Escape') exit();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [next, prev, exit]);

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
    const ending = timers.filter((t) => t.endsAt && !t.done && t.endsAt <= now);
    if (ending.length === 0) return;
    setTimers((prev) => prev.map((t) => (t.endsAt && !t.done && t.endsAt <= now ? { ...t, done: true, left: 0 } : t)));
    if (voiceOnRef.current) {
      speak(ending.map((t) => toSpeech(`Le minuteur de ${t.label} est terminé.`)).join(' '));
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
    startLockScreenTimer(); // démarre dans le tap : seul moment où le navigateur accepte le son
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

  // Écran verrouillé : le minuteur le plus urgent s'affiche dans le widget « lecteur audio »
  // (terminé d'abord, puis celui qui finit le plus tôt, puis un minuteur en pause).
  const lockTimer =
    timers.find((t) => t.done) ??
    [...timers].filter((t) => t.endsAt).sort((a, b) => (a.endsAt ?? 0) - (b.endsAt ?? 0))[0] ??
    timers[0];
  const lockSecond = lockTimer ? Math.ceil(remainingOf(lockTimer, now)) : -1;
  const togglePauseRef = useRef(togglePause);
  togglePauseRef.current = togglePause;
  useEffect(() => {
    if (!lockTimer) {
      stopLockScreenTimer();
      return;
    }
    const others = timers.length > 1 ? `  (+${timers.length - 1})` : '';
    const paused = !lockTimer.endsAt && !lockTimer.done;
    updateLockScreenTimer(
      {
        title: lockTimer.done
          ? `⏰ C'est prêt ! · ${lockTimer.label}${others}`
          : `⏱ ${formatCountdown(lockSecond)}${paused ? ' (pause)' : ''} · ${lockTimer.label}${others}`,
        subtitle: recipe?.title ?? 'Gjizë',
        total: lockTimer.total,
        remaining: lockSecond,
        paused: paused || lockTimer.done,
      },
      {
        onPlay: () => paused && togglePauseRef.current(lockTimer.key),
        onPause: () => !paused && !lockTimer.done && togglePauseRef.current(lockTimer.key),
      },
    );
  }, [lockTimer, lockSecond, timers.length, recipe?.title]);
  useEffect(() => () => stopLockScreenTimer(), []);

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

  // Voix : lit l'étape à l'arrivée (bouton, swipe, flèches), se tait en sortant.
  const voiceOnRef = useRef(voiceOn);
  voiceOnRef.current = voiceOn;
  const stepText = useMemo(() => stepSpeech(step, forStep), [step, forStep]);
  useEffect(() => {
    // Lit via la ref : activer la voix ne relance pas ce qui vient d'être dit par toggleVoice.
    if (!voiceOnRef.current || finished || !step) return;
    speak(stepText);
    // index : deux étapes au texte identique sont quand même relues.
  }, [finished, stepText, step, index]);
  useEffect(() => () => stopSpeaking(), []);
  const toggleVoice = () => {
    const on = !voiceOn;
    setVoiceOn(on);
    saveVoicePref(on);
    // Le premier son doit partir du tap lui-même (exigence des navigateurs mobiles).
    if (on) speak(stepText);
    else stopSpeaking();
  };
  useEffect(() => {
    if (!finished) return;
    // Jingle d'abord, puis la voix une fois les notes jouées.
    try {
      playCelebration();
    } catch {
      // Un souci de son ne doit pas empêcher la voix de conclure.
    }
    if (!voiceOnRef.current) return;
    const h = setTimeout(() => speak("Et voilà, recette terminée ! Régalez-vous !"), 1300);
    return () => clearTimeout(h);
  }, [finished]);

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

  const timerCards =
    timers.length > 0 ? (
      <View style={styles.timers}>
        {timers.map((t) => (
          <TimerCard
            key={t.key}
            timer={t}
            remaining={remainingOf(t, now)}
            onToggle={() => togglePause(t.key)}
            onAddMinute={() => addMinute(t.key)}
            onRemove={() => removeTimer(t.key)}
            onGoToStep={() => {
              setFinished(false);
              goTo(t.step);
            }}
          />
        ))}
      </View>
    ) : null;

  if (finished) {
    return (
      <SafeAreaView style={styles.container}>
        <StatusBar hidden />
        <FinishScreen
          title={recipe.title}
          wide={wide}
          timers={timerCards}
          onBack={() => setFinished(false)}
          onExit={exit}
        />
        <Confetti />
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
      <VoiceMenu
        visible={voiceMenu}
        onClose={() => setVoiceMenu(false)}
        onPreview={() => speak(stepText)}
        onEnable={() => {
          setVoiceOn(true);
          saveVoicePref(true);
        }}
      />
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
          {/* Voix : même place que la croix, ce qui garde les points centrés */}
          <Pressable
            onPress={toggleVoice}
            onLongPress={() => setVoiceMenu(true)}
            delayLongPress={400}
            accessibilityHint="Appui long pour choisir la voix et la vitesse"
            hitSlop={10}
            accessibilityRole="switch"
            accessibilityState={{ checked: voiceOn }}
            accessibilityLabel={voiceOn ? 'Couper la lecture à voix haute' : 'Lire les étapes à voix haute'}
            style={({ pressed }) => [styles.iconButton, voiceOn && styles.voiceOn, pressed && { opacity: 0.5 }]}
          >
            {voiceOn ? (
              <SpeakerIcon color={colors.onAccent} size={22} />
            ) : (
              <SpeakerOffIcon color={colors.accent} size={22} />
            )}
          </Pressable>
        </View>

        <View style={styles.scroll} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
        <ScrollView ref={scrollRef} style={styles.scroll} contentContainerStyle={styles.body}>
          <Animated.View style={{ gap: spacing.xxl, transform: [{ translateX: slide }] }}>
          {/* Numéro d'étape géant en filigrane, derrière le texte */}
          <Text
            style={[styles.ghost, { fontSize: ghostSize, lineHeight: ghostSize, top: -Math.round(ghostSize * 0.45) }]}
            aria-hidden
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            pointerEvents="none"
          >
            {String(index + 1).padStart(2, '0')}
          </Text>
          <Text style={[styles.stepText, { fontSize: stepSize, lineHeight: Math.round(stepSize * 1.45) }]}>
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
          </Animated.View>
        </ScrollView>
        </View>

        {timerCards}

        {index === 0 ? <Text style={styles.swipeHint}>Astuce : glisse vers la gauche pour passer à la suite</Text> : null}

        <View style={styles.nav}>
          <Pressable
            onPress={prev}
            disabled={index === 0}
            accessibilityRole="button"
            accessibilityLabel="Étape précédente"
            style={({ pressed }) => [styles.navBack, index === 0 && { opacity: 0.35 }, pressed && styles.navPressed]}
          >
            <ChevronLeftIcon color={colors.accent} size={28} />
          </Pressable>
          <Pressable
            onPress={next}
            accessibilityRole="button"
            accessibilityLabel={index === last ? 'Terminer la recette' : 'Étape suivante'}
            style={({ pressed }) => [styles.navNext, pressed && styles.navPressed]}
          >
            <Text style={styles.navNextText}>{index === last ? 'Terminé !' : 'Suivante'}</Text>
            {index === last ? <Text style={styles.navNextText}>🎉</Text> : <ChevronRightIcon color={colors.onAccent} size={28} />}
          </Pressable>
        </View>
      </View>
    </SafeAreaView>
  );
}

/** Choix de la voix (parmi celles de l'appareil) et de la vitesse de lecture. */
function VoiceMenu({
  visible,
  onClose,
  onPreview,
  onEnable,
}: {
  visible: boolean;
  onClose: () => void;
  onPreview: () => void;
  onEnable: () => void;
}) {
  const [voices, setVoices] = useState<FrenchVoice[] | null>(null);
  const [chosen, setChosen] = useState<string | null>(getChosenVoice);
  const [rate, setRateState] = useState(getRate);
  // Liste relue à chaque ouverture, et de nouveau si l'appareil la complète pendant que le menu est ouvert.
  useEffect(() => {
    if (!visible) return;
    let alive = true;
    const load = () => frenchVoices(true).then((v) => alive && setVoices(v));
    load();
    const unsubscribe = onVoicesChanged(load);
    return () => {
      alive = false;
      unsubscribe();
    };
  }, [visible]);
  const active = chosen && voices?.some((v) => v.id === chosen) ? chosen : voices?.[0]?.id;
  const pickVoice = (id: string) => {
    setChosen(id);
    setChosenVoice(id);
    onEnable();
    onPreview();
  };
  const pickRate = (value: number) => {
    setRateState(value);
    setRate(value);
    onEnable();
    onPreview();
  };
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.sheetBackdrop} onPress={onClose} accessibilityLabel="Fermer">
        <Pressable style={styles.sheet} onPress={() => {}}>
          <View style={styles.sheetHeader}>
            <Text style={styles.sheetTitle}>Voix</Text>
            <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button" accessibilityLabel="Fermer">
              <CloseIcon color={colors.accent} size={22} />
            </Pressable>
          </View>

          <Text style={styles.sheetLabel}>Vitesse</Text>
          <View style={styles.rates}>
            {RATES.map((r) => (
              <Pressable
                key={r.value}
                onPress={() => pickRate(r.value)}
                accessibilityRole="radio"
                accessibilityState={{ checked: rate === r.value }}
                style={[styles.rate, rate === r.value && styles.rateOn]}
              >
                <Text style={[styles.rateText, rate === r.value && styles.rateTextOn]}>{r.label}</Text>
              </Pressable>
            ))}
          </View>

          <Text style={styles.sheetLabel}>Voix française</Text>
          <ScrollView style={styles.voiceList} contentContainerStyle={{ gap: spacing.xs }}>
            {voices === null ? (
              <ActivityIndicator color={colors.accent} />
            ) : voices.length === 0 ? (
              <Text style={styles.sheetHint}>Aucune voix française trouvée sur cet appareil.</Text>
            ) : (
              voices.map((v) => (
                <Pressable
                  key={v.id}
                  onPress={() => pickVoice(v.id)}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: v.id === active }}
                  style={[styles.voiceRow, v.id === active && styles.voiceRowOn]}
                >
                  <View style={[styles.radio, v.id === active && styles.radioOn]} />
                  <Text style={styles.voiceName} numberOfLines={1}>
                    {v.name}
                  </Text>
                  {v.recommended ? <Text style={styles.voiceTag}>Recommandée</Text> : null}
                </Pressable>
              ))
            )}
          </ScrollView>
          <Text style={styles.sheetHint}>
            Touche une voix pour l'écouter. Sur iPhone, des voix plus naturelles se téléchargent gratuitement dans
            Réglages › Accessibilité › Contenu énoncé › Voix.
          </Text>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

/** Fin de recette : confettis, chat qui attaque son bol et « Bon appétit ! ». */
function FinishScreen({
  title,
  wide,
  timers,
  onBack,
  onExit,
}: {
  title: string;
  wide: boolean;
  timers: React.ReactNode;
  onBack: () => void;
  onExit: () => void;
}) {
  const pop = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.spring(pop, { toValue: 1, friction: 5, tension: 70, useNativeDriver: NATIVE_DRIVER }).start();
  }, [pop]);
  const catSize = wide ? 340 : 260;
  return (
    <View style={[styles.inner, wide && styles.innerWide, { justifyContent: 'space-between' }]}>
      <View style={styles.finishBody}>
        <Animated.View
          style={{
            opacity: pop,
            transform: [
              { scale: pop.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }) },
              { rotate: pop.interpolate({ inputRange: [0, 1], outputRange: ['-12deg', '-4deg'] }) },
            ],
          }}
        >
          <Image source={catBonAppetit} style={{ width: catSize * CAT_RATIO, height: catSize }} resizeMode="contain" />
        </Animated.View>
        <Text style={[styles.finishTitle, wide && { fontSize: 64, lineHeight: 70 }]}>Bon appétit !</Text>
        <Text style={styles.finishSubtitle} numberOfLines={4}>
          <Text style={styles.finishRecipe}>{title}</Text>
          {'\n'}C'est prêt, il ne reste plus qu'à passer à table.
        </Text>
      </View>
      {timers}
      <View style={{ gap: spacing.md }}>
        <Pressable
          onPress={onExit}
          accessibilityRole="button"
          style={({ pressed }) => [styles.navNext, { flex: 0 }, pressed && styles.navPressed]}
        >
          <Text style={styles.navNextText}>Revenir à la recette</Text>
        </Pressable>
        <Pressable onPress={onBack} hitSlop={10} accessibilityRole="button" style={styles.finishLink}>
          <Text style={styles.finishLinkText}>Revoir les étapes</Text>
        </Pressable>
      </View>
    </View>
  );
}

const CONFETTI_COLORS = ['#9B3FB5', '#B9A3F7', '#17B3B8', '#13CFF2', '#F7A400', '#0E9F6E', '#3E5DBF', '#E61E7F'];

// Formes dessinées dans un carré de 40 : serpentins, vagues, arcs, bâtonnets et pastilles.
type ConfettiShape = 'squiggle' | 'wave' | 'arc' | 'stick' | 'dot';
const SHAPES: ConfettiShape[] = ['squiggle', 'squiggle', 'wave', 'wave', 'arc', 'stick', 'stick', 'dot'];
const SHAPE_PATHS: Record<Exclude<ConfettiShape, 'dot'>, string> = {
  squiggle: 'M26 6 C12 6 12 18 20 20 C28 22 28 34 14 34',
  wave: 'M4 22 Q9 12 14 22 T24 22 T34 22',
  arc: 'M28 10 A10 10 0 1 0 28 30',
  stick: 'M14 26 L26 14',
};

function ConfettiPiece({ shape, color, size }: { shape: ConfettiShape; color: string; size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 40 40">
      {shape === 'dot' ? (
        <Circle cx={20} cy={20} r={6} fill={color} />
      ) : (
        <Path d={SHAPE_PATHS[shape]} stroke={color} strokeWidth={6} strokeLinecap="round" fill="none" />
      )}
    </Svg>
  );
}

/**
 * Pluie de serpentins jouée une fois : ils partent tous du haut, répartis sur
 * toute la largeur, et tombent jusqu'en bas de l'écran sans bloquer les taps.
 */
function Confetti({ count = 60 }: { count?: number }) {
  const { width, height } = useWindowDimensions();
  const pieces = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => ({
        // Réparti par tranches pour couvrir toute la largeur, avec un peu de hasard.
        x: ((i + Math.random()) / count) * width - 20,
        drift: (Math.random() - 0.5) * 80,
        delay: Math.random() * 900,
        duration: 2800 + Math.random() * 1800,
        spin: (Math.random() < 0.5 ? -1 : 1) * (180 + Math.random() * 360),
        size: 30 + Math.random() * 18,
        shape: SHAPES[Math.floor(Math.random() * SHAPES.length)],
        color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
        progress: new Animated.Value(0),
      })),
    // Une seule pluie par ouverture de l'écran de fin.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  useEffect(() => {
    Animated.parallel(
      pieces.map((p) =>
        Animated.timing(p.progress, {
          toValue: 1,
          duration: p.duration,
          delay: p.delay,
          easing: Easing.linear,
          useNativeDriver: NATIVE_DRIVER,
        }),
      ),
    ).start();
  }, [pieces]);
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { overflow: 'hidden', zIndex: 10 }]}>
      {pieces.map((p, i) => (
        <Animated.View
          key={i}
          style={{
            position: 'absolute',
            left: p.x,
            top: -p.size,
            opacity: p.progress.interpolate({ inputRange: [0, 0.9, 1], outputRange: [1, 1, 0] }),
            transform: [
              { translateY: p.progress.interpolate({ inputRange: [0, 1], outputRange: [0, height + p.size * 2] }) },
              {
                translateX: p.progress.interpolate({
                  inputRange: [0, 0.33, 0.66, 1],
                  outputRange: [0, p.drift, -p.drift * 0.5, p.drift * 0.3],
                }),
              },
              { rotate: p.progress.interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${p.spin}deg`] }) },
            ],
          }}
        >
          <ConfettiPiece shape={p.shape} color={p.color} size={p.size} />
        </Animated.View>
      ))}
    </View>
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
/**
 * Petit jingle de fin de recette : arpège joyeux (do-mi-sol-do) puis deux notes
 * scintillantes. Sur le web via WebAudio ; sur mobile natif, une vibration festive.
 */
function playCelebration() {
  const ctx = audioCtx;
  if (!ctx) {
    Vibration.vibrate([0, 60, 60, 60, 60, 140]);
    return;
  }
  const notes: [number, number, number][] = [
    // fréquence (Hz), départ (s), durée (s)
    [523.25, 0, 0.16],
    [659.25, 0.12, 0.16],
    [783.99, 0.24, 0.16],
    [1046.5, 0.36, 0.5],
    [1318.5, 0.62, 0.12],
    [1568.0, 0.72, 0.45],
  ];
  for (const [freq, start, dur] of notes) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.value = freq;
    osc.connect(gain);
    gain.connect(ctx.destination);
    const t = ctx.currentTime + start;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.28, t + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }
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
  inner: { flex: 1, paddingHorizontal: spacing.xl, paddingTop: spacing.sm, paddingBottom: spacing.lg, gap: spacing.lg },
  innerWide: { width: '100%', maxWidth: 820, alignSelf: 'center', paddingHorizontal: spacing.xl },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, marginHorizontal: -spacing.sm },
  iconButton: { width: 40, height: 44, alignItems: 'center', justifyContent: 'center' },
  // Carte centrée plutôt que tiroir collé en bas : sur le web (barres du navigateur,
  // plein écran), le bas de l'écran n'est pas fiable et coupait la fenêtre.
  sheetBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(59, 10, 24, 0.35)',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  sheet: {
    width: '100%',
    maxWidth: 520,
    alignSelf: 'center',
    maxHeight: '90%',
    backgroundColor: colors.bg,
    borderRadius: radii.lg,
    padding: spacing.xl,
    gap: spacing.md,
  },
  sheetHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sheetTitle: { fontFamily: fonts.display, fontSize: 26, color: colors.accent },
  sheetLabel: { fontFamily: fonts.semibold, fontSize: 13, color: colors.textMuted, textTransform: 'uppercase', letterSpacing: 0.8 },
  sheetHint: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 18, color: colors.textMuted },
  rates: { flexDirection: 'row', gap: spacing.sm },
  rate: {
    flex: 1,
    minHeight: 44,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.border,
  },
  rateOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  rateText: { fontFamily: fonts.semibold, fontSize: 14, color: colors.accent },
  rateTextOn: { color: colors.onAccent },
  voiceList: { flexShrink: 1, maxHeight: 280 },
  voiceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 48,
    paddingHorizontal: spacing.md,
    borderRadius: radii.md,
    backgroundColor: colors.surface,
  },
  voiceRowOn: { backgroundColor: colors.accentMuted },
  radio: { width: 18, height: 18, borderRadius: 9, borderWidth: 2, borderColor: colors.border },
  radioOn: { borderColor: colors.accent, borderWidth: 6 },
  voiceName: { flex: 1, fontFamily: fonts.medium, fontSize: 16, color: colors.text },
  voiceTag: {
    fontFamily: fonts.semibold,
    fontSize: 12,
    color: colors.accent,
    backgroundColor: colors.bg,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: radii.pill,
    overflow: 'hidden',
  },
  voiceOn: { backgroundColor: colors.accent, borderRadius: radii.sm + 2, width: 40, height: 40 },
  dots: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', gap: 6 },
  dot: { borderRadius: radii.pill, backgroundColor: colors.border },
  dotDone: { backgroundColor: colors.pop },
  dotCurrent: { backgroundColor: colors.accent },
  // Le filigrane ne doit jamais élargir la zone : sinon le navigateur la fait défiler de côté.
  scroll: { flex: 1, overflow: 'hidden' },
  // Consigne centrée sur l'écran, dans les deux sens ; une longue étape défile depuis le haut.
  body: { flexGrow: 1, justifyContent: 'center', paddingTop: spacing.xxl + spacing.lg, paddingBottom: spacing.xl },
  ghost: {
    position: 'absolute',
    right: 0,
    fontFamily: fonts.display,
    // Plus pâle que le rose poudré des pastilles : le chiffre reste un fond,
    // jamais confondu avec une durée posée dessus.
    color: '#FCE6E9',
    letterSpacing: -8,
  },
  stepText: { fontFamily: fonts.medium, color: colors.text, textAlign: 'center' },
  stepStrong: { fontFamily: fonts.bold, color: colors.accent },
  stepIngredient: { fontFamily: fonts.semibold, color: colors.accent },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: spacing.lg, rowGap: spacing.xl },
  tile: { width: 92, alignItems: 'center', gap: 2 },
  tileCircle: {
    width: 64,
    height: 64,
    borderRadius: 20,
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
    borderRadius: radii.sm + 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.accentMuted,
  },
  timerActionInverted: { backgroundColor: 'rgba(255,255,255,0.22)' },
  timerPlus: { fontFamily: fonts.bold, fontSize: 15 },
  swipeHint: { fontFamily: fonts.medium, fontSize: 13, color: colors.textMuted, textAlign: 'center', marginBottom: -spacing.xs },
  nav: { flexDirection: 'row', alignItems: 'stretch', gap: spacing.md },
  navButton: {
    minHeight: 64,
    borderRadius: radii.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  navPrimary: { backgroundColor: colors.accent, ...shadows.button },
  navPrimaryText: { fontFamily: fonts.bold, fontSize: 18, color: colors.onAccent },
  // Précédente : simple rond. Suivante : grosse cible, facile à toucher du bout du coude.
  navBack: {
    width: 80,
    minHeight: 80,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.border,
  },
  navNext: {
    flex: 1,
    minHeight: 80,
    borderRadius: radii.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    backgroundColor: colors.accent,
    ...shadows.button,
  },
  navNextText: { fontFamily: fonts.bold, fontSize: 22, color: colors.onAccent },
  navPressed: { transform: [{ translateY: 2 }], boxShadow: 'none' },
  finishBody: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.lg },
  finishTitle: { fontFamily: fonts.display, fontSize: 48, lineHeight: 54, color: colors.accent, textAlign: 'center' },
  finishSubtitle: { fontFamily: fonts.medium, fontSize: 17, lineHeight: 24, color: colors.textMuted, textAlign: 'center', maxWidth: 320 },
  finishRecipe: { fontFamily: fonts.bold, color: colors.text },
  finishLink: { alignSelf: 'center', paddingVertical: spacing.xs },
  finishLinkText: { fontFamily: fonts.semibold, fontSize: 16, color: colors.accent, textDecorationLine: 'underline' },
});
