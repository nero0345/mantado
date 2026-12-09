// The morning summary (D-164): one notification at a chosen time with what is due today and
// what is overdue. Built from the same data on the server (Web Push) and in the Android app
// (planned locally, core/Summary.kt); the shared fixtures keep both texts the same.
import { N_, language, translate, type Lang } from './i18n.ts';
import type { NotificationMessage } from './notify-text.ts';
import type { LocalDate, Task, Uuid } from './types.ts';
import { buildStartView } from './views.ts';

/** How many titles the text names before "und 2 weitere". */
export const SUMMARY_TITLES = 3;

export const SUMMARY_TAG = 'summary';

/** Null when nothing is due today and nothing is overdue: then there is no message. */
export function dailySummary(
  tasks: Iterable<Task>,
  today: LocalDate,
  me: Uuid,
  timestamp: number,
  lang: Lang = language(),
): NotificationMessage | null {
  const view = buildStartView(tasks, today, me, 'mine');
  // Appointments first, by time; then the rest in the order of the start view.
  const due = view.today.filter((t) => t.status !== 'done').sort((a, b) => {
    const x = a.due_time ?? '~';
    const y = b.due_time ?? '~';
    return x < y ? -1 : x > y ? 1 : 0;
  });
  const overdue = view.overdue.length;
  if (due.length === 0 && overdue === 0) return null;
  const tr = (text: string, params?: Record<string, string | number>) => translate(lang, text, params);

  const title =
    due.length === 0 ? tr(N_('Heute ist nichts Neues fällig')) : due.length === 1 ? tr(N_('Heute: 1 Aufgabe')) : tr(N_('Heute: {n} Aufgaben'), { n: due.length });
  const names = due.slice(0, SUMMARY_TITLES).map((t) => (t.due_time ? `${t.due_time} ${t.title}` : t.title));
  const more = due.length - names.length;
  const parts: string[] = [];
  if (names.length > 0) parts.push(more > 0 ? tr(N_('{names} und {n} weitere'), { names: names.join(', '), n: more }) : names.join(', '));
  if (overdue > 0) parts.push(overdue === 1 ? tr(N_('1 überfällig')) : tr(N_('{n} überfällig'), { n: overdue }));
  return {
    type: 'summary',
    tag: SUMMARY_TAG,
    title,
    body: parts.join(' · '),
    url: '/',
    actions: false,
    timestamp,
    lang,
  };
}
