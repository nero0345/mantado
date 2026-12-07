// Sync scenarios with two (or more) simulated offline-first clients running the real SyncClient.
import { afterEach, describe, expect, it } from 'vitest';
import { purgeTombstones } from '../src/domain/purge.ts';
import { familySetup, type TestServer } from './helpers.ts';

let server: TestServer;
afterEach(async () => server?.close());

async function sameUserTwoDevices() {
  const setup = await familySetup();
  server = setup.server;
  const phone = await setup.anna.device('phone');
  const laptop = await setup.anna.device('laptop');
  return { ...setup, phone, laptop };
}

describe('sync between two devices', () => {
  it('a task created offline appears on the other device after both sync', async () => {
    const { phone, laptop } = await sameUserTwoDevices();
    phone.online = false;
    const task = await phone.createTask({ title: 'Milch kaufen', due_date: '2026-11-21' });
    await expect(phone.sync()).rejects.toThrow('offline');
    expect(phone.task(task.id)?.title).toBe('Milch kaufen'); // local first
    expect(await phone.client.pendingCount()).toBe(1);

    phone.online = true;
    await phone.sync();
    expect(await phone.client.pendingCount()).toBe(0);
    await laptop.sync();
    expect(laptop.task(task.id)).toMatchObject({ title: 'Milch kaufen', due_date: '2026-11-21', access: 'full' });
  });

  it('offline edits of different fields of the same task are both kept', async () => {
    const { server: s, phone, laptop } = await sameUserTwoDevices();
    const task = await phone.createTask({ title: 'Arzttermin' });
    await phone.sync();
    await laptop.sync();

    phone.online = false;
    laptop.online = false;
    await phone.client.update('task', task.id, { due_date: '2026-11-25' });
    s.advance(1000);
    await laptop.client.update('task', task.id, { title: 'Arzttermin Dr. Weber', priority: 2 });

    phone.online = true;
    laptop.online = true;
    await phone.sync();
    await laptop.sync();
    await phone.sync();

    for (const d of [phone, laptop]) {
      expect(d.task(task.id)).toMatchObject({ title: 'Arzttermin Dr. Weber', priority: 2, due_date: '2026-11-25' });
    }
  });

  it.each([
    ['older edit syncs first', true],
    ['newer edit syncs first', false],
  ])('same field edited concurrently: the newer change wins (%s)', async (_label, olderFirst) => {
    const { server: s, phone, laptop } = await sameUserTwoDevices();
    const task = await phone.createTask({ title: 'Original' });
    await phone.sync();
    await laptop.sync();

    phone.online = false;
    laptop.online = false;
    await phone.client.update('task', task.id, { title: 'Von Handy (älter)' });
    s.advance(5000);
    await laptop.client.update('task', task.id, { title: 'Vom Laptop (neuer)' });
    phone.online = true;
    laptop.online = true;

    const [first, second] = olderFirst ? [phone, laptop] : [laptop, phone];
    await first.sync();
    await second.sync();
    await first.sync();

    expect(phone.task(task.id)?.title).toBe('Vom Laptop (neuer)');
    expect(laptop.task(task.id)?.title).toBe('Vom Laptop (neuer)');
    if (!olderFirst) {
      const result = phone.lastResponse!.results[0]!;
      expect(result.status).toBe('partial');
      expect(result.superseded_fields).toEqual(['title']);
    }
  });

  it.each([
    ['delete syncs first', true],
    ['edit syncs first', false],
  ])('delete wins against a concurrent edit (%s)', async (_label, deleteFirst) => {
    const { server: s, phone, laptop } = await sameUserTwoDevices();
    const task = await phone.createTask({ title: 'Löschen oder ändern?' });
    const sub = await phone.createTask({ title: 'Unteraufgabe', parent_id: task.id });
    await phone.sync();
    await laptop.sync();
    expect(laptop.task(sub.id)).toBeDefined();

    phone.online = false;
    laptop.online = false;
    s.advance(1000);
    await laptop.client.update('task', task.id, { title: 'Geändert nach dem Löschen' });
    s.advance(1000);
    await phone.client.remove('task', task.id);
    phone.online = true;
    laptop.online = true;

    const [first, second] = deleteFirst ? [phone, laptop] : [laptop, phone];
    await first.sync();
    await second.sync();
    await first.sync();

    for (const d of [phone, laptop]) {
      expect(d.task(task.id)).toBeUndefined();
      expect(d.task(sub.id)).toBeUndefined(); // subtasks are deleted with their parent
    }
    const row = s.ctx.db.prepare('SELECT title, deleted_at FROM tasks WHERE id = ?').get(task.id) as {
      deleted_at: string | null;
    };
    expect(row.deleted_at).not.toBeNull();
  });

  it('an edit made long after a delete still cannot resurrect the task', async () => {
    const { server: s, phone, laptop } = await sameUserTwoDevices();
    const task = await phone.createTask({ title: 'Weg damit' });
    await phone.sync();
    await laptop.sync();
    laptop.online = false;
    await phone.client.remove('task', task.id);
    await phone.sync();
    s.advance(60 * 60 * 1000);
    await laptop.client.update('task', task.id, { status: 'done' }); // newer HLC than the delete
    laptop.online = true;
    await laptop.sync();
    expect(laptop.lastResponse!.results[0]).toMatchObject({ status: 'rejected', reason: 'deleted' });
    expect(laptop.task(task.id)).toBeUndefined();
  });

  it('two devices checking different subtasks at the same time keep both checks', async () => {
    const { phone, laptop } = await sameUserTwoDevices();
    const parent = await phone.createTask({ title: 'Wocheneinkauf' });
    const a = await phone.createTask({ title: 'Brot', parent_id: parent.id });
    const b = await phone.createTask({ title: 'Käse', parent_id: parent.id });
    await phone.sync();
    await laptop.sync();

    phone.online = false;
    laptop.online = false;
    await phone.client.update('task', a.id, { status: 'done', done_at: new Date().toISOString() });
    await laptop.client.update('task', b.id, { status: 'done', done_at: new Date().toISOString() });
    phone.online = true;
    laptop.online = true;
    await phone.sync();
    await laptop.sync();
    await phone.sync();

    for (const d of [phone, laptop]) {
      expect(d.task(a.id)?.status).toBe('done');
      expect(d.task(b.id)?.status).toBe('done');
    }
  });

  it('a retried upload after a lost response is applied only once', async () => {
    const { phone, laptop } = await sameUserTwoDevices();
    const task = await phone.createTask({ title: 'Reifen wechseln', due_date: '2026-11-21' });
    await phone.sync();

    await phone.client.update('task', task.id, { due_date: '2026-11-22' }); // postponed once
    const change = (await phone.storage.outboxAll())[0]!;
    // First attempt reaches the server but the response is lost.
    const lost = await phone.user.server.request('POST', '/sync', phone.token, { cursor: null, changes: [change] });
    expect(lost.body.results[0].status).toBe('applied');
    // The client retries the same outbox entry.
    await phone.sync();
    expect(phone.lastResponse!.results[0]!.status).toBe('duplicate');

    await laptop.sync();
    expect(laptop.task(task.id)).toMatchObject({ due_date: '2026-11-22', postpone_count: 1 });
  });

  it('a local edit made while a sync is in flight is not overwritten by the response', async () => {
    const { phone } = await sameUserTwoDevices();
    const task = await phone.createTask({ title: 'Vorher' });
    await phone.sync();

    const originalTransport = (phone as unknown as { transport: (r: unknown) => Promise<unknown> }).transport.bind(phone);
    let injected = false;
    (phone as unknown as { transport: unknown }).transport = async (req: unknown) => {
      const res = await originalTransport(req);
      if (!injected) {
        injected = true;
        await phone.client.update('task', task.id, { title: 'Während des Syncs' });
      }
      return res;
    };
    await phone.client.update('task', task.id, { priority: 3 });
    await phone.sync();
    expect(phone.task(task.id)).toMatchObject({ title: 'Während des Syncs', priority: 3 });
    expect(await phone.client.pendingCount()).toBe(0); // the second change was uploaded in a follow-up round
  });

  it('a subtask created offline under a parent deleted meanwhile is rejected and removed locally', async () => {
    const { phone, laptop } = await sameUserTwoDevices();
    const parent = await phone.createTask({ title: 'Urlaub planen' });
    await phone.sync();
    await laptop.sync();

    laptop.online = false;
    const sub = await laptop.createTask({ title: 'Hotel buchen', parent_id: parent.id });
    await phone.client.remove('task', parent.id);
    await phone.sync();
    laptop.online = true;
    await laptop.sync();

    expect(laptop.lastResponse!.results[0]).toMatchObject({ status: 'rejected', reason: 'deleted' });
    expect(laptop.task(sub.id)).toBeUndefined();
    expect(laptop.task(parent.id)).toBeUndefined();
  });

  it('an invalid change is rejected and the local copy is restored from the server', async () => {
    const { phone } = await sameUserTwoDevices();
    const task = await phone.createTask({ title: 'Gültig', priority: 1 });
    await phone.sync();
    await phone.client.update('task', task.id, { priority: 7 });
    expect(phone.task(task.id)?.priority).toBe(7);
    const summary = await phone.sync();
    expect(summary.problems[0]).toMatchObject({ status: 'rejected', reason: 'invalid' });
    expect(phone.task(task.id)?.priority).toBe(1);
  });

  it('a device with a clock far in the future cannot win every later conflict', async () => {
    const { server: s, phone, laptop } = await sameUserTwoDevices();
    const task = await phone.createTask({ title: 'Start' });
    await phone.sync();
    await laptop.sync();

    phone.clockOffsetMs = 24 * 60 * 60 * 1000; // phone thinks it is tomorrow
    await phone.client.update('task', task.id, { title: 'Falsche Uhr' });
    await phone.sync(); // server re-stamps the change with server time
    s.advance(60_000);
    await laptop.sync();
    await laptop.client.update('task', task.id, { title: 'Richtige Uhr, später' });
    await laptop.sync();
    await phone.sync();
    expect(phone.task(task.id)?.title).toBe('Richtige Uhr, später');
  });

  it('downloads large data sets in pages', async () => {
    const { anna, phone } = await sameUserTwoDevices();
    for (let i = 0; i < 120; i++) await phone.createTask({ title: `Aufgabe ${i}` });
    await phone.sync();
    const fresh = await anna.device('tablet');
    const summary = await fresh.sync();
    expect(fresh.tasks()).toHaveLength(120);
    expect(summary.received).toBeGreaterThanOrEqual(120);
  });

  it('labels and topics created offline sync together with tasks that use them', async () => {
    const { phone, laptop } = await sameUserTwoDevices();
    phone.online = false;
    const labelId = crypto.randomUUID();
    await phone.client.create('label', { id: labelId, name: 'Garten', color: '#3f8f5a', created_at: '', deleted_at: null, seq: 0 });
    const topic = await phone.createTopic({ name: 'Haus' });
    const task = await phone.createTask({ title: 'Hecke schneiden', topic_id: topic.id, label_ids: [labelId] });
    phone.online = true;
    await phone.sync();
    await laptop.sync();
    expect(laptop.task(task.id)).toMatchObject({ topic_id: topic.id, label_ids: [labelId] });
    expect(laptop.topics().map((t) => t.name)).toEqual(['Haus']);
    expect(laptop.labels().map((l) => l.name)).toEqual(['Garten']);
  });
});

describe('visibility changes during sync', () => {
  it('unassigning removes the task (and its subtasks) from the former assignee', async () => {
    const setup = await familySetup();
    server = setup.server;
    const annaPhone = await setup.anna.device('anna-phone');
    const benPhone = await setup.ben.device('ben-phone');

    const topic = await annaPhone.createTopic({ name: 'Privat Anna' });
    const task = await annaPhone.createTask({ title: 'Paket abholen', topic_id: topic.id, assignee_id: setup.ben.id });
    const sub = await annaPhone.createTask({ title: 'Ausweis mitnehmen', parent_id: task.id });
    await annaPhone.sync();
    await benPhone.sync();
    expect(benPhone.task(task.id)?.access).toBe('assignee');
    expect(benPhone.task(sub.id)?.access).toBe('full');
    expect(benPhone.topics()).toHaveLength(0);

    await annaPhone.client.update('task', task.id, { assignee_id: null });
    await annaPhone.sync();
    await benPhone.sync();
    expect(benPhone.task(task.id)).toBeUndefined();
    expect(benPhone.task(sub.id)).toBeUndefined();
  });

  it('sharing and unsharing a topic adds and removes it on the other user\'s devices', async () => {
    const setup = await familySetup();
    server = setup.server;
    const annaPhone = await setup.anna.device('anna-phone');
    const benPhone = await setup.ben.device('ben-phone');

    const topic = await annaPhone.createTopic({ name: 'Familie' });
    const task = await annaPhone.createTask({ title: 'Kino', topic_id: topic.id });
    await annaPhone.sync();
    await benPhone.sync();
    expect(benPhone.topics()).toHaveLength(0);

    await annaPhone.client.update('topic', topic.id, { shared: true, member_ids: [setup.ben.id] });
    await annaPhone.sync();
    await benPhone.sync();
    expect(benPhone.topics()[0]).toMatchObject({ name: 'Familie', access: 'member' });
    expect(benPhone.task(task.id)?.access).toBe('full');

    await annaPhone.client.update('topic', topic.id, { member_ids: [] });
    await annaPhone.sync();
    await benPhone.sync();
    expect(benPhone.topics()).toHaveLength(0);
    expect(benPhone.task(task.id)).toBeUndefined();
  });

  it('a topic deleted while a member is offline: his tasks move to his Inbox, nothing he wrote is lost', async () => {
    const setup = await familySetup();
    server = setup.server;
    const annaPhone = await setup.anna.device('anna-phone');
    const benPhone = await setup.ben.device('ben-phone');

    const topic = await annaPhone.createTopic({ name: 'Urlaub', shared: true, member_ids: [setup.ben.id] });
    const annas = await annaPhone.createTask({ title: 'Hotel buchen', topic_id: topic.id });
    await annaPhone.sync();
    const bens = await benPhone.createTask({ title: 'Koffer packen', topic_id: topic.id });
    await benPhone.sync();
    await annaPhone.sync();

    benPhone.online = false;
    await benPhone.client.update('task', bens.id, { priority: 2 });
    const late = await benPhone.createTask({ title: 'Sonnencreme', topic_id: topic.id });
    await annaPhone.client.remove('topic', topic.id);
    await annaPhone.sync();
    expect(annaPhone.task(bens.id)).toBeUndefined();
    expect(annaPhone.task(annas.id)?.topic_id).toBeNull();

    benPhone.online = true;
    await benPhone.sync();
    expect(benPhone.lastResponse!.results.map((r) => r.status)).toEqual(['applied', 'applied']);
    expect(benPhone.topics()).toHaveLength(0);
    expect(benPhone.task(annas.id)).toBeUndefined();
    expect(benPhone.task(bens.id)).toMatchObject({ topic_id: null, priority: 2, deleted_at: null });
    expect(benPhone.task(late.id)).toMatchObject({ topic_id: null, title: 'Sonnencreme' });
  });
});

describe('tombstone retention', () => {
  it('purges old tombstones, resets stale devices and refuses to re-create purged ids', async () => {
    const { server: s, anna, phone } = await sameUserTwoDevices();
    const old = await anna.device('old-tablet');
    const task = await phone.createTask({ title: 'Alt' });
    const keep = await phone.createTask({ title: 'Bleibt' });
    await phone.sync();
    await old.sync();
    old.online = false;

    await phone.client.remove('task', task.id);
    await phone.sync();
    s.advance(31 * 24 * 60 * 60 * 1000);
    const stats = purgeTombstones(s.ctx.db, s.time, 30);
    expect(stats.records).toBe(1);

    // The old tablet never saw the tombstone and still edits the task offline.
    await old.client.update('task', task.id, { title: 'Wiederbelebt?' });
    old.online = true;
    await old.sync();
    expect(old.lastResponse!.results[0]).toMatchObject({ status: 'rejected', reason: 'gone' });
    expect(old.task(task.id)).toBeUndefined();
    expect(old.task(keep.id)?.title).toBe('Bleibt');

    const reset = await old.user.server.request('POST', '/sync', old.token, { cursor: '1', changes: [] });
    expect(reset.body.reset).toBe(true);
  });
});
