// Deleting with "Rückgängig" instead of a question (D-154). Deletion is final on the server
// (D-017), so it is held back: the tasks disappear from every list at once, and only when the
// message is gone are they really deleted. Leaving the page deletes right away.
import { useSyncExternalStore } from 'react';
import { t, type Task } from '@family-tasks/shared';
import { deleteTask } from './actions.ts';
import { showToast } from './ui-state.ts';

export const UNDO_MS = 6000;

interface Pending {
  ids: string[];
  timer: ReturnType<typeof setTimeout>;
}

let hidden = new Set<string>();
const pending = new Set<Pending>();
const listeners = new Set<() => void>();

function setHidden(next: Set<string>) {
  hidden = next;
  for (const l of listeners) l();
}

/** Ids of tasks waiting to be deleted; lists leave them (and their subtasks) out. */
export function hiddenTaskIds(): ReadonlySet<string> {
  return hidden;
}

export function useHiddenTaskIds(): ReadonlySet<string> {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => hidden,
  );
}

/** Leaves out tasks waiting to be deleted and their subtasks. */
export function withoutHidden(tasks: Task[], ids: ReadonlySet<string>): Task[] {
  if (ids.size === 0) return tasks;
  return tasks.filter((t) => !ids.has(t.id) && !(t.parent_id && ids.has(t.parent_id)));
}

async function commit(p: Pending): Promise<void> {
  if (!pending.delete(p)) return;
  clearTimeout(p.timer);
  try {
    for (const id of p.ids) await deleteTask(id);
  } finally {
    const next = new Set(hidden);
    for (const id of p.ids) next.delete(id);
    setHidden(next);
  }
}

function undo(p: Pending): void {
  if (!pending.delete(p)) return;
  clearTimeout(p.timer);
  const next = new Set(hidden);
  for (const id of p.ids) next.delete(id);
  setHidden(next);
}

/** Deletes now everything still waiting, e.g. when the page goes away. */
export async function flushDeletes(): Promise<void> {
  await Promise.all([...pending].map(commit));
}

/** Hides the tasks, shows `message` with "Rückgängig" and deletes them after UNDO_MS. */
export function deleteWithUndo(tasks: Pick<Task, 'id'>[], message: string): void {
  if (tasks.length === 0) return;
  const ids = tasks.map((t) => t.id);
  const p: Pending = { ids, timer: setTimeout(() => void commit(p), UNDO_MS) };
  pending.add(p);
  setHidden(new Set([...hidden, ...ids]));
  showToast(message, 'info', { label: t('Rückgängig'), run: () => undo(p) }, UNDO_MS);
}

if (typeof window !== 'undefined') {
  // On a phone the page is often just put away; IndexedDB writes still finish while hidden.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') void flushDeletes();
  });
  window.addEventListener('pagehide', () => void flushDeletes());
}
