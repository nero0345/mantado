// Quiet hours of this device (D-182). A tick switches them on with 22:00 to 07:00 and shows both
// fields, which can then be changed in any order; nothing waits for the other field. Setting one
// fills an empty other one with its default, clearing one switches the quiet hours off.
import type { Device } from '@family-tasks/shared';

export const DEFAULT_QUIET_START = '22:00';
export const DEFAULT_QUIET_END = '07:00';

type QuietHours = Pick<Device, 'quiet_start' | 'quiet_end'>;

/** The change to send for a new value in "von" (start) or "bis" (end); null if nothing changes. */
export function quietHoursPatch(field: 'start' | 'end', value: string | null, current: QuietHours): QuietHours | null {
  const next: QuietHours = !value
    ? { quiet_start: null, quiet_end: null }
    : field === 'start'
      ? { quiet_start: value, quiet_end: current.quiet_end ?? DEFAULT_QUIET_END }
      : { quiet_start: current.quiet_start ?? DEFAULT_QUIET_START, quiet_end: value };
  return next.quiet_start === current.quiet_start && next.quiet_end === current.quiet_end ? null : next;
}

/** The tick in front of the quiet hours. */
export function quietToggle(on: boolean): QuietHours {
  return on ? { quiet_start: DEFAULT_QUIET_START, quiet_end: DEFAULT_QUIET_END } : { quiet_start: null, quiet_end: null };
}
