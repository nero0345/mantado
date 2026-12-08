// Ticking a task off gets a short "pop": the circle fills, the check mark appears and the phone
// gives a light tap. Only then does the task leave the list, so you can see it was done.
// Reopening a task happens at once.
import type { Task } from '@family-tasks/shared';
import { toggleDone } from './actions.ts';
import { prefersReducedMotion } from './manta.ts';

/** How long the pop shows before the task changes, in milliseconds. */
export const TICK_MS = 280;

const ticking = new Set<string>();

/** A light tap on phones that can vibrate; nothing elsewhere. */
export function haptic(ms = 12): void {
  try {
    navigator.vibrate?.(ms);
  } catch {
    // vibrate is not allowed before the first tap; that's fine
  }
}

/**
 * Toggles a task like toggleDone. When it becomes done, `check` (the .check element) pops
 * first. A second tap during the pop is ignored.
 */
export function tick(task: Task, check: Element | null | undefined): Promise<void> {
  if (task.status === 'done') return toggleDone(task);
  if (ticking.has(task.id)) return Promise.resolve();
  haptic();
  if (!check || prefersReducedMotion()) return toggleDone(task);
  ticking.add(task.id);
  check.classList.add('check--pop');
  return new Promise<void>((resolve) => setTimeout(resolve, TICK_MS))
    .then(() => toggleDone(task))
    .finally(() => {
      ticking.delete(task.id);
      check.classList.remove('check--pop');
    });
}
