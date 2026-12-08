import { useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Check, ChevronDown, ChevronRight, Folder, Inbox, Plus, X } from 'lucide-react';
import { subtaskStats, type Task, type TaskFields, t } from '@family-tasks/shared';
import { createTask } from '../lib/actions.ts';
import { useAttachmentCounts, useCommentCounts, useMaps, useSession, useTasks, useToday, useTopics } from '../lib/hooks.ts';
import { showToast } from '../lib/ui-state.ts';
import { ColorDot } from './common.tsx';
import { Popover } from './Popover.tsx';
import { TaskRow, type RowContext } from './TaskRow.tsx';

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
      {open &&
        (tasks.length > 0 ? (
          <ul className="task-list">
            {tasks.map((t) => (
              <TaskRow key={t.id} task={t} ctx={ctx} showDate={showDate} showTopic={showTopic} />
            ))}
          </ul>
        ) : (
          empty && <p className="empty">{empty}</p>
        ))}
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
}: {
  targets: QuickTarget[];
  placeholder?: string;
  topicPicker?: boolean;
  /** Adds the text itself instead of creating a task (a shopping list merges items, D-157). */
  onAdd?: (title: string) => Promise<void>;
}) {
  const [title, setTitle] = useState('');
  const [targetKey, setTargetKey] = useState(targets[0]?.key ?? '');
  const [topicId, setTopicId] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const topicChip = useRef<HTMLButtonElement>(null);
  const topics = useTopics();
  const target = targets.find((t) => t.key === targetKey) ?? targets[0];
  const topic = topicId ? topics.find((t) => t.id === topicId) : undefined;

  const submit = async () => {
    const text = title.trim();
    if (!text) return;
    setTitle('');
    if (onAdd) return onAdd(text);
    await createTask({ ...target?.fields, ...(topic ? { topic_id: topic.id } : {}), title: text });
    const notes = [topic && t('in „{name}“', { name: topic.name }), target?.toast].filter(Boolean);
    if (notes.length) showToast(t('Angelegt {where}', { where: notes.join(', ') }));
  };
  const chooseTopic = (id: string | null) => {
    setTopicId(id);
    setPicking(false);
    input.current?.focus();
  };
  const summary = [targets.length > 1 ? target?.label : null, topic?.name].filter(Boolean).join(' · ');

  // A chosen project stays chosen; the whole bar takes its colour so a task doesn't land there by mistake.
  return (
    <form
      className={`quick-add${topic ? ' quick-add--topic' : ''}`}
      style={topic ? ({ '--qa-color': topic.color } as CSSProperties) : undefined}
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
          value={title}
          onChange={(e) => setTitle(e.target.value)}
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
          {t('Anlegen')}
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
      {(targets.length > 1 || topicPicker) && (
        <div className="quick-add__targets">
          {topicPicker && topics.length > 0 && (
            <button
              ref={topicChip}
              type="button"
              className={`chip chip--select${topic ? ' is-active' : ''}`}
              style={topic ? ({ '--chip-color': topic.color } as CSSProperties) : undefined}
              aria-haspopup="menu"
              aria-expanded={picking}
              onClick={() => setPicking(!picking)}
            >
              {topic ? <ColorDot color={topic.color} size={8} /> : <Folder size={13} />}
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
                  className={`chip chip--select${option.key === target?.key ? ' is-active' : ''}`}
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
              <ColorDot color={t.color} /> <span className="popover__label">{t.name}</span>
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
