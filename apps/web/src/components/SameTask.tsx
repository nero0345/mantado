// "Gibt es schon" (D-220): while a new task is typed, shows open tasks that mean the same. The first
// Enter stops there, because who types fast never sees the hint; a second one creates the task anyway.
import { useMemo, useRef, useState } from 'react';
import { describeDue, openTitles, sameOpenTasks, t, type Task } from '@family-tasks/shared';
import { useActiveTasks, useMaps, useSession, useTopics } from '../lib/hooks.ts';
import { userName } from '../lib/format.ts';
import { openTask } from '../lib/ui-state.ts';

/** A held-down key or a double tap is not a second decision. */
const TOO_SOON_MS = 400;
const SHOWN = 3;

export interface SameTasks {
  tasks: Task[];
  /** The user confirmed once and was stopped. */
  asked: boolean;
  /** Call before creating: true means stop, the hint is on the screen now. */
  stop: () => boolean;
  /** Call after creating, so that the same title is asked about again. */
  reset: () => void;
}

export function useSameTasks(title: string, enabled = true): SameTasks {
  const tasks = useActiveTasks();
  const topics = useTopics();
  const typing = enabled && title.trim() !== '';
  const open = useMemo(() => (typing ? openTitles(tasks, topics) : []), [typing, tasks, topics]);
  const same = useMemo(() => (typing ? sameOpenTasks(title, open) : []), [typing, title, open]);
  const [askedFor, setAskedFor] = useState<string | null>(null);
  const askedAt = useRef(0);
  const asked = same.length > 0 && askedFor === title;
  return {
    tasks: same,
    asked,
    stop: () => {
      if (same.length === 0) return false;
      if (asked) return Date.now() - askedAt.current < TOO_SOON_MS;
      askedAt.current = Date.now();
      setAskedFor(title);
      return true;
    },
    reset: () => setAskedFor(null),
  };
}

export function SameTaskHint({ same, onOpen }: { same: SameTasks; onOpen: () => void }) {
  const { topics, users } = useMaps();
  const session = useSession();
  if (same.tasks.length === 0) return null;
  return (
    <div className={`same-task${same.asked ? ' same-task--asked' : ''}`}>
      <span role={same.asked ? 'alert' : 'status'}>{same.asked ? t('Schon offen. Trotzdem anlegen? Dann noch einmal bestätigen.') : t('Schon offen:')}</span>
      {same.tasks.slice(0, SHOWN).map((task) => {
        const details = [
          task.topic_id ? topics.get(task.topic_id)?.name : null,
          describeDue(task, Date.now(), session?.user.timezone ?? 'Europe/Berlin'),
          task.assignee_id && task.assignee_id !== session?.user.id ? userName(users, task.assignee_id) : null,
        ].filter(Boolean);
        return (
          <button
            key={task.id}
            type="button"
            className="same-task__item"
            aria-label={t('„{title}“ öffnen', { title: task.title })}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              onOpen();
              openTask(task.id);
            }}
          >
            <span className="same-task__title">{task.title}</span>
            {details.length > 0 && <span className="same-task__details">{details.join(' · ')}</span>}
          </button>
        );
      })}
      {same.tasks.length > SHOWN && <span>{t('+{n} weitere', { n: same.tasks.length - SHOWN })}</span>}
    </div>
  );
}
