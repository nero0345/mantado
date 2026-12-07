// Manual order (sort_key) for records created without one, e.g. through the REST API.
// An empty key sorts before everything and nothing can be placed in front of it, so the server
// always hands out a real fractional key (D-078).
import { sortKeyAfterAll } from '@family-tasks/shared';
import { nextSeq, transaction, type Db, type Row } from '../db/database.ts';

/** Key after the last task in the same list (same topic or Inbox, same parent). */
export function nextTaskSortKey(db: Db, topicId: string | null, parentId: string | null): string {
  const rows = db
    .prepare("SELECT sort_key FROM tasks WHERE topic_id IS ? AND parent_id IS ? AND sort_key != ''")
    .all(topicId, parentId) as Row[];
  return sortKeyAfterAll(rows.map((r) => String(r.sort_key)));
}

export function nextTopicSortKey(db: Db): string {
  const rows = db.prepare("SELECT sort_key FROM topics WHERE sort_key != ''").all() as Row[];
  return sortKeyAfterAll(rows.map((r) => String(r.sort_key)));
}

/** Gives records with an empty key one at the end of their list (oldest first). Runs on start. */
export function assignMissingSortKeys(db: Db): number {
  return transaction(db, () => {
    let fixed = 0;
    const tasks = db
      .prepare("SELECT id, topic_id, parent_id FROM tasks WHERE sort_key = '' ORDER BY created_at, rowid")
      .all() as Row[];
    const update = db.prepare('UPDATE tasks SET sort_key = ?, seq = ? WHERE id = ?');
    for (const t of tasks) {
      const key = nextTaskSortKey(db, (t.topic_id as string | null) ?? null, (t.parent_id as string | null) ?? null);
      update.run(key, nextSeq(db), String(t.id));
      fixed++;
    }
    const topics = db.prepare("SELECT id FROM topics WHERE sort_key = '' ORDER BY created_at, rowid").all() as Row[];
    const updateTopic = db.prepare('UPDATE topics SET sort_key = ?, seq = ? WHERE id = ?');
    for (const t of topics) {
      updateTopic.run(nextTopicSortKey(db), nextSeq(db), String(t.id));
      fixed++;
    }
    return fixed;
  });
}
