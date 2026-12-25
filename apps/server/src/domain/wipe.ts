// "Alles löschen" (D-178): an admin empties the server of tasks, projects and shopping lists in one
// go, for everyone, while accounts, devices, labels and settings stay. Records become tombstones
// with a new seq, exactly like a normal delete, so every device drops them at its next sync. The
// regular purge removes them and the attachment files after the retention period. Nobody can bring
// them back from "Zuletzt gelöscht" (D-216).
import { emptyTrash } from './trash.ts';
import { nextSeq, transaction, type Db, type Row } from '../db/database.ts';

export interface WipeStats {
  tasks: number;
  topics: number;
  comments: number;
  attachments: number;
}

const TABLES = ['tasks', 'topics', 'comments', 'attachments'] as const;

export function wipeContent(db: Db, now: number, hlc: string): WipeStats {
  const nowIso = new Date(now).toISOString();
  return transaction(db, () => {
    const stats: WipeStats = { tasks: 0, topics: 0, comments: 0, attachments: 0 };
    for (const table of TABLES) {
      const rows = db.prepare(`SELECT id, hlc FROM ${table} WHERE deleted_at IS NULL`).all() as Row[];
      const update = db.prepare(`UPDATE ${table} SET deleted_at = ?, hlc = ?, seq = ? WHERE id = ?`);
      for (const r of rows) {
        const clocks = JSON.parse(String(r.hlc ?? '{}')) as Record<string, string>;
        clocks.deleted_at = hlc;
        update.run(nowIso, JSON.stringify(clocks), nextSeq(db), String(r.id));
      }
      stats[table] = rows.length;
    }
    emptyTrash(db, nowIso);
    // Nothing left to tell anyone about these tasks.
    db.prepare('DELETE FROM notification_queue').run();
    db.prepare('DELETE FROM snoozes').run();
    return stats;
  });
}
