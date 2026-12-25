// Change notifications (concept: Rechte, Regel 5 and "Benachrichtigungen"): when someone else
// assigns, changes, completes or deletes a task, the person who has to do it is told: the
// assignee, or the creator while nobody is assigned (D-055). Whoever delegated a task sees
// changes in the app and gets no message.
//
// Called by the engine inside the sync transaction. Events wait in notification_queue for
// QUEUE_DELAY_MS, so a burst of edits (title, then date, then time) becomes one message per
// recipient and task. The dispatcher sends them (dispatcher.ts).
//
// The same change also closes notifications that became stale on other devices (D-057): when a
// task is done or deleted, all of its notifications; when its date or time moves, its reminders.
import { mentionedUsers } from '@family-tasks/shared';
import type { Db, Row } from '../db/database.ts';
import type { AccessContext } from '../domain/access.ts';
import { isSkip, type TaskState } from '../domain/records.ts';

export const QUEUE_DELAY_MS = 30_000;

export type ChangeKind =
  | 'assigned'
  | 'turn'
  | 'done'
  | 'reopened'
  | 'started'
  | 'postponed'
  | 'rescheduled'
  | 'changed'
  | 'deleted'
  | 'restored'
  | 'subtask_done'
  | 'commented'
  | 'mentioned';

/** Most important first: the message names the first kind present. */
export const KIND_PRIORITY: readonly ChangeKind[] = [
  'deleted',
  'restored',
  'assigned',
  'turn',
  'mentioned',
  'commented',
  'done',
  'reopened',
  'postponed',
  'rescheduled',
  'started',
  'subtask_done',
  'changed',
];

const CONTENT_FIELDS = ['title', 'description', 'location', 'priority'];

export interface TaskChangeEvent {
  actorId: string;
  /** Device the change came from; it closes its own notifications itself. */
  deviceId: string;
  prev: TaskState | null;
  next: TaskState;
  applied: readonly string[];
  now: number;
}

function dueKey(t: TaskState): string {
  return `${t.due_date ?? '9999-99-99'}T${t.due_time ?? '99:99'}`;
}

/** Records the notifications a task change causes. */
export function queueTaskNotifications(db: Db, access: AccessContext, event: TaskChangeEvent): void {
  const { actorId, prev, next, applied, now } = event;
  queueDismissals(db, event);

  // The actor obviously knows about the task now: drop what was waiting for them.
  const rootId = next.parent_id ?? next.id;
  db.prepare('DELETE FROM notification_queue WHERE user_id = ? AND task_id = ?').run(actorId, rootId);

  if (next.parent_id !== null) {
    // Subtasks: only ticking one off is worth a message, about the parent task.
    const tickedOff = applied.includes('status') && next.status === 'done' && prev !== null && prev.status !== 'done';
    const parent = access.getTask(next.parent_id);
    if (!tickedOff || !parent || parent.deleted_at) return;
    const user = doer(parent);
    if (user !== actorId && access.taskAccess(parent, user)) {
      enqueue(db, user, parent.id, actorId, ['subtask_done'], { subtask: next.title }, now);
    }
    return;
  }

  const kinds = new Map<string, Set<ChangeKind>>();
  const add = (user: string | null, kind: ChangeKind) => {
    if (!user || user === actorId || !access.isActiveUser(user)) return;
    const set = kinds.get(user) ?? new Set<ChangeKind>();
    set.add(kind);
    kinds.set(user, set);
  };

  if (prev === null) {
    if (!next.deleted_at) add(next.assignee_id, 'assigned');
  } else if (applied.includes('deleted_at')) {
    if (access.taskAccess(prev, doer(prev))) add(doer(prev), 'deleted');
  } else {
    // A new assignee, or the task came back to its creator.
    const handedOver = applied.includes('assignee_id') && doer(next) !== doer(prev);
    if (handedOver) add(doer(next), 'assigned');
    const others: ChangeKind[] = [];
    if (applied.includes('status') && next.status !== prev.status) {
      if (next.status === 'done') others.push('done');
      else if (prev.status === 'done') others.push('reopened');
      else if (next.status === 'in_progress') others.push('started');
    }
    if ((applied.includes('due_date') || applied.includes('due_time')) && dueKey(next) !== dueKey(prev)) {
      others.push(prev.due_date && next.due_date && next.due_date > prev.due_date && !isSkip(prev, next, applied) ? 'postponed' : 'rescheduled');
    }
    if (CONTENT_FIELDS.some((f) => applied.includes(f))) others.push('changed');
    if (access.taskAccess(next, doer(next))) {
      for (const k of others) add(doer(next), k);
    }
  }

  for (const [user, set] of kinds) enqueue(db, user, next.id, actorId, [...set], null, now);
}

/**
 * The next task of a series went to someone else because they take turns (D-208): only they are
 * told. A follow-up for the same person stays silent.
 */
export function queueTurnNotification(db: Db, access: AccessContext, actorId: string, task: TaskState, now: number): void {
  const user = task.assignee_id;
  if (user && user !== actorId && access.isActiveUser(user)) enqueue(db, user, task.id, actorId, ['turn'], null, now);
}

/**
 * A deleted task is back (D-216). Whoever has to do it was told that it is gone, or is about to be:
 * then neither message is needed.
 */
export function queueRestoredNotification(db: Db, access: AccessContext, actorId: string, task: TaskState, now: number): void {
  const user = doer(task);
  const waiting = db.prepare("DELETE FROM notification_queue WHERE task_id = ? AND kinds LIKE '%\"deleted\"%'").run(task.id);
  if (Number(waiting.changes) > 0 || task.parent_id !== null || user === actorId || !access.isActiveUser(user) || !access.taskAccess(task, user)) return;
  enqueue(db, user, task.id, actorId, ['restored'], null, now);
}

const COMMENT_PREVIEW = 140;

/**
 * A new comment (D-123) is told to whoever has to do the task, its creator and everyone who
 * commented on it before; never to the author. Whoever is mentioned with "@name" (D-204) is told
 * so, if they can see the task.
 */
export function queueCommentNotifications(
  db: Db,
  access: AccessContext,
  event: { actorId: string; task: TaskState; body: string; now: number },
): void {
  const { actorId, task, body, now } = event;
  if (task.deleted_at) return;
  db.prepare('DELETE FROM notification_queue WHERE user_id = ? AND task_id = ?').run(actorId, task.id);
  const users = new Set<string>([doer(task), task.creator_id]);
  for (const r of db
    .prepare('SELECT DISTINCT author_id FROM comments WHERE task_id = ? AND deleted_at IS NULL')
    .all(task.id) as Row[]) {
    users.add(String(r.author_id));
  }
  const text = body.replace(/\s+/g, ' ').trim();
  const comment = text.length > COMMENT_PREVIEW ? `${text.slice(0, COMMENT_PREVIEW - 1).trimEnd()}…` : text;
  const mentioned = new Set(mentionedUsers(body, [...access.users.values()].filter((u) => access.isActiveUser(u.id))));
  for (const user of new Set([...users, ...mentioned])) {
    if (user === actorId || !access.isActiveUser(user) || !access.taskAccess(task, user)) continue;
    // Kept apart from later comments within the same delay, which may come from someone else.
    if (mentioned.has(user)) enqueue(db, user, task.id, actorId, ['mentioned'], { mention: comment, mention_by: actorId }, now);
    else enqueue(db, user, task.id, actorId, ['commented'], { comment }, now);
  }
}

/** Who has to do the task: the assignee, else the creator. */
function doer(task: TaskState): string {
  return task.assignee_id ?? task.creator_id;
}

const DISMISS_WINDOW_MS = 7 * 86_400_000;

/** Marks notifications of a task that are stale now; the dispatcher closes them on the devices. */
function queueDismissals(db: Db, event: TaskChangeEvent): void {
  const { prev, next, applied, deviceId, now } = event;
  if (prev === null || next.parent_id !== null) return;
  const gone =
    (applied.includes('deleted_at') && next.deleted_at !== null) ||
    (applied.includes('status') && next.status === 'done' && prev.status !== 'done');
  const moved = (applied.includes('due_date') || applied.includes('due_time')) && dueKey(next) !== dueKey(prev);
  if (!gone && !moved) return;
  // The device the change came from closes its own notifications.
  db.prepare(
    `UPDATE notification_log SET dismiss = CASE WHEN device_id = ? THEN 'sent' ELSE 'pending' END
      WHERE task_id = ? AND dismiss IS NULL AND sent_at >= ? ${gone ? '' : "AND tag LIKE 'reminder:%'"}`,
  ).run(deviceId, next.id, new Date(now - DISMISS_WINDOW_MS).toISOString());
}

function enqueue(
  db: Db,
  userId: string,
  taskId: string,
  actorId: string,
  kinds: ChangeKind[],
  detail: Record<string, unknown> | null,
  now: number,
): void {
  const existing = db
    .prepare('SELECT kinds, detail FROM notification_queue WHERE user_id = ? AND task_id = ?')
    .get(userId, taskId) as Row | undefined;
  if (existing) {
    const merged = [...new Set([...(JSON.parse(String(existing.kinds)) as ChangeKind[]), ...kinds])];
    const mergedDetail = { ...(existing.detail ? (JSON.parse(String(existing.detail)) as object) : {}), ...(detail ?? {}) };
    db.prepare('UPDATE notification_queue SET kinds = ?, detail = ?, actor_id = ? WHERE user_id = ? AND task_id = ?').run(
      JSON.stringify(merged),
      JSON.stringify(mergedDetail),
      actorId,
      userId,
      taskId,
    );
    return;
  }
  db.prepare(
    `INSERT INTO notification_queue (user_id, task_id, actor_id, kinds, detail, created_at, send_after)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    userId,
    taskId,
    actorId,
    JSON.stringify(kinds),
    detail ? JSON.stringify(detail) : null,
    new Date(now).toISOString(),
    now + QUEUE_DELAY_MS,
  );
}
