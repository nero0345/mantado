// Who sees what, who may change what (concept: "Rechte und Sichtbarkeit").
import { afterEach, describe, expect, it } from 'vitest';
import { buildInbox, type Task } from '@family-tasks/shared';
import { familySetup, type TestServer, type TestUser } from './helpers.ts';

let server: TestServer;
afterEach(async () => server?.close());

async function setup() {
  const s = await familySetup();
  server = s.server;
  const cleo = await s.server.addUser('cleo');
  return { ...s, cleo };
}

async function createTopic(user: TestUser, body: Record<string, unknown>) {
  const res = await user.req('POST', '/topics', body);
  expect(res.status).toBe(201);
  return res.body;
}

async function createTask(user: TestUser, body: Record<string, unknown>) {
  const res = await user.req('POST', '/tasks', body);
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body as Task;
}

describe('private topics', () => {
  it('are visible only to their owner', async () => {
    const { anna, ben } = await setup();
    const topic = await createTopic(anna, { name: 'Geschenke' });
    const task = await createTask(anna, { title: 'Geschenk für Ben', topic_id: topic.id });

    expect((await ben.req('GET', `/topics/${topic.id}`)).status).toBe(404);
    expect((await ben.req('GET', `/tasks/${task.id}`)).status).toBe(404);
    expect((await ben.req('GET', '/topics')).body).toEqual([]);
    expect((await ben.req('GET', '/tasks')).body).toEqual([]);

    const benDevice = await ben.device('ben');
    await benDevice.sync();
    expect(benDevice.topics()).toEqual([]);
    expect(benDevice.tasks()).toEqual([]);
  });

  it('cannot be written to by others, neither via REST nor via sync', async () => {
    const { anna, ben } = await setup();
    const topic = await createTopic(anna, { name: 'Anna privat' });
    expect((await ben.req('POST', '/tasks', { title: 'Eindringling', topic_id: topic.id })).status).toBe(403);
    expect((await ben.req('PATCH', `/topics/${topic.id}`, { name: 'Gekapert' })).status).toBe(404);

    const benDevice = await ben.device('ben');
    const sneaky = await benDevice.createTask({ title: 'Über Sync', topic_id: topic.id });
    await benDevice.sync();
    expect(benDevice.lastResponse!.results[0]).toMatchObject({ status: 'rejected', reason: 'forbidden' });
    expect(benDevice.task(sneaky.id)).toBeUndefined();
    expect((await anna.req('GET', '/tasks')).body).toEqual([]);
  });

  it('inbox tasks belong to their creator', async () => {
    const { anna, ben } = await setup();
    const task = await createTask(anna, { title: 'Gedanke' });
    expect((await ben.req('GET', `/tasks/${task.id}`)).status).toBe(404);
    expect((await ben.req('PATCH', `/tasks/${task.id}`, { title: 'x' })).status).toBe(404);
    expect((await ben.req('DELETE', `/tasks/${task.id}`)).status).toBe(404);
  });
});

describe('shared topics', () => {
  it('are visible to and editable by all members, but not by others', async () => {
    const { anna, ben, cleo } = await setup();
    const topic = await createTopic(anna, { name: 'Haushalt', shared: true, member_ids: [ben.id] });
    const task = await createTask(anna, { title: 'Müll rausbringen', topic_id: topic.id });

    expect((await ben.req('GET', `/topics/${topic.id}`)).body).toMatchObject({ access: 'member' });
    const patched = await ben.req('PATCH', `/tasks/${task.id}`, { title: 'Müll + Papier rausbringen', priority: 2 });
    expect(patched.status).toBe(200);
    expect(patched.body.access).toBe('full');
    const own = await createTask(ben, { title: 'Ben legt an', topic_id: topic.id });
    expect((await anna.req('GET', `/tasks/${own.id}`)).status).toBe(200);

    expect((await cleo.req('GET', `/topics/${topic.id}`)).status).toBe(404);
    expect((await cleo.req('GET', `/tasks/${task.id}`)).status).toBe(404);
  });

  it('sharing, membership and deletion are reserved to the owner, renaming is not', async () => {
    const { anna, ben, cleo } = await setup();
    const topic = await createTopic(anna, { name: 'Urlaub', shared: true, member_ids: [ben.id] });
    expect((await ben.req('PATCH', `/topics/${topic.id}`, { member_ids: [ben.id, cleo.id] })).status).toBe(403);
    expect((await ben.req('PATCH', `/topics/${topic.id}`, { shared: false })).status).toBe(403);
    expect((await ben.req('DELETE', `/topics/${topic.id}`)).status).toBe(403);
    expect((await ben.req('PATCH', `/topics/${topic.id}`, { name: 'Urlaub 2027' })).status).toBe(200);

    // A sync change mixing allowed and forbidden fields is applied partially.
    const benDevice = await ben.device('ben');
    await benDevice.sync();
    await benDevice.client.update('topic', topic.id, { color: '#aa3355', member_ids: [] });
    await benDevice.sync();
    expect(benDevice.lastResponse!.results[0]).toMatchObject({ status: 'partial', rejected_fields: ['member_ids'] });
    expect(benDevice.topics()[0]).toMatchObject({ color: '#aa3355', member_ids: [ben.id] });
  });

  it('removing a member takes away access to the topic and its tasks', async () => {
    const { anna, ben } = await setup();
    const topic = await createTopic(anna, { name: 'Projekt', shared: true, member_ids: [ben.id] });
    const task = await createTask(anna, { title: 'Planen', topic_id: topic.id });
    expect((await ben.req('GET', `/tasks/${task.id}`)).status).toBe(200);
    await anna.req('PATCH', `/topics/${topic.id}`, { member_ids: [] });
    expect((await ben.req('GET', `/tasks/${task.id}`)).status).toBe(404);
    expect((await ben.req('POST', '/tasks', { title: 'Zu spät', topic_id: topic.id })).status).toBe(403);
  });

  it('deleting a topic moves its tasks to their creators’ Inbox', async () => {
    const { anna, ben, cleo } = await setup();
    const topic = await createTopic(anna, { name: 'Alt', shared: true, member_ids: [ben.id, cleo.id] });
    const bens = await createTask(ben, { title: 'Von Ben', topic_id: topic.id });
    const bensSub = await createTask(anna, { title: 'Annas Unteraufgabe', parent_id: bens.id });
    const annas = await createTask(anna, { title: 'Von Anna, für Cleo', topic_id: topic.id, assignee_id: cleo.id });
    expect((await anna.req('DELETE', `/topics/${topic.id}`)).status).toBe(204);

    // Ben keeps his task with all subtasks, now in his Inbox.
    const benTasks = (await ben.req('GET', '/tasks')).body as Task[];
    expect(benTasks.map((t) => t.id).sort()).toEqual([bens.id, bensSub.id].sort());
    expect(benTasks.every((t) => t.topic_id === null && t.deleted_at === null && t.access === 'full')).toBe(true);
    expect(buildInbox(benTasks, new Set(), ben.id).map((t) => t.id)).toEqual([bens.id]);

    // Anna sees only her own one; Cleo keeps it as assignee, in her Inbox.
    expect(((await anna.req('GET', '/tasks')).body as Task[]).map((t) => t.id)).toEqual([annas.id]);
    expect((await anna.req('GET', `/tasks/${bens.id}`)).status).toBe(404);
    const cleoTasks = (await cleo.req('GET', '/tasks')).body as Task[];
    expect(cleoTasks).toMatchObject([{ id: annas.id, access: 'assignee', topic_id: null }]);
    expect(buildInbox(cleoTasks, new Set(), cleo.id).map((t) => t.id)).toEqual([annas.id]);

    // A task created in the deleted topic (e.g. offline) lands in the Inbox; moving into it is refused.
    const late = await createTask(ben, { title: 'Zu spät', topic_id: topic.id });
    expect(late.topic_id).toBeNull();
    expect((await anna.req('PATCH', `/tasks/${annas.id}`, { topic_id: topic.id })).status).toBe(403);
    expect((await cleo.req('POST', '/tasks', { title: 'Nie Mitglied', topic_id: crypto.randomUUID() })).status).toBe(403);
  });

  it('deleting a shopping list deletes its items for every member (D-149)', async () => {
    const { anna, ben, cleo } = await setup();
    const list = await createTopic(anna, { name: 'Einkauf', shared: true, member_ids: [ben.id], shopping: true });
    const milk = await createTask(ben, { title: 'Milch', topic_id: list.id });
    const bread = await createTask(anna, { title: 'Brot', topic_id: list.id, assignee_id: cleo.id });
    const done = await createTask(anna, { title: 'Eier', topic_id: list.id });
    await anna.req('PATCH', `/tasks/${done.id}`, { status: 'done' });
    const benDevice = await ben.device('ben');
    await benDevice.sync();
    expect(benDevice.tasks().map((t) => t.title).sort()).toEqual(['Brot', 'Eier', 'Milch']);

    expect((await anna.req('DELETE', `/topics/${list.id}`)).status).toBe(204);

    // Nobody keeps an item, not the creator, not the assignee.
    for (const user of [anna, ben, cleo]) expect((await user.req('GET', '/tasks')).body).toEqual([]);
    expect((await ben.req('GET', `/tasks/${milk.id}`)).body).toMatchObject({ topic_id: list.id, deleted_at: expect.any(String) });
    expect((await cleo.req('GET', `/tasks/${bread.id}`)).body).toMatchObject({ deleted_at: expect.any(String) });
    // A member's device drops them at the next sync.
    await benDevice.sync();
    expect(benDevice.tasks()).toEqual([]);
  });
});

describe('assignments', () => {
  async function delegated() {
    const s = await setup();
    const topic = await createTopic(s.anna, { name: 'Anna privat' });
    const other = await createTask(s.anna, { title: 'Nicht für Ben', topic_id: topic.id });
    const task = await createTask(s.anna, {
      title: 'Auto zur Werkstatt',
      topic_id: topic.id,
      assignee_id: s.ben.id,
      due_date: '2026-11-23',
      priority: 2,
    });
    const sub = await createTask(s.anna, { title: 'Termin vereinbaren', parent_id: task.id });
    return { ...s, topic, other, task, sub };
  }

  it('the assignee sees the task and its subtasks, but not the topic or other tasks', async () => {
    const { ben, topic, other, task, sub } = await delegated();
    const device = await ben.device('ben');
    await device.sync();
    expect(device.topics()).toEqual([]);
    expect(device.task(other.id)).toBeUndefined();
    expect(device.task(task.id)).toMatchObject({ access: 'assignee', creator_id: expect.any(String) });
    expect(device.task(sub.id)).toMatchObject({ access: 'full' });
    expect((await ben.req('GET', `/topics/${topic.id}`)).status).toBe(404);

    // Lands in the assignee's Inbox (concept: rule 2).
    const inbox = buildInbox(device.tasks(), new Set(device.topics().map((t) => t.id)), ben.id);
    expect(inbox.map((t) => t.id)).toEqual([task.id]);
  });

  it('the assignee may change status, date, time and subtasks', async () => {
    const { anna, ben, task, sub } = await delegated();
    expect((await ben.req('PATCH', `/tasks/${task.id}`, { status: 'in_progress' })).status).toBe(200);
    expect((await ben.req('PATCH', `/tasks/${task.id}`, { due_date: '2026-11-24', due_time: '09:30' })).status).toBe(200);
    expect((await ben.req('PATCH', `/tasks/${sub.id}`, { status: 'done', title: 'Termin steht' })).status).toBe(200);
    const added = await createTask(ben, { title: 'Reifen prüfen lassen', parent_id: task.id });
    expect((await ben.req('DELETE', `/tasks/${added.id}`)).status).toBe(204);

    const seen = (await anna.req('GET', `/tasks/${task.id}`)).body;
    expect(seen).toMatchObject({ status: 'in_progress', due_date: '2026-11-24', due_time: '09:30', postpone_count: 1 });
  });

  it('only the creator may change the title, delete, reassign or move the task', async () => {
    const { anna, ben, cleo, task } = await delegated();
    for (const body of [{ title: 'Umbenannt' }, { assignee_id: cleo.id }, { assignee_id: null }, { topic_id: null }, { priority: 0 }]) {
      const res = await ben.req('PATCH', `/tasks/${task.id}`, body);
      expect(res.status, JSON.stringify(body)).toBe(403);
    }
    expect((await ben.req('DELETE', `/tasks/${task.id}`)).status).toBe(403);
    expect((await anna.req('GET', `/tasks/${task.id}`)).body).toMatchObject({ title: 'Auto zur Werkstatt', assignee_id: ben.id });
  });

  it('a mixed change from the assignee is applied for allowed fields only', async () => {
    const { anna, ben, task } = await delegated();
    const device = await ben.device('ben');
    await device.sync();
    await device.client.update('task', task.id, { title: 'Hack', status: 'done', done_at: '2026-11-21T09:00:00.000Z' });
    await device.sync();
    expect(device.lastResponse!.results[0]).toMatchObject({ status: 'partial', rejected_fields: ['title'] });
    expect(device.task(task.id)).toMatchObject({ title: 'Auto zur Werkstatt', status: 'done' });

    // The creator sees when the task was completed (concept: rule 4).
    expect((await anna.req('GET', `/tasks/${task.id}`)).body).toMatchObject({
      status: 'done',
      done_at: '2026-11-21T09:00:00.000Z',
    });
  });

  it('assigning to a non-existent or disabled user is refused', async () => {
    const { anna, cleo, task } = await delegated();
    expect((await anna.req('PATCH', `/tasks/${task.id}`, { assignee_id: crypto.randomUUID() })).status).toBe(403);
    await anna.req('PATCH', `/users/${cleo.id}`, { disabled: true });
    expect((await anna.req('PATCH', `/tasks/${task.id}`, { assignee_id: cleo.id })).status).toBe(403);
  });

  it('subtasks cannot be assigned and are one level deep only', async () => {
    const { anna, ben, task, sub } = await delegated();
    expect((await anna.req('POST', '/tasks', { title: 'x', parent_id: task.id, assignee_id: ben.id })).status).toBe(400);
    expect((await anna.req('POST', '/tasks', { title: 'Enkel', parent_id: sub.id })).status).toBe(400);
  });

  it('a task can only be moved into the Inbox by its creator', async () => {
    const { anna, ben } = await setup();
    const topic = await createTopic(anna, { name: 'Gemeinsam', shared: true, member_ids: [ben.id] });
    const task = await createTask(anna, { title: 'Von Anna', topic_id: topic.id });
    expect((await ben.req('PATCH', `/tasks/${task.id}`, { topic_id: null })).status).toBe(403);
    expect((await anna.req('PATCH', `/tasks/${task.id}`, { topic_id: null })).status).toBe(200);
    expect((await ben.req('GET', `/tasks/${task.id}`)).status).toBe(404);
  });
});

describe('labels', () => {
  it('are shared by all users', async () => {
    const { anna, ben } = await setup();
    const label = (await anna.req('POST', '/labels', { name: 'Dringend', color: '#cc3300' })).body;
    expect((await ben.req('GET', '/labels')).body.map((l: { name: string }) => l.name)).toEqual(['Dringend']);
    expect((await ben.req('PATCH', `/labels/${label.id}`, { name: 'Eilig' })).status).toBe(200);
    const task = await createTask(ben, { title: 'Mit Label', label_ids: [label.id, crypto.randomUUID()] });
    expect(task.label_ids).toEqual([label.id]); // unknown label ids are dropped
  });
});

describe('shopping lists (D-124)', () => {
  it('are a topic setting every member may switch', async () => {
    const { anna, ben, cleo } = await setup();
    const topic = await createTopic(anna, { name: 'Einkauf', shared: true, member_ids: [ben.id], shopping: true });
    expect(topic.shopping).toBe(true);
    expect((await createTopic(anna, { name: 'Normal' })).shopping).toBe(false);

    const res = await ben.req('PATCH', `/topics/${topic.id}`, { shopping: false });
    expect(res.status).toBe(200);
    expect(res.body.shopping).toBe(false);
    expect((await cleo.req('PATCH', `/topics/${topic.id}`, { shopping: true })).status).toBe(404);

    const annaDevice = await anna.device('anna');
    await annaDevice.sync();
    expect(annaDevice.topics().find((t) => t.id === topic.id)?.shopping).toBe(false);
  });

  it('remember departments that every member may change (D-157)', async () => {
    const { anna, ben } = await setup();
    const topic = await createTopic(anna, { name: 'Einkauf', shared: true, member_ids: [ben.id], shopping: true });
    expect(topic.shopping_sections).toEqual({});

    const res = await ben.req('PATCH', `/topics/${topic.id}`, { shopping_sections: { hafermilch: 'dairy' } });
    expect(res.status).toBe(200);
    expect(res.body.shopping_sections).toEqual({ hafermilch: 'dairy' });
    expect((await ben.req('PATCH', `/topics/${topic.id}`, { shopping_sections: { milch: 'Not A Section!' } })).status).toBe(400);

    const annaDevice = await anna.device('anna');
    await annaDevice.sync();
    expect(annaDevice.topics().find((t) => t.id === topic.id)?.shopping_sections).toEqual({ hafermilch: 'dairy' });
  });

  it('let every member turn off sorting by department (D-159)', async () => {
    const { anna, ben } = await setup();
    const topic = await createTopic(anna, { name: 'Baumarkt', shared: true, member_ids: [ben.id], shopping: true });
    expect(topic.shopping_sorted).toBe(true);

    const res = await ben.req('PATCH', `/topics/${topic.id}`, { shopping_sorted: false });
    expect(res.status).toBe(200);
    expect(res.body.shopping_sorted).toBe(false);
    expect((await ben.req('PATCH', `/topics/${topic.id}`, { shopping_sorted: 'no' })).status).toBe(400);

    const annaDevice = await anna.device('anna');
    await annaDevice.sync();
    expect(annaDevice.topics().find((t) => t.id === topic.id)?.shopping_sorted).toBe(false);
  });
});
