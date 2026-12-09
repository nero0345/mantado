import { describe, expect, it } from 'vitest';
import { addDays, nextWeekStart } from './dates.ts';
import type { Task } from './types.ts';
import { buildInbox, buildKanban, buildStartView, buildTopicList, dayProgress, kanbanMove, subtaskStats, type TopicFilter } from './views.ts';

const ME = 'me';
const OTHER = 'other';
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
    sort_key: `a${n}`,
    created_at: '2026-11-01T00:00:00.000Z',
    deleted_at: null,
    seq: n,
    access: 'full',
    ...fields,
  };
}

describe('start view (Heute und Morgen)', () => {
  const today = '2026-11-21';

  it('puts overdue open tasks on top, all-day before timed, sorted by time', () => {
    const timedLate = task({ title: 'late', due_date: today, due_time: '18:00' });
    const timedEarly = task({ title: 'early', due_date: today, due_time: '08:30' });
    const allDay = task({ title: 'allday', due_date: today });
    const allDayHigh = task({ title: 'allday-high', due_date: today, priority: 3 });
    const overdueOld = task({ title: 'overdue-old', due_date: '2026-11-10' });
    const overdue = task({ title: 'overdue', due_date: '2026-11-20' });
    const overdueDone = task({ title: 'overdue-done', due_date: '2026-11-20', status: 'done' });
    const tomorrow = task({ title: 'tomorrow', due_date: '2026-11-22' });
    const later = task({ title: 'later', due_date: '2026-11-25' });
    const noDate = task({ title: 'nodate' });
    const doneToday = task({ title: 'done-today', due_date: today, status: 'done' });

    const view = buildStartView(
      [timedLate, timedEarly, allDay, allDayHigh, overdueOld, overdue, overdueDone, tomorrow, later, noDate, doneToday],
      today,
      ME,
    );
    expect(view.overdue.map((t) => t.title)).toEqual(['overdue-old', 'overdue']);
    expect(view.today.map((t) => t.title)).toEqual(['allday-high', 'allday', 'early', 'late', 'done-today']);
    expect(view.tomorrow.map((t) => t.title)).toEqual(['tomorrow']);
  });

  it('hides subtasks, deleted tasks and tasks someone else assigned to a third person', () => {
    const parent = task({ due_date: today });
    const view = buildStartView(
      [
        parent,
        task({ due_date: today, parent_id: parent.id }),
        task({ due_date: today, deleted_at: '2026-11-21T00:00:00.000Z' }),
        task({ title: 'foreign', due_date: today, creator_id: OTHER, assignee_id: 'third' }),
        task({ title: 'mine', due_date: today, creator_id: OTHER, assignee_id: ME }),
        task({ title: 'delegated', due_date: today, creator_id: ME, assignee_id: OTHER }),
      ],
      today,
      ME,
    );
    expect(view.today.map((t) => t.title).sort()).toEqual(['mine', parent.title].sort());
  });

  it('shows only tasks I delegated to someone else when switched to "delegated"', () => {
    const tasks = [
      task({ title: 'mine', due_date: today }),
      task({ title: 'for-me', due_date: today, creator_id: OTHER, assignee_id: ME }),
      task({ title: 'self-assigned', due_date: today, assignee_id: ME }),
      task({ title: 'delegated', due_date: today, assignee_id: OTHER }),
      task({ title: 'delegated-overdue', due_date: '2026-11-19', assignee_id: OTHER }),
      task({ title: 'delegated-tomorrow', due_date: '2026-11-22', assignee_id: OTHER }),
      task({ title: 'foreign', due_date: today, creator_id: OTHER, assignee_id: 'third' }),
    ];
    const mine = buildStartView(tasks, today, ME, 'mine');
    expect(mine.today.map((t) => t.title).sort()).toEqual(['for-me', 'mine', 'self-assigned']);
    expect(mine.overdue).toEqual([]);
    const delegated = buildStartView(tasks, today, ME, 'delegated');
    expect(delegated.overdue.map((t) => t.title)).toEqual(['delegated-overdue']);
    expect(delegated.today.map((t) => t.title)).toEqual(['delegated']);
    expect(delegated.tomorrow.map((t) => t.title)).toEqual(['delegated-tomorrow']);
  });
});

describe('inbox', () => {
  it('contains own tasks without topic and tasks delegated to me from topics I cannot see', () => {
    const visibleTopic = 'topic-visible';
    const own = task({ title: 'own' });
    const delegatedToMe = task({ title: 'from-other', creator_id: OTHER, assignee_id: ME, topic_id: 'hidden' });
    const inVisibleTopic = task({ title: 'in-topic', creator_id: OTHER, assignee_id: ME, topic_id: visibleTopic });
    const done = task({ title: 'done', status: 'done' });
    const inbox = buildInbox([own, delegatedToMe, inVisibleTopic, done], new Set([visibleTopic]), ME);
    expect(inbox.map((t) => t.title)).toEqual(['own', 'from-other']);
  });
});

describe('topic list and helpers', () => {
  it('sorts manually, by date or by priority and separates done tasks', () => {
    const a = task({ topic_id: 'x', sort_key: 'a2', due_date: '2026-12-01', priority: 1 });
    const b = task({ topic_id: 'x', sort_key: 'a1', due_date: '2026-11-30', priority: 3 });
    const c = task({ topic_id: 'x', sort_key: 'a3', priority: 2 });
    const d = task({ topic_id: 'x', status: 'done', done_at: '2026-11-20T10:00:00.000Z' });
    expect(buildTopicList([a, b, c, d], 'x', 'manual').open.map((t) => t.id)).toEqual([b.id, a.id, c.id]);
    expect(buildTopicList([a, b, c, d], 'x', 'date').open.map((t) => t.id)).toEqual([b.id, a.id, c.id]);
    expect(buildTopicList([a, b, c, d], 'x', 'priority').open.map((t) => t.id)).toEqual([b.id, c.id, a.id]);
    expect(buildTopicList([a, b, c, d], 'x').done.map((t) => t.id)).toEqual([d.id]);
  });

  it('filters a topic by assignee and label', () => {
    const mine = task({ topic_id: 'f', assignee_id: ME, label_ids: ['l1'] });
    const theirs = task({ topic_id: 'f', assignee_id: OTHER });
    const nobody = task({ topic_id: 'f', label_ids: ['l1'] });
    const all = [mine, theirs, nobody];
    const open = (filter: TopicFilter) => buildTopicList(all, 'f', 'manual', filter, ME).open.map((t) => t.id);
    expect(open({ assignee: 'me', label: null })).toEqual([mine.id]);
    expect(open({ assignee: 'nobody', label: null })).toEqual([nobody.id]);
    expect(open({ assignee: OTHER, label: null })).toEqual([theirs.id]);
    expect(open({ assignee: null, label: 'l1' })).toEqual([mine.id, nobody.id]);
    expect(open({ assignee: 'me', label: 'l1' })).toEqual([mine.id]);
  });

  it('builds the Kanban board per status', () => {
    const a = task({ topic_id: 'k', sort_key: 'b' });
    const b = task({ topic_id: 'k', sort_key: 'a', status: 'in_progress', assignee_id: ME });
    const c = task({ topic_id: 'k', status: 'done', done_at: '2026-11-20T10:00:00.000Z' });
    const d = task({ topic_id: 'k', status: 'done', done_at: '2026-11-21T10:00:00.000Z', assignee_id: ME });
    const sub = task({ topic_id: 'k', parent_id: a.id });
    const other = task({ topic_id: 'other' });
    const board = buildKanban([a, b, c, d, sub, other], 'k');
    expect(board.open.map((t) => t.id)).toEqual([a.id]);
    expect(board.in_progress.map((t) => t.id)).toEqual([b.id]);
    expect(board.done.map((t) => t.id)).toEqual([d.id, c.id]);
    const mineOnly = buildKanban([a, b, c, d], 'k', { assignee: 'me', label: null }, ME);
    expect(Object.values(mineOnly).flat().map((t) => t.id)).toEqual([b.id, d.id]);
  });

  it('moves Kanban cards within and between columns', () => {
    const a = task({ topic_id: 'k', sort_key: 'a1' });
    const b = task({ topic_id: 'k', sort_key: 'a2' });
    const c = task({ topic_id: 'k', sort_key: 'a3' });
    const w = task({ topic_id: 'k', sort_key: 'a0', status: 'in_progress' });
    const tasks = [a, b, c, w];
    const board = buildKanban(tasks, 'k');
    const order = (move: ReturnType<typeof kanbanMove>, t: typeof a) =>
      buildKanban(tasks.map((x) => (x.id === t.id ? { ...x, ...move } : x)), 'k');

    // c to the top of Offen.
    const top = kanbanMove(board, c, 'open', 0)!;
    expect(top.status).toBeUndefined();
    expect(order(top, c).open.map((t) => t.id)).toEqual([c.id, a.id, b.id]);
    // a between b and c.
    const mid = kanbanMove(board, a, 'open', 1)!;
    expect(order(mid, a).open.map((t) => t.id)).toEqual([b.id, a.id, c.id]);
    // Same place: nothing to do.
    expect(kanbanMove(board, b, 'open', 1)).toBeNull();
    // b after w in In Arbeit; index beyond the end is clamped.
    const across = kanbanMove(board, b, 'in_progress', 9)!;
    expect(across.status).toBe('in_progress');
    expect(order(across, b).in_progress.map((t) => t.id)).toEqual([w.id, b.id]);
    // Done only changes the status.
    expect(kanbanMove(board, a, 'done', 0)).toEqual({ status: 'done' });
  });

  it('counts subtasks', () => {
    const p = task({});
    const stats = subtaskStats([p, task({ parent_id: p.id, status: 'done' }), task({ parent_id: p.id })]);
    expect(stats.get(p.id)).toEqual({ done: 1, total: 2 });
  });

  it('calculates postpone targets', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(nextWeekStart('2026-11-21')).toBe('2026-11-23'); // Saturday -> Monday
    expect(nextWeekStart('2026-11-23')).toBe('2026-11-30');
  });
});

describe('dayProgress', () => {
  const today = '2026-12-07';
  const mk = (id: string, due: string | null, status: Task['status'] = 'open', doneOn = today) =>
    task({ id, title: id, due_date: due, status, done_at: status === 'done' ? `${doneOn}T12:00:00.000Z` : null });

  it('counts an overdue task ticked off today as done', () => {
    const tasks = [mk('late, now done', '2026-12-05', 'done'), mk('late', '2026-12-05'), mk('today', today), mk('done yesterday', '2026-12-05', 'done', '2026-12-06')];
    expect(dayProgress(tasks, today, ME)).toEqual({ open: 2, overdue: 1, done: 1 });
  });
});
