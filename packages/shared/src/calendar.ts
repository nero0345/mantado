// Calendar view logic (concept: "Kalender: Tag, Woche, Monat; ganztägige Aufgaben als Leiste oben,
// Aufgaben mit Uhrzeit als Blöcke, ohne Dauer mit 30 Minuten"). The month became three
// whole weeks from the current one, so each day has room for all its tasks (D-093). "7 Tage"
// shows seven days from a given day, usually today (D-101).
import { addDays, weekStart } from './dates.ts';
import type { LocalDate, Task, Uuid } from './types.ts';
import { compareWithinDay, isDelegatedByMe, isListable, isRelevantForMe } from './views.ts';

/** Block length of timed tasks without duration. */
export const DEFAULT_BLOCK_MIN = 30;
const DAY_MIN = 24 * 60;

/** 'all' = everything I can see (shared calendar), 'mine' = what I have to do myself. */
export type CalendarScope = 'all' | 'mine';
/** day, days7 = seven days from the date (D-101), week = Monday to Sunday, weeks3 = three weeks. */
export type CalendarMode = 'day' | 'days7' | 'week' | 'weeks3';

/** Number of week rows of the three-week view, null for day and week. */
export function weekRows(mode: CalendarMode): number | null {
  return mode === 'weeks3' ? 3 : null;
}

export function inCalendarScope(task: Task, me: Uuid, scope: CalendarScope): boolean {
  if (scope === 'all') return true;
  return isRelevantForMe(task, me) && !isDelegatedByMe(task, me);
}

/** Dated top-level tasks in [from, to], grouped by date, each day sorted like the lists. */
export function tasksByDate(
  tasks: Iterable<Task>,
  from: LocalDate,
  to: LocalDate,
  me: Uuid,
  scope: CalendarScope,
): Map<LocalDate, Task[]> {
  const result = new Map<LocalDate, Task[]>();
  for (const t of tasks) {
    if (!isListable(t) || t.due_date === null || t.due_date < from || t.due_date > to) continue;
    if (!inCalendarScope(t, me, scope)) continue;
    const list = result.get(t.due_date);
    if (list) list.push(t);
    else result.set(t.due_date, [t]);
  }
  for (const list of result.values()) list.sort(compareWithinDay);
  return result;
}

/** The 7 days (Monday first) of the week containing the date. */
export function weekDays(date: LocalDate): LocalDate[] {
  const start = weekStart(date);
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

/** `count` whole weeks (Monday first), starting with the week containing the date. */
export function weeksGrid(date: LocalDate, count: number): LocalDate[][] {
  const start = weekStart(date);
  return Array.from({ length: count }, (_, w) => Array.from({ length: 7 }, (_, i) => addDays(start, w * 7 + i)));
}

/** `count` days in a row from the date, whatever weekday it is. */
export function daysFrom(date: LocalDate, count: number): LocalDate[] {
  return Array.from({ length: count }, (_, i) => addDays(date, i));
}

/** The rows of seven days that a grid view shows; the day view has none. */
export function calendarWeeks(date: LocalDate, mode: CalendarMode): LocalDate[][] {
  if (mode === 'day') return [];
  if (mode === 'days7') return [daysFrom(date, 7)];
  if (mode === 'week') return [weekDays(date)];
  return weeksGrid(date, weekRows(mode)!);
}

/**
 * Previous / next period for the navigation arrows. The multi-week views move one week at a
 * time, so the weeks after the shown ones come into view without losing the current one.
 * "7 Tage" moves by seven days from its first day, so the next seven follow without a gap.
 */
export function shiftPeriod(date: LocalDate, mode: CalendarMode, step: number): LocalDate {
  if (mode === 'day') return addDays(date, step);
  if (mode === 'days7') return addDays(date, 7 * step);
  return addDays(weekStart(date), 7 * step);
}

/** First and last day that a view shows. */
export function periodRange(date: LocalDate, mode: CalendarMode): { from: LocalDate; to: LocalDate } {
  if (mode === 'day') return { from: date, to: date };
  if (mode === 'days7') return { from: date, to: addDays(date, 6) };
  if (mode === 'week') {
    const days = weekDays(date);
    return { from: days[0]!, to: days[6]! };
  }
  const weeks = weeksGrid(date, weekRows(mode)!);
  return { from: weeks[0]![0]!, to: weeks[weeks.length - 1]![6]! };
}

export function minutesOfTime(time: string): number {
  const [h, m] = time.split(':').map(Number) as [number, number];
  return h * 60 + m;
}

export interface TimedBlock {
  task: Task;
  /** Minutes since midnight. */
  start: number;
  /** Exclusive; clipped to the end of the day. */
  end: number;
  /** 0-based column within its group of overlapping blocks. */
  column: number;
  /** Number of columns of that group. */
  columns: number;
}

export interface DayLayout {
  allDay: Task[];
  timed: TimedBlock[];
}

/**
 * Splits a day's tasks into the all-day bar and positioned time blocks. Overlapping blocks share
 * the width side by side (classic column packing per group of transitively overlapping blocks).
 * Blocks that run past midnight end at the end of this day.
 */
export function layoutDay(tasks: readonly Task[]): DayLayout {
  const allDay: Task[] = [];
  const blocks: TimedBlock[] = [];
  for (const task of tasks) {
    if (task.due_time === null) {
      allDay.push(task);
      continue;
    }
    const start = minutesOfTime(task.due_time);
    const end = Math.min(DAY_MIN, start + (task.duration_min ?? DEFAULT_BLOCK_MIN));
    blocks.push({ task, start, end: Math.max(end, start + 1), column: 0, columns: 1 });
  }
  blocks.sort((a, b) => a.start - b.start || b.end - a.end || compareWithinDay(a.task, b.task));

  let group: TimedBlock[] = [];
  let columnEnds: number[] = [];
  let groupEnd = -1;
  const closeGroup = () => {
    for (const b of group) b.columns = columnEnds.length;
    group = [];
    columnEnds = [];
  };
  for (const block of blocks) {
    if (block.start >= groupEnd) closeGroup();
    let column = columnEnds.findIndex((end) => end <= block.start);
    if (column === -1) {
      column = columnEnds.length;
      columnEnds.push(block.end);
    } else {
      columnEnds[column] = block.end;
    }
    block.column = column;
    group.push(block);
    groupEnd = Math.max(groupEnd, block.end);
  }
  closeGroup();
  return { allDay, timed: blocks };
}
