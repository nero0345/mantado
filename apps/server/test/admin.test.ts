// mantado-admin (D-133): the way back in when the only admin forgot the password.
import { afterEach, describe, expect, it } from 'vitest';
import { randomPassword, runAdmin, USAGE } from '../src/admin/commands.ts';
import { TestServer } from './helpers.ts';

let server: TestServer;
afterEach(async () => server?.close());

function capture() {
  const out: string[] = [];
  const err: string[] = [];
  return { out, err, io: { out: (l: string) => out.push(l), err: (l: string) => err.push(l) } };
}

describe('mantado-admin', () => {
  it('reset-password sets a new password, signs out all devices and the old password stops working', async () => {
    server = await TestServer.create();
    const anna = await server.addUser('anna', 'admin');
    const ben = await server.addUser('ben');
    const { out, io } = capture();

    const code = await runAdmin(['reset-password', 'ANNA'], server.ctx.db, () => server.time, io);

    expect(code).toBe(0);
    const password = /Neues Passwort für anna: (\S+)$/.exec(out[0]!)?.[1];
    expect(password).toMatch(/^[A-Za-z0-9]{16}$/);
    expect((await anna.req('GET', '/me')).status).toBe(401);
    expect((await ben.req('GET', '/me')).status).toBe(200);
    const login = (pw: string) =>
      server.request('POST', '/auth/login', null, { username: 'anna', password: pw, device_name: 'neu', platform: 'web' });
    expect((await login(anna.password)).status).toBe(401);
    const res = await login(password!);
    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ username: 'anna', role: 'admin' });
  });

  it('users lists all accounts with role and status', async () => {
    server = await TestServer.create();
    const anna = await server.addUser('anna', 'admin');
    const ben = await server.addUser('ben');
    expect((await anna.req('PATCH', `/users/${ben.id}`, { disabled: true })).status).toBe(200);
    const { out, io } = capture();
    expect(await runAdmin(['users'], server.ctx.db, () => server.time, io)).toBe(0);
    expect(out).toEqual(['anna (anna) admin', 'ben (ben) user, deaktiviert']);
  });

  it('unknown names and commands are explained, nothing changes', async () => {
    server = await TestServer.create();
    const anna = await server.addUser('anna', 'admin');
    const { err, io } = capture();
    expect(await runAdmin(['reset-password', 'niemand'], server.ctx.db, () => server.time, io)).toBe(1);
    expect(err[0]).toContain('Kein Konto');
    expect(await runAdmin(['reset-password'], server.ctx.db, () => server.time, io)).toBe(2);
    expect(await runAdmin([], server.ctx.db, () => server.time, io)).toBe(2);
    expect(err.at(-1)).toBe(USAGE);
    expect((await anna.req('GET', '/me')).status).toBe(200);
  });

  it('random passwords differ and meet the minimum length', () => {
    const a = randomPassword();
    expect(a.length).toBeGreaterThanOrEqual(10);
    expect(randomPassword()).not.toBe(a);
  });
});
