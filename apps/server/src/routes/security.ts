// Second factor (D-193) and access keys for other programs (D-192) of the signed-in user.
import type { FastifyInstance } from 'fastify';
import { verifyPassword } from '../auth/crypto.ts';
import { createDevice, type DeviceRow } from '../auth/service.ts';
import { beginTwoFactor, clearTwoFactor, enableTwoFactor, twoFactorStatus, useSecondFactor } from '../auth/totp.ts';
import type { AppContext } from '../context.ts';
import { transaction, type Db } from '../db/database.ts';
import { forbidden } from '../errors.ts';
import { ref } from '../spec.ts';

/** What an access key may call: tasks, projects and labels, nothing about accounts or devices. */
const KEY_ROUTES = ['/tasks', '/topics', '/labels'];

export function keyMayCall(method: string, routeUrl: string | undefined, readOnly: boolean): boolean {
  const path = (routeUrl ?? '').replace(/^\/api\/v1/, '');
  const reads = method === 'GET' || method === 'HEAD';
  if (path === '/me') return reads;
  return (reads || !readOnly) && KEY_ROUTES.some((r) => path === r || path.startsWith(`${r}/`));
}

function keyToWire(d: DeviceRow) {
  return { id: d.id, name: d.name, read_only: Number(d.key_read_only) === 1, created_at: d.created_at, last_used_at: d.last_seen_at };
}

function listKeys(db: Db, userId: string): DeviceRow[] {
  return db
    .prepare('SELECT * FROM devices WHERE user_id = ? AND api_key = 1 AND revoked_at IS NULL ORDER BY created_at')
    .all(userId) as unknown as DeviceRow[];
}

export async function securityRoutes(app: FastifyInstance, ctx: AppContext) {
  const { db, now } = ctx;
  const rateLimit = { max: ctx.config.loginRateLimitPerMinute, timeWindow: '1 minute' };

  app.get('/me/2fa', async (request) => twoFactorStatus(db, request.auth!.user.id));

  app.post<{ Body: { password: string } }>(
    '/me/2fa/setup',
    { schema: { body: ref('PasswordConfirmation') }, config: { rateLimit } },
    async (request) => {
      const { user } = request.auth!;
      if (!(await verifyPassword(request.body.password, user.password_hash))) throw forbidden('password is wrong');
      return beginTwoFactor(db, user.id, user.username);
    },
  );

  app.post<{ Body: { code: string } }>(
    '/me/2fa/enable',
    { schema: { body: ref('TwoFactorCode') }, config: { rateLimit } },
    async (request) => {
      const codes = enableTwoFactor(db, request.auth!.user.id, request.body.code.replace(/\s/g, ''), now());
      if (!codes) throw forbidden('code is wrong');
      return { recovery_codes: codes };
    },
  );

  app.post<{ Body: { password: string; code: string } }>(
    '/me/2fa/disable',
    { schema: { body: ref('TwoFactorDisable') }, config: { rateLimit } },
    async (request, reply) => {
      const { user } = request.auth!;
      if (!(await verifyPassword(request.body.password, user.password_hash))) throw forbidden('password is wrong');
      ctx.factorLimiter.check(user.id, now());
      if (!useSecondFactor(db, user.id, request.body.code, now())) {
        ctx.factorLimiter.failed(user.id, now());
        throw forbidden('code is wrong');
      }
      ctx.factorLimiter.passed(user.id);
      clearTwoFactor(db, user.id);
      return reply.status(204).send();
    },
  );

  app.get('/me/keys', async (request) => listKeys(db, request.auth!.user.id).map(keyToWire));

  app.post<{ Body: { name: string; password: string; read_only?: boolean } }>(
    '/me/keys',
    { schema: { body: ref('CreateAccessKeyRequest') }, config: { rateLimit } },
    async (request, reply) => {
      const { user } = request.auth!;
      if (!(await verifyPassword(request.body.password, user.password_hash))) throw forbidden('password is wrong');
      const { device, token } = transaction(db, () => {
        const created = createDevice(db, user.id, request.body.name, 'other', now);
        const readOnly = request.body.read_only ? 1 : 0;
        db.prepare('UPDATE devices SET api_key = 1, key_read_only = ?, notifications_enabled = 0, last_seen_at = NULL WHERE id = ?').run(readOnly, created.device.id);
        return { ...created, device: { ...created.device, key_read_only: readOnly } };
      });
      return reply.status(201).send({ ...keyToWire({ ...device, last_seen_at: null }), token });
    },
  );
}
