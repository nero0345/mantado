// Templates (D-217): tasks kept to be created again later. The apps create the tasks themselves, so
// this only stores them. They are few and rarely change, so they are not part of the sync: an app
// without this feature never sees them, and one with it keeps the last list for use without network.
import type { FastifyInstance } from 'fastify';
import type { Template, TemplateInput } from '@family-tasks/shared';
import type { AppContext } from '../context.ts';
import type { Row } from '../db/database.ts';
import { AccessContext } from '../domain/access.ts';
import { conflict, notFound } from '../errors.ts';
import { ref } from '../spec.ts';
import { idParams } from './records.ts';

export const MAX_TEMPLATES = 100;

export async function templateRoutes(app: FastifyInstance, ctx: AppContext) {
  const { db } = ctx;

  const toWire = (r: Row, access: AccessContext, userId: string): Template => {
    const topic = r.topic_id === null ? undefined : access.topics.get(String(r.topic_id));
    return {
      id: String(r.id),
      owner_id: String(r.owner_id),
      name: String(r.name),
      shared: Number(r.shared) === 1,
      topic_id: topic && !topic.deleted_at && access.topicAccess(topic, userId) ? topic.id : null,
      items: JSON.parse(String(r.items)) as Template['items'],
      updated_at: String(r.updated_at),
    };
  };

  app.get('/templates', async (request) => {
    const userId = request.auth!.user.id;
    const access = new AccessContext(db);
    const rows = db.prepare('SELECT * FROM templates WHERE owner_id = ? OR shared = 1 ORDER BY name COLLATE NOCASE, id').all(userId) as Row[];
    return rows.map((r) => toWire(r, access, userId));
  });

  app.put<{ Params: { id: string }; Body: TemplateInput }>(
    '/templates/:id',
    { schema: { params: idParams, body: ref('TemplateInput') } },
    async (request) => {
      const userId = request.auth!.user.id;
      const id = request.params.id.toLowerCase();
      const { name, shared, topic_id, items } = request.body;
      const existing = db.prepare('SELECT owner_id FROM templates WHERE id = ?').get(id) as Row | undefined;
      // Someone else's looks like none at all, shared or not: only the owner changes it.
      if (existing && existing.owner_id !== userId) throw notFound('template not found');
      if (!existing) {
        const { n } = db.prepare('SELECT COUNT(*) AS n FROM templates WHERE owner_id = ?').get(userId) as { n: number };
        if (n >= MAX_TEMPLATES) throw conflict('too many templates');
      }
      const access = new AccessContext(db);
      const topicId = topic_id && access.canWriteTopic(topic_id, userId) ? topic_id : null;
      db.prepare(
        `INSERT INTO templates (id, owner_id, name, shared, topic_id, items, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (id) DO UPDATE SET name = excluded.name, shared = excluded.shared, topic_id = excluded.topic_id,
           items = excluded.items, updated_at = excluded.updated_at`,
      ).run(id, userId, name.trim(), shared ? 1 : 0, topicId, JSON.stringify(items), new Date(ctx.now()).toISOString());
      return toWire(db.prepare('SELECT * FROM templates WHERE id = ?').get(id) as Row, access, userId);
    },
  );

  app.delete<{ Params: { id: string } }>('/templates/:id', { schema: { params: idParams } }, async (request, reply) => {
    const result = db.prepare('DELETE FROM templates WHERE id = ? AND owner_id = ?').run(request.params.id.toLowerCase(), request.auth!.user.id);
    if (Number(result.changes) === 0) throw notFound('template not found');
    return reply.status(204).send();
  });
}
