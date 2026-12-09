import { afterEach, describe, expect, it } from 'vitest';
import { uuid, type Comment } from '@family-tasks/shared';
import { expectValid, familySetup, type TestServer } from './helpers.ts';

// "Alles löschen" (D-178): an admin empties tasks, projects and shopping lists for everyone.
describe('wipe', () => {
  let server: TestServer;
  afterEach(async () => server?.close());

  async function filled() {
    const setup = await familySetup();
    server = setup.server;
    const { anna, ben } = setup;
    const annaPhone = await anna.device('phone');
    const benPhone = await ben.device('phone');
    const labelId = uuid();
    await annaPhone.client.create('label', { id: labelId, name: 'Garten', color: '#3f8f5a', created_at: '', deleted_at: null, seq: 0 });
    const shop = await annaPhone.createTopic({ name: 'Einkauf', shopping: true, shared: true });
    await annaPhone.createTask({ title: 'Milch', topic_id: shop.id });
    const own = await benPhone.createTask({ title: 'Fahrrad flicken', label_ids: [] });
    await annaPhone.sync();
    await benPhone.sync();
    const c: Comment = {
      id: uuid(),
      task_id: own.id,
      author_id: ben.id,
      body: 'Schlauch gekauft',
      created_at: new Date(server.time).toISOString(),
      edited_at: null,
      deleted_at: null,
      seq: 0,
    };
    await benPhone.client.create('comment', c);
    await benPhone.sync();
    const up = await server.upload(ben.token, own.id, { id: uuid(), name: 'reifen.txt', type: 'text/plain', data: Buffer.from('platt') });
    expect(up.status).toBe(201);
    return { anna, ben, annaPhone, benPhone, labelId, own };
  }

  it('is for admins only and asks for their password', async () => {
    const { anna, ben } = await filled();
    expect((await ben.req('POST', '/wipe', { password: ben.password })).status).toBe(403);
    expect((await anna.req('POST', '/wipe', { password: 'wrong' })).status).toBe(403);
    expect((await anna.req('POST', '/wipe', {})).status).toBe(400);
    const left = server.ctx.db.prepare('SELECT COUNT(*) AS n FROM tasks WHERE deleted_at IS NULL').get() as { n: number };
    expect(left.n).toBe(2);
  });

  it('deletes all content on every device, keeps accounts and labels', async () => {
    const { anna, ben, annaPhone, benPhone, labelId, own } = await filled();
    server.advance(1000);
    const res = await anna.req('POST', '/wipe', { password: anna.password });
    expect(res.status).toBe(200);
    expectValid('WipeResult', res.body);
    expect(res.body).toEqual({ tasks: 2, topics: 1, comments: 1, attachments: 1 });

    // Ben's phone has not heard of the wipe yet and edits his task: that does not bring it back.
    server.advance(1000);
    await benPhone.client.update('task', own.id, { title: 'Doch noch da?' });

    await annaPhone.sync();
    await benPhone.sync();
    await benPhone.sync();
    for (const d of [annaPhone, benPhone]) {
      expect(d.tasks()).toEqual([]);
      expect(d.topics()).toEqual([]);
      expect(d.labels().map((l) => l.id)).toEqual([labelId]);
      expect(d.users().map((u) => u.id).sort()).toEqual([anna.id, ben.id].sort());
    }
    expect((await ben.req('GET', '/me')).status).toBe(200);
    expect((await ben.req('GET', '/attachments/usage')).body).toMatchObject({ used_bytes: 0 });

    // New tasks work as before.
    const fresh = await benPhone.createTask({ title: 'Neu anfangen' });
    await benPhone.sync();
    expect(benPhone.task(fresh.id)).toMatchObject({ title: 'Neu anfangen', deleted_at: null });
  });
});
