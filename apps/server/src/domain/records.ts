// Row <-> state mapping for synced tables.
import type { Attachment, Comment, Label, Me, Reminder, ReminderItem, SyncUser, Task, TaskAccess, Topic, TopicAccess } from '@family-tasks/shared';
import type { Db, Row } from '../db/database.ts';

export type HlcMap = Record<string, string>;

export interface TaskState extends Omit<Task, 'access'> {
  hlc: HlcMap;
}
export interface TopicState extends Omit<Topic, 'access'> {
  hlc: HlcMap;
}
export interface LabelState extends Label {
  hlc: HlcMap;
}
export interface CommentState extends Comment {
  hlc: HlcMap;
}
export interface ReminderState {
  task_id: string;
  user_id: string;
  items: ReminderItem[] | null;
  repeat_min: number | null;
  hlc: HlcMap;
  seq: number;
}

export function reminderFromRow(r: Row): ReminderState {
  return {
    task_id: String(r.task_id),
    user_id: String(r.user_id),
    items: r.items === null || r.items === undefined ? null : (JSON.parse(String(r.items)) as ReminderItem[]),
    repeat_min: r.repeat_min === null || r.repeat_min === undefined ? null : Number(r.repeat_min),
    hlc: JSON.parse(String(r.hlc ?? '{}')) as HlcMap,
    seq: Number(r.seq),
  };
}

export function reminderToWire(r: ReminderState): Reminder {
  return { id: r.task_id, items: r.items, repeat_min: r.repeat_min, seq: r.seq };
}

export function loadReminder(db: Db, taskId: string, userId: string): ReminderState | null {
  const r = db.prepare('SELECT * FROM task_reminders WHERE task_id = ? AND user_id = ?').get(taskId, userId) as Row | undefined;
  return r ? reminderFromRow(r) : null;
}

export function saveReminder(db: Db, r: ReminderState): void {
  db.prepare(
    `INSERT INTO task_reminders (task_id, user_id, items, repeat_min, hlc, seq) VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT (task_id, user_id) DO UPDATE SET items = excluded.items, repeat_min = excluded.repeat_min, hlc = excluded.hlc, seq = excluded.seq`,
  ).run(r.task_id, r.user_id, r.items === null ? null : JSON.stringify(r.items), r.repeat_min, JSON.stringify(r.hlc), r.seq);
}

export interface UserRow {
  id: string;
  username: string;
  display_name: string;
  password_hash: string;
  role: 'admin' | 'user';
  /** null = no default reminder for tasks with a time. */
  default_lead_min: number | null;
  allday_reminder_time: string | null;
  /** All-day reminder this many days before the due date. */
  allday_reminder_days: number;
  /** New tasks are assigned to their creator (D-097). */
  assign_self: boolean;
  /** Morning summary at this time (D-164); null = off. */
  daily_summary_time: string | null;
  /** Version of the profile photo (D-167); null = none. */
  avatar: string | null;
  created_at: string;
  disabled_at: string | null;
  seq: number;
}

const str = (v: unknown) => (v === null || v === undefined ? null : String(v));
const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));

export function taskFromRow(r: Row): TaskState {
  return {
    id: String(r.id),
    title: String(r.title),
    description: str(r.description),
    topic_id: str(r.topic_id),
    parent_id: str(r.parent_id),
    label_ids: JSON.parse(String(r.label_ids ?? '[]')) as string[],
    due_date: str(r.due_date),
    due_time: str(r.due_time),
    duration_min: num(r.duration_min),
    location: str(r.location),
    priority: Number(r.priority),
    status: String(r.status) as Task['status'],
    done_at: str(r.done_at),
    creator_id: String(r.creator_id),
    assignee_id: str(r.assignee_id),
    recurrence: str(r.recurrence),
    rotation_ids: JSON.parse(String(r.rotation_ids ?? '[]')) as string[],
    series_id: str(r.series_id),
    postpone_count: Number(r.postpone_count),
    skip_count: Number(r.skip_count ?? 0),
    sort_key: String(r.sort_key),
    created_at: String(r.created_at),
    deleted_at: str(r.deleted_at),
    hlc: JSON.parse(String(r.hlc ?? '{}')) as HlcMap,
    seq: Number(r.seq),
  };
}

/** A date of the series was left out (D-209): the date moves, but nobody postponed anything. */
export function isSkip(prev: TaskState, next: TaskState, applied: readonly string[]): boolean {
  return applied.includes('due_date') && applied.includes('skip_count') && !!next.recurrence && (next.skip_count ?? 0) > (prev.skip_count ?? 0);
}

export function taskToWire(t: TaskState, access: TaskAccess): Task {
  const { hlc: _hlc, ...rest } = t;
  return { ...rest, label_ids: [...t.label_ids], access };
}

export function saveTask(db: Db, t: TaskState): void {
  db.prepare(
    `INSERT INTO tasks (id, title, description, topic_id, parent_id, label_ids, due_date, due_time, duration_min,
       location, priority, status, done_at, creator_id, assignee_id, recurrence, rotation_ids, series_id, postpone_count, skip_count, sort_key,
       created_at, deleted_at, hlc, seq)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (id) DO UPDATE SET
       title = excluded.title, description = excluded.description, topic_id = excluded.topic_id,
       parent_id = excluded.parent_id, label_ids = excluded.label_ids, due_date = excluded.due_date,
       due_time = excluded.due_time, duration_min = excluded.duration_min, location = excluded.location,
       priority = excluded.priority, status = excluded.status, done_at = excluded.done_at,
       creator_id = excluded.creator_id, assignee_id = excluded.assignee_id, recurrence = excluded.recurrence,
       rotation_ids = excluded.rotation_ids, skip_count = excluded.skip_count,
       series_id = excluded.series_id, postpone_count = excluded.postpone_count, sort_key = excluded.sort_key,
       created_at = excluded.created_at, deleted_at = excluded.deleted_at, hlc = excluded.hlc, seq = excluded.seq`,
  ).run(
    t.id,
    t.title,
    t.description,
    t.topic_id,
    t.parent_id,
    JSON.stringify(t.label_ids),
    t.due_date,
    t.due_time,
    t.duration_min,
    t.location,
    t.priority,
    t.status,
    t.done_at,
    t.creator_id,
    t.assignee_id,
    t.recurrence,
    JSON.stringify(t.rotation_ids ?? []),
    t.series_id,
    t.postpone_count,
    t.skip_count ?? 0,
    t.sort_key,
    t.created_at,
    t.deleted_at,
    JSON.stringify(t.hlc),
    t.seq,
  );
}

export function loadTask(db: Db, id: string): TaskState | null {
  const r = db.prepare('SELECT * FROM tasks WHERE id = ?').get(id) as Row | undefined;
  return r ? taskFromRow(r) : null;
}

export function topicFromRow(r: Row, memberIds: string[]): TopicState {
  return {
    id: String(r.id),
    name: String(r.name),
    color: str(r.color),
    icon: str(r.icon),
    owner_id: String(r.owner_id),
    shared: Number(r.shared) === 1,
    member_ids: memberIds,
    shopping: Number(r.shopping ?? 0) === 1,
    shopping_sections: JSON.parse(String(r.shopping_sections ?? '{}')) as Record<string, string>,
    shopping_sorted: Number(r.shopping_sorted ?? 1) === 1,
    shopping_known: JSON.parse(String(r.shopping_known ?? '[]')) as string[],
    archived: Number(r.archived ?? 0) === 1,
    sort_key: String(r.sort_key),
    created_at: String(r.created_at),
    deleted_at: str(r.deleted_at),
    hlc: JSON.parse(String(r.hlc ?? '{}')) as HlcMap,
    seq: Number(r.seq),
  };
}

export function topicToWire(t: TopicState, access: TopicAccess): Topic {
  const { hlc: _hlc, ...rest } = t;
  return { ...rest, member_ids: [...t.member_ids], access };
}

export function saveTopic(db: Db, t: TopicState): void {
  db.prepare(
    `INSERT INTO topics (id, name, color, icon, owner_id, shared, shopping, shopping_sections, shopping_sorted, shopping_known, archived, sort_key, created_at, deleted_at, hlc, seq)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (id) DO UPDATE SET
       name = excluded.name, color = excluded.color, icon = excluded.icon, owner_id = excluded.owner_id, shared = excluded.shared,
       shopping = excluded.shopping, shopping_sections = excluded.shopping_sections, shopping_sorted = excluded.shopping_sorted,
       shopping_known = excluded.shopping_known, archived = excluded.archived, sort_key = excluded.sort_key, created_at = excluded.created_at, deleted_at = excluded.deleted_at,
       hlc = excluded.hlc, seq = excluded.seq`,
  ).run(t.id, t.name, t.color, t.icon ?? null, t.owner_id, t.shared ? 1 : 0, t.shopping ? 1 : 0, JSON.stringify(t.shopping_sections ?? {}), t.shopping_sorted === false ? 0 : 1, JSON.stringify(t.shopping_known ?? []), t.archived ? 1 : 0, t.sort_key, t.created_at, t.deleted_at, JSON.stringify(t.hlc), t.seq);
  db.prepare('DELETE FROM topic_members WHERE topic_id = ?').run(t.id);
  const insert = db.prepare('INSERT INTO topic_members (topic_id, user_id) VALUES (?, ?)');
  for (const m of t.member_ids) insert.run(t.id, m);
}

export function loadAllTopics(db: Db): Map<string, TopicState> {
  const members = new Map<string, string[]>();
  for (const r of db.prepare('SELECT topic_id, user_id FROM topic_members ORDER BY user_id').all() as Row[]) {
    const list = members.get(String(r.topic_id)) ?? [];
    list.push(String(r.user_id));
    members.set(String(r.topic_id), list);
  }
  const topics = new Map<string, TopicState>();
  for (const r of db.prepare('SELECT * FROM topics').all() as Row[]) {
    topics.set(String(r.id), topicFromRow(r, members.get(String(r.id)) ?? []));
  }
  return topics;
}

export function labelFromRow(r: Row): LabelState {
  return {
    id: String(r.id),
    name: String(r.name),
    color: str(r.color),
    created_at: String(r.created_at),
    deleted_at: str(r.deleted_at),
    hlc: JSON.parse(String(r.hlc ?? '{}')) as HlcMap,
    seq: Number(r.seq),
  };
}

export function labelToWire(l: LabelState): Label {
  const { hlc: _hlc, ...rest } = l;
  return rest;
}

export function saveLabel(db: Db, l: LabelState): void {
  db.prepare(
    `INSERT INTO labels (id, name, color, created_at, deleted_at, hlc, seq) VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (id) DO UPDATE SET name = excluded.name, color = excluded.color, created_at = excluded.created_at,
       deleted_at = excluded.deleted_at, hlc = excluded.hlc, seq = excluded.seq`,
  ).run(l.id, l.name, l.color, l.created_at, l.deleted_at, JSON.stringify(l.hlc), l.seq);
}

export function loadLabel(db: Db, id: string): LabelState | null {
  const r = db.prepare('SELECT * FROM labels WHERE id = ?').get(id) as Row | undefined;
  return r ? labelFromRow(r) : null;
}

export function commentFromRow(r: Row): CommentState {
  return {
    id: String(r.id),
    task_id: String(r.task_id),
    author_id: String(r.author_id),
    body: String(r.body),
    created_at: String(r.created_at),
    edited_at: str(r.edited_at),
    deleted_at: str(r.deleted_at),
    hlc: JSON.parse(String(r.hlc ?? '{}')) as HlcMap,
    seq: Number(r.seq),
  };
}

export function commentToWire(c: CommentState): Comment {
  const { hlc: _hlc, ...rest } = c;
  return rest;
}

export function saveComment(db: Db, c: CommentState): void {
  db.prepare(
    `INSERT INTO comments (id, task_id, author_id, body, created_at, edited_at, deleted_at, hlc, seq)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (id) DO UPDATE SET body = excluded.body, edited_at = excluded.edited_at,
       deleted_at = excluded.deleted_at, hlc = excluded.hlc, seq = excluded.seq`,
  ).run(c.id, c.task_id, c.author_id, c.body, c.created_at, c.edited_at, c.deleted_at, JSON.stringify(c.hlc), c.seq);
}

export function loadComment(db: Db, id: string): CommentState | null {
  const r = db.prepare('SELECT * FROM comments WHERE id = ?').get(id) as Row | undefined;
  return r ? commentFromRow(r) : null;
}

export function userFromRow(r: Row): UserRow {
  return {
    id: String(r.id),
    username: String(r.username),
    display_name: String(r.display_name),
    password_hash: String(r.password_hash),
    role: String(r.role) as UserRow['role'],
    default_lead_min: num(r.default_lead_min),
    allday_reminder_time: str(r.allday_reminder_time),
    allday_reminder_days: Number(r.allday_reminder_days ?? 0),
    daily_summary_time: str(r.daily_summary_time),
    avatar: str(r.avatar),
    assign_self: Number(r.assign_self ?? 0) === 1,
    created_at: String(r.created_at),
    disabled_at: str(r.disabled_at),
    seq: Number(r.seq),
  };
}

export function userToSync(u: UserRow): SyncUser {
  return {
    id: u.id,
    username: u.username,
    display_name: u.display_name,
    avatar: u.avatar,
    role: u.role,
    disabled: u.disabled_at !== null,
    created_at: u.created_at,
    seq: u.seq,
  };
}

export function userToPublic(u: UserRow) {
  const { seq: _seq, ...rest } = userToSync(u);
  return rest;
}

export function userToMe(u: UserRow, timezone: string): Me {
  return {
    ...userToPublic(u),
    default_reminder_min: u.default_lead_min,
    allday_reminder_time: u.allday_reminder_time,
    allday_reminder_days_before: u.allday_reminder_days,
    assign_new_tasks_to_me: u.assign_self,
    daily_summary_time: u.daily_summary_time,
    timezone,
  };
}

export function attachmentFromRow(r: Row): Attachment {
  return {
    id: String(r.id),
    task_id: String(r.task_id),
    uploader_id: String(r.uploader_id),
    file_name: String(r.file_name),
    mime_type: String(r.mime_type),
    size_bytes: Number(r.size_bytes),
    sha256: String(r.sha256),
    has_preview: Number(r.has_preview) === 1,
    created_at: String(r.created_at),
    deleted_at: str(r.deleted_at),
    seq: Number(r.seq),
  };
}

export function loadAllUsers(db: Db): Map<string, UserRow> {
  const users = new Map<string, UserRow>();
  for (const r of db.prepare('SELECT * FROM users').all() as Row[]) users.set(String(r.id), userFromRow(r));
  return users;
}
