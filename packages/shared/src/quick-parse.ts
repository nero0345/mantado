// Quick add understands date, time, priority and project in the text (D-162):
// "Zahnarzt morgen 10 Uhr #Haushalt !hoch" → title "Zahnarzt", tomorrow, 10:00, project, high.
// German and English words work in either language. Ported to Kotlin as QuickParse.kt; the
// shared fixtures (fixtures/rules.json, "quick") keep both the same.
import { addDays, isCalendarDate, isoWeekday, nextWeekStart } from './dates.ts';
import type { LocalDate } from './types.ts';

export type QuickPartKind = 'date' | 'time' | 'priority' | 'topic';

export interface QuickPart {
  kind: QuickPartKind;
  /** The text as typed, for the chip and to put it back. */
  text: string;
  start: number;
  end: number;
}

export interface QuickParse {
  title: string;
  due_date: LocalDate | null;
  due_time: string | null;
  priority: number | null;
  topic_id: string | null;
  parts: QuickPart[];
}

// Not after or before a letter, digit, hyphen or underscore: "Heute-Show" stays text.
const B = '(?<![\\p{L}\\p{N}_-])';
const E = '(?![\\p{L}\\p{N}_-])';

const NUMBER_WORDS: Record<string, number> = {
  ein: 1, eine: 1, einen: 1, einer: 1, einem: 1, a: 1, an: 1, one: 1,
  zwei: 2, two: 2, drei: 3, three: 3, vier: 4, four: 4, 'fünf': 5, five: 5,
  sechs: 6, six: 6, sieben: 7, seven: 7, acht: 8, eight: 8, neun: 9, nine: 9, zehn: 10, ten: 10,
};

const WEEKDAYS: Record<string, number> = {
  montag: 1, monday: 1, dienstag: 2, tuesday: 2, mittwoch: 3, wednesday: 3,
  donnerstag: 4, thursday: 4, freitag: 5, friday: 5, samstag: 6, sonnabend: 6, saturday: 6,
  sonntag: 7, sunday: 7,
};

const MONTHS: Record<string, number> = {
  januar: 1, jan: 1, january: 1, februar: 2, feb: 2, february: 2, 'märz': 3, 'mär': 3, maerz: 3, march: 3, mar: 3,
  april: 4, apr: 4, mai: 5, may: 5, juni: 6, jun: 6, june: 6, juli: 7, jul: 7, july: 7,
  august: 8, aug: 8, september: 9, sept: 9, sep: 9, oktober: 10, okt: 10, october: 10, oct: 10,
  november: 11, nov: 11, dezember: 12, dez: 12, december: 12, dec: 12,
};

const PRIORITIES: Record<string, number> = {
  hoch: 3, high: 3, hohe: 3, hoher: 3, '3': 3, '!!': 3, mittel: 2, medium: 2, mittlere: 2, mittlerer: 2, '2': 2, '!': 2,
  niedrig: 1, low: 1, niedrige: 1, niedriger: 1, '1': 1,
};

const alt = (words: string[]) => [...words].sort((a, b) => b.length - a.length).join('|');
const MONTH = alt(Object.keys(MONTHS));
const WEEKDAY = alt(Object.keys(WEEKDAYS));
const COUNT = `\\d{1,3}|${alt(Object.keys(NUMBER_WORDS))}`;
// "am", "on", "bis", "by" before a date and "um", "at", "gegen" before a time belong to it.
const ON = '(?:(?:am|on|bis|by|ab)\\s+)?';
const AT = '(?:(?:um|at|gegen|ab)\\s+)?';

const pad = (n: number) => String(n).padStart(2, '0');
const ymd = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;
const valid = (date: string) => (isCalendarDate(date) ? date : null);
const count = (word: string) => NUMBER_WORDS[word.toLowerCase()] ?? Number(word);

/** Day and month without a year: this year, or next year if that day has passed. */
function upcoming(today: LocalDate, month: number, day: number): LocalDate | null {
  const year = Number(today.slice(0, 4));
  const thisYear = valid(ymd(year, month, day));
  if (thisYear && thisYear >= today) return thisYear;
  return valid(ymd(year + 1, month, day));
}

function withYear(today: LocalDate, month: number, day: number, year: string | undefined): LocalDate | null {
  if (!year) return upcoming(today, month, day);
  const y = Number(year.length === 2 ? `20${year}` : year);
  return valid(ymd(y, month, day));
}

function addMonths(today: LocalDate, months: number): LocalDate {
  let [y, m, d] = today.split('-').map(Number) as [number, number, number];
  m += months;
  y += Math.floor((m - 1) / 12);
  m = ((m - 1) % 12) + 1;
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return ymd(y, m, Math.min(d, last));
}

type Rule = { kind: QuickPartKind; re: RegExp; value: (m: RegExpExecArray, today: LocalDate) => string | number | null };

const rule = (kind: QuickPartKind, pattern: string, value: Rule['value']): Rule => ({
  kind,
  re: new RegExp(`${B}${pattern}${E}`, 'giu'),
  value,
});

/** The earliest match of a kind wins; at the same spot, the rule listed first. */
const RULES: Rule[] = [
  rule('date', `${ON}(\\d{4})-(\\d{2})-(\\d{2})`, (m) => valid(`${m[1]}-${m[2]}-${m[3]}`)),
  rule('date', `${ON}(\\d{1,2})\\.(\\d{1,2})\\.(\\d{4}|\\d{2})?`, (m, today) => withYear(today, Number(m[2]), Number(m[1]), m[3])),
  rule('date', `${ON}(\\d{1,2})\\.?\\s+(${MONTH})\\.?(?:\\s+(\\d{4}))?`, (m, today) =>
    withYear(today, MONTHS[m[2]!.toLowerCase()]!, Number(m[1]), m[3]),
  ),
  rule('date', `${ON}(${MONTH})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(\\d{4}))?`, (m, today) =>
    withYear(today, MONTHS[m[1]!.toLowerCase()]!, Number(m[2]), m[3]),
  ),
  rule('date', '(?:übermorgen|day after tomorrow)', (_m, today) => addDays(today, 2)),
  rule('date', '(?:heute abend|heute|today|tonight)', (_m, today) => today),
  rule('date', '(?:morgen|tomorrow)', (_m, today) => addDays(today, 1)),
  rule('date', `in\\s+(${COUNT})\\s+(tag|tagen|day|days)`, (m, today) => addDays(today, count(m[1]!))),
  rule('date', `in\\s+(${COUNT})\\s+(woche|wochen|week|weeks)`, (m, today) => addDays(today, 7 * count(m[1]!))),
  rule('date', `in\\s+(${COUNT})\\s+(monat|monaten|month|months)`, (m, today) => addMonths(today, count(m[1]!))),
  rule('date', '(?:nächste|naechste|kommende)\\s+woche|next\\s+week', (_m, today) => nextWeekStart(today)),
  rule('date', `${ON}(?:(?:nächsten|nächster|naechsten|kommenden|next|this)\\s+)?(${WEEKDAY})`, (m, today) => {
    const target = WEEKDAYS[m[1]!.toLowerCase()]!;
    const diff = (target - isoWeekday(today) + 7) % 7 || 7; // never today: "Freitag" on a Friday is next week
    return addDays(today, diff);
  }),
  rule('time', `${AT}(\\d{1,2})[:.](\\d{2})\\s*uhr`, (m) => time(Number(m[1]), Number(m[2]))),
  rule('time', `${AT}(\\d{1,2}):(\\d{2})(?:\\s*(am|pm))?`, (m) => time(Number(m[1]), Number(m[2]), m[3])),
  rule('time', `${AT}(\\d{1,2})\\s*(am|pm)`, (m) => time(Number(m[1]), 0, m[2])),
  rule('time', `${AT}(\\d{1,2})\\s*uhr`, (m) => time(Number(m[1]), 0)),
  rule('time', '(?:um|at)\\s+(\\d{1,2})', (m) => time(Number(m[1]), 0)),
];

function time(hour: number, minute: number, meridiem?: string): string | null {
  let h = hour;
  if (meridiem) {
    if (h < 1 || h > 12) return null;
    const pm = meridiem.toLowerCase() === 'pm';
    h = (h % 12) + (pm ? 12 : 0);
  }
  if (h > 23 || minute > 59) return null;
  return `${pad(h)}:${pad(minute)}`;
}

// "!hoch", "!3", "!!!": the "!" at the start of a word. Keyboards and dictation often move it to
// the word before and put a space after ("#Haushalt! Hoch"), so that counts too; "Hallo!hoch"
// does not. Spoken: "Priorität hoch", "Ausrufezeichen hoch", "mit hoher Priorität", "high priority".
const PRIORITY_WORD = 'hoch|high|mittel|medium|niedrig|low';
const PRIORITY = [
  /(?<!\S)!([123]|!!|!)(?!\S)/giu,
  new RegExp(`(?:(?<!\\S)!|!(?=\\s))\\s*(${PRIORITY_WORD})(?![\\p{L}\\p{N}_-])`, 'giu'),
  new RegExp(`(?<![\\p{L}\\p{N}_-])(?:ausrufezeichen|priorität|prioritaet|priority)\\s+(${PRIORITY_WORD}|[123])(?![\\p{L}\\p{N}_-])`, 'giu'),
  new RegExp(`(?<![\\p{L}\\p{N}_-])(?:mit\\s+|with\\s+)?(hohe|hoher|mittlere|mittlerer|niedrige|niedriger|high|medium|low)\\s+(?:priorität|prioritaet|priority)(?![\\p{L}\\p{N}_-])`, 'giu'),
];

const fold = (s: string) => s.toLocaleLowerCase('de').normalize('NFC');

/**
 * Splits a quick-add text into title and fields. `topics` are the projects one may file into;
 * "#name" matches the longest project name. Kinds in `ignore` stay part of the title (the user
 * tapped the chip away). Nothing is recognised if the title would end up empty.
 */
export function parseQuickAdd(
  text: string,
  today: LocalDate,
  topics: readonly { id: string; name: string }[] = [],
  ignore: ReadonlySet<QuickPartKind> = new Set(),
): QuickParse {
  const parts: (QuickPart & { value: string | number })[] = [];
  const free = (start: number, end: number) => parts.every((p) => end <= p.start || start >= p.end);
  const take = (kind: QuickPartKind, start: number, end: number, value: string | number | null) => {
    if (value === null || ignore.has(kind) || parts.some((p) => p.kind === kind) || !free(start, end)) return;
    parts.push({ kind, text: text.slice(start, end), start, end, value });
  };

  // Projects first: "#Garten" must not lose "Garten" to anything else.
  const byLength = [...topics].sort((a, b) => b.name.length - a.name.length);
  for (let i = text.indexOf('#'); i !== -1; i = text.indexOf('#', i + 1)) {
    if (i > 0 && !/\s/u.test(text[i - 1]!)) continue;
    const rest = fold(text.slice(i + 1));
    const topic = byLength.find((t) => {
      const name = fold(t.name.trim());
      return name.length > 0 && rest.startsWith(name) && !/[\p{L}\p{N}_-]/u.test(rest.charAt(name.length));
    });
    if (topic) take('topic', i, i + 1 + topic.name.trim().length, topic.id);
  }
  const priorities = PRIORITY.flatMap((re) => [...text.matchAll(re)]).sort((a, b) => a.index - b.index);
  for (const m of priorities) {
    take('priority', m.index, m.index + m[0].length, PRIORITIES[m[1]!.toLowerCase()]!);
  }
  const found: { kind: QuickPartKind; start: number; end: number; value: string | number | null; order: number }[] = [];
  RULES.forEach((r, order) => {
    for (const m of text.matchAll(r.re)) {
      found.push({ kind: r.kind, start: m.index, end: m.index + m[0].length, value: r.value(m, today), order });
    }
  });
  found.sort((a, b) => a.start - b.start || a.order - b.order);
  for (const f of found) take(f.kind, f.start, f.end, f.value);

  parts.sort((a, b) => a.start - b.start);
  let title = '';
  let at = 0;
  for (const p of parts) {
    title += `${text.slice(at, p.start)} `;
    at = p.end;
  }
  title = (title + text.slice(at)).replace(/\s+/gu, ' ').replace(/\s+([,.;:!?])/gu, '$1').trim();
  if (parts.length === 0 || !title) {
    return { title: text.trim(), due_date: null, due_time: null, priority: null, topic_id: null, parts: [] };
  }
  const get = (kind: QuickPartKind) => parts.find((p) => p.kind === kind)?.value ?? null;
  const dueTime = get('time') as string | null;
  // A time alone means today.
  const dueDate = (get('date') as string | null) ?? (dueTime ? today : null);
  return {
    title,
    due_date: dueDate,
    due_time: dueTime,
    priority: get('priority') as number | null,
    topic_id: get('topic') as string | null,
    parts: parts.map(({ kind, text: t, start, end }) => ({ kind, text: t, start, end })),
  };
}
