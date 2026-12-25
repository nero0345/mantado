// "Zuletzt gelöscht" (D-216): what was deleted stays in the database as a tombstone until the purge
// removes it. Until then whoever was allowed to delete it can bring it back. This is a deliberate
// act over its own route; a synced change can still never undo a deletion (D-017).
import type { TrashEntry } from '@family-tasks/shared';
import { getMeta, setMeta, type Db, type Row } from '../db/database.ts';
import type { AccessContext } from './access.ts';
import { taskFromRow, type HlcMap, type TaskState } from './records.ts';

export const TRASH_LIMIT = 200;
const META_SINCE = 'trash_since';

/** "Alles löschen" (D-178) means it: nothing deleted up to now comes back. */
export function emptyTrash(db: Db, nowIso: string): void {
  setMeta(db, META_SINCE, nowIso);
}

/** Deleted by the same act, e.g. a task with its subtasks: they carry the same stamp. */
export function sameDeletion(a: { hlc: HlcMap; deleted_at: string | null }, b: { hlc: HlcMap; deleted_at: string | null }): boolean {
  return a.deleted_at !== null && b.deleted_at !== null && a.hlc.deleted_at !== undefined && a.hlc.deleted_at === b.hlc.deleted_at;
}

export function inTrash(db: Db, deletedAt: string | null): deletedAt is string {
  return deletedAt !== null && deletedAt > (getMeta(db, META_SINCE) ?? '');
}

/**
 * A deleted task the user can bring back: they had full access, and it did not go along with its
 * parent task or its shopping list, which come back as a whole.
 */
export function restorableTask(db: Db, access: AccessContext, task: TaskState, userId: string): boolean {
  if (!inTrash(db, task.deleted_at) || access.taskAccess(task, userId) !== 'full') return false;
  if (task.parent_id !== null) return access.getTask(task.parent_id)?.deleted_at === null;
  const topic = task.topic_id ? access.topics.get(task.topic_id) : undefined;
  return !(topic && sameDeletion(topic, task));
}

export function listTrash(db: Db, access: AccessContext, userId: string, retentionDays: number): TrashEntry[] {
  const since = getMeta(db, META_SINCE) ?? '';
  const expires = (deletedAt: string) => new Date(Date.parse(deletedAt) + retentionDays * 86_400_000).toISOString();
  const entries: TrashEntry[] = [];

  for (const topic of access.topics.values()) {
    if (!topic.deleted_at || topic.deleted_at <= since || topic.owner_id !== userId) continue;
    entries.push({
      entity: 'topic',
      id: topic.id,
      title: topic.name,
      deleted_at: topic.deleted_at,
      expires_at: expires(topic.deleted_at),
      context: null,
      count: tasksOfDeletedTopic(db, topic.id, topic.hlc.deleted_at).filter((t) => t.parent_id === null).length,
      shopping: topic.shopping,
    });
  }

  const rows = db.prepare('SELECT * FROM tasks WHERE deleted_at > ? ORDER BY deleted_at DESC, id').all(since) as Row[];
  const deleted = rows.map(taskFromRow);
  const children = new Map<string, TaskState[]>();
  for (const t of deleted) if (t.parent_id) children.set(t.parent_id, [...(children.get(t.parent_id) ?? []), t]);
  let tasks = 0;
  for (const t of deleted) {
    if (tasks >= TRASH_LIMIT) break;
    const topic = t.topic_id ? access.topics.get(t.topic_id) : undefined;
    // Bought and cleared away: nobody wants "Milch" back, and there would be dozens.
    if (topic?.shopping && t.status === 'done') continue;
    if (!restorableTask(db, access, t, userId)) continue;
    tasks++;
    entries.push({
      entity: 'task',
      id: t.id,
      title: t.title,
      deleted_at: t.deleted_at!,
      expires_at: expires(t.deleted_at!),
      context: t.parent_id ? (access.getTask(t.parent_id)?.title ?? null) : topic && access.topicAccess(topic, userId) ? topic.name : null,
      count: (children.get(t.id) ?? []).filter((c) => sameDeletion(t, c)).length,
      shopping: false,
    });
  }
  return entries.sort((a, b) => (a.deleted_at > b.deleted_at ? -1 : a.deleted_at < b.deleted_at ? 1 : 0)).slice(0, TRASH_LIMIT);
}

/**
 * The tasks that belong back into a deleted project: those deleted along with it (shopping lists,
 * D-149) and those that were moved to an Inbox by the deletion (D-040) and not moved since.
 */
export function tasksOfDeletedTopic(db: Db, topicId: string, stamp: string | undefined): TaskState[] {
  if (stamp === undefined) return [];
  const rows = db
    .prepare(
      `SELECT * FROM tasks WHERE (topic_id = ?1 AND deleted_at IS NOT NULL AND json_extract(hlc, '$.deleted_at') = ?2)
         OR (topic_id IS NULL AND deleted_at IS NULL AND json_extract(hlc, '$.topic_id') = ?2)`,
    )
    .all(topicId, stamp) as Row[];
  return rows.map(taskFromRow);
}
