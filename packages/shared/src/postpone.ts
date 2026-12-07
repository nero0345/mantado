// "Verschieben" (concept: ein Tipp auf morgen, nächste Woche oder ein gewähltes Datum).
import { addDays, nextWeekStart } from './dates.ts';
import { language, translate, type Lang } from './i18n.ts';
import type { LocalDate } from './types.ts';

export type PostponeTarget = 'tomorrow' | 'next_week' | { date: LocalDate };

/** True when the quick targets count from the due date instead of from today. */
export function postponesFromDueDate(due: LocalDate | null, today: LocalDate): boolean {
  return due !== null && due > today;
}

/**
 * Target date. Overdue or due today: tomorrow, or Monday of next week. Due later: one day or one
 * week after the due date, so a quick postpone never pulls a task forward.
 */
export function postponeDate(target: PostponeTarget, due: LocalDate | null, today: LocalDate): LocalDate {
  if (typeof target === 'object') return target.date;
  if (postponesFromDueDate(due, today)) return addDays(due!, target === 'tomorrow' ? 1 : 7);
  return target === 'tomorrow' ? addDays(today, 1) : nextWeekStart(today);
}

/** Menu and notification labels for the two quick targets. */
export function postponeLabels(due: LocalDate | null, today: LocalDate, lang: Lang = language()): { tomorrow: string; next_week: string } {
  return postponesFromDueDate(due, today)
    ? { tomorrow: translate(lang, 'Einen Tag später'), next_week: translate(lang, 'Eine Woche später') }
    : { tomorrow: translate(lang, 'Morgen'), next_week: translate(lang, 'Nächste Woche') };
}
