// File attachments on tasks (concept: "Anhänge").
// Metadata travels with the normal sync (entity "attachment", read-only for clients); the file
// itself is uploaded and downloaded here. Files live in DATA_DIR/attachments/<id[0:2]>/<id>,
// image previews next to them as <id>.preview.jpg.
//
// Rules:
//   upload   -> anyone who sees the task (full access or assignee), task not deleted
//   download -> anyone who sees the task
//   delete   -> the uploader or anyone with full access to the task
// All attachments together may use at most ATTACHMENT_STORAGE_GB (507 storage_full beyond that).
// Downloads are always sent as application/octet-stream with Content-Disposition: attachment,
// so a browser never renders an uploaded file inside the app's origin.
import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import multipart from '@fastify/multipart';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import sharp from 'sharp';
import { isUuid } from '@family-tasks/shared';
import type { AppContext } from '../context.ts';
import { nextSeq, transaction, type Row } from '../db/database.ts';
import { AccessContext } from '../domain/access.ts';
import { attachmentFromRow } from '../domain/records.ts';
import { badRequest, conflict, forbidden, HttpError, notFound } from '../errors.ts';
import { ref } from '../spec.ts';
import { idParams } from './records.ts';

const PREVIEW_SIZE = 512;
/** Formats sharp may decode for previews. SVG is left out on purpose (scripts, external refs). */
const PREVIEW_FORMATS = new Set(['jpeg', 'png', 'webp', 'gif', 'avif', 'heif', 'tiff']);
const MAX_NAME_LENGTH = 200;

const gone = (message: string) => new HttpError(410, 'gone', message);
const tooLarge = (maxMb: number) => new HttpError(413, 'too_large', `file is larger than ${maxMb} MB`);
const storageFull = () => new HttpError(507, 'storage_full', 'attachment storage is full');

/** Bytes used by all attachments that are not deleted (deleted files are removed right away). */
export function attachmentUsage(db: AppContext['db']): { usedBytes: number; count: number } {
  const row = db.prepare('SELECT COALESCE(SUM(size_bytes), 0) AS used, COUNT(*) AS n FROM attachments WHERE deleted_at IS NULL').get() as Row;
  return { usedBytes: Number(row.used), count: Number(row.n) };
}

/** Strips paths and control characters; keeps the name readable (umlauts, spaces). */
export function sanitizeFileName(name: string | undefined): string {
  const base = (name ?? '').normalize('NFC').split(/[\\/]/).pop() ?? '';
  // eslint-disable-next-line no-control-regex
  const cleaned = base.replace(/[\u0000-\u001f\u007f"<>:|?*]/g, '').replace(/\s+/g, ' ').trim();
  const trimmed = cleaned.replace(/^\.+/, '');
  if (!trimmed) return 'Datei';
  if (trimmed.length <= MAX_NAME_LENGTH) return trimmed;
  const ext = path.extname(trimmed).slice(0, 16);
  return trimmed.slice(0, MAX_NAME_LENGTH - ext.length) + ext;
}

function sanitizeMime(mime: string | undefined): string {
  const m = (mime ?? '').toLowerCase().split(';')[0]!.trim();
  return /^[a-z0-9][\w.+-]{0,60}\/[\w.+-]{1,100}$/.test(m) ? m : 'application/octet-stream';
}

/** RFC 6266 header with an ASCII fallback and the exact UTF-8 name. */
export function contentDisposition(kind: 'attachment' | 'inline', fileName: string): string {
  const ascii = fileName.normalize('NFKD').replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  return `${kind}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(fileName)}`;
}

function relativePath(id: string): string {
  return path.join(id.slice(0, 2), id);
}

function previewPath(storagePath: string): string {
  return `${storagePath}.preview.jpg`;
}

/** Removes the file and its preview (missing files are fine). */
export function removeAttachmentFiles(dir: string, storagePath: string): void {
  for (const p of [storagePath, previewPath(storagePath)]) fs.rmSync(path.join(dir, p), { force: true });
}

async function makePreview(file: string, target: string): Promise<boolean> {
  try {
    const meta = await sharp(file).metadata();
    if (!meta.format || !PREVIEW_FORMATS.has(meta.format)) return false;
    await sharp(file)
      .rotate()
      .resize(PREVIEW_SIZE, PREVIEW_SIZE, { fit: 'inside', withoutEnlargement: true })
      .flatten({ background: '#ffffff' })
      .jpeg({ quality: 80, mozjpeg: true })
      .toFile(target);
    return true;
  } catch {
    fs.rmSync(target, { force: true });
    return false;
  }
}

function loadAttachment(ctx: AppContext, id: string): Row | undefined {
  return ctx.db.prepare('SELECT * FROM attachments WHERE id = ?').get(id) as Row | undefined;
}

/** The attachment and the caller's access to its task, or 404 if the caller may not see it. */
function visibleAttachment(ctx: AppContext, request: FastifyRequest, id: string) {
  const row = loadAttachment(ctx, id);
  const access = new AccessContext(ctx.db);
  const task = row ? access.getTask(String(row.task_id)) : null;
  const level = task ? access.taskAccess(task, request.auth!.user.id) : null;
  if (!row || !task || !level) throw notFound('attachment not found');
  if (row.deleted_at || task.deleted_at) throw gone('attachment is deleted');
  return { row, task, level, access };
}

interface ReceivedFile {
  tmp: string;
  fileName: string;
  mime: string;
  size: number;
  sha256: string;
}

export async function attachmentRoutes(app: FastifyInstance, ctx: AppContext): Promise<void> {
  const dir = ctx.config.attachmentsDir;
  const tmpDir = path.join(dir, 'tmp');
  fs.mkdirSync(tmpDir, { recursive: true });
  // Leftovers of interrupted uploads.
  for (const f of fs.readdirSync(tmpDir)) fs.rmSync(path.join(tmpDir, f), { force: true });

  const maxBytes = ctx.config.maxAttachmentMb * 1024 * 1024;
  await app.register(multipart, {
    limits: { fileSize: maxBytes, files: 1, fields: 4, fieldSize: 200, parts: 6 },
  });

  /** Uploads being stored, by attachment id: a parallel retry waits for the first one (D-199). */
  const storing = new Map<string, Promise<void>>();
  async function lockId(id: string): Promise<() => void> {
    while (storing.has(id)) await storing.get(id);
    let release!: () => void;
    storing.set(id, new Promise((resolve) => (release = resolve)));
    return () => {
      storing.delete(id);
      release();
    };
  }

  /** Streams the single file part to a temp file while hashing it. */
  async function receive(request: FastifyRequest): Promise<{ fields: Record<string, string>; file: ReceivedFile | null }> {
    const fields: Record<string, string> = {};
    let file: ReceivedFile | null = null;
    try {
      for await (const part of request.parts()) {
        if (part.type === 'field') {
          fields[part.fieldname] = String(part.value);
          continue;
        }
        if (part.fieldname !== 'file' || file) {
          part.file.resume();
          continue;
        }
        const tmp = path.join(tmpDir, randomUUID());
        const hash = createHash('sha256');
        let size = 0;
        file = { tmp, fileName: sanitizeFileName(part.filename), mime: sanitizeMime(part.mimetype), size: 0, sha256: '' };
        await pipeline(
          part.file,
          new Transform({
            transform(chunk: Buffer, _enc, done) {
              hash.update(chunk);
              size += chunk.length;
              done(null, chunk);
            },
          }),
          fs.createWriteStream(tmp),
        );
        if (part.file.truncated) throw tooLarge(ctx.config.maxAttachmentMb);
        file.size = size;
        file.sha256 = hash.digest('hex');
      }
    } catch (err) {
      if (file) fs.rmSync(file.tmp, { force: true });
      if (err instanceof HttpError) throw err;
      const code = (err as { code?: string }).code;
      if (code === 'FST_REQ_FILE_TOO_LARGE') throw tooLarge(ctx.config.maxAttachmentMb);
      if (code === 'FST_INVALID_MULTIPART_CONTENT_TYPE') throw badRequest('multipart/form-data expected');
      throw badRequest((err as Error).message);
    }
    return { fields, file };
  }

  app.post<{ Params: { id: string } }>(
    '/tasks/:id/attachments',
    {
      schema: {
        params: idParams,
        response: { 200: ref('Attachment'), 201: ref('Attachment') },
      },
    },
    async (request, reply) => {
      const { user, device } = request.auth!;
      const { fields, file } = await receive(request);
      let unlock = () => {};
      try {
        const id = fields.id;
        if (!id || !isUuid(id)) throw badRequest('field "id" (uuid) is required');
        if (!file) throw badRequest('field "file" is required');
        unlock = await lockId(id);

        const access = new AccessContext(ctx.db);
        const task = access.getTask(request.params.id);
        if (!task || !access.taskAccess(task, user.id)) throw notFound('task not found');

        // Idempotent retry of an upload that already went through.
        const existing = loadAttachment(ctx, id);
        if (existing) {
          if (String(existing.task_id) !== task.id || String(existing.uploader_id) !== user.id) {
            throw conflict('attachment id already in use');
          }
          if (existing.deleted_at) throw gone('attachment is deleted');
          return reply.status(200).send(attachmentFromRow(existing));
        }
        if (ctx.db.prepare("SELECT 1 FROM purged WHERE entity = 'attachment' AND id = ?").get(id)) {
          throw gone('attachment was deleted');
        }
        if (task.deleted_at) throw gone('task is deleted');
        const limit = ctx.config.attachmentStorageBytes;
        if (limit > 0 && attachmentUsage(ctx.db).usedBytes + file.size > limit) throw storageFull();

        const storagePath = relativePath(id);
        const target = path.join(dir, storagePath);
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.renameSync(file.tmp, target);
        const hasPreview = await makePreview(target, path.join(dir, previewPath(storagePath)));

        const row = transaction(ctx.db, () => {
          // Checked again inside the transaction: parallel uploads must not overshoot together.
          if (limit > 0 && attachmentUsage(ctx.db).usedBytes + file.size > limit) {
            removeAttachmentFiles(dir, storagePath);
            throw storageFull();
          }
          const seq = nextSeq(ctx.db);
          ctx.db
            .prepare(
              `INSERT INTO attachments (id, task_id, uploader_id, file_name, mime_type, size_bytes, sha256,
                 storage_path, has_preview, created_at, deleted_at, seq)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)`,
            )
            .run(id, task.id, user.id, file.fileName, file.mime, file.size, file.sha256, storagePath, hasPreview ? 1 : 0,
              new Date(ctx.now()).toISOString(), seq);
          return loadAttachment(ctx, id)!;
        });
        ctx.bus.notify(access.visibleUsersOfTask(task), device.id);
        return reply.status(201).send(attachmentFromRow(row));
      } finally {
        unlock();
        if (file) fs.rmSync(file.tmp, { force: true });
      }
    },
  );

  app.get('/attachments/usage', { schema: { response: { 200: ref('AttachmentUsage') } } }, async () => {
    const { usedBytes, count } = attachmentUsage(ctx.db);
    const limit = ctx.config.attachmentStorageBytes;
    return {
      used_bytes: usedBytes,
      limit_bytes: limit > 0 ? limit : null,
      max_file_bytes: ctx.config.maxAttachmentMb * 1024 * 1024,
      count,
    };
  });

  app.get<{ Params: { id: string } }>('/attachments/:id/download', { schema: { params: idParams }, compress: false }, async (request, reply) => {
    const { row } = visibleAttachment(ctx, request, request.params.id);
    const file = path.join(dir, String(row.storage_path));
    if (!fs.existsSync(file)) throw notFound('file is missing');
    return reply
      .header('Content-Type', 'application/octet-stream')
      .header('Content-Disposition', contentDisposition('attachment', String(row.file_name)))
      .header('Content-Length', fs.statSync(file).size)
      .header('X-Content-Type-Options', 'nosniff')
      .header('Cache-Control', 'private, max-age=86400')
      .send(fs.createReadStream(file));
  });

  app.get<{ Params: { id: string } }>('/attachments/:id/preview', { schema: { params: idParams } }, async (request, reply) => {
    const { row } = visibleAttachment(ctx, request, request.params.id);
    const file = path.join(dir, previewPath(String(row.storage_path)));
    if (Number(row.has_preview) !== 1 || !fs.existsSync(file)) throw notFound('no preview');
    return reply
      .header('Content-Type', 'image/jpeg')
      .header('Content-Disposition', 'inline; filename="preview.jpg"')
      .header('X-Content-Type-Options', 'nosniff')
      .header('Cache-Control', 'private, max-age=86400')
      .send(fs.createReadStream(file));
  });

  app.delete<{ Params: { id: string } }>('/attachments/:id', { schema: { params: idParams } }, async (request, reply) => {
    const { user, device } = request.auth!;
    const row = loadAttachment(ctx, request.params.id);
    const access = new AccessContext(ctx.db);
    const task = row ? access.getTask(String(row.task_id)) : null;
    const level = task ? access.taskAccess(task, user.id) : null;
    if (!row || !task || !level) {
      // Deleting twice (e.g. a retried request) is fine.
      if (ctx.db.prepare("SELECT 1 FROM purged WHERE entity = 'attachment' AND id = ?").get(request.params.id)) {
        return reply.status(204).send();
      }
      throw notFound('attachment not found');
    }
    if (level !== 'full' && String(row.uploader_id) !== user.id) throw forbidden('only the uploader or task owners may delete');
    if (!row.deleted_at) {
      transaction(ctx.db, () => {
        ctx.db
          .prepare('UPDATE attachments SET deleted_at = ?, has_preview = 0, seq = ? WHERE id = ?')
          .run(new Date(ctx.now()).toISOString(), nextSeq(ctx.db), String(row.id));
      });
      removeAttachmentFiles(dir, String(row.storage_path));
      ctx.bus.notify(access.visibleUsersOfTask(task), device.id);
    }
    return reply.status(204).send();
  });
}

