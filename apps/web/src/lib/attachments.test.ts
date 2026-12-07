// Upload queue of the web client against the real server: waits for unsynced tasks, keeps
// failures for the user, deletes through the queue.
import 'fake-indexeddb/auto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { uuid } from '@family-tasks/shared';
import { TestServer, type TestUser } from '../../../server/test/helpers.ts';
import { addFiles, processFiles, removeAttachment } from './attachments.ts';
import { db } from './db.ts';
import { setSession } from './session.ts';

let server: TestServer;
let anna: TestUser;

/** Browser fetch on top of fastify inject (multipart bodies included). */
async function fakeFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const request = new Request(`http://local${input}`, init);
  const body = request.body ? Buffer.from(await request.arrayBuffer()) : undefined;
  const res = await server.app.inject({
    method: request.method as 'GET',
    url: input,
    headers: Object.fromEntries(request.headers),
    ...(body ? { payload: body } : {}),
  });
  return new Response(res.statusCode === 204 ? null : new Uint8Array(res.rawPayload), {
    status: res.statusCode,
    headers: res.headers as Record<string, string>,
  });
}

beforeAll(async () => {
  server = await TestServer.create({ maxAttachmentMb: 1 });
  anna = await server.addUser('anna', 'admin');
  vi.stubGlobal('fetch', fakeFetch);
  vi.stubGlobal('navigator', { onLine: true });
  const me = (await anna.req('GET', '/me')).body;
  setSession({ token: anna.token, deviceId: anna.deviceId, user: me });
});
afterAll(async () => {
  vi.unstubAllGlobals();
  await server.close();
});

function file(name: string, content: string, type = 'text/plain'): File {
  return new File([content], name, { type });
}

describe('attachment queue', () => {
  it('waits for a task that is still in the outbox, then uploads', async () => {
    const taskId = uuid();
    // The task exists only locally so far.
    await db.outbox.add({ op_id: uuid(), entity: 'task', id: taskId, fields: { title: 'Neu' }, hlc: '0' } as never);
    await addFiles(taskId, [file('liste.txt', 'Milch')]);
    await processFiles();
    let queued = await db.files.toArray();
    expect(queued).toHaveLength(1);
    expect(queued[0]!.error).toBeNull();

    // Now the task reaches the server and the outbox entry is gone.
    await db.outbox.clear();
    const res = await anna.req('POST', '/tasks', { id: taskId, title: 'Neu' });
    expect(res.status).toBe(201);
    await processFiles();
    queued = await db.files.toArray();
    expect(queued).toEqual([]);
    const [attachment] = await db.attachments.where('task_id').equals(taskId).toArray();
    expect(attachment).toMatchObject({ file_name: 'liste.txt', size_bytes: 5, uploader_id: anna.id });

    // Deleting goes through the queue as well.
    await removeAttachment(attachment!.id, taskId);
    await processFiles();
    expect(await db.files.count()).toBe(0);
    expect(await db.attachments.get(attachment!.id)).toBeUndefined();
    const sync = await anna.req('POST', '/sync', { cursor: null, changes: [], limit: 1000 });
    expect((sync.body.items as { entity: string }[]).filter((i) => i.entity === 'attachment')).toEqual([]);
  });

  it('keeps refused uploads with an error and drops queued uploads that are removed', async () => {
    const taskId = (await anna.req('POST', '/tasks', { title: 'Zu groß' })).body.id;
    await addFiles(taskId, [file('riesig.bin', 'x'.repeat(1_500_000))]);
    await processFiles();
    const [failed] = await db.files.toArray();
    expect(failed!.error).toMatch(/zu groß/);

    await removeAttachment(failed!.id, taskId);
    expect(await db.files.count()).toBe(0);
  });

  it('marks uploads as failed when the household storage is full, and processes the rest', async () => {
    const taskId = (await anna.req('POST', '/tasks', { title: 'Speicher' })).body.id;
    const config = server.ctx.config as { attachmentStorageBytes: number };
    config.attachmentStorageBytes = 1;
    try {
      await addFiles(taskId, [file('a.txt', 'eins'), file('b.txt', 'zwei')]);
      await processFiles();
      const rows = await db.files.toArray();
      expect(rows).toHaveLength(2);
      for (const row of rows) expect(row.error).toMatch(/Speicher für Anhänge ist voll/);
      for (const row of rows) await removeAttachment(row.id, taskId);
    } finally {
      config.attachmentStorageBytes = 0;
    }
  });
});
