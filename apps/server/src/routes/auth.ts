import type { FastifyInstance } from 'fastify';
import type { Platform } from '@family-tasks/shared';
import type { AppContext } from '../context.ts';
import { getDummyHash, hashPassword, sha256, verifyPassword } from '../auth/crypto.ts';
import {
  createDevice,
  deviceToWire,
  findUserByUsername,
  insertUser,
  revokeDevice,
  rotateDeviceToken,
} from '../auth/service.ts';
import { twoFactorStatus, useSecondFactor } from '../auth/totp.ts';
import { transaction } from '../db/database.ts';
import { userToMe } from '../domain/records.ts';
import { HttpError, notFound, unauthorized } from '../errors.ts';
import { ref } from '../spec.ts';

interface LoginBody {
  username: string;
  password: string;
  device_name: string;
  platform: Platform;
  /** Second factor, when the account has one (D-193). */
  code?: string;
}

interface AcceptInviteBody extends Omit<LoginBody, 'code'> {
  code: string;
  display_name: string;
}

export async function authRoutes(app: FastifyInstance, ctx: AppContext) {
  const { db, now } = ctx;
  const rateLimit = { max: ctx.config.loginRateLimitPerMinute, timeWindow: '1 minute' };

  app.post<{ Body: LoginBody }>(
    '/auth/login',
    { schema: { body: ref('LoginRequest') }, config: { public: true, rateLimit } },
    async (request) => {
      const { username, password, device_name, platform, code } = request.body;
      const user = findUserByUsername(db, username);
      // Always run a password check so the response time does not reveal whether the user exists.
      const ok = await verifyPassword(password, user?.password_hash ?? (await getDummyHash()));
      if (!user || !ok || user.disabled_at) throw unauthorized('wrong username or password');
      // Only after the password was right, so nobody learns from outside which accounts have a second factor.
      if (twoFactorStatus(db, user.id).enabled) {
        if (!code) throw new HttpError(401, 'code_required', 'code of the authenticator app required');
        ctx.factorLimiter.check(user.id, now());
        if (!useSecondFactor(db, user.id, code, now())) {
          ctx.factorLimiter.failed(user.id, now());
          throw new HttpError(401, 'code_invalid', 'wrong code');
        }
        ctx.factorLimiter.passed(user.id);
      }
      const { device, token } = createDevice(db, user.id, device_name, platform, now);
      request.log.info({ userId: user.id, deviceId: device.id }, 'login');
      return { token, user: userToMe(user, ctx.config.timezone), device: deviceToWire(device, device.id) };
    },
  );

  app.post<{ Body: AcceptInviteBody }>(
    '/auth/invite/accept',
    { schema: { body: ref('AcceptInviteRequest') }, config: { public: true, rateLimit } },
    async (request, reply) => {
      const body = request.body;
      const invite = db
        .prepare('SELECT * FROM invites WHERE code_hash = ? AND used_at IS NULL AND expires_at > ?')
        .get(sha256(body.code.trim()), new Date(now()).toISOString()) as { id: string; role: 'admin' | 'user' } | undefined;
      if (!invite) throw notFound('invite code invalid or expired');
      const passwordHash = await hashPassword(body.password);
      // Account and redemption in one transaction (D-201): several requests with the same code may
      // get this far while hashing, and only one of them may leave an account behind.
      const { user, ...result } = transaction(db, () => {
        const user = insertUser(db, { username: body.username, display_name: body.display_name, role: invite.role }, passwordHash, now);
        const used = db
          .prepare('UPDATE invites SET used_at = ?, used_by = ? WHERE id = ? AND used_at IS NULL')
          .run(new Date(now()).toISOString(), user.id, invite.id);
        // Lost a race with another redemption, or the invite was withdrawn meanwhile: no account either.
        if (Number(used.changes) !== 1) throw new HttpError(409, 'conflict', 'invite already used');
        return { user, ...createDevice(db, user.id, body.device_name, body.platform, now) };
      });
      return reply.status(201).send({ token: result.token, user: userToMe(user, ctx.config.timezone), device: deviceToWire(result.device, result.device.id) });
    },
  );

  app.post('/auth/refresh', async (request) => {
    return { token: rotateDeviceToken(db, request.auth!.device.id) };
  });

  app.post('/auth/logout', async (request, reply) => {
    revokeDevice(db, request.auth!.device.id, now);
    return reply.status(204).send();
  });
}
