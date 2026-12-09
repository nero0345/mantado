// Quiet hours (D-182): both fields can be filled in any order.
import { describe, expect, it } from 'vitest';
import { quietHoursPatch } from './quiet-hours.ts';
import { isCompleteTime, shortTime } from '../components/TimeField.tsx';

const none = { quiet_start: null, quiet_end: null };

describe('quiet hours', () => {
  it('fills the other field with a default when one is set first', () => {
    expect(quietHoursPatch('start', '23:30', none)).toEqual({ quiet_start: '23:30', quiet_end: '07:00' });
    // "bis" no longer waits for "von".
    expect(quietHoursPatch('end', '06:30', none)).toEqual({ quiet_start: '22:00', quiet_end: '06:30' });
  });

  it('changes one field and keeps the other', () => {
    const set = { quiet_start: '22:00', quiet_end: '07:00' };
    expect(quietHoursPatch('end', '12:30', set)).toEqual({ quiet_start: '22:00', quiet_end: '12:30' });
    expect(quietHoursPatch('start', '21:00', set)).toEqual({ quiet_start: '21:00', quiet_end: '07:00' });
  });

  it('clears both when one is emptied, and sends nothing without a change', () => {
    const set = { quiet_start: '22:00', quiet_end: '07:00' };
    expect(quietHoursPatch('end', null, set)).toEqual(none);
    expect(quietHoursPatch('start', null, set)).toEqual(none);
    expect(quietHoursPatch('start', '22:00', set)).toBeNull();
    expect(quietHoursPatch('end', null, none)).toBeNull();
  });

  it('saves only complete times, without seconds', () => {
    expect(isCompleteTime('23:30')).toBe(true);
    expect(isCompleteTime('07:00:00')).toBe(true);
    expect(isCompleteTime('23:')).toBe(false);
    expect(isCompleteTime('24:00')).toBe(false);
    expect(isCompleteTime('')).toBe(false);
    expect(shortTime('07:00:00')).toBe('07:00');
  });
});

describe('quiet hours tick', () => {
  it('switches on with 22:00 to 07:00 and off with nothing', async () => {
    const { quietToggle } = await import('./quiet-hours.ts');
    expect(quietToggle(true)).toEqual({ quiet_start: '22:00', quiet_end: '07:00' });
    expect(quietToggle(false)).toEqual({ quiet_start: null, quiet_end: null });
  });
});
