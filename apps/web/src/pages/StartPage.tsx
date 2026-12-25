import { useMemo, useState } from 'react';
import { Link } from 'wouter';
import { ChartColumn } from 'lucide-react';
import { addDays, buildStartView, dayProgress, nextWeekStart, type StartScope, type StartView, type Task, t } from '@family-tasks/shared';
import { Segmented } from '../components/common.tsx';
import { QuickAdd, TaskSection, useRowContext } from '../components/TaskList.tsx';
import { formatLongDate, formatShortDate } from '../lib/format.ts';
import { useActiveTasks } from '../lib/hooks.ts';
import { WaveHeader } from '../components/PageHeader.tsx';
import { DozingManta } from '../components/Manta.tsx';
import { TipCard } from '../components/Tips.tsx';

const SCOPE_KEY = 'mantado.startScope';

function loadScope(): StartScope {
  try {
    return localStorage.getItem(SCOPE_KEY) === 'delegated' ? 'delegated' : 'mine';
  } catch {
    return 'mine';
  }
}

/**
 * Today's progress in the header, as the Android widget shows it: what is due today or overdue,
 * and what of that was ticked off today. Hidden on a day without tasks.
 */
function DayProgressRing({ tasks, today, me }: { tasks: readonly Task[]; today: string; me: string }) {
  const { open, done } = useMemo(() => dayProgress(tasks, today, me), [tasks, today, me]);
  const total = open + done;
  if (total === 0) return null;
  const share = done / total;
  const r = 17;
  const length = 2 * Math.PI * r;
  const label = done === total ? t('Alles geschafft') : t('{done} von {total} geschafft', { done, total });
  return (
    <div className="day-progress" role="img" aria-label={label}>
      <svg viewBox="0 0 44 44" width="44" height="44" aria-hidden>
        <circle className="day-progress__track" cx="22" cy="22" r={r} />
        <circle
          className="day-progress__bar"
          cx="22"
          cy="22"
          r={r}
          strokeDasharray={length}
          strokeDashoffset={length * (1 - share)}
          transform="rotate(-90 22 22)"
        />
        {done === total ? (
          <path className="day-progress__check" d="M15 22.5l4.5 4.5L29 17.5" />
        ) : (
          // What is still open, as in the Android widget; on narrow screens the only number shown.
          <text className="day-progress__count" x="22" y="22" textAnchor="middle" dominantBaseline="central">
            {open}
          </text>
        )}
      </svg>
      <span className="day-progress__label">{label}</span>
    </div>
  );
}

const openCount = (v: StartView) => [...v.overdue, ...v.today, ...v.tomorrow].filter((t) => t.status !== 'done').length;

export function StartPage() {
  const ctx = useRowContext();
  const tasks = useActiveTasks();
  const tomorrow = addDays(ctx.today, 1);
  const nextWeek = nextWeekStart(ctx.today);
  const [scope, setScope] = useState<StartScope>(loadScope);
  const view = useMemo(() => buildStartView(tasks, ctx.today, ctx.me, scope), [tasks, ctx.today, ctx.me, scope]);
  const delegatedOpen = useMemo(
    () => openCount(buildStartView(tasks, ctx.today, ctx.me, 'delegated')),
    [tasks, ctx.today, ctx.me],
  );
  const changeScope = (next: StartScope) => {
    setScope(next);
    try {
      localStorage.setItem(SCOPE_KEY, next);
    } catch {
      // private mode: the choice just isn't remembered
    }
  };
  const delegated = scope === 'delegated';

  return (
    <>
      <WaveHeader
        title={t('Start')}
        subtitle={delegated ? t('Was du anderen zugewiesen hast') : formatLongDate(ctx.today)}
        actions={delegated ? undefined : <DayProgressRing tasks={tasks} today={ctx.today} me={ctx.me} />}
      />
      <div className={delegated ? 'page' : 'page page--with-quickadd'}>
        <div className="toolbar toolbar--row toolbar--start">
          <Segmented
            label={t('Welche Aufgaben')}
            value={scope}
            onChange={changeScope}
            options={[
              { value: 'mine', label: t('Meine') },
              { value: 'delegated', label: delegatedOpen ? `${t('Delegiert')} (${delegatedOpen})` : t('Delegiert') },
            ]}
          />
          <Link href="/review" className="btn btn--secondary btn--sm toolbar__end" title={t('Wochenrückblick')}>
            <ChartColumn size={16} aria-hidden /> <span>{t('Wochenrückblick')}</span>
          </Link>
        </div>
        <TipCard />
        <div className="days">
          <div className="day">
            {view.overdue.length > 0 && (
              <TaskSection title={t('Überfällig')} tone="danger" tasks={view.overdue} ctx={ctx} showDate />
            )}
            <TaskSection
              title={t('Heute')}
              subtitle={formatLongDate(ctx.today)}
              tasks={view.today}
              ctx={ctx}
              empty={
                delegated ? (
                  t('Heute ist nichts delegiert.')
                ) : view.overdue.length === 0 ? (
                  // A quiet day: nothing left, not even from before (D-117).
                  <>
                    {t('Nichts geplant für heute.')}
                    <DozingManta />
                  </>
                ) : (
                  t('Nichts geplant für heute.')
                )
              }
            />
          </div>
          <div className="day">
            <TaskSection
              title={t('Morgen')}
              subtitle={formatLongDate(tomorrow)}
              tasks={view.tomorrow}
              ctx={ctx}
              empty={delegated ? t('Für morgen ist nichts delegiert.') : t('Für morgen steht noch nichts an.')}
            />
          </div>
        </div>
        {!delegated && (
          <QuickAdd
            targets={[
              { key: 'today', label: t('Heute'), fields: { due_date: ctx.today } },
              { key: 'tomorrow', label: t('Morgen'), fields: { due_date: tomorrow } },
              { key: 'next_week', label: t('Nächste Woche'), fields: { due_date: nextWeek }, toast: t('für {date}', { date: formatShortDate(nextWeek) }) },
              { key: 'none', label: t('Ohne Datum'), fields: {}, toast: t('ohne Datum') },
            ]}
            topicPicker
          />
        )}
      </div>
    </>
  );
}
