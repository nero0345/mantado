// All local mutations of the UI go through here: write locally + outbox, then schedule a sync.
import {
  addDays,
  buildFollowUp,
  mergeShoppingItem,
  planSkip,
  rememberItems,
  withSectionOverride,
  shiftReminderItems,
  postponeDate,
  sortKeyAfterAll,
  toLocalDate,
  uuid,
  type Comment,
  type KanbanMove,
  type Label,
  type PostponeTarget,
  type ReminderItem,
  type LabelFields,
  type Task,
  type TaskFields,
  type Topic,
  type TopicFields,
} from '@family-tasks/shared';
import { db } from './db.ts';
import { noteTaskDone } from './manta.ts';
import { getSession } from './session.ts';
import { sync } from './sync.ts';

const nowIso = () => new Date().toISOString();

export async function createTask(input: TaskFields & { title: string }): Promise<Task> {
  const user = getSession()!.user;
  const me = user.id;
  // Profile setting (D-097): new tasks belong to their creator unless a caller chose someone.
  const assignee = !input.parent_id && user.assign_new_tasks_to_me ? me : null;
  // After its siblings, or after all tasks; the index gives the last one without reading them all.
  const siblings = input.parent_id
    ? await db.tasks.where('parent_id').equals(input.parent_id).toArray()
    : await db.tasks.orderBy('sort_key').reverse().limit(1).toArray();
  const task: Task = {
    id: uuid(),
    description: null,
    topic_id: null,
    parent_id: null,
    label_ids: [],
    due_date: null,
    due_time: null,
    duration_min: null,
    location: null,
    priority: 0,
    status: 'open',
    done_at: null,
    creator_id: me,
    assignee_id: assignee,
    recurrence: null,
    series_id: null,
    postpone_count: 0,
    sort_key: sortKeyAfterAll(siblings.map((t) => t.sort_key)),
    created_at: nowIso(),
    deleted_at: null,
    seq: 0,
    access: 'full',
    ...input,
    title: input.title.trim(),
  };
  if (task.parent_id) {
    const parent = await db.tasks.get(task.parent_id);
    task.topic_id = parent?.topic_id ?? null;
  }
  await sync.client.create('task', task);
  sync.schedule();
  return task;
}

/**
 * A copy of a task with its subtasks and my own reminders, open again (D-203). Comments, attachments
 * and the history stay with the original.
 */
export async function duplicateTask(task: Task): Promise<Task> {
  const children = (await db.tasks.where('parent_id').equals(task.id).toArray()).filter((c) => !c.deleted_at);
  const { title, description, topic_id, label_ids, due_date, due_time, duration_min, location, priority, recurrence, rotation_ids } = task;
  // The server refuses a new task for a disabled account, and the copy would be lost.
  const assignee = task.assignee_id === null ? undefined : await db.users.get(task.assignee_id);
  const assignee_id = assignee && !assignee.disabled ? assignee.id : null;
  const copy = await createTask({ title, description, topic_id, label_ids, due_date, due_time, duration_min, location, priority, assignee_id, recurrence, ...(rotation_ids?.length ? { rotation_ids } : {}) });
  for (const c of children.sort((a, b) => (a.sort_key < b.sort_key ? -1 : 1))) await createTask({ title: c.title, description: c.description, parent_id: copy.id });
  const reminders = await db.reminders.get(task.id);
  if (reminders?.items || reminders?.repeat_min) await setReminders(copy.id, { items: reminders.items, ...(reminders.repeat_min ? { repeat_min: reminders.repeat_min } : {}) });
  return copy;
}

export async function updateTask(id: string, fields: TaskFields): Promise<void> {
  const existing = await db.tasks.get(id);
  if (!existing) return;
  // Optimistic copy of what the server derives, so the UI is right immediately.
  const skipping = fields.skip_count !== undefined && fields.skip_count > (existing.skip_count ?? 0);
  if (!skipping && fields.due_date && existing.due_date && fields.due_date > existing.due_date) {
    await db.tasks.update(id, { postpone_count: existing.postpone_count + 1 });
  }
  await sync.client.update('task', id, fields);
  if (fields.status === 'done' && existing.status !== 'done') {
    await previewFollowUp(existing);
    noteTaskDone();
  }
  sync.schedule();
}

/**
 * A recurring task was done: show its follow-up right away, also offline. The server creates
 * the same one with the same id and replaces this preview (D-091, D-092).
 */
async function previewFollowUp(done: Task): Promise<void> {
  const children = await db.tasks.where('parent_id').equals(done.id).toArray();
  const disabled = new Set((await db.users.toArray()).filter((u) => u.disabled).map((u) => u.id));
  const next = buildFollowUp(done, children, toLocalDate(new Date()), nowIso(), (id) => !disabled.has(id));
  if (!next) return;
  if (!(await sync.client.putProvisional('task', next.task))) return;
  for (const sub of next.subtasks) await sync.client.putProvisional('task', sub);
  const reminder = await db.reminders.get(done.id);
  if (reminder) {
    await sync.client.putProvisional('reminder', {
      id: next.task.id,
      items: shiftReminderItems(reminder.items, done.due_date, next.task.due_date!),
      repeat_min: reminder.repeat_min ?? null,
      seq: 0,
    });
  }
}

export function setStatus(task: Task, status: Task['status']): Promise<void> {
  return updateTask(task.id, { status, done_at: status === 'done' ? nowIso() : null });
}

/** Applies a Kanban move (status and/or position, see kanbanMove). */
export function moveCard(task: Task, move: KanbanMove): Promise<void> {
  const fields: TaskFields = {};
  if (move.sort_key !== undefined) fields.sort_key = move.sort_key;
  if (move.status !== undefined) {
    fields.status = move.status;
    fields.done_at = move.status === 'done' ? nowIso() : null;
  }
  return updateTask(task.id, fields);
}

export function toggleDone(task: Task): Promise<void> {
  return setStatus(task, task.status === 'done' ? 'open' : 'done');
}

/** Concept "Verschieben": one tap to tomorrow, next week or a chosen date; the server counts it. */
export function postpone(task: Task, target: PostponeTarget): Promise<void> {
  return updateTask(task.id, { due_date: postponeDate(target, task.due_date, toLocalDate(new Date())) });
}

/**
 * Leaves out the current date of a series (D-209): it moves to the next one without counting as
 * done or postponed, its subtasks start over, and my fixed reminder times move along. Returns the
 * new date and the way back, or null if there is no further date.
 */
export async function skipTask(id: string): Promise<{ date: string; undo: () => Promise<void> } | null> {
  const task = await db.tasks.get(id);
  if (!task) return null;
  const children = await db.tasks.where('parent_id').equals(id).toArray();
  const plan = planSkip(task, children, toLocalDate(new Date()));
  if (!plan) return null;
  const date = plan.task.due_date!;
  const reminder = await db.reminders.get(id);
  const shifted = shiftReminderItems(reminder?.items ?? null, task.due_date, date);
  const moveReminders = JSON.stringify(shifted) !== JSON.stringify(reminder?.items ?? null);

  await updateTask(id, plan.task);
  for (const s of plan.subtasks) await updateTask(s.id, s.fields);
  if (moveReminders) await setReminders(id, { items: shifted });
  return {
    date,
    undo: async () => {
      await updateTask(id, { due_date: task.due_date, skip_count: task.skip_count ?? 0, ...(plan.task.status ? { status: task.status } : {}) });
      const before = new Map(children.map((c) => [c.id, c]));
      for (const s of plan.subtasks) {
        const { due_date, status, done_at } = before.get(s.id)!;
        await updateTask(s.id, { ...('due_date' in s.fields ? { due_date } : {}), ...('status' in s.fields ? { status, done_at } : {}) });
      }
      if (moveReminders) await setReminders(id, { items: reminder!.items });
    },
  };
}

/**
 * My own reminders for a task: items null = my defaults, [] = none; repeat_min = again every so many
 * minutes until done (D-218), null = once.
 */
export async function setReminders(taskId: string, fields: { items?: ReminderItem[] | null; repeat_min?: number | null }): Promise<void> {
  const existing = await db.reminders.get(taskId);
  if (existing) await sync.client.update('reminder', taskId, fields);
  else await sync.client.create('reminder', { id: taskId, items: null, ...fields, seq: 0 });
  sync.schedule();
}

export async function deleteTask(id: string): Promise<void> {
  const children = await db.tasks.where('parent_id').equals(id).toArray();
  await sync.client.remove('task', id);
  // Subtasks disappear locally right away; the server deletes them as well.
  await db.tasks.bulkDelete(children.map((c) => c.id));
  sync.schedule();
}

export async function createTopic(input: TopicFields & { name: string }): Promise<Topic> {
  const me = getSession()!.user.id;
  const topics = await db.topics.toArray();
  const topic: Topic = {
    id: uuid(),
    color: null,
    owner_id: me,
    shared: false,
    shopping: false,
    shopping_sections: {},
    shopping_sorted: true,
    member_ids: [],
    sort_key: sortKeyAfterAll(topics.map((t) => t.sort_key)),
    created_at: nowIso(),
    deleted_at: null,
    seq: 0,
    access: 'owner',
    ...input,
    name: input.name.trim(),
  };
  await sync.client.create('topic', topic);
  sync.schedule();
  return topic;
}

export async function updateTopic(id: string, fields: TopicFields): Promise<void> {
  await sync.client.update('topic', id, fields);
  sync.schedule();
}

export async function deleteTopic(id: string): Promise<void> {
  const me = getSession()!.user.id;
  const shopping = (await db.topics.get(id))?.shopping ?? false;
  const tasks = await db.tasks.where('topic_id').equals(id).toArray();
  await sync.client.remove('topic', id);
  if (shopping) {
    // A shopping list takes its items with it (D-149).
    await db.tasks.bulkDelete(tasks.map((t) => t.id));
    sync.schedule();
    return;
  }
  // Mirror the server until the next sync (D-040): tasks move to their creator's Inbox,
  // subtasks follow their parent. What is neither mine nor assigned to me disappears here.
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const keep: Task[] = [];
  const drop: string[] = [];
  for (const t of tasks) {
    const root = (t.parent_id && byId.get(t.parent_id)) || t;
    if (root.creator_id !== me && root.assignee_id !== me) drop.push(t.id);
    else keep.push({ ...t, topic_id: null, access: t.parent_id || root.creator_id === me ? 'full' : 'assignee' });
  }
  await db.transaction('rw', db.tasks, async () => {
    await db.tasks.bulkPut(keep);
    await db.tasks.bulkDelete(drop);
  });
  sync.schedule();
}

export async function createLabel(input: LabelFields & { name: string }): Promise<Label> {
  const label: Label = {
    id: uuid(),
    color: null,
    created_at: nowIso(),
    deleted_at: null,
    seq: 0,
    ...input,
    name: input.name.trim(),
  };
  await sync.client.create('label', label);
  sync.schedule();
  return label;
}

export async function updateLabel(id: string, fields: LabelFields): Promise<void> {
  await sync.client.update('label', id, fields);
  sync.schedule();
}

export async function deleteLabel(id: string): Promise<void> {
  await sync.client.remove('label', id);
  sync.schedule();
}

/** Comments on tasks (D-123): written by anyone who sees the task, changed only by their author. */
export async function addComment(taskId: string, body: string): Promise<Comment> {
  const comment: Comment = {
    id: uuid(),
    task_id: taskId,
    author_id: getSession()!.user.id,
    body: body.trim(),
    created_at: nowIso(),
    edited_at: null,
    deleted_at: null,
    seq: 0,
  };
  await sync.client.create('comment', comment);
  sync.schedule();
  return comment;
}

export async function editComment(id: string, body: string): Promise<void> {
  await sync.client.update('comment', id, { body: body.trim() });
  // Shown right away; the server sets the real time.
  await db.comments.update(id, { edited_at: nowIso() });
  sync.schedule();
}

export async function deleteComment(id: string): Promise<void> {
  await sync.client.remove('comment', id);
  sync.schedule();
}

/**
 * Adds an item to a shopping list (D-157). If the same item is open already, its count goes up
 * ("Milch" + "Milch" = "2× Milch") instead of a second line. Returns the new title of a raised
 * item, or null when a new one was added.
 */
export async function addShoppingItem(topicId: string, title: string, hidden: ReadonlySet<string> = new Set()): Promise<string | null> {
  // [hidden]: items waiting for "Rückgängig" to run out (D-154), which must not take the count.
  const open = (await db.tasks.where('topic_id').equals(topicId).toArray()).filter(
    (t) => t.parent_id === null && t.deleted_at === null && t.status !== 'done' && !hidden.has(t.id),
  );
  const merged = mergeShoppingItem(open, title);
  if (merged) {
    await updateTask(merged.id, { title: merged.title });
    return merged.title;
  }
  await createTask({ topic_id: topicId, title });
  return null;
}

/** Items leave a shopping list: their names stay as suggestions for the next time (D-210). */
export async function rememberShoppingItems(topicId: string, titles: string[]): Promise<void> {
  const topic = await db.topics.get(topicId);
  if (!topic) return;
  const known = rememberItems(topic.shopping_known, titles);
  if (JSON.stringify(known) !== JSON.stringify(topic.shopping_known ?? [])) await updateTopic(topicId, { shopping_known: known });
}

/** Puts an item into another department of its list, for this and every later item of that name; null = automatic. */
export async function setShoppingSection(topic: Topic, title: string, section: string | null): Promise<void> {
  await updateTopic(topic.id, { shopping_sections: withSectionOverride(topic.shopping_sections, title, section) });
}
