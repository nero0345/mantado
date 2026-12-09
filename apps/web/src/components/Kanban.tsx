// Kanban for one topic: a column per status (Offen, In Arbeit, Erledigt). Dragging a card to
// another column changes its status, dragging it within Offen or In Arbeit changes its position
// (D-071). The card menu does the same without dragging (touch, keyboard, screen readers).
// One tap does the common steps (D-103): the check box means "erledigt" as in every list,
// "Starten" moves an open card to In Arbeit.
import { useRef, useState, type CSSProperties, type DragEvent } from 'react';
import { Check, Clock, Flag, MessageSquare, MoreVertical, Paperclip, Play } from 'lucide-react';
import { kanbanMove, TASK_STATUSES, type KanbanBoard, type Task, type TaskStatus, t } from '@family-tasks/shared';
import { moveCard } from '../lib/actions.ts';
import { statusLabel, formatRelativeDate, userName, shownColor } from '../lib/format.ts';
import { openTask, showToast } from '../lib/ui-state.ts';
import { Avatar } from './common.tsx';
import { Popover } from './Popover.tsx';
import { RowSubtasks, SubtaskToggle, type RowContext } from './TaskRow.tsx';

const DRAG_TYPE = 'application/x-mantado-task';
/** Done cards pile up; older ones are behind a button. */
const DONE_VISIBLE = 20;

function move(board: KanbanBoard, task: Task, status: TaskStatus, index: number) {
  const change = kanbanMove(board, task, status, index);
  if (!change) return;
  void moveCard(task, change).then(() => {
    if (change.status) showToast(`„${task.title}“ → ${statusLabel(status)}`);
  });
}

interface Drop {
  status: TaskStatus;
  /** Insertion index without the dragged card. */
  index: number;
}

/** Position under the pointer: before the first card whose middle is below it. */
function dropIndex(list: HTMLElement | null, y: number, draggedId: string): number {
  if (!list) return 0;
  let index = 0;
  for (const el of Array.from(list.querySelectorAll<HTMLElement>('[data-card-id]'))) {
    if (el.dataset.cardId === draggedId) continue;
    const r = el.getBoundingClientRect();
    if (y < r.top + r.height / 2) return index;
    index++;
  }
  return index;
}

export function Kanban({ board, ctx }: { board: KanbanBoard; ctx: RowContext }) {
  const [dragging, setDragging] = useState<Task | null>(null);
  const [drop, setDrop] = useState<Drop | null>(null);
  const [showAllDone, setShowAllDone] = useState(false);
  const lists = useRef<Partial<Record<TaskStatus, HTMLUListElement | null>>>({});
  // Phones show one column at a time; the tabs above say which one and jump between them.
  const scroller = useRef<HTMLDivElement>(null);
  const [visibleCol, setVisibleCol] = useState(0);
  const columns = () => Array.from(scroller.current?.children ?? []) as HTMLElement[];
  const onScroll = () => {
    const left = scroller.current?.getBoundingClientRect().left ?? 0;
    const offsets = columns().map((col) => Math.abs(col.getBoundingClientRect().left - left));
    const nearest = offsets.indexOf(Math.min(...offsets));
    if (nearest >= 0 && nearest !== visibleCol) setVisibleCol(nearest);
  };
  const showCol = (i: number) => columns()[i]?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'start' });

  const end = () => {
    setDragging(null);
    setDrop(null);
  };

  const onDrop = (status: TaskStatus) => (e: DragEvent) => {
    e.preventDefault();
    const id = e.dataTransfer.getData(DRAG_TYPE) || dragging?.id;
    const task = [...board.open, ...board.in_progress, ...board.done].find((t) => t.id === id);
    if (task) move(board, task, status, dropIndex(lists.current[status] ?? null, e.clientY, task.id));
    end();
  };

  return (
    <>
      <div className="kanban-tabs" aria-label={t('Spalten')}>
        {TASK_STATUSES.map((status, i) => (
          <button
            key={status}
            type="button"
            className={`kanban-tabs__tab${i === visibleCol ? ' is-active' : ''}`}
            aria-current={i === visibleCol ? 'true' : undefined}
            onClick={() => showCol(i)}
          >
            {statusLabel(status)} <span className="kanban-tabs__count">{board[status].length}</span>
          </button>
        ))}
      </div>
      <div className="kanban" aria-label="Kanban" ref={scroller} onScroll={onScroll}>
        {TASK_STATUSES.map((status) => {
          const cards = board[status];
          const visible = status === 'done' && !showAllDone ? cards.slice(0, DONE_VISIBLE) : cards;
          const target = drop?.status === status && dragging ? drop : null;
          const accepts = target !== null && kanbanMove(board, dragging!, status, target.index) !== null;
          // Done is sorted by time: the marker only shows where the order is manual.
          const marker = accepts && status !== 'done' ? target.index : -1;
          let position = 0;
          return (
            <section
              key={status}
              className={`kanban__col kanban__col--${status}${accepts ? ' is-over' : ''}`}
              aria-label={statusLabel(status)}
              onDragOver={(e) => {
                if (!dragging) return;
                const index = dropIndex(lists.current[status] ?? null, e.clientY, dragging.id);
                if (kanbanMove(board, dragging, status, index) === null) {
                  if (drop?.status === status) setDrop(null);
                  return;
                }
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
                if (drop?.status !== status || drop.index !== index) setDrop({ status, index });
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null) && drop?.status === status) setDrop(null);
              }}
              onDrop={onDrop(status)}
            >
              <h2 className="kanban__head">
                <span>{statusLabel(status)}</span>
                <span className="section__count">{cards.length}</span>
              </h2>
              <ul className="kanban__cards" ref={(el) => void (lists.current[status] = el)}>
                {visible.map((t, i) => {
                  const isDragged = dragging?.id === t.id;
                  const showMarker = !isDragged && position === marker;
                  if (!isDragged) position++;
                  return (
                    <Card
                      key={t.id}
                      task={t}
                      ctx={ctx}
                      board={board}
                      index={i}
                      markerBefore={showMarker}
                      dragging={isDragged}
                      onDragStart={() => setDragging(t)}
                      onDragEnd={end}
                    />
                  );
                })}
                {marker >= 0 && marker === position && <li className="kanban__marker" aria-hidden />}
              </ul>
              {cards.length === 0 && <p className="kanban__empty">{dragging ? t('Hierher ziehen') : t('Keine Karten')}</p>}
              {status === 'done' && cards.length > DONE_VISIBLE && (
                <button className="btn btn--secondary btn--sm" onClick={() => setShowAllDone(!showAllDone)}>
                  {showAllDone ? t('Weniger anzeigen') : t('{n} ältere anzeigen', { n: cards.length - DONE_VISIBLE })}
                </button>
              )}
            </section>
          );
        })}
      </div>
    </>
  );
}

function Card({
  task,
  ctx,
  board,
  index,
  markerBefore,
  dragging,
  onDragStart,
  onDragEnd,
}: {
  task: Task;
  ctx: RowContext;
  board: KanbanBoard;
  index: number;
  markerBefore: boolean;
  dragging: boolean;
  onDragStart: () => void;
  onDragEnd: () => void;
}) {
  const done = task.status === 'done';
  const overdue = !done && task.due_date !== null && task.due_date < ctx.today;
  const stats = ctx.stats.get(task.id);
  const files = ctx.files.get(task.id) ?? 0;
  const comments = ctx.comments.get(task.id) ?? 0;
  const [unfolded, setUnfolded] = useState(false);
  return (
    <>
      {markerBefore && <li className="kanban__marker" aria-hidden />}
      <li
        className={`kanban-card${dragging ? ' is-dragging' : ''}${done ? ' is-done' : ''}`}
        data-card-id={task.id}
        draggable
        onDragStart={(e) => {
          e.dataTransfer.setData(DRAG_TYPE, task.id);
          e.dataTransfer.effectAllowed = 'move';
          onDragStart();
        }}
        onDragEnd={onDragEnd}
      >
        <button
          className={`check kanban-card__check${done ? ' is-checked' : ''}${task.priority === 3 ? ' check--high' : ''}`}
          onClick={() => move(board, task, done ? 'open' : 'done', board[done ? 'open' : 'done'].length)}
          aria-label={done ? t('„{title}“ wieder öffnen', { title: task.title }) : t('„{title}“ erledigen', { title: task.title })}
          aria-pressed={done}
        >
          <span className="check__circle">{done && <Check size={14} strokeWidth={3} />}</span>
        </button>
        <button className="kanban-card__body" onClick={() => openTask(task.id)}>
          <span className="kanban-card__title">{task.title}</span>
          <span className="task-row__meta">
            {task.due_date && (
              <span className={`meta${overdue ? ' meta--danger' : ''}`}>{formatRelativeDate(task.due_date, ctx.today)}</span>
            )}
            {task.due_time && (
              <span className="meta">
                <Clock size={13} /> {task.due_time}
              </span>
            )}
            {files > 0 && (
              <span className="meta" aria-label={t('{n} Anhänge', { n: files })}>
                <Paperclip size={13} /> {files}
              </span>
            )}
            {comments > 0 && (
              <span className="meta" aria-label={comments === 1 ? t('1 Kommentar') : t('{n} Kommentare', { n: comments })}>
                <MessageSquare size={13} /> {comments}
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
          </span>
        </button>
        <span className="kanban-card__end">
          {stats && stats.total > 0 && (
            <SubtaskToggle task={task} done={stats.done} total={stats.total} open={unfolded} onToggle={() => setUnfolded(!unfolded)} />
          )}
          {task.priority > 0 && <Flag size={16} className={`prio prio--${['', 'low', 'medium', 'high'][task.priority]}`} aria-label={t('Priorität {n}', { n: task.priority })} />}
          {task.assignee_id && <Avatar id={task.assignee_id} name={userName(ctx.users, task.assignee_id)} size={22} photo={ctx.users.get(task.assignee_id)?.avatar} />}
          {task.status === 'open' && (
            <button
              type="button"
              className="icon-btn icon-btn--sm kanban-card__start"
              onClick={() => move(board, task, 'in_progress', board.in_progress.length)}
              aria-label={t('„{title}“ starten (In Arbeit)', { title: task.title })}
              title={t('Starten: nach „In Arbeit“')}
            >
              <Play size={16} />
            </button>
          )}
          <CardMenu task={task} board={board} index={index} />
        </span>
        {unfolded && <RowSubtasks parent={task} ctx={ctx} />}
      </li>
    </>
  );
}

function CardMenu({ task, board, index }: { task: Task; board: KanbanBoard; index: number }) {
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLButtonElement>(null);
  const column = board[task.status];
  const items: { label: string; run: () => void }[] = [];
  if (task.status !== 'done') {
    if (index > 0) {
      items.push({ label: t('Ganz nach oben'), run: () => move(board, task, task.status, 0) });
      items.push({ label: t('Eins nach oben'), run: () => move(board, task, task.status, index - 1) });
    }
    if (index < column.length - 1) {
      items.push({ label: t('Eins nach unten'), run: () => move(board, task, task.status, index + 1) });
      items.push({ label: t('Ganz nach unten'), run: () => move(board, task, task.status, column.length) });
    }
  }
  for (const s of TASK_STATUSES.filter((s) => s !== task.status)) {
    // Into another column: at the end of its manual order.
    items.push({ label: t('Nach „{status}“', { status: statusLabel(s) }), run: () => move(board, task, s, board[s].length) });
  }
  return (
    <>
      <button
        ref={anchor}
        className="icon-btn icon-btn--sm"
        aria-label={t('„{title}“ verschieben', { title: task.title })}
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => setOpen(!open)}
      >
        <MoreVertical size={18} />
      </button>
      {open && (
        <Popover anchor={anchor} onClose={() => setOpen(false)} title={t('Karte verschieben')} subtitle={task.title}>
          {items.map((item) => (
            <button
              key={item.label}
              role="menuitem"
              className="popover__item"
              onClick={() => {
                setOpen(false);
                item.run();
              }}
            >
              {item.label}
            </button>
          ))}
        </Popover>
      )}
    </>
  );
}
