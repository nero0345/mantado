// Recurring tasks in the web client (D-092): ticking one off shows its follow-up at once,
// also offline; after the sync the server's version with the same id replaces the preview.
import 'fake-indexeddb/auto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { followUpId } from '@family-tasks/shared';
import { TestServer, type TestUser } from '../../../server/test/helpers.ts';

let server: TestServer;
let anna: TestUser;
let online = true;

async function fakeFetch(input: string, init: RequestInit = {}): Promise<Response> {
  if (!online) throw new TypeError('network error');
  const request = new Request(`http://localhost${input}`, init);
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

function memoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (k) => data.get(k) ?? null,
    key: (i) => [...data.keys()][i] ?? null,
    removeItem: (k) => void data.delete(k),
    setItem: (k, v) => void data.set(k, String(v)),
  };
}

beforeAll(async () => {
  server = await TestServer.create();
  anna = await server.addUser('anna');
  // The test server runs on a fixed clock; the client must see the same day, or "today" and
  // the follow-up date drift apart as soon as the real date moves away from it.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(server.time);
  vi.stubGlobal('fetch', fakeFetch);
  vi.stubGlobal('navigator', { onLine: true });
  vi.stubGlobal('localStorage', memoryStorage());
  vi.stubGlobal('window', {});
  vi.stubGlobal('location', { origin: 'http://localhost' });
});
afterAll(async () => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  await server.close();
});

describe('recurring tasks in the browser', () => {
  it('shows the follow-up right away and takes the server version after the sync', async () => {
    const { setSession } = await import('./session.ts');
    const { createTask, setStatus } = await import('./actions.ts');
    const { db } = await import('./db.ts');
    const { sync } = await import('./sync.ts');
    const me = (await anna.req('GET', '/me')).body;
    setSession({ token: anna.token, deviceId: anna.deviceId, user: me });

    const today = new Date().toISOString().slice(0, 10);
    const task = await createTask({ title: 'Pflanzen gießen', due_date: today, recurrence: 'FREQ=DAILY;INTERVAL=3;X-FROM=DONE' });
    await createTask({ title: 'Balkon', parent_id: task.id });
    await sync.client.sync();

    online = false;
    await setStatus((await db.tasks.get(task.id))!, 'done');
    const preview = await db.tasks.get(followUpId(task.id));
    expect(preview).toMatchObject({ title: 'Pflanzen gießen', status: 'open', seq: 0 });
    expect((await db.tasks.where('parent_id').equals(preview!.id).toArray()).map((t) => t.title)).toEqual(['Balkon']);

    online = true;
    await sync.client.sync();
    const next = await db.tasks.get(followUpId(task.id));
    expect(next!.seq).toBeGreaterThan(0);
    expect(next!.due_date! > today).toBe(true);
    expect((await db.tasks.get(task.id))!.status).toBe('done');
  });
});

describe('assigning new tasks (D-097)', () => {
  it('assigns new tasks to their creator when the profile says so, but not subtasks', async () => {
    const { setSession } = await import('./session.ts');
    const { createTask } = await import('./actions.ts');
    const me = (await anna.req('GET', '/me')).body;

    setSession({ token: anna.token, deviceId: anna.deviceId, user: { ...me, assign_new_tasks_to_me: false } });
    expect((await createTask({ title: 'Für alle' })).assignee_id).toBeNull();

    setSession({ token: anna.token, deviceId: anna.deviceId, user: { ...me, assign_new_tasks_to_me: true } });
    const mine = await createTask({ title: 'Für mich' });
    expect(mine.assignee_id).toBe(me.id);
    expect((await createTask({ title: 'Teilschritt', parent_id: mine.id })).assignee_id).toBeNull();
    expect((await createTask({ title: 'Ausdrücklich', assignee_id: null })).assignee_id).toBeNull();
  });
});

describe('duplicating a task (D-203)', () => {
  it('copies fields, open subtasks and own reminders, nothing else', async () => {
    const { setSession } = await import('./session.ts');
    const { db } = await import('./db.ts');
    const { sync } = await import('./sync.ts');
    const { createTask, duplicateTask, setReminders, setStatus, addComment } = await import('./actions.ts');
    const login = await server.request('POST', '/auth/login', null, { username: 'anna', password: anna.password, device_name: 'web', platform: 'web' });
    setSession({ token: login.body.token, user: { ...login.body.user, assign_new_tasks_to_me: true }, deviceId: login.body.device.id });
    const task = await createTask({ title: 'Kindergeburtstag', description: 'Kuchen', due_date: '2026-12-01', due_time: '15:00', priority: 2, location: 'Garten', recurrence: 'FREQ=YEARLY;BYMONTH=12;BYMONTHDAY=1', assignee_id: null });
    const first = await createTask({ title: 'Einladen', parent_id: task.id });
    await createTask({ title: 'Backen', parent_id: task.id });
    await setStatus(first, 'done');
    await setReminders(task.id, { items: [{ offset_min: 60 }], repeat_min: 15 });
    await addComment(task.id, 'Nur am Original');
    const copy = await duplicateTask((await db.tasks.get(task.id))!);
    await sync.syncNow();
    const onServer = (await anna.req('GET', `/tasks/${copy.id}`)).body;
    expect(onServer).toMatchObject({
      title: 'Kindergeburtstag', description: 'Kuchen', due_date: '2026-12-01', due_time: '15:00', priority: 2, location: 'Garten',
      recurrence: 'FREQ=YEARLY;BYMONTH=12;BYMONTHDAY=1', assignee_id: null, status: 'open', creator_id: anna.id,
    });
    const children = (await db.tasks.where('parent_id').equals(copy.id).toArray()).sort((a, b) => (a.sort_key < b.sort_key ? -1 : 1));
    expect(children.map((c) => [c.title, c.status])).toEqual([['Einladen', 'open'], ['Backen', 'open']]);
    expect((await db.reminders.get(copy.id))).toMatchObject({ items: [{ offset_min: 60 }], repeat_min: 15 });
    expect(await db.comments.where('task_id').equals(copy.id).count()).toBe(0);
    // A disabled account cannot be given a new task.
    await db.users.put({ id: 'gone', username: 'gone', display_name: 'Gone', disabled: true } as never);
    await db.tasks.update(task.id, { assignee_id: 'gone' });
    expect((await duplicateTask((await db.tasks.get(task.id))!)).assignee_id).toBeNull();
    expect((await db.tasks.where('parent_id').equals(task.id).count())).toBe(2);
  });
});
