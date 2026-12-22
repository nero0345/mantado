import { useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react';
import {
  CalendarArrowUp,
  Check,
  ChevronDown,
  Clock,
  Flag,
  ListChecks,
  MapPin,
  MessageSquare,
  Paperclip,
  Redo2,
  Repeat,
  RotateCcw,
  Trash2,
  UserRoundCheck,
  UserRoundPlus,
} from 'lucide-react';
import { describeRecurrence, isDelegatedByMe, subtasksOf, type Label, type SubtaskStats, type SyncUser, type Task, type Topic, t } from '@family-tasks/shared';
import { updateTask } from '../lib/actions.ts';
import { haptic, tick } from '../lib/tick.ts';
import { deleteWithUndo } from '../lib/undo-delete.ts';
import { formatRelativeDate, userName, shownColor } from '../lib/format.ts';
import { openTask, showToast } from '../lib/ui-state.ts';
import { selectedIds, toggleSelected, useSelection } from '../lib/selection.ts';
import { Avatar } from './common.tsx';
import { PostponeMenu, PostponePopover } from './PostponeMenu.tsx';
import { TopicMark } from './TopicIcon.tsx';

export interface RowContext {
  me: string;
  today: string;
  /** All local tasks, for the subtasks a row can unfold. */
  tasks: Task[];
  topics: Map<string, Topic>;
  labels: Map<string, Label>;
  users: Map<string, SyncUser>;
  stats: Map<string, SubtaskStats>;
  /** Number of attachments per task. */
  files: Map<string, number>;
  /** Number of comments per task. */
  comments: Map<string, number>;
}

const PRIORITY_CLASS = ['', 'prio--low', 'prio--medium', 'prio--high'];

/** How far a row follows the finger, and from where letting go triggers the action. */
const SWIPE_MAX = 120;
const SWIPE_TRIGGER = 80;

type SwipeDir = 'right' | 'left';

/** What swiping left does: postpone an open task, delete a done one if allowed (D-150). */
export function leftSwipe(task: Pick<Task, 'status' | 'access'>): 'postpone' | 'delete' | null {
  if (task.status !== 'done') return 'postpone';
  return task.access === 'full' ? 'delete' : null;
}

/**
 * Swiping a row on touch screens (D-098): right = done (or open again), left = postpone,
 * or on a done task delete, with "Rückgängig" (D-150, D-154).
 * Mouse pointers are ignored; there the buttons in the row do the same. The row moves with
 * the finger without re-rendering; React only learns the direction for the background.
 */
function useSwipe(onSwipe: (dir: SwipeDir) => void, allowed: (dir: SwipeDir) => boolean) {
  const ref = useRef<HTMLDivElement>(null);
  const [dir, setDir] = useState<SwipeDir | null>(null);
  const state = useRef<{ id: number; x: number; y: number; dx: number; active: boolean } | null>(null);
  const swallowClick = useRef(false);

  const reset = () => {
    const el = ref.current;
    if (el) {
      el.style.transition = '';
      el.style.transform = '';
      delete el.dataset.armed;
    }
    window.setTimeout(() => setDir(null), 180);
  };

  const finish = (commit: boolean) => {
    const s = state.current;
    state.current = null;
    if (!s?.active) return;
    swallowClick.current = true;
    window.setTimeout(() => (swallowClick.current = false), 350);
    const chosen: SwipeDir = s.dx > 0 ? 'right' : 'left';
    reset();
    if (commit && Math.abs(s.dx) >= SWIPE_TRIGGER && allowed(chosen)) onSwipe(chosen);
  };

  const handlers = {
    onPointerDown: (e: PointerEvent) => {
      if (e.pointerType === 'mouse' || !e.isPrimary) return;
      state.current = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, active: false };
    },
    onPointerMove: (e: PointerEvent) => {
      const s = state.current;
      const el = ref.current;
      if (!s || s.id !== e.pointerId || !el) return;
      const dx = e.clientX - s.x;
      const dy = e.clientY - s.y;
      if (!s.active) {
        if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) {
          state.current = null; // scrolling
          return;
        }
        if (Math.abs(dx) < 12 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
        s.active = true;
        try {
          el.setPointerCapture(e.pointerId);
        } catch {
          // pointer already gone; the move still works without capture
        }
        el.style.transition = 'none';
      }
      const d: SwipeDir = dx > 0 ? 'right' : 'left';
      s.dx = allowed(d) ? Math.max(-SWIPE_MAX, Math.min(SWIPE_MAX, dx)) : 0;
      el.style.transform = `translateX(${s.dx}px)`;
      const armed = Math.abs(s.dx) >= SWIPE_TRIGGER;
      // A light tap when the swipe locks in, as in the Android app.
      if (armed && el.dataset.armed === undefined) haptic();
      if (armed) el.dataset.armed = '';
      else delete el.dataset.armed;
      setDir((prev) => (prev === d ? prev : d));
    },
    onPointerUp: () => finish(true),
    onPointerCancel: () => finish(false),
    onClickCapture: (e: { preventDefault: () => void; stopPropagation: () => void }) => {
      if (!swallowClick.current) return;
      swallowClick.current = false;
      e.preventDefault();
      e.stopPropagation();
    },
  };
  return { ref, dir, handlers };
}

export function TaskRow({
  task,
  ctx,
  showDate = false,
  showTopic = true,
  action,
}: {
  task: Task;
  ctx: RowContext;
  showDate?: boolean;
  showTopic?: boolean;
  action?: ReactNode;
}) {
  const done = task.status === 'done';
  const overdue = !done && task.due_date !== null && task.due_date < ctx.today;
  const topic = task.topic_id ? ctx.topics.get(task.topic_id) : undefined;
  const stats = ctx.stats.get(task.id);
  const delegated = isDelegatedByMe(task, ctx.me);
  const fromOther = task.assignee_id === ctx.me && task.creator_id !== ctx.me;
  // Open task in a shared topic that nobody has yet: one tap makes it mine (D-098).
  const canTake = !done && task.assignee_id === null && task.access === 'full' && topic?.shared === true;
  const [postponing, setPostponing] = useState(false);
  const [unfolded, setUnfolded] = useState(false);
  const left = leftSwipe(task);
  const checkRef = useRef<HTMLButtonElement>(null);
  const remove = () => deleteWithUndo([task], t('„{title}“ gelöscht', { title: task.title }));
  const swipe = useSwipe(
    (dir) => (dir === 'right' ? void tick(task, checkRef.current) : left === 'delete' ? remove() : setPostponing(true)),
    (dir) => dir === 'right' || left !== null,
  );

  const selection = useSelection();
  const selected = selection.has(task.id);
  const press = useLongPress(() => {
    haptic();
    toggleSelected(task.id);
  });
  // With a selection running, a tap picks; Ctrl/Cmd/Shift-click starts one (D-163).
  const openOrSelect = (e: { ctrlKey: boolean; metaKey: boolean; shiftKey: boolean }) => {
    if (press.fired()) return;
    if (e.ctrlKey || e.metaKey || e.shiftKey || selectedIds().size > 0) toggleSelected(task.id);
    else openTask(task.id);
  };

  const take = () =>
    void updateTask(task.id, { assignee_id: ctx.me }).then(() => showToast(t('„{title}“ übernommen', { title: task.title })));

  return (
    <li className={`task-row${done ? ' is-done' : ''}${selected ? ' is-selected' : ''}`} data-id={task.id}>
      <div className="task-row__main">
        {swipe.dir && (
          <div className={`task-row__swipe task-row__swipe--${swipe.dir}${swipe.dir === 'left' && done ? ' task-row__swipe--delete' : ''}`} aria-hidden>
            {swipe.dir === 'right' ? (
              <span>
                {done ? <RotateCcw size={18} /> : <Check size={18} />} {done ? t('Wieder öffnen') : t('Erledigt')}
              </span>
            ) : done ? (
              <span>
                {t('Löschen')} <Trash2 size={18} />
              </span>
            ) : (
              <span>
                {t('Verschieben')} <CalendarArrowUp size={18} />
              </span>
            )}
          </div>
        )}
        <div className="task-row__inner" ref={swipe.ref} {...swipe.handlers} style={topic ? ({ '--stripe': shownColor(topic.color) } as CSSProperties) : undefined}>
          <button
            className={`check${done ? ' is-checked' : ''}${task.priority === 3 ? ' check--high' : ''}`}
            ref={checkRef}
            onClick={() => void tick(task, checkRef.current)}
            aria-label={done ? t('„{title}“ wieder öffnen', { title: task.title }) : t('„{title}“ erledigen', { title: task.title })}
            aria-pressed={done}
          >
            <span className="check__circle">
              <Check size={14} strokeWidth={3} />
            </span>
          </button>
          <button className="task-row__body" onClick={openOrSelect} {...press.handlers} aria-pressed={selection.size > 0 ? selected : undefined}>
            <span className="task-row__title">{task.title}</span>
            <span className="task-row__meta">
              {task.status === 'in_progress' && <span className="chip chip--progress">{t('In Arbeit')}</span>}
              {(showDate || overdue) && task.due_date && (
                <span className={`meta${overdue ? ' meta--danger' : ''}`}>{formatRelativeDate(task.due_date, ctx.today)}</span>
              )}
              {task.due_time && (
                <span className="meta">
                  <Clock size={13} /> {task.due_time}
                  {task.duration_min ? ` · ${task.duration_min} min` : ''}
                </span>
              )}
              {task.recurrence && (
                <span className="meta" title={describeRecurrence(task.recurrence) ?? undefined} aria-label={describeRecurrence(task.recurrence) ?? undefined}>
                  <Repeat size={13} />
                </span>
              )}
              {showTopic && topic && (
                <span className="meta">
                  <TopicMark topic={topic} size={8} /> {topic.name}
                </span>
              )}
              {task.location && (
                <span className="meta">
                  <MapPin size={13} /> {task.location}
                </span>
              )}
              {(ctx.files.get(task.id) ?? 0) > 0 && (
                <span className="meta" aria-label={t('{n} Anhänge', { n: ctx.files.get(task.id) ?? 0 })}>
                  <Paperclip size={13} /> {ctx.files.get(task.id)}
                </span>
              )}
              {(ctx.comments.get(task.id) ?? 0) > 0 && (
                <span className="meta" aria-label={ctx.comments.get(task.id) === 1 ? t('1 Kommentar') : t('{n} Kommentare', { n: ctx.comments.get(task.id) ?? 0 })}>
                  <MessageSquare size={13} /> {ctx.comments.get(task.id)}
                </span>
              )}
              {task.label_ids.map((id) => {
                const label = ctx.labels.get(id);
                return label ? (
                  <span key={id} className="chip" style={{ '--chip-color': shownColor(label.color) } as CSSProperties}>
                    {label.name}
                  </span>
                ) : null;
              })}
              {task.postpone_count > 0 && !done && (
                <span className={`meta${task.postpone_count >= 3 ? ' meta--warning' : ''}`} title={t('{n}-mal verschoben', { n: task.postpone_count })}>
                  <Redo2 size={13} /> {task.postpone_count}×
                </span>
              )}
              {delegated && (
                <span className="chip chip--info">
                  <UserRoundCheck size={12} /> {t('delegiert an {name}', { name: userName(ctx.users, task.assignee_id) })}
                </span>
              )}
              {fromOther && <span className="chip chip--info">{t('von {name}', { name: userName(ctx.users, task.creator_id) })}</span>}
            </span>
          </button>
          <span className="task-row__end">
            {/* First, so its hidden slot leaves no gap at the right edge. */}
            {!done && <PostponeMenu task={task} className="task-row__postpone" />}
            {stats && stats.total > 0 && (
              <SubtaskToggle task={task} done={stats.done} total={stats.total} open={unfolded} onToggle={() => setUnfolded(!unfolded)} />
            )}
            {task.priority > 0 && (
              <Flag size={16} className={`prio ${PRIORITY_CLASS[task.priority]}`} aria-label={t('Priorität {n}', { n: task.priority })} />
            )}
            {task.assignee_id && task.assignee_id !== ctx.me && (
              <Avatar id={task.assignee_id} name={userName(ctx.users, task.assignee_id)} size={24} photo={ctx.users.get(task.assignee_id)?.avatar} />
            )}
            {canTake && (
              <button className="take-btn" aria-label={t('„{title}“ übernehmen', { title: task.title })} title={t('Übernehmen')} onClick={take}>
                <UserRoundPlus size={15} />
              </button>
            )}
            {action}
          </span>
        </div>
      </div>
      {unfolded && <RowSubtasks parent={task} ctx={ctx} />}
      {postponing && <PostponePopover task={task} anchor={swipe.ref} onClose={() => setPostponing(false)} />}
    </li>
  );
}

const LONG_PRESS_MS = 500;

/** A finger held still on a row for half a second; a swipe or scroll cancels it. */
function useLongPress(onLongPress: () => void) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const firedAt = useRef(0);
  const cancel = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    start.current = null;
  };
  return {
    /** True right after a long press, so the click that follows does nothing. */
    fired: () => Date.now() - firedAt.current < 800,
    handlers: {
      onPointerDown: (e: PointerEvent) => {
        if (e.pointerType === 'mouse' || !e.isPrimary) return;
        start.current = { x: e.clientX, y: e.clientY };
        timer.current = setTimeout(() => {
          timer.current = null;
          firedAt.current = Date.now();
          onLongPress();
        }, LONG_PRESS_MS);
      },
      onPointerMove: (e: PointerEvent) => {
        const s = start.current;
        if (s && Math.hypot(e.clientX - s.x, e.clientY - s.y) > 10) cancel();
      },
      onPointerUp: cancel,
      onPointerCancel: cancel,
      onContextMenu: (e: { preventDefault: () => void }) => {
        if (firedAt.current && Date.now() - firedAt.current < 800) e.preventDefault();
      },
    },
  };
}

/** "1/3" with a chevron: unfolds the subtasks under a row or a Kanban card. */
export function SubtaskToggle({
  task,
  done,
  total,
  open,
  onToggle,
}: {
  task: Task;
  done: number;
  total: number;
  open: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      className={`subtask-toggle${open ? ' is-open' : ''}`}
      aria-expanded={open}
      aria-label={t('Unteraufgaben von „{title}“, {done} von {total} erledigt', { title: task.title, done, total })}
      onClick={onToggle}
    >
      <ListChecks size={14} /> {done}/{total}
      <ChevronDown size={14} className="subtask-toggle__chevron" />
    </button>
  );
}

/** The subtasks of a row, unfolded in place: tick them off without opening the task. */
export function RowSubtasks({ parent, ctx }: { parent: Task; ctx: RowContext }) {
  const subtasks = subtasksOf(ctx.tasks, parent.id);
  return (
    <ul className="row-subtasks" aria-label={t('Unteraufgaben von „{title}“', { title: parent.title })}>
      {subtasks.map((s) => {
        const done = s.status === 'done';
        return (
          <li key={s.id} className={`row-subtask${done ? ' is-done' : ''}`}>
            <button
              className={`check check--sm${done ? ' is-checked' : ''}`}
              onClick={(e) => void tick(s, e.currentTarget)}
              aria-label={done ? t('„{title}“ wieder öffnen', { title: s.title }) : t('„{title}“ erledigen', { title: s.title })}
              aria-pressed={done}
            >
              <span className="check__circle">
                <Check size={12} strokeWidth={3} />
              </span>
            </button>
            <button className="row-subtask__title" onClick={() => openTask(parent.id)}>
              {s.title}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
