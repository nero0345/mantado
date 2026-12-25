// "Zuletzt gelöscht" (D-216), templates (D-217) and reminders that repeat until done (D-218).
// START is 2026-11-21 09:00 (Saturday), Europe/Berlin.
import { afterEach, describe, expect, it } from 'vitest';
import { uuid, type Reminder, type Task, type TemplateInput, type Topic, type TrashEntry } from '@family-tasks/shared';
import { purgeTombstones } from '../src/domain/purge.ts';
import { expectValid, familySetup, START, type TestServer, type TestUser } from './helpers.ts';

let server: TestServer;
afterEach(async () => server?.close());

const HOUR = 3_600_000;

async function setup() {
  const s = await familySetup();
  server = s.server;
  return s;
}

const trash = async (user: TestUser) => {
  const res = await user.req<TrashEntry[]>('GET', '/trash');
  expect(res.status).toBe(200);
  for (const e of res.body) expectValid('TrashEntry', e);
  return res.body;
};
const restore = async (user: TestUser, entity: 'task' | 'topic', id: string) => (await user.req('POST', '/trash/restore', { entity, id })).status;
const project = async (user: TestUser, fields: object) => (await user.req('POST', '/topics', fields)).body as Topic;
const create = async (user: TestUser, fields: object) => (await user.req('POST', '/tasks', fields)).body as Task;

describe('trash (D-216)', () => {
  it('brings a task back with its subtasks, comments and reminders on every device', async () => {
    const { anna, ben } = await setup();
    const topic = await project(anna, { name: 'Haus', shared: true, member_ids: [ben.id] });
    const task = await create(anna, { title: 'Keller', topic_id: topic.id });
    const early = await create(anna, { title: 'Vorher gelöscht', parent_id: task.id });
    const sub = await create(anna, { title: 'Regal', parent_id: task.id });
    const phone = await ben.device('phone');
    await phone.sync();
    await phone.client.create('comment', { id: uuid(), task_id: task.id, author_id: ben.id, body: 'Hallo', created_at: '', edited_at: null, deleted_at: null, seq: 0 });
    await phone.client.create('reminder', { id: task.id, items: [], repeat_min: 30, seq: 0 });
    await phone.sync();
    await anna.req('DELETE', `/tasks/${early.id}`);
    server.advance(1000);
    await anna.req('DELETE', `/tasks/${task.id}`);
    await phone.sync();
    expect(phone.tasks()).toEqual([]);

    // The subtask deleted before shows up only once its task is back.
    expect(await trash(ben)).toMatchObject([{ entity: 'task', id: task.id, title: 'Keller', context: 'Haus', count: 1, shopping: false }]);
    expect((await trash(ben))[0]!.expires_at).toBe('2026-12-21T08:00:01.000Z');
    expect(await restore(ben, 'task', task.id)).toBe(204);
    await phone.sync();
    expect(phone.tasks().map((t) => t.title).sort()).toEqual(['Keller', 'Regal']);
    expect(phone.storage.all('comment')).toHaveLength(1);
    expect(phone.storage.all<Reminder>('reminder')).toMatchObject([{ id: task.id, items: [], repeat_min: 30 }]);
    expect((await ben.req('GET', `/tasks/${task.id}/history`)).body.entries[0]).toMatchObject({ kind: 'restored', text: 'ben hat die Aufgabe wiederhergestellt' });
    const fresh = await anna.device('fresh');
    await fresh.sync();
    expect(fresh.task(sub.id)?.parent_id).toBe(task.id);

    expect(await trash(anna)).toMatchObject([{ id: early.id, context: 'Keller', count: 0 }]);
    expect(await restore(anna, 'task', early.id)).toBe(204);
    expect(await trash(anna)).toEqual([]);
    expect(await restore(anna, 'task', early.id)).toBe(404);
  });

  it('is not undone by a deletion made before, nor does a synced change restore anything', async () => {
    const { anna } = await setup();
    const task = await create(anna, { title: 'Hin und her' });
    const [a, b] = [await anna.device('a'), await anna.device('b')];
    await a.sync();
    await b.sync();
    await b.client.remove('task', task.id); // offline
    server.advance(1000);
    await a.client.remove('task', task.id);
    await a.sync();
    server.advance(1000);
    const sync = await anna.req('POST', '/sync', { cursor: null, changes: [{ op_id: uuid(), entity: 'task', id: task.id, hlc: server.ctx.engine.clock.now(), fields: { deleted_at: null, title: 'Zombie' } }] });
    expect(sync.body.results[0]).toMatchObject({ status: 'rejected', reason: 'deleted' });
    expect(await restore(anna, 'task', task.id)).toBe(204);
    await b.sync();
    await a.sync();
    expect(a.task(task.id)?.title).toBe('Hin und her');
    expect(b.task(task.id)?.title).toBe('Hin und her');
    await a.client.remove('task', task.id);
    await a.sync();
    expect((await anna.req('GET', `/tasks/${task.id}`)).body.deleted_at).not.toBeNull();
  });

  it('only for those who could delete it', async () => {
    const { anna, ben } = await setup();
    const task = await create(anna, { title: 'Privat', assignee_id: ben.id });
    const topic = await project(anna, { name: 'Haus', shared: true, member_ids: [ben.id] });
    await anna.req('DELETE', `/tasks/${task.id}`);
    await anna.req('DELETE', `/topics/${topic.id}`);
    expect(await trash(ben)).toEqual([]);
    expect(await restore(ben, 'task', task.id)).toBe(404);
    expect(await restore(ben, 'topic', topic.id)).toBe(404);
    expect(await restore(anna, 'topic', uuid())).toBe(404);
    const key = (await anna.req('POST', '/me/keys', { name: 'HA', password: anna.password })).body;
    if (key.token) expect((await server.request('GET', '/trash', key.token)).status).toBe(403);
  });

  it('puts the tasks of a project back into it, except those moved on meanwhile', async () => {
    const { anna, ben } = await setup();
    const topic = await project(anna, { name: 'Umzug', shared: true, member_ids: [ben.id] });
    const other = await project(anna, { name: 'Haus' });
    const mine = await create(anna, { title: 'Kisten', topic_id: topic.id });
    const sub = await create(ben, { title: 'Klebeband', parent_id: mine.id });
    const bens = await create(ben, { title: 'Transporter', topic_id: topic.id });
    const moved = await create(anna, { title: 'Lampe', topic_id: topic.id });
    const phone = await ben.device('phone');
    await phone.sync();
    await anna.req('DELETE', `/topics/${topic.id}`);
    await anna.req('PATCH', `/tasks/${moved.id}`, { topic_id: other.id });
    await phone.sync();
    expect(phone.tasks().map((t) => t.title)).toEqual(['Transporter']);

    expect(await trash(anna)).toMatchObject([{ entity: 'topic', title: 'Umzug', count: 2, shopping: false }]);
    expect(await restore(anna, 'topic', topic.id)).toBe(204);
    await phone.sync();
    expect(phone.topics().map((t) => t.name)).toEqual(['Umzug']);
    expect(phone.tasks().map((t) => t.title).sort()).toEqual(['Kisten', 'Klebeband', 'Transporter']);
    for (const id of [mine.id, sub.id, bens.id]) expect(phone.task(id)?.topic_id).toBe(topic.id);
    expect((await anna.req('GET', `/tasks/${moved.id}`)).body.topic_id).toBe(other.id);
  });

  it('shows a deleted shopping list as one entry and leaves out what was bought', async () => {
    const { anna } = await setup();
    const list = await project(anna, { name: 'Einkauf', shopping: true });
    const milk = await create(anna, { title: 'Milch', topic_id: list.id });
    const bread = await create(anna, { title: 'Brot', topic_id: list.id });
    const eggs = await create(anna, { title: 'Eier', topic_id: list.id });
    await anna.req('PATCH', `/tasks/${bread.id}`, { status: 'done' });
    await anna.req('DELETE', `/tasks/${bread.id}`);
    await anna.req('DELETE', `/tasks/${eggs.id}`);
    server.advance(1000);
    await anna.req('DELETE', `/topics/${list.id}`);
    expect(await trash(anna)).toMatchObject([{ entity: 'topic', count: 1, shopping: true }, { entity: 'task', title: 'Eier' }]);
    expect(await restore(anna, 'task', milk.id)).toBe(404);

    // A single item without its list goes to the Inbox.
    expect(await restore(anna, 'task', eggs.id)).toBe(204);
    expect((await anna.req('GET', `/tasks/${eggs.id}`)).body).toMatchObject({ topic_id: null, deleted_at: null });
    expect(await restore(anna, 'topic', list.id)).toBe(204);
    expect((await anna.req('GET', `/tasks/${milk.id}`)).body).toMatchObject({ topic_id: list.id, deleted_at: null });
    expect((await anna.req('GET', `/tasks/${bread.id}`)).body.deleted_at).not.toBeNull();
  });

  it('a task whose project is gone comes back to whoever restores it', async () => {
    const { anna, ben } = await setup();
    const topic = await project(anna, { name: 'Haus', shared: true, member_ids: [ben.id] });
    const task = await create(anna, { title: 'Dach', topic_id: topic.id });
    await anna.req('DELETE', `/tasks/${task.id}`);
    server.advance(1000);
    await anna.req('DELETE', `/topics/${topic.id}`);
    expect(await restore(ben, 'task', task.id)).toBe(204);
    expect((await ben.req('GET', `/tasks/${task.id}`)).body).toMatchObject({ topic_id: null, creator_id: ben.id });
    expect((await anna.req('GET', `/tasks/${task.id}`)).status).toBe(404);
  });

  it('ends with the purge and with "Alles löschen"', async () => {
    const { anna } = await setup();
    const old = await create(anna, { title: 'Alt' });
    await anna.req('DELETE', `/tasks/${old.id}`);
    server.advance(31 * 24 * HOUR);
    purgeTombstones(server.ctx.db, server.time, 30);
    expect(await trash(anna)).toEqual([]);
    expect(await restore(anna, 'task', old.id)).toBe(404);
    const task = await create(anna, { title: 'Neu' });
    const res = await anna.req('POST', '/wipe', { password: anna.password });
    expect(res.status).toBe(200);
    expect(await trash(anna)).toEqual([]);
    expect(await restore(anna, 'task', task.id)).toBe(404);
  });

  it('tells whoever has to do it, unless they never heard of the deletion', async () => {
    const { anna, ben } = await setup();
    await ben.enablePush();
    const task = await create(anna, { title: 'Müll', assignee_id: ben.id });
    const messages = async () => {
      server.advance(60_000);
      await server.ctx.notifier.tick();
      return server.push.take().filter((p) => p.message.type !== 'dismiss').map((p) => p.message.body);
    };
    await messages();
    await anna.req('DELETE', `/tasks/${task.id}`);
    await restore(anna, 'task', task.id);
    expect(await messages()).toEqual([]);
    await anna.req('DELETE', `/tasks/${task.id}`);
    expect(await messages()).toEqual(['anna hat die Aufgabe gelöscht.']);
    await restore(anna, 'task', task.id);
    expect(await messages()).toEqual(['anna hat die Aufgabe wiederhergestellt.']);
  });
});

describe('templates (D-217)', () => {
  const input = (fields: Partial<TemplateInput> = {}): TemplateInput => ({
    name: 'Urlaub packen',
    shared: false,
    topic_id: null,
    items: [{ title: 'Koffer', description: null, day: 0, due_time: null, location: null, priority: 2, label_ids: [], assignee_id: null, subtasks: [{ title: 'Zahnbürste', description: null, day: null }] }],
    ...fields,
  });

  it('are private until shared, and only the owner changes them', async () => {
    const { anna, ben } = await setup();
    const id = uuid();
    const saved = await anna.req('PUT', `/templates/${id}`, input());
    expect(saved.status).toBe(200);
    expectValid('Template', saved.body);
    expect(saved.body).toMatchObject({ id, owner_id: anna.id, items: input().items });
    expect((await ben.req('GET', '/templates')).body).toEqual([]);

    await anna.req('PUT', `/templates/${id}`, input({ shared: true, name: ' Packen ' }));
    expect((await ben.req('GET', '/templates')).body).toMatchObject([{ id, name: 'Packen', shared: true }]);
    expect((await ben.req('PUT', `/templates/${id}`, input({ name: 'Meins' }))).status).toBe(404);
    expect((await ben.req('DELETE', `/templates/${id}`)).status).toBe(404);
    expect((await anna.req('DELETE', `/templates/${id}`)).status).toBe(204);
    expect((await anna.req('GET', '/templates')).body).toEqual([]);
  });

  it('do not name a project the reader cannot see, and refuse broken input', async () => {
    const { anna, ben } = await setup();
    const topic = await project(anna, { name: 'Geheim' });
    const id = uuid();
    expect((await anna.req('PUT', `/templates/${id}`, input({ shared: true, topic_id: topic.id }))).body.topic_id).toBe(topic.id);
    expect((await ben.req('GET', '/templates')).body[0].topic_id).toBeNull();
    expect((await ben.req('PUT', `/templates/${uuid()}`, input({ topic_id: topic.id }))).body.topic_id).toBeNull();
    for (const bad of [input({ name: '  ' }), input({ items: [] }), { ...input(), extra: 1 }]) {
      expect((await anna.req('PUT', `/templates/${uuid()}`, bad)).status).toBe(400);
    }
  });
});

describe('reminders until done (D-218)', () => {
  async function pill(repeat_min: number | null) {
    const s = await setup();
    await s.anna.enablePush();
    const task = await create(s.anna, { title: 'Tablette', due_date: '2026-11-21', due_time: '10:00' });
    const phone = await s.anna.device('phone');
    await phone.sync();
    await phone.client.create('reminder', { id: task.id, items: [{ offset_min: 30 }, { offset_min: 0 }], repeat_min, seq: 0 });
    await phone.sync();
    return { ...s, task, phone };
  }
  /** Ticks every minute until `iso`; "HH:MM" (UTC) of every reminder, "+" for a repeat. */
  async function until(iso: string): Promise<string[]> {
    const out: string[] = [];
    while (server.time < Date.parse(iso)) {
      server.advance(60_000);
      await server.ctx.notifier.tick();
      for (const p of server.push.take()) if (p.message.type === 'reminder') out.push(new Date(p.message.timestamp).toISOString().slice(11, 16) + (p.message.repeat ? '+' : ''));
    }
    return out;
  }

  it('comes again after the last reminder until the task is done', async () => {
    const { anna, task } = await pill(15);
    expect(START).toBe(Date.parse('2026-11-21T08:00:00Z'));
    expect(await until('2026-11-21T09:32:00Z')).toEqual(['08:30', '09:00', '09:15+', '09:30+']);
    await anna.req('PATCH', `/tasks/${task.id}`, { status: 'done' });
    expect(await until('2026-11-21T11:00:00Z')).toEqual([]);
  });

  it('uses the tag of the reminder it repeats, pauses while snoozed and stops after 12 hours', async () => {
    const { anna, task } = await pill(60);
    const tag = `reminder:${task.id}:${Date.parse('2026-11-21T09:00:00Z')}`;
    server.time = Date.parse('2026-11-21T09:00:00Z');
    await server.ctx.notifier.tick();
    server.time = Date.parse('2026-11-21T10:00:00Z');
    await server.ctx.notifier.tick();
    expect(server.push.take().map((p) => p.message.tag).slice(-2)).toEqual([tag, tag]);
    expect((await anna.req('POST', '/push/snooze', { task_id: task.id, tag, minutes: 90 })).status).toBe(204);
    expect(await until('2026-11-21T11:29:00Z')).toEqual([]);
    expect(await until('2026-11-21T12:30:00Z')).toEqual(['11:30', '12:00+']);
    const rest = await until('2026-11-22T02:00:00Z');
    expect(rest.at(-1)).toBe('21:00+');
  });

  it('sends one of several missed repeats, once without the setting, and refuses odd values', async () => {
    const { anna, phone, task } = await pill(10);
    server.time = Date.parse('2026-11-21T09:05:00Z');
    await server.ctx.notifier.tick();
    server.push.take();
    server.time = Date.parse('2026-11-21T09:34:00Z');
    await server.ctx.notifier.tick();
    expect(server.push.take().map((p) => new Date(p.message.timestamp).toISOString().slice(11, 16))).toEqual(['09:30']);
    await phone.client.update('reminder', task.id, { repeat_min: null });
    await phone.sync();
    expect(await until('2026-11-21T10:30:00Z')).toEqual([]);
    await phone.client.update('reminder', task.id, { repeat_min: 1 });
    await phone.sync();
    expect(phone.lastResponse!.results[0]).toMatchObject({ status: 'rejected', reason: 'invalid' });
    expect(server.ctx.db.prepare('SELECT repeat_min FROM task_reminders').get()).toEqual({ repeat_min: null });
    expect((await anna.req('GET', '/health')).status).toBe(200);
  });

  it('passes on to the next task of a series', async () => {
    const { anna, phone } = await pill(null);
    const daily = await create(anna, { title: 'Täglich', due_date: '2026-11-21', recurrence: 'FREQ=DAILY' });
    await phone.sync();
    await phone.client.create('reminder', { id: daily.id, items: null, repeat_min: 30, seq: 0 });
    await phone.sync();
    const next = await phone.complete(daily.id);
    await phone.sync();
    expect(phone.storage.all<Reminder>('reminder').find((r) => r.id === next!.id)).toMatchObject({ repeat_min: 30 });
  });
});
