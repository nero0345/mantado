// Acting on several selected tasks with one "Rückgängig" (D-163).
import { t, type Task, type TaskFields } from '@family-tasks/shared';
import { updateTask } from './actions.ts';
import { UNDO_MS, deleteWithUndo } from './undo-delete.ts';
import { showToast } from './ui-state.ts';

/** The values the fields had before, to put back on "Rückgängig". */
export function previousFields(task: Task, fields: TaskFields): TaskFields {
  return Object.fromEntries(Object.keys(fields).map((k) => [k, task[k as keyof Task]])) as TaskFields;
}

/** Only who has full access may move or delete; the assignee may tick off and change the date. */
export function mayChange(task: Pick<Task, 'access'>, what: 'status' | 'date' | 'topic' | 'delete'): boolean {
  return task.access === 'full' || what === 'status' || what === 'date';
}

/** Applies `fields(task)` to every task that changes, then offers "Rückgängig". */
export async function bulkUpdate(tasks: Task[], fields: (task: Task) => TaskFields, message: (n: number) => string): Promise<void> {
  const changes = tasks
    .map((task) => ({ task, next: fields(task) }))
    .filter(({ task, next }) => Object.entries(next).some(([k, v]) => task[k as keyof Task] !== v))
    .map(({ task, next }) => ({ id: task.id, next, before: previousFields(task, next) }));
  for (const c of changes) await updateTask(c.id, c.next);
  showToast(
    message(changes.length),
    'info',
    { label: t('Rückgängig'), run: () => void Promise.all(changes.map((c) => updateTask(c.id, c.before))) },
    UNDO_MS,
  );
}

export function bulkDelete(tasks: Task[]): void {
  deleteWithUndo(tasks, tasks.length === 1 ? t('„{title}“ gelöscht', { title: tasks[0]!.title }) : t('{n} Aufgaben gelöscht', { n: tasks.length }));
}
