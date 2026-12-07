import type { LocalDate } from './types.ts';

/** Local calendar date (device time zone) as YYYY-MM-DD. */
export function toLocalDate(d: Date): LocalDate {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * A real calendar date YYYY-MM-DD in years 1000-9999 (D-129). The spec pattern alone lets
 * 2026-02-31 through, and dates outside that range break the date math of the clients
 * (java.time, JS Date) for everyone who sees the record.
 */
export function isCalendarDate(value: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (y < 1000 || mo < 1 || mo > 12 || d < 1) return false;
  return d <= new Date(Date.UTC(y, mo, 0)).getUTCDate();
}

/** A fixed reminder time "YYYY-MM-DDTHH:MM" with a real calendar date (D-129). */
export function isLocalDateTime(value: string): boolean {
  const [date, time, ...rest] = value.split('T');
  return rest.length === 0 && date !== undefined && isCalendarDate(date) && time !== undefined && /^([01]\d|2[0-3]):[0-5]\d$/.test(time);
}

export function parseLocalDate(value: LocalDate): Date {
  const [y, m, d] = value.split('-').map(Number) as [number, number, number];
  return new Date(y, m - 1, d);
}

export function addDays(value: LocalDate, days: number): LocalDate {
  const d = parseLocalDate(value);
  d.setDate(d.getDate() + days);
  return toLocalDate(d);
}

/** Monday of the following week. */
export function nextWeekStart(value: LocalDate): LocalDate {
  const d = parseLocalDate(value);
  const weekday = (d.getDay() + 6) % 7; // 0 = Monday
  d.setDate(d.getDate() + (7 - weekday));
  return toLocalDate(d);
}

/** ISO weekday of a local date: 1 = Monday … 7 = Sunday. */
export function isoWeekday(value: LocalDate): number {
  const [y, m, d] = value.split('-').map(Number) as [number, number, number];
  return ((new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7) + 1;
}

/** Monday of the week containing the date. */
export function weekStart(value: LocalDate): LocalDate {
  return addDays(value, 1 - isoWeekday(value));
}

// ---------- time zones ----------
// Reminder times are wall-clock times in the household time zone (server TZ), independent of
// the zone the device or the server process runs in.

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatter(timeZone: string): Intl.DateTimeFormat {
  let f = formatters.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    formatters.set(timeZone, f);
  }
  return f;
}

export interface ZonedParts {
  date: LocalDate;
  /** HH:MM */
  time: string;
  /** 1 = Monday … 7 = Sunday */
  weekday: number;
  /** Minutes since local midnight. */
  minutes: number;
}

function rawParts(epoch: number, timeZone: string) {
  const parts: Record<string, string> = {};
  for (const p of formatter(timeZone).formatToParts(new Date(epoch))) parts[p.type] = p.value;
  return {
    y: Number(parts.year),
    mo: Number(parts.month),
    d: Number(parts.day),
    h: Number(parts.hour),
    mi: Number(parts.minute),
    s: Number(parts.second),
  };
}

/** Wall-clock date and time of an instant in a time zone. */
export function epochToZoned(epoch: number, timeZone: string): ZonedParts {
  const p = rawParts(epoch, timeZone);
  const date = `${p.y}-${String(p.mo).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`;
  return {
    date,
    time: `${String(p.h).padStart(2, '0')}:${String(p.mi).padStart(2, '0')}`,
    weekday: isoWeekday(date),
    minutes: p.h * 60 + p.mi,
  };
}

/** Offset of the zone at an instant in ms (local minus UTC). */
function zoneOffset(epoch: number, timeZone: string): number {
  const p = rawParts(epoch, timeZone);
  const asUtc = Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi, p.s);
  return asUtc - (epoch - (((epoch % 1000) + 1000) % 1000));
}

/**
 * Instant of a wall-clock time in a time zone. A time skipped by a DST change (02:30 on the
 * spring-forward day) maps to the instant one hour later; a repeated time to its first occurrence.
 */
export function zonedTimeToEpoch(date: LocalDate, time: string, timeZone: string): number {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  const [hh, mm] = time.split(':').map(Number) as [number, number];
  const asUtc = Date.UTC(y, m - 1, d, hh, mm);
  // Outside what a JS Date can hold, Intl would throw: no instant (D-130).
  if (!Number.isFinite(asUtc) || Math.abs(asUtc) > 8.6e15) return NaN;
  const first = asUtc - zoneOffset(asUtc, timeZone);
  const second = asUtc - zoneOffset(first, timeZone);
  // Around a DST change the guesses differ; take the earliest instant that really shows this time.
  const shows = (epoch: number) => {
    const z = epochToZoned(epoch, timeZone);
    return z.date === date && z.time === time;
  };
  const candidates = [first - 3_600_000, first, second].filter(shows).sort((a, b) => a - b);
  return candidates[0] ?? Math.max(first, second);
}

/** Today in a time zone. */
export function zonedToday(epoch: number, timeZone: string): LocalDate {
  return epochToZoned(epoch, timeZone).date;
}
