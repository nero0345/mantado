// The seven low findings of the security audit (D-130): each test describes the attack and
// checks that it no longer works.
import { afterEach, describe, expect, it } from 'vitest';
import { followUpId, uuid, type Attachment, type Comment, type Reminder, type Task } from '@family-tasks/shared';
import { familySetup, type TestDevice, type TestServer, type TestUser } from './helpers.ts';
import { loadConfig } from '../src/config.ts';
import { createWebPushSender, isPushServiceUrl, WEBPUSH_HOSTS } from '../src/notify/push.ts';

let server: TestServer;
afterEach(async () => server?.close());

async function setup() {
  const s = await familySetup();
  server = s.server;
  const cleo = await s.server.addUser('cleo');
  return { ...s, cleo };
}

async function createTask(user: TestUser, body: Record<string, unknown>): Promise<Task> {
  const res = await user.req('POST', '/tasks', body);
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body as Task;
}

async function comment(device: TestDevice, taskId: string, body: string): Promise<Comment> {
  const now = new Date(server.time).toISOString();
  const c: Comment = { id: uuid(), task_id: taskId, author_id: device.user.id, body, created_at: now, edited_at: null, deleted_at: null, seq: 0 };
  await device.client.create('comment', c);
  await device.sync();
  return c;
}

describe('task ids are lower case (follow-up collision)', () => {
  it('a case variant of another task id is refused, so the real follow-up still comes', async () => {
    const { anna, ben } = await setup();
    const series = await createTask(anna, { title: 'Müll raus', due_date: '2026-11-21', recurrence: 'FREQ=WEEKLY' });

    // Ben tries to take the follow-up slot with the upper-case twin of Anna's id.
    const twin = await ben.req('POST', '/tasks', { id: series.id.toUpperCase(), title: 'Gekapert' });
    expect(twin.status).toBe(400);
    const phone = await ben.device('ben');
    await phone.createTask({ id: series.id.toUpperCase(), title: 'Gekapert' });
    await expect(phone.sync()).rejects.toThrow(/must match pattern/);
    expect(server.ctx.db.prepare('SELECT COUNT(*) AS n FROM tasks WHERE id = ?').get(series.id.toUpperCase())).toEqual({ n: 0 });

    expect((await anna.req('PATCH', `/tasks/${series.id}`, { status: 'done' })).status).toBe(200);
    const next = await anna.req('GET', `/tasks/${followUpId(series.id)}`);
    expect(next.status).toBe(200);
    expect(next.body).toMatchObject({ title: 'Müll raus', series_id: series.id, due_date: '2026-11-28' });
  });
});

describe('deleting a topic does not undo a revocation', () => {
  it('a removed member does not get their old task back, nor what was written after', async () => {
    const { anna, ben } = await setup();
    const topic = (await anna.req('POST', '/topics', { name: 'Umzug', shared: true, member_ids: [ben.id] })).body;
    const bens = await createTask(ben, { title: 'Kartons besorgen', topic_id: topic.id });
    await anna.req('PATCH', `/topics/${topic.id}`, { member_ids: [] });
    const annaPhone = await anna.device('anna');
    await annaPhone.sync();
    await comment(annaPhone, bens.id, 'Neue Adresse: Lindenweg 4');

    expect((await anna.req('DELETE', `/topics/${topic.id}`)).status).toBe(204);

    expect((await ben.req('GET', `/tasks/${bens.id}`)).status).toBe(404);
    const benPhone = await ben.device('ben');
    await benPhone.sync();
    expect(benPhone.task(bens.id)).toBeUndefined();
    expect(benPhone.storage.all<Comment>('comment')).toEqual([]);
    // It lands in the Inbox of the topic owner instead.
    expect((await anna.req('GET', `/tasks/${bens.id}`)).body).toMatchObject({ topic_id: null, creator_id: anna.id });
  });

  it('a creator who still is a member keeps their task (D-040)', async () => {
    const { anna, ben } = await setup();
    const topic = (await anna.req('POST', '/topics', { name: 'Garten', shared: true, member_ids: [ben.id] })).body;
    const bens = await createTask(ben, { title: 'Hecke schneiden', topic_id: topic.id });
    expect((await anna.req('DELETE', `/topics/${topic.id}`)).status).toBe(204);
    expect((await ben.req('GET', `/tasks/${bens.id}`)).body).toMatchObject({ topic_id: null, creator_id: ben.id });
  });
});

describe('losing a task takes its comments, attachments and reminders along', () => {
  it('on the device of the former member, also when access comes back later', async () => {
    const { anna, ben } = await setup();
    const topic = (await anna.req('POST', '/topics', { name: 'Auto', shared: true, member_ids: [ben.id] })).body;
    const task = await createTask(anna, { title: 'TÜV', topic_id: topic.id });
    const annaPhone = await anna.device('anna');
    await annaPhone.sync();
    const note = await comment(annaPhone, task.id, 'Termin am Freitag');
    const fileId = uuid();
    expect((await server.upload(anna.token, task.id, { id: fileId, name: 'brief.txt', type: 'text/plain', data: Buffer.from('Brief') })).status).toBe(201);

    const benPhone = await ben.device('ben');
    await benPhone.client.create('reminder', { id: task.id, items: [{ offset_min: 30 }], seq: 0 } as Reminder);
    await benPhone.sync();
    expect(benPhone.storage.all<Comment>('comment').map((c) => c.id)).toEqual([note.id]);
    expect(benPhone.storage.all<Attachment>('attachment').map((a) => a.id)).toEqual([fileId]);
    expect(benPhone.storage.all<Reminder>('reminder').map((r) => r.id)).toEqual([task.id]);

    await anna.req('PATCH', `/topics/${topic.id}`, { member_ids: [] });
    await benPhone.sync();
    expect(benPhone.task(task.id)).toBeUndefined();
    expect(benPhone.storage.all<Comment>('comment')).toEqual([]);
    expect(benPhone.storage.all<Attachment>('attachment')).toEqual([]);
    expect(benPhone.storage.all<Reminder>('reminder')).toEqual([]);

    // Meanwhile Anna deletes both; then Ben is back in.
    await annaPhone.client.remove('comment', note.id);
    await annaPhone.sync();
    expect((await anna.req('DELETE', `/attachments/${fileId}`)).status).toBe(204);
    const later = await comment(annaPhone, task.id, 'Erledigt, Plakette ist dran');
    await anna.req('PATCH', `/topics/${topic.id}`, { member_ids: [ben.id] });
    await benPhone.sync();
    expect(benPhone.task(task.id)).toBeDefined();
    expect(benPhone.storage.all<Comment>('comment').map((c) => c.id)).toEqual([later.id]);
    expect(benPhone.storage.all<Attachment>('attachment')).toEqual([]);
    // His own reminder setting comes back with the task.
    expect(benPhone.storage.all<Reminder>('reminder')).toMatchObject([{ id: task.id, items: [{ offset_min: 30 }] }]);
  });
});

describe('request timeouts', () => {
  it('a request must arrive within 5 minutes, idle sockets close after 90 s', async () => {
    await setup();
    expect(server.app.server.requestTimeout).toBe(300_000);
    expect(server.app.initialConfig.connectionTimeout).toBe(90_000);
    expect(server.app.server.maxConnections).toBe(1024);
  });
});

describe('push subscriptions point at a push service (D-131)', () => {
  it('other hosts are refused when registering, and never sent to', async () => {
    const { anna } = await setup();
    const register = (endpoint: string) =>
      anna.req('PUT', `/devices/${anna.deviceId}/push`, { kind: 'webpush', endpoint, keys: { p256dh: 'BKey', auth: 'secret' } });
    for (const endpoint of [
      'https://192.168.1.10/api/webhook',
      'https://router.fritz.box/login',
      'https://fcm.googleapis.com.evil.example/x',
      'https://fcm.googleapis.com:8443/fcm/send/x',
      'https://user@fcm.googleapis.com/fcm/send/x',
      'https://notify.windows.com/w/x',
      'https://google.com/fcm/send/x',
      'https://jmt17.google.com.evil.example/x',
    ]) {
      expect((await register(endpoint)).status, endpoint).toBe(400);
    }
    for (const endpoint of [
      'https://fcm.googleapis.com/fcm/send/abc',
      'https://jmt17.google.com/fcm/send/abc',
      'https://updates.push.services.mozilla.com/wpush/v2/abc',
      'https://web.push.apple.com/QAbc',
      'https://wns2-par02p.notify.windows.com/w/?token=abc',
    ]) {
      expect((await register(endpoint)).status, endpoint).toBe(200);
    }
  });

  it('the refusal names the host to allow, never the rest of the address (D-183)', async () => {
    const { anna } = await setup();
    const res = await anna.req('PUT', `/devices/${anna.deviceId}/push`, {
      kind: 'webpush',
      endpoint: 'https://push.browser.example/send/secret-subscription-id',
      keys: { p256dh: 'BKey', auth: 'secret' },
    });
    expect(res.status).toBe(400);
    const text = JSON.stringify(res.body);
    expect(text).toContain('endpoint is not a known push service: push.browser.example (WEBPUSH_EXTRA_HOSTS)');
    expect(text).not.toContain('secret-subscription-id');
  });

  it('extra hosts come from WEBPUSH_EXTRA_HOSTS', () => {
    expect(loadConfig({ WEBPUSH_EXTRA_HOSTS: 'push.example.org, .autopush.lan' }).pushHosts).toEqual([
      ...WEBPUSH_HOSTS,
      'push.example.org',
      '.autopush.lan',
    ]);
    expect(isPushServiceUrl('https://a.autopush.lan/x', ['.autopush.lan'])).toBe(true);
    expect(isPushServiceUrl('https://autopush.lan/x', ['.autopush.lan'])).toBe(false);
  });

  it('a subscription stored before is not sent to either', async () => {
    const sender = createWebPushSender({ publicKey: 'x', privateKey: 'y' }, 'mailto:t@localhost', 1000, WEBPUSH_HOSTS);
    const result = await sender.send(
      { endpoint: 'https://192.168.1.10/hook', keys: { p256dh: 'a', auth: 'b' } },
      { type: 'test', title: 't', body: 'b' } as never,
      { ttlSeconds: 60, urgency: 'normal' },
    );
    expect(result).toEqual({ outcome: 'failed', error: 'endpoint is not a known push service' });
  });
});
