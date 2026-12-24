// Faults found in the review of December 2026 (D-199).
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { uuid } from '@family-tasks/shared';
import { finishRestore, RESTORE_MARKER } from '../src/db/restore.ts';
import { purgeTombstones } from '../src/domain/purge.ts';
import { familySetup, TestServer, type TestUser } from './helpers.ts';

const DAY = 86_400_000;
let server: TestServer;
afterEach(async () => server?.close());

async function setup() {
  const s = await familySetup();
  server = s.server;
  return s;
}

async function fill(user: TestUser, n: number) {
  for (let i = 0; i < n; i++) await user.req('POST', '/tasks', { title: `t${i}` });
}

/** Downloads page by page from `cursor`; fails when it does not end. */
async function download(user: TestUser, cursor: string | null, limit = 10) {
  const titles: string[] = [];
  let resets = 0;
  for (let round = 0; round < 20; round++) {
    const { body } = await user.req('POST', '/sync', { cursor, changes: [], limit });
    if (body.reset) {
      resets++;
      titles.length = 0;
    }
    for (const i of body.items) if (i.entity === 'task' && !i.data.deleted_at) titles.push(i.data.title);
    cursor = body.cursor as string;
    if (!body.has_more) return { titles, resets, cursor };
  }
  throw new Error('download did not end');
}

function restore() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mantado-review-'));
  fs.writeFileSync(path.join(dir, RESTORE_MARKER), '');
  finishRestore(server.ctx.db, dir, server.time);
  fs.rmSync(dir, { recursive: true });
}

async function purgeOne(user: TestUser) {
  const t = await user.req('POST', '/tasks', { title: 'weg' });
  await user.req('DELETE', `/tasks/${t.body.id}`);
  server.advance(31 * DAY);
  purgeTombstones(server.ctx.db, server.time, 30);
}

describe('a full download over several pages', () => {
  it('ends for a new device after old deletions were purged', async () => {
    const { anna } = await setup();
    await fill(anna, 35);
    await purgeOne(anna);
    const first = await download(anna, null);
    expect(first.resets).toBe(0);
    expect(first.titles).toHaveLength(35);
    expect(new Set(first.titles).size).toBe(35);
    // From here on only what is new.
    expect(await download(anna, first.cursor)).toMatchObject({ titles: [], resets: 0 });
  });

  it('resets a known device once after a restore, then ends', async () => {
    const { anna } = await setup();
    await fill(anna, 35);
    const { cursor } = await download(anna, null);
    restore();
    const again = await download(anna, cursor);
    expect(again.resets).toBe(1);
    expect(again.titles).toHaveLength(35);
    expect((await download(anna, again.cursor)).resets).toBe(0);
  });

  it('starts over once when deletions are purged between two pages', async () => {
    const { anna } = await setup();
    await fill(anna, 35);
    await purgeOne(anna);
    const page = await anna.req('POST', '/sync', { cursor: null, changes: [], limit: 10 });
    await purgeOne(anna);
    const rest = await download(anna, page.body.cursor);
    expect(rest.resets).toBe(1);
    expect(rest.titles).toHaveLength(35);
  });
});

it('"deleted_at": null deletes nothing', async () => {
  const { anna } = await setup();
  for (const [route, name] of [['tasks', 'title'], ['topics', 'name'], ['labels', 'name']] as const) {
    const made = await anna.req('POST', `/${route}`, { [name]: 'a' });
    const res = await anna.req('PATCH', `/${route}/${made.body.id}`, { [name]: 'b', deleted_at: null });
    expect(res.status).toBe(200);
    const list = (await anna.req('GET', `/${route}`)).body as Record<string, unknown>[];
    expect(list.find((r) => r.id === made.body.id)).toMatchObject({ [name]: 'b' });
  }
});

it('closes at once although a device listens to the event stream', async () => {
  const { anna } = await setup();
  const address = await server.app.listen({ port: 0, host: '127.0.0.1' });
  await new Promise<void>((resolve) => {
    const req = http.get(`${address}/api/v1/events`, { headers: { authorization: `Bearer ${anna.token}` } }, (res) => {
      res.on('error', () => {});
      res.once('data', () => resolve());
    });
    req.on('error', () => {});
  });
  const started = Date.now();
  await server.app.close();
  expect(Date.now() - started).toBeLessThan(2000);
  await expect.poll(() => server.ctx.bus.size).toBe(0);
});

describe('a push service that is down', () => {
  const at = async (iso: string) => {
    server.time = Date.parse(iso);
    await server.ctx.notifier.tick();
    return server.push.take().map((p) => p.message.title);
  };
  const due = { due_date: '2026-11-21', due_time: '10:00' }; // reminder 09:45 local = 08:45 UTC

  it('gets the reminder again until it takes it, once', async () => {
    const { anna } = await setup();
    await anna.enablePush();
    await anna.req('POST', '/tasks', { title: 'Zahnarzt', ...due });
    await at('2026-11-21T08:44:00Z');
    server.push.down = true;
    expect(await at('2026-11-21T08:45:00Z')).toEqual([]);
    expect(await at('2026-11-21T08:45:30Z')).toEqual([]);
    server.push.down = false;
    expect(await at('2026-11-21T08:45:45Z')).toEqual([]); // waits a minute after the second failure
    expect(await at('2026-11-21T08:46:30Z')).toEqual(['Zahnarzt']);
    expect(await at('2026-11-21T08:50:00Z')).toEqual([]);
  });

  it('no longer gets it when the task is done or moved meanwhile, and not forever', async () => {
    const { anna } = await setup();
    await anna.enablePush();
    const done = await anna.req('POST', '/tasks', { title: 'Erledigt', ...due });
    const moved = await anna.req('POST', '/tasks', { title: 'Verschoben', ...due });
    await at('2026-11-21T08:44:00Z');
    server.push.down = true;
    await at('2026-11-21T08:45:00Z');
    await anna.req('PATCH', `/tasks/${done.body.id}`, { status: 'done' });
    await anna.req('PATCH', `/tasks/${moved.body.id}`, { due_time: '18:00' });
    server.push.down = false;
    expect(await at('2026-11-21T08:46:00Z')).toEqual([]);

    await anna.req('POST', '/tasks', { title: 'Zu spät', due_date: '2026-11-21', due_time: '12:00' });
    await at('2026-11-21T10:44:00Z');
    server.push.down = true;
    for (let min = 45; min < 60; min++) await at(`2026-11-21T10:${min}:00Z`);
    for (let min = 10; min < 20; min++) await at(`2026-11-21T11:${min}:00Z`);
    server.push.down = false;
    expect(await at('2026-11-21T11:40:00Z')).toEqual([]);
  });

  it('gets a snoozed reminder again as well', async () => {
    const { anna } = await setup();
    await anna.enablePush();
    const task = await anna.req('POST', '/tasks', { title: 'Arzt', ...due });
    const tag = `reminder:${task.body.id}:${Date.parse('2026-11-21T08:45:00Z')}`;
    expect(await at('2026-11-21T08:45:00Z')).toEqual(['Arzt']);
    expect((await anna.req('POST', '/push/snooze', { task_id: task.body.id, tag, minutes: 30 })).status).toBe(204);
    server.push.down = true;
    expect(await at('2026-11-21T09:15:00Z')).toEqual([]);
    server.push.down = false;
    expect(await at('2026-11-21T09:15:30Z')).toEqual(['Arzt']);
    expect(await at('2026-11-21T09:16:30Z')).toEqual([]);
  });
});

it('deleting a task that is already gone on this device is no error and sends nothing', async () => {
  const { anna } = await setup();
  const phone = await anna.device('phone');
  const a = await phone.createTask({ title: 'a' });
  const b = await phone.createTask({ title: 'b' });
  await phone.sync();
  await anna.req('DELETE', `/tasks/${a.id}`);
  await phone.sync();
  for (const t of [a, b]) await phone.client.remove('task', t.id);
  expect(await phone.client.pendingCount()).toBe(1);
  await expect(phone.client.update('task', a.id, { title: 'x' })).rejects.toThrow('Unknown');
});

it('answers two parallel uploads with the same id like a retry', async () => {
  const { anna } = await setup();
  const task = await anna.req('POST', '/tasks', { title: 'a' });
  const file = { id: uuid(), name: 'a.txt', type: 'text/plain', data: Buffer.from('hi') };
  const results = await Promise.all([1, 2, 3].map(() => server.upload(anna.token, task.body.id, file)));
  expect(results.map((r) => r.status).sort()).toEqual([200, 200, 201]);
});

it('limits the password attempts when changing the password and wiping', async () => {
  server = await TestServer.create({ loginRateLimitPerMinute: 3 });
  const anna = await server.addUser('anna', 'admin');
  for (const [url, body] of [
    ['/me/password', { current_password: 'falsch-falsch', new_password: 'neues-passwort-1' }],
    ['/wipe', { password: 'falsch-falsch' }],
  ] as const) {
    const status: number[] = [];
    for (let i = 0; i < 4; i++) status.push((await anna.req('POST', url, body)).status);
    expect(status).toEqual([403, 403, 403, 429]);
  }
});
