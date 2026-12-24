// Desktop app (D-086, D-087): server address, and the notification inbox against the real server.
import 'fake-indexeddb/auto';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Device, NotificationMessage } from '@family-tasks/shared';
import { TestServer, type TestUser } from '../../../server/test/helpers.ts';

const native = vi.hoisted(() => ({
  shown: [] as NotificationMessage[],
  closed: [] as string[][],
}));

vi.mock('./desktop.ts', async (importOriginal) => {
  const real = await importOriginal<typeof import('./desktop.ts')>();
  return {
    ...real,
    showDesktopNotification: vi.fn(async (msg: NotificationMessage) => void native.shown.push(msg)),
    closeDesktopNotifications: vi.fn(async (tags: string[]) => void native.closed.push(tags)),
    openDesktopNotifications: vi.fn(async () => []),
    onDesktopAction: vi.fn(async () => () => undefined),
    initAutostart: vi.fn(async () => undefined),
  };
});

const { apiUrl, normalizeServerUrl, setServerUrl, webOrigin } = await import('./platform.ts');
const { desktopNotification } = await import('./desktop.ts');
const { enablePush, getCurrentDevice, pollInbox, startNotifications } = await import('./notifications.ts');
const { setSession } = await import('./session.ts');

const SERVER = 'https://mantado.example.org';
let server: TestServer;
let anna: TestUser;
const requested: string[] = [];

/** fetch on top of fastify inject; only requests to SERVER reach it. */
async function fakeFetch(input: string, init: RequestInit = {}): Promise<Response> {
  requested.push(input);
  if (!input.startsWith(`${SERVER}/`)) throw new TypeError('network error');
  const request = new Request(input, init);
  const body = request.body ? Buffer.from(await request.arrayBuffer()) : undefined;
  const res = await server.app.inject({
    method: request.method as 'GET',
    url: input.slice(SERVER.length),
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

function useBrowser(): void {
  vi.stubGlobal('window', {});
}
function useDesktop(): void {
  vi.stubGlobal('window', { __TAURI_INTERNALS__: {} });
}

beforeAll(async () => {
  server = await TestServer.create();
  anna = await server.addUser('anna');
  vi.stubGlobal('fetch', fakeFetch);
  vi.stubGlobal('navigator', { onLine: true });
  vi.stubGlobal('localStorage', memoryStorage());
  vi.stubGlobal('location', { origin: 'tauri://localhost' });
});
afterAll(async () => {
  vi.unstubAllGlobals();
  await server.close();
});
beforeEach(() => {
  native.shown.length = 0;
  native.closed.length = 0;
  requested.length = 0;
});

describe('server address', () => {
  it('normalizes what people type', () => {
    expect(normalizeServerUrl('mantado.example.org')).toBe('https://mantado.example.org');
    expect(normalizeServerUrl(' https://mantado.example.org/ ')).toBe('https://mantado.example.org');
    expect(normalizeServerUrl('https://mantado.example.org/api/v1')).toBe('https://mantado.example.org');
    expect(normalizeServerUrl('http://192.168.1.10:3000')).toBe('http://192.168.1.10:3000');
    expect(normalizeServerUrl('https://home.example.org/mantado/')).toBe('https://home.example.org/mantado');
    expect(normalizeServerUrl('ftp://x.example')).toBeNull();
    expect(normalizeServerUrl('   ')).toBeNull();
  });

  it('is only used inside the desktop app', () => {
    setServerUrl(SERVER);
    useBrowser();
    expect(apiUrl('/sync')).toBe('/api/v1/sync');
    expect(webOrigin()).toBe('tauri://localhost');
    useDesktop();
    expect(apiUrl('/sync')).toBe(`${SERVER}/api/v1/sync`);
    expect(webOrigin()).toBe(SERVER);
  });
});

describe('desktop notifications', () => {
  it('maps a reminder to native actions', () => {
    const n = desktopNotification({
      type: 'reminder',
      tag: 'reminder:t1:1',
      title: 'Arzt',
      body: 'Heute, 10:00',
      task_id: 't1',
      due_date: '2026-11-21',
      postpone_title: 'Einen Tag später',
      url: '/?task=t1',
      actions: true,
      timestamp: 1,
    });
    expect(n.actions).toEqual([
      { id: 'done', label: 'Erledigt' },
      { id: 'tomorrow', label: 'Einen Tag später' },
    ]);
    expect(n.data).toEqual({ task_id: 't1', url: '/?task=t1', due_date: '2026-11-21' });
    expect(n.open_label).toBe('Öffnen');
  });

  it('registers as a fetching device and shows its inbox once', async () => {
    useDesktop();
    setServerUrl(SERVER);
    const me = (await anna.req('GET', '/me')).body;
    setSession({ token: anna.token, deviceId: anna.deviceId, user: me });

    const device: Device = await enablePush();
    expect(device).toMatchObject({ push_kind: 'poll', notifications_enabled: true });
    expect(requested.every((url) => url.startsWith(SERVER))).toBe(true);

    expect((await anna.req('POST', `/devices/${anna.deviceId}/push/test`)).status).toBeLessThan(300);
    await pollInbox();
    expect(native.shown.map((m) => m.type)).toEqual(['test']);

    // Fetched messages are confirmed with the next fetch and never shown twice.
    await pollInbox();
    expect(native.shown).toHaveLength(1);
    const left = server.ctx.db.prepare('SELECT COUNT(*) AS n FROM device_messages WHERE device_id = ?').get(anna.deviceId) as { n: number };
    expect(left.n).toBe(0);
  });

  it('closes what another device dismissed', async () => {
    const message: NotificationMessage = { type: 'dismiss', tag: 'dismiss:t1', title: '', body: '', url: '/', actions: false, timestamp: 2, tags: ['reminder:t1:1'] };
    server.ctx.db
      .prepare('INSERT INTO device_messages (device_id, tag, message, created_at) VALUES (?, ?, ?, ?)')
      .run(anna.deviceId, message.tag, JSON.stringify(message), new Date().toISOString());
    await pollInbox();
    expect(native.closed).toEqual([['reminder:t1:1']]);
    expect(native.shown).toEqual([]);
  });
});

describe('a start without network (D-199)', () => {
  it('knows the notification settings of this device from last time, but only for the same login', async () => {
    useDesktop();
    setServerUrl(SERVER);
    await anna.login('laptop');
    const me = (await anna.req('GET', '/me')).body;
    setSession({ token: anna.token, deviceId: anna.deviceId, user: me });
    await enablePush();
    vi.stubGlobal('fetch', async () => {
      throw new TypeError('network error');
    });
    vi.stubGlobal('location', { origin: 'tauri://localhost', search: '' });
    try {
      startNotifications()();
      expect(getCurrentDevice()).toMatchObject({ id: anna.deviceId, notifications_enabled: true });
      setSession({ token: 'x', deviceId: 'someone-else', user: me });
      startNotifications()();
      expect(getCurrentDevice()).toBeNull();
    } finally {
      vi.stubGlobal('fetch', fakeFetch);
    }
  });
});
