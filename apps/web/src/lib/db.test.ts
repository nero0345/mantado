// The browser storage adapter (IndexedDB via Dexie) behaves like the reference storage
// when driven by the real SyncClient against the real server.
import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { afterEach, describe, expect, it } from 'vitest';
import { SyncClient, uuid, type SyncResponse, type Task } from '@family-tasks/shared';
import { familySetup, type TestServer } from '../../../server/test/helpers.ts';
import { DexieStorage, LocalDb } from './db.ts';

let server: TestServer;
afterEach(async () => server?.close());

describe('DexieStorage', () => {
  it('syncs offline edits through IndexedDB and keeps pending changes across a reload', async () => {
    const setup = await familySetup();
    server = setup.server;
    const other = await setup.anna.device('other');
    const name = `test-${uuid()}`;
    let online = true;
    const transport = async (req: unknown) => {
      if (!online) throw new Error('offline');
      return (await server.request<SyncResponse>('POST', '/sync', setup.anna.token, req)).body;
    };
    const makeClient = (db: LocalDb) =>
      new SyncClient({ storage: new DexieStorage(db), transport, nodeId: 'browser1', now: () => server.time });

    const db1 = new LocalDb(name);
    const client1 = makeClient(db1);
    const task = {
      id: uuid(),
      title: 'Im Browser angelegt',
      description: null,
      topic_id: null,
      parent_id: null,
      label_ids: [],
      due_date: '2026-11-21',
      due_time: null,
      duration_min: null,
      location: null,
      priority: 0,
      status: 'open',
      done_at: null,
      creator_id: setup.anna.id,
      assignee_id: null,
      recurrence: null,
      series_id: null,
      postpone_count: 0,
      sort_key: 'a0',
      created_at: new Date(server.time).toISOString(),
      deleted_at: null,
      seq: 0,
      access: 'full',
    } satisfies Task;

    online = false;
    await client1.create('task', task);
    await client1.update('task', task.id, { priority: 2 });
    db1.close();

    // "Reload": new Dexie instance on the same database, outbox survived.
    const db2 = new LocalDb(name);
    const client2 = makeClient(db2);
    expect(await client2.pendingCount()).toBe(2);
    expect((await db2.tasks.get(task.id))?.priority).toBe(2);

    online = true;
    await client2.sync();
    expect(await client2.pendingCount()).toBe(0);
    await other.sync();
    expect(other.task(task.id)).toMatchObject({ title: 'Im Browser angelegt', priority: 2 });

    await other.client.remove('task', task.id);
    await other.sync();
    await client2.sync();
    expect(await db2.tasks.get(task.id)).toBeUndefined();
    expect((await db2.users.toArray()).map((u) => u.username).sort()).toEqual(['anna', 'ben']);
    db2.close();
  });

  it('upgrades a phase-1 database in place and stores my reminders', async () => {
    const setup = await familySetup();
    server = setup.server;
    const name = `test-${uuid()}`;
    // A browser that still has the phase-1 schema (no reminders table) with local data.
    const old = new Dexie(name);
    old.version(1).stores({
      tasks: 'id, parent_id, topic_id, due_date, assignee_id',
      topics: 'id',
      labels: 'id',
      users: 'id',
      attachments: 'id, task_id',
      outbox: '++seqNo, &op_id, [entity+id]',
      meta: 'key',
    });
    await old.table('meta').put({ key: 'cursor', value: 'kept' });
    old.close();

    const db = new LocalDb(name);
    expect((await db.meta.get('cursor'))?.value).toBe('kept');
    const transport = async (req: unknown) => (await server.request<SyncResponse>('POST', '/sync', setup.anna.token, req)).body;
    const client = new SyncClient({ storage: new DexieStorage(db), transport, nodeId: 'browser2', now: () => server.time });
    await client.sync();

    const task = (await setup.anna.req('POST', '/tasks', { title: 'Zahnarzt', due_date: '2026-11-24', due_time: '09:00' })).body as Task;
    await client.create('reminder', { id: task.id, items: [{ offset_min: 60 }], seq: 0 });
    await client.sync();
    expect(await client.pendingCount()).toBe(0);
    expect((await db.reminders.get(task.id))?.items).toEqual([{ offset_min: 60 }]);

    const laptop = await setup.anna.device('laptop');
    await laptop.sync();
    expect(laptop.storage.records.get('reminder')?.get(task.id)).toMatchObject({ items: [{ offset_min: 60 }] });
    db.close();
  });
});
