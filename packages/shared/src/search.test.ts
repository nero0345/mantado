import { describe, expect, it } from 'vitest';
import type { Task } from './types.ts';
import { activeFilterCount, countInbox, DEFAULT_TASK_SEARCH, normalizeSearchText, searchTasks, type TaskSearch } from './search.ts';

const ME = 'me';
const OTHER = 'other';
const TODAY = '2026-11-21';
let n = 0;
function task(fields: Partial<Task>): Task {
  n++;
  return {
    id: `t${n}`,
    title: `Task ${n}`,
    description: null,
    topic_id: null,
    parent_id: null,
    label_ids: [],
    due_date: null,
    due_time: null,
    duration_min: null,
    location: null,
    priority: 0,
    status: 'open',
    done_at: null,
    creator_id: ME,
    assignee_id: null,
    recurrence: null,
    series_id: null,
    postpone_count: 0,
    sort_key: `a${String(n).padStart(3, '0')}`,
    created_at: '2026-11-01T00:00:00.000Z',
    deleted_at: null,
    seq: n,
    access: 'full',
    ...fields,
  };
}

const visible = new Set(['garden', 'house']);
const run = (tasks: Task[], s: Partial<TaskSearch>) => {
  const r = searchTasks(tasks, { ...DEFAULT_TASK_SEARCH, ...s }, visible, ME, TODAY);
  return { open: r.open.map((t) => t.title), done: r.done.map((t) => t.title) };
};

describe('Aufgaben view (D-100)', () => {
  const thought = task({ title: 'Idee Geburtstag' });
  const dated = task({ title: 'Geld Papa', due_date: '2026-11-22' });
  const inGarden = task({ title: 'Rasen mähen', topic_id: 'garden', due_date: '2026-11-20', location: 'Hinterhof' });
  const hiddenForMe = task({ title: 'Für mich aus fremdem Projekt', topic_id: 'secret', creator_id: OTHER, assignee_id: ME });
  const othersLoose = task({ title: 'Annas Notiz', creator_id: OTHER, assignee_id: OTHER });
  const doneOld = task({ title: 'Fußübung Elfie', status: 'done', done_at: '2026-11-10T10:00:00Z', topic_id: 'house' });
  const doneNew = task({ title: 'Fenster putzen', status: 'done', done_at: '2026-11-19T10:00:00Z', topic_id: 'house', label_ids: ['l1'] });
  const working = task({ title: 'Steuer', status: 'in_progress', topic_id: 'house', assignee_id: ME, due_date: '2026-11-25' });
  const sub = task({ title: 'Benzin holen', parent_id: inGarden.id });
  const deleted = task({ title: 'Gelöscht', deleted_at: '2026-11-02T00:00:00Z' });
  const all = [thought, dated, inGarden, hiddenForMe, othersLoose, doneOld, doneNew, working, sub, deleted];

  it('Inbox: open, without project and without date, plus assigned to me from hidden projects', () => {
    expect(run(all, {})).toEqual({ open: ['Idee Geburtstag', 'Für mich aus fremdem Projekt'], done: [] });
    expect(countInbox(all, visible, ME)).toBe(2);
  });

  it('Alle: open by date, done newest first, no subtasks or deleted tasks', () => {
    expect(run(all, { preset: 'all' })).toEqual({
      open: ['Rasen mähen', 'Geld Papa', 'Steuer', 'Idee Geburtstag', 'Für mich aus fremdem Projekt', 'Annas Notiz'],
      done: ['Fenster putzen', 'Fußübung Elfie'],
    });
  });

  it('quick filters', () => {
    expect(run(all, { preset: 'overdue' }).open).toEqual(['Rasen mähen']);
    expect(run(all, { preset: 'mine' }).open).toEqual(['Steuer', 'Für mich aus fremdem Projekt']);
    expect(run(all, { preset: 'in_progress' }).open).toEqual(['Steuer']);
    expect(run(all, { preset: 'done' })).toEqual({ open: [], done: ['Fenster putzen', 'Fußübung Elfie'] });
  });

  it('finer filters combine with the preset', () => {
    expect(run(all, { preset: 'all', topic: 'house' }).open).toEqual(['Steuer']);
    expect(run(all, { preset: 'all', topic: 'none' }).open).toEqual(['Geld Papa', 'Idee Geburtstag', 'Annas Notiz']);
    expect(run(all, { preset: 'done', label: 'l1' }).done).toEqual(['Fenster putzen']);
    expect(run(all, { preset: 'all', assignee: 'nobody' }).open).toEqual(['Rasen mähen', 'Geld Papa', 'Idee Geburtstag']);
    expect(run(all, { preset: 'all', assignee: OTHER }).open).toEqual(['Annas Notiz']);
    expect(run(all, { preset: 'all', due: 'none' }).open).toEqual(['Idee Geburtstag', 'Für mich aus fremdem Projekt', 'Annas Notiz']);
    expect(run(all, { preset: 'all', due: 'next7' }).open).toEqual(['Geld Papa', 'Steuer']);
    expect(run(all, { preset: 'all', due: 'range', from: '2026-11-20', to: '2026-11-22' }).open).toEqual(['Rasen mähen', 'Geld Papa']);
    expect(activeFilterCount({ ...DEFAULT_TASK_SEARCH, topic: 'none', due: 'today' })).toBe(2);
  });

  it('text search: all words, accents and ß ignored, subtasks and place find the task', () => {
    expect(run(all, { preset: 'all', text: 'fussubung' }).done).toEqual(['Fußübung Elfie']);
    expect(run(all, { preset: 'all', text: 'BENZIN' }).open).toEqual(['Rasen mähen']);
    expect(run(all, { preset: 'all', text: 'hinterhof rasen' }).open).toEqual(['Rasen mähen']);
    expect(run(all, { preset: 'all', text: 'rasen papa' }).open).toEqual([]);
    expect(run(all, { preset: 'all', text: 'gelöscht' })).toEqual({ open: [], done: [] });
    expect(normalizeSearchText('Straße Öl')).toBe('strasse ol');
  });
});
