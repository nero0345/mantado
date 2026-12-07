// Which manta this device shows (D-117) and when it crosses the page: after every tenth task
// ticked off on this device.
// Stored per browser like the colour scheme; the drawing itself is in components/Manta.tsx.
import { useSyncExternalStore } from 'react';
import { DEFAULT_MANTA, earnsManta, mantaVariant } from '@family-tasks/shared';

const KEY = 'mantado.manta';
const listeners = new Set<() => void>();

export function mantaChoice(): string {
  try {
    return mantaVariant(localStorage.getItem(KEY)).id;
  } catch {
    return DEFAULT_MANTA;
  }
}

export function setMantaChoice(id: string): void {
  try {
    if (id === DEFAULT_MANTA) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, id);
  } catch {
    // private mode: applies until the page is closed
  }
  current = mantaVariant(id).id;
  for (const l of listeners) l();
}

let current = typeof localStorage === 'undefined' ? DEFAULT_MANTA : mantaChoice();

export function useMantaChoice(): string {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
    () => DEFAULT_MANTA,
  );
}

export function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false);
}

export function isDarkTheme(): boolean {
  return typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark';
}

const DONE_KEY = 'mantado.manta.done';
const requests = new Set<() => void>();

/**
 * `?manta` in the address lets it cross once right after loading, to show it to someone.
 */
const forced = typeof location !== 'undefined' && new URLSearchParams(location.search).has('manta');
let surprise = typeof window !== 'undefined' && forced;

/** Counts a task ticked off here; every tenth one sends the manta across (D-117). */
export function noteTaskDone(): void {
  let count = 1;
  try {
    count = Number(localStorage.getItem(DONE_KEY) ?? '0') + 1;
    localStorage.setItem(DONE_KEY, String(count));
  } catch {
    // private mode: without a counter there is no reward
    return;
  }
  if (earnsManta(count) && !prefersReducedMotion()) {
    surprise = true;
    for (const l of requests) l();
  }
}

/** Called whenever a crossing has been earned. */
export function onSurprise(listener: () => void): () => void {
  requests.add(listener);
  return () => requests.delete(listener);
}

/** True once per earned crossing. */
export function takeSurprise(): boolean {
  const s = surprise;
  surprise = false;
  return s;
}
