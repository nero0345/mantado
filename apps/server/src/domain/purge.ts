// Final removal of tombstones after the retention period (concept: 30 days).
// Purged ids are remembered so a long-offline device cannot re-create them, and devices whose
// cursor predates the purge get a full reset on their next sync.
import { getMeta, setMeta, transaction, type Db, type Row } from '../db/database.ts';

const PURGEABLE = [
  { entity: 'task', table: 'tasks' },
  { entity: 'topic', table: 'topics' },
  { entity: 'label', table: 'labels' },
  { entity: 'attachment', table: 'attachments' },
  { entity: 'comment', table: 'comments' },
] as const;

export interface PurgeStats {
  records: number;
  revocations: number;
  ops: number;
  /** Storage paths of purged attachments; the caller removes the files. */
  files: string[];
}

export function purgeTombstones(db: Db, now: number, retentionDays: number): PurgeStats {
  const cutoff = new Date(now - retentionDays * 86_400_000).toISOString();
  const nowIso = new Date(now).toISOString();
  return transaction(db, () => {
    let maxSeq = Number(getMeta(db, 'purge_seq') ?? 0);
    let records = 0;
    const files: string[] = [];
    for (const { entity, table } of PURGEABLE) {
      if (table === 'attachments' || table === 'comments') {
        // Attachments and comments go with their task (tasks are purged first in this loop).
        db.prepare(
          `UPDATE ${table} SET deleted_at = '1970-01-01T00:00:00.000Z' WHERE task_id NOT IN (SELECT id FROM tasks)`,
        ).run();
      }
      const columns = table === 'attachments' ? 'id, seq, storage_path' : 'id, seq';
      const rows = db
        .prepare(`SELECT ${columns} FROM ${table} WHERE deleted_at IS NOT NULL AND deleted_at < ?`)
        .all(cutoff) as Row[];
      if (table === 'attachments') for (const r of rows) files.push(String(r.storage_path));
      const remember = db.prepare('INSERT OR IGNORE INTO purged (entity, id, purged_at) VALUES (?, ?, ?)');
      const remove = db.prepare(`DELETE FROM ${table} WHERE id = ?`);
      for (const r of rows) {
        remember.run(entity, String(r.id), nowIso);
        remove.run(String(r.id));
        maxSeq = Math.max(maxSeq, Number(r.seq));
        records++;
      }
    }
    const revRow = db
      .prepare('SELECT MAX(seq) AS m, COUNT(*) AS c FROM revocations WHERE created_at < ?')
      .get(cutoff) as { m: number | null; c: number };
    if (revRow.c > 0) {
      maxSeq = Math.max(maxSeq, Number(revRow.m));
      db.prepare('DELETE FROM revocations WHERE created_at < ?').run(cutoff);
    }
    const ops = db.prepare('DELETE FROM applied_ops WHERE applied_at < ?').run(cutoff).changes;
    // Reminders live and die with their task.
    db.prepare('DELETE FROM task_reminders WHERE task_id NOT IN (SELECT id FROM tasks)').run();
    // So does their history (D-165).
    db.prepare('DELETE FROM task_history WHERE task_id NOT IN (SELECT id FROM tasks)').run();
    db.prepare('DELETE FROM notification_log WHERE sent_at < ?').run(cutoff);
    db.prepare('DELETE FROM device_messages WHERE created_at < ?').run(cutoff);
    setMeta(db, 'purge_seq', String(maxSeq));
    return { records, revocations: Number(revRow.c), ops: Number(ops), files };
  });
}
