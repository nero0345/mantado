// Phase 7: recurring tasks. The server creates exactly one follow-up per completed task (D-091),
// the apps show it beforehand as a local preview (D-092).
import { afterEach, describe, expect, it } from 'vitest';
import { followUpId, type Reminder, type Task } from '@family-tasks/shared';
import { familySetup, type TestServer } from './helpers.ts';

let server: TestServer;
afterEach(async () => server?.close());

async function setup() {
  const s = await familySetup();
  server = s.server;
  const phone = await s.anna.device('phone');
  const laptop = await s.anna.device('laptop');
  const benPhone = await s.ben.device('ben-phone');
  return { ...s, phone, laptop, benPhone };
}

const followUps = (tasks: Task[], title: string) => tasks.filter((t) => t.title === title && t.status === 'open');

describe('recurring tasks', () => {
  it('creates the next task with a fixed id when one is done', async () => {
    const { phone, laptop } = await setup();
    const task = await phone.createTask({
      title: 'Müll rausbringen',
      due_date: '2026-11-21',
      due_time: '19:00',
      priority: 2,
      location: 'Hof',
      recurrence: 'FREQ=WEEKLY;BYDAY=SA',
    });
    await phone.sync();
    expect(phone.task(task.id)!.series_id).toBe(task.id);

    const preview = await phone.complete(task.id);
    expect(preview).toMatchObject({ id: followUpId(task.id), due_date: '2026-11-28', status: 'open' });
    expect(phone.task(preview!.id)).toBeDefined(); // visible before the sync

    await phone.sync();
    const next = phone.task(followUpId(task.id))!;
    expect(next).toMatchObject({
      title: 'Müll rausbringen',
      due_date: '2026-11-28',
      due_time: '19:00',
      priority: 2,
      location: 'Hof',
      status: 'open',
      recurrence: 'FREQ=WEEKLY;BYDAY=SA',
      series_id: task.id,
      creator_id: phone.user.id,
      postpone_count: 0,
    });
    expect(next.seq).toBeGreaterThan(0); // the server's version replaced the preview
    expect(phone.task(task.id)!.status).toBe('done');

    await laptop.sync();
    expect(laptop.task(next.id)).toMatchObject({ due_date: '2026-11-28', status: 'open' });
  });

  it('creates only one follow-up when two devices complete offline', async () => {
    const { phone, laptop } = await setup();
    const task = await phone.createTask({ title: 'Blumen gießen', due_date: '2026-11-21', recurrence: 'FREQ=DAILY;INTERVAL=3' });
    await phone.sync();
    await laptop.sync();

    phone.online = false;
    laptop.online = false;
    await phone.complete(task.id);
    server.advance(26 * 3600_000); // laptop completes a day later: other "today", same follow-up
    await laptop.complete(task.id);
    phone.online = true;
    laptop.online = true;
    await phone.sync();
    await laptop.sync();
    await phone.sync();

    for (const device of [phone, laptop]) {
      const open = followUps(device.tasks(), 'Blumen gießen');
      expect(open.map((t) => t.id)).toEqual([followUpId(task.id)]);
    }
    const rows = server.ctx.db.prepare("SELECT COUNT(*) AS n FROM tasks WHERE title = 'Blumen gießen'").get() as { n: number };
    expect(rows.n).toBe(2);
    expect(phone.task(followUpId(task.id))!.due_date).toBe('2026-11-24');
  });

  it('does not create a second one when the task is reopened and done again', async () => {
    const { phone } = await setup();
    const task = await phone.createTask({ title: 'Zeitung', due_date: '2026-11-21', recurrence: 'FREQ=DAILY' });
    await phone.sync();
    await phone.complete(task.id);
    await phone.sync();
    await phone.client.update('task', task.id, { status: 'open', done_at: null });
    await phone.sync();
    await phone.complete(task.id);
    await phone.sync();
    expect(followUps(phone.tasks(), 'Zeitung').map((t) => t.id)).toEqual([followUpId(task.id)]);
    expect(phone.tasks().filter((t) => t.title === 'Zeitung')).toHaveLength(2);
  });

  it('carries the chain on: the follow-up of the follow-up', async () => {
    const { phone } = await setup();
    const task = await phone.createTask({ title: 'Miete', due_date: '2026-11-30', recurrence: 'FREQ=MONTHLY;BYMONTHDAY=-1' });
    await phone.sync();
    await phone.complete(task.id);
    await phone.sync();
    const second = followUpId(task.id);
    await phone.complete(second);
    await phone.sync();
    expect(phone.task(second)!.due_date).toBe('2026-12-31');
    expect(phone.task(followUpId(second))).toMatchObject({ due_date: '2027-01-31', series_id: task.id });
  });

  it('copies subtasks open and the reminders of everyone, moved with the date', async () => {
    const { phone, anna, ben, benPhone } = await setup();
    const topic = await phone.createTopic({ name: 'Haushalt', shared: true, member_ids: [ben.id] });
    const task = await phone.createTask({
      title: 'Wocheneinkauf',
      topic_id: topic.id,
      due_date: '2026-11-21',
      due_time: '10:00',
      recurrence: 'FREQ=WEEKLY;BYDAY=SA',
    });
    const milk = await phone.createTask({ title: 'Milch', parent_id: task.id, topic_id: topic.id });
    await phone.createTask({ title: 'Brot', parent_id: task.id, topic_id: topic.id });
    await phone.client.create('reminder', { id: task.id, items: [{ offset_min: 60 }], seq: 0 });
    await phone.sync();
    await phone.client.update('task', milk.id, { status: 'done' });
    await benPhone.sync();
    await benPhone.client.create('reminder', { id: task.id, items: [{ at: '2026-11-20T18:00' }], seq: 0 });
    await benPhone.sync();
    await phone.sync();

    const preview = await phone.complete(task.id);
    const previewSubs = phone.tasks().filter((t) => t.parent_id === preview!.id);
    expect(previewSubs.map((t) => [t.title, t.status]).sort()).toEqual([['Brot', 'open'], ['Milch', 'open']]);
    await phone.sync();

    const next = followUpId(task.id);
    const subs = phone.tasks().filter((t) => t.parent_id === next);
    expect(subs.map((t) => [t.title, t.status]).sort()).toEqual([['Brot', 'open'], ['Milch', 'open']]);
    expect(subs.find((t) => t.title === 'Milch')!.id).toBe(followUpId(milk.id));
    expect(subs.every((t) => t.seq > 0 && t.topic_id === topic.id)).toBe(true);
    expect(phone.storage.all<Reminder>('reminder').find((r) => r.id === next)?.items).toEqual([{ offset_min: 60 }]);

    await benPhone.sync();
    expect(benPhone.task(next)).toMatchObject({ due_date: '2026-11-28', creator_id: anna.id });
    expect(benPhone.storage.all<Reminder>('reminder').find((r) => r.id === next)?.items).toEqual([{ at: '2026-11-27T18:00' }]);
  });

  it('accepts only real calendar dates and drops shifted dates that leave the calendar (D-129)', async () => {
    const { anna, ben, benPhone } = await setup();
    const topic = (await anna.req('POST', '/topics', { name: 'Haushalt', shared: true, member_ids: [ben.id] })).body;
    const task = (await anna.req('POST', '/tasks', { title: 'Müll', topic_id: topic.id, due_date: '2026-11-21', due_time: '10:00', recurrence: 'FREQ=DAILY' })).body as Task;
    // A member cannot set a date that does not exist, neither on create nor on update.
    for (const bad of ['2026-02-31', '2027-02-29', '2026-04-31', '0100-01-01']) {
      expect((await ben.req('PATCH', `/tasks/${task.id}`, { due_date: bad })).status, bad).not.toBe(200);
      expect((await ben.req('POST', '/tasks', { title: 'x', topic_id: topic.id, due_date: bad })).status, bad).not.toBe(201);
    }
    expect((await ben.req('GET', `/tasks/${task.id}`)).body.due_date).toBe('2026-11-21');
    expect((await ben.req('PATCH', `/tasks/${task.id}`, { due_date: '2028-02-29' })).status).toBe(200);
    expect((await ben.req('PATCH', `/tasks/${task.id}`, { due_date: '2026-11-19' })).status).toBe(200);

    const storedItems = () =>
      (server.ctx.db.prepare('SELECT items FROM task_reminders WHERE task_id = ? AND user_id = ?').get(task.id, ben.id) as { items: string } | undefined)?.items;
    // Reminder times must be real dates too.
    await benPhone.sync();
    await benPhone.client.create('reminder', { id: task.id, items: [{ at: '2026-02-30T10:00' }], seq: 0 });
    await benPhone.sync();
    expect(storedItems()).toBeUndefined();

    // A fixed reminder far in the future is dropped once the shift would pass the year 9999.
    await benPhone.client.create('reminder', { id: task.id, items: [{ at: '9999-12-30T10:00' }, { offset_min: 15 }], seq: 0 });
    await benPhone.sync();
    expect(JSON.parse(storedItems()!)).toHaveLength(2);
    expect((await ben.req('PATCH', `/tasks/${task.id}`, { status: 'done' })).status).toBe(200);
    const next = followUpId(task.id);
    expect((await ben.req('GET', `/tasks/${next}`)).body.due_date).toBe('2026-11-22');
    const shifted = server.ctx.db.prepare('SELECT items FROM task_reminders WHERE task_id = ? AND user_id = ?').get(next, ben.id) as { items: string };
    expect(JSON.parse(shifted.items)).toEqual([{ offset_min: 15 }]);
  });

  it('keeps the creator when the assignee completes a task from a private topic', async () => {
    const { phone, anna, ben, benPhone } = await setup();
    const topic = await phone.createTopic({ name: 'Privat' });
    const task = await phone.createTask({
      title: 'Auto waschen',
      topic_id: topic.id,
      assignee_id: ben.id,
      due_date: '2026-11-21',
      recurrence: 'FREQ=MONTHLY;BYMONTHDAY=21',
    });
    await phone.sync();
    await benPhone.sync();
    expect(benPhone.task(task.id)!.access).toBe('assignee');

    await benPhone.complete(task.id);
    await benPhone.sync();
    const next = benPhone.task(followUpId(task.id))!;
    expect(next).toMatchObject({ due_date: '2026-12-21', creator_id: anna.id, assignee_id: ben.id, topic_id: topic.id, access: 'assignee' });

    await phone.sync();
    expect(phone.task(next.id)).toMatchObject({ access: 'full', status: 'open' });
  });

  it('removes the preview when the server did not take the completion', async () => {
    const { phone, laptop } = await setup();
    const task = await phone.createTask({ title: 'Fenster putzen', due_date: '2026-11-21', recurrence: 'FREQ=MONTHLY;BYMONTHDAY=21' });
    await phone.sync();
    await laptop.sync();
    await laptop.client.remove('task', task.id);
    await laptop.sync();

    phone.online = false;
    const preview = await phone.complete(task.id);
    await phone.client.update('task', preview!.id, { title: 'Fenster putzen (innen)' }); // edit of the preview
    expect(phone.task(preview!.id)).toBeDefined();
    phone.online = true;
    const summary = await phone.sync();
    expect(summary.problems.map((p) => p.reason)).toEqual(['deleted', 'not_found']);
    expect(phone.task(preview!.id)).toBeUndefined();
    expect(phone.task(task.id)).toBeUndefined();
  });

  it('ends with UNTIL and checks the rules', async () => {
    const { phone } = await setup();
    const last = await phone.createTask({ title: 'Kurs', due_date: '2026-11-21', recurrence: 'FREQ=WEEKLY;BYDAY=SA;UNTIL=20261127' });
    const parent = await phone.createTask({ title: 'Eltern' });
    await phone.createTask({ title: 'Kind', parent_id: parent.id, recurrence: 'FREQ=DAILY' });
    await phone.createTask({ title: 'Stündlich', recurrence: 'FREQ=HOURLY' });
    const summary = await phone.sync();
    expect(summary.problems.map((p) => [p.status, p.reason])).toEqual([
      ['rejected', 'invalid'],
      ['rejected', 'invalid'],
    ]);

    expect(await phone.complete(last.id)).toBeNull();
    await phone.sync();
    expect(phone.tasks().filter((t) => t.title === 'Kurs')).toHaveLength(1);

    await phone.client.update('task', parent.id, { recurrence: 'FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=30' });
    await phone.client.update('task', parent.id, { recurrence: 'FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=28' });
    const second = await phone.sync();
    expect(second.problems).toMatchObject([{ status: 'rejected', rejected_fields: ['recurrence'] }]);
    expect(phone.task(parent.id)).toMatchObject({ recurrence: 'FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=28', series_id: parent.id });
  });
});
