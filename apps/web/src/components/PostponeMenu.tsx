// "Verschieben" with one tap: tomorrow, next week (Monday) or a chosen date. The server counts it.
// In lists the menu opens from the icon (on devices with a mouse) or by swiping left (TaskRow).
import { useRef, useState, type RefObject } from 'react';
import { CalendarArrowUp } from 'lucide-react';
import { parseLocalDate, postponeDate, postponeLabels, skipDate, toLocalDate, type PostponeTarget, type Task, t, intlLocale } from '@family-tasks/shared';
import { postpone, skipTask } from '../lib/actions.ts';
import { UNDO_MS } from '../lib/undo-delete.ts';
import { showToast } from '../lib/ui-state.ts';
import { Popover } from './Popover.tsx';

const short = new Intl.DateTimeFormat(intlLocale(), { weekday: 'short', day: 'numeric', month: 'numeric' });
const label = (date: string) => short.format(parseLocalDate(date));

/** "Termin überspringen" (D-209), with the way back in the message. */
export async function skipWithUndo(task: Task): Promise<void> {
  const skipped = await skipTask(task.id);
  if (!skipped) return;
  showToast(t('Übersprungen, nächster Termin: {date}', { date: label(skipped.date) }), 'info', { label: t('Rückgängig'), run: () => void skipped.undo() }, UNDO_MS);
}

export function PostponePopover({ task, anchor, onClose }: { task: Task; anchor: RefObject<HTMLElement | null>; onClose: () => void }) {
  const today = toLocalDate(new Date());
  const tomorrow = postponeDate('tomorrow', task.due_date, today);
  const nextWeek = postponeDate('next_week', task.due_date, today);
  const skipTo = task.status === 'done' ? null : skipDate(task, today);
  const labels = postponeLabels(task.due_date, today);
  // Prefilled so the date picker opens at the right month instead of an empty field.
  const [custom, setCustom] = useState(tomorrow);

  const choose = (target: PostponeTarget) => {
    const date = postponeDate(target, task.due_date, today);
    onClose();
    if (date === task.due_date) return;
    void postpone(task, target).then(() => showToast(t('Verschoben auf {date}', { date: label(date) })));
  };

  return (
    <Popover anchor={anchor} onClose={onClose} title={t('Verschieben')} subtitle={task.title}>
      <button role="menuitem" className="popover__item" onClick={() => choose('tomorrow')}>
        {labels.tomorrow} <span className="hint">{label(tomorrow)}</span>
      </button>
      <button role="menuitem" className="popover__item" onClick={() => choose('next_week')}>
        {labels.next_week} <span className="hint">{label(nextWeek)}</span>
      </button>
      {skipTo && (
        <button
          role="menuitem"
          className="popover__item"
          onClick={() => {
            onClose();
            void skipWithUndo(task);
          }}
        >
          {t('Termin überspringen')} <span className="hint">{label(skipTo)}</span>
        </button>
      )}
      <div className="popover__item popover__item--date">
        <span>{t('Anderes Datum')}</span>
        <input
          type="date"
          aria-label={t('Anderes Datum')}
          className="input"
          value={custom}
          min={today}
          onChange={(e) => setCustom(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && custom && choose({ date: custom })}
        />
        <button type="button" className="btn btn--primary btn--sm" disabled={!custom || custom === task.due_date} onClick={() => choose({ date: custom })}>
          OK
        </button>
      </div>
    </Popover>
  );
}

export function PostponeMenu({ task, className = '' }: { task: Task; className?: string }) {
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button
        ref={anchor}
        className={`icon-btn icon-btn--sm ${className}`}
        aria-label={t('„{title}“ verschieben', { title: task.title })}
        aria-expanded={open}
        aria-haspopup="menu"
        title={t('Verschieben')}
        onClick={() => setOpen(!open)}
      >
        <CalendarArrowUp size={18} />
      </button>
      {open && <PostponePopover task={task} anchor={anchor} onClose={() => setOpen(false)} />}
    </>
  );
}
