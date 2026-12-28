// Ctrl+K (D-161): one field to jump to a page, a project or a task, or to create a task.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'wouter';
import { CalendarDays, ChartColumn, CircleHelp, Folder, Keyboard, LayoutTemplate, ListTodo, Plus, Search, Settings, Sun, SquareCheck, Trash2 } from 'lucide-react';
import { DEFAULT_TASK_SEARCH, openTitles, sameOpenTasks, searchTasks, t } from '@family-tasks/shared';
import { useActiveTasks, useActiveTopics, useSearchComments, useSession, useToday } from '../lib/hooks.ts';
import { openTask } from '../lib/ui-state.ts';
import { createTask } from '../lib/actions.ts';
import { showToast } from '../lib/ui-state.ts';
import { moveActive, paletteItems, type PaletteItem } from '../lib/palette.ts';
import { TopicMark } from './TopicIcon.tsx';

const PAGE_ICONS: Record<string, typeof Sun> = {
  start: Sun,
  tasks: ListTodo,
  calendar: CalendarDays,
  topics: Folder,
  templates: LayoutTemplate,
  review: ChartColumn,
  trash: Trash2,
  settings: Settings,
  help: CircleHelp,
  keys: Keyboard,
};

export function CommandPalette({ onClose, onShortcuts }: { onClose: () => void; onShortcuts: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const [, navigate] = useLocation();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const tasks = useActiveTasks();
  const topics = useActiveTopics();
  const comments = useSearchComments(query.trim() !== '');
  const today = useToday();
  const me = useSession()?.user.id ?? '';

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  const typing = query.trim() !== '';
  const open = useMemo(() => (typing ? openTitles(tasks, topics) : []), [typing, tasks, topics]);
  const items = useMemo(() => {
    const pages = [
      { kind: 'page' as const, id: 'start', label: t('Start'), href: '/' },
      { kind: 'page' as const, id: 'tasks', label: t('Aufgaben'), href: '/tasks' },
      { kind: 'page' as const, id: 'calendar', label: t('Kalender'), href: '/calendar' },
      { kind: 'page' as const, id: 'topics', label: t('Projekte'), href: '/topics' },
      { kind: 'page' as const, id: 'templates', label: t('Vorlagen'), href: '/templates' },
      { kind: 'page' as const, id: 'review', label: t('Wochenrückblick'), href: '/review' },
      { kind: 'page' as const, id: 'trash', label: t('Zuletzt gelöscht'), href: '/trash' },
      { kind: 'page' as const, id: 'settings', label: t('Einstellungen'), href: '/settings' },
      { kind: 'page' as const, id: 'help', label: t('Hilfe'), href: '/help' },
      { kind: 'page' as const, id: 'keys', label: t('Tastenkürzel'), href: '' },
    ];
    const topicItems = topics.map((topic) => ({ kind: 'topic' as const, id: topic.id, label: topic.name, href: `/topics/${topic.id}`, color: topic.color, icon: topic.icon }));
    const topicName = new Map(topics.map((topic) => [topic.id, topic.name]));
    const found = query.trim()
      ? searchTasks(tasks, { ...DEFAULT_TASK_SEARCH, preset: 'all', text: query }, new Set(topicName.keys()), me, today, comments)
      : { open: [], done: [] };
    // Tasks that mean the same come first, so Enter opens the one that exists instead of adding another (D-220).
    const same = query.trim() ? sameOpenTasks(query, open) : [];
    const taskItems = [...new Set([...same, ...found.open, ...found.done])].map((task) => ({
      kind: 'task' as const,
      id: task.id,
      label: task.title,
      hint: task.topic_id ? (topicName.get(task.topic_id) ?? null) : t('Inbox'),
      done: task.status === 'done',
    }));
    return paletteItems(query, pages, topicItems, taskItems, (title) => t('Neue Aufgabe „{title}“', { title }));
  }, [query, tasks, open, topics, comments, me, today]);

  useEffect(() => setActive(0), [query]);
  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const run = (item: PaletteItem | undefined) => {
    if (!item) return;
    onClose();
    switch (item.kind) {
      case 'page':
        if (item.id === 'keys') onShortcuts();
        else navigate(item.href);
        break;
      case 'topic':
        navigate(item.href);
        break;
      case 'task':
        openTask(item.id);
        break;
      case 'create':
        void createTask({ title: item.title }).then((task) => {
          showToast(t('In der Inbox: „{title}“', { title: task.title }));
          openTask(task.id);
        });
        break;
    }
  };

  return (
    <dialog
      ref={ref}
      className="palette"
      aria-label={t('Befehle und Suche')}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      <div className="palette__field">
        <Search size={18} aria-hidden />
        <input
          className="palette__input"
          autoFocus
          value={query}
          placeholder={t('Seite, Projekt oder Aufgabe suchen …')}
          aria-label={t('Befehle und Suche')}
          role="combobox"
          aria-expanded
          aria-controls="palette-list"
          aria-activedescendant={items[active] ? `palette-${items[active].kind}-${items[active].id}` : undefined}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault();
              setActive((i) => moveActive(i, e.key === 'ArrowDown' ? 1 : -1, items.length));
            } else if (e.key === 'Enter') {
              e.preventDefault();
              run(items[active]);
            }
          }}
        />
        <kbd className="kbd">Esc</kbd>
      </div>
      <ul className="palette__list" id="palette-list" role="listbox" ref={list}>
        {items.map((item, i) => {
          const Icon = item.kind === 'page' ? (PAGE_ICONS[item.id] ?? Sun) : item.kind === 'task' ? SquareCheck : Plus;
          return (
            <li
              key={`${item.kind}-${item.id}`}
              id={`palette-${item.kind}-${item.id}`}
              role="option"
              aria-selected={i === active}
              className={`palette__item${i === active ? ' is-active' : ''}${item.kind === 'task' && item.done ? ' is-done' : ''}`}
              onMouseMove={() => setActive(i)}
              onClick={() => run(item)}
            >
              {item.kind === 'topic' ? <TopicMark topic={item} /> : <Icon size={16} aria-hidden />}
              <span className="palette__label">{item.label}</span>
              {item.kind === 'task' && item.hint && <span className="palette__hint">{item.hint}</span>}
              {item.kind === 'topic' && <span className="palette__hint">{t('Projekt')}</span>}
            </li>
          );
        })}
        {items.length === 0 && <li className="palette__empty">{t('Nichts gefunden.')}</li>}
      </ul>
    </dialog>
  );
}
