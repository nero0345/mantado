// The week in review (D-219). Computed here from the local tasks; nothing is sent anywhere.
import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { addDays, t, weekReview, weekStart } from '@family-tasks/shared';
import { Segmented } from '../components/common.tsx';
import { FlatWaveBand } from '../components/PageHeader.tsx';
import { TaskSection, useRowContext } from '../components/TaskList.tsx';
import { formatLongDate, formatShortDate } from '../lib/format.ts';
import { useSession, useTasks, useTopics } from '../lib/hooks.ts';
import { householdTimeZone } from '../lib/notifications.ts';

export function ReviewPage() {
  const ctx = useRowContext();
  const session = useSession()!;
  const tasks = useTasks();
  const topics = useTopics();
  const [scope, setScope] = useState<'mine' | 'all'>('mine');
  const thisWeek = weekStart(ctx.today);
  const [start, setStart] = useState(thisWeek);
  const review = useMemo(
    () => weekReview(tasks, topics, ctx.me, scope, start, ctx.today, householdTimeZone(session.user)),
    [tasks, topics, ctx.me, scope, start, ctx.today, session.user],
  );
  const most = Math.max(1, ...review.days);
  const n = review.done.length;

  return (
    <>
      <FlatWaveBand />
      <div className="page">
        <header className="page__header">
          <h1>{t('Wochenrückblick')}</h1>
        </header>
        <div className="toolbar toolbar--row">
          <div className="week-nav">
            <button className="icon-btn" onClick={() => setStart(addDays(start, -7))} aria-label={t('Woche davor')}>
              <ChevronLeft size={20} />
            </button>
            <strong aria-live="polite">
              {start === thisWeek ? t('Diese Woche') : start === addDays(thisWeek, -7) ? t('Letzte Woche') : t('{from} bis {to}', { from: formatShortDate(start), to: formatShortDate(review.end) })}
            </strong>
            <button className="icon-btn" onClick={() => setStart(addDays(start, 7))} disabled={start >= thisWeek} aria-label={t('Woche danach')}>
              <ChevronRight size={20} />
            </button>
          </div>
          <Segmented
            label={t('Welche Aufgaben')}
            value={scope}
            onChange={setScope}
            options={[
              { value: 'mine', label: t('Meine') },
              { value: 'all', label: t('Alle') },
            ]}
          />
        </div>
        <section className="review-card" aria-label={t('Erledigt')}>
          <div>
            <strong className="review-card__count">{n}</strong>
            <span>{t('erledigt')}</span>
            <p className="hint">{t('In der Woche davor: {n}', { n: review.before })}</p>
          </div>
          <ol className="review-days">
            {review.days.map((count, i) => {
              const date = addDays(start, i);
              return (
                <li key={date} title={`${formatLongDate(date)}: ${count}`}>
                  <span className="review-days__count">{count || ''}</span>
                  <span className={`review-days__bar${count ? '' : ' is-empty'}`} style={{ height: `${Math.round((count / most) * 56) + 3}px` }} aria-hidden />
                  <span className="review-days__day">{formatShortDate(date).slice(0, 2)}</span>
                </li>
              );
            })}
          </ol>
        </section>
        <TaskSection title={t('Liegen geblieben')} tasks={review.left} ctx={ctx} showDate empty={t('Nichts liegen geblieben.')} />
        {review.postponed.length > 0 && <TaskSection title={t('Oft verschoben')} subtitle={t('dreimal oder öfter')} tasks={review.postponed} ctx={ctx} showDate />}
        {n > 0 && <TaskSection key={start} title={t('Erledigt')} tasks={review.done} ctx={ctx} showDate collapsible />}
      </div>
    </>
  );
}
