/// <reference types="node" />
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  describeRecurrence,
  followUpId,
  formatRule,
  isFollowUpId,
  nextDueDate,
  parseRule,
  planFollowUp,
  ruleForDate,
  sha1,
  shiftDate,
  shiftReminderItems,
} from './recurrence.ts';
import { isCalendarDate, isLocalDateTime } from './dates.ts';

const next = (rule: string, due: string | null, today: string) => nextDueDate(parseRule(rule)!, due, today);

describe('rules', () => {
  it('parses and writes the canonical form', () => {
    for (const text of [
      'FREQ=DAILY',
      'FREQ=DAILY;INTERVAL=3;X-FROM=DONE',
      'FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,TH',
      'FREQ=MONTHLY;BYDAY=-1FR',
      'FREQ=MONTHLY;BYMONTHDAY=-1;UNTIL=20271231',
      'FREQ=YEARLY;BYMONTH=12;BYMONTHDAY=24',
    ]) {
      expect(formatRule(parseRule(text)!)).toBe(text);
    }
    expect(formatRule(parseRule('rrule:freq=weekly;byday=th,mo;interval=1')!)).toBe('FREQ=WEEKLY;BYDAY=MO,TH');
  });

  it('rejects what it cannot follow', () => {
    for (const text of [
      '',
      'FREQ=HOURLY',
      'FREQ=DAILY;INTERVAL=0',
      'FREQ=DAILY;INTERVAL=100',
      'FREQ=DAILY;COUNT=3',
      'FREQ=DAILY;BYDAY=MO',
      'FREQ=WEEKLY;BYDAY=MO,MO',
      'FREQ=MONTHLY;BYDAY=5MO',
      'FREQ=MONTHLY;BYDAY=1MO;BYMONTHDAY=3',
      'FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=30',
      'FREQ=WEEKLY;BYDAY=MO;X-FROM=DONE',
      'FREQ=DAILY;UNTIL=20270230',
      'FREQ=DAILY;FREQ=DAILY',
    ]) {
      expect(parseRule(text), text).toBeNull();
    }
  });

  it('takes weekday, day and month from the due date', () => {
    expect(formatRule(ruleForDate('weekly', '2026-11-25'))).toBe('FREQ=WEEKLY;BYDAY=WE');
    expect(formatRule(ruleForDate('monthly', '2026-01-31'))).toBe('FREQ=MONTHLY;BYMONTHDAY=31');
    expect(formatRule(ruleForDate('yearly', '2026-12-24'))).toBe('FREQ=YEARLY;BYMONTH=12;BYMONTHDAY=24');
  });

  it('describes rules in German', () => {
    expect(describeRecurrence('FREQ=DAILY')).toBe('Täglich');
    expect(describeRecurrence('FREQ=DAILY;INTERVAL=3;X-FROM=DONE')).toBe('Alle 3 Tage nach Erledigung');
    expect(describeRecurrence('FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR')).toBe('Werktags');
    expect(describeRecurrence('FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,TH')).toBe('Alle 2 Wochen am Mo, Do');
    expect(describeRecurrence('FREQ=MONTHLY;BYDAY=2TU')).toBe('Monatlich am 2. Dienstag');
    expect(describeRecurrence('FREQ=MONTHLY;BYDAY=-1FR')).toBe('Monatlich am letzten Freitag');
    expect(describeRecurrence('FREQ=MONTHLY;BYMONTHDAY=-1;UNTIL=20271231')).toBe('Monatlich am letzten Tag bis 31.12.2027');
    expect(describeRecurrence('FREQ=YEARLY;BYMONTH=12;BYMONTHDAY=24')).toBe('Jährlich am 24.12.');
    expect(describeRecurrence(null)).toBeNull();
    expect(describeRecurrence('FREQ=SECONDLY')).toBe('Wiederholt sich (unbekannte Regel)');
  });
});

describe('next due date', () => {
  it('follows the due date', () => {
    expect(next('FREQ=DAILY', '2026-11-22', '2026-11-22')).toBe('2026-11-23');
    expect(next('FREQ=DAILY;INTERVAL=3', '2026-11-22', '2026-11-22')).toBe('2026-11-25');
    expect(next('FREQ=WEEKLY;BYDAY=MO,TH', '2026-11-23', '2026-11-23')).toBe('2026-11-26');
    expect(next('FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,TH', '2026-11-26', '2026-11-26')).toBe('2026-12-07');
    expect(next('FREQ=WEEKLY', '2026-11-25', '2026-11-25')).toBe('2026-12-02');
    expect(next('FREQ=MONTHLY;BYMONTHDAY=15', '2026-11-15', '2026-11-15')).toBe('2026-12-15');
    expect(next('FREQ=YEARLY;BYMONTH=12;BYMONTHDAY=24', '2026-12-24', '2026-12-24')).toBe('2027-12-24');
  });

  it('puts days a month does not have on its last day, without drifting', () => {
    expect(next('FREQ=MONTHLY;BYMONTHDAY=31', '2027-01-31', '2027-01-31')).toBe('2027-02-28');
    expect(next('FREQ=MONTHLY;BYMONTHDAY=31', '2027-02-28', '2027-02-28')).toBe('2027-03-31');
    expect(next('FREQ=MONTHLY;BYMONTHDAY=-1', '2028-01-31', '2028-01-31')).toBe('2028-02-29');
    expect(next('FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=29', '2028-02-29', '2028-02-29')).toBe('2029-02-28');
    expect(next('FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=29', '2031-02-28', '2031-02-28')).toBe('2032-02-29');
  });

  it('finds the n-th and the last weekday of a month', () => {
    expect(next('FREQ=MONTHLY;BYDAY=2TU', '2026-11-10', '2026-11-10')).toBe('2026-12-08');
    expect(next('FREQ=MONTHLY;BYDAY=-1FR', '2026-11-27', '2026-11-27')).toBe('2026-12-25');
    expect(next('FREQ=MONTHLY;INTERVAL=3;BYDAY=1MO', '2026-11-02', '2026-11-02')).toBe('2027-02-01');
  });

  it('skips to the future when an overdue task is done late', () => {
    expect(next('FREQ=DAILY', '2026-11-17', '2026-11-22')).toBe('2026-11-23');
    expect(next('FREQ=DAILY;INTERVAL=2', '2026-11-17', '2026-11-22')).toBe('2026-11-23');
    expect(next('FREQ=WEEKLY;BYDAY=MO', '2026-11-16', '2026-11-18')).toBe('2026-11-23');
    // Done early: the next one still comes after the due date.
    expect(next('FREQ=WEEKLY;BYDAY=FR', '2026-11-27', '2026-11-24')).toBe('2026-12-04');
  });

  it('counts from the day it was done', () => {
    expect(next('FREQ=DAILY;INTERVAL=3;X-FROM=DONE', '2026-11-10', '2026-11-22')).toBe('2026-11-25');
    expect(next('FREQ=MONTHLY;X-FROM=DONE', null, '2027-01-31')).toBe('2027-02-28');
    expect(next('FREQ=WEEKLY;INTERVAL=2;X-FROM=DONE', '2026-12-01', '2026-11-22')).toBe('2026-12-06');
  });

  it('uses today when the task has no date, and ends with UNTIL', () => {
    expect(next('FREQ=DAILY', null, '2026-11-22')).toBe('2026-11-23');
    expect(next('FREQ=WEEKLY;BYDAY=MO;UNTIL=20261130', '2026-11-23', '2026-11-23')).toBe('2026-11-30');
    expect(next('FREQ=WEEKLY;BYDAY=MO;UNTIL=20261129', '2026-11-23', '2026-11-23')).toBeNull();
  });
});

describe('follow-up', () => {
  const task = { id: 'A1B2C3D4-0000-4000-8000-000000000001', recurrence: 'FREQ=DAILY', due_date: '2026-11-22', parent_id: null, series_id: null };

  it('has a fixed id per completed task (UUID v5)', () => {
    const plan = planFollowUp(task, '2026-11-22')!;
    expect(plan.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(plan.id).toBe(followUpId(task.id.toLowerCase()));
    // Done on two devices on different days: still the same follow-up.
    expect(planFollowUp(task, '2026-11-23')!.id).toBe(plan.id);
    expect(plan).toMatchObject({ due_date: '2026-11-23', series_id: task.id });
    expect(planFollowUp({ ...task, series_id: 'S' }, '2026-11-22')!.series_id).toBe('S');
    expect(followUpId(plan.id)).not.toBe(plan.id);
    expect(isFollowUpId(plan.id)).toBe(true);
    expect(isFollowUpId('a1b2c3d4-0000-4000-8000-000000000001')).toBe(false);
  });

  it('is only planned for top-level tasks with a rule that goes on', () => {
    expect(planFollowUp({ ...task, recurrence: null }, '2026-11-22')).toBeNull();
    expect(planFollowUp({ ...task, parent_id: 'p' }, '2026-11-22')).toBeNull();
    expect(planFollowUp({ ...task, recurrence: 'FREQ=DAILY;UNTIL=20261122' }, '2026-11-22')).toBeNull();
  });

  it('matches a standard UUID v5 and SHA-1', () => {
    for (const s of ['', 'abc', 'x'.repeat(55), 'y'.repeat(56), 'z'.repeat(64), 'äöü-0123456789'.repeat(9)]) {
      const bytes = new TextEncoder().encode(s);
      expect(Buffer.from(sha1(bytes)).toString('hex'), s).toBe(createHash('sha1').update(bytes).digest('hex'));
    }
    // RFC 4122 v5 of the DNS namespace and "python.org", as a known reference value
    // ("886313e1-3b8a-5372-9b90-0c9aee199e5d"), recomputed through the same code path:
    const ns = Buffer.from('6ba7b8109dad11d180b400c04fd430c8', 'hex');
    const hash = Buffer.from(sha1(new Uint8Array([...ns, ...new TextEncoder().encode('python.org')])));
    hash[6] = (hash[6]! & 0x0f) | 0x50;
    hash[8] = (hash[8]! & 0x3f) | 0x80;
    expect(hash.subarray(0, 16).toString('hex')).toBe('886313e13b8a53729b900c9aee199e5d');
  });

  it('moves fixed reminder times with the date', () => {
    expect(shiftReminderItems([{ offset_min: 30 }, { at: '2026-11-21T18:00' }], '2026-11-22', '2026-11-29')).toEqual([
      { offset_min: 30 },
      { at: '2026-11-28T18:00' },
    ]);
    expect(shiftReminderItems(null, '2026-11-22', '2026-11-29')).toBeNull();
  });
});

describe('calendar checks (D-129)', () => {
  it('accept only real dates in the years 1000-9999', () => {
    for (const ok of ['2026-02-28', '2028-02-29', '1000-01-01', '9999-12-31']) expect(isCalendarDate(ok), ok).toBe(true);
    for (const bad of ['2026-02-31', '2027-02-29', '2026-04-31', '2026-13-01', '0100-01-01', '10000-01-01', 'NaN-NaN-NaN', '2026-1-1']) {
      expect(isCalendarDate(bad), bad).toBe(false);
    }
    expect(isLocalDateTime('2026-11-21T18:00')).toBe(true);
    expect(isLocalDateTime('2026-02-30T18:00')).toBe(false);
    expect(isLocalDateTime('2026-11-21T24:00')).toBe(false);
    expect(isLocalDateTime('NaN-NaN-NaNT18:00')).toBe(false);
  });

  it('drop shifted dates and reminder times that leave the calendar', () => {
    expect(shiftReminderItems([{ at: '9999-12-30T10:00' }, { offset_min: 15 }], '2026-11-19', '2026-11-22')).toEqual([{ offset_min: 15 }]);
    expect(shiftReminderItems([{ at: '2026-11-20T18:00' }], '2026-11-21', '2026-11-28')).toEqual([{ at: '2026-11-27T18:00' }]);
    expect(shiftDate('9999-12-31', '2026-11-21', '2026-11-22')).toBeNull();
    expect(shiftDate('2026-11-21', '2026-11-21', '2026-11-22')).toBe('2026-11-22');
  });
});
