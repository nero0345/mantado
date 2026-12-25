// Taking turns (D-208), leaving out a date (D-209), known items (D-210) and the archive (D-211).
// START is 2026-11-21 (Saturday), Europe/Berlin.
import { afterEach, describe, expect, it } from 'vitest';
import { followUpId, type Reminder, type Task, type Topic } from '@family-tasks/shared';
import { expectValid, familySetup, type TestServer } from './helpers.ts';

let server: TestServer;
afterEach(async () => server?.close());

async function setup() {
  const s = await familySetup();
  server = s.server;
  const topic = (await s.anna.req('POST', '/topics', { name: 'Haushalt', shared: true, member_ids: [s.ben.id] })).body as Topic;
  return { ...s, topic };
}

/** Runs the dispatcher at a time; "title: text" of everything pushed. */
async function tickAt(iso: string): Promise<string[]> {
  server.time = Date.parse(iso);
  await server.ctx.notifier.tick();
  return server.push.take().map((p) => `${p.message.title}: ${p.message.body}`);
}

describe('taking turns (D-208)', () => {
  it('gives the next task to the next person, who is told', async () => {
    const { anna, ben, topic } = await setup();
    const carl = await server.addUser('carl');
    await ben.enablePush();
    const task = (
      await anna.req('POST', '/tasks', {
        title: 'Müll', topic_id: topic.id, due_date: '2026-11-21', recurrence: 'FREQ=WEEKLY;BYDAY=SA', assignee_id: anna.id, rotation_ids: [anna.id, ben.id, carl.id],
      })
    ).body as Task;
    expectValid('Task', task);
    expect(task.rotation_ids).toEqual([anna.id, ben.id, carl.id]);

    await anna.req('PATCH', `/tasks/${task.id}`, { status: 'done' });
    const second = (await ben.req('GET', `/tasks/${followUpId(task.id)}`)).body as Task;
    expect(second).toMatchObject({ assignee_id: ben.id, due_date: '2026-11-28', rotation_ids: [anna.id, ben.id, carl.id] });
    expect(await tickAt('2026-11-21T09:00:00Z')).toEqual(['Müll: Du bist an der Reihe (fällig Sa., 28.11.).']);

    // Anna ticks it off for Ben: it still was Ben's turn. Carl's account is disabled, so Anna follows.
    await anna.req('PATCH', `/users/${carl.id}`, { disabled: true });
    await anna.req('PATCH', `/tasks/${second.id}`, { status: 'done' });
    const third = (await anna.req('GET', `/tasks/${followUpId(second.id)}`)).body as Task;
    expect(third.assignee_id).toBe(anna.id);
  });

  it('keeps the assignee without a rotation, stays silent, and is not for subtasks', async () => {
    const { anna, ben, topic } = await setup();
    const task = (
      await anna.req('POST', '/tasks', { title: 'Bad', topic_id: topic.id, due_date: '2026-11-21', recurrence: 'FREQ=DAILY', assignee_id: ben.id, rotation_ids: [anna.id] })
    ).body as Task;
    server.ctx.db.prepare('DELETE FROM notification_queue').run();
    await anna.req('PATCH', `/tasks/${task.id}`, { status: 'done' });
    expect((await ben.req('GET', `/tasks/${followUpId(task.id)}`)).body.assignee_id).toBe(ben.id);
    const kinds = server.ctx.db.prepare('SELECT task_id FROM notification_queue').all();
    expect(kinds).toEqual([{ task_id: task.id }]); // "done", nothing about the next one

    const sub = (await anna.req('POST', '/tasks', { title: 'Spiegel', parent_id: followUpId(task.id) })).body as Task;
    const phone = await anna.device('phone');
    await phone.sync();
    await phone.client.update('task', sub.id, { rotation_ids: [anna.id, ben.id] });
    await phone.sync();
    expect(phone.task(sub.id)!.rotation_ids).toEqual([]);
  });

  it('may only be changed with full access', async () => {
    const { anna, ben } = await setup();
    const task = (await anna.req('POST', '/tasks', { title: 'Privat', due_date: '2026-11-21', recurrence: 'FREQ=DAILY', assignee_id: ben.id })).body as Task;
    await ben.req('PATCH', `/tasks/${task.id}`, { rotation_ids: [ben.id, anna.id] });
    expect((await anna.req('GET', `/tasks/${task.id}`)).body.rotation_ids).toEqual([]);
  });
});

describe('leaving out a date (D-209)', () => {
  it('moves on without counting as postponed, moves the reminders of others, and shows in the history', async () => {
    const { anna, ben, topic } = await setup();
    const task = (await anna.req('POST', '/tasks', { title: 'Yoga', topic_id: topic.id, due_date: '2026-11-23', recurrence: 'FREQ=WEEKLY;BYDAY=MO', assignee_id: ben.id })).body as Task;
    const annas = await anna.device('phone');
    const bens = await ben.device('phone');
    await annas.sync();
    await bens.sync();
    await annas.client.create('reminder', { id: task.id, items: [{ at: '2026-11-22T18:00' }, { offset_min: 10 }], seq: 0 });
    await annas.sync();
    server.advance(1000);

    // Ben is a member here; what counts is that skip_count goes up together with the date.
    await bens.client.update('task', task.id, { due_date: '2026-11-30', skip_count: 1 });
    await bens.sync();
    expect(bens.task(task.id)).toMatchObject({ due_date: '2026-11-30', skip_count: 1, postpone_count: 0, status: 'open' });
    await annas.sync();
    expect(annas.storage.all<Reminder>('reminder')[0]!.items).toEqual([{ at: '2026-11-29T18:00' }, { offset_min: 10 }]);

    const texts = async () => ((await anna.req('GET', `/tasks/${task.id}/history`)).body.entries as { text: string }[]).map((e) => e.text);
    expect((await texts())[0]).toBe('ben hat einen Termin übersprungen, der nächste ist Mo., 30.11.');
    expectValid('TaskHistory', (await anna.req('GET', `/tasks/${task.id}/history`)).body);

    // "Rückgängig": nothing left of it.
    server.advance(1000);
    await bens.client.update('task', task.id, { due_date: '2026-11-23', skip_count: 0 });
    await bens.sync();
    expect(bens.task(task.id)).toMatchObject({ due_date: '2026-11-23', skip_count: 0, postpone_count: 0 });
    expect(await texts()).toEqual(['anna hat die Aufgabe angelegt']);

    // Without a series it is an ordinary later date.
    const single = (await anna.req('POST', '/tasks', { title: 'Einmal', due_date: '2026-11-23' })).body as Task;
    const moved = await anna.req('PATCH', `/tasks/${single.id}`, { due_date: '2026-11-24', skip_count: 1 });
    expect(moved.body.postpone_count).toBe(1);
  });

  it('is allowed to whoever only has the task assigned, and starts over with the next task', async () => {
    const { anna, ben } = await setup();
    const task = (await anna.req('POST', '/tasks', { title: 'Privat', due_date: '2026-11-21', recurrence: 'FREQ=DAILY', assignee_id: ben.id })).body as Task;
    const res = await ben.req('PATCH', `/tasks/${task.id}`, { due_date: '2026-11-22', skip_count: 1 });
    expect(res.body).toMatchObject({ due_date: '2026-11-22', skip_count: 1, postpone_count: 0 });
    await ben.req('PATCH', `/tasks/${task.id}`, { status: 'done' });
    expect((await ben.req('GET', `/tasks/${followUpId(task.id)}`)).body).toMatchObject({ skip_count: 0, due_date: '2026-11-23' });
  });
});

describe('known items of a shopping list (D-210)', () => {
  it('are kept by any member and limited', async () => {
    const { anna, ben, topic } = await setup();
    const res = await ben.req('PATCH', `/topics/${topic.id}`, { shopping_known: ['Milch', 'Brot'] });
    expect(res.status).toBe(200);
    const seen = (await anna.req('GET', '/topics')).body as Topic[];
    expectValid('Topic', seen[0]);
    expect(seen[0]!.shopping_known).toEqual(['Milch', 'Brot']);
    expect((await ben.req('PATCH', `/topics/${topic.id}`, { shopping_known: Array.from({ length: 301 }, (_, i) => `x${i}`) })).status).toBe(400);
    expect((await ben.req('PATCH', `/topics/${topic.id}`, { shopping_known: ['x'.repeat(101)] })).status).toBe(400);
  });
});

describe('archive (D-211)', () => {
  it('only the owner puts a project away; its members are not reminded, a lone assignee still is', async () => {
    const { anna, ben, topic } = await setup();
    const carl = await server.addUser('carl');
    for (const u of [ben, carl]) await u.enablePush();
    await ben.req('PATCH', `/topics/${topic.id}`, { archived: true });
    expect(((await anna.req('GET', '/topics')).body as Topic[])[0]!.archived).toBe(false);

    await anna.req('POST', '/tasks', { title: 'Für Ben', topic_id: topic.id, due_date: '2026-11-22', due_time: '10:00', assignee_id: ben.id });
    await anna.req('POST', '/tasks', { title: 'Für Carl', topic_id: topic.id, due_date: '2026-11-22', due_time: '10:00', assignee_id: carl.id });
    await tickAt('2026-11-21T09:00:00Z');
    await anna.req('PATCH', `/topics/${topic.id}`, { archived: true });
    await tickAt('2026-11-22T08:44:00Z');
    expect((await tickAt('2026-11-22T08:46:00Z')).map((m) => m.split(':')[0])).toEqual(['Für Carl']);
    await anna.req('PATCH', `/topics/${topic.id}`, { archived: false });
    // Still there for everyone who had it.
    expect((await ben.req('GET', '/tasks')).body).toHaveLength(2);
  });
});
