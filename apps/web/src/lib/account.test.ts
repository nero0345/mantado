// Local data belongs to one account (D-130): when a session ends without a logout (device
// revoked, token gone) and someone else signs in on the same browser, they must not inherit
// the records, and the unsent changes must not go out under their name.
import 'fake-indexeddb/auto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Task } from '@family-tasks/shared';
import { TestServer, type TestUser } from '../../../server/test/helpers.ts';

let server: TestServer;
let anna: TestUser;
let ben: TestUser;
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
  anna = await server.addUser('anna', 'admin');
  ben = await server.addUser('ben');
  // The test server runs on a fixed clock; the client must see the same day, or "today" and
  // the follow-up date drift apart as soon as the real date moves away from it.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(server.time);
  vi.stubGlobal('fetch', fakeFetch);
  vi.stubGlobal('navigator', { onLine: true });
  vi.stubGlobal('localStorage', memoryStorage());
  const events = { addEventListener: () => undefined, removeEventListener: () => undefined };
  vi.stubGlobal('window', events);
  vi.stubGlobal('document', { ...events, visibilityState: 'visible' });
  vi.stubGlobal('location', { origin: 'http://localhost' });
});
afterAll(async () => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  await server.close();
});

describe('another account on the same browser', () => {
  it('starts empty and does not send the previous account\'s outbox', async () => {
    const { getSession, setSession } = await import('./session.ts');
    const { createTask } = await import('./actions.ts');
    const { db } = await import('./db.ts');
    const { sync } = await import('./sync.ts');
    const annaMe = (await anna.req('GET', '/me')).body;
    await sync.claimFor(anna.id);
    setSession({ token: anna.token, deviceId: anna.deviceId, user: annaMe });
    const seen = await createTask({ title: 'Geschenk für Ben' });
    await sync.client.sync();
    online = false;
    await createTask({ title: 'Noch nicht gesendet' });
    expect(await db.outbox.count()).toBe(1);

    // This browser gets revoked (from another device); the next request ends the session without a logout.
    online = true;
    expect((await anna.req('POST', `/devices/${anna.deviceId}/revoke`)).status).toBe(204);
    await sync.client.sync().catch(() => undefined);
    expect(getSession()).toBeNull();

    // The same account signing in again would keep its unsent change ...
    await sync.claimFor(anna.id);
    expect(await db.outbox.count()).toBe(1);

    // ... another one starts from scratch.
    await sync.claimFor(ben.id);
    expect(await db.tasks.count()).toBe(0);
    expect(await db.outbox.count()).toBe(0);
    setSession({ token: ben.token, deviceId: ben.deviceId, user: (await ben.req('GET', '/me')).body });
    await sync.client.sync();
    expect(await db.tasks.get(seen.id)).toBeUndefined();
    const bens = (await ben.req('GET', '/tasks')).body as Task[];
    expect(bens.map((t) => t.title)).toEqual([]);
  });
});
