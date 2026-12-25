// Templates (D-217). They live on the server; the last list is kept here, so a template can also be
// started without network. Saving, changing and deleting one needs a connection.
import { useLiveQuery } from 'dexie-react-hooks';
import { guessTopicIcon, planTemplate, uuid, type LocalDate, type Template, type TemplateInput } from '@family-tasks/shared';
import { api } from './api.ts';
import { createTask, createTopic } from './actions.ts';
import { db } from './db.ts';
import { TOPIC_COLORS } from './format.ts';

const KEY = 'templates';

async function keep(change: (list: Template[]) => Template[]): Promise<void> {
  await db.transaction('rw', db.meta, async () => {
    const list = ((await db.meta.get(KEY))?.value as Template[] | undefined) ?? [];
    await db.meta.put({ key: KEY, value: change(list).sort((a, b) => a.name.localeCompare(b.name)) });
  });
}

/** The templates as last seen; undefined until the first list arrived. */
export function useTemplates(): Template[] | undefined {
  return useLiveQuery(async () => (await db.meta.get(KEY))?.value as Template[] | undefined, []);
}

export async function refreshTemplates(): Promise<void> {
  const list = await api<Template[]>('GET', '/templates');
  await keep(() => list);
}

export async function saveTemplate(input: TemplateInput, id = uuid()): Promise<Template> {
  const saved = await api<Template>('PUT', `/templates/${id}`, input);
  await keep((list) => [...list.filter((t) => t.id !== id), saved]);
  return saved;
}

export async function deleteTemplate(id: string): Promise<void> {
  await api('DELETE', `/templates/${id}`);
  await keep((list) => list.filter((t) => t.id !== id));
}

/** Where the tasks of a template go: the Inbox, a project, or a new project of that name. */
export type TemplateTarget = { kind: 'inbox' } | { kind: 'topic'; id: string } | { kind: 'new'; name: string };

/** Creates the tasks; returns the project they are in (null = Inbox) and how many there are. */
export async function startTemplate(template: Template, date: LocalDate | null, target: TemplateTarget, today: LocalDate): Promise<{ topicId: string | null; count: number }> {
  const active = new Set((await db.users.toArray()).filter((u) => !u.disabled).map((u) => u.id));
  const labels = new Set((await db.labels.toArray()).filter((l) => !l.deleted_at).map((l) => l.id));
  let topicId: string | null = null;
  if (target.kind === 'topic') topicId = target.id;
  if (target.kind === 'new') topicId = (await createTopic({ name: target.name, color: TOPIC_COLORS[0], icon: guessTopicIcon(target.name, false) })).id;
  const plan = planTemplate(template.items, date, today, (id) => active.has(id));
  for (const { fields, subtasks } of plan) {
    // Nobody set: the profile setting "assign new tasks to me" decides (D-097).
    const { assignee_id, label_ids = [], ...rest } = fields;
    const task = await createTask({ ...rest, label_ids: label_ids.filter((id) => labels.has(id)), topic_id: topicId, ...(assignee_id ? { assignee_id } : {}) });
    for (const s of subtasks) await createTask({ ...s, parent_id: task.id });
  }
  return { topicId, count: plan.length };
}
