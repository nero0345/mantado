// After a backup was put back (deploy/restore.sh, D-127). The restored database has an older
// sequence number than the devices have already seen: a device whose cursor is past it would miss
// everything written until the numbers catch up. deploy/restore.sh leaves a marker file; on the
// next start the sequence jumps ahead and purge_seq follows, so every device's cursor is too old
// and it gets a full resync (the same path as after purging tombstones). The jump goes to the
// current time in milliseconds, which is beyond any cursor of earlier restores as well.
import fs from 'node:fs';
import path from 'node:path';
import { currentSeq, setMeta, transaction, type Db } from './database.ts';

export const RESTORE_MARKER = 'restored';

/** Returns the new sequence number when a restore was finished, else null. */
export function finishRestore(db: Db, dataDir: string, now: number): number | null {
  const marker = path.join(dataDir, RESTORE_MARKER);
  if (!fs.existsSync(marker)) return null;
  const seq = Math.max(currentSeq(db) + 1, now);
  transaction(db, () => {
    setMeta(db, 'seq', String(seq));
    setMeta(db, 'purge_seq', String(seq));
  });
  fs.rmSync(marker, { force: true });
  return seq;
}
