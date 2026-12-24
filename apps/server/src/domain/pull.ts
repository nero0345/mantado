// Download side of the sync: everything the user may see that changed after the cursor.
import type { SyncItem } from '@family-tasks/shared';
import { currentSeq, getMeta, type Db, type Row } from '../db/database.ts';
import type { AccessContext } from './access.ts';
import type { RecordRef } from './engine.ts';
import {
  attachmentFromRow,
  commentFromRow,
  commentToWire,
  labelFromRow,
  labelToWire,
  loadComment,
  loadLabel,
  loadReminder,
  reminderFromRow,
  reminderToWire,
  taskFromRow,
  taskToWire,
  topicToWire,
  userFromRow,
  userToSync,
} from './records.ts';

export interface PullResult {
  items: SyncItem[];
  cursor: string;
  hasMore: boolean;
  reset: boolean;
}

interface Candidate {
  seq: number;
  kind: 'users' | 'topics' | 'labels' | 'tasks' | 'attachments' | 'comments' | 'reminders' | 'revocations';
  row: Row;
}

const TABLES = ['users', 'topics', 'labels', 'tasks', 'attachments', 'comments'] as const;

export interface Cursor {
  seq: number;
  /** Set within a full download that has not passed purge_seq yet: the purge_seq it started from. */
  fullSince: number | null;
}

/** "<seq>", or "<seq>:<purge_seq>" between the pages of a full download (D-199). Opaque to clients. */
export function parseCursor(cursor: string | null): Cursor | null {
  const m = /^(\d+)(?::(\d+))?$/.exec(cursor ?? '');
  if (!m) return null;
  const seq = Number(m[1]);
  const fullSince = m[2] === undefined ? null : Number(m[2]);
  return Number.isSafeInteger(seq) && (fullSince === null || Number.isSafeInteger(fullSince)) ? { seq, fullSince } : null;
}

export function pull(
  db: Db,
  access: AccessContext,
  userId: string,
  rawCursor: string | null,
  limit: number,
  forced: RecordRef[] = [],
): PullResult {
  let cursor = parseCursor(rawCursor);
  let reset = false;
  // Tombstones newer than the cursor were purged: the client could keep stale records forever.
  // Not so for a client in the middle of a full download that began after that purge: it never
  // got those records, and starting over would hand it the first page again and again (D-199).
  const purgeSeq = Number(getMeta(db, 'purge_seq') ?? 0);
  if (cursor !== null && cursor.seq < purgeSeq && cursor.fullSince !== purgeSeq) {
    cursor = null;
    reset = true;
  }
  const initial = cursor === null;
  const from = cursor?.seq ?? 0;

  const candidates: Candidate[] = [];
  for (const kind of TABLES) {
    const rows = db.prepare(`SELECT * FROM ${kind} WHERE seq > ? ORDER BY seq LIMIT ?`).all(from, limit + 1) as Row[];
    for (const row of rows) candidates.push({ seq: Number(row.seq), kind, row });
  }
  // Reminders are private: only the user's own rows.
  for (const row of db
    .prepare('SELECT * FROM task_reminders WHERE user_id = ? AND seq > ? ORDER BY seq LIMIT ?')
    .all(userId, from, limit + 1) as Row[]) {
    candidates.push({ seq: Number(row.seq), kind: 'reminders', row });
  }
  if (!initial) {
    const rows = db
      .prepare('SELECT * FROM revocations WHERE user_id = ? AND seq > ? ORDER BY seq LIMIT ?')
      .all(userId, from, limit + 1) as Row[];
    for (const row of rows) candidates.push({ seq: Number(row.seq), kind: 'revocations', row });
  }
  candidates.sort((a, b) => a.seq - b.seq);
  const hasMore = candidates.length > limit;
  const page = candidates.slice(0, limit);
  const nextSeq = hasMore ? page[page.length - 1]!.seq : currentSeq(db);
  // Below purge_seq only a full download gets this far.
  const nextCursor = nextSeq < purgeSeq ? `${nextSeq}:${purgeSeq}` : String(nextSeq);

  const items: SyncItem[] = [];
  for (const c of page) {
    const item = toItem(access, userId, c, initial);
    if (item) items.push(item);
  }

  // Records touched by changes that were not fully applied: always send the current server state.
  const present = new Set(items.map((i) => `${i.entity}:${i.id}`));
  const forcedItems: SyncItem[] = [];
  for (const ref of forced) {
    const k = `${ref.entity}:${ref.id}`;
    if (present.has(k)) continue;
    present.add(k);
    forcedItems.push(currentItem(db, access, userId, ref));
  }

  return { items: [...forcedItems, ...items], cursor: nextCursor, hasMore, reset };
}

function toItem(access: AccessContext, userId: string, c: Candidate, initial: boolean): SyncItem | null {
  const { row } = c;
  if (initial && row.deleted_at) return null;
  switch (c.kind) {
    case 'users': {
      const u = userFromRow(row);
      return { entity: 'user', id: u.id, seq: c.seq, op: 'upsert', data: userToSync(u) };
    }
    case 'topics': {
      const topic = access.topics.get(String(row.id));
      const level = topic ? access.topicAccess(topic, userId) : null;
      if (!topic || !level) return null;
      return { entity: 'topic', id: topic.id, seq: c.seq, op: 'upsert', data: topicToWire(topic, level) };
    }
    case 'labels': {
      const l = labelFromRow(row);
      return { entity: 'label', id: l.id, seq: c.seq, op: 'upsert', data: labelToWire(l) };
    }
    case 'tasks': {
      const t = taskFromRow(row);
      const level = access.taskAccess(t, userId);
      if (!level) return null;
      return { entity: 'task', id: t.id, seq: c.seq, op: 'upsert', data: taskToWire(t, level) };
    }
    case 'reminders': {
      const r = reminderFromRow(row);
      const task = access.getTask(r.task_id);
      if (!task || task.deleted_at || !access.taskAccess(task, userId)) return null;
      return { entity: 'reminder', id: r.task_id, seq: c.seq, op: 'upsert', data: reminderToWire(r) };
    }
    case 'attachments': {
      const a = attachmentFromRow(row);
      const task = access.getTask(a.task_id);
      if (!task || !access.taskAccess(task, userId)) return null;
      return { entity: 'attachment', id: a.id, seq: c.seq, op: 'upsert', data: a };
    }
    case 'comments': {
      const cm = commentFromRow(row);
      const task = access.getTask(cm.task_id);
      if (!task || !access.taskAccess(task, userId)) return null;
      return { entity: 'comment', id: cm.id, seq: c.seq, op: 'upsert', data: commentToWire(cm) };
    }
    case 'revocations': {
      const entity = String(row.entity) as SyncItem['entity'];
      return { entity, id: String(row.entity_id), seq: c.seq, op: 'remove' };
    }
  }
}

function currentItem(db: Db, access: AccessContext, userId: string, ref: RecordRef): SyncItem {
  const remove: SyncItem = { entity: ref.entity, id: ref.id, seq: 0, op: 'remove' };
  if (ref.entity === 'task') {
    const t = access.getTask(ref.id);
    const level = t ? access.taskAccess(t, userId) : null;
    return t && level ? { entity: 'task', id: t.id, seq: t.seq, op: 'upsert', data: taskToWire(t, level) } : remove;
  }
  if (ref.entity === 'topic') {
    const topic = access.topics.get(ref.id);
    const level = topic ? access.topicAccess(topic, userId) : null;
    return topic && level
      ? { entity: 'topic', id: topic.id, seq: topic.seq, op: 'upsert', data: topicToWire(topic, level) }
      : remove;
  }
  if (ref.entity === 'reminder') {
    const r = loadReminder(db, ref.id, userId);
    const task = access.getTask(ref.id);
    return r && task && access.taskAccess(task, userId)
      ? { entity: 'reminder', id: ref.id, seq: r.seq, op: 'upsert', data: reminderToWire(r) }
      : remove;
  }
  if (ref.entity === 'comment') {
    const cm = loadComment(db, ref.id);
    const task = cm ? access.getTask(cm.task_id) : null;
    return cm && task && access.taskAccess(task, userId)
      ? { entity: 'comment', id: cm.id, seq: cm.seq, op: 'upsert', data: commentToWire(cm) }
      : remove;
  }
  const l = loadLabel(db, ref.id);
  return l ? { entity: 'label', id: l.id, seq: l.seq, op: 'upsert', data: labelToWire(l) } : remove;
}
