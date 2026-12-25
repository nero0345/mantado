// When does who get reminded of what (concept: "Benachrichtigungen").
//
// Each user has their own reminders per task (Reminder record, id = task id):
// * items null / no record: the user's defaults apply to tasks that are theirs to do
//   (same rule as "Meine" on the start page): lead time before tasks with a time,
//   a time of day some days before (or on) the date of all-day tasks.
// * items []: no reminder for this task.
// * explicit items always apply, also for tasks I delegated: { offset_min } before the
//   task time (only for tasks with a time), { at } at a fixed local date and time.
// * repeat_min (D-218): after the last of these reminders it comes again every so many minutes
//   until the task is done, for at most REPEAT_FOR_MS. The repeats replace the one before (same tag).
// Done, deleted and subtasks never remind. Times are wall-clock times in the household zone.
import { addDays, epochToZoned, isCalendarDate, isLocalDateTime, zonedTimeToEpoch } from './dates.ts';
import type { Me, ReminderItem, Task, Uuid } from './types.ts';
import { isDelegatedByMe, isListable, isRelevantForMe } from './views.ts';

export interface ReminderPrefs {
  /** Lead time for tasks with a time; null = no default. */
  default_reminder_min: number | null;
  /** Time of the all-day reminder; null = no default. */
  allday_reminder_time: string | null;
  /** The all-day reminder comes this many days before the due date. */
  allday_reminder_days_before: number;
}

export const DEFAULT_LEAD_MIN = 15;
export const DEFAULT_ALLDAY_TIME = '12:00';
export const DEFAULT_ALLDAY_DAYS_BEFORE = 1;

/** Reminder defaults of a user; fields missing in an older cached profile get the defaults. */
export function reminderPrefsOf(
  me: Partial<Pick<Me, 'default_reminder_min' | 'allday_reminder_time' | 'allday_reminder_days_before'>>,
): ReminderPrefs {
  return {
    default_reminder_min: me.default_reminder_min === undefined ? DEFAULT_LEAD_MIN : me.default_reminder_min,
    allday_reminder_time: me.allday_reminder_time === undefined ? DEFAULT_ALLDAY_TIME : me.allday_reminder_time,
    allday_reminder_days_before: me.allday_reminder_days_before ?? DEFAULT_ALLDAY_DAYS_BEFORE,
  };
}

/** Choices for repeating a reminder until the task is done (D-218), in minutes. */
export const REPEAT_OPTIONS = [10, 15, 30, 60];
/** Nobody reacted for half a day: it stops. */
export const REPEAT_FOR_MS = 12 * 60 * 60_000;

export interface PlannedReminder {
  /** Stable id of this reminder occurrence. */
  key: string;
  /** Notification tag on every device: the key, for a repeat (D-218) the key of the reminder it repeats. */
  tag: string;
  task_id: Uuid;
  fire_at: number;
}

export function reminderKey(taskId: Uuid, fireAt: number): string {
  return `reminder:${taskId}:${fireAt}`;
}

/** Task id of a reminder key or notification tag, null for other tags. */
export function taskIdOfReminderKey(key: string): Uuid | null {
  const m = /^reminder:([^:]+):\d+$/.exec(key);
  return m ? m[1]! : null;
}

export function remindersForTask(
  task: Task,
  items: ReminderItem[] | null | undefined,
  me: Uuid,
  prefs: ReminderPrefs,
  timeZone: string,
  repeatMin: number | null | undefined = null,
): PlannedReminder[] {
  if (!isListable(task) || task.status === 'done') return [];
  const times = new Set<number>();
  // Synced data can be broken (another client, an old server): such a date simply reminds of nothing (D-130).
  const dueDate = task.due_date && isCalendarDate(task.due_date) ? task.due_date : null;
  const due = dueDate && task.due_time ? zonedTimeToEpoch(dueDate, task.due_time, timeZone) : null;

  if (items == null) {
    const mine = isRelevantForMe(task, me) && !isDelegatedByMe(task, me);
    if (mine && due !== null && prefs.default_reminder_min !== null) {
      times.add(due - prefs.default_reminder_min * 60_000);
    }
    if (mine && dueDate && !task.due_time && prefs.allday_reminder_time) {
      const day = addDays(dueDate, -prefs.allday_reminder_days_before);
      times.add(zonedTimeToEpoch(day, prefs.allday_reminder_time, timeZone));
    }
  } else {
    for (const item of items) {
      if ('at' in item) {
        if (!isLocalDateTime(item.at)) continue;
        const [date, time] = item.at.split('T') as [string, string];
        times.add(zonedTimeToEpoch(date, time, timeZone));
      } else if (due !== null) {
        times.add(due - item.offset_min * 60_000);
      }
    }
  }
  const planned = [...times]
    .filter((t) => Number.isFinite(t))
    .sort((a, b) => a - b)
    .map((fire_at): PlannedReminder => ({ key: reminderKey(task.id, fire_at), tag: reminderKey(task.id, fire_at), task_id: task.id, fire_at }));
  const last = planned[planned.length - 1];
  // Below five minutes only a broken record asks for it.
  if (last && repeatMin != null && repeatMin >= 5) {
    for (let at = repeatMin * 60_000; at <= REPEAT_FOR_MS; at += repeatMin * 60_000) {
      planned.push({ key: reminderKey(task.id, last.fire_at + at), tag: last.tag, task_id: task.id, fire_at: last.fire_at + at });
    }
  }
  return planned;
}

/** Of several reminders with the same tag only the latest: the earlier ones would be replaced at once (D-218). */
export function latestPerTag(planned: readonly PlannedReminder[]): PlannedReminder[] {
  const latest = new Map<string, PlannedReminder>();
  for (const r of planned) if (r.fire_at >= (latest.get(r.tag)?.fire_at ?? -Infinity)) latest.set(r.tag, r);
  return planned.filter((r) => latest.get(r.tag) === r);
}

/** Reminders firing in (from, to]. */
export function remindersBetween(
  tasks: Iterable<Task>,
  itemsByTask: ReadonlyMap<Uuid, ReminderItem[] | null>,
  me: Uuid,
  prefs: ReminderPrefs,
  timeZone: string,
  from: number,
  to: number,
  repeats: ReadonlyMap<Uuid, number | null | undefined> = new Map(),
): PlannedReminder[] {
  const result: PlannedReminder[] = [];
  for (const task of tasks) {
    let planned: PlannedReminder[];
    try {
      planned = remindersForTask(task, itemsByTask.get(task.id), me, prefs, timeZone, repeats.get(task.id));
    } catch {
      continue; // one broken record must not stop the reminders of all others (D-130)
    }
    for (const r of planned) {
      if (r.fire_at > from && r.fire_at <= to) result.push(r);
    }
  }
  return result.sort((a, b) => a.fire_at - b.fire_at);
}

export interface QuietSettings {
  /** ISO weekdays on which notifications are allowed. */
  notify_days: readonly number[];
  quiet_start: string | null;
  quiet_end: string | null;
}

/** Outside the notification days or inside the quiet hours (household time; hours may wrap midnight). */
export function isQuietTime(settings: QuietSettings, now: number, timeZone: string): boolean {
  const local = epochToZoned(now, timeZone);
  if (!settings.notify_days.includes(local.weekday)) return true;
  const { quiet_start: from, quiet_end: to } = settings;
  if (!from || !to || from === to) return false;
  const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  const start = minutes(from);
  const end = minutes(to);
  return start < end ? local.minutes >= start && local.minutes < end : local.minutes >= start || local.minutes < end;
}
