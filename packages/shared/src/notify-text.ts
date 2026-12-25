// Notification texts (German or English, D-115), shared by the server (push) and the clients (local reminders),
// so a reminder looks the same no matter who shows it.
import { addDays, epochToZoned } from './dates.ts';
import { N_, language, translate, type Lang } from './i18n.ts';
import { postponeLabels } from './postpone.ts';
import type { LocalDate, Task, Uuid } from './types.ts';

/** Payload of a push message; also what the web client shows for local reminders. */
export interface NotificationMessage {
  /** dismiss: shows nothing, closes the notifications listed in tags. summary: the day's overview (D-164). system: about the server, for admins (D-191). */
  type: 'reminder' | 'task' | 'test' | 'dismiss' | 'summary' | 'system';
  /** Same tag on all devices; a newer message with the same tag replaces the older one. */
  tag: string;
  title: string;
  body: string;
  task_id?: Uuid;
  /** Due date when the message was made; the "Morgen" action postpones relative to it. */
  due_date?: LocalDate | null;
  /** Title of the postpone action ("Morgen" or "Einen Tag später"). */
  postpone_title?: string;
  /** Path to open on click. */
  url: string;
  /** Offer "Erledigt" and "Morgen" as actions. */
  actions: boolean;
  timestamp: number;
  /** A reminder that comes again (D-218): it makes itself heard although it replaces the one before. */
  repeat?: boolean;
  /** Only for dismiss: tags of the notifications to close. */
  tags?: string[];
  /** Language of the texts; the service worker labels the actions in it. */
  lang?: Lang;
}

// Built by hand rather than with Intl, so the Kotlin port (core/NotifyText.kt) gives the same text.
const WEEKDAYS_SHORT: Record<Lang, string[]> = {
  de: ['Mo.', 'Di.', 'Mi.', 'Do.', 'Fr.', 'Sa.', 'So.'],
  en: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
};

/** "Heute", "Morgen", "Gestern" or "Fr., 28.11." ("Fri 28/11") relative to today. */
export function describeDay(date: LocalDate, today: LocalDate, lang: Lang = language()): string {
  if (date === today) return translate(lang, N_('Heute'));
  if (date === addDays(today, 1)) return translate(lang, N_('Morgen'));
  if (date === addDays(today, -1)) return translate(lang, N_('Gestern'));
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  const weekday = WEEKDAYS_SHORT[lang][(new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7];
  const sameYear = date.slice(0, 4) === today.slice(0, 4);
  if (lang === 'de') return `${weekday}, ${d}.${m}.${sameYear ? '' : y}`;
  return `${weekday} ${d}/${m}${sameYear ? '' : `/${y}`}`;
}

/** "Heute, 10:00", "Morgen" or "" without a date. */
export function describeDue(task: Pick<Task, 'due_date' | 'due_time'>, now: number, timeZone: string, lang: Lang = language()): string {
  if (!task.due_date) return '';
  const day = describeDay(task.due_date, epochToZoned(now, timeZone).date, lang);
  return task.due_time ? `${day}, ${task.due_time}` : day;
}

/** `tag` is PlannedReminder.tag; `repeat`: not the first time (D-218). */
export function reminderMessage(task: Task, tag: string, fireAt: number, timeZone: string, lang: Lang = language(), repeat = false): NotificationMessage {
  const due = describeDue(task, fireAt, timeZone, lang);
  const body = [due || translate(lang, 'Erinnerung'), task.location].filter(Boolean).join(' · ');
  return {
    type: 'reminder',
    tag,
    title: task.title,
    body,
    task_id: task.id,
    due_date: task.due_date,
    postpone_title: postponeLabels(task.due_date, epochToZoned(fireAt, timeZone).date, lang).tomorrow,
    url: `/?task=${task.id}`,
    actions: true,
    timestamp: fireAt,
    lang,
    ...(repeat ? { repeat } : {}),
  };
}

/**
 * Options for ServiceWorkerRegistration.showNotification (same look for push and local reminders).
 * `shown`: this very message is on screen already, from the push or the open app.
 */
export function notificationOptions(msg: NotificationMessage, shown = false) {
  const lang = msg.lang ?? language();
  return {
    body: msg.body,
    tag: msg.tag,
    icon: '/icon-192.png',
    badge: '/icon-192.png',
    timestamp: msg.timestamp,
    // Same tag again (push after a local reminder): replace silently, unless it is a repeat (D-218).
    renotify: msg.repeat === true && !shown,
    data: { timestamp: msg.timestamp, url: msg.url, task_id: msg.task_id, type: msg.type, due_date: msg.due_date ?? null },
    actions: msg.actions
      ? [
          { action: 'done', title: translate(lang, 'Erledigt') },
          { action: 'tomorrow', title: msg.postpone_title ?? translate(lang, 'Morgen') },
        ]
      : [],
  };
}
