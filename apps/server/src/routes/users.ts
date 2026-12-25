import type { FastifyInstance, FastifyRequest } from 'fastify';
import { uuid, type Role } from '@family-tasks/shared';
import type { AppContext } from '../context.ts';
import { generateToken, hashPassword, sha256, verifyPassword } from '../auth/crypto.ts';
import { createUser, findUser, revokeAllDevices, touchUser } from '../auth/service.ts';
import { clearTwoFactor } from '../auth/totp.ts';
import { readBackupStatus } from '../backup.ts';
import { transaction, type Row } from '../db/database.ts';
import { loadAllUsers, userToMe, userToPublic } from '../domain/records.ts';
import { wipeContent } from '../domain/wipe.ts';
import { conflict, forbidden, HttpError, notFound } from '../errors.ts';
import { ref } from '../spec.ts';

function requireAdmin(request: FastifyRequest) {
  if (request.auth?.user.role !== 'admin') throw forbidden('admin only');
}

const idParams = { type: 'object', required: ['id'], properties: { id: { type: 'string', format: 'uuid' } } };

export async function userRoutes(app: FastifyInstance, ctx: AppContext) {
  const { db, now } = ctx;
  const nowIso = () => new Date(now()).toISOString();
  // Same limit as the login: these routes check a password.
  const rateLimit = { max: ctx.config.loginRateLimitPerMinute, timeWindow: '1 minute' };
  // Where only some requests need the password, only those count.
  const confirmLimit = {
    ...rateLimit,
    hook: 'preHandler' as const,
    allowList: (request: FastifyRequest) => !(request.body as { current_password?: string } | undefined)?.current_password,
  };
  /**
   * Whoever hands out admin rights or sets a password confirms it with their own (D-201). Otherwise
   * a device left unlocked could make a second admin, who then switches off the first one's second factor.
   */
  const confirmPassword = async (request: FastifyRequest, password: string | undefined) => {
    if (!password) throw new HttpError(403, 'password_required', 'your own password is required for this');
    if (!(await verifyPassword(password, request.auth!.user.password_hash))) throw new HttpError(403, 'password_wrong', 'password is wrong');
  };
  const notifyAll = () => ctx.bus.notify(loadAllUsers(db).keys());

  app.get('/me', async (request) => userToMe(request.auth!.user, ctx.config.timezone));

  app.patch<{
    Body: {
      display_name?: string;
      default_reminder_min?: number | null;
      allday_reminder_time?: string | null;
      allday_reminder_days_before?: number;
      assign_new_tasks_to_me?: boolean;
      daily_summary_time?: string | null;
    };
  }>('/me', { schema: { body: ref('MePatch') } }, async (request) => {
    const me = request.auth!.user;
    const { display_name, default_reminder_min, allday_reminder_time, allday_reminder_days_before, assign_new_tasks_to_me, daily_summary_time } =
      request.body;
    transaction(db, () => {
      if (display_name !== undefined) {
        db.prepare('UPDATE users SET display_name = ? WHERE id = ?').run(display_name, me.id);
        touchUser(db, me.id);
      }
      if (default_reminder_min !== undefined) {
        db.prepare('UPDATE users SET default_lead_min = ? WHERE id = ?').run(default_reminder_min, me.id);
      }
      if (allday_reminder_time !== undefined) {
        db.prepare('UPDATE users SET allday_reminder_time = ? WHERE id = ?').run(allday_reminder_time, me.id);
      }
      if (allday_reminder_days_before !== undefined) {
        db.prepare('UPDATE users SET allday_reminder_days = ? WHERE id = ?').run(allday_reminder_days_before, me.id);
      }
      if (daily_summary_time !== undefined) {
        db.prepare('UPDATE users SET daily_summary_time = ? WHERE id = ?').run(daily_summary_time, me.id);
      }
      if (assign_new_tasks_to_me !== undefined) {
        db.prepare('UPDATE users SET assign_self = ? WHERE id = ?').run(assign_new_tasks_to_me ? 1 : 0, me.id);
      }
    });
    if (display_name !== undefined) notifyAll();
    return userToMe(findUser(db, me.id)!, ctx.config.timezone);
  });

  app.post<{ Body: { current_password: string; new_password: string; revoke_other_devices?: boolean } }>(
    '/me/password',
    { schema: { body: ref('ChangePasswordRequest') }, config: { rateLimit } },
    async (request, reply) => {
      const { user, device } = request.auth!;
      const { current_password, new_password, revoke_other_devices = true } = request.body;
      if (!(await verifyPassword(current_password, user.password_hash))) throw forbidden('current password is wrong');
      const hash = await hashPassword(new_password);
      transaction(db, () => {
        db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hash, user.id);
        if (revoke_other_devices) revokeAllDevices(db, user.id, now, device.id);
      });
      ctx.factorLimiter.passed(user.id);
      return reply.status(204).send();
    },
  );

  app.get('/users', async () => [...loadAllUsers(db).values()].map(userToPublic).sort((a, b) => a.display_name.localeCompare(b.display_name)));

  app.post<{ Body: { username: string; display_name: string; password: string; role?: Role; current_password?: string } }>(
    '/users',
    { schema: { body: ref('CreateUserRequest') }, config: { rateLimit: confirmLimit } },
    async (request, reply) => {
      requireAdmin(request);
      if (request.body.role === 'admin') await confirmPassword(request, request.body.current_password);
      const user = await createUser(db, request.body, now);
      notifyAll();
      return reply.status(201).send(userToPublic(user));
    },
  );

  app.patch<{ Params: { id: string }; Body: { display_name?: string; role?: Role; disabled?: boolean; current_password?: string } }>(
    '/users/:id',
    { schema: { params: idParams, body: ref('UserPatch') }, config: { rateLimit: confirmLimit } },
    async (request) => {
      requireAdmin(request);
      let target = findUser(db, request.params.id);
      if (!target) throw notFound('user not found');
      const { display_name, role, disabled, current_password } = request.body;
      const becomesAdmin = role === 'admin' && target.role !== 'admin';
      const adminReturns = disabled === false && target.disabled_at !== null && (role ?? target.role) === 'admin';
      if (becomesAdmin || adminReturns) {
        await confirmPassword(request, current_password);
        // May have changed while the password was checked.
        target = findUser(db, target.id)!;
      }
      transaction(db, () => {
        const admins = Number(
          (db.prepare("SELECT COUNT(*) AS c FROM users WHERE role = 'admin' AND disabled_at IS NULL").get() as Row).c,
        );
        const losesAdmin = target.role === 'admin' && target.disabled_at === null && (role === 'user' || disabled === true);
        if (losesAdmin && admins <= 1) throw conflict('at least one active admin is required');
        if (display_name !== undefined) db.prepare('UPDATE users SET display_name = ? WHERE id = ?').run(display_name, target.id);
        if (role !== undefined) db.prepare('UPDATE users SET role = ? WHERE id = ?').run(role, target.id);
        if (disabled === true && target.disabled_at === null) {
          db.prepare('UPDATE users SET disabled_at = ? WHERE id = ?').run(nowIso(), target.id);
          revokeAllDevices(db, target.id, now);
        } else if (disabled === false) {
          db.prepare('UPDATE users SET disabled_at = NULL WHERE id = ?').run(target.id);
        }
        touchUser(db, target.id);
      });
      notifyAll();
      return userToPublic(findUser(db, target.id)!);
    },
  );

  app.post<{ Params: { id: string }; Body: { new_password: string; current_password?: string } }>(
    '/users/:id/password',
    { schema: { params: idParams, body: ref('ResetPasswordRequest') }, config: { rateLimit } },
    async (request, reply) => {
      requireAdmin(request);
      const target = findUser(db, request.params.id);
      if (!target) throw notFound('user not found');
      await confirmPassword(request, request.body.current_password);
      const hash = await hashPassword(request.body.new_password);
      transaction(db, () => {
        db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hash, target.id);
        // The way back for someone who lost phone and recovery codes (D-193). Not for the admin's
        // own account: a borrowed session must not be able to switch off the second factor.
        if (target.id !== request.auth!.user.id) clearTwoFactor(db, target.id);
        revokeAllDevices(db, target.id, now, target.id === request.auth!.user.id ? request.auth!.device.id : undefined);
      });
      ctx.factorLimiter.passed(target.id);
      return reply.status(204).send();
    },
  );

  // ---------- invites ----------

  // "Alles löschen" (D-178): tasks, projects and shopping lists of everyone; accounts stay.
  app.post<{ Body: { password: string } }>('/wipe', { schema: { body: ref('WipeRequest') }, config: { rateLimit } }, async (request) => {
    requireAdmin(request);
    const me = request.auth!.user;
    if (!(await verifyPassword(request.body.password, me.password_hash))) throw forbidden('password is wrong');
    const stats = wipeContent(db, now(), ctx.engine.clock.now());
    request.log.warn({ user: me.id, ...stats }, 'all content wiped');
    notifyAll();
    return stats;
  });

  app.get('/backup', async (request) => {
    requireAdmin(request);
    return readBackupStatus(ctx.config.dataDir, ctx.config.backupWarnDays, now());
  });

  app.get('/invites', async (request) => {
    requireAdmin(request);
    return (
      db
        .prepare('SELECT id, role, created_by, created_at, expires_at FROM invites WHERE used_at IS NULL AND expires_at > ? ORDER BY created_at')
        .all(nowIso()) as Row[]
    ).map((r) => ({ ...r }));
  });

  app.post<{ Body: { role?: Role; expires_in_hours?: number; current_password?: string } }>(
    '/invites',
    { schema: { body: ref('CreateInviteRequest') }, config: { rateLimit: confirmLimit } },
    async (request, reply) => {
      requireAdmin(request);
      const role = request.body.role ?? 'user';
      if (role === 'admin') await confirmPassword(request, request.body.current_password);
      const hours = request.body.expires_in_hours ?? 72;
      const code = generateToken('inv');
      const id = uuid();
      const expiresAt = new Date(now() + hours * 3_600_000).toISOString();
      db.prepare('INSERT INTO invites (id, code_hash, role, created_by, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)').run(
        id,
        sha256(code),
        role,
        request.auth!.user.id,
        nowIso(),
        expiresAt,
      );
      return reply.status(201).send({ id, code, role, expires_at: expiresAt });
    },
  );

  app.delete<{ Params: { id: string } }>('/invites/:id', { schema: { params: idParams } }, async (request, reply) => {
    requireAdmin(request);
    const res = db.prepare('DELETE FROM invites WHERE id = ? AND used_at IS NULL').run(request.params.id);
    if (Number(res.changes) === 0) throw notFound('invite not found');
    return reply.status(204).send();
  });
}
