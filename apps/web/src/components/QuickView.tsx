// Quick view of reminders (D-112), like the Android pop-up (D-111): a click on a notification opens
// this small dialog instead of the full task. Each reminder can be ticked off, postponed or
// snoozed for an hour; a click on the title opens the details.
import { useEffect, useMemo, useRef, useState } from 'react';
import { AlarmClock, Check } from 'lucide-react';
import { describeDue, toLocalDate, type Task, t, intlLocale } from '@family-tasks/shared';
import { setStatus } from '../lib/actions.ts';
import { useSession, useTasks } from '../lib/hooks.ts';
import { closeNotifications, householdTimeZone, snoozeReminder } from '../lib/notifications.ts';
import { openQuick, openTask, useQuick, type QuickEntry } from '../lib/ui-state.ts';
import { Dialog } from './common.tsx';
import { PostponeMenu } from './PostponeMenu.tsx';

type Outcome = 'done' | 'postponed' | 'snoozed';

const dateLine = new Intl.DateTimeFormat(intlLocale(), { weekday: 'long', day: 'numeric', month: 'long' });

export function QuickView() {
  const entries = useQuick();
  return entries ? <QuickDialog key={entries.map((e) => e.tag).join('|')} entries={entries} /> : null;
}

function QuickDialog({ entries }: { entries: QuickEntry[] }) {
  const tasks = useTasks();
  const me = useSession()?.user;
  const tz = householdTimeZone(me);
  const today = toLocalDate(new Date());
  const [outcome, setOutcome] = useState<Record<string, Outcome>>({});
  // A postponed task keeps its row; the due date it had when first shown tells that it moved.
  const dueBefore = useRef(new Map<string, string | null>());
  const close = () => openQuick(null);

  const rows = useMemo(() => {
    const byId = new Map(tasks.map((t) => [t.id, t]));
    return entries
      .map((e) => ({ ...e, task: byId.get(e.taskId) }))
      .filter((r): r is QuickEntry & { task: Task } => !!r.task && (!!outcome[r.taskId] || (r.task.status !== 'done' && !r.task.deleted_at)));
  }, [entries, tasks, outcome]);
  const open = rows.filter((r) => !outcome[r.taskId]);

  // Postponing happens in the menu; a row counts as handled once its date has moved.
  useEffect(() => {
    for (const r of rows) {
      const before = dueBefore.current;
      if (!before.has(r.taskId)) before.set(r.taskId, r.task.due_date);
      else if (!outcome[r.taskId] && r.task.due_date !== before.get(r.taskId)) {
        setOutcome((o) => ({ ...o, [r.taskId]: 'postponed' }));
        void closeNotifications([r.tag]);
      }
    }
  }, [rows, outcome]);

  // Everything handled: close after a moment, so the result can be seen.
  useEffect(() => {
    if (rows.length > 0 && open.length === 0) {
      const timer = window.setTimeout(close, 900);
      return () => window.clearTimeout(timer);
    }
  }, [rows.length, open.length]);

  const done = (r: QuickEntry & { task: Task }) => {
    setOutcome((o) => ({ ...o, [r.taskId]: 'done' }));
    void closeNotifications([r.tag]);
    void setStatus(r.task, 'done');
  };
  const snooze = async (list: (QuickEntry & { task: Task })[]) => {
    for (const r of list) if (await snoozeReminder(r.tag, r.taskId)) setOutcome((o) => ({ ...o, [r.taskId]: 'snoozed' }));
  };

  if (rows.length === 0) return null;
  return (
    <Dialog title={rows.length === 1 ? t('Erinnerung') : t('Erinnerungen')} subtitle={dateLine.format(new Date())} onClose={close}>
      <ul className="quick">
        {rows.map((r) => {
          const state = outcome[r.taskId];
          const overdue = !!r.task.due_date && r.task.due_date < today;
          const note =
            state === 'done'
              ? t('Erledigt')
              : state === 'postponed'
                ? t('Verschoben auf {date}', { date: describeDue({ due_date: r.task.due_date, due_time: null }, Date.now(), tz) })
                : state === 'snoozed'
                  ? t('Erinnert in 1 Std. wieder')
                  : [overdue ? t('Überfällig') : '', describeDue(r.task, Date.now(), tz), r.task.location ?? ''].filter(Boolean).join(' · ');
          return (
            <li key={r.taskId} className={`quick__row${state ? ' is-handled' : ''}`}>
              <button
                className={`check${state === 'done' ? ' is-checked' : ''}${r.task.priority === 3 ? ' check--high' : ''}`}
                onClick={() => !state && done(r)}
                disabled={!!state}
                aria-label={t('„{title}“ erledigen', { title: r.task.title })}
                aria-pressed={state === 'done'}
              >
                <span className="check__circle">{state === 'done' && <Check size={14} strokeWidth={3} />}</span>
              </button>
              <button
                className="quick__body"
                onClick={() => {
                  close();
                  openTask(r.taskId);
                }}
              >
                <span className={`quick__title${state === 'done' ? ' is-done' : ''}`}>{r.task.title}</span>
                {note && <span className={`quick__note${state ? ' is-ok' : overdue ? ' is-overdue' : ''}`}>{note}</span>}
              </button>
              {!state && (
                <>
                  <PostponeMenu task={r.task} />
                  <button className="icon-btn icon-btn--sm" aria-label={t('„{title}“ in 1 Std. erinnern', { title: r.task.title })} title={t('In 1 Std. erinnern')} onClick={() => void snooze([r])}>
                    <AlarmClock size={18} />
                  </button>
                </>
              )}
            </li>
          );
        })}
      </ul>
      <div className="dialog__actions">
        {open.length > 0 && (
          <button className="btn btn--secondary" onClick={() => void snooze(open)}>
            {t('Schlummern')}
          </button>
        )}
        <button
          className="btn btn--secondary"
          onClick={() => {
            void closeNotifications(rows.map((r) => r.tag));
            close();
          }}
        >
          {t('Verwerfen')}
        </button>
      </div>
    </Dialog>
  );
}
