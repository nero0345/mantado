// The week in review (D-219): what got done, what was left undone, and what keeps being put off.
// No comparison between people. Computed on the device; same rules in Kotlin (core/Review.kt).
import { addDays, epochToZoned } from './dates.ts';
import type { LocalDate, Task, Topic, Uuid } from './types.ts';
import { compareByDate, isDelegatedByMe, isListable, isRelevantForMe } from './views.ts';

/** Put off at least this often: worth a thought. */
export const OFTEN_POSTPONED = 3;

export interface WeekReview {
  /** Monday and Sunday of the week. */
  start: LocalDate;
  end: LocalDate;
  /** Done in this week, newest first. */
  done: Task[];
  /** How many of them on each day, Monday first. */
  days: number[];
  /** How many were done the week before. */
  before: number;
  /** Due by the end of the week (at the latest yesterday) and still open, oldest first. */
  left: Task[];
  /** Open tasks that were put off often, most often first. */
  postponed: Task[];
}

/**
 * The week starting on Monday `start`. 'mine' leaves out what others have to do. Items of shopping
 * lists do not count, archived projects only with what was done in them.
 */
export function weekReview(
  tasks: Iterable<Task>,
  topics: Iterable<Topic>,
  me: Uuid,
  scope: 'mine' | 'all',
  start: LocalDate,
  today: LocalDate,
  timeZone: string,
): WeekReview {
  const shopping = new Set<Uuid>();
  const archived = new Set<Uuid>();
  for (const t of topics) {
    if (t.shopping) shopping.add(t.id);
    if (t.archived) archived.add(t.id);
  }
  const end = addDays(start, 6);
  const previous = addDays(start, -7);
  const review: WeekReview = { start, end, done: [], days: [0, 0, 0, 0, 0, 0, 0], before: 0, left: [], postponed: [] };
  const week = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  for (const t of tasks) {
    if (!isListable(t) || (t.topic_id !== null && shopping.has(t.topic_id))) continue;
    if (scope === 'mine' && (isDelegatedByMe(t, me) || !isRelevantForMe(t, me))) continue;
    if (t.status === 'done') {
      const at = t.done_at ? Date.parse(t.done_at) : NaN;
      if (!Number.isFinite(at)) continue;
      const day = epochToZoned(at, timeZone).date;
      if (day >= start && day <= end) {
        review.done.push(t);
        review.days[week.indexOf(day)]!++;
      } else if (day >= previous && day < start) review.before++;
      continue;
    }
    if (t.topic_id !== null && archived.has(t.topic_id)) continue;
    if (t.due_date !== null && t.due_date < today && t.due_date <= end) review.left.push(t);
    if (t.postpone_count >= OFTEN_POSTPONED) review.postponed.push(t);
  }
  const byId = (a: Task, b: Task) => (a.id < b.id ? -1 : 1);
  review.done.sort((a, b) => (a.done_at === b.done_at ? byId(a, b) : a.done_at! > b.done_at! ? -1 : 1));
  review.left.sort(compareByDate);
  review.postponed.sort((a, b) => b.postpone_count - a.postpone_count || compareByDate(a, b));
  return review;
}
