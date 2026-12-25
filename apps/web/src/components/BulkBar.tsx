// The bar for several selected tasks (D-163): done, date, project, delete, each with "Rückgängig".
import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'wouter';
import { CalendarDays, Check, Folder, Inbox, Trash2, X } from 'lucide-react';
import { addDays, nextWeekStart, t } from '@family-tasks/shared';
import { bulkDelete, bulkUpdate, mayChange } from '../lib/bulk.ts';
import { useTasks, useToday, useActiveTopics } from '../lib/hooks.ts';
import { clearSelection, useSelection } from '../lib/selection.ts';
import { showToast } from '../lib/ui-state.ts';
import { Popover } from './Popover.tsx';
import { TopicMark } from './TopicIcon.tsx';
import { isCompleteDate } from './TimeField.tsx';

export function BulkBar() {
  const ids = useSelection();
  const all = useTasks();
  const topics = useActiveTopics();
  const today = useToday();
  const [location] = useLocation();
  const [menu, setMenu] = useState<'date' | 'topic' | null>(null);
  const [custom, setCustom] = useState('');
  const dateBtn = useRef<HTMLButtonElement>(null);
  const topicBtn = useRef<HTMLButtonElement>(null);
  const tasks = useMemo(() => all.filter((task) => ids.has(task.id)), [all, ids]);

  // Another page, another selection.
  useEffect(() => {
    clearSelection();
  }, [location]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !e.defaultPrevented && clearSelection();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (tasks.length === 0) return null;
  const allDone = tasks.every((task) => task.status === 'done');
  const movable = tasks.filter((task) => mayChange(task, 'topic'));
  const done = () => {
    clearSelection();
    setMenu(null);
  };
  const skipped = (n: number) => n < tasks.length && showToast(t('{n} davon darfst du nicht ändern', { n: tasks.length - n }));

  const tick = () => {
    const status = allDone ? 'open' : 'done';
    const at = new Date().toISOString();
    void bulkUpdate(tasks, () => ({ status, done_at: status === 'done' ? at : null }), (n) =>
      status === 'done' ? t('{n} erledigt', { n }) : t('{n} wieder offen', { n }),
    );
    done();
  };
  const setDate = (date: string | null) => {
    void bulkUpdate(tasks, (task) => (date === null ? { due_date: null, due_time: null } : { due_date: date, due_time: task.due_time }), (n) =>
      t('Datum bei {n} geändert', { n }),
    );
    done();
  };
  const move = (topicId: string | null) => {
    void bulkUpdate(movable, () => ({ topic_id: topicId }), (n) =>
      t('{n} verschoben nach „{name}“', { n, name: topics.find((x) => x.id === topicId)?.name ?? t('Inbox') }),
    );
    skipped(movable.length);
    done();
  };
  const remove = () => {
    bulkDelete(movable);
    skipped(movable.length);
    done();
  };

  return (
    <div className="bulk-bar" role="toolbar" aria-label={t('Auswahl')}>
      <span className="bulk-bar__count" aria-live="polite">
        {t('{n} ausgewählt', { n: tasks.length })}
      </span>
      <button className="bulk-bar__btn" onClick={tick}>
        <Check size={18} /> <span>{allDone ? t('Wieder öffnen') : t('Erledigt')}</span>
      </button>
      <button ref={dateBtn} className="bulk-bar__btn" aria-haspopup="menu" aria-expanded={menu === 'date'} onClick={() => setMenu(menu === 'date' ? null : 'date')}>
        <CalendarDays size={18} /> <span>{t('Datum')}</span>
      </button>
      {movable.length > 0 && (
        <button ref={topicBtn} className="bulk-bar__btn" aria-haspopup="menu" aria-expanded={menu === 'topic'} onClick={() => setMenu(menu === 'topic' ? null : 'topic')}>
          <Folder size={18} /> <span>{t('Projekt')}</span>
        </button>
      )}
      {movable.length > 0 && (
        <button className="bulk-bar__btn bulk-bar__btn--danger" onClick={remove}>
          <Trash2 size={18} /> <span>{t('Löschen')}</span>
        </button>
      )}
      <button className="icon-btn bulk-bar__close" aria-label={t('Auswahl aufheben')} title={t('Auswahl aufheben')} onClick={clearSelection}>
        <X size={18} />
      </button>
      {menu === 'date' && (
        <Popover anchor={dateBtn} onClose={() => setMenu(null)} title={t('Datum für {n} Aufgaben', { n: tasks.length })}>
          {(
            [
              [today, t('Heute')],
              [addDays(today, 1), t('Morgen')],
              [nextWeekStart(today), t('Nächste Woche')],
              [null, t('Ohne Datum')],
            ] as const
          ).map(([date, label]) => (
            <button key={label} role="menuitem" className="popover__item popover__item--start" onClick={() => setDate(date)}>
              <span className="popover__label">{label}</span>
            </button>
          ))}
          <div className="popover__item popover__item--date">
            <span>{t('Am …')}</span>
            <input
              type="date"
              aria-label={t('Anderes Datum')}
              className="input"
              value={custom}
              onChange={(e) => setCustom(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && isCompleteDate(custom) && setDate(custom)}
            />
            <button type="button" className="btn btn--primary btn--sm" disabled={!isCompleteDate(custom)} onClick={() => setDate(custom)}>
              OK
            </button>
          </div>
        </Popover>
      )}
      {menu === 'topic' && (
        <Popover anchor={topicBtn} onClose={() => setMenu(null)} title={t('Projekt für {n} Aufgaben', { n: movable.length })}>
          {topics.map((topic) => (
            <button key={topic.id} role="menuitem" className="popover__item popover__item--start" onClick={() => move(topic.id)}>
              <TopicMark topic={topic} /> <span className="popover__label">{topic.name}</span>
            </button>
          ))}
          <button role="menuitem" className="popover__item popover__item--start popover__item--muted" onClick={() => move(null)}>
            <Inbox size={16} /> <span className="popover__label">{t('Ohne Projekt (Inbox)')}</span>
          </button>
        </Popover>
      )}
    </div>
  );
}
