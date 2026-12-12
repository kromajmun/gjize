import { Platform } from 'react-native';

/** Plein écran navigateur : à demander depuis le tap qui ouvre le mode cuisine. */
export function enterWebFullscreen() {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return;
  document.documentElement.requestFullscreen?.().catch(() => {});
}
export function exitWebFullscreen() {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return;
  if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
}
