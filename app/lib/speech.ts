import * as Speech from 'expo-speech';
import { Platform } from 'react-native';

/**
 * Lecture à voix haute du mode cuisine, avec la synthèse vocale de l'appareil
 * (iOS, Android) ou du navigateur (Web Speech API) : gratuite et hors ligne sur
 * mobile. Le texte est d'abord réécrit pour être dit comme on le lirait :
 * « 10 min » → « 10 minutes », « 190°C » → « 190 degrés »…
 */

const REWRITES: [RegExp, string][] = [
  [/\*\*/g, ''],
  [/(\d)\s*[-–]\s*(\d)/g, '$1 à $2'],
  [/(\d+)\s*½/g, '$1 et demi'],
  [/½/g, 'un demi'],
  [/¼/g, 'un quart'],
  [/¾/g, 'trois quarts'],
  [/(\d+(?:[.,]\d+)?)\s*°\s*C\b/g, '$1 degrés'],
  [/(\d+)\s*°/g, '$1 degrés'],
  [/\b1\s*h\s*(\d{1,2})\b/g, '1 heure $1'],
  [/(\d+)\s*h\s*(\d{1,2})\b/g, '$1 heures $2'],
  [/\b1\s*h\b/g, '1 heure'],
  [/(\d+)\s*h\b/g, '$1 heures'],
  [/(\d+)\s*(?:min|mn)\b\.?/g, '$1 minutes'],
  [/(\d+)\s*(?:sec|s)\b\.?/g, '$1 secondes'],
  [/(\d+(?:[.,]\d+)?)\s*kg\b/g, '$1 kilos'],
  [/(\d+(?:[.,]\d+)?)\s*g\b/g, '$1 grammes'],
  [/(\d+(?:[.,]\d+)?)\s*ml\b/g, '$1 millilitres'],
  [/(\d+(?:[.,]\d+)?)\s*cl\b/g, '$1 centilitres'],
  [/(\d+(?:[.,]\d+)?)\s*l\b/g, '$1 litres'],
  [/\bc\.\s*à\s*s\.?/gi, 'cuillère à soupe'],
  [/\bc\.\s*à\s*c\.?/gi, 'cuillère à café'],
  [/\bcàs\b/gi, 'cuillère à soupe'],
  [/\bcàc\b/gi, 'cuillère à café'],
  [/\benv\./gi, 'environ'],
  [/\s+/g, ' '],
];

export function toSpeech(text: string): string {
  return REWRITES.reduce((t, [re, by]) => t.replace(re, by), text).trim();
}

/** « 400 g » + « pois chiches » → « 400 grammes de pois chiches » ; « 2 » + « courgettes » → « 2 courgettes ». */
export function ingredientPhrase(qty: string, name: string): string {
  const cleanName = name.replace(/\s*\([^)]*\)/g, '').trim();
  if (!qty) return cleanName;
  if (/[\d½¼¾]\s*$/.test(qty)) return `${qty} ${cleanName}`;
  const de = /^[aeiouyhâàéèêîôûœ]/i.test(cleanName) ? "d'" : 'de ';
  return `${qty} ${de}${cleanName}`;
}

/** Ce que dit la voix en arrivant sur une étape : son numéro, la consigne, puis ce qu'il faut. */
export function stepSpeech(n: number, step: string, ingredients: { qty: string; name: string }[]): string {
  const consigne = step.trim().replace(/[.!…]*$/, '.');
  let text = `Étape ${n}. ${consigne}`;
  if (ingredients.length > 0) {
    text += ` Il te faut : ${ingredients.map((i) => ingredientPhrase(i.qty, i.name)).join(', ')}.`;
  }
  return toSpeech(text);
}

// --- Voix et vitesse -------------------------------------------------------

export type FrenchVoice = { id: string; name: string; recommended: boolean };

export const RATES = [
  { label: 'Plus lente', value: 0.8 },
  { label: 'Normale', value: 0.95 },
  { label: 'Plus rapide', value: 1.12 },
] as const;

// Voix connues pour bien sonner en français, par ordre de préférence.
const NICE_NAMES = ['google français', 'denise', 'henri', 'amélie', 'amelie', 'thomas', 'audrey', 'aurélie', 'aurelie', 'marie'];

/** Note d'une voix : les versions Premium / Améliorée / « Natural » d'abord, puis les voix réputées, puis fr-FR. */
function voiceScore(v: Speech.Voice): number {
  const name = v.name.toLowerCase();
  let score = 0;
  if (v.quality === Speech.VoiceQuality.Enhanced) score += 10;
  if (/premium/.test(name)) score += 12;
  if (/enhanced|améliorée|amelioree|natural|neural|online/.test(name)) score += 8;
  const nice = NICE_NAMES.findIndex((n) => name.includes(n));
  if (nice >= 0) score += 6 - nice * 0.3;
  if (/^fr[-_]fr/i.test(v.language)) score += 2;
  return score;
}

// Voix « gadgets » d'Apple (Eloquence et voix rigolotes) : inutilisables pour une recette.
const GADGET_VOICES =
  /^(eddy|flo|grandma|grandpa|reed|rocko|sandy|shelley|jacques|albert|bad news|bahh|bells|boing|bubbles|cellos|good news|jester|organ|superstar|trinoids|whisper|wobble|zarvox)\b/i;

let voicesCache: FrenchVoice[] | null = null;

// Safari (iPhone surtout) complète sa liste de voix après coup : on la relit dès
// qu'il signale un changement, plutôt que de garder la première version, parfois partielle.
const voiceListeners = new Set<() => void>();
if (Platform.OS === 'web' && typeof window !== 'undefined' && window.speechSynthesis?.addEventListener) {
  window.speechSynthesis.addEventListener('voiceschanged', () => {
    voicesCache = null;
    voiceListeners.forEach((fn) => fn());
  });
}
/** Prévient quand la liste des voix de l'appareil change. Renvoie la fonction de désabonnement. */
export function onVoicesChanged(fn: () => void): () => void {
  voiceListeners.add(fn);
  return () => voiceListeners.delete(fn);
}

/**
 * Voix françaises de l'appareil, la meilleure en premier (marquée « recommandée »).
 * `refresh` relit la liste de l'appareil au lieu de reprendre la dernière lue.
 */
export async function frenchVoices(refresh = false): Promise<FrenchVoice[]> {
  if (!refresh && voicesCache && voicesCache.length > 0) return voicesCache;
  let all: Speech.Voice[] = [];
  try {
    all = await Speech.getAvailableVoicesAsync();
  } catch {
    all = [];
  }
  const fr = all
    .filter((v) => /^fr/i.test(v.language) && !GADGET_VOICES.test(v.name.trim()))
    .sort((a, b) => voiceScore(b) - voiceScore(a));
  const seen = new Set<string>();
  voicesCache = fr
    .filter((v) => (seen.has(v.identifier) ? false : (seen.add(v.identifier), true)))
    .map((v, i) => ({
      id: v.identifier,
      // « Amélie » + fr-CA → « Amélie (Canada) » ; on retire les mentions de langue ajoutées par le système.
      name:
        (v.name.replace(/\s*\(.*\)\s*$/, '').trim() || v.name) +
        (/^fr[-_]ca/i.test(v.language) ? ' (Canada)' : /^fr[-_](be|ch)/i.test(v.language) ? ` (${v.language.slice(3).toUpperCase()})` : ''),
      recommended: i === 0,
    }));
  return voicesCache;
}

/** Voix réellement utilisée : celle choisie si elle existe encore, sinon la meilleure. */
async function currentVoice(): Promise<string | undefined> {
  const voices = await frenchVoices();
  const chosen = loadSetting(VOICE_KEY);
  return voices.find((v) => v.id === chosen)?.id ?? voices[0]?.id;
}

let speakToken = 0;
export function speak(text: string) {
  Speech.stop();
  const token = ++speakToken;
  const rate = Number(loadSetting(RATE_KEY)) || 0.95;
  // Sur le web, les voix arrivent en asynchrone : on part tout de suite si elles
  // sont déjà connues, pour rester dans le geste qui a déclenché la lecture.
  const go = (voice?: string) => {
    if (token !== speakToken) return;
    Speech.speak(text, { language: 'fr-FR', rate, voice });
  };
  if (voicesCache) go(voicesCache.find((v) => v.id === loadSetting(VOICE_KEY))?.id ?? voicesCache[0]?.id);
  else currentVoice().then(go, () => go());
}

export function getChosenVoice(): string | null {
  return loadSetting(VOICE_KEY);
}
export function setChosenVoice(id: string) {
  saveSetting(VOICE_KEY, id);
}
export function getRate(): number {
  return Number(loadSetting(RATE_KEY)) || 0.95;
}
export function setRate(rate: number) {
  saveSetting(RATE_KEY, String(rate));
}

export function stopSpeaking() {
  Speech.stop();
}

// Réglages retenus entre deux ouvertures du mode cuisine
// (localStorage sur le web, le temps de la session sur mobile).
const ON_KEY = 'gjize-cook-voice';
const VOICE_KEY = 'gjize-cook-voice-id';
const RATE_KEY = 'gjize-cook-voice-rate';
const memory: Record<string, string> = {};
const hasStorage = () => Platform.OS === 'web' && typeof localStorage !== 'undefined';
function loadSetting(key: string): string | null {
  return hasStorage() ? localStorage.getItem(key) : (memory[key] ?? null);
}
function saveSetting(key: string, value: string) {
  memory[key] = value;
  if (hasStorage()) localStorage.setItem(key, value);
}

export function loadVoicePref(): boolean {
  return loadSetting(ON_KEY) === '1';
}
export function saveVoicePref(on: boolean) {
  saveSetting(ON_KEY, on ? '1' : '0');
}
