// Bringing back what was deleted (D-216).
import type { FastifyInstance } from 'fastify';
import type { AppContext } from '../context.ts';
import { transaction } from '../db/database.ts';
import { AccessContext } from '../domain/access.ts';
import { ChangeApplier } from '../domain/engine.ts';
import { listTrash } from '../domain/trash.ts';
import { notFound } from '../errors.ts';
import { ref } from '../spec.ts';

export async function trashRoutes(app: FastifyInstance, ctx: AppContext) {
  const { db } = ctx;

  app.get('/trash', async (request) => listTrash(db, new AccessContext(db), request.auth!.user.id, ctx.config.tombstoneRetentionDays));

  app.post<{ Body: { entity: 'task' | 'topic'; id: string } }>('/trash/restore', { schema: { body: ref('TrashRestore') } }, async (request, reply) => {
    const { user, device } = request.auth!;
    const { entity, id } = request.body;
    const affected = transaction(db, () => new ChangeApplier(ctx.engine, new AccessContext(db), user.id, device.id).restore(entity, id));
    if (!affected) throw notFound('nothing to restore');
    ctx.bus.notify(affected, device.id);
    return reply.status(204).send();
  });
}
