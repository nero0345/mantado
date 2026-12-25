// REST endpoints for tasks, topics and labels ("Einzelaktionen und Admin-Werkzeuge").
// Writes go through the same merge engine as the sync, but all-or-nothing.
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { isLang, uuid, type WritableEntity } from '@family-tasks/shared';
import type { AppContext } from '../context.ts';
import type { Row } from '../db/database.ts';
import { AccessContext } from '../domain/access.ts';
import {
  labelFromRow,
  labelToWire,
  loadLabel,
  taskFromRow,
  taskToWire,
  topicToWire,
} from '../domain/records.ts';
import { taskHistory } from '../domain/history.ts';
import { applySingle, ChangeRejectedError } from '../domain/sync.ts';
import { conflict, errorFromChangeResult, notFound } from '../errors.ts';
import { ref } from '../spec.ts';

export const idParams = { type: 'object', required: ['id'], properties: { id: { type: 'string', format: 'uuid' } } };

export function writeOne(
  ctx: AppContext,
  request: FastifyRequest,
  entity: WritableEntity,
  id: string,
  fields: Record<string, unknown>,
): void {
  const { user, device } = request.auth!;
  try {
    const affected = applySingle(ctx.engine, user.id, device.id, entity, id, fields, uuid());
    ctx.bus.notify(affected, device.id);
  } catch (err) {
    if (err instanceof ChangeRejectedError) throw errorFromChangeResult(err.result);
    throw err;
  }
}

function existsAnywhere(ctx: AppContext, table: string, entity: string, id: string): boolean {
  return (
    !!ctx.db.prepare(`SELECT 1 FROM ${table} WHERE id = ?`).get(id) ||
    !!ctx.db.prepare('SELECT 1 FROM purged WHERE entity = ? AND id = ?').get(entity, id)
  );
}

export function readTask(ctx: AppContext, userId: string, id: string) {
  const access = new AccessContext(ctx.db);
  const task = access.getTask(id);
  const level = task ? access.taskAccess(task, userId) : null;
  if (!task || !level) throw notFound('task not found');
  return taskToWire(task, level);
}

export function readTopic(ctx: AppContext, userId: string, id: string) {
  const access = new AccessContext(ctx.db);
  const topic = access.topics.get(id);
  const level = topic ? access.topicAccess(topic, userId) : null;
  if (!topic || !level) throw notFound('topic not found');
  return topicToWire(topic, level);
}

interface TaskQuery {
  topic_id?: string;
  inbox?: boolean;
  assignee_id?: string;
  due_from?: string;
  due_to?: string;
  include_done?: boolean;
}

export async function taskRoutes(app: FastifyInstance, ctx: AppContext) {
  app.get<{ Querystring: TaskQuery }>(
    '/tasks',
    {
      schema: {
        querystring: {
          type: 'object',
          additionalProperties: false,
          properties: {
            topic_id: { type: 'string', format: 'uuid' },
            inbox: { type: 'boolean' },
            assignee_id: { type: 'string', format: 'uuid' },
            due_from: { type: 'string', format: 'date' },
            due_to: { type: 'string', format: 'date' },
            include_done: { type: 'boolean', default: true },
          },
        },
      },
    },
    async (request) => {
      const q = request.query;
      const userId = request.auth!.user.id;
      const access = new AccessContext(ctx.db);
      const rows = ctx.db.prepare('SELECT * FROM tasks WHERE deleted_at IS NULL ORDER BY sort_key, created_at').all() as Row[];
      const result = [];
      for (const row of rows) {
        const t = taskFromRow(row);
        if (q.topic_id && t.topic_id !== q.topic_id) continue;
        if (q.inbox && t.topic_id !== null) continue;
        if (q.assignee_id && t.assignee_id !== q.assignee_id) continue;
        if (q.due_from && (!t.due_date || t.due_date < q.due_from)) continue;
        if (q.due_to && (!t.due_date || t.due_date > q.due_to)) continue;
        if (q.include_done === false && t.status === 'done') continue;
        const level = access.taskAccess(t, userId);
        if (level) result.push(taskToWire(t, level));
      }
      return result;
    },
  );

  app.get<{ Params: { id: string } }>('/tasks/:id', { schema: { params: idParams } }, async (request) =>
    readTask(ctx, request.auth!.user.id, request.params.id),
  );

  // What happened to the task (D-165), as text in the language of this device.
  app.get<{ Params: { id: string } }>('/tasks/:id/history', { schema: { params: idParams } }, async (request) => {
    const { user, device } = request.auth!;
    readTask(ctx, user.id, request.params.id);
    const entries = taskHistory(ctx.db, new AccessContext(ctx.db), user.id, request.params.id, isLang(device.language) ? device.language : 'de', ctx.now(), ctx.config.timezone);
    return { entries };
  });

  app.post<{ Body: Record<string, unknown> & { id?: string } }>(
    '/tasks',
    { schema: { body: ref('TaskCreate') } },
    async (request, reply) => {
      const { id = uuid(), ...fields } = request.body;
      if (existsAnywhere(ctx, 'tasks', 'task', id)) throw conflict('id already exists');
      writeOne(ctx, request, 'task', id, fields);
      return reply.status(201).send(readTask(ctx, request.auth!.user.id, id));
    },
  );

  app.patch<{ Params: { id: string }; Body: Record<string, unknown> }>(
    '/tasks/:id',
    { schema: { params: idParams, body: ref('TaskFields') } },
    async (request) => {
      readTask(ctx, request.auth!.user.id, request.params.id); // 404 for unknown / invisible
      writeOne(ctx, request, 'task', request.params.id, request.body);
      return readTask(ctx, request.auth!.user.id, request.params.id);
    },
  );

  app.delete<{ Params: { id: string } }>('/tasks/:id', { schema: { params: idParams } }, async (request, reply) => {
    readTask(ctx, request.auth!.user.id, request.params.id);
    writeOne(ctx, request, 'task', request.params.id, { deleted_at: new Date(ctx.now()).toISOString() });
    return reply.status(204).send();
  });
}

export async function topicRoutes(app: FastifyInstance, ctx: AppContext) {
  app.get('/topics', async (request) => {
    const userId = request.auth!.user.id;
    const access = new AccessContext(ctx.db);
    const result = [];
    for (const topic of access.topics.values()) {
      const level = access.topicAccess(topic, userId);
      if (level && !topic.deleted_at) result.push(topicToWire(topic, level));
    }
    return result.sort((a, b) => (a.sort_key < b.sort_key ? -1 : a.sort_key > b.sort_key ? 1 : a.name.localeCompare(b.name)));
  });

  app.get<{ Params: { id: string } }>('/topics/:id', { schema: { params: idParams } }, async (request) =>
    readTopic(ctx, request.auth!.user.id, request.params.id),
  );

  app.post<{ Body: Record<string, unknown> & { id?: string } }>(
    '/topics',
    { schema: { body: ref('TopicCreate') } },
    async (request, reply) => {
      const { id = uuid(), ...fields } = request.body;
      if (existsAnywhere(ctx, 'topics', 'topic', id)) throw conflict('id already exists');
      writeOne(ctx, request, 'topic', id, fields);
      return reply.status(201).send(readTopic(ctx, request.auth!.user.id, id));
    },
  );

  app.patch<{ Params: { id: string }; Body: Record<string, unknown> }>(
    '/topics/:id',
    { schema: { params: idParams, body: ref('TopicFields') } },
    async (request) => {
      readTopic(ctx, request.auth!.user.id, request.params.id);
      writeOne(ctx, request, 'topic', request.params.id, request.body);
      return readTopic(ctx, request.auth!.user.id, request.params.id);
    },
  );

  app.delete<{ Params: { id: string } }>('/topics/:id', { schema: { params: idParams } }, async (request, reply) => {
    readTopic(ctx, request.auth!.user.id, request.params.id);
    writeOne(ctx, request, 'topic', request.params.id, { deleted_at: new Date(ctx.now()).toISOString() });
    return reply.status(204).send();
  });
}

export async function labelRoutes(app: FastifyInstance, ctx: AppContext) {
  const readLabel = (id: string) => {
    const label = loadLabel(ctx.db, id);
    if (!label) throw notFound('label not found');
    return labelToWire(label);
  };

  app.get('/labels', async () =>
    (ctx.db.prepare('SELECT * FROM labels WHERE deleted_at IS NULL ORDER BY name COLLATE NOCASE').all() as Row[]).map(
      (r) => labelToWire(labelFromRow(r)),
    ),
  );

  app.post<{ Body: Record<string, unknown> & { id?: string } }>(
    '/labels',
    { schema: { body: ref('LabelCreate') } },
    async (request, reply) => {
      const { id = uuid(), ...fields } = request.body;
      if (existsAnywhere(ctx, 'labels', 'label', id)) throw conflict('id already exists');
      writeOne(ctx, request, 'label', id, fields);
      return reply.status(201).send(readLabel(id));
    },
  );

  app.patch<{ Params: { id: string }; Body: Record<string, unknown> }>(
    '/labels/:id',
    { schema: { params: idParams, body: ref('LabelFields') } },
    async (request) => {
      readLabel(request.params.id);
      writeOne(ctx, request, 'label', request.params.id, request.body);
      return readLabel(request.params.id);
    },
  );

  app.delete<{ Params: { id: string } }>('/labels/:id', { schema: { params: idParams } }, async (request, reply) => {
    readLabel(request.params.id);
    writeOne(ctx, request, 'label', request.params.id, { deleted_at: new Date(ctx.now()).toISOString() });
    return reply.status(204).send();
  });
}
