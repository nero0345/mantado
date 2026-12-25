// Comments on tasks (D-123): who may write, change and see them, and who is told.
import { afterEach, describe, expect, it } from 'vitest';
import { uuid, type Comment, type Task } from '@family-tasks/shared';
import { QUEUE_DELAY_MS } from '../src/notify/changes.ts';
import { purgeTombstones } from '../src/domain/purge.ts';
import { expectValid, familySetup, type TestDevice, type TestServer, type TestUser } from './helpers.ts';

let server: TestServer;
afterEach(async () => server?.close());

async function setup() {
  const s = await familySetup();
  server = s.server;
  const cleo = await s.server.addUser('cleo');
  return { ...s, cleo };
}

async function createTask(user: TestUser, body: Record<string, unknown>): Promise<Task> {
  const res = await user.req('POST', '/tasks', body);
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body as Task;
}

async function comment(device: TestDevice, taskId: string, body: string): Promise<Comment> {
  const now = new Date(server.time).toISOString();
  const c: Comment = {
    id: uuid(),
    task_id: taskId,
    author_id: device.user.id,
    body,
    created_at: now,
    edited_at: null,
    deleted_at: null,
    seq: 0,
  };
  await device.client.create('comment', c);
  await device.sync();
  return c;
}

function comments(device: TestDevice): Comment[] {
  return device.storage.all<Comment>('comment');
}

describe('comments', () => {
  it('are seen by everyone who sees the task and changed only by their author', async () => {
    const { anna, ben } = await setup();
    const task = await createTask(anna, { title: 'Urlaub planen', assignee_id: ben.id });
    const annaPhone = await anna.device('anna');
    const benPhone = await ben.device('ben');
    await annaPhone.sync();

    const c = await comment(annaPhone, task.id, 'Bitte bis Freitag');
    expect(annaPhone.lastResponse!.results[0]).toMatchObject({ status: 'applied' });

    await benPhone.sync();
    const seen = comments(benPhone);
    expect(seen).toHaveLength(1);
    expectValid('Comment', seen[0]);
    expect(seen[0]).toMatchObject({ id: c.id, task_id: task.id, author_id: anna.id, body: 'Bitte bis Freitag', edited_at: null });

    // Ben may answer, but not change Anna's words.
    await comment(benPhone, task.id, 'Mach ich');
    await benPhone.client.update('comment', c.id, { body: 'Egal wann' });
    await benPhone.sync();
    expect(benPhone.lastResponse!.results[0]).toMatchObject({ status: 'rejected', reason: 'forbidden' });
    expect(comments(benPhone).find((x) => x.id === c.id)?.body).toBe('Bitte bis Freitag');

    // Anna edits and then deletes her own comment.
    server.advance(60_000);
    await annaPhone.client.update('comment', c.id, { body: 'Bitte bis Donnerstag' });
    await annaPhone.sync();
    expect(annaPhone.lastResponse!.results[0]).toMatchObject({ status: 'applied' });
    await benPhone.sync();
    const edited = comments(benPhone).find((x) => x.id === c.id)!;
    expect(edited.body).toBe('Bitte bis Donnerstag');
    expect(edited.edited_at).not.toBeNull();

    await annaPhone.client.remove('comment', c.id);
    await annaPhone.sync();
    await benPhone.sync();
    expect(comments(benPhone).find((x) => x.id === c.id)?.deleted_at).not.toBeNull();

    // A fresh device does not get deleted comments at all.
    const benTablet = await ben.device('tablet');
    await benTablet.sync();
    expect(comments(benTablet).map((x) => x.body)).toEqual(['Mach ich']);
  });

  it('cannot be written or read without access to the task', async () => {
    const { anna, cleo } = await setup();
    const task = await createTask(anna, { title: 'Geschenk für Cleo' });
    const annaPhone = await anna.device('anna');
    await comment(annaPhone, task.id, 'Sie wünscht sich ein Buch');

    const cleoPhone = await cleo.device('cleo');
    await cleoPhone.sync();
    expect(comments(cleoPhone)).toEqual([]);

    await comment(cleoPhone, task.id, 'Neugierig');
    expect(cleoPhone.lastResponse!.results[0]).toMatchObject({ status: 'rejected', reason: 'not_found' });
    const stored = server.ctx.db.prepare('SELECT COUNT(*) AS n FROM comments').get() as { n: number };
    expect(stored.n).toBe(1);
  });

  it('need a task that still exists and keep their task', async () => {
    const { anna } = await setup();
    const task = await createTask(anna, { title: 'Alt' });
    const other = await createTask(anna, { title: 'Neu' });
    const phone = await anna.device('anna');
    const c = await comment(phone, task.id, 'Erste Notiz');

    await phone.client.update('comment', c.id, { task_id: other.id });
    await phone.sync();
    expect(phone.lastResponse!.results[0]).toMatchObject({ status: 'rejected', reason: 'forbidden' });

    await anna.req('DELETE', `/tasks/${task.id}`);
    await comment(phone, task.id, 'Zu spät');
    expect(phone.lastResponse!.results[0]).toMatchObject({ status: 'rejected', reason: 'deleted' });

    await comment(phone, uuid(), 'Ins Leere');
    expect(phone.lastResponse!.results[0]).toMatchObject({ status: 'rejected', reason: 'not_found' });
  });

  it('reach people who can see the task only later', async () => {
    const { anna, ben } = await setup();
    const benPhone = await ben.device('ben');
    await benPhone.sync(); // Ben's cursor is now past everything below.

    const topic = (await anna.req('POST', '/topics', { name: 'Garten' })).body;
    const task = await createTask(anna, { title: 'Hecke schneiden', topic_id: topic.id });
    const annaPhone = await anna.device('anna');
    await comment(annaPhone, task.id, 'Die große Schere liegt im Schuppen');
    await benPhone.sync();
    expect(comments(benPhone)).toEqual([]);

    await anna.req('PATCH', `/topics/${topic.id}`, { shared: true, member_ids: [ben.id] });
    await benPhone.sync();
    expect(benPhone.task(task.id)).toBeDefined();
    expect(comments(benPhone).map((c) => c.body)).toEqual(['Die große Schere liegt im Schuppen']);
  });

  it('notify the doer, the creator and earlier commenters, never the author', async () => {
    const { anna, ben, cleo } = await setup();
    await anna.enablePush('https://push.example/anna');
    await ben.enablePush('https://push.example/ben');
    await cleo.enablePush('https://push.example/cleo');
    const topic = (await anna.req('POST', '/topics', { name: 'Haus', shared: true, member_ids: [ben.id, cleo.id] })).body;
    const task = await createTask(anna, { title: 'Keller aufräumen', topic_id: topic.id, assignee_id: ben.id });
    server.advance(QUEUE_DELAY_MS);
    await server.ctx.notifier.tick();
    server.push.take();

    const cleoPhone = await cleo.device('cleo');
    await comment(cleoPhone, task.id, 'Ich helfe am Samstag  mit\nden Kisten');
    server.advance(QUEUE_DELAY_MS);
    await server.ctx.notifier.tick();
    const first = server.push.take().map((p) => [p.endpoint, p.message.body]).sort();
    expect(first).toEqual([
      ['https://push.example/anna', 'cleo: „Ich helfe am Samstag mit den Kisten“'],
      ['https://push.example/ben', 'cleo: „Ich helfe am Samstag mit den Kisten“'],
    ]);

    const benPhone = await ben.device('ben');
    await comment(benPhone, task.id, 'Danke!');
    server.advance(QUEUE_DELAY_MS);
    await server.ctx.notifier.tick();
    const second = server.push.take().map((p) => p.endpoint).sort();
    expect(second).toEqual(['https://push.example/anna', 'https://push.example/cleo']);
  });

  it('tell someone that they were mentioned, if they can see the task (D-204)', async () => {
    const { anna, ben, cleo } = await setup();
    for (const u of [anna, ben, cleo]) await u.enablePush(`https://push.example/${u.username}`);
    const topic = (await anna.req('POST', '/topics', { name: 'Haus', shared: true, member_ids: [ben.id] })).body;
    const task = await createTask(anna, { title: 'Keller', topic_id: topic.id });
    const benPhone = await ben.device('ben');
    const annaPhone = await anna.device('anna');
    const pushed = async () => {
      server.advance(QUEUE_DELAY_MS);
      await server.ctx.notifier.tick();
      return server.push.take().map((p) => [p.endpoint.split('/').pop(), p.message.body]).sort();
    };
    await pushed();

    // Ben has nothing to do with the task so far; Cleo is no member and learns nothing.
    await comment(annaPhone, task.id, '@Ben, hast du den Schlüssel? @cleo und @anna nicht.');
    expect(await pushed()).toEqual([['ben', 'anna hat dich erwähnt: „@Ben, hast du den Schlüssel? @cleo und @anna nicht.“']]);

    // A comment by someone else within the delay does not take the place of the mention.
    await comment(benPhone, task.id, '@anna ja');
    await anna.req('PATCH', `/topics/${topic.id}`, { member_ids: [ben.id, cleo.id] });
    const cleoPhone = await cleo.device('cleo');
    await comment(cleoPhone, task.id, 'Ich auch');
    expect(await pushed()).toEqual([
      ['anna', 'ben hat dich erwähnt: „@anna ja“'],
      ['ben', 'cleo: „Ich auch“'],
    ]);
  });

  it('are purged together with their task', async () => {
    const { anna } = await setup();
    const task = await createTask(anna, { title: 'Weg damit' });
    const phone = await anna.device('anna');
    const c = await comment(phone, task.id, 'Notiz');
    await anna.req('DELETE', `/tasks/${task.id}`);
    server.advance(31 * 86_400_000);
    purgeTombstones(server.ctx.db, server.time, 30);
    expect(server.ctx.db.prepare('SELECT COUNT(*) AS n FROM comments').get()).toEqual({ n: 0 });
    expect(server.ctx.db.prepare("SELECT 1 AS x FROM purged WHERE entity = 'comment' AND id = ?").get(c.id)).toEqual({ x: 1 });
  });
});
