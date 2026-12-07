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
