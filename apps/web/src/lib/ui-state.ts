// Small global UI stores: selected task (detail panel), reminder quick view and toasts.
import { useSyncExternalStore } from 'react';

function createStore<T>(initial: T) {
  let value = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    set(next: T) {
      value = next;
      for (const l of listeners) l();
    },
    subscribe(l: () => void) {
      listeners.add(l);
      return () => listeners.delete(l);
    },
  };
}

const selected = createStore<string | null>(null);
export const openTask = (id: string | null) => selected.set(id);
export const useSelectedTaskId = () => useSyncExternalStore(selected.subscribe, selected.get);

/** Reminders shown in the quick view (D-112): notification tag and task, the clicked one first. */
export interface QuickEntry {
  tag: string;
  taskId: string;
}
const quick = createStore<QuickEntry[] | null>(null);
export const openQuick = (entries: QuickEntry[] | null) => quick.set(entries);
export const useQuick = () => useSyncExternalStore(quick.subscribe, quick.get);

export interface ToastAction {
  label: string;
  run: () => void;
}
export interface Toast {
  id: number;
  message: string;
  tone: 'info' | 'error';
  action?: ToastAction;
}
const toasts = createStore<Toast[]>([]);
let toastId = 0;
export function dismissToast(id: number): void {
  toasts.set(toasts.get().filter((t) => t.id !== id));
}
/** Shows a short message; with an action (such as "Rückgängig") as a button next to it. Returns its id. */
export function showToast(message: string, tone: Toast['tone'] = 'info', action?: ToastAction, durationMs = 4500): number {
  const toast: Toast = { id: ++toastId, message, tone, action };
  toasts.set([...toasts.get(), toast]);
  setTimeout(() => dismissToast(toast.id), durationMs);
  return toast.id;
}
export const useToasts = () => useSyncExternalStore(toasts.subscribe, toasts.get);
export const currentToasts = () => toasts.get();
