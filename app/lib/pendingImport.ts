import { AppState, Platform } from 'react-native';
import { api, ApiError, type ImportResponse } from './api';

/**
 * Import en cours, mémorisé pour le reprendre si la connexion coupe (changement
 * d'appli, écran verrouillé) ou si la page est rechargée. Le serveur reconnaît
 * `importId` : renvoyer la demande ne crée pas de second import.
 * (localStorage sur le web, le temps de la session sur mobile.)
 */
export type PendingImport = { importId: string; url: string; notes?: string; startedAt: number };

const KEY = 'gjize.pendingImport';
const MAX_AGE_MS = 60 * 60 * 1000; // au-delà, on ne rouvre plus l'import tout seul
const RETRY_DELAY_MS = 3000;
const MAX_FAILURES = 20; // ~1 min sans réseau, appli au premier plan

let memory: string | null = null;
const hasStorage = () => Platform.OS === 'web' && typeof localStorage !== 'undefined';

export function getPendingImport(): PendingImport | null {
  try {
    const raw = hasStorage() ? localStorage.getItem(KEY) : memory;
    const job = raw ? (JSON.parse(raw) as PendingImport) : null;
    return job && Date.now() - job.startedAt < MAX_AGE_MS ? job : null;
  } catch {
    return null;
  }
}

function save(job: PendingImport) {
  memory = JSON.stringify(job);
  try {
    if (hasStorage()) localStorage.setItem(KEY, memory);
  } catch {}
}

export function clearPendingImport() {
  memory = null;
  try {
    if (hasStorage()) localStorage.removeItem(KEY);
  } catch {}
}

/** Nouvel import, ou le même s'il est resté sans réponse (connexion perdue). */
export function createImport(url: string, notes?: string): PendingImport {
  const pending = getPendingImport();
  if (pending && pending.url === url && pending.notes === notes) return pending;
  const importId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  return { importId, url, notes, startedAt: Date.now() };
}

/** Le serveur a répondu lui-même (les 502-504 viennent de l'hébergeur). */
const isFinalError = (e: unknown) => e instanceof ApiError && ![502, 503, 504].includes(e.status);

function untilActive(): Promise<void> {
  if (AppState.currentState === 'active') return Promise.resolve();
  return new Promise((resolve) => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      sub.remove();
      resolve();
    });
  });
}

/** Lance ou reprend un import, et insiste jusqu'à la réponse du serveur. */
export async function runImport(job: PendingImport): Promise<ImportResponse> {
  save(job);
  const { importId, url, notes } = job;
  let failures = 0;
  for (;;) {
    // Au retour dans l'appli, la requête d'avant peut être morte sans erreur :
    // on l'abandonne et on redemande le résultat.
    const controller = new AbortController();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') controller.abort();
    });
    try {
      const result = await api.importRecipe({ importId, url, notes }, controller.signal);
      clearPendingImport();
      return result;
    } catch (e) {
      if (isFinalError(e)) {
        clearPendingImport();
        throw e;
      }
    } finally {
      sub.remove();
    }

    if (controller.signal.aborted) {
      failures = 0;
    } else if (AppState.currentState !== 'active') {
      await untilActive();
      failures = 0;
    } else {
      failures += 1;
      if (failures >= MAX_FAILURES) {
        throw new Error(
          "Connexion au serveur perdue. L'import a peut-être abouti : réessaie, il reprendra où il en est.",
        );
      }
      await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
    }
  }
}
