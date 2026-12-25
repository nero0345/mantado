// Templates (D-217): one or more tasks kept to be created again later, e.g. "Urlaub packen" or
// "Kindergeburtstag". Dates are kept as a distance to the day it is about, so a template can be
// started for any date. Same rules in Kotlin (core/Templates.kt).
import { addDays, isCalendarDate } from './dates.ts';
import type { LocalDate, Task, TaskFields, TemplateItem, TemplateSubtask, Topic, Uuid } from './types.ts';
import { compareManual, isListable } from './views.ts';

export const MAX_TEMPLATE_ITEMS = 200;
export const MAX_TEMPLATE_SUBTASKS = 100;
const DAY_MS = 86_400_000;

/** Days from `from` to `to`, limited to what the server takes (ten years). */
function distance(from: LocalDate, to: LocalDate): number {
  const days = Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);
  return Math.max(-3660, Math.min(3660, days));
}

const dated = (t: Pick<Task, 'due_date'>): t is { due_date: LocalDate } => t.due_date !== null && isCalendarDate(t.due_date);

/**
 * The tasks as template items, in manual order with their subtasks. The day everything counts from
 * is the latest date among them: for a birthday party that is the party itself, and what has to be
 * done before keeps its distance. Series, reminders, comments and attachments are not part of it.
 */
export function templateItems(tasks: readonly Task[], all: Iterable<Task>): TemplateItem[] {
  const roots = tasks.filter(isListable).sort(compareManual).slice(0, MAX_TEMPLATE_ITEMS);
  const wanted = new Set(roots.map((t) => t.id));
  const children = new Map<Uuid, Task[]>();
  for (const t of all) {
    if (t.parent_id === null || t.deleted_at !== null || !wanted.has(t.parent_id)) continue;
    children.set(t.parent_id, [...(children.get(t.parent_id) ?? []), t]);
  }
  const dates = roots.filter(dated).map((t) => t.due_date!).sort();
  const day0 = dates[dates.length - 1] ?? null;
  const day = (t: Task) => (day0 !== null && dated(t) ? distance(day0, t.due_date) : null);
  return roots.map((t) => ({
    title: t.title,
    description: t.description,
    day: day(t),
    due_time: day(t) === null ? null : t.due_time,
    location: t.location,
    priority: t.priority,
    label_ids: [...t.label_ids],
    assignee_id: t.assignee_id,
    subtasks: (children.get(t.id) ?? [])
      .sort(compareManual)
      .slice(0, MAX_TEMPLATE_SUBTASKS)
      .map((c): TemplateSubtask => ({ title: c.title, description: c.description, day: day(c) })),
  }));
}

/** The open tasks of a project, for a template of the whole project. */
export function templateTasksOfTopic(tasks: Iterable<Task>, topic: Pick<Topic, 'id'>): Task[] {
  return [...tasks].filter((t) => isListable(t) && t.topic_id === topic.id && t.status !== 'done');
}

/** Whether the template knows dates, so that starting it needs a day. */
export function templateHasDates(items: readonly TemplateItem[]): boolean {
  return items.some((i) => i.day !== null || i.subtasks.some((s) => s.day !== null));
}

export interface PlannedTemplateTask {
  fields: TaskFields & { title: string };
  subtasks: (TaskFields & { title: string })[];
}

/**
 * What starting a template for `date` creates (null = without dates). A day that is already over
 * becomes today. A single task that had no date gets the chosen one.
 */
export function planTemplate(items: readonly TemplateItem[], date: LocalDate | null, today: LocalDate, isActive: (user: Uuid) => boolean = () => true): PlannedTemplateTask[] {
  const on = (day: number | null): LocalDate | null => {
    if (date === null || day === null) return null;
    const due = addDays(date, day);
    return due < today && date >= today ? today : due;
  };
  const single = items.length === 1 && !templateHasDates(items);
  return items.map((i) => {
    const due_date = single ? date : on(i.day);
    return {
      fields: {
        title: i.title,
        description: i.description,
        due_date,
        due_time: due_date === null ? null : i.due_time,
        location: i.location,
        priority: i.priority,
        label_ids: [...i.label_ids],
        assignee_id: i.assignee_id !== null && isActive(i.assignee_id) ? i.assignee_id : null,
      },
      subtasks: i.subtasks.map((s) => ({ title: s.title, description: s.description, due_date: on(s.day) })),
    };
  });
}
