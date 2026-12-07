import { useMemo, useState } from 'react';
import { addDays, buildStartView, nextWeekStart, type StartScope, type StartView, t } from '@family-tasks/shared';
import { Segmented } from '../components/common.tsx';
import { QuickAdd, TaskSection, useRowContext } from '../components/TaskList.tsx';
import { formatLongDate, formatShortDate } from '../lib/format.ts';
import { useTasks } from '../lib/hooks.ts';
import { WaveHeader } from '../components/PageHeader.tsx';
import { DozingManta } from '../components/Manta.tsx';

const SCOPE_KEY = 'mantado.startScope';

function loadScope(): StartScope {
  try {
    return localStorage.getItem(SCOPE_KEY) === 'delegated' ? 'delegated' : 'mine';
  } catch {
    return 'mine';
  }
}

const openCount = (v: StartView) => [...v.overdue, ...v.today, ...v.tomorrow].filter((t) => t.status !== 'done').length;

export function StartPage() {
  const ctx = useRowContext();
  const tasks = useTasks();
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
      <WaveHeader title={t('Start')} subtitle={delegated ? t('Was du anderen zugewiesen hast') : formatLongDate(ctx.today)} />
      <div className={delegated ? 'page' : 'page page--with-quickadd'}>
        <div className="toolbar">
          <Segmented
            label={t('Welche Aufgaben')}
            value={scope}
            onChange={changeScope}
            options={[
              { value: 'mine', label: t('Meine') },
              { value: 'delegated', label: delegatedOpen ? `${t('Delegiert')} (${delegatedOpen})` : t('Delegiert') },
            ]}
          />
        </div>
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
