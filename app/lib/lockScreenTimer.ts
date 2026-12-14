import { Platform } from 'react-native';

/**
 * Minuteur affiché sur l'écran verrouillé (et le centre de contrôle) depuis le web,
 * via l'astuce du « lecteur audio » : la page joue un son muet en boucle, ce qui
 * lui donne droit au widget « À l'écoute » du système, dont on remplit le titre
 * avec le compte à rebours (Media Session API). Gratuit, sans app native.
 *
 * Limites assumées : comportement variable selon les versions d'iOS, et le son
 * muet prend la main sur la musique en cours. Sur mobile natif : rien (no-op).
 */

const supported = () =>
  Platform.OS === 'web' && typeof window !== 'undefined' && 'mediaSession' in navigator && typeof Audio !== 'undefined';

let audio: HTMLAudioElement | null = null;
let silentUrl: string | null = null;

/** Une seconde de silence en WAV (8 kHz, 8 bits, mono), générée sur place. */
function silentWav(): string {
  if (silentUrl) return silentUrl;
  const rate = 8000;
  const samples = rate;
  const buf = new ArrayBuffer(44 + samples);
  const v = new DataView(buf);
  const str = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, 'RIFF');
  v.setUint32(4, 36 + samples, true);
  str(8, 'WAVE');
  str(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); // PCM
  v.setUint16(22, 1, true); // mono
  v.setUint32(24, rate, true);
  v.setUint32(28, rate, true);
  v.setUint16(32, 1, true);
  v.setUint16(34, 8, true);
  str(36, 'data');
  v.setUint32(40, samples, true);
  for (let i = 0; i < samples; i++) v.setUint8(44 + i, 128); // 128 = silence en 8 bits
  silentUrl = URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
  return silentUrl;
}

/** À appeler dans le tap qui lance un minuteur : le navigateur n'autorise le son qu'après un geste. */
export function startLockScreenTimer() {
  if (!supported()) return;
  if (!audio) {
    audio = new Audio(silentWav());
    audio.loop = true;
  }
  audio.play().catch(() => {});
}

export type LockScreenInfo = {
  title: string; // ce qui s'affiche en gros : « ⏱ 12:34 · 20 minutes »
  subtitle: string; // nom de la recette
  total: number; // secondes
  remaining: number;
  paused: boolean;
};

let lastTitle = '';
let lastPosKey = '';

/** Met à jour le widget (sans effet si le titre n'a pas changé). */
export function updateLockScreenTimer(info: LockScreenInfo, handlers: { onPlay: () => void; onPause: () => void }) {
  if (!supported() || !audio) return;
  const ms = navigator.mediaSession;
  if (info.title !== lastTitle) {
    lastTitle = info.title;
    ms.metadata = new MediaMetadata({
      title: info.title,
      artist: info.subtitle,
      album: 'Gjizë · Mode cuisine',
      artwork: [
        { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
        { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
      ],
    });
  }
  // Barre de progression : le système l'anime seul, on ne la recale qu'en cas de changement.
  const position = Math.min(info.total, Math.max(0, info.total - info.remaining));
  const posKey = `${info.total}-${info.paused}-${Math.round(position / 5)}`;
  if (posKey !== lastPosKey && 'setPositionState' in ms) {
    lastPosKey = posKey;
    try {
      ms.setPositionState({ duration: Math.max(1, info.total), position, playbackRate: info.paused ? 0 : 1 } as MediaPositionState);
    } catch {
      // Safari refuse parfois un playbackRate de 0 : la barre reste simplement figée.
    }
  }
  ms.playbackState = info.paused ? 'paused' : 'playing';
  try {
    ms.setActionHandler('play', handlers.onPlay);
    ms.setActionHandler('pause', handlers.onPause);
  } catch {
    // action non gérée par ce navigateur
  }
}

/** Retire le widget et coupe le son muet (plus aucun minuteur, ou sortie du mode cuisine). */
export function stopLockScreenTimer() {
  if (!supported()) return;
  audio?.pause();
  lastTitle = '';
  lastPosKey = '';
  const ms = navigator.mediaSession;
  ms.metadata = null;
  ms.playbackState = 'none';
  try {
    ms.setActionHandler('play', null);
    ms.setActionHandler('pause', null);
  } catch {
    // rien à retirer
  }
}
