// The OpenAPI file is the contract: every route is documented, every documented route exists,
// and real responses match the documented schemas.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadSpec } from '../src/spec.ts';
import { expectValid, familySetup, type TestServer, type TestUser } from './helpers.ts';

const METHODS = ['get', 'post', 'put', 'patch', 'delete'];

function specRoutes(includePlanned: boolean): string[] {
  const result: string[] = [];
  for (const [path, item] of Object.entries(loadSpec().paths)) {
    if (!includePlanned && (item as Record<string, unknown>)['x-planned']) continue;
    for (const m of Object.keys(item)) if (METHODS.includes(m)) result.push(`${m.toUpperCase()} ${path}`);
  }
  return result.sort();
}

let server: TestServer;
let anna: TestUser;
let ben: TestUser;
beforeAll(async () => {
  ({ server, anna, ben } = await familySetup());
});
afterAll(async () => server.close());

describe('OpenAPI contract', () => {
  it('documents exactly the implemented routes', () => {
    const implemented = server.routes
      .filter((r) => r.url.startsWith('/api/v1/') && r.method !== 'HEAD')
      .map((r) => `${r.method} ${r.url.slice('/api/v1'.length).replace(/:(\w+)/g, '{$1}')}`)
      .sort();
    expect([...new Set(implemented)]).toEqual(specRoutes(false));
  });

  it('every documented operation has an operationId and declared responses', () => {
    for (const [path, item] of Object.entries(loadSpec().paths)) {
      for (const [m, op] of Object.entries(item)) {
        if (!METHODS.includes(m)) continue;
        const operation = op as { operationId?: string; responses?: object };
        expect(operation.operationId, `${m} ${path}`).toBeTruthy();
        expect(Object.keys(operation.responses ?? {}).length, `${m} ${path}`).toBeGreaterThan(0);
      }
    }
  });

  it('responses match the documented schemas', async () => {
    expectValid('Health', (await server.request('GET', '/health')).body);
    expectValid('Me', (await anna.req('GET', '/me')).body);
    for (const u of (await anna.req('GET', '/users')).body) expectValid('User', u);
    for (const d of (await anna.req('GET', '/devices')).body) expectValid('Device', d);

    const label = (await anna.req('POST', '/labels', { name: 'Einkauf', color: '#118866' })).body;
    expectValid('Label', label);
    const topic = (await anna.req('POST', '/topics', { name: 'Haus', shared: true, member_ids: [ben.id] })).body;
    expectValid('Topic', topic);
    const task = (
      await anna.req('POST', '/tasks', {
        title: 'Fenster putzen',
        topic_id: topic.id,
        label_ids: [label.id],
        due_date: '2026-11-22',
        due_time: '10:00',
        duration_min: 45,
        assignee_id: ben.id,
      })
    ).body;
    expectValid('Task', task);
    expectValid('Task', (await ben.req('PATCH', `/tasks/${task.id}`, { status: 'done' })).body);
    for (const t of (await ben.req('GET', '/tasks')).body) expectValid('Task', t);

    const invite = await anna.req('POST', '/invites', {});
    expectValid('CreatedInvite', invite.body);
    for (const i of (await anna.req('GET', '/invites')).body) expectValid('Invite', i);

    const login = await server.request('POST', '/auth/login', null, {
      username: 'ben',
      password: ben.password,
      device_name: 'Uhr',
      platform: 'wear',
    });
    expectValid('LoginResponse', login.body);

    const sync = await ben.req('POST', '/sync', { cursor: null, changes: [] });
    expectValid('SyncResponse', sync.body);
    expect(sync.body.items.map((i: { entity: string }) => i.entity).sort()).toEqual(
      ['label', 'task', 'topic', 'user', 'user'].sort(),
    );

    for (const res of [
      await anna.req('GET', `/tasks/${crypto.randomUUID()}`),
      await anna.req('POST', '/tasks', { title: '' }),
      await server.request('GET', '/me'),
    ]) {
      expectValid('Error', res.body);
    }
  });

  it('phase 2 responses (reminders, push, profile) match the documented schemas', async () => {
    expectValid('PushConfig', (await anna.req('GET', '/push/config')).body);
    expectValid('Me', (await anna.req('PATCH', '/me', { default_reminder_min: 30, allday_reminder_time: '08:00' })).body);
    const device = await anna.req('PATCH', `/devices/${anna.deviceId}`, { quiet_start: '22:00', quiet_end: '07:00', notify_days: [1, 2, 3, 4, 5] });
    expectValid('Device', device.body);
    expect(device.body).toMatchObject({ quiet_start: '22:00', quiet_end: '07:00', notify_days: [1, 2, 3, 4, 5] });
    const registered = await anna.req('PUT', `/devices/${anna.deviceId}/push`, {
      kind: 'webpush',
      endpoint: 'https://push.example/contract',
      keys: { p256dh: 'BPublicKey', auth: 'secret' },
    });
    expectValid('Device', registered.body);
    expect(registered.body.push_kind).toBe('webpush');
    expectValid('Device', (await anna.req('DELETE', `/devices/${anna.deviceId}/push`)).body);
    expectValid('Error', (await anna.req('POST', `/devices/${anna.deviceId}/push/test`)).body);

    const task = (await anna.req('POST', '/tasks', { title: 'Zahnarzt', due_date: '2026-11-24', due_time: '09:00' })).body;
    const phone = await anna.device('contract-phone');
    await phone.sync();
    await phone.client.create('reminder', { id: task.id, items: [{ offset_min: 60 }, { at: '2026-11-23T18:00' }], seq: 0 });
    await phone.sync();
    expect(phone.lastResponse!.results[0]!.status).toBe('applied');
    const laptop = await anna.device('contract-laptop');
    const response = await laptop.user.server.request('POST', '/sync', laptop.token, { cursor: null, changes: [] });
    expectValid('SyncResponse', response.body);
    const reminder = response.body.items.find((i: { entity: string }) => i.entity === 'reminder');
    expectValid('Reminder', reminder.data);
    expect(reminder.data.items).toEqual([{ offset_min: 60 }, { at: '2026-11-23T18:00' }]);
  });

  it('phase 3 inbox for devices without push matches the documented schemas', async () => {
    const polled = await anna.req('PUT', `/devices/${anna.deviceId}/push`, { kind: 'poll' });
    expectValid('Device', polled.body);
    expect(polled.body.push_kind).toBe('poll');
    expect((await anna.req('POST', `/devices/${anna.deviceId}/push/test`)).status).toBe(204);
    const inbox = await anna.req('GET', '/push/messages');
    expectValid('PushMessages', inbox.body);
    expect(inbox.body.messages).toHaveLength(1);
    expect((await anna.req('PUT', `/devices/${anna.deviceId}/push`, { kind: 'webpush' })).status).toBe(400);
    expect((await anna.req('PUT', `/devices/${anna.deviceId}/push`, { kind: 'poll', endpoint: 'https://x.example/1' })).status).toBe(400);
    expect((await anna.req('GET', '/push/messages?after=-1')).status).toBe(400);
  });

  it('rejects requests that do not match the schema', async () => {
    expect((await anna.req('POST', '/tasks', { title: 'x', unknown_field: 1 })).status).toBe(400);
    expect((await anna.req('POST', '/tasks', { title: 'x', due_date: '21.11.2026' })).status).toBe(400);
    expect((await anna.req('POST', '/tasks', { title: 'x', priority: 9 })).status).toBe(400);
    expect((await anna.req('POST', '/sync', { cursor: null, changes: [{ op_id: 'nope' }] })).status).toBe(400);
  });
});
