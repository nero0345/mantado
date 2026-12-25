// What happened to a task (D-165): "Ben hat das Datum auf Fr., 11.12. gelegt". The engine records
// every change of a task inside the sync transaction; GET /tasks/{id}/history renders the
// entries in the language of the asking device. Several quick edits of the same kind by the same
// person become one entry. Entries go with their task when it is purged.
import { N_, describeDay, translate, zonedToday, type Lang } from '@family-tasks/shared';
import type { Db, Row } from '../db/database.ts';
import type { AccessContext } from './access.ts';
import type { TaskState } from './records.ts';

export type HistoryKind =
  | 'created'
  | 'title'
  | 'due'
  | 'skipped'
  | 'status'
  | 'assignee'
  | 'topic'
  | 'priority'
  | 'details'
  | 'subtask_added'
  | 'subtask_done'
  | 'restored';

/** Edits of the same kind by the same person within this time are merged into one entry. */
export const MERGE_MS = 10 * 60_000;
export const HISTORY_LIMIT = 50;

const DETAIL_FIELDS = ['description', 'location', 'label_ids', 'recurrence', 'rotation_ids', 'duration_min'];

interface Entry {
  kind: HistoryKind;
  old: unknown;
  new: unknown;
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

function entriesOf(prev: TaskState, next: TaskState, applied: readonly string[]): Entry[] {
  const changed = (f: keyof TaskState) => applied.includes(f) && !same(prev[f], next[f]);
  const out: Entry[] = [];
  if (changed('title')) out.push({ kind: 'title', old: prev.title, new: next.title });
  if (changed('due_date') && changed('skip_count') && next.due_time === prev.due_time) {
    // Also the way back ("Rückgängig"), which then removes the entry again (D-209).
    out.push({ kind: 'skipped', old: { date: prev.due_date, time: prev.due_time }, new: { date: next.due_date, time: next.due_time } });
  } else if (changed('due_date') || changed('due_time')) {
    out.push({ kind: 'due', old: { date: prev.due_date, time: prev.due_time }, new: { date: next.due_date, time: next.due_time } });
  }
  if (changed('status')) out.push({ kind: 'status', old: prev.status, new: next.status });
  if (changed('assignee_id')) out.push({ kind: 'assignee', old: prev.assignee_id, new: next.assignee_id });
  if (changed('topic_id')) out.push({ kind: 'topic', old: prev.topic_id, new: next.topic_id });
  if (changed('priority')) out.push({ kind: 'priority', old: prev.priority, new: next.priority });
  const details = DETAIL_FIELDS.filter((f) => changed(f as keyof TaskState));
  if (details.length > 0) out.push({ kind: 'details', old: null, new: details });
  return out;
}

/** Records a task change; called by the engine after it saved the task. */
export function recordTaskHistory(db: Db, actorId: string, prev: TaskState | null, next: TaskState, applied: readonly string[], now: number): void {
  if (next.deleted_at) return;
  const at = new Date(now).toISOString();
  if (next.parent_id !== null) {
    // Subtasks show up in the history of their task.
    if (prev === null) add(db, next.parent_id, actorId, at, now, { kind: 'subtask_added', old: null, new: next.title }, false);
    else if (applied.includes('status') && prev.status !== 'done' && next.status === 'done') {
      add(db, next.parent_id, actorId, at, now, { kind: 'subtask_done', old: null, new: next.title }, false);
    }
    return;
  }
  if (prev === null) {
    add(db, next.id, actorId, at, now, { kind: 'created', old: null, new: null }, false);
    return;
  }
  for (const e of entriesOf(prev, next, applied)) add(db, next.id, actorId, at, now, e, true);
}

/** Brought back from "Zuletzt gelöscht" (D-216). */
export function recordRestored(db: Db, actorId: string, taskId: string, now: number): void {
  add(db, taskId, actorId, new Date(now).toISOString(), now, { kind: 'restored', old: null, new: null }, false);
}

function add(db: Db, taskId: string, actorId: string, at: string, now: number, e: Entry, merge: boolean): void {
  if (merge) {
    const last = db.prepare('SELECT * FROM task_history WHERE task_id = ? ORDER BY id DESC LIMIT 1').get(taskId) as Row | undefined;
    if (last && String(last.actor_id) === actorId && String(last.kind) === e.kind && now - Date.parse(String(last.at)) < MERGE_MS) {
      const old = last.old === null ? null : JSON.parse(String(last.old));
      // Back where it started: the entry is gone (e.g. done and undone right away).
      if (e.kind !== 'details' && same(old, e.new)) db.prepare('DELETE FROM task_history WHERE id = ?').run(Number(last.id));
      else {
        const value = e.kind === 'details' ? [...new Set([...(JSON.parse(String(last.new)) as string[]), ...(e.new as string[])])] : e.new;
        db.prepare('UPDATE task_history SET new = ?, at = ? WHERE id = ?').run(JSON.stringify(value), at, Number(last.id));
      }
      return;
    }
  }
  db.prepare('INSERT INTO task_history (task_id, actor_id, at, kind, old, new) VALUES (?, ?, ?, ?, ?, ?)').run(
    taskId,
    actorId,
    at,
    e.kind,
    e.old === null ? null : JSON.stringify(e.old),
    e.new === null ? null : JSON.stringify(e.new),
  );
}

export interface HistoryEntry {
  id: number;
  actor_id: string;
  at: string;
  kind: HistoryKind;
  text: string;
}

const PRIORITY = [N_('Keine'), N_('Niedrig'), N_('Mittel'), N_('Hoch')];

/** The newest entries first, as text in `lang`, for `userId`: projects they cannot see stay unnamed (D-201). */
export function taskHistory(db: Db, access: AccessContext, userId: string, taskId: string, lang: Lang, now: number, timeZone: string): HistoryEntry[] {
  const rows = db.prepare('SELECT * FROM task_history WHERE task_id = ? ORDER BY id DESC LIMIT ?').all(taskId, HISTORY_LIMIT) as Row[];
  const today = zonedToday(now, timeZone);
  const tr = (text: string, params?: Record<string, string>) => translate(lang, text, params);
  const name = (id: unknown) => (typeof id === 'string' ? access.users.get(id)?.display_name : undefined) ?? tr('Jemand');
  return rows.map((r) => {
    const actor = name(String(r.actor_id));
    const kind = String(r.kind) as HistoryKind;
    const value = r.new === null ? null : JSON.parse(String(r.new));
    const text = (): string => {
      switch (kind) {
        case 'created':
          return tr('{actor} hat die Aufgabe angelegt', { actor });
        case 'title':
          return tr('{actor} hat den Titel in „{title}“ geändert', { actor, title: String(value) });
        case 'skipped':
        case 'due': {
          const due = value as { date: string | null; time: string | null };
          const before = r.old === null ? null : (JSON.parse(String(r.old)) as { date: string | null });
          if (kind === 'skipped' && due.date && due.date > (before?.date ?? '')) {
            return tr('{actor} hat einen Termin übersprungen, der nächste ist {due}', { actor, due: describeDay(due.date, today, lang) });
          }
          if (!due.date) return tr('{actor} hat das Datum entfernt', { actor });
          const when = describeDay(due.date, today, lang) + (due.time ? `, ${due.time}` : '');
          return tr('{actor} hat das Datum auf {due} gelegt', { actor, due: when });
        }
        case 'status':
          if (value === 'done') return tr('{actor} hat sie erledigt', { actor });
          if (value === 'in_progress') return tr('{actor} hat damit angefangen', { actor });
          return tr('{actor} hat sie wieder geöffnet', { actor });
        case 'assignee':
          if (value === null) return tr('{actor} hat sie niemandem mehr zugewiesen', { actor });
          if (value === String(r.actor_id)) return tr('{actor} hat sie übernommen', { actor });
          return tr('{actor} hat sie {name} zugewiesen', { actor, name: name(value) });
        case 'topic': {
          const topic = typeof value === 'string' ? access.topics.get(value) : undefined;
          if (!topic || topic.deleted_at) return tr('{actor} hat sie in die Inbox verschoben', { actor });
          if (!access.topicAccess(topic, userId)) return tr('{actor} hat sie in ein anderes Projekt verschoben', { actor });
          return tr('{actor} hat sie nach „{name}“ verschoben', { actor, name: topic.name });
        }
        case 'priority':
          return tr('{actor} hat die Priorität auf {priority} gesetzt', { actor, priority: tr(PRIORITY[Number(value)] ?? PRIORITY[0]!) });
        case 'details':
          return tr('{actor} hat Details geändert', { actor });
        case 'restored':
          return tr('{actor} hat die Aufgabe wiederhergestellt', { actor });
        case 'subtask_added':
          return tr('{actor} hat „{title}“ als Unteraufgabe hinzugefügt', { actor, title: String(value) });
        case 'subtask_done':
          return tr('{actor} hat „{title}“ abgehakt', { actor, title: String(value) });
      }
    };
    return { id: Number(r.id), actor_id: String(r.actor_id), at: String(r.at), kind, text: text() };
  });
}
