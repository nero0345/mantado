import type { FastifyInstance } from 'fastify';
import { VERSION } from '../version.ts';
import type { AppContext } from '../context.ts';

export async function healthRoutes(app: FastifyInstance, ctx: AppContext) {
  app.get('/health', { config: { public: true } }, async (_request, reply) => {
    try {
      ctx.db.prepare('SELECT 1').get();
      return { status: 'ok', version: VERSION };
    } catch {
      return reply.status(503).send({ status: 'error', version: VERSION });
    }
  });
}
