// Phase 2: reminders and change notifications, delivered through a simulated push service.
// START is 2026-11-21 08:00 UTC = 09:00 in Europe/Berlin (Saturday).
import { afterEach, describe, expect, it } from 'vitest';
import type { Reminder, Task } from '@family-tasks/shared';
import { loadVapidKeys } from '../src/notify/push.ts';
import { QUEUE_DELAY_MS } from '../src/notify/changes.ts';
import { START, expectValid, familySetup, type TestServer, type TestUser } from './helpers.ts';

let server: TestServer;
afterEach(async () => server?.close());

const MIN = 60_000;

async function setup() {
  const s = await familySetup();
  server = s.server;
  return s;
}

async function createTask(user: TestUser, body: Record<string, unknown>): Promise<Task> {
  const res = await user.req('POST', '/tasks', body);
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body as Task;
}

/** Advance the clock and run the dispatcher once; returns what was pushed. */
async function tickAt(s: TestServer, iso: string) {
  s.time = Date.parse(iso);
  await s.ctx.notifier.tick();
  return s.push.take();
}

describe('reminders', () => {
  it('reach my push devices at my default lead time, once', async () => {
    const { anna, ben } = await setup();
    const endpoint = await anna.enablePush();
    await ben.enablePush();
    const task = await createTask(anna, { title: 'Zahnarzt', due_date: '2026-11-21', due_time: '10:00', location: 'Praxis' });
    await anna.req('POST', '/tasks', { title: 'Ohne Zeit', due_date: '2026-11-21' });

    expect(await tickAt(server, '2026-11-21T08:00:00Z')).toEqual([]);
    const pushed = await tickAt(server, '2026-11-21T08:45:30Z'); // 09:45 local = 15 min before
    expect(pushed).toHaveLength(1);
    expect(pushed[0]).toMatchObject({
      endpoint,
      message: { type: 'reminder', title: 'Zahnarzt', body: 'Heute, 10:00 · Praxis', task_id: task.id, actions: true },
    });
    expect(pushed[0]!.message.tag).toBe(`reminder:${task.id}:${Date.parse('2026-11-21T08:45:00Z')}`);
    expect(await tickAt(server, '2026-11-21T08:46:00Z')).toEqual([]); // not again
  });

  it('are personal: each user sets their own, nobody sees the others’', async () => {
    const { anna, ben } = await setup();
    await anna.enablePush('https://push.example/anna');
    await ben.enablePush('https://push.example/ben');
    const topic = (await anna.req('POST', '/topics', { name: 'Familie', shared: true, member_ids: [ben.id] })).body;
    const task = await createTask(anna, { title: 'Elternabend', topic_id: topic.id, due_date: '2026-11-21', due_time: '18:00' });

    const benPhone = await ben.device('ben-phone');
    await benPhone.sync();
    await benPhone.client.create('reminder', { id: task.id, items: [{ offset_min: 60 }, { at: '2026-11-21T12:00' }], seq: 0 });
    await benPhone.sync();
    expect(benPhone.lastResponse!.results[0]!.status).toBe('applied');
    expect(benPhone.storage.records.get('reminder')?.get(task.id)).toMatchObject({ items: [{ offset_min: 60 }, { at: '2026-11-21T12:00' }] });

    const annaPhone = await anna.device('anna-phone');
    await annaPhone.sync();
    expect(annaPhone.storage.records.get('reminder')?.size ?? 0).toBe(0);
    for (const item of annaPhone.lastResponse!.items) expectValid('SyncItem', item);

    const noon = await tickAt(server, '2026-11-21T11:00:00Z'); // 12:00 local
    expect(noon.map((p) => p.endpoint)).toEqual(['https://push.example/ben']);
    const evening = await tickAt(server, '2026-11-21T16:00:00Z'); // 17:00 local: Ben 60 min before
    expect(evening.map((p) => p.endpoint)).toEqual(['https://push.example/ben']);
    const anna15 = await tickAt(server, '2026-11-21T16:45:00Z'); // 17:45 local: Anna's default
    expect(anna15.map((p) => p.endpoint)).toEqual(['https://push.example/anna']);
  });

  it('can only be set for visible tasks and survive concurrent edits by last writer', async () => {
    const { anna, ben } = await setup();
    const hidden = await createTask(anna, { title: 'Geheim', due_date: '2026-11-22' });
    const benPhone = await ben.device('ben-phone');
    await benPhone.client.create('reminder', { id: hidden.id, items: [], seq: 0 });
    await benPhone.sync();
    expect(benPhone.lastResponse!.results[0]).toMatchObject({ status: 'rejected', reason: 'not_found' });

    const phone = await anna.device('phone');
    const laptop = await anna.device('laptop');
    await phone.sync();
    await laptop.sync();
    phone.online = false;
    await phone.client.create('reminder', { id: hidden.id, items: [{ offset_min: 5 }], seq: 0 });
    server.advance(1000);
    await laptop.client.create('reminder', { id: hidden.id, items: [], seq: 0 });
    await laptop.sync();
    phone.online = true;
    await phone.sync();
    await laptop.sync();
    for (const d of [phone, laptop]) {
      expect((d.storage.records.get('reminder')?.get(hidden.id) as Reminder).items).toEqual([]);
    }
  });

  it('respect quiet hours and notification days of each device, and the all-day time', async () => {
    const { anna } = await setup();
    await anna.enablePush();
    await anna.req('PATCH', '/me', { allday_reminder_time: '06:30', allday_reminder_days_before: 0 });
    await createTask(anna, { title: 'Müll', due_date: '2026-11-22' }); // Sunday
    await createTask(anna, { title: 'Brötchen', due_date: '2026-11-23' }); // Monday
    const patched = await anna.req('PATCH', `/devices/${anna.deviceId}`, {
      quiet_start: '22:00',
      quiet_end: '07:00',
      notify_days: [1, 2, 3, 4, 5],
    });
    expect(patched.status).toBe(200);
    expectValid('Device', patched.body);

    await tickAt(server, '2026-11-22T05:00:00Z');
    expect(await tickAt(server, '2026-11-22T05:30:00Z')).toEqual([]); // Sunday: not a notify day
    await tickAt(server, '2026-11-23T05:00:00Z');
    expect(await tickAt(server, '2026-11-23T05:30:00Z')).toEqual([]); // Monday 06:30: quiet hours

    await anna.req('PATCH', `/devices/${anna.deviceId}`, { quiet_start: null, quiet_end: null });
    await createTask(anna, { title: 'Wäsche', due_date: '2026-11-24' });
    await tickAt(server, '2026-11-24T05:00:00Z');
    expect((await tickAt(server, '2026-11-24T05:30:00Z')).map((p) => p.message.title)).toEqual(['Wäsche']);
  });

  it('skip done tasks, devices without push or with notifications off, and stale ones after downtime', async () => {
    const { anna } = await setup();
    await anna.enablePush();
    const done = await createTask(anna, { title: 'Erledigt', due_date: '2026-11-21', due_time: '10:00' });
    await anna.req('PATCH', `/tasks/${done.id}`, { status: 'done' });
    await createTask(anna, { title: 'Verpasst', due_date: '2026-11-21', due_time: '09:30' }); // reminder 09:15 local

    await tickAt(server, '2026-11-21T08:00:00Z');
    expect(await tickAt(server, '2026-11-21T09:50:00Z')).toEqual([]); // server "down" > 30 min

    await createTask(anna, { title: 'Später', due_date: '2026-11-21', due_time: '12:00' });
    await anna.req('PATCH', `/devices/${anna.deviceId}`, { notifications_enabled: false });
    expect(await tickAt(server, '2026-11-21T10:45:00Z')).toEqual([]);
  });

  it('drop subscriptions the push service reports as gone', async () => {
    const { anna } = await setup();
    await anna.enablePush('https://push.example/gone');
    await createTask(anna, { title: 'Termin', due_date: '2026-11-21', due_time: '10:00' });
    await tickAt(server, '2026-11-21T08:45:00Z');
    const device = (await anna.req('GET', '/devices')).body.find((d: { current: boolean }) => d.current);
    expect(device.push_kind).toBeNull();
  });
});

describe('morning summary (D-164)', () => {
  it('comes once at the chosen time with today and the overdue, not on an empty day, not in quiet hours', async () => {
    const { anna, ben } = await setup();
    const endpoint = await anna.enablePush();
    await ben.enablePush();
    expect((await anna.req('GET', '/me')).body.daily_summary_time).toBeNull();
    const me = await anna.req('PATCH', '/me', { daily_summary_time: '07:30' });
    expectValid('Me', me.body);
    expect(me.body.daily_summary_time).toBe('07:30');
    expect((await anna.req('PATCH', '/me', { daily_summary_time: '7:30' })).status).toBe(400);
    await createTask(anna, { title: 'Müll', due_date: '2026-11-22' });
    await createTask(anna, { title: 'Arzt', due_date: '2026-11-22', due_time: '10:00' });
    await createTask(anna, { title: 'Steuer', due_date: '2026-11-20' });

    await tickAt(server, '2026-11-22T06:00:00Z');
    const pushed = await tickAt(server, '2026-11-22T06:30:10Z'); // 07:30 in Berlin
    expect(pushed).toHaveLength(1);
    expect(pushed[0]).toMatchObject({
      endpoint,
      message: { type: 'summary', tag: 'summary', title: 'Heute: 2 Aufgaben', body: '10:00 Arzt, Müll · 1 überfällig', actions: false },
    });
    expect(await tickAt(server, '2026-11-22T06:31:00Z')).toEqual([]);

    // Monday: quiet until 08:00 on this device, so nothing; Tuesday with nothing due: nothing either.
    await anna.req('PATCH', `/devices/${anna.deviceId}`, { quiet_start: '22:00', quiet_end: '08:00' });
    await tickAt(server, '2026-11-23T06:00:00Z');
    expect(await tickAt(server, '2026-11-23T06:30:10Z')).toEqual([]);
    await anna.req('PATCH', `/devices/${anna.deviceId}`, { quiet_start: null, quiet_end: null });
    for (const t of (await anna.req('GET', '/tasks')).body as Task[]) await anna.req('PATCH', `/tasks/${t.id}`, { status: 'done', done_at: '2026-11-23T07:00:00.000Z' });
    await tickAt(server, '2026-11-24T06:00:00Z');
    expect(await tickAt(server, '2026-11-24T06:30:10Z')).toEqual([]);
  });

  it('is not sent to the Android app, which plans it itself', async () => {
    const { anna } = await setup();
    await anna.req('PUT', `/devices/${anna.deviceId}/push`, { kind: 'poll' });
    await anna.req('PATCH', '/me', { daily_summary_time: '07:30' });
    await createTask(anna, { title: 'Müll', due_date: '2026-11-22' });
    await tickAt(server, '2026-11-22T06:00:00Z');
    await tickAt(server, '2026-11-22T06:30:10Z');
    expect((await anna.req('GET', '/push/messages')).body.messages).toEqual([]);
  });
});

describe('change notifications', () => {
  it('tell the person who has to do the task, never the actor and not whoever delegated it', async () => {
    const { anna, ben } = await setup();
    await anna.enablePush('https://push.example/anna');
    await ben.enablePush('https://push.example/ben');
    const topic = (await anna.req('POST', '/topics', { name: 'Auto', shared: true, member_ids: [ben.id] })).body;
    const task = await createTask(anna, { title: 'Auto zur Werkstatt', topic_id: topic.id, due_date: '2026-11-24', assignee_id: ben.id });

    expect(await tickAt(server, '2026-11-21T08:00:10Z')).toEqual([]); // still collecting
    const assigned = await tickAt(server, new Date(START + QUEUE_DELAY_MS).toISOString());
    expect(assigned).toHaveLength(1);
    expect(assigned[0]).toMatchObject({
      endpoint: 'https://push.example/ben',
      message: { type: 'task', tag: `task:${task.id}`, title: 'Auto zur Werkstatt', body: 'anna hat sie dir zugewiesen (fällig Di., 24.11.).' },
    });

    // Anna delegated it: she sees Ben's progress in the app, no message.
    await ben.req('PATCH', `/tasks/${task.id}`, { status: 'in_progress', due_date: '2026-11-25' });
    server.advance(QUEUE_DELAY_MS);
    expect(await tickAt(server, new Date(server.time).toISOString())).toEqual([]);

    // Ben hands it back: now it is Anna's to do again.
    await ben.req('PATCH', `/tasks/${task.id}`, { assignee_id: null });
    server.advance(QUEUE_DELAY_MS);
    const back = await tickAt(server, new Date(server.time).toISOString());
    expect(back.map((p) => [p.endpoint, p.message.body])).toEqual([['https://push.example/anna', 'ben hat sie dir zurückgegeben.']]);
  });

  it('combine a burst of edits into one message and name the most important change', async () => {
    const { anna, ben } = await setup();
    await ben.enablePush('https://push.example/ben');
    const task = await createTask(anna, { title: 'Steuer', due_date: '2026-11-21', assignee_id: ben.id });
    server.advance(QUEUE_DELAY_MS);
    await tickAt(server, new Date(server.time).toISOString()); // the assignment
    await anna.req('PATCH', `/tasks/${task.id}`, { status: 'in_progress' });
    server.advance(5000);
    await anna.req('PATCH', `/tasks/${task.id}`, { due_date: '2026-11-28' });
    server.advance(QUEUE_DELAY_MS);
    const pushed = await tickAt(server, new Date(server.time).toISOString());
    expect(pushed.map((p) => p.message.body)).toEqual(['anna hat sie auf Sa., 28.11. verschoben.']);
  });

  it('report ticked subtasks, deletions, and skip what the recipient handled or can no longer see', async () => {
    const { anna, ben } = await setup();
    await anna.enablePush('https://push.example/anna');
    await ben.enablePush('https://push.example/ben');
    const topic = (await anna.req('POST', '/topics', { name: 'Haus', shared: true, member_ids: [ben.id] })).body;
    const task = await createTask(anna, { title: 'Einkauf', topic_id: topic.id });
    const sub = await createTask(anna, { title: 'Milch', parent_id: task.id });
    await ben.req('PATCH', `/tasks/${sub.id}`, { status: 'done' });
    server.advance(QUEUE_DELAY_MS);
    expect((await tickAt(server, new Date(server.time).toISOString())).map((p) => p.message.body)).toEqual([
      'ben hat „Milch“ abgehakt.',
    ]);

    // Ben edits, but Anna looks at it herself before the message goes out: nothing to send.
    await ben.req('PATCH', `/tasks/${task.id}`, { title: 'Großeinkauf' });
    await anna.req('PATCH', `/tasks/${task.id}`, { priority: 2 });
    server.advance(QUEUE_DELAY_MS);
    // (Ben is neither creator nor assignee, so Anna's own change is no news for him.)
    expect(await tickAt(server, new Date(server.time).toISOString())).toEqual([]);

    // Assigned to Ben and unassigned again before the message went out: no stale message.
    const private_ = await createTask(anna, { title: 'Nur kurz', assignee_id: ben.id });
    await anna.req('PATCH', `/tasks/${private_.id}`, { assignee_id: null });
    server.advance(QUEUE_DELAY_MS);
    expect(await tickAt(server, new Date(server.time).toISOString())).toEqual([]);

    // Deleting tells the other participant.
    const shared = await createTask(anna, { title: 'Fenster', topic_id: topic.id, assignee_id: ben.id });
    server.advance(QUEUE_DELAY_MS);
    await tickAt(server, new Date(server.time).toISOString());
    await anna.req('DELETE', `/tasks/${shared.id}`);
    server.advance(QUEUE_DELAY_MS);
    const deleted = (await tickAt(server, new Date(server.time).toISOString())).filter((p) => p.message.type === 'task');
    expect(deleted.map((p) => [p.endpoint, p.message.body])).toEqual([['https://push.example/ben', 'anna hat die Aufgabe gelöscht.']]);
  });
});

describe('fault isolation (D-129)', () => {
  it('a broken record of one user does not stop reminders, change messages or snoozes of the others', async () => {
    const { anna, ben } = await setup();
    await anna.enablePush('https://push.example/anna');
    await ben.enablePush('https://push.example/ben');
    // Ben's private task carries a reminder the planner cannot handle (e.g. from an old server).
    const poison = await createTask(ben, { title: 'Kaputt', due_date: '2026-11-21', due_time: '10:00' });
    server.ctx.db
      .prepare('INSERT OR REPLACE INTO task_reminders (task_id, user_id, items, seq) VALUES (?, ?, ?, 0)')
      .run(poison.id, ben.id, JSON.stringify([{ at: 'NaN-NaN-NaNT10:00' }]));
    const ok = await createTask(ben, { title: 'Bens Termin', due_date: '2026-11-21', due_time: '10:00' });
    await createTask(anna, { title: 'Zahnarzt', due_date: '2026-11-21', due_time: '10:00' });
    const topic = (await anna.req('POST', '/topics', { name: 'Einkauf', shared: true, member_ids: [ben.id] })).body;
    const shared = await createTask(anna, { title: 'Milch', topic_id: topic.id });
    await ben.req('PATCH', `/tasks/${shared.id}`, { title: 'Milch und Brot' });

    const changes = await tickAt(server, new Date(START + QUEUE_DELAY_MS).toISOString());
    expect(changes.map((p) => [p.endpoint, p.message.title])).toEqual([['https://push.example/anna', 'Milch und Brot']]);
    const reminders = await tickAt(server, '2026-11-21T08:45:30Z');
    expect(reminders.map((p) => p.message.title).sort()).toEqual(['Bens Termin', 'Zahnarzt']);
    expect(reminders.find((p) => p.message.title === 'Bens Termin')?.message.task_id).toBe(ok.id);
  });
});

describe('languages (D-115)', () => {
  it('speak the language each device reports', async () => {
    const { anna, ben } = await setup();
    await anna.enablePush('https://push.example/anna');
    await ben.enablePush('https://push.example/ben');
    const res = await ben.req('PATCH', `/devices/${ben.deviceId}`, { language: 'en' });
    expect(res.status).toBe(200);
    expect(res.body.language).toBe('en');
    expect((await ben.req('PATCH', `/devices/${ben.deviceId}`, { language: 'fr' })).status).toBe(400);

    const topic = (await anna.req('POST', '/topics', { name: 'Auto', shared: true, member_ids: [ben.id] })).body;
    await createTask(anna, { title: 'Reifen', topic_id: topic.id, due_date: '2026-11-24', assignee_id: ben.id });
    const assigned = await tickAt(server, new Date(START + QUEUE_DELAY_MS).toISOString());
    expect(assigned.map((p) => [p.endpoint, p.message.body, p.message.lang])).toEqual([
      ['https://push.example/ben', 'anna assigned it to you (due Tue 24/11).', 'en'],
    ]);

    // Reminder for a shared task: each device in its own language.
    await createTask(anna, { title: 'Elternabend', topic_id: topic.id, due_date: '2026-11-21', due_time: '18:00', assignee_id: null });
    const reminders = await tickAt(server, '2026-11-21T16:45:30Z');
    const bodies = Object.fromEntries(reminders.map((p) => [p.endpoint, [p.message.body, p.message.postpone_title]]));
    expect(bodies['https://push.example/anna']).toEqual(['Heute, 18:00', 'Morgen']);
    expect(bodies['https://push.example/ben']).toEqual(['Today, 18:00', 'Tomorrow']);
  });
});

describe('closing stale notifications on other devices', () => {
  /** Anna with a laptop and a phone, both with push; requests go out from the laptop. */
  async function twoDevices() {
    const s = await setup();
    const { anna } = s;
    await anna.login('phone');
    await anna.enablePush('https://push.example/phone');
    await anna.login('laptop');
    await anna.enablePush('https://push.example/laptop');
    return s;
  }

  it('closes a reminder on the other devices once the task is done there', async () => {
    const { anna } = await twoDevices();
    const task = await createTask(anna, { title: 'Arzt', due_date: '2026-11-21', due_time: '10:00' });
    const reminders = await tickAt(server, '2026-11-21T08:45:00Z');
    expect(reminders.map((p) => p.endpoint).sort()).toEqual(['https://push.example/laptop', 'https://push.example/phone']);
    const tag = reminders[0]!.message.tag;

    await anna.req('PATCH', `/tasks/${task.id}`, { status: 'done' });
    const dismissed = await tickAt(server, '2026-11-21T08:45:15Z');
    // The laptop closed its own notification; only the phone is told.
    expect(dismissed.map((p) => [p.endpoint, p.message.type, p.message.tags])).toEqual([['https://push.example/phone', 'dismiss', [tag]]]);
    expect(await tickAt(server, '2026-11-21T08:45:30Z')).toEqual([]); // once
  });

  it('closes only reminders when a task moves, everything when it is deleted, also in quiet hours', async () => {
    const { anna, ben } = await twoDevices();
    await ben.enablePush('https://push.example/ben');
    const task = await createTask(ben, { title: 'Abholen', due_date: '2026-11-21', due_time: '10:00', assignee_id: anna.id });
    server.advance(QUEUE_DELAY_MS);
    const assigned = await tickAt(server, new Date(server.time).toISOString());
    expect(assigned.map((p) => p.message.tag)).toEqual([`task:${task.id}`, `task:${task.id}`]);
    const reminders = await tickAt(server, '2026-11-21T08:45:00Z');
    expect(reminders).toHaveLength(2);

    await anna.req('PATCH', `/tasks/${task.id}`, { due_time: '11:00' });
    expect((await tickAt(server, '2026-11-21T08:45:15Z')).map((p) => [p.endpoint, p.message.tags])).toEqual([
      ['https://push.example/phone', [reminders[0]!.message.tag]],
    ]);

    // Ben deletes it; the phone is in its quiet hours but still gets the (silent) dismissal.
    await anna.login('phone');
    await anna.req('PATCH', `/devices/${anna.deviceId}`, { quiet_start: '00:00', quiet_end: '23:59' });
    await ben.req('DELETE', `/tasks/${task.id}`);
    const after = await tickAt(server, '2026-11-21T08:45:30Z');
    const dismissals = after.filter((p) => p.message.type === 'dismiss');
    expect(dismissals.map((p) => [p.endpoint, p.message.tags]).sort()).toEqual([
      ['https://push.example/laptop', [`task:${task.id}`]],
      ['https://push.example/phone', [`task:${task.id}`]],
    ]);
  });
});

describe('snoozing a reminder in the browser', () => {
  it('brings it back to that one device after an hour, unless the task is done by then', async () => {
    const { anna } = await setup();
    await anna.login('phone');
    await anna.enablePush('https://push.example/phone');
    await anna.login('laptop');
    await anna.enablePush('https://push.example/laptop');
    const task = await createTask(anna, { title: 'Arzt', due_date: '2026-11-21', due_time: '10:00' });
    const other = await createTask(anna, { title: 'Apotheke', due_date: '2026-11-21', due_time: '10:00' });
    const reminders = await tickAt(server, '2026-11-21T08:45:00Z');
    const tag = reminders.find((p) => p.message.task_id === task.id)!.message.tag;
    const otherTag = reminders.find((p) => p.message.task_id === other.id)!.message.tag;

    // Snoozed from the laptop (the device of the request).
    expect((await anna.req('POST', '/push/snooze', { task_id: task.id, tag })).status).toBe(204);
    expect((await anna.req('POST', '/push/snooze', { task_id: other.id, tag: otherTag, minutes: 30 })).status).toBe(204);
    expect(await tickAt(server, '2026-11-21T09:10:00Z')).toEqual([]);
    await anna.req('PATCH', `/tasks/${other.id}`, { status: 'done' });
    await tickAt(server, '2026-11-21T09:10:05Z'); // dismissals of the done task
    expect(await tickAt(server, '2026-11-21T09:20:00Z')).toEqual([]); // the done one stays away

    const back = await tickAt(server, '2026-11-21T09:45:00Z');
    expect(back.map((p) => [p.endpoint, p.message.type, p.message.tag, p.message.title, p.message.body])).toEqual([
      ['https://push.example/laptop', 'reminder', tag, 'Arzt', 'Heute, 10:00'],
    ]);
    expect(await tickAt(server, '2026-11-21T09:50:00Z')).toEqual([]); // once
  });

  it('only for tasks the user can see, with a sensible delay', async () => {
    const { anna, ben } = await setup();
    await anna.enablePush();
    const task = await createTask(anna, { title: 'Privat', due_date: '2026-11-21', due_time: '10:00' });
    expect((await ben.req('POST', '/push/snooze', { task_id: task.id, tag: `reminder:${task.id}:1` })).status).toBe(404);
    expect((await anna.req('POST', '/push/snooze', { task_id: task.id, tag: 'x', minutes: 1 })).status).toBe(400);
    expect((await anna.req('POST', '/push/snooze', { task_id: task.id })).status).toBe(400);
  });
});

describe('devices without push (poll)', () => {
  async function inbox(user: TestUser, after?: number) {
    const res = await user.req('GET', `/push/messages${after === undefined ? '' : `?after=${after}`}`);
    expect(res.status).toBe(200);
    expectValid('PushMessages', res.body);
    return res.body.messages as { id: number; message: { type: string; tag: string; body: string; tags?: string[] } }[];
  }

  it('collects change notifications (not reminders, the app plans those) until confirmed', async () => {
    const { anna, ben } = await setup();
    await anna.req('PUT', `/devices/${anna.deviceId}/push`, { kind: 'poll' });
    await createTask(ben, { title: 'Arzt', due_date: '2026-11-21', due_time: '10:00', assignee_id: anna.id });
    server.advance(QUEUE_DELAY_MS);
    // Nothing leaves the server for a poll device.
    expect(await tickAt(server, new Date(server.time).toISOString())).toEqual([]);
    await tickAt(server, '2026-11-21T08:45:00Z');

    const first = await inbox(anna);
    expect(first.map((m) => [m.message.type, m.message.body])).toEqual([['task', 'ben hat sie dir zugewiesen (fällig Heute, 10:00).']]);
    expect(await inbox(anna)).toHaveLength(1); // not confirmed yet
    expect(await inbox(anna, first[0]!.id)).toEqual([]); // confirmed
    expect(await inbox(anna)).toEqual([]);

    // Only the own device's inbox is visible.
    await ben.req('PUT', `/devices/${ben.deviceId}/push`, { kind: 'poll' });
    await ben.req('POST', `/devices/${ben.deviceId}/push/test`);
    expect(await inbox(anna)).toEqual([]);
    expect((await inbox(ben)).map((m) => m.message.type)).toEqual(['test']);
  });

  it('replaces and drops unfetched messages, keeps quiet hours, and dismisses fetched ones', async () => {
    const { anna, ben } = await setup();
    await anna.req('PUT', `/devices/${anna.deviceId}/push`, { kind: 'poll' });
    const topic = (await ben.req('POST', '/topics', { name: 'Haus', shared: true, member_ids: [anna.id] })).body;
    const a = await createTask(ben, { title: 'A', topic_id: topic.id, assignee_id: anna.id });
    server.advance(QUEUE_DELAY_MS);
    await tickAt(server, new Date(server.time).toISOString());
    // A second message about A replaces the unfetched first one.
    await ben.req('PATCH', `/tasks/${a.id}`, { title: 'A2' });
    server.advance(QUEUE_DELAY_MS);
    await tickAt(server, new Date(server.time).toISOString());
    const fetched = await inbox(anna);
    expect(fetched.map((m) => m.message.body)).toEqual(['ben hat sie geändert.']);
    await inbox(anna, fetched[0]!.id);

    // Fetched and shown; Ben deletes it during Anna's quiet hours: no "deleted" message, but the
    // shown one is closed.
    await anna.req('PATCH', `/devices/${anna.deviceId}`, { quiet_start: '00:00', quiet_end: '23:59' });
    await ben.req('DELETE', `/tasks/${a.id}`);
    server.advance(QUEUE_DELAY_MS);
    await tickAt(server, new Date(server.time).toISOString());
    expect((await inbox(anna)).map((m) => [m.message.type, m.message.tags])).toEqual([['dismiss', [`task:${a.id}`]]]);
  });

  it('wakes the event stream of the device when a message arrives', async () => {
    const { anna } = await setup();
    await anna.req('PUT', `/devices/${anna.deviceId}/push`, { kind: 'poll' });
    const woken: string[] = [];
    server.ctx.bus.subscribe(anna.id, anna.deviceId, () => woken.push('stream'));
    await anna.req('POST', `/devices/${anna.deviceId}/push/test`);
    expect(woken).toEqual(['stream']);
  });
});

describe('push registration', () => {
  it('exposes the VAPID key, registers, tests and removes a subscription', async () => {
    const { anna, ben } = await setup();
    const config = await anna.req('GET', '/push/config');
    expectValid('PushConfig', config.body);
    expect(config.body.vapid_public_key).toBe(loadVapidKeys(server.ctx.db, null).publicKey); // stored, stable

    expect((await anna.req('POST', `/devices/${anna.deviceId}/push/test`)).status).toBe(409);
    expect((await anna.req('PUT', `/devices/${anna.deviceId}/push`, { kind: 'webpush', endpoint: 'https://x.example/1' })).status).toBe(400);
    expect((await anna.req('PUT', `/devices/${anna.deviceId}/push`, { kind: 'webpush', endpoint: 'http://insecure/1', keys: { p256dh: 'a', auth: 'b' } })).status).toBe(400);
    expect((await ben.req('PUT', `/devices/${anna.deviceId}/push`, { kind: 'webpush', endpoint: 'https://x.example/1', keys: { p256dh: 'a', auth: 'b' } })).status).toBe(404);

    const endpoint = await anna.enablePush();
    expect((await anna.req('POST', `/devices/${anna.deviceId}/push/test`)).status).toBe(204);
    expect(server.push.take()).toMatchObject([{ endpoint, message: { type: 'test' } }]);

    // Same browser, new login: the subscription moves to the new device.
    const oldDevice = anna.deviceId;
    await anna.login('again');
    await anna.enablePush(endpoint);
    const devices = (await anna.req('GET', '/devices')).body as { id: string; push_kind: string | null }[];
    expect(devices.find((d) => d.id === oldDevice)?.push_kind).toBeNull();
    expect(devices.find((d) => d.id === anna.deviceId)?.push_kind).toBe('webpush');

    const removed = await anna.req('DELETE', `/devices/${anna.deviceId}/push`);
    expect(removed.body.push_kind).toBeNull();
  });

  it('keeps reminder settings in the profile', async () => {
    const { anna } = await setup();
    const initial = await anna.req('GET', '/me');
    expect(initial.body).toMatchObject({ default_reminder_min: 15, allday_reminder_time: '12:00', allday_reminder_days_before: 1 });
    const me = await anna.req('PATCH', '/me', { default_reminder_min: null, allday_reminder_time: '07:45', allday_reminder_days_before: 2 });
    expectValid('Me', me.body);
    expect(me.body).toMatchObject({
      default_reminder_min: null,
      allday_reminder_time: '07:45',
      allday_reminder_days_before: 2,
      timezone: 'Europe/Berlin',
    });
    expect((await anna.req('PATCH', '/me', { allday_reminder_time: '7:45' })).status).toBe(400);
    expect((await anna.req('PATCH', '/me', { allday_reminder_days_before: 8 })).status).toBe(400);
  });

  it('keeps the setting for assigning new tasks', async () => {
    const { anna } = await setup();
    expect((await anna.req('GET', '/me')).body.assign_new_tasks_to_me).toBe(false);
    const me = await anna.req('PATCH', '/me', { assign_new_tasks_to_me: true });
    expectValid('Me', me.body);
    expect(me.body.assign_new_tasks_to_me).toBe(true);
    expect((await anna.req('GET', '/me')).body.assign_new_tasks_to_me).toBe(true);
    expect((await anna.req('PATCH', '/me', { assign_new_tasks_to_me: 'ja' })).status).toBe(400);
  });
});
