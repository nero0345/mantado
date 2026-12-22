import type { FastifyInstance } from 'fastify';
import type { PushKind } from '@family-tasks/shared';
import type { AppContext } from '../context.ts';
import { deviceToWire, getDevice, revokeDevice, type DeviceRow } from '../auth/service.ts';
import { badRequest, conflict, HttpError, notFound } from '../errors.ts';
import { ref } from '../spec.ts';
import { readTask } from './records.ts';
import { isPushServiceUrl, pushHost } from '../notify/push.ts';

const idParams = { type: 'object', required: ['id'], properties: { id: { type: 'string', format: 'uuid' } } };

interface DevicePatch {
  name?: string;
  notifications_enabled?: boolean;
  quiet_start?: string | null;
  quiet_end?: string | null;
  notify_days?: number[];
  language?: string;
}

interface PushRegistration {
  kind: PushKind;
  /** Not for poll. */
  endpoint?: string;
  keys?: { p256dh?: string; auth?: string };
}

export async function deviceRoutes(app: FastifyInstance, ctx: AppContext) {
  const { db, now } = ctx;

  /** Own device or 404 (foreign ids are indistinguishable from unknown ones). */
  const ownDevice = (userId: string, id: string): DeviceRow => {
    const device = getDevice(db, id);
    if (!device || device.user_id !== userId || device.revoked_at) throw notFound('device not found');
    return device;
  };

  app.get('/devices', async (request) => {
    const { user, device } = request.auth!;
    const rows = db
      .prepare('SELECT * FROM devices WHERE user_id = ? AND api_key = 0 ORDER BY revoked_at IS NOT NULL, last_seen_at DESC')
      .all(user.id) as unknown as DeviceRow[];
    return rows.map((d) => deviceToWire(d, device.id));
  });

  app.patch<{ Params: { id: string }; Body: DevicePatch }>(
    '/devices/:id',
    { schema: { params: idParams, body: ref('DevicePatch') } },
    async (request) => {
      const { user, device: current } = request.auth!;
      const device = ownDevice(user.id, request.params.id);
      const body = request.body;
      const set = (column: string, value: unknown) =>
        db.prepare(`UPDATE devices SET ${column} = ? WHERE id = ?`).run(value as string, device.id);
      if (body.name !== undefined) set('name', body.name);
      if (body.notifications_enabled !== undefined) set('notifications_enabled', body.notifications_enabled ? 1 : 0);
      if (body.quiet_start !== undefined) set('quiet_start', body.quiet_start);
      if (body.quiet_end !== undefined) set('quiet_end', body.quiet_end);
      if (body.notify_days !== undefined) set('notify_days', JSON.stringify([...body.notify_days].sort()));
      if (body.language !== undefined) set('language', body.language);
      return deviceToWire(getDevice(db, device.id)!, current.id);
    },
  );

  app.post<{ Params: { id: string } }>('/devices/:id/revoke', { schema: { params: idParams } }, async (request, reply) => {
    const { user } = request.auth!;
    const device = getDevice(db, request.params.id);
    // Not found (instead of forbidden) for foreign devices, so ids cannot be probed.
    if (!device || (device.user_id !== user.id && user.role !== 'admin')) throw notFound('device not found');
    revokeDevice(db, device.id, now);
    return reply.status(204).send();
  });

  app.get('/push/config', async () => ({ vapid_public_key: ctx.vapidPublicKey }));

  app.put<{ Params: { id: string }; Body: PushRegistration }>(
    '/devices/:id/push',
    { schema: { params: idParams, body: ref('PushRegistration') } },
    async (request) => {
      const { user, device: current } = request.auth!;
      const device = ownDevice(user.id, request.params.id);
      const { kind, endpoint, keys } = request.body;
      if (kind === 'poll') {
        if (endpoint || keys) throw badRequest('poll takes no endpoint');
        db.prepare("UPDATE devices SET push_kind = 'poll', push_endpoint = NULL, push_keys = NULL WHERE id = ?").run(device.id);
        return deviceToWire(getDevice(db, device.id)!, current.id);
      }
      if (!endpoint) throw badRequest(`${kind} needs an endpoint`);
      if (kind === 'webpush' && (!keys?.p256dh || !keys.auth)) throw badRequest('webpush needs keys.p256dh and keys.auth');
      if (kind === 'webpush' && !isPushServiceUrl(endpoint, ctx.config.pushHosts)) {
        // The host (never the path, which identifies the subscription) says what to allow.
        throw badRequest(`endpoint is not a known push service: ${pushHost(endpoint)} (WEBPUSH_EXTRA_HOSTS)`);
      }
      // A browser has one subscription: if it was registered for an older device (re-login), move it.
      db.prepare('UPDATE devices SET push_kind = NULL, push_endpoint = NULL, push_keys = NULL WHERE push_endpoint = ? AND id != ?').run(
        endpoint,
        device.id,
      );
      db.prepare('UPDATE devices SET push_kind = ?, push_endpoint = ?, push_keys = ? WHERE id = ?').run(
        kind,
        endpoint,
        keys ? JSON.stringify(keys) : null,
        device.id,
      );
      return deviceToWire(getDevice(db, device.id)!, current.id);
    },
  );

  app.delete<{ Params: { id: string } }>('/devices/:id/push', { schema: { params: idParams } }, async (request) => {
    const { user, device: current } = request.auth!;
    const device = ownDevice(user.id, request.params.id);
    db.prepare('UPDATE devices SET push_kind = NULL, push_endpoint = NULL, push_keys = NULL WHERE id = ?').run(device.id);
    db.prepare('DELETE FROM device_messages WHERE device_id = ?').run(device.id);
    return deviceToWire(getDevice(db, device.id)!, current.id);
  });

  // Inbox of a device without push (D-059). `after` confirms everything up to that id: those
  // messages are deleted, the rest is returned in order.
  app.get<{ Querystring: { after?: number } }>(
    '/push/messages',
    { schema: { querystring: { type: 'object', additionalProperties: false, properties: { after: { type: 'integer', minimum: 0 } } } } },
    async (request) => {
      const { device } = request.auth!;
      const after = request.query.after ?? 0;
      db.prepare('DELETE FROM device_messages WHERE device_id = ? AND id <= ?').run(device.id, after);
      const rows = db
        .prepare('SELECT id, message FROM device_messages WHERE device_id = ? AND id > ? ORDER BY id LIMIT 200')
        .all(device.id, after) as { id: number; message: string }[];
      return { messages: rows.map((r) => ({ id: Number(r.id), message: JSON.parse(r.message) as unknown })) };
    },
  );

  // "Schlummern" (D-112): the reminder comes back to the calling device after `minutes`.
  app.post<{ Body: { task_id: string; tag: string; minutes?: number } }>(
    '/push/snooze',
    { schema: { body: ref('SnoozeRequest') } },
    async (request, reply) => {
      const { user, device } = request.auth!;
      readTask(ctx, user.id, request.body.task_id);
      const fireAt = now() + (request.body.minutes ?? 60) * 60_000;
      db.prepare(
        'INSERT INTO snoozes (device_id, tag, task_id, fire_at) VALUES (?, ?, ?, ?) ON CONFLICT (device_id, tag) DO UPDATE SET task_id = excluded.task_id, fire_at = excluded.fire_at',
      ).run(device.id, request.body.tag, request.body.task_id, fireAt);
      return reply.status(204).send();
    },
  );

  app.post<{ Params: { id: string } }>('/devices/:id/push/test', { schema: { params: idParams } }, async (request, reply) => {
    const { user } = request.auth!;
    const device = ownDevice(user.id, request.params.id);
    const registered = device.push_kind === 'poll' || (device.push_kind === 'webpush' && device.push_endpoint);
    if (!registered) throw conflict('no push registration');
    const result = await ctx.notifier.sendTest(device);
    if (result.outcome === 'sent') return reply.status(204).send();
    if (result.outcome === 'gone') throw conflict('the push subscription has expired, please enable notifications again');
    throw new HttpError(502, 'push_failed', `push service answered ${result.status ?? 'nothing'}`);
  });
}
