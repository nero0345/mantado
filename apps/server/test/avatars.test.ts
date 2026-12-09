// Profile photos (D-167) and project symbols (D-166).
import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { expectValid, TestServer, type TestUser } from './helpers.ts';

let server: TestServer;
let anna: TestUser;
let ben: TestUser;

beforeEach(async () => {
  server = await TestServer.create();
  anna = await server.addUser('anna', 'admin');
  ben = await server.addUser('ben');
});
afterEach(async () => server.close());

async function users(user: TestUser) {
  const res = await user.req('POST', '/sync', { cursor: null, changes: [], limit: 1000 });
  return (res.body.items as any[]).filter((i) => i.entity === 'user').map((i) => i.data);
}

describe('profile photos', () => {
  it('crops to a square, syncs the version and serves the picture to others', async () => {
    const photo = await sharp({ create: { width: 1200, height: 800, channels: 3, background: '#cc6633' } }).jpeg().toBuffer();
    const res = await server.putFile(anna.token, '/me/avatar', { name: 'me.jpg', type: 'image/jpeg', data: photo });
    expect(res.status).toBe(200);
    expectValid('Me', res.body);
    const version = res.body.avatar as string;
    expect(version).toMatch(/^[0-9a-f]{12}$/);

    expect((await users(ben)).find((u) => u.id === anna.id)?.avatar).toBe(version);

    const pic = await server.raw(ben.token, `/users/${anna.id}/avatar?v=${version}`);
    expect(pic.statusCode).toBe(200);
    expect(pic.headers['content-type']).toBe('image/webp');
    expect(pic.headers['cache-control']).toContain('immutable');
    const meta = await sharp(pic.rawPayload).metadata();
    expect([meta.format, meta.width, meta.height]).toEqual(['webp', 256, 256]);

    const stale = await server.raw(ben.token, `/users/${anna.id}/avatar?v=old`);
    expect(stale.headers['cache-control']).toContain('no-cache');
  });

  it('refuses what is not a picture and can be removed', async () => {
    const bad = await server.putFile(anna.token, '/me/avatar', { name: 'x.svg', type: 'image/svg+xml', data: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>') });
    expect(bad.status).toBe(400);
    expect((await server.raw(ben.token, `/users/${anna.id}/avatar`)).statusCode).toBe(404);

    const png = await sharp({ create: { width: 64, height: 64, channels: 4, background: '#00000000' } }).png().toBuffer();
    expect((await server.putFile(anna.token, '/me/avatar', { name: 'a.png', type: 'image/png', data: png })).status).toBe(200);
    const removed = await anna.req('DELETE', '/me/avatar');
    expect(removed.status).toBe(200);
    expect(removed.body.avatar).toBeNull();
    expect((await server.raw(ben.token, `/users/${anna.id}/avatar`)).statusCode).toBe(404);
  });

  it('needs a sign-in', async () => {
    const res = await server.app.inject({ method: 'GET', url: `/api/v1/users/${anna.id}/avatar` });
    expect(res.statusCode).toBe(401);
  });
});

describe('project symbols', () => {
  it('any member may set the symbol, unknown formats are refused', async () => {
    const topic = (await anna.req('POST', '/topics', { name: 'Haus', shared: true, member_ids: [ben.id], icon: 'home' })).body;
    expect(topic.icon).toBe('home');
    expect((await ben.req('PATCH', `/topics/${topic.id}`, { icon: 'garden' })).status).toBe(200);
    expect((await anna.req('GET', `/topics/${topic.id}`)).body.icon).toBe('garden');
    expect((await anna.req('PATCH', `/topics/${topic.id}`, { icon: 'Not An Icon!' })).status).toBe(400);
  });
});
