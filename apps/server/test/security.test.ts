// Second factor (D-193), access keys (D-192) and the backup status (D-191).
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { runAdmin } from '../src/admin/commands.ts';
import { base32, currentStep, fromBase32, totpCode } from '../src/auth/totp.ts';
import { BACKUP_SCRIPT_VERSION, readBackupStatus } from '../src/backup.ts';
import { keyMayCall } from '../src/routes/security.ts';
import { expectValid, TestServer, type TestUser } from './helpers.ts';

let server: TestServer;
let anna: TestUser;
let ben: TestUser;
let dir: string;
beforeEach(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mantado-security-'));
  server = await TestServer.create({ dataDir: dir });
  anna = await server.addUser('anna', 'admin');
  ben = await server.addUser('ben');
});
afterEach(async () => {
  await server.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

const login = (user: TestUser, name: string, code?: string, password = user.password) =>
  server.request('POST', '/auth/login', null, { username: name, password, device_name: 'neu', platform: 'web', ...(code ? { code } : {}) });

describe('codes', () => {
  it('match the test vectors of RFC 6238', () => {
    const secret = base32(Buffer.from('12345678901234567890'));
    expect(fromBase32(secret).toString()).toBe('12345678901234567890');
    // The RFC lists eight digits; the apps use the last six.
    for (const [seconds, code] of [[59, '287082'], [1111111109, '081804'], [1234567890, '005924'], [20000000000, '353130']] as const) {
      expect(totpCode(secret, currentStep(seconds * 1000))).toBe(code);
    }
  });
});

describe('second factor (D-193)', () => {
  async function turnOn(user: TestUser) {
    const setup = await user.req('POST', '/me/2fa/setup', { password: user.password });
    expectValid('TwoFactorSetup', setup.body);
    const code = () => totpCode(setup.body.secret, currentStep(server.time));
    const res = await user.req('POST', '/me/2fa/enable', { code: code() });
    expect(res.status).toBe(200);
    expectValid('TwoFactorEnabled', res.body);
    return { code, recovery: res.body.recovery_codes as string[] };
  }

  it('asks for the code at sign-in once it is confirmed', async () => {
    expect((await ben.req('POST', '/me/2fa/setup', { password: 'falsch-falsch' })).status).toBe(403);
    await ben.req('POST', '/me/2fa/setup', { password: ben.password });
    expect((await ben.req('POST', '/me/2fa/enable', { code: '000000' })).status).toBe(403);
    // Not confirmed: signing in works as before.
    expect((await login(ben, 'ben')).status).toBe(200);

    const { code } = await turnOn(ben);
    expect((await ben.req('GET', '/me/2fa')).body).toEqual({ enabled: true, recovery_codes_left: 10 });
    expect((await ben.req('POST', '/me/2fa/setup', { password: ben.password })).status).toBe(409);
    expect((await login(ben, 'ben')).body.error.code).toBe('code_required');
    // A wrong password does not reveal that there is a second factor.
    expect((await login(ben, 'ben', undefined, 'falsch-falsch')).body.error.code).toBe('unauthorized');
    // The code used for the setup is used up.
    expect((await login(ben, 'ben', code())).body.error.code).toBe('code_invalid');
    server.advance(30_000);
    expect((await login(ben, 'ben', code())).status).toBe(200);
    expect((await login(ben, 'ben', code())).body.error.code).toBe('code_invalid');
    // Others are not affected.
    expect((await login(anna, 'anna')).status).toBe(200);
  });

  it('accepts each recovery code once, however it is typed', async () => {
    const { recovery } = await turnOn(ben);
    expect(new Set(recovery).size).toBe(10);
    expect((await login(ben, 'ben', recovery[0]!.toUpperCase().replace('-', ' '))).status).toBe(200);
    expect((await login(ben, 'ben', recovery[0]!)).status).toBe(401);
    expect((await ben.req('GET', '/me/2fa')).body.recovery_codes_left).toBe(9);
  });

  it('stops guessing after ten wrong codes, for a quarter of an hour', async () => {
    const { code } = await turnOn(ben);
    for (let i = 0; i < 10; i++) expect((await login(ben, 'ben', 'abcdef')).status).toBe(401);
    server.advance(60_000);
    expect((await login(ben, 'ben', code())).status).toBe(429);
    server.advance(15 * 60_000);
    expect((await login(ben, 'ben', code())).status).toBe(200);
  });

  it('locks longer with every further wrong code, until the password is changed', async () => {
    const { code } = await turnOn(ben);
    for (let i = 0; i < 10; i++) await login(ben, 'ben', 'abcdef');
    server.advance(16 * 60_000);
    expect((await login(ben, 'ben', 'abcdef')).status).toBe(401);
    server.advance(16 * 60_000);
    expect((await login(ben, 'ben', code())).status).toBe(429);
    await ben.req('POST', '/me/password', { current_password: ben.password, new_password: 'ganz-neues-passwort' });
    expect((await login(ben, 'ben', code(), 'ganz-neues-passwort')).status).toBe(200);
  });

  it('is turned off with password and code, by an admin, or on the command line', async () => {
    const { recovery } = await turnOn(ben);
    expect((await ben.req('POST', '/me/2fa/disable', { password: ben.password, code: 'abcdef' })).status).toBe(403);
    expect((await ben.req('POST', '/me/2fa/disable', { password: 'falsch-falsch', code: recovery[0] })).status).toBe(403);
    expect((await ben.req('POST', '/me/2fa/disable', { password: ben.password, code: recovery[0] })).status).toBe(204);
    expect((await login(ben, 'ben')).status).toBe(200);

    await turnOn(ben);
    await anna.req('POST', `/users/${ben.id}/password`, { new_password: 'ganz-neues-passwort', current_password: anna.password });
    expect((await login(ben, 'ben', undefined, 'ganz-neues-passwort')).status).toBe(200);

    await turnOn(anna);
    // Resetting the own password this way keeps the second factor.
    await anna.req('POST', `/users/${anna.id}/password`, { new_password: 'ganz-neues-passwort', current_password: anna.password });
    expect((await login(anna, 'anna', undefined, 'ganz-neues-passwort')).body.error.code).toBe('code_required');
    const out: string[] = [];
    await runAdmin(['reset-password', 'anna'], server.ctx.db, () => server.time, { out: (l) => out.push(l), err: () => {} });
    expect((await login(anna, 'anna', undefined, out[0]!.split(': ')[1]!)).status).toBe(200);
  });
});

describe('access keys (D-192)', () => {
  it('may use tasks, projects and labels, and nothing else', async () => {
    expect((await ben.req('POST', '/me/keys', { name: 'HA', password: 'falsch-falsch' })).status).toBe(403);
    const created = await ben.req('POST', '/me/keys', { name: 'Home Assistant', password: ben.password });
    expect(created.status).toBe(201);
    expectValid('CreatedAccessKey', created.body);
    const key = created.body.token as string;
    const call = (method: string, url: string, body?: unknown) => server.request(method as 'GET', url, key, body as object);

    const task = await call('POST', '/tasks', { title: 'Wäsche aufhängen' });
    expect(task.status).toBe(201);
    expect((await ben.req('GET', `/tasks/${task.body.id}`)).body.title).toBe('Wäsche aufhängen');
    expect((await call('GET', '/tasks?include_done=false')).body).toHaveLength(1);
    expect((await call('GET', '/me')).status).toBe(200);
    for (const [m, url, body] of [
      ['PATCH', '/me', { display_name: 'X' }],
      ['GET', '/users'],
      ['GET', '/devices'],
      ['GET', '/me/keys'],
      ['POST', '/me/keys', { name: 'zwei', password: ben.password }],
      ['POST', '/me/2fa/setup', { password: ben.password }],
      ['POST', '/me/password', { current_password: ben.password, new_password: 'ganz-neues-passwort' }],
      ['POST', '/sync', { cursor: null, changes: [] }],
      ['POST', '/auth/refresh'],
    ] as const) {
      expect((await call(m, url, body)).status, `${m} ${url}`).toBe(403);
    }

    const keys = (await ben.req('GET', '/me/keys')).body;
    expect(keys).toHaveLength(1);
    expectValid('AccessKey', keys[0]);
    expect((await anna.req('GET', '/me/keys')).body).toEqual([]);
    // Not among the devices, but withdrawn the same way.
    expect((await ben.req('GET', '/devices')).body.map((d: { name: string }) => d.name)).not.toContain('Home Assistant');
    expect((await ben.req('POST', `/devices/${created.body.id}/revoke`)).status).toBe(204);
    expect((await call('GET', '/tasks')).status).toBe(401);
    expect((await ben.req('GET', '/me/keys')).body).toEqual([]);
  });
});

describe('read-only access keys (D-192)', () => {
  it('see tasks but change nothing', async () => {
    const created = await ben.req('POST', '/me/keys', { name: 'Anzeige', password: ben.password, read_only: true });
    expect(created.body.read_only).toBe(true);
    expect((await ben.req('GET', '/me/keys')).body[0].read_only).toBe(true);
    const task = (await ben.req('POST', '/tasks', { title: 'Wäsche' })).body;
    const call = (method: string, url: string, body?: object) => server.request(method as 'GET', url, created.body.token, body);
    expect((await call('GET', '/tasks')).body).toHaveLength(1);
    expect((await call('GET', `/tasks/${task.id}`)).status).toBe(200);
    expect((await call('POST', '/tasks', { title: 'X' })).status).toBe(403);
    expect((await call('PATCH', `/tasks/${task.id}`, { title: 'X' })).status).toBe(403);
    expect((await call('DELETE', `/tasks/${task.id}`)).status).toBe(403);
  });

  // A new route below these paths is open to keys: look at it before adding it here.
  it('reach exactly these routes', () => {
    const open = (readOnly: boolean) =>
      server.routes.filter((r) => r.method !== 'HEAD' && r.method !== 'OPTIONS' && keyMayCall(r.method, r.url, readOnly)).map((r) => `${r.method} ${r.url.replace('/api/v1', '')}`).sort();
    expect(open(false)).toMatchInlineSnapshot(`
      [
        "DELETE /labels/:id",
        "DELETE /tasks/:id",
        "DELETE /topics/:id",
        "GET /labels",
        "GET /me",
        "GET /tasks",
        "GET /tasks/:id",
        "GET /tasks/:id/history",
        "GET /topics",
        "GET /topics/:id",
        "PATCH /labels/:id",
        "PATCH /tasks/:id",
        "PATCH /topics/:id",
        "POST /labels",
        "POST /tasks",
        "POST /tasks/:id/attachments",
        "POST /topics",
      ]
    `);
    expect(open(true)).toEqual(open(false).filter((r) => r.startsWith('GET ')));
  });
});

describe('backup status (D-191)', () => {
  const noteBackup = () =>
    fs.writeFileSync(path.join(dir, 'last-backup.json'), JSON.stringify({ at: new Date(server.time).toISOString(), size_bytes: 1234 }));
  const DAY = 86_400_000;

  it('is for admins and knows nothing without the file', async () => {
    expect((await ben.req('GET', '/backup')).status).toBe(403);
    const res = await anna.req('GET', '/backup');
    expectValid('BackupStatus', res.body);
    expect(res.body).toEqual({ last_at: null, size_bytes: null, warn_after_days: 3, overdue: false, script_outdated: false });
    fs.writeFileSync(path.join(dir, 'last-backup.json'), 'kaputt');
    expect((await anna.req('GET', '/backup')).body.last_at).toBeNull();
  });

  it('notices an older backup.sh (D-197)', () => {
    const outdated = (script_version: number | undefined, current: number) => {
      fs.writeFileSync(path.join(dir, 'last-backup.json'), JSON.stringify({ at: new Date(server.time).toISOString(), size_bytes: 1, script_version }));
      return readBackupStatus(dir, 3, server.time, current).script_outdated;
    };
    expect(outdated(undefined, 1)).toBe(false);
    expect(outdated(undefined, 2)).toBe(true);
    expect(outdated(1, 2)).toBe(true);
    expect(outdated(2, 2)).toBe(false);
    expect(outdated(3, 2)).toBe(false);
  });

  it('knows the version of the scripts in deploy/', () => {
    const script = (name: string) => fs.readFileSync(new URL(`../../../deploy/${name}`, import.meta.url), 'utf8');
    expect(Number(/^SCRIPT_VERSION=(\d+)$/m.exec(script('backup.sh'))?.[1])).toBe(BACKUP_SCRIPT_VERSION);
    // Fails on every change to the scripts. Do servers need the new ones? Then raise the version in
    // backup.sh and src/backup.ts first. Update the hash either way.
    expect(createHash('sha256').update(script('backup.sh')).update(script('restore.sh')).digest('hex').slice(0, 16)).toBe('9c4b8a27793fb468');
  });

  it('warns the admins once a week when the backups stop', async () => {
    for (const u of [anna, ben]) {
      await u.req('PUT', `/devices/${u.deviceId}/push`, { kind: 'webpush', endpoint: `https://push.example/${u.id}`, keys: { p256dh: 'k', auth: 'a' } });
    }
    const tick = async () => {
      await server.ctx.notifier.tick();
      return server.push.take();
    };
    noteBackup();
    server.advance(2 * DAY);
    expect(await tick()).toEqual([]);
    server.advance(2 * DAY);
    const sent = await tick();
    expect(sent.map((s) => s.endpoint)).toEqual([`https://push.example/${anna.id}`]);
    expect(sent[0]!.message).toMatchObject({ type: 'system', body: 'Das letzte Backup von Mantado ist 4 Tage alt.', url: '/settings/backup' });
    expectValid('NotificationMessage', sent[0]!.message);
    server.advance(DAY);
    expect(await tick()).toEqual([]);
    server.advance(3 * DAY);
    expect(await tick()).toHaveLength(1);
    noteBackup();
    server.advance(DAY);
    expect(await tick()).toEqual([]);
    expect((await anna.req('GET', '/backup')).body).toMatchObject({ size_bytes: 1234, overdue: false });
  });
});
