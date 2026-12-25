// Recurring tasks (phase 7, D-089 to D-091).
//
// A rule is stored in task.recurrence as a small subset of RFC 5545 RRULE, e.g.
//   FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,TH;UNTIL=20271231
// plus the extension X-FROM=DONE ("every 3 days after it was done").
// Completing a recurring task creates exactly one follow-up. Its id is derived from the id of the
// completed task, so two devices that complete the same task offline produce the same follow-up.
// The rules here are shared with the Android app through packages/shared/fixtures/rules.json.

import { N_, language, translate, type Lang, type Params } from './i18n.ts';
import { addDays, isCalendarDate, isLocalDateTime, isoWeekday, weekStart } from './dates.ts';
import type { LocalDate, Task, TaskFields, Uuid } from './types.ts';

export type Frequency = 'daily' | 'weekly' | 'monthly' | 'yearly';

export interface RecurrenceRule {
  freq: Frequency;
  /** Every n days/weeks/months/years, 1 to 99. */
  interval: number;
  /** weekly: ISO weekdays (1 = Monday … 7 = Sunday), sorted. Empty = weekday of the due date. */
  weekdays: number[];
  /** monthly and yearly: day of month 1 to 31, -1 = last day. null = day of the due date. */
  monthDay: number | null;
  /** monthly: the n-th weekday of the month (n 1 to 4, -1 = last). */
  nthWeekday: { n: number; weekday: number } | null;
  /** yearly: month 1 to 12. null = month of the due date. */
  month: number | null;
  /** Last possible date, inclusive. */
  until: LocalDate | null;
  /** Count from the day it was done instead of the due date. */
  fromDone: boolean;
}

const FREQS: Record<string, Frequency> = { DAILY: 'daily', WEEKLY: 'weekly', MONTHLY: 'monthly', YEARLY: 'yearly' };
const DAY_CODES = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'];
export const MAX_INTERVAL = 99;

export function emptyRule(freq: Frequency): RecurrenceRule {
  return { freq, interval: 1, weekdays: [], monthDay: null, nthWeekday: null, month: null, until: null, fromDone: false };
}

/** Parses a stored rule; null when it is not a rule this app understands. */
export function parseRule(text: string | null | undefined): RecurrenceRule | null {
  if (!text) return null;
  const parts = new Map<string, string>();
  for (const part of text.trim().replace(/^RRULE:/i, '').split(';')) {
    if (!part) continue;
    const eq = part.indexOf('=');
    if (eq < 1) return null;
    const k = part.slice(0, eq).toUpperCase();
    if (parts.has(k)) return null;
    parts.set(k, part.slice(eq + 1).toUpperCase());
  }
  const freq = FREQS[parts.get('FREQ') ?? ''];
  if (!freq) return null;
  const rule = emptyRule(freq);
  for (const [k, v] of parts) {
    switch (k) {
      case 'FREQ':
        break;
      case 'INTERVAL': {
        if (!/^\d{1,2}$/.test(v) || Number(v) < 1) return null;
        rule.interval = Number(v);
        break;
      }
      case 'BYDAY': {
        if (freq === 'weekly') {
          const days = v.split(',').map((c) => DAY_CODES.indexOf(c) + 1);
          if (days.some((d) => d === 0) || new Set(days).size !== days.length) return null;
          rule.weekdays = days.sort((a, b) => a - b);
        } else if (freq === 'monthly') {
          const m = /^(-1|[1-4])(MO|TU|WE|TH|FR|SA|SU)$/.exec(v);
          if (!m) return null;
          rule.nthWeekday = { n: Number(m[1]), weekday: DAY_CODES.indexOf(m[2]!) + 1 };
        } else return null;
        break;
      }
      case 'BYMONTHDAY': {
        if (freq !== 'monthly' && freq !== 'yearly') return null;
        if (!/^(-1|[1-9]|[12]\d|3[01])$/.test(v)) return null;
        rule.monthDay = Number(v);
        break;
      }
      case 'BYMONTH': {
        if (freq !== 'yearly' || !/^([1-9]|1[0-2])$/.test(v)) return null;
        rule.month = Number(v);
        break;
      }
      case 'UNTIL': {
        const m = /^(\d{4})(\d{2})(\d{2})$/.exec(v);
        if (!m) return null;
        const date = `${m[1]}-${m[2]}-${m[3]}`;
        if (!isValidDate(date)) return null;
        rule.until = date;
        break;
      }
      case 'X-FROM': {
        if (v !== 'DONE') return null;
        rule.fromDone = true;
        break;
      }
      default:
        return null;
    }
  }
  return isConsistent(rule) ? rule : null;
}

function isConsistent(rule: RecurrenceRule): boolean {
  if (rule.monthDay !== null && rule.nthWeekday !== null) return false;
  if (rule.freq === 'yearly' && rule.monthDay === -1) return false;
  if (rule.freq === 'yearly' && rule.month !== null && rule.monthDay !== null) {
    if (rule.monthDay > daysInMonth(2024, rule.month)) return false; // e.g. 30 February
  }
  // Counting from the day it was done leaves no room for fixed weekdays or days of the month.
  if (rule.fromDone && (rule.weekdays.length > 0 || rule.monthDay !== null || rule.nthWeekday !== null || rule.month !== null)) {
    return false;
  }
  return rule.interval >= 1 && rule.interval <= MAX_INTERVAL;
}

/** Canonical text of a rule (what gets stored). */
export function formatRule(rule: RecurrenceRule): string {
  const parts = [`FREQ=${rule.freq.toUpperCase()}`];
  if (rule.interval !== 1) parts.push(`INTERVAL=${rule.interval}`);
  if (rule.freq === 'weekly' && rule.weekdays.length) {
    parts.push(`BYDAY=${[...rule.weekdays].sort((a, b) => a - b).map((d) => DAY_CODES[d - 1]).join(',')}`);
  }
  if (rule.freq === 'monthly' && rule.nthWeekday) {
    parts.push(`BYDAY=${rule.nthWeekday.n}${DAY_CODES[rule.nthWeekday.weekday - 1]}`);
  }
  if (rule.freq === 'yearly' && rule.month !== null) parts.push(`BYMONTH=${rule.month}`);
  if ((rule.freq === 'monthly' || rule.freq === 'yearly') && rule.monthDay !== null) parts.push(`BYMONTHDAY=${rule.monthDay}`);
  if (rule.until) parts.push(`UNTIL=${rule.until.replaceAll('-', '')}`);
  if (rule.fromDone) parts.push('X-FROM=DONE');
  return parts.join(';');
}

/** A complete rule for a due date: weekday, day or month taken from the date, so later instances do not drift. */
export function ruleForDate(freq: Frequency, date: LocalDate): RecurrenceRule {
  const rule = emptyRule(freq);
  const [, m, d] = ymd(date);
  if (freq === 'weekly') rule.weekdays = [isoWeekday(date)];
  if (freq === 'monthly') rule.monthDay = d;
  if (freq === 'yearly') {
    rule.month = m;
    rule.monthDay = d;
  }
  return rule;
}

// ---------------------------------------------------------------- next date

/**
 * Due date of the follow-up when a task with this rule is done.
 * `today` is the day it was done (household time zone on the server, device time zone in the apps).
 * The next date always lies after the due date and after today, so an overdue daily task done
 * late does not come back as overdue. null when the rule ends (UNTIL) before that.
 */
export function nextDueDate(rule: RecurrenceRule, dueDate: LocalDate | null, today: LocalDate): LocalDate | null {
  let next: LocalDate | null;
  if (rule.fromDone) {
    next = addUnits(today, rule.freq, rule.interval);
  } else {
    const anchor = dueDate ?? today;
    const start = anchor > today ? anchor : today;
    const limit = 366 * rule.interval + 7;
    next = null;
    let candidate = start;
    for (let i = 0; i < limit; i++) {
      candidate = addDays(candidate, 1);
      if (matches(rule, anchor, candidate)) {
        next = candidate;
        break;
      }
    }
  }
  if (next === null || (rule.until !== null && next > rule.until)) return null;
  return next;
}

function matches(rule: RecurrenceRule, anchor: LocalDate, date: LocalDate): boolean {
  const [ay, am, ad] = ymd(anchor);
  const [y, m, d] = ymd(date);
  const last = daysInMonth(y, m);
  switch (rule.freq) {
    case 'daily':
      return (dayNumber(date) - dayNumber(anchor)) % rule.interval === 0;
    case 'weekly': {
      const days = rule.weekdays.length ? rule.weekdays : [isoWeekday(anchor)];
      if (!days.includes(isoWeekday(date))) return false;
      const weeks = (dayNumber(weekStart(date)) - dayNumber(weekStart(anchor))) / 7;
      return weeks % rule.interval === 0;
    }
    case 'monthly': {
      if ((y * 12 + m - (ay * 12 + am)) % rule.interval !== 0) return false;
      if (rule.nthWeekday) {
        const { n, weekday } = rule.nthWeekday;
        if (isoWeekday(date) !== weekday) return false;
        return n === -1 ? d + 7 > last : Math.ceil(d / 7) === n;
      }
      return d === dayOfMonth(rule.monthDay ?? ad, last);
    }
    case 'yearly': {
      if ((y - ay) % rule.interval !== 0) return false;
      if (m !== (rule.month ?? am)) return false;
      return d === dayOfMonth(rule.monthDay ?? ad, last);
    }
  }
}

/** Day of month for a wanted day: -1 = last day; days the month does not have fall on its last day. */
function dayOfMonth(wanted: number, last: number): number {
  return wanted === -1 ? last : Math.min(wanted, last);
}

function addUnits(date: LocalDate, freq: Frequency, n: number): LocalDate {
  if (freq === 'daily') return addDays(date, n);
  if (freq === 'weekly') return addDays(date, 7 * n);
  const [y, m, d] = ymd(date);
  const months = freq === 'monthly' ? n : 12 * n;
  const index = y * 12 + (m - 1) + months;
  const ny = Math.floor(index / 12);
  const nm = (index % 12) + 1;
  return toDate(ny, nm, Math.min(d, daysInMonth(ny, nm)));
}

function ymd(date: LocalDate): [number, number, number] {
  return date.split('-').map(Number) as [number, number, number];
}

function toDate(y: number, m: number, d: number): LocalDate {
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function dayNumber(date: LocalDate): number {
  const [y, m, d] = ymd(date);
  return Date.UTC(y, m - 1, d) / 86_400_000;
}

function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

function isValidDate(date: LocalDate): boolean {
  const [y, m, d] = ymd(date);
  return m >= 1 && m <= 12 && d >= 1 && d <= daysInMonth(y, m);
}

// ---------------------------------------------------------------- text

export const WEEKDAY_SHORT = [N_('Mo'), N_('Di'), N_('Mi'), N_('Do'), N_('Fr'), N_('Sa'), N_('So')];
export const WEEKDAY_LONG = [N_('Montag'), N_('Dienstag'), N_('Mittwoch'), N_('Donnerstag'), N_('Freitag'), N_('Samstag'), N_('Sonntag')];

/** "2." in German, "2nd" in English. */
export function ordinal(n: number, lang: Lang = language()): string {
  if (lang === 'de') return `${n}.`;
  const tens = n % 100;
  const suffix = tens >= 11 && tens <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th');
  return `${n}${suffix}`;
}

/** Description such as "Alle 2 Wochen am Mo, Do bis 31.12.2027" ("Every 2 weeks on Mon, Thu until 31/12/2027"). */
export function describeRule(rule: RecurrenceRule, lang: Lang = language()): string {
  const tr = (text: string, params?: Params) => translate(lang, text, params);
  const every = (n: number, one: string, many: string) => (n === 1 ? tr(one) : tr(many, { n }));
  const date = (d: number, m: number, y?: number) => (lang === 'de' ? `${d}.${m}.${y ?? ''}` : `${d}/${m}${y ? `/${y}` : ''}`);
  const parts: string[] = [];
  switch (rule.freq) {
    case 'daily':
      parts.push(every(rule.interval, N_('Täglich'), N_('Alle {n} Tage')));
      break;
    case 'weekly': {
      const days = rule.weekdays;
      if (rule.interval === 1 && days.join() === '1,2,3,4,5') parts.push(tr('Werktags'));
      else {
        parts.push(every(rule.interval, N_('Wöchentlich'), N_('Alle {n} Wochen')));
        if (days.length) parts.push(tr('am {days}', { days: days.map((d) => tr(WEEKDAY_SHORT[d - 1]!)).join(', ') }));
      }
      break;
    }
    case 'monthly':
      parts.push(every(rule.interval, N_('Monatlich'), N_('Alle {n} Monate')));
      if (rule.nthWeekday) {
        const { n, weekday } = rule.nthWeekday;
        const day = tr(WEEKDAY_LONG[weekday - 1]!);
        parts.push(n === -1 ? tr('am letzten {weekday}', { weekday: day }) : tr('am {n} {weekday}', { n: ordinal(n, lang), weekday: day }));
      } else if (rule.monthDay === -1) parts.push(tr('am letzten Tag'));
      else if (rule.monthDay !== null) parts.push(tr('am {day}', { day: ordinal(rule.monthDay, lang) }));
      break;
    case 'yearly':
      parts.push(every(rule.interval, N_('Jährlich'), N_('Alle {n} Jahre')));
      if (rule.monthDay !== null && rule.month !== null) parts.push(tr('am {date}', { date: date(rule.monthDay, rule.month) }));
      break;
  }
  if (rule.fromDone) parts.push(tr('nach Erledigung'));
  if (rule.until) {
    const [y, m, d] = ymd(rule.until);
    parts.push(tr('bis {date}', { date: date(d, m, y) }));
  }
  return parts.join(' ');
}

/** Description of a stored rule; null for one-off tasks, a hint for rules this app cannot read. */
export function describeRecurrence(text: string | null | undefined, lang: Lang = language()): string | null {
  if (!text) return null;
  const rule = parseRule(text);
  return rule ? describeRule(rule, lang) : translate(lang, 'Wiederholt sich (unbekannte Regel)');
}

// ---------------------------------------------------------------- taking turns, leaving out

/** The most people who can take turns (also in openapi.yaml). */
export const MAX_ROTATION = 20;

/**
 * Whose turn it is after `current` (D-208): the next active person in the list, starting over at
 * its end. With fewer than two people nobody takes turns and `current` keeps the task.
 */
export function nextInRotation(ids: readonly Uuid[] | null | undefined, current: Uuid | null, isActive: (id: Uuid) => boolean): Uuid | null {
  if (!ids || ids.length < 2) return current;
  const at = current === null ? -1 : ids.indexOf(current);
  for (let i = 1; i <= ids.length; i++) {
    const id = ids[(at + i + ids.length) % ids.length]!;
    if (isActive(id)) return id;
  }
  return current;
}

/**
 * The date after leaving out the current one (D-209), always after the due date and after today.
 * null: not a series, or it has no further date.
 */
export function skipDate(task: Pick<Task, 'recurrence' | 'due_date' | 'parent_id'>, today: LocalDate): LocalDate | null {
  const rule = task.parent_id === null ? parseRule(task.recurrence) : null;
  if (!rule) return null;
  // "Every 3 days after it was done" has no date to go by but the due date itself.
  const from = rule.fromDone && task.due_date !== null && task.due_date > today ? task.due_date : today;
  const next = nextDueDate(rule, task.due_date, from);
  return next !== null && isCalendarDate(next) ? next : null;
}

/** What changes when the current date is left out: the task moves on, its subtasks start over. */
export function planSkip(
  task: Task,
  children: readonly Task[],
  today: LocalDate,
): { task: Pick<TaskFields, 'due_date' | 'skip_count' | 'status'>; subtasks: { id: Uuid; fields: TaskFields }[] } | null {
  const due = skipDate(task, today);
  if (!due || task.status === 'done') return null;
  const subtasks = children.flatMap((c) => {
    if (c.deleted_at) return [];
    const fields: TaskFields = {};
    const moved = shiftDate(c.due_date, task.due_date, due);
    if (moved !== c.due_date) fields.due_date = moved;
    if (c.status !== 'open') Object.assign(fields, { status: 'open', done_at: null });
    return Object.keys(fields).length > 0 ? [{ id: c.id, fields }] : [];
  });
  return {
    task: { due_date: due, skip_count: (task.skip_count ?? 0) + 1, ...(task.status === 'in_progress' ? { status: 'open' as const } : {}) },
    subtasks,
  };
}

// ---------------------------------------------------------------- follow-up

export interface FollowUpPlan {
  id: Uuid;
  due_date: LocalDate;
  series_id: Uuid;
}

/**
 * The follow-up of a task that was just done, or null (no rule, subtask, rule ended).
 * Everything else is copied from the task: title, description, topic, labels, time, duration,
 * place, priority, assignee (or whose turn is next, D-208), rule; subtasks come along open, reminders shifted by the same days.
 */
export function planFollowUp(
  task: { id: Uuid; recurrence: string | null; due_date: LocalDate | null; parent_id: Uuid | null; series_id: Uuid | null },
  today: LocalDate,
): FollowUpPlan | null {
  if (task.parent_id) return null;
  const rule = parseRule(task.recurrence);
  if (!rule) return null;
  const due = nextDueDate(rule, task.due_date, today);
  if (!due) return null;
  return { id: followUpId(task.id), due_date: due, series_id: task.series_id ?? task.id };
}

/**
 * Local preview of the follow-up and its subtasks, as the server will create them (D-091, D-092).
 * `children` are the subtasks of the done task. null when there is no follow-up.
 */
export function buildFollowUp(
  done: Task,
  children: Task[],
  today: LocalDate,
  nowIso: string,
  isActive: (id: Uuid) => boolean = () => true,
): { task: Task; subtasks: Task[] } | null {
  const plan = planFollowUp(done, today);
  if (!plan) return null;
  const assignee_id = nextInRotation(done.rotation_ids, done.assignee_id, isActive);
  // Someone else's turn in a project I cannot see: the next task is not for me either (D-208).
  if (done.access === 'assignee' && assignee_id !== done.assignee_id) return null;
  const task: Task = {
    ...done,
    id: plan.id,
    due_date: plan.due_date,
    status: 'open',
    done_at: null,
    series_id: plan.series_id,
    assignee_id,
    postpone_count: 0,
    skip_count: 0,
    created_at: nowIso,
    deleted_at: null,
    seq: 0,
  };
  const subtasks = children
    .filter((c) => !c.deleted_at)
    .map((c) => ({
      ...c,
      id: followUpId(c.id),
      parent_id: task.id,
      topic_id: task.topic_id,
      due_date: shiftDate(c.due_date, done.due_date, plan.due_date),
      status: 'open' as const,
      done_at: null,
      postpone_count: 0,
      created_at: nowIso,
      deleted_at: null,
      seq: 0,
    }));
  return { task, subtasks };
}

/** Moves a date by as many days as the due date moved (dates of subtasks). */
export function shiftDate(date: LocalDate | null, from: LocalDate | null, to: LocalDate): LocalDate | null {
  if (!date || !from) return date;
  const shifted = addDays(date, dayNumber(to) - dayNumber(from));
  return isCalendarDate(shifted) ? shifted : null; // out of range: the subtask loses its date (D-129)
}

/** Reminders at a fixed time ("YYYY-MM-DDTHH:MM") move along with the due date. */
export function shiftReminderItems<T extends { offset_min: number } | { at: string }>(
  items: T[] | null,
  from: LocalDate | null,
  to: LocalDate,
): T[] | null {
  if (!items || !from) return items;
  const days = dayNumber(to) - dayNumber(from);
  return items.flatMap((item) => {
    if (!('at' in item)) return [item];
    const [date, time] = item.at.split('T') as [string, string];
    const at = `${addDays(date, days)}T${time}`;
    return isLocalDateTime(at) ? [{ ...item, at }] : []; // out of range: dropped (D-129)
  });
}

// ---------------------------------------------------------------- follow-up id

/** Namespace of the follow-up ids (UUID v5). Never change it: ids already handed out depend on it. */
export const FOLLOW_UP_NAMESPACE = '6f0c1d2e-8b4a-5c3d-9e7f-1a2b3c4d5e6f';

/** Id of the task that follows `taskId` in its series (UUID v5 of the lower-case id). */
export function followUpId(taskId: Uuid): Uuid {
  const ns = FOLLOW_UP_NAMESPACE.replaceAll('-', '');
  const name = new TextEncoder().encode(taskId.toLowerCase());
  const bytes = new Uint8Array(16 + name.length);
  for (let i = 0; i < 16; i++) bytes[i] = parseInt(ns.slice(2 * i, 2 * i + 2), 16);
  bytes.set(name, 16);
  const hash = sha1(bytes).slice(0, 16);
  hash[6] = (hash[6]! & 0x0f) | 0x50;
  hash[8] = (hash[8]! & 0x3f) | 0x80;
  const hex = Array.from(hash, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** Ids of follow-ups are UUID v5, ids made by clients v4: a client change never creates a follow-up. */
export function isFollowUpId(id: string): boolean {
  return id.length === 36 && id[14] === '5';
}

/** SHA-1 (only for UUID v5; synchronous, because crypto.subtle is async and missing on plain http). */
export function sha1(data: Uint8Array): Uint8Array {
  const length = data.length;
  const words = new Uint32Array((((length + 8) >> 6) + 1) * 16);
  for (let i = 0; i < length; i++) words[i >> 2]! |= data[i]! << (24 - (i % 4) * 8);
  words[length >> 2]! |= 0x80 << (24 - (length % 4) * 8);
  words[words.length - 1] = length * 8;
  let h0 = 0x67452301;
  let h1 = 0xefcdab89;
  let h2 = 0x98badcfe;
  let h3 = 0x10325476;
  let h4 = 0xc3d2e1f0;
  const w = new Uint32Array(80);
  for (let block = 0; block < words.length; block += 16) {
    for (let t = 0; t < 16; t++) w[t] = words[block + t]!;
    for (let t = 16; t < 80; t++) {
      const x = w[t - 3]! ^ w[t - 8]! ^ w[t - 14]! ^ w[t - 16]!;
      w[t] = (x << 1) | (x >>> 31);
    }
    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    for (let t = 0; t < 80; t++) {
      const f = t < 20 ? (b & c) | (~b & d) : t < 40 ? b ^ c ^ d : t < 60 ? (b & c) | (b & d) | (c & d) : b ^ c ^ d;
      const k = t < 20 ? 0x5a827999 : t < 40 ? 0x6ed9eba1 : t < 60 ? 0x8f1bbcdc : 0xca62c1d6;
      const temp = (((a << 5) | (a >>> 27)) + f + e + k + w[t]!) >>> 0;
      e = d;
      d = c;
      c = (b << 30) | (b >>> 2);
      b = a;
      a = temp;
    }
    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
  }
  const out = new Uint8Array(20);
  [h0, h1, h2, h3, h4].forEach((h, i) => {
    out[4 * i] = h >>> 24;
    out[4 * i + 1] = (h >>> 16) & 0xff;
    out[4 * i + 2] = (h >>> 8) & 0xff;
    out[4 * i + 3] = h & 0xff;
  });
  return out;
}
