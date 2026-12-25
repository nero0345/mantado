// "Aufgaben" view (D-100): every task I can see, narrowed by a quick filter (preset), finer
// filters and a text search. The Inbox is one of the presets: no project, no date.
import { addDays } from './dates.ts';
import type { Comment, LocalDate, Task, Uuid } from './types.ts';
import { compareByDate, compareManual, isListable, isRelevantForMe } from './views.ts';

/**
 * inbox: open, without project and without date (loose ends, D-100). all: open and done.
 * overdue / mine / in_progress: open tasks only. done: only done ones.
 */
export type TaskPreset = 'inbox' | 'all' | 'overdue' | 'mine' | 'in_progress' | 'done';

/** any; none = without date; today; next7 = today and the 6 days after; range = from..to. */
export type DueFilter = 'any' | 'none' | 'today' | 'next7' | 'range';

export interface TaskSearch {
  preset: TaskPreset;
  /** Words that all have to appear in title, description, place, a subtask or a comment. */
  text: string;
  /** null = every project, 'none' = without project. */
  topic: Uuid | 'none' | null;
  label: Uuid | null;
  /** null = everyone, 'me', 'nobody' = unassigned, or a user id. */
  assignee: 'me' | 'nobody' | Uuid | null;
  due: DueFilter;
  from: LocalDate | null;
  to: LocalDate | null;
}

export const DEFAULT_TASK_SEARCH: TaskSearch = {
  preset: 'inbox',
  text: '',
  topic: null,
  label: null,
  assignee: null,
  due: 'any',
  from: null,
  to: null,
};

/** How many of the finer filters (not preset and text) are set; for the badge on the button. */
export function activeFilterCount(s: TaskSearch): number {
  return [s.topic !== null, s.label !== null, s.assignee !== null, s.due !== 'any'].filter(Boolean).length;
}

/** Lower case without accents, ß as ss: "Fußübung" is found by "fussubung" and "FUSS". */
export function normalizeSearchText(value: string): string {
  return value.normalize('NFKD').replace(/\p{M}/gu, '').toLocaleLowerCase('de-DE').replace(/ß/g, 'ss');
}

export function searchWords(text: string): string[] {
  return normalizeSearchText(text).split(/\s+/).filter(Boolean);
}

/** Inbox preset: like the Inbox before (D-031), but only without a date (D-100). */
export function isInInbox(task: Task, visibleTopicIds: ReadonlySet<Uuid>, me: Uuid): boolean {
  if (!isListable(task) || task.status === 'done' || task.due_date !== null) return false;
  if (task.topic_id === null) return isRelevantForMe(task, me);
  return task.assignee_id === me && !visibleTopicIds.has(task.topic_id);
}

export function countInbox(tasks: Iterable<Task>, visibleTopicIds: ReadonlySet<Uuid>, me: Uuid): number {
  let n = 0;
  for (const t of tasks) if (isInInbox(t, visibleTopicIds, me)) n++;
  return n;
}

function matchesPreset(task: Task, s: TaskSearch, visibleTopicIds: ReadonlySet<Uuid>, me: Uuid, today: LocalDate): boolean {
  const done = task.status === 'done';
  switch (s.preset) {
    case 'inbox':
      return isInInbox(task, visibleTopicIds, me);
    case 'all':
      return true;
    case 'overdue':
      return !done && task.due_date !== null && task.due_date < today;
    case 'mine':
      return !done && task.assignee_id === me;
    case 'in_progress':
      return task.status === 'in_progress';
    case 'done':
      return done;
  }
}

function matchesFilters(task: Task, s: TaskSearch, me: Uuid, today: LocalDate): boolean {
  if (s.topic === 'none' ? task.topic_id !== null : s.topic !== null && task.topic_id !== s.topic) return false;
  if (s.label !== null && !task.label_ids.includes(s.label)) return false;
  if (s.assignee === 'me' && task.assignee_id !== me) return false;
  if (s.assignee === 'nobody' && task.assignee_id !== null) return false;
  if (s.assignee !== null && s.assignee !== 'me' && s.assignee !== 'nobody' && task.assignee_id !== s.assignee) return false;
  const due = task.due_date;
  switch (s.due) {
    case 'any':
      return true;
    case 'none':
      return due === null;
    case 'today':
      return due === today;
    case 'next7':
      return due !== null && due >= today && due <= addDays(today, 6);
    case 'range':
      return due !== null && (s.from === null || due >= s.from) && (s.to === null || due <= s.to);
  }
}

function compareDoneAt(a: Task, b: Task): number {
  const ad = a.done_at ?? '';
  const bd = b.done_at ?? '';
  if (ad !== bd) return ad > bd ? -1 : 1;
  return compareManual(a, b);
}

/**
 * The "Aufgaben" list: top-level tasks matching preset, filters and text, split into open
 * and done. Subtasks are not listed themselves; a match in a subtask finds its parent, a match
 * in a comment the task it belongs to (D-212).
 * Inbox in manual order, other open tasks by date, done ones newest first.
 */
export function searchTasks(
  tasks: readonly Task[],
  s: TaskSearch,
  visibleTopicIds: ReadonlySet<Uuid>,
  me: Uuid,
  today: LocalDate,
  comments: Iterable<Pick<Comment, 'task_id' | 'body' | 'deleted_at'>> = [],
): { open: Task[]; done: Task[] } {
  const words = searchWords(s.text);
  const haystack = new Map<Uuid, string>();
  if (words.length > 0) {
    const add = (id: Uuid, value: string | null) => {
      if (value) haystack.set(id, `${haystack.get(id) ?? ''} ${normalizeSearchText(value)}`);
    };
    for (const t of tasks) {
      if (t.deleted_at !== null) continue;
      const owner = t.parent_id ?? t.id;
      add(owner, t.title);
      if (t.parent_id === null) {
        add(owner, t.description);
        add(owner, t.location);
      }
    }
    const owners = new Map(tasks.map((t) => [t.id, t.parent_id ?? t.id]));
    for (const c of comments) {
      const owner = owners.get(c.task_id);
      if (owner && !c.deleted_at) add(owner, c.body);
    }
  }
  const open: Task[] = [];
  const done: Task[] = [];
  for (const t of tasks) {
    if (!isListable(t)) continue;
    if (!matchesPreset(t, s, visibleTopicIds, me, today) || !matchesFilters(t, s, me, today)) continue;
    if (words.length > 0) {
      const text = haystack.get(t.id) ?? '';
      if (!words.every((w) => text.includes(w))) continue;
    }
    (t.status === 'done' ? done : open).push(t);
  }
  open.sort(s.preset === 'inbox' ? compareManual : compareByDate);
  done.sort(compareDoneAt);
  return { open, done };
}
