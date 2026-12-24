import type { ServerResponse } from 'node:http';
import type { FastifyInstance } from 'fastify';
import type { SyncRequest } from '@family-tasks/shared';
import type { AppContext } from '../context.ts';
import { authenticateToken } from '../auth/service.ts';
import { runSync } from '../domain/sync.ts';
import { ref } from '../spec.ts';

const HEARTBEAT_MS = 25_000;

export async function syncRoutes(app: FastifyInstance, ctx: AppContext) {
  app.post<{ Body: SyncRequest }>('/sync', { schema: { body: ref('SyncRequest') } }, async (request) => {
    const { user, device } = request.auth!;
    const outcome = runSync(ctx.engine, user.id, device.id, request.body);
    // Refused changes go to the log (ids and reason only, no content), so a message on a device can be traced.
    request.body.changes.forEach((change, i) => {
      const r = outcome.response.results[i];
      if (r && (r.status === 'rejected' || r.rejected_fields?.length)) {
        request.log.warn(
          { user: user.id, device: device.id, entity: change.entity, id: change.id, reason: r.reason, detail: r.message, fields: r.rejected_fields },
          'change refused',
        );
      }
    });
    if (outcome.changed) ctx.bus.notify(outcome.affectedUsers, device.id);
    return outcome.response;
  });

  // Open streams would keep app.close() (and with it `docker stop`) waiting: cut them first (D-199).
  // The clients reconnect as after any lost connection.
  const streams = new Set<ServerResponse>();
  app.addHook('preClose', async () => {
    for (const res of streams) res.destroy();
  });

  // Server-sent events: "something changed, please sync". Carries no data on purpose.
  app.get('/events', async (request, reply) => {
    const { user, device } = request.auth!;
    const token = request.headers.authorization!.slice(7).trim();
    reply.hijack();
    const res = reply.raw;
    // Hijacked: headers set by hooks (CORS for the desktop app, helmet) are copied over by hand.
    res.writeHead(200, {
      ...(reply.getHeaders() as Record<string, string | string[] | number>),
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    res.write('retry: 5000\n\n');
    res.write('event: hello\ndata: {}\n\n');

    const unsubscribe = ctx.bus.subscribe(user.id, device.id, () => res.write('event: sync\ndata: {}\n\n'));
    const heartbeat = setInterval(() => {
      // Revoked devices / disabled users lose the stream at the next heartbeat.
      if (!authenticateToken(ctx.db, token, ctx.now)) {
        res.end();
        return;
      }
      res.write(': ping\n\n');
    }, HEARTBEAT_MS);
    streams.add(res);
    const close = () => {
      streams.delete(res);
      clearInterval(heartbeat);
      unsubscribe();
    };
    request.raw.on('close', close);
    res.on('close', close);
  });
}
