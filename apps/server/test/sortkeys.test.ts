// Records created without a position get one at the end of their list (D-078).
import { afterEach, describe, expect, it } from 'vitest';
import { assignMissingSortKeys } from '../src/domain/sortkeys.ts';
import { familySetup, type TestServer } from './helpers.ts';

let server: TestServer;
afterEach(async () => server?.close());

describe('sort keys', () => {
  it('are assigned on create and repaired on start', async () => {
    const setup = await familySetup();
    server = setup.server;
    const { anna } = setup;
    const topic = (await anna.req('POST', '/topics', { name: 'Haus' })).body;
    expect(topic.sort_key).not.toBe('');
    const first = (await anna.req('POST', '/tasks', { title: 'Eins', topic_id: topic.id })).body;
    const second = (await anna.req('POST', '/tasks', { title: 'Zwei', topic_id: topic.id })).body;
    const inbox = (await anna.req('POST', '/tasks', { title: 'Inbox' })).body;
    expect(first.sort_key).not.toBe('');
    expect(second.sort_key > first.sort_key).toBe(true);
    expect(inbox.sort_key).not.toBe('');

    // Old rows with an empty key: fixed in creation order, with a new seq so devices get them.
    const db = server.ctx.db;
    db.prepare("UPDATE tasks SET sort_key = '' WHERE id IN (?, ?)").run(first.id, second.id);
    const seqBefore = (db.prepare('SELECT seq FROM tasks WHERE id = ?').get(first.id) as { seq: number }).seq;
    expect(assignMissingSortKeys(db)).toBe(2);
    const rows = db.prepare('SELECT id, sort_key, seq FROM tasks WHERE topic_id = ? ORDER BY sort_key').all(topic.id) as {
      id: string;
      sort_key: string;
      seq: number;
    }[];
    expect(rows.map((r) => r.id)).toEqual([first.id, second.id]);
    expect(rows.every((r) => r.sort_key !== '' && r.seq > seqBefore)).toBe(true);
    expect(assignMissingSortKeys(db)).toBe(0);
  });
});
