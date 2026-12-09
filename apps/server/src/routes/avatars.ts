// Profile photos (D-167). A photo is cropped to a square of AVATAR_SIZE pixels and kept as
// DATA_DIR/avatars/<user id>.webp. users.avatar holds a random version; it changes with every new
// photo, so clients can cache /users/{id}/avatar?v=<version> for good and still see a new one
// after the next sync.
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import sharp from 'sharp';
import type { AppContext } from '../context.ts';
import { findUser, touchUser } from '../auth/service.ts';
import { loadAllUsers, userToMe } from '../domain/records.ts';
import { badRequest, HttpError, notFound } from '../errors.ts';
import { ref } from '../spec.ts';
import { idParams } from './records.ts';

export const AVATAR_SIZE = 256;
const MAX_MB = 10;
/** Formats sharp may decode. SVG is left out on purpose (scripts, external refs). */
const FORMATS = new Set(['jpeg', 'png', 'webp', 'gif', 'avif', 'heif', 'tiff']);

export async function avatarRoutes(app: FastifyInstance, ctx: AppContext): Promise<void> {
  const { db } = ctx;
  const dir = ctx.config.avatarsDir;
  fs.mkdirSync(dir, { recursive: true });
  const fileOf = (id: string) => path.join(dir, `${id}.webp`);
  const notifyAll = () => ctx.bus.notify(loadAllUsers(db).keys());

  function setVersion(userId: string, version: string | null) {
    db.prepare('UPDATE users SET avatar = ? WHERE id = ?').run(version, userId);
    touchUser(db, userId);
    notifyAll();
  }

  app.put('/me/avatar', { schema: { response: { 200: ref('Me') } } }, async (request) => {
    const me = request.auth!.user;
    let data: Buffer;
    try {
      const part = await request.file({ limits: { fileSize: MAX_MB * 1024 * 1024, files: 1 } });
      if (!part || part.fieldname !== 'file') throw badRequest('field "file" is required');
      data = await part.toBuffer();
    } catch (err) {
      if (err instanceof HttpError) throw err;
      const code = (err as { code?: string }).code;
      if (code === 'FST_REQ_FILE_TOO_LARGE') throw new HttpError(413, 'too_large', `file is larger than ${MAX_MB} MB`);
      if (code === 'FST_INVALID_MULTIPART_CONTENT_TYPE') throw badRequest('multipart/form-data expected');
      throw badRequest((err as Error).message);
    }
    let picture: Buffer;
    try {
      const meta = await sharp(data).metadata();
      if (!meta.format || !FORMATS.has(meta.format)) throw new Error('format');
      picture = await sharp(data, { limitInputPixels: 60_000_000 })
        .rotate()
        .resize(AVATAR_SIZE, AVATAR_SIZE, { fit: 'cover', position: 'attention' })
        .flatten({ background: '#ffffff' })
        .webp({ quality: 82 })
        .toBuffer();
    } catch {
      throw badRequest('not a picture (JPEG, PNG, WebP, GIF, AVIF, HEIF or TIFF)');
    }
    const tmp = `${fileOf(me.id)}.${randomBytes(4).toString('hex')}.tmp`;
    fs.writeFileSync(tmp, picture);
    fs.renameSync(tmp, fileOf(me.id));
    setVersion(me.id, randomBytes(6).toString('hex'));
    return userToMe(findUser(db, me.id)!, ctx.config.timezone);
  });

  app.delete('/me/avatar', { schema: { response: { 200: ref('Me') } } }, async (request) => {
    const me = request.auth!.user;
    fs.rmSync(fileOf(me.id), { force: true });
    if (me.avatar !== null) setVersion(me.id, null);
    return userToMe(findUser(db, me.id)!, ctx.config.timezone);
  });

  app.get<{ Params: { id: string }; Querystring: { v?: string } }>(
    '/users/:id/avatar',
    { schema: { params: idParams, querystring: { type: 'object', properties: { v: { type: 'string', maxLength: 40 } } } } },
    async (request, reply) => {
      const user = findUser(db, request.params.id);
      if (!user?.avatar) throw notFound('no profile photo');
      let picture: Buffer;
      try {
        picture = fs.readFileSync(fileOf(user.id));
      } catch {
        throw notFound('no profile photo');
      }
      const current = request.query.v === user.avatar;
      reply
        .header('content-type', 'image/webp')
        .header('x-content-type-options', 'nosniff')
        .header('cache-control', current ? 'private, max-age=31536000, immutable' : 'private, no-cache');
      return picture;
    },
  );
}
