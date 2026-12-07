import { describe, expect, it } from 'vitest';
import { epochToZoned, isoWeekday, weekStart, zonedTimeToEpoch } from './dates.ts';
import { reminderPrefsOf, remindersBetween, remindersForTask, taskIdOfReminderKey, type ReminderPrefs } from './reminders.ts';
import type { Task } from './types.ts';

const TZ = 'Europe/Berlin';
const ME = 'me';
const OTHER = 'other';
const prefs: ReminderPrefs = { default_reminder_min: 15, allday_reminder_time: null, allday_reminder_days_before: 0 };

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

const at = (iso: string) => new Date(iso).getTime();
const fireTimes = (t: Task, items?: Parameters<typeof remindersForTask>[1], p = prefs) =>
  remindersForTask(t, items, ME, p, TZ).map((r) => new Date(r.fire_at).toISOString());

describe('time zones', () => {
  it('converts wall-clock times of the household zone, independent of the process zone', () => {
    expect(zonedTimeToEpoch('2026-11-21', '10:00', TZ)).toBe(at('2026-11-21T09:00:00Z')); // CET
    expect(zonedTimeToEpoch('2026-07-01', '10:00', TZ)).toBe(at('2026-07-01T08:00:00Z')); // CEST
    expect(zonedTimeToEpoch('2026-11-21', '10:00', 'America/New_York')).toBe(at('2026-11-21T15:00:00Z'));
    expect(epochToZoned(at('2026-11-21T23:30:00Z'), TZ)).toMatchObject({ date: '2026-11-22', time: '00:30', weekday: 7 });
  });

  it('handles the DST changes: skipped times move forward, repeated times take the first occurrence', () => {
    expect(zonedTimeToEpoch('2026-03-29', '02:30', TZ)).toBe(at('2026-03-29T01:30:00Z')); // shown as 03:30
    expect(zonedTimeToEpoch('2026-10-25', '02:30', TZ)).toBe(at('2026-10-25T00:30:00Z')); // first 02:30 (CEST)
    expect(zonedTimeToEpoch('2026-10-25', '12:00', TZ)).toBe(at('2026-10-25T11:00:00Z'));
  });

  it('knows weekdays and week starts', () => {
    expect(isoWeekday('2026-11-23')).toBe(1);
    expect(isoWeekday('2026-11-22')).toBe(7);
    expect(weekStart('2026-11-22')).toBe('2026-11-16');
    expect(weekStart('2026-11-23')).toBe('2026-11-23');
  });
});

describe('reminders', () => {
  it('use my default lead time for my tasks with a time', () => {
    expect(fireTimes(task({ due_date: '2026-11-21', due_time: '10:00' }))).toEqual(['2026-11-21T08:45:00.000Z']);
    expect(fireTimes(task({ due_date: '2026-11-21', due_time: '10:00' }), undefined, { ...prefs, default_reminder_min: null })).toEqual([]);
  });

  it('remind all-day tasks at my all-day time, if I set one', () => {
    const allDay = task({ due_date: '2026-11-21' });
    expect(fireTimes(allDay)).toEqual([]);
    expect(fireTimes(allDay, null, { ...prefs, allday_reminder_time: '08:00' })).toEqual(['2026-11-21T07:00:00.000Z']);
  });

  it('remind all-day tasks days before their date; default is the day before at 12:00', () => {
    const allDay = task({ due_date: '2026-11-21' });
    expect(fireTimes(allDay, null, { ...prefs, allday_reminder_time: '18:30', allday_reminder_days_before: 2 })).toEqual([
      '2026-11-19T17:30:00.000Z',
    ]);
    const defaults = reminderPrefsOf({});
    expect(defaults).toEqual({ default_reminder_min: 15, allday_reminder_time: '12:00', allday_reminder_days_before: 1 });
    expect(fireTimes(allDay, null, defaults)).toEqual(['2026-11-20T11:00:00.000Z']);
    // Switched off stays off.
    expect(reminderPrefsOf({ default_reminder_min: null, allday_reminder_time: null }).allday_reminder_time).toBeNull();
  });

  it('apply defaults only to tasks that are mine to do (not delegated, not assigned to others)', () => {
    const due = { due_date: '2026-11-21', due_time: '10:00' };
    expect(fireTimes(task({ ...due, creator_id: OTHER, assignee_id: ME }))).toHaveLength(1);
    expect(fireTimes(task({ ...due, creator_id: OTHER }))).toHaveLength(1); // unassigned, shared topic
    expect(fireTimes(task({ ...due, assignee_id: OTHER }))).toEqual([]); // I delegated it
    expect(fireTimes(task({ ...due, creator_id: OTHER, assignee_id: 'third' }))).toEqual([]);
  });

  it('use explicit items instead of the defaults, also for delegated tasks', () => {
    const t = task({ due_date: '2026-11-21', due_time: '10:00', assignee_id: OTHER });
    expect(fireTimes(t, [{ offset_min: 0 }, { offset_min: 60 }, { at: '2026-11-20T18:00' }])).toEqual([
      '2026-11-20T17:00:00.000Z',
      '2026-11-21T08:00:00.000Z',
      '2026-11-21T09:00:00.000Z',
    ]);
    expect(fireTimes(task({ due_date: '2026-11-21', due_time: '10:00' }), [])).toEqual([]);
    // Lead times need a task time; fixed times work without any date.
    expect(fireTimes(task({ due_date: '2026-11-21' }), [{ offset_min: 30 }])).toEqual([]);
    expect(fireTimes(task({}), [{ at: '2026-11-25T07:15' }])).toEqual(['2026-11-25T06:15:00.000Z']);
  });

  it('never remind of done, deleted or sub tasks and merge equal times', () => {
    const due = { due_date: '2026-11-21', due_time: '10:00' };
    expect(fireTimes(task({ ...due, status: 'done' }))).toEqual([]);
    expect(fireTimes(task({ ...due, deleted_at: '2026-11-20T00:00:00Z' }))).toEqual([]);
    expect(fireTimes(task({ ...due, parent_id: 'p' }))).toEqual([]);
    expect(fireTimes(task(due), [{ offset_min: 15 }, { at: '2026-11-21T09:45' }])).toHaveLength(1);
  });

  it('select the reminders of a time window and carry stable keys', () => {
    const a = task({ due_date: '2026-11-21', due_time: '10:00' });
    const b = task({ due_date: '2026-11-21', due_time: '11:00' });
    const window = remindersBetween([a, b], new Map(), ME, prefs, TZ, at('2026-11-21T08:45:00Z'), at('2026-11-21T09:45:00Z'));
    expect(window.map((r) => r.task_id)).toEqual([b.id]); // a fired exactly at the (exclusive) start
    expect(window[0]!.key).toBe(`reminder:${b.id}:${at('2026-11-21T09:45:00Z')}`);
    expect(taskIdOfReminderKey(window[0]!.key)).toBe(b.id);
    expect(taskIdOfReminderKey('task:x')).toBeNull();
  });
});

describe('broken synced data (D-130)', () => {
  it('an impossible or out-of-range date reminds of nothing and does not throw', () => {
    expect(fireTimes(task({ due_date: '2026-02-31', due_time: '09:00' }))).toEqual([]);
    expect(fireTimes(task({ due_date: '+275760-09-14', due_time: '09:00' }))).toEqual([]);
    expect(fireTimes(task({}), [{ at: 'NaN-NaN-NaNT09:00' }, { at: '275760-09-14T09:00' }])).toEqual([]);
    expect(fireTimes(task({ due_date: '9999-12-31' }), null, { ...prefs, allday_reminder_time: '12:00', allday_reminder_days_before: 0 })).toHaveLength(1);
    expect(zonedTimeToEpoch('275760-09-14', '09:00', TZ)).toBeNaN();
  });

  it('one broken task does not stop the reminders of the others', () => {
    const broken = task({ due_date: '2026-11-21', due_time: '10:00' });
    const healthy = task({ due_date: '2026-11-21', due_time: '10:00' });
    // A record no type check would let through, as a peer's client could still send it.
    const items = new Map([[broken.id, { length: 1, [Symbol.iterator]: () => { throw new Error('corrupt'); } } as never]]);
    const window = remindersBetween([broken, healthy], items, ME, prefs, TZ, at('2026-11-21T00:00:00Z'), at('2026-11-22T00:00:00Z'));
    expect(window.map((r) => r.task_id)).toEqual([healthy.id]);
  });
});
