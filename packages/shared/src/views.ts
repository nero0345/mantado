// Pure view logic shared by all clients (Start, Inbox, Topic list).
import { addDays, toLocalDate } from './dates.ts';
import { sortKeyBetween } from './sort.ts';
import type { LocalDate, Task, TaskStatus, Topic, Uuid } from './types.ts';

export interface StartView {
  overdue: Task[];
  today: Task[];
  tomorrow: Task[];
}

/** Without the tasks of archived projects (D-211), which only show in the project itself. */
export function withoutArchived<T extends Pick<Task, 'topic_id'>>(tasks: readonly T[], topics: Iterable<Topic>): readonly T[] {
  const archived = new Set<Uuid>();
  for (const t of topics) if (t.archived && !t.deleted_at) archived.add(t.id);
  return archived.size === 0 ? tasks : tasks.filter((t) => t.topic_id === null || !archived.has(t.topic_id));
}

/** Top-level, not deleted. */
export function isListable(task: Task): boolean {
  return task.parent_id === null && task.deleted_at === null;
}

/** Delegated by me to someone else (concept: "delegiert an X"). */
export function isDelegatedByMe(task: Task, me: Uuid): boolean {
  return task.creator_id === me && task.assignee_id !== null && task.assignee_id !== me;
}

/**
 * Relevant for my personal day views: everything I can see except tasks that
 * someone else assigned to a third person.
 */
export function isRelevantForMe(task: Task, me: Uuid): boolean {
  if (task.assignee_id === null || task.assignee_id === me) return true;
  return task.creator_id === me;
}

/** All-day before timed; all-day by priority then manual order; timed by time. */
export function compareWithinDay(a: Task, b: Task): number {
  const aDone = a.status === 'done' ? 1 : 0;
  const bDone = b.status === 'done' ? 1 : 0;
  if (aDone !== bDone) return aDone - bDone;
  if (a.due_time === null && b.due_time !== null) return -1;
  if (a.due_time !== null && b.due_time === null) return 1;
  if (a.due_time !== null && b.due_time !== null && a.due_time !== b.due_time) {
    return a.due_time < b.due_time ? -1 : 1;
  }
  if (a.priority !== b.priority) return b.priority - a.priority;
  return compareManual(a, b);
}

export function compareManual(a: Task, b: Task): number {
  if (a.sort_key !== b.sort_key) return a.sort_key < b.sort_key ? -1 : 1;
  if (a.created_at !== b.created_at) return a.created_at < b.created_at ? -1 : 1;
  return a.id < b.id ? -1 : 1;
}

export function compareByDate(a: Task, b: Task): number {
  const ad = a.due_date ?? '9999-99-99';
  const bd = b.due_date ?? '9999-99-99';
  if (ad !== bd) return ad < bd ? -1 : 1;
  return compareWithinDay(a, b);
}

export function compareByPriority(a: Task, b: Task): number {
  if (a.priority !== b.priority) return b.priority - a.priority;
  return compareByDate(a, b);
}

/**
 * 'mine': what I have to do (unassigned, assigned to me, created by me and not delegated).
 * 'delegated': only what I created and assigned to someone else (D-041).
 */
export type StartScope = 'mine' | 'delegated';

export function buildStartView(
  tasks: Iterable<Task>,
  today: LocalDate,
  me: Uuid,
  scope: StartScope = 'mine',
): StartView {
  const tomorrow = addDays(today, 1);
  const view: StartView = { overdue: [], today: [], tomorrow: [] };
  for (const t of tasks) {
    if (!isListable(t) || t.due_date === null) continue;
    const delegated = isDelegatedByMe(t, me);
    if (scope === 'delegated' ? !delegated : delegated || !isRelevantForMe(t, me)) continue;
    if (t.due_date < today) {
      if (t.status !== 'done') view.overdue.push(t);
    } else if (t.due_date === today) {
      view.today.push(t);
    } else if (t.due_date === tomorrow) {
      view.tomorrow.push(t);
    }
  }
  view.overdue.sort(compareByDate);
  view.today.sort(compareWithinDay);
  view.tomorrow.sort(compareWithinDay);
  return view;
}

/** Progress of the day: the start page ring and the Android widget. */
export interface DayProgress {
  /** Open tasks of today plus the overdue ones. */
  open: number;
  overdue: number;
  /** My tasks due today or earlier that were ticked off today (on this device's calendar). */
  done: number;
}

export function dayProgress(tasks: readonly Task[], today: LocalDate, me: Uuid): DayProgress {
  const view = buildStartView(tasks, today, me, 'mine');
  let done = 0;
  for (const t of tasks) {
    if (!isListable(t) || t.status !== 'done' || !t.done_at || t.due_date === null || t.due_date > today) continue;
    if (isDelegatedByMe(t, me) || !isRelevantForMe(t, me)) continue;
    if (toLocalDate(new Date(t.done_at)) === today) done++;
  }
  return { open: view.overdue.length + view.today.filter((t) => t.status !== 'done').length, overdue: view.overdue.length, done };
}

/**
 * Inbox: my tasks without topic, plus tasks assigned to me from topics I cannot see
 * (concept: the assignee gets them in the Inbox without access to the whole topic).
 */
export function buildInbox(tasks: Iterable<Task>, visibleTopicIds: ReadonlySet<Uuid>, me: Uuid): Task[] {
  const result: Task[] = [];
  for (const t of tasks) {
    if (!isListable(t) || t.status === 'done') continue;
    if (t.topic_id === null) {
      if (isRelevantForMe(t, me)) result.push(t);
    } else if (t.assignee_id === me && !visibleTopicIds.has(t.topic_id)) {
      result.push(t);
    }
  }
  return result.sort(compareManual);
}

export type TopicSort = 'manual' | 'date' | 'priority';

/**
 * Filter for a topic's list and board (concept: filter by label and assignee; Kanban: "mir
 * zugewiesen"). assignee: null = everyone, 'me', 'nobody' = unassigned, or a user id.
 */
export interface TopicFilter {
  assignee: 'me' | 'nobody' | Uuid | null;
  label: Uuid | null;
}

export const NO_TOPIC_FILTER: TopicFilter = { assignee: null, label: null };

export function matchesTopicFilter(task: Task, filter: TopicFilter, me: Uuid): boolean {
  if (filter.label !== null && !task.label_ids.includes(filter.label)) return false;
  switch (filter.assignee) {
    case null:
      return true;
    case 'me':
      return task.assignee_id === me;
    case 'nobody':
      return task.assignee_id === null;
    default:
      return task.assignee_id === filter.assignee;
  }
}

function compareDoneAt(a: Task, b: Task): number {
  const ad = a.done_at ?? '';
  const bd = b.done_at ?? '';
  if (ad !== bd) return ad > bd ? -1 : 1;
  return compareManual(a, b);
}

export function buildTopicList(
  tasks: Iterable<Task>,
  topicId: Uuid,
  sort: TopicSort = 'manual',
  filter: TopicFilter = NO_TOPIC_FILTER,
  me: Uuid = '',
): { open: Task[]; done: Task[] } {
  const open: Task[] = [];
  const done: Task[] = [];
  for (const t of tasks) {
    if (!isListable(t) || t.topic_id !== topicId || !matchesTopicFilter(t, filter, me)) continue;
    (t.status === 'done' ? done : open).push(t);
  }
  const cmp = sort === 'date' ? compareByDate : sort === 'priority' ? compareByPriority : compareManual;
  open.sort(cmp);
  done.sort(compareDoneAt);
  return { open, done };
}

/** Kanban: one column per status. Open and in progress in manual order, done newest first. */
export type KanbanBoard = Record<TaskStatus, Task[]>;

export function buildKanban(tasks: Iterable<Task>, topicId: Uuid, filter: TopicFilter = NO_TOPIC_FILTER, me: Uuid = ''): KanbanBoard {
  const board: KanbanBoard = { open: [], in_progress: [], done: [] };
  for (const t of tasks) {
    if (!isListable(t) || t.topic_id !== topicId || !matchesTopicFilter(t, filter, me)) continue;
    board[t.status].push(t);
  }
  board.open.sort(compareManual);
  board.in_progress.sort(compareManual);
  board.done.sort(compareDoneAt);
  return board;
}

/** What a Kanban move changes: the status and/or the position (sort_key). */
export interface KanbanMove {
  status?: TaskStatus;
  sort_key?: string;
}

/**
 * Moves a card to `index` in column `to` (index counted without the card itself).
 * Done is sorted by completion time, so a card dropped there only changes its status.
 * Returns null when nothing changes.
 */
export function kanbanMove(board: KanbanBoard, task: Task, to: TaskStatus, index: number): KanbanMove | null {
  const statusChanged = task.status !== to;
  if (to === 'done') return statusChanged ? { status: to } : null;
  const column = board[to].filter((t) => t.id !== task.id);
  const at = Math.max(0, Math.min(Math.trunc(index), column.length));
  if (!statusChanged && board[to].findIndex((t) => t.id === task.id) === at) return null;
  const sort_key = sortKeyBetween(column[at - 1]?.sort_key, column[at]?.sort_key);
  return statusChanged ? { status: to, sort_key } : { sort_key };
}

export interface SubtaskStats {
  done: number;
  total: number;
}

export function subtaskStats(tasks: Iterable<Task>): Map<Uuid, SubtaskStats> {
  const map = new Map<Uuid, SubtaskStats>();
  for (const t of tasks) {
    if (t.parent_id === null || t.deleted_at !== null) continue;
    const s = map.get(t.parent_id) ?? { done: 0, total: 0 };
    s.total += 1;
    if (t.status === 'done') s.done += 1;
    map.set(t.parent_id, s);
  }
  return map;
}

export function subtasksOf(tasks: Iterable<Task>, parentId: Uuid): Task[] {
  const result: Task[] = [];
  for (const t of tasks) if (t.parent_id === parentId && t.deleted_at === null) result.push(t);
  return result.sort(compareManual);
}
