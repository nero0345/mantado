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

export interface Toast {
  id: number;
  message: string;
  tone: 'info' | 'error';
}
const toasts = createStore<Toast[]>([]);
let toastId = 0;
export function showToast(message: string, tone: Toast['tone'] = 'info'): void {
  const toast = { id: ++toastId, message, tone };
  toasts.set([...toasts.get(), toast]);
  setTimeout(() => toasts.set(toasts.get().filter((t) => t.id !== toast.id)), 4500);
}
export const useToasts = () => useSyncExternalStore(toasts.subscribe, toasts.get);
