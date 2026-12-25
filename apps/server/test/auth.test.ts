import { afterEach, describe, expect, it } from 'vitest';
import { PRIVATE_PROXIES, trustProxy } from '../src/config.ts';
import { TestServer, familySetup } from './helpers.ts';

let server: TestServer;
afterEach(async () => server?.close());

describe('accounts', () => {
  it('creates the first admin from the environment and has no open registration', async () => {
    server = await TestServer.create({ admin: { username: 'clara', password: 'sehr-geheim-123', displayName: 'Clara' } });
    const login = await server.request('POST', '/auth/login', null, {
      username: 'clara',
      password: 'sehr-geheim-123',
      device_name: 'Browser',
      platform: 'web',
    });
    expect(login.status).toBe(200);
    expect(login.body.user).toMatchObject({ username: 'clara', display_name: 'Clara', role: 'admin' });
    // Without a token nobody can create accounts.
    expect((await server.request('POST', '/users', null, { username: 'x', display_name: 'x', password: 'xxxxxxxxxxxx' })).status).toBe(401);
  });

  it('requires a token even for encoded or absolute-form API paths', async () => {
    const s = await familySetup();
    server = s.server;
    const paths = ['/%61pi/v1/users', '/%61pi/v1/labels', '/api/v1/%75sers', 'http://mantado.test/api/v1/users', '/%61pi/v1/push/config'];
    for (const url of paths) {
      const res = await server.app.inject({ method: 'GET', url });
      expect(res.statusCode, url).not.toBe(200);
      expect(res.body, url).not.toContain('anna');
    }
    // The same routes still work with a token, and public routes stay public.
    const token = await s.anna.login();
    expect((await server.app.inject({ method: 'GET', url: '/%61pi/v1/users', headers: { authorization: `Bearer ${token}` } })).statusCode).toBe(200);
    expect((await server.request('GET', '/health')).status).toBe(200);
  });

  it('makes the very first user an admin even if "user" was requested', async () => {
    server = await TestServer.create();
    const first = await server.addUser('first', 'user');
    expect((await first.req('GET', '/me')).body.role).toBe('admin');
    const second = await server.addUser('second', 'user');
    expect((await second.req('GET', '/me')).body.role).toBe('user');
  });

  it('only admins create users and invites', async () => {
    const s = await familySetup();
    server = s.server;
    const body = { username: 'cleo', display_name: 'Cleo', password: 'cleo-password-1' };
    expect((await s.ben.req('POST', '/users', body)).status).toBe(403);
    expect((await s.ben.req('POST', '/invites', {})).status).toBe(403);
    const created = await s.anna.req('POST', '/users', body);
    expect(created.status).toBe(201);
    expect((await s.anna.req('POST', '/users', body)).status).toBe(409);
    expect((await s.anna.req('GET', '/users')).body).toHaveLength(3);
  });

  it('invite codes work once and expire', async () => {
    const s = await familySetup();
    server = s.server;
    const invite = (await s.anna.req('POST', '/invites', { expires_in_hours: 1 })).body;
    const accept = (username: string, code = invite.code) =>
      s.server.request('POST', '/auth/invite/accept', null, {
        code,
        username,
        display_name: username,
        password: 'ein-langes-passwort',
        device_name: 'Handy',
        platform: 'android',
      });
    const ok = await accept('dora');
    expect(ok.status).toBe(201);
    expect(ok.body.user).toMatchObject({ username: 'dora', role: 'user' });
    expect((await accept('eve')).status).toBe(404);

    const second = (await s.anna.req('POST', '/invites', { expires_in_hours: 1 })).body;
    s.server.advance(2 * 3_600_000);
    expect((await accept('eve', second.code)).status).toBe(404);
  });

  it('keeps several invites open at once, each for one person, and lists and withdraws them', async () => {
    const s = await familySetup();
    server = s.server;
    const [a, b, c] = [
      (await s.anna.req('POST', '/invites', {})).body,
      (await s.anna.req('POST', '/invites', {})).body,
      (await s.anna.req('POST', '/invites', {})).body,
    ];
    expect((await s.anna.req('GET', '/invites')).body.map((i: { id: string }) => i.id)).toEqual([a.id, b.id, c.id]);
    const accept = (username: string, code: string) =>
      s.server.request('POST', '/auth/invite/accept', null, {
        code,
        username,
        display_name: username,
        password: 'ein-langes-passwort',
        device_name: 'Handy',
        platform: 'android',
      });
    // Used in any order, each still works after the others.
    expect((await accept('dora', b.code)).status).toBe(201);
    expect((await accept('eve', a.code)).status).toBe(201);
    expect((await s.anna.req('GET', '/invites')).body.map((i: { id: string }) => i.id)).toEqual([c.id]);
    expect((await s.anna.req('DELETE', `/invites/${c.id}`)).status).toBe(204);
    expect((await accept('fritz', c.code)).status).toBe(404);
    expect((await s.anna.req('GET', '/invites')).body).toEqual([]);
    // A used invite can no longer be withdrawn.
    expect((await s.anna.req('DELETE', `/invites/${a.id}`)).status).toBe(404);
  });

  it('keeps at least one active admin', async () => {
    const s = await familySetup();
    server = s.server;
    expect((await s.anna.req('PATCH', `/users/${s.anna.id}`, { role: 'user' })).status).toBe(409);
    expect((await s.anna.req('PATCH', `/users/${s.ben.id}`, { role: 'admin', current_password: s.anna.password })).status).toBe(200);
    expect((await s.anna.req('PATCH', `/users/${s.anna.id}`, { role: 'user' })).status).toBe(200);
  });

  it('one invite makes one account, however many requests redeem it at once (D-201)', async () => {
    const s = await familySetup();
    server = s.server;
    const invite = (await s.anna.req('POST', '/invites', { role: 'admin', current_password: s.anna.password })).body;
    const names = ['dora', 'eve', 'fritz'];
    const results = await Promise.all(
      names.map((username) =>
        s.server.request('POST', '/auth/invite/accept', null, {
          code: invite.code, username, display_name: username, password: 'ein-langes-passwort', device_name: 'x', platform: 'web',
        }),
      ),
    );
    expect(results.map((r) => r.status).sort()).toEqual([201, 409, 409]);
    const logins = await Promise.all(
      names.map((username) => s.server.request('POST', '/auth/login', null, { username, password: 'ein-langes-passwort', device_name: 'x', platform: 'web' })),
    );
    expect(logins.map((r) => r.status).sort()).toEqual([200, 401, 401]);
    expect((await s.anna.req('GET', '/users')).body).toHaveLength(3);
  });

  it('asks for the own password before handing out admin rights or setting a password (D-201)', async () => {
    const s = await familySetup();
    server = s.server;
    const { anna, ben } = s;
    const cleo = await server.addUser('cleo', 'admin');
    const account = { username: 'mallory', display_name: 'M', password: 'ein-langes-passwort', role: 'admin' };
    const requests: [string, string, object][] = [
      ['POST', '/users', account],
      ['PATCH', `/users/${ben.id}`, { role: 'admin' }],
      ['POST', '/invites', { role: 'admin' }],
      ['POST', `/users/${ben.id}/password`, { new_password: 'ganz-neues-passwort' }],
      ['POST', `/users/${anna.id}/password`, { new_password: 'ganz-neues-passwort' }],
      ['PATCH', `/users/${cleo.id}`, { disabled: false }],
    ];
    expect((await anna.req('PATCH', `/users/${cleo.id}`, { disabled: true })).status).toBe(200);
    for (const [method, url, body] of requests) {
      const missing = await anna.req(method, url, body);
      expect([url, missing.status, missing.body.error.code]).toEqual([url, 403, 'password_required']);
      const wrong = await anna.req(method, url, { ...body, current_password: 'falsch-falsch' });
      expect([url, wrong.status, wrong.body.error.code]).toEqual([url, 403, 'password_wrong']);
    }
    expect((await anna.req('GET', '/users')).body.map((u: { username: string; role: string }) => [u.username, u.role])).toEqual([
      ['anna', 'admin'],
      ['ben', 'user'],
      ['cleo', 'admin'],
    ]);
    expect((await ben.req('GET', '/me')).status).toBe(200);
    for (const [method, url, body] of requests) {
      if (url === `/users/${anna.id}/password`) continue;
      expect((await anna.req(method, url, { ...body, current_password: anna.password })).status, url).toBeLessThan(300);
    }
    // What gives no admin rights goes on without a password, also from older apps.
    expect((await anna.req('PATCH', `/users/${ben.id}`, { role: 'user' })).status).toBe(200);
    expect((await anna.req('POST', '/invites', {})).status).toBe(201);
  });

  it('limits the attempts at the password, but not the requests without one', async () => {
    server = await TestServer.create({ loginRateLimitPerMinute: 3 });
    const anna = await server.addUser('anna', 'admin');
    for (let i = 0; i < 6; i++) expect((await anna.req('POST', '/invites', {})).status).toBe(201);
    const guess = () => anna.req('POST', '/invites', { role: 'admin', current_password: 'falsch-falsch' });
    for (let i = 0; i < 3; i++) expect((await guess()).status).toBe(403);
    expect((await guess()).status).toBe(429);
  });

  it('disabling a user locks out all of their devices', async () => {
    const s = await familySetup();
    server = s.server;
    expect((await s.ben.req('GET', '/me')).status).toBe(200);
    await s.anna.req('PATCH', `/users/${s.ben.id}`, { disabled: true });
    expect((await s.ben.req('GET', '/me')).status).toBe(401);
    await expect(s.ben.login()).rejects.toThrow('login failed');
  });
});

describe('login and device tokens', () => {
  it('rejects wrong credentials without revealing whether the user exists', async () => {
    const s = await familySetup();
    server = s.server;
    const attempt = (username: string) =>
      s.server.request('POST', '/auth/login', null, { username, password: 'falsch', device_name: 'x', platform: 'web' });
    const wrongPassword = await attempt('anna');
    const unknownUser = await attempt('niemand');
    expect(wrongPassword.status).toBe(401);
    expect(unknownUser.status).toBe(401);
    expect(wrongPassword.body).toEqual(unknownUser.body);
  });

  it('requires a token for everything except health, login and invites', async () => {
    server = await TestServer.create();
    expect((await server.request('GET', '/health')).status).toBe(200);
    for (const [method, url] of [
      ['GET', '/me'],
      ['GET', '/tasks'],
      ['POST', '/sync'],
      ['GET', '/devices'],
      ['GET', '/events'],
    ] as const) {
      expect((await server.request(method, url, 'mtd_invalid', method === 'POST' ? { cursor: null, changes: [] } : undefined)).status).toBe(401);
      expect((await server.request(method, url)).status).toBe(401);
    }
  });

  it('issues one token per device; a lost device can be blocked', async () => {
    const s = await familySetup();
    server = s.server;
    const phone = await s.anna.device('Handy');
    const laptopToken = s.anna.token;
    const devices = (await s.anna.req('GET', '/devices')).body as { id: string; name: string; current: boolean }[];
    expect(devices.map((d) => d.name).sort()).toEqual(['Handy', 'test']);
    const phoneId = devices.find((d) => d.name === 'Handy')!.id;

    expect((await s.anna.req('POST', `/devices/${phoneId}/revoke`)).status).toBe(204);
    expect((await s.server.request('GET', '/me', phone.token)).status).toBe(401);
    await expect(phone.sync()).rejects.toThrow('401');
    expect((await s.server.request('GET', '/me', laptopToken)).status).toBe(200);

    // Others cannot block foreign devices (and cannot even see that they exist).
    const benDevices = (await s.ben.req('GET', '/devices')).body as { id: string }[];
    expect((await s.anna.req('POST', `/devices/${benDevices[0]!.id}/revoke`)).status).toBe(204); // anna is admin
    expect((await s.ben.req('GET', '/me')).status).toBe(401);
  });

  it('non-admins cannot block devices of other users', async () => {
    const s = await familySetup();
    server = s.server;
    const annaDevices = (await s.anna.req('GET', '/devices')).body as { id: string }[];
    expect((await s.ben.req('POST', `/devices/${annaDevices[0]!.id}/revoke`)).status).toBe(404);
    expect((await s.anna.req('GET', '/me')).status).toBe(200);
  });

  it('rotates the token on refresh and revokes it on logout', async () => {
    const s = await familySetup();
    server = s.server;
    const old = s.anna.token;
    const refreshed = await s.anna.req('POST', '/auth/refresh');
    expect(refreshed.status).toBe(200);
    expect((await s.server.request('GET', '/me', old)).status).toBe(401);
    s.anna.token = refreshed.body.token;
    expect((await s.anna.req('GET', '/me')).status).toBe(200);
    expect((await s.anna.req('POST', '/auth/logout')).status).toBe(204);
    expect((await s.anna.req('GET', '/me')).status).toBe(401);
  });

  it('changing the password signs out the other devices', async () => {
    const s = await familySetup();
    server = s.server;
    const phone = await s.anna.device('Handy');
    const res = await s.anna.req('POST', '/me/password', { current_password: s.anna.password, new_password: 'ganz-neues-passwort' });
    expect(res.status).toBe(204);
    expect((await s.server.request('GET', '/me', phone.token)).status).toBe(401);
    expect((await s.anna.req('GET', '/me')).status).toBe(200);
    expect((await s.anna.req('POST', '/me/password', { current_password: 'falsch', new_password: 'noch-ein-passwort' })).status).toBe(403);
  });

  it('rate-limits login attempts', async () => {
    server = await TestServer.create({ loginRateLimitPerMinute: 3 });
    const statuses = [];
    for (let i = 0; i < 5; i++) {
      statuses.push(
        (await server.request('POST', '/auth/login', null, { username: 'a', password: 'b', device_name: 'c', platform: 'web' })).status,
      );
    }
    expect(statuses).toEqual([401, 401, 401, 429, 429]);
  });

  it('does not let internet clients pick their IP via X-Forwarded-For (D-129)', async () => {
    server = await TestServer.create({ loginRateLimitPerMinute: 3, trustProxy: trustProxy(undefined) });
    const login = (remoteAddress: string, forwarded: string) =>
      server.app.inject({
        method: 'POST',
        url: '/api/v1/auth/login',
        remoteAddress,
        headers: { 'x-forwarded-for': forwarded },
        payload: { username: 'a', password: 'b', device_name: 'c', platform: 'web' },
      });
    // A direct client on a public address rotates the header: it still lands in one bucket.
    const direct = [];
    for (let i = 0; i < 5; i++) direct.push((await login('203.0.113.7', `198.51.100.${i}`)).statusCode);
    expect(direct).toEqual([401, 401, 401, 429, 429]);
    // Behind a proxy in the Docker network each real client keeps its own bucket.
    for (let i = 0; i < 3; i++) expect((await login('172.18.0.2', '198.51.100.50')).statusCode).toBe(401);
    expect((await login('172.18.0.2', '198.51.100.50')).statusCode).toBe(429);
    expect((await login('172.18.0.2', '198.51.100.51')).statusCode).toBe(401);
  });

  it('parses TRUST_PROXY', () => {
    expect(trustProxy(undefined)).toEqual(PRIVATE_PROXIES);
    expect(trustProxy('true')).toEqual(PRIVATE_PROXIES);
    expect(trustProxy('false')).toBe(false);
    expect(trustProxy('all')).toBe(true);
    expect(trustProxy('10.0.0.5, 172.16.0.0/12')).toEqual(['10.0.0.5', '172.16.0.0/12']);
    expect(() => trustProxy('2')).toThrow(/hop counts/);
  });
});
