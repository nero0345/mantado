// Attachments: upload rules, size limit, idempotent retries, safe downloads, previews, deletion
// and purge (concept: "Anhänge").
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { uuid } from '@family-tasks/shared';
import { purgeTombstones } from '../src/domain/purge.ts';
import { contentDisposition, removeAttachmentFiles, sanitizeFileName } from '../src/routes/attachments.ts';
import { expectValid, TestServer, type TestUser } from './helpers.ts';

let server: TestServer;
let anna: TestUser;
let ben: TestUser;
let carl: TestUser;
let topicId: string;

async function png(width = 1200, height = 800): Promise<Buffer> {
  return sharp({ create: { width, height, channels: 3, background: '#3366cc' } }).png().toBuffer();
}

async function sharedTask(title = 'Garage aufräumen') {
  const res = await anna.req('POST', '/tasks', { title, topic_id: topicId });
  expect(res.status).toBe(201);
  return res.body.id as string;
}

function filesIn(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => e.name);
}

async function syncAttachments(user: TestUser) {
  const res = await user.req('POST', '/sync', { cursor: null, changes: [], limit: 1000 });
  return (res.body.items as any[]).filter((i) => i.entity === 'attachment');
}

beforeEach(async () => {
  server = await TestServer.create();
  anna = await server.addUser('anna', 'admin');
  ben = await server.addUser('ben');
  carl = await server.addUser('carl');
  topicId = (await anna.req('POST', '/topics', { name: 'Haus', shared: true, member_ids: [ben.id] })).body.id;
});
afterEach(async () => server.close());

describe('attachments', () => {
  it('uploads, syncs to everyone who sees the task and downloads only as attachment', async () => {
    const taskId = await sharedTask();
    const data = await png();
    const id = uuid();
    const res = await server.upload(anna.token, taskId, { id, name: 'Garage vorher.png', type: 'image/png', data });
    expect(res.status).toBe(201);
    expectValid('Attachment', res.body);
    expect(res.body).toMatchObject({
      id,
      task_id: taskId,
      uploader_id: anna.id,
      file_name: 'Garage vorher.png',
      mime_type: 'image/png',
      size_bytes: data.length,
      sha256: createHash('sha256').update(data).digest('hex'),
      has_preview: true,
      deleted_at: null,
    });

    // Ben (topic member) gets the metadata via sync, Carl does not.
    expect((await syncAttachments(ben)).map((i) => i.id)).toEqual([id]);
    expect(await syncAttachments(carl)).toEqual([]);

    const download = await server.raw(ben.token, `/attachments/${id}/download`);
    expect(download.statusCode).toBe(200);
    expect(download.headers['content-type']).toBe('application/octet-stream');
    expect(download.headers['content-disposition']).toBe(
      `attachment; filename="Garage vorher.png"; filename*=UTF-8''Garage%20vorher.png`,
    );
    expect(download.headers['x-content-type-options']).toBe('nosniff');
    expect(download.rawPayload.equals(data)).toBe(true);

    const preview = await server.raw(ben.token, `/attachments/${id}/preview`);
    expect(preview.statusCode).toBe(200);
    expect(preview.headers['content-type']).toBe('image/jpeg');
    const meta = await sharp(preview.rawPayload).metadata();
    expect(meta.format).toBe('jpeg');
    expect(Math.max(meta.width!, meta.height!)).toBe(512);

    for (const url of [`/attachments/${id}/download`, `/attachments/${id}/preview`]) {
      expect((await server.raw(carl.token, url)).statusCode).toBe(404);
    }
    expect((await server.upload(carl.token, taskId, { id: uuid(), name: 'x.txt', type: 'text/plain', data: Buffer.from('x') })).status).toBe(404);
  });

  it('is idempotent for retries and rejects reused ids', async () => {
    const taskId = await sharedTask();
    const other = await sharedTask('Keller');
    const id = uuid();
    const file = { id, name: 'liste.txt', type: 'text/plain', data: Buffer.from('Schrauben, Dübel') };
    expect((await server.upload(anna.token, taskId, file)).status).toBe(201);
    const retry = await server.upload(anna.token, taskId, file);
    expect(retry.status).toBe(200);
    expect(retry.body.id).toBe(id);
    expect((await server.upload(anna.token, other, file)).status).toBe(409);
    expect((await syncAttachments(anna)).length).toBe(1);
    // Only the stored file and no leftovers in tmp.
    expect(filesIn(server.ctx.config.attachmentsDir)).toEqual([id]);
  });

  it('validates the request', async () => {
    const taskId = await sharedTask();
    const data = Buffer.from('hallo');
    expect((await server.upload(anna.token, taskId, { name: 'a.txt', type: 'text/plain', data })).status).toBe(400);
    expect((await server.upload(anna.token, taskId, { id: 'nope', name: 'a.txt', type: 'text/plain', data })).status).toBe(400);
    expect((await server.upload(anna.token, uuid(), { id: uuid(), name: 'a.txt', type: 'text/plain', data })).status).toBe(404);
    const json = await anna.req('POST', `/tasks/${taskId}/attachments`, { id: uuid() });
    expect(json.status).toBe(400);
  });

  it('enforces MAX_ATTACHMENT_MB, also above the JSON body limit', async () => {
    await server.close();
    server = await TestServer.create({ maxAttachmentMb: 7 });
    anna = await server.addUser('anna', 'admin');
    const taskId = (await anna.req('POST', '/tasks', { title: 'Scan' })).body.id;

    const six = Buffer.alloc(6 * 1024 * 1024, 7);
    const ok = await server.upload(anna.token, taskId, { id: uuid(), name: 'scan.pdf', type: 'application/pdf', data: six });
    expect(ok.status).toBe(201);
    expect(ok.body.has_preview).toBe(false);

    const eight = Buffer.alloc(8 * 1024 * 1024, 7);
    const big = await server.upload(anna.token, taskId, { id: uuid(), name: 'big.bin', type: 'application/octet-stream', data: eight });
    expect(big.status).toBe(413);
    expect(big.body.error.code).toBe('too_large');
    expect(filesIn(path.join(server.ctx.config.attachmentsDir, 'tmp'))).toEqual([]);
    expect((await syncAttachments(anna)).length).toBe(1);
  });

  it('enforces ATTACHMENT_STORAGE_GB for all attachments together and reports the usage', async () => {
    await server.close();
    server = await TestServer.create({ attachmentStorageBytes: 1000 });
    anna = await server.addUser('anna', 'admin');
    ben = await server.addUser('ben');
    const taskId = (await anna.req('POST', '/tasks', { title: 'Belege' })).body.id;
    const benTask = (await ben.req('POST', '/tasks', { title: 'Eigenes' })).body.id;

    const first = await server.upload(anna.token, taskId, { id: uuid(), name: 'a.txt', type: 'text/plain', data: Buffer.alloc(600, 1) });
    expect(first.status).toBe(201);
    let usage = await ben.req('GET', '/attachments/usage');
    expect(usage.status).toBe(200);
    expectValid('AttachmentUsage', usage.body);
    expect(usage.body).toEqual({ used_bytes: 600, limit_bytes: 1000, max_file_bytes: 25 * 1024 * 1024, count: 1 });

    // The limit is per household: Ben's upload counts against Anna's files.
    const tooMuch = await server.upload(ben.token, benTask, { id: uuid(), name: 'b.txt', type: 'text/plain', data: Buffer.alloc(500, 2) });
    expect(tooMuch.status).toBe(507);
    expect(tooMuch.body.error.code).toBe('storage_full');
    expect(filesIn(server.ctx.config.attachmentsDir)).toHaveLength(1);

    const fits = await server.upload(ben.token, benTask, { id: uuid(), name: 'c.txt', type: 'text/plain', data: Buffer.alloc(400, 3) });
    expect(fits.status).toBe(201);

    // Deleting frees the space again.
    expect((await anna.req('DELETE', `/attachments/${first.body.id}`)).status).toBe(204);
    usage = await anna.req('GET', '/attachments/usage');
    expect(usage.body).toMatchObject({ used_bytes: 400, count: 1 });
    const again = await server.upload(ben.token, benTask, { id: uuid(), name: 'b.txt', type: 'text/plain', data: Buffer.alloc(500, 2) });
    expect(again.status).toBe(201);
  });

  it('reports no total limit when ATTACHMENT_STORAGE_GB is 0', async () => {
    const usage = await anna.req('GET', '/attachments/usage');
    expect(usage.body).toEqual({ used_bytes: 0, limit_bytes: null, max_file_bytes: 25 * 1024 * 1024, count: 0 });
    expect((await server.request('GET', '/attachments/usage')).status).toBe(401);
  });

  it('lets assignees upload; deleting needs the uploader or full access', async () => {
    // Carl only sees the task because it is assigned to him.
    const taskId = (await anna.req('POST', '/tasks', { title: 'Rasen mähen', topic_id: topicId, assignee_id: carl.id })).body.id;
    const fromAnna = (await server.upload(anna.token, taskId, { id: uuid(), name: 'a.txt', type: 'text/plain', data: Buffer.from('a') })).body;
    const fromCarl = await server.upload(carl.token, taskId, { id: uuid(), name: 'c.txt', type: 'text/plain', data: Buffer.from('c') });
    expect(fromCarl.status).toBe(201);
    expect((await server.raw(carl.token, `/attachments/${fromAnna.id}/download`)).statusCode).toBe(200);

    expect((await carl.req('DELETE', `/attachments/${fromAnna.id}`)).status).toBe(403);
    expect((await carl.req('DELETE', `/attachments/${fromCarl.body.id}`)).status).toBe(204);
    // Ben has full access through the topic and may remove Anna's file.
    expect((await ben.req('DELETE', `/attachments/${fromAnna.id}`)).status).toBe(204);
    expect((await ben.req('DELETE', `/attachments/${fromAnna.id}`)).status).toBe(204);

    const items = await syncAttachments(anna);
    // Initial sync leaves tombstones out.
    expect(items).toEqual([]);
    expect((await server.raw(anna.token, `/attachments/${fromAnna.id}/download`)).statusCode).toBe(410);
    expect(filesIn(server.ctx.config.attachmentsDir)).toEqual([]);
  });

  it('delivers deletions as tombstones to devices that already have the attachment', async () => {
    const taskId = await sharedTask();
    const phone = await ben.device('phone');
    const att = (await server.upload(anna.token, taskId, { id: uuid(), name: 'a.txt', type: 'text/plain', data: Buffer.from('a') })).body;
    await phone.sync();
    const stored = () => phone.storage.all<any>('attachment').find((a) => a.id === att.id);
    expect(stored()?.deleted_at).toBeNull();
    await anna.req('DELETE', `/attachments/${att.id}`);
    await phone.sync();
    // The client drops tombstones from its local store.
    expect(stored()).toBeUndefined();
  });

  it('does not accept uploads to deleted tasks and purges files with their task', async () => {
    const taskId = await sharedTask();
    const att = (await server.upload(anna.token, taskId, { id: uuid(), name: 'bild.png', type: 'image/png', data: await png(100, 100) })).body;
    expect(filesIn(server.ctx.config.attachmentsDir).length).toBe(2); // file + preview

    await anna.req('DELETE', `/tasks/${taskId}`);
    const late = await server.upload(anna.token, taskId, { id: uuid(), name: 'x.txt', type: 'text/plain', data: Buffer.from('x') });
    expect(late.status).toBe(410);
    expect((await server.raw(anna.token, `/attachments/${att.id}/download`)).statusCode).toBe(410);

    server.advance(31 * 86_400_000);
    // First run purges the task, the attachment follows in the same run.
    const stats = purgeTombstones(server.ctx.db, server.time, 30);
    expect(stats.files).toEqual([`${att.id.slice(0, 2)}/${att.id}`]);
    for (const f of stats.files) removeAttachmentFiles(server.ctx.config.attachmentsDir, f);
    expect(filesIn(server.ctx.config.attachmentsDir)).toEqual([]);
    expect(server.ctx.db.prepare('SELECT COUNT(*) AS c FROM attachments').get()).toEqual({ c: 0 });
    // A retried upload of the purged id stays dead.
    const again = await server.upload(anna.token, await sharedTask(), { id: att.id, name: 'x', type: 'text/plain', data: Buffer.from('x') });
    expect(again.status).toBe(410);
  });

  it('makes no preview for SVG or broken images', async () => {
    const taskId = await sharedTask();
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><script>alert(1)</script></svg>');
    const a = await server.upload(anna.token, taskId, { id: uuid(), name: 'logo.svg', type: 'image/svg+xml', data: svg });
    const b = await server.upload(anna.token, taskId, { id: uuid(), name: 'kaputt.jpg', type: 'image/jpeg', data: Buffer.from('not a jpeg') });
    expect(a.body.has_preview).toBe(false);
    expect(b.body.has_preview).toBe(false);
    expect((await server.raw(anna.token, `/attachments/${a.body.id}/preview`)).statusCode).toBe(404);
    const download = await server.raw(anna.token, `/attachments/${a.body.id}/download`);
    expect(download.headers['content-type']).toBe('application/octet-stream');
  });
});

describe('file names', () => {
  it('strips paths and control characters', () => {
    expect(sanitizeFileName('../../etc/passwd')).toBe('passwd');
    expect(sanitizeFileName('C:\\Users\\anna\\Einkauf.pdf')).toBe('Einkauf.pdf');
    expect(sanitizeFileName('a\u0000b\nc.txt')).toBe('abc.txt');
    expect(sanitizeFileName('.htaccess')).toBe('htaccess');
    expect(sanitizeFileName('')).toBe('Datei');
    const long = sanitizeFileName(`${'x'.repeat(300)}.jpeg`);
    expect(long.length).toBe(200);
    expect(long.endsWith('.jpeg')).toBe(true);
  });

  it('encodes Content-Disposition with an ASCII fallback', () => {
    expect(contentDisposition('attachment', 'Übersicht "Juli".pdf')).toBe(
      `attachment; filename="U_bersicht _Juli_.pdf"; filename*=UTF-8''%C3%9Cbersicht%20%22Juli%22.pdf`,
    );
  });
});
