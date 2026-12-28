import { useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { CalendarDays, Check, ChevronDown, ChevronRight, Clock, Flag, Folder, Inbox, Plus, X } from 'lucide-react';
import { describeDay, parseQuickAdd, subtaskStats, type QuickPart, type QuickPartKind, type Task, type TaskFields, t } from '@family-tasks/shared';
import { createTask } from '../lib/actions.ts';
import { useAttachmentCounts, useCommentCounts, useMaps, useSession, useTasks, useToday, useActiveTopics } from '../lib/hooks.ts';
import { priorityLabels, shownColor } from '../lib/format.ts';
import { showToast } from '../lib/ui-state.ts';
import { Popover } from './Popover.tsx';
import { SameTaskHint, useSameTasks } from './SameTask.tsx';
import { TaskRow, type RowContext } from './TaskRow.tsx';
import { TopicMark } from './TopicIcon.tsx';
import { useListMotion } from '../lib/list-motion.ts';

export function useRowContext(): RowContext {
  const session = useSession();
  const tasks = useTasks();
  const maps = useMaps();
  const today = useToday();
  const stats = useMemo(() => subtaskStats(tasks), [tasks]);
  const files = useAttachmentCounts();
  const comments = useCommentCounts();
  return { me: session?.user.id ?? '', today, tasks, stats, files, comments, ...maps };
}

/** `ul.task-list` whose rows glide when tasks come and go (D-171). */
export function MotionList({ children }: { children: ReactNode }) {
  const ref = useListMotion<HTMLUListElement>();
  return (
    <ul className="task-list" ref={ref}>
      {children}
    </ul>
  );
}

export function TaskSection({
  title,
  subtitle,
  tasks,
  ctx,
  empty,
  tone,
  showDate,
  showTopic,
  collapsible = false,
}: {
  title: string;
  subtitle?: string;
  tasks: Task[];
  ctx: RowContext;
  empty?: ReactNode;
  tone?: 'danger';
  showDate?: boolean;
  showTopic?: boolean;
  collapsible?: boolean;
}) {
  const [open, setOpen] = useState(!collapsible);
  const openCount = tasks.filter((t) => t.status !== 'done').length;
  const heading = (
    <>
      <span className={`section__title${tone === 'danger' ? ' section__title--danger' : ''}`}>{title}</span>
      {subtitle && <span className="section__subtitle">{subtitle}</span>}
      <span className="section__count">{collapsible ? tasks.length : openCount || ''}</span>
    </>
  );
  return (
    <section className="section">
      <h2 className="section__header">
        {collapsible ? (
          <button className="section__toggle" onClick={() => setOpen(!open)} aria-expanded={open}>
            {open ? <ChevronDown size={18} /> : <ChevronRight size={18} />}
            {heading}
          </button>
        ) : (
          heading
        )}
      </h2>
      {open && (
        // The list stays mounted when it runs empty, so the last task can glide out too.
        <MotionList>
          {tasks.map((t) => (
            <TaskRow key={t.id} task={t} ctx={ctx} showDate={showDate} showTopic={showTopic} />
          ))}
        </MotionList>
      )}
      {open && tasks.length === 0 && empty && <p className="empty">{empty}</p>}
    </section>
  );
}

export interface QuickTarget {
  key: string;
  label: string;
  fields: TaskFields;
  /** Shown after creating, when the new task lands outside the current view. */
  toast?: string;
}

/** Keeps the focus (and on phones the keyboard) in the text field when a button is tapped. */
const keepFocus = (e: { preventDefault: () => void }) => e.preventDefault();

/**
 * Quick capture pinned to the bottom (concept: "Schnell-Erfassung am unteren Rand"). On phones
 * it shows only the text field and the chosen target until it is focused; the targets and the
 * button appear while typing, and the bottom navigation steps aside for the keyboard.
 * With `topicPicker` a chip chooses the topic ("Projekt", D-099) of the new task (D-098).
 */
export function QuickAdd({
  targets,
  placeholder = t('Neue Aufgabe …'),
  topicPicker = false,
  onAdd,
  suggest,
}: {
  targets: QuickTarget[];
  placeholder?: string;
  topicPicker?: boolean;
  /** Adds the text itself instead of creating a task (a shopping list merges items, D-157). */
  onAdd?: (title: string) => Promise<void>;
  /** What to offer for the text typed so far, and the item it already stands for (D-210). */
  suggest?: (text: string) => { items: string[]; open: string | null };
}) {
  const [title, setTitle] = useState('');
  const [targetKey, setTargetKey] = useState(targets[0]?.key ?? '');
  const [topicId, setTopicId] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [ignore, setIgnore] = useState<ReadonlySet<QuickPartKind>>(new Set());
  const input = useRef<HTMLInputElement>(null);
  const topicChip = useRef<HTMLButtonElement>(null);
  const topics = useActiveTopics();
  const today = useToday();
  const offers = suggest && title.trim() ? suggest(title) : null;
  const target = targets.find((t) => t.key === targetKey) ?? targets[0];
  // Date, time, priority and "#project" in the text (D-162); not for shopping items.
  const parsed = useMemo(
    () => (onAdd ? null : parseQuickAdd(title, today, topics, ignore)),
    [onAdd, title, today, topics, ignore],
  );
  const topic = topics.find((t) => t.id === (parsed?.topic_id ?? topicId));
  const same = useSameTasks(parsed?.title ?? '', !onAdd);

  const change = (value: string) => {
    setTitle(value);
    if (!value.trim()) setIgnore(new Set());
  };
  const submit = async () => {
    const text = title.trim();
    if (!text || same.stop()) return;
    same.reset();
    setTitle('');
    setIgnore(new Set());
    if (onAdd) return onAdd(text);
    const fields: TaskFields & { title: string } = { ...target?.fields, ...(topic ? { topic_id: topic.id } : {}), title: parsed?.title || text };
    if (parsed?.due_date) {
      fields.due_date = parsed.due_date;
      fields.due_time = parsed.due_time;
    }
    if (parsed?.priority) fields.priority = parsed.priority;
    await createTask(fields);
    const when = parsed?.due_date && [describeDay(parsed.due_date, today), parsed.due_time].filter(Boolean).join(' ');
    const notes = [topic && t('in „{name}“', { name: topic.name }), when ? t('für {when}', { when }) : target?.toast].filter(Boolean);
    if (notes.length) showToast(t('Angelegt {where}', { where: notes.join(', ') }));
  };
  const chooseTopic = (id: string | null) => {
    setTopicId(id);
    setPicking(false);
    input.current?.focus();
  };
  const dropPart = (kind: QuickPartKind) => {
    setIgnore(new Set([...ignore, kind]));
    input.current?.focus();
  };
  const summary = [targets.length > 1 && !parsed?.due_date ? target?.label : null, topic?.name].filter(Boolean).join(' · ');

  // A chosen project stays chosen; the whole bar takes its colour so a task doesn't land there by mistake.
  return (
    <form
      className={`quick-add${topic ? ' quick-add--topic' : ''}`}
      style={topic ? ({ '--qa-color': shownColor(topic.color) } as CSSProperties) : undefined}
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <div className="quick-add__row">
        <Plus size={20} className="quick-add__icon" aria-hidden />
        <input
          ref={input}
          className="quick-add__input"
          data-unsaved={title ? true : undefined}
          value={title}
          onChange={(e) => change(e.target.value)}
          placeholder={topic ? t('Neu in „{name}“ …', { name: topic.name }) : placeholder}
          aria-label={t('Neue Aufgabe')}
          maxLength={500}
          enterKeyHint="done"
        />
        {summary && (
          <span className="quick-add__target" aria-hidden>
            {summary}
          </span>
        )}
        <button className="btn btn--primary quick-add__submit" type="submit" disabled={!title.trim()} onMouseDown={keepFocus}>
          {same.asked ? t('Trotzdem anlegen') : t('Anlegen')}
        </button>
        <button
          type="button"
          className="icon-btn quick-add__close"
          aria-label={t('Erfassen beenden')}
          title={t('Erfassen beenden')}
          onMouseDown={keepFocus}
          onClick={() => input.current?.blur()}
        >
          <X size={20} />
        </button>
      </div>
      <SameTaskHint same={same} onOpen={() => change('')} />
      {offers && (offers.open || offers.items.length > 0) && (
        <div className="quick-add__suggest">
          {offers.open && (
            <span className="hint" role="status">
              {t('Steht schon auf der Liste: „{title}“', { title: offers.open })}
            </span>
          )}
          {offers.items.map((item) => (
            <button
              key={item}
              type="button"
              className="chip chip--select"
              aria-label={t('„{title}“ auf die Liste setzen', { title: item })}
              onMouseDown={keepFocus}
              onClick={() => {
                setTitle('');
                input.current?.focus();
                void onAdd?.(item);
              }}
            >
              {item}
            </button>
          ))}
        </div>
      )}
      {parsed && parsed.parts.length > 0 && (
        <div className="quick-add__parsed" aria-live="polite">
          {/* One chip per kind: "um 8 abends" is two parts but one time (D-186). */}
          {parsed.parts.filter((p, i, all) => all.findIndex((q) => q.kind === p.kind) === i).map((part) => (
            <span key={part.kind} className={`quick-add__part quick-add__part--${part.kind}`}>
              <PartIcon kind={part.kind} />
              <span>{partLabel(part, parsed, today, topics)}</span>
              <button
                type="button"
                className="quick-add__part-drop"
                aria-label={t('„{text}“ als Text behalten', { text: part.text })}
                title={t('„{text}“ als Text behalten', { text: part.text })}
                onMouseDown={keepFocus}
                onClick={() => dropPart(part.kind)}
              >
                <X size={12} />
              </button>
            </span>
          ))}
        </div>
      )}
      {(targets.length > 1 || topicPicker) && (
        <div className="quick-add__targets">
          {topicPicker && topics.length > 0 && (
            <button
              ref={topicChip}
              type="button"
              className={`chip chip--select${topic ? ' is-active' : ''}`}
              style={topic ? ({ '--chip-color': shownColor(topic.color) } as CSSProperties) : undefined}
              aria-haspopup="menu"
              aria-expanded={picking}
              onClick={() => setPicking(!picking)}
            >
              {topic ? <TopicMark topic={topic} size={8} /> : <Folder size={13} />}
              {topic ? topic.name : t('Projekt')}
            </button>
          )}
          {targets.length > 1 && (
            <span className="quick-add__dates" role="radiogroup" aria-label={t('Datum')}>
              {targets.map((option) => (
                <button
                  key={option.key}
                  type="button"
                  role="radio"
                  aria-checked={option.key === target?.key}
                  disabled={!!parsed?.due_date}
                  className={`chip chip--select${option.key === target?.key && !parsed?.due_date ? ' is-active' : ''}`}
                  onMouseDown={keepFocus}
                  onClick={() => setTargetKey(option.key)}
                >
                  {option.label}
                </button>
              ))}
            </span>
          )}
        </div>
      )}
      {picking && (
        <Popover anchor={topicChip} onClose={() => setPicking(false)} title={t('Projekt für neue Aufgaben')}>
          {topics.map((t) => (
            <button key={t.id} role="menuitem" className="popover__item popover__item--start" onClick={() => chooseTopic(t.id)}>
              <TopicMark topic={t} /> <span className="popover__label">{t.name}</span>
              {t.id === topicId && <Check size={16} />}
            </button>
          ))}
          <button role="menuitem" className="popover__item popover__item--start popover__item--muted" onClick={() => chooseTopic(null)}>
            <Inbox size={16} /> <span className="popover__label">{t('Ohne Projekt (Inbox)')}</span>
            {topicId === null && <Check size={16} />}
          </button>
        </Popover>
      )}
    </form>
  );
}

function PartIcon({ kind }: { kind: QuickPartKind }) {
  if (kind === 'date') return <CalendarDays size={13} aria-hidden />;
  if (kind === 'time') return <Clock size={13} aria-hidden />;
  if (kind === 'priority') return <Flag size={13} aria-hidden />;
  return <Folder size={13} aria-hidden />;
}

function partLabel(
  part: QuickPart,
  parsed: { due_date: string | null; due_time: string | null; priority: number | null; topic_id: string | null },
  today: string,
  topics: readonly { id: string; name: string }[],
): string {
  if (part.kind === 'date') return describeDay(parsed.due_date!, today);
  if (part.kind === 'time') return parsed.due_time!;
  if (part.kind === 'priority') return priorityLabels()[parsed.priority!]!;
  return topics.find((t) => t.id === parsed.topic_id)?.name ?? part.text;
}
