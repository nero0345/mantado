// Restoring a backup (D-127): devices that saw more than the backup holds resync completely.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { currentSeq, setMeta } from '../src/db/database.ts';
import { finishRestore, RESTORE_MARKER } from '../src/db/restore.ts';
import { familySetup, type TestServer } from './helpers.ts';

let server: TestServer;
let dir: string;
afterEach(async () => {
  await server?.close();
  if (dir) fs.rmSync(dir, { recursive: true, force: true });
});

describe('after a restore', () => {
  it('every device gets a full resync instead of missing new changes', async () => {
    const s = await familySetup();
    server = s.server;
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mantado-restore-'));
    const phone = await s.anna.device('phone');
    await phone.createTask({ title: 'Vor dem Backup' });
    await phone.sync();
    const backupSeq = currentSeq(server.ctx.db);
    await phone.createTask({ title: 'Nach dem Backup' });
    await phone.sync();

    // The restored database: the second task is gone and the sequence is back where it was.
    const gone = phone.tasks().find((t) => t.title === 'Nach dem Backup')!;
    server.ctx.db.prepare('DELETE FROM tasks WHERE id = ?').run(gone.id);
    setMeta(server.ctx.db, 'seq', String(backupSeq));
    fs.writeFileSync(path.join(dir, RESTORE_MARKER), '');

    const seq = finishRestore(server.ctx.db, dir, server.time);
    expect(seq).toBeGreaterThan(backupSeq);
    expect(fs.existsSync(path.join(dir, RESTORE_MARKER))).toBe(false);
    expect(finishRestore(server.ctx.db, dir, server.time)).toBeNull();

    // Someone else writes right after the restore; the phone must see it.
    await s.anna.req('POST', '/tasks', { title: 'Neu nach der Wiederherstellung' });
    await phone.sync();
    expect(phone.lastResponse!.reset).toBe(true);
    expect(phone.tasks().map((t) => t.title).sort()).toEqual(['Neu nach der Wiederherstellung', 'Vor dem Backup']);
  });
});
