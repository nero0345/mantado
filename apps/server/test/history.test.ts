// The history of a task (D-165). START is 2026-11-21 (Saturday), Europe/Berlin.
import { afterEach, describe, expect, it } from 'vitest';
import type { Task } from '@family-tasks/shared';
import { MERGE_MS } from '../src/domain/history.ts';
import { expectValid, familySetup, type TestServer } from './helpers.ts';

let server: TestServer;
afterEach(async () => server?.close());

describe('task history (D-165)', () => {
  it('tells who changed what in a shared project, merges quick edits and stays private', async () => {
    const s = await familySetup();
    server = s.server;
    const { anna, ben } = s;
    const topic = (await anna.req('POST', '/topics', { name: 'Familie', shared: true, member_ids: [ben.id] })).body;
    const task = (await anna.req('POST', '/tasks', { title: 'Elternabend', topic_id: topic.id, due_date: '2026-11-23' })).body as Task;
    server.advance(60_000);
    await ben.req('PATCH', `/tasks/${task.id}`, { due_date: '2026-11-26', due_time: '19:00' });
    server.advance(60_000);
    // Ben changes his mind right away: still one entry, with the last date.
    await ben.req('PATCH', `/tasks/${task.id}`, { due_date: '2026-11-27' });
    await ben.req('PATCH', `/tasks/${task.id}`, { assignee_id: ben.id, priority: 3 });
    await anna.req('POST', '/tasks', { title: 'Zettel', parent_id: task.id });
    server.advance(MERGE_MS);
    await anna.req('PATCH', `/tasks/${task.id}`, { title: 'Elternabend Klasse 3', description: 'Raum 12' });
    await anna.req('PATCH', `/tasks/${task.id}`, { status: 'done', done_at: '2026-11-21T09:00:00.000Z' });
    // Done and opened again at once: as if nothing happened.
    await anna.req('PATCH', `/tasks/${task.id}`, { status: 'open', done_at: null });

    const res = await ben.req('GET', `/tasks/${task.id}/history`);
    expect(res.status).toBe(200);
    expectValid('TaskHistory', res.body);
    expect(res.body.entries.map((e: { text: string }) => e.text)).toEqual([
      'anna hat Details geändert',
      'anna hat den Titel in „Elternabend Klasse 3“ geändert',
      'anna hat „Zettel“ als Unteraufgabe hinzugefügt',
      'ben hat die Priorität auf Hoch gesetzt',
      'ben hat sie übernommen',
      'ben hat das Datum auf Fr., 27.11., 19:00 gelegt',
      'anna hat die Aufgabe angelegt',
    ]);

    // English device, and nobody outside the project sees anything.
    await ben.req('PATCH', `/devices/${ben.deviceId}`, { language: 'en' });
    const en = await ben.req('GET', `/tasks/${task.id}/history`);
    expect(en.body.entries[0].text).toBe('anna changed details');
    const carl = await server.addUser('carl');
    expect((await carl.req('GET', `/tasks/${task.id}/history`)).status).toBe(404);
  });

  it('does not name a project the reader cannot see (D-201)', async () => {
    const s = await familySetup();
    server = s.server;
    const { anna, ben } = s;
    const secret = (await anna.req('POST', '/topics', { name: 'Überraschung für Ben' })).body;
    const task = (await anna.req('POST', '/tasks', { title: 'Kuchen', assignee_id: ben.id })).body as Task;
    await anna.req('PATCH', `/tasks/${task.id}`, { topic_id: secret.id });
    const newest = async (user: typeof anna) => (await user.req('GET', `/tasks/${task.id}/history`)).body.entries[0].text;
    expect(await newest(ben)).toBe('anna hat sie in ein anderes Projekt verschoben');
    expect(await newest(anna)).toBe('anna hat sie nach „Überraschung für Ben“ verschoben');
  });
});
