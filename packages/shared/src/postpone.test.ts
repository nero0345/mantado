import { describe, expect, it } from 'vitest';
import { postponeDate, postponeLabels } from './postpone.ts';
import { reminderMessage, notificationOptions } from './notify-text.ts';
import type { Task } from './types.ts';

const TODAY = '2026-11-21'; // Saturday

describe('postpone targets', () => {
  it('overdue, today or undated: tomorrow and Monday of next week', () => {
    for (const due of ['2026-11-18', TODAY, null]) {
      expect(postponeDate('tomorrow', due, TODAY)).toBe('2026-11-22');
      expect(postponeDate('next_week', due, TODAY)).toBe('2026-11-23');
    }
    expect(postponeLabels(TODAY, TODAY)).toEqual({ tomorrow: 'Morgen', next_week: 'Nächste Woche' });
  });

  it('due later: counts from the due date, never earlier', () => {
    expect(postponeDate('tomorrow', '2026-11-23', TODAY)).toBe('2026-11-24');
    expect(postponeDate('next_week', '2026-11-23', TODAY)).toBe('2026-11-30');
    expect(postponeLabels('2026-11-23', TODAY).tomorrow).toBe('Einen Tag später');
  });

  it('a chosen date is taken as is', () => {
    expect(postponeDate({ date: '2026-12-24' }, '2026-11-23', TODAY)).toBe('2026-12-24');
  });

  it('reminder notifications name the right postpone action', () => {
    const task = { id: 't1', title: 'Zahnarzt', due_date: '2026-11-22', due_time: '09:00', location: null } as Task;
    const dayBefore = Date.UTC(2026, 10, 21, 8, 0); // 21 Nov, 09:00 in Berlin
    const msg = reminderMessage(task, 'reminder:t1:1', dayBefore, 'Europe/Berlin');
    expect(msg.due_date).toBe('2026-11-22');
    expect(notificationOptions(msg).actions[1]).toEqual({ action: 'tomorrow', title: 'Einen Tag später' });
    const sameDay = reminderMessage(task, 'reminder:t1:2', Date.UTC(2026, 10, 22, 7, 45), 'Europe/Berlin');
    expect(notificationOptions(sameDay).actions[1]!.title).toBe('Morgen');
  });
});
