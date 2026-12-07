import { describe, expect, it } from 'vitest';
import {
  DEFAULT_BLOCK_MIN,
  calendarWeeks,
  daysFrom,
  layoutDay,
  periodRange,
  shiftPeriod,
  tasksByDate,
  weekDays,
  weekRows,
  weeksGrid,
} from './calendar.ts';
import type { Task } from './types.ts';

const ME = 'me';
const OTHER = 'other';
const THIRD = 'third';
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
    due_date: '2026-11-23',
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

describe('calendar grid', () => {
  it('weeks start on Monday', () => {
    expect(weekDays('2026-11-21')).toEqual([
      '2026-11-16',
      '2026-11-17',
      '2026-11-18',
      '2026-11-19',
      '2026-11-20',
      '2026-11-21',
      '2026-11-22',
    ]);
  });

  it('multi-week grid starts with the week of the date', () => {
    const two = weeksGrid('2026-11-22', 2);
    expect(two).toHaveLength(2);
    expect(two[0]![0]).toBe('2026-11-16');
    expect(two[1]![6]).toBe('2026-11-29');
    // Across the turn of the year.
    const three = weeksGrid('2026-12-30', 3);
    expect(three[0]![0]).toBe('2026-12-28');
    expect(three[2]![6]).toBe('2027-01-17');
    expect(weekRows('weeks3')).toBe(3);
    expect(weekRows('week')).toBeNull();
  });

  it('navigates by day and week', () => {
    expect(shiftPeriod('2026-11-21', 'day', 1)).toBe('2026-11-22');
    expect(shiftPeriod('2026-11-21', 'week', -1)).toBe('2026-11-09');
    // The multi-week views move one week per step.
    expect(shiftPeriod('2026-11-21', 'weeks3', 1)).toBe('2026-11-23');
    expect(shiftPeriod('2026-11-21', 'weeks3', -2)).toBe('2026-11-02');
    expect(periodRange('2026-11-21', 'week')).toEqual({ from: '2026-11-16', to: '2026-11-22' });
    expect(periodRange('2026-11-21', 'weeks3')).toEqual({ from: '2026-11-16', to: '2026-12-06' });
  });

  it('shows seven days from the given day in "7 Tage" (D-101)', () => {
    // 2026-12-05 is a Saturday: the view starts there, not on Monday, and crosses the month.
    expect(daysFrom('2026-12-05', 7)).toEqual(['2026-12-05', '2026-12-06', '2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11']);
    expect(periodRange('2026-12-05', 'days7')).toEqual({ from: '2026-12-05', to: '2026-12-11' });
    expect(periodRange('2026-12-29', 'days7')).toEqual({ from: '2026-12-29', to: '2027-01-04' });
    expect(calendarWeeks('2026-12-05', 'days7')).toEqual([daysFrom('2026-12-05', 7)]);
    expect(weekRows('days7')).toBeNull();
    // The arrows move by seven days, so the next seven follow without a gap.
    expect(shiftPeriod('2026-12-05', 'days7', 1)).toBe('2026-12-12');
    expect(shiftPeriod('2026-12-05', 'days7', -1)).toBe('2026-11-28');
  });

  it('lists the grid rows of each view', () => {
    expect(calendarWeeks('2026-11-21', 'day')).toEqual([]);
    expect(calendarWeeks('2026-11-21', 'week')).toEqual([weekDays('2026-11-21')]);
    expect(calendarWeeks('2026-11-21', 'weeks3')).toEqual(weeksGrid('2026-11-21', 3));
  });
});

describe('calendar tasks', () => {
  it('groups dated top-level tasks per day and filters by scope', () => {
    const mine = task({ title: 'mine' });
    const assignedToMe = task({ creator_id: OTHER, assignee_id: ME, access: 'assignee' });
    const delegated = task({ assignee_id: OTHER });
    const sharedOther = task({ creator_id: OTHER, assignee_id: THIRD, topic_id: 'shared' });
    const undated = task({ due_date: null });
    const sub = task({ parent_id: mine.id });
    const deleted = task({ deleted_at: '2026-11-20T00:00:00.000Z' });
    const outside = task({ due_date: '2026-12-24' });
    const all = [mine, assignedToMe, delegated, sharedOther, undated, sub, deleted, outside];

    const everyone = tasksByDate(all, '2026-11-16', '2026-11-29', ME, 'all');
    expect(everyone.get('2026-11-23')?.map((t) => t.id).sort()).toEqual(
      [mine, assignedToMe, delegated, sharedOther].map((t) => t.id).sort(),
    );
    expect(everyone.has('2026-12-24')).toBe(false);

    const own = tasksByDate(all, '2026-11-16', '2026-11-29', ME, 'mine');
    expect(own.get('2026-11-23')?.map((t) => t.id).sort()).toEqual([mine, assignedToMe].map((t) => t.id).sort());
  });
});

describe('day layout', () => {
  it('puts tasks without time into the all-day bar and uses 30 minutes without duration', () => {
    const allDay = task({});
    const timed = task({ due_time: '09:15' });
    const long = task({ due_time: '23:00', duration_min: 180 });
    const layout = layoutDay([allDay, timed, long]);
    expect(layout.allDay).toEqual([allDay]);
    const block = layout.timed.find((b) => b.task === timed)!;
    expect(block.start).toBe(9 * 60 + 15);
    expect(block.end - block.start).toBe(DEFAULT_BLOCK_MIN);
    // Clipped at midnight.
    expect(layout.timed.find((b) => b.task === long)!.end).toBe(24 * 60);
  });

  it('places overlapping blocks side by side, separate groups keep full width', () => {
    const a = task({ due_time: '09:00', duration_min: 60 });
    const b = task({ due_time: '09:30' }); // overlaps a
    const c = task({ due_time: '10:00' }); // a and b end at 10:00, d still runs
    const d = task({ due_time: '09:45', duration_min: 30 }); // overlaps a and b
    const e = task({ due_time: '14:00' });
    const { timed } = layoutDay([a, b, c, d, e]);
    const of = (t: Task) => timed.find((x) => x.task === t)!;

    expect(of(a)).toMatchObject({ column: 0, columns: 3 });
    expect(of(b)).toMatchObject({ column: 1, columns: 3 });
    expect(of(d)).toMatchObject({ column: 2, columns: 3 });
    // c starts at 10:00 while d runs until 10:15: same group, reuses column 0 of a.
    expect(of(c)).toMatchObject({ column: 0, columns: 3 });
    expect(of(e)).toMatchObject({ column: 0, columns: 1 });
  });

  it('touching blocks do not overlap', () => {
    const a = task({ due_time: '08:00' });
    const b = task({ due_time: '08:30' });
    const { timed } = layoutDay([a, b]);
    expect(timed.map((x) => [x.column, x.columns])).toEqual([
      [0, 1],
      [0, 1],
    ]);
  });
});
