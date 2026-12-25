// "Aufgaben" (D-100): every task you can see, with a search field, quick filters and finer
// filters. It opens on the quick filter "Inbox": open tasks without project and without date.
import { useMemo, useState } from 'react';
import { Link } from 'wouter';
import { ChevronRight, FolderInput, Search, SlidersHorizontal, Trash2, Users, X } from 'lucide-react';
import { DEFAULT_TASK_SEARCH, activeFilterCount, addDays, countInbox, searchTasks, type DueFilter, type Task, type TaskPreset, type TaskSearch, t, N_ } from '@family-tasks/shared';
import { Dialog } from '../components/common.tsx';
import { MotionList, QuickAdd, useRowContext } from '../components/TaskList.tsx';
import { TaskRow, type RowContext } from '../components/TaskRow.tsx';
import { updateTask } from '../lib/actions.ts';
import { formatShortDate, userName } from '../lib/format.ts';
import { useActiveTasks, useActiveTopics, useSearchComments } from '../lib/hooks.ts';
import { WaveHeader } from '../components/PageHeader.tsx';
import { TopicMark } from '../components/TopicIcon.tsx';

const PRESETS: { value: TaskPreset; label: string }[] = [
  { value: 'inbox', label: N_('Inbox') },
  { value: 'all', label: N_('Alle') },
  { value: 'overdue', label: N_('Überfällig') },
  { value: 'mine', label: N_('Mir zugewiesen') },
  { value: 'in_progress', label: N_('In Arbeit') },
  { value: 'done', label: N_('Erledigt') },
];

const PRESET_HINT: Record<TaskPreset, string> = {
  inbox: N_('Offene Aufgaben ohne Projekt und ohne Datum. Einsortieren mit dem Ordner-Symbol.'),
  all: N_('Alles, was du sehen darfst, nach Datum. Erledigtes steht darunter.'),
  overdue: N_('Offene Aufgaben, deren Datum vorbei ist.'),
  mine: N_('Offene Aufgaben, die dir zugewiesen sind.'),
  in_progress: N_('Aufgaben mit dem Status „In Arbeit“.'),
  done: N_('Erledigte Aufgaben, die zuletzt erledigten oben.'),
};

const EMPTY: Record<TaskPreset, string> = {
  inbox: N_('Die Inbox ist leer. Neue Gedanken einfach unten eintippen.'),
  all: N_('Keine Aufgaben gefunden.'),
  overdue: N_('Nichts überfällig.'),
  mine: N_('Dir ist gerade nichts zugewiesen.'),
  in_progress: N_('Nichts in Arbeit.'),
  done: N_('Noch nichts erledigt.'),
};

const DUE_LABELS: Record<DueFilter, string> = {
  any: N_('Egal'),
  none: N_('Ohne Datum'),
  today: N_('Heute'),
  next7: N_('Nächste 7 Tage'),
  range: N_('Zeitraum'),
};

/** Done tasks pile up over the years; older ones are behind a button. */
const DONE_STEP = 30;

export function TasksPage() {
  const ctx = useRowContext();
  const tasks = useActiveTasks();
  const topics = useActiveTopics();
  const visible = useMemo(() => new Set(topics.map((t) => t.id)), [topics]);
  const [search, setSearch] = useState<TaskSearch>(DEFAULT_TASK_SEARCH);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [moving, setMoving] = useState<Task | null>(null);
  const [doneLimit, setDoneLimit] = useState(DONE_STEP);
  const comments = useSearchComments(search.text.trim() !== '');
  const result = useMemo(() => searchTasks(tasks, search, visible, ctx.me, ctx.today, comments), [tasks, search, visible, ctx.me, ctx.today, comments]);
  const inboxCount = useMemo(() => countInbox(tasks, visible, ctx.me), [tasks, visible, ctx.me]);
  const filterCount = activeFilterCount(search);

  const update = (patch: Partial<TaskSearch>) => setSearch((s) => ({ ...s, ...patch }));
  const setText = (text: string) =>
    // Searching only the Inbox would miss most tasks, so a new search looks everywhere.
    setSearch((s) => ({ ...s, text, preset: s.text === '' && text !== '' && s.preset === 'inbox' ? 'all' : s.preset }));
  const setPreset = (preset: TaskPreset) => {
    update({ preset });
    setDoneLimit(DONE_STEP);
  };

  const sortIn = (task: Task) =>
    task.access === 'full' && task.topic_id === null && topics.length > 0 ? (
      <button className="icon-btn" aria-label={t('„{title}“ einsortieren', { title: task.title })} title={t('Einsortieren')} onClick={() => setMoving(task)}>
        <FolderInput size={18} />
      </button>
    ) : undefined;

  const doneVisible = result.done.slice(0, doneLimit);
  const nothing = result.open.length === 0 && result.done.length === 0;

  return (
    <>
      <WaveHeader
        title={t('Aufgaben')}
        actions={
          <Link href="/trash" className="btn btn--secondary" title={t('Zuletzt gelöscht')} aria-label={t('Zuletzt gelöscht')}>
            <Trash2 size={18} />
          </Link>
        }
      />
      <div className={search.preset === 'inbox' || search.preset === 'all' ? 'page page--with-quickadd' : 'page'}>
        <div className="task-search">
          <label className="task-search__field">
            <Search size={18} aria-hidden />
            <input
              type="search"
              className="task-search__input"
              placeholder={t('Suchen …')}
              aria-label={t('Aufgaben durchsuchen')}
              value={search.text}
              onChange={(e) => setText(e.target.value)}
              enterKeyHint="search"
            />
            {search.text && (
              <button type="button" className="icon-btn icon-btn--sm" aria-label={t('Suche leeren')} onClick={() => setText('')}>
                <X size={16} />
              </button>
            )}
          </label>
          <button
            type="button"
            className={`btn btn--secondary task-search__filter${filterCount ? ' is-active' : ''}`}
            onClick={() => setFiltersOpen(true)}
            aria-label={filterCount ? t('Filter, {n} aktiv', { n: filterCount }) : t('Filter')}
          >
            <SlidersHorizontal size={16} />
            <span className="task-search__filter-label">{t('Filter')}</span>
            {filterCount > 0 && <span className="task-search__badge">{filterCount}</span>}
          </button>
        </div>

        <div className="task-presets" role="radiogroup" aria-label={t('Schnellfilter')}>
          {PRESETS.map((p) => (
            <button
              key={p.value}
              type="button"
              role="radio"
              aria-checked={search.preset === p.value}
              className={`chip chip--select${search.preset === p.value ? ' is-active' : ''}`}
              onClick={() => setPreset(p.value)}
            >
              {t(p.label)}
              {p.value === 'inbox' && inboxCount > 0 && <span className="chip__count">{inboxCount}</span>}
            </button>
          ))}
        </div>

        {filterCount > 0 && <ActiveFilters search={search} ctx={ctx} onChange={update} />}

        <p className="task-search__hint">
          {search.text ? `${t('Suche in „{name}“.', { name: t(PRESETS.find((p) => p.value === search.preset)!.label) })} ` : ''}
          {t(PRESET_HINT[search.preset])}
        </p>

        {nothing ? (
          <div className="empty">
            {search.text || filterCount ? t('Keine Treffer.') : t(EMPTY[search.preset])}
            {search.preset !== 'all' && (search.text || filterCount > 0) && (
              <div>
                <button className="link" onClick={() => setPreset('all')}>
                  {t('In allen Aufgaben suchen')}
                </button>
              </div>
            )}
          </div>
        ) : (
          <>
            {result.open.length > 0 && (
              <MotionList>
                {result.open.map((t) => (
                  <TaskRow key={t.id} task={t} ctx={ctx} showDate action={sortIn(t)} />
                ))}
              </MotionList>
            )}
            {result.done.length > 0 && (
              <section className="section task-search__done">
                {search.preset !== 'done' && (
                  <h2 className="section__header">
                    <span className="section__title">{t('Erledigt')}</span>
                    <span className="section__count">{result.done.length}</span>
                  </h2>
                )}
                <MotionList>
                  {doneVisible.map((t) => (
                    <TaskRow key={t.id} task={t} ctx={ctx} showDate />
                  ))}
                </MotionList>
                {result.done.length > doneLimit && (
                  <button className="btn btn--secondary btn--sm task-search__more" onClick={() => setDoneLimit(doneLimit + DONE_STEP)}>
                    {t('Weitere {n} anzeigen', { n: Math.min(DONE_STEP, result.done.length - doneLimit) })}
                  </button>
                )}
              </section>
            )}
          </>
        )}

        {(search.preset === 'inbox' || search.preset === 'all') && (
          <QuickAdd targets={[{ key: 'inbox', label: t('Inbox'), fields: {} }]} placeholder={t('Gedanken ablegen …')} topicPicker />
        )}

        {filtersOpen && <FilterDialog search={search} ctx={ctx} onChange={update} onClose={() => setFiltersOpen(false)} />}

        {moving && (
          <Dialog title={t('Einsortieren')} subtitle={moving.title} onClose={() => setMoving(null)} sheet>
            <ul className="picker picker--rows">
              {topics.map((topic) => (
                <li key={topic.id}>
                  <button
                    className="picker__item"
                    onClick={() => {
                      void updateTask(moving.id, { topic_id: topic.id });
                      setMoving(null);
                    }}
                  >
                    <TopicMark topic={topic} size={12} />
                    <span className="picker__label">{topic.name}</span>
                    {topic.shared && <Users size={16} className="picker__hint" aria-label={t('geteilt')} />}
                    <ChevronRight size={18} className="picker__chevron" aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          </Dialog>
        )}
      </div>
    </>
  );
}

function dueText(s: TaskSearch, today: string): string {
  if (s.due !== 'range') return t(DUE_LABELS[s.due]);
  const from = s.from ? formatShortDate(s.from) : '…';
  const to = s.to ? formatShortDate(s.to) : '…';
  return s.from === today && s.to === addDays(today, 6) ? t('Nächste 7 Tage') : t('{from} bis {to}', { from, to });
}

function assigneeText(s: TaskSearch, ctx: RowContext): string {
  if (s.assignee === 'me') return t('Mir');
  if (s.assignee === 'nobody') return t('Niemandem');
  return userName(ctx.users, s.assignee);
}

/** The finer filters that are set, each with an x to remove it. */
function ActiveFilters({ search, ctx, onChange }: { search: TaskSearch; ctx: RowContext; onChange: (p: Partial<TaskSearch>) => void }) {
  const chips: { key: string; text: string; clear: Partial<TaskSearch> }[] = [];
  if (search.topic !== null) {
    chips.push({
      key: 'topic',
      text: t('Projekt: {name}', { name: search.topic === 'none' ? t('ohne') : (ctx.topics.get(search.topic)?.name ?? '?') }),
      clear: { topic: null },
    });
  }
  if (search.label !== null) chips.push({ key: 'label', text: t('Label: {name}', { name: ctx.labels.get(search.label)?.name ?? '?' }), clear: { label: null } });
  if (search.assignee !== null) chips.push({ key: 'assignee', text: t('Zuständig: {name}', { name: assigneeText(search, ctx) }), clear: { assignee: null } });
  if (search.due !== 'any') chips.push({ key: 'due', text: t('Fällig: {when}', { when: dueText(search, ctx.today) }), clear: { due: 'any', from: null, to: null } });
  return (
    <div className="task-filters" aria-label={t('Aktive Filter')}>
      {chips.map((c) => (
        <button key={c.key} type="button" className="chip chip--filter" onClick={() => onChange(c.clear)} aria-label={t('{name} entfernen', { name: c.text })}>
          {c.text} <X size={12} />
        </button>
      ))}
    </div>
  );
}

function FilterDialog({
  search,
  ctx,
  onChange,
  onClose,
}: {
  search: TaskSearch;
  ctx: RowContext;
  onChange: (p: Partial<TaskSearch>) => void;
  onClose: () => void;
}) {
  const topics = [...ctx.topics.values()].sort((a, b) => a.name.localeCompare(b.name, 'de'));
  const labels = [...ctx.labels.values()].sort((a, b) => a.name.localeCompare(b.name, 'de'));
  const users = [...ctx.users.values()].filter((u) => u.id !== ctx.me).sort((a, b) => a.display_name.localeCompare(b.display_name, 'de'));
  const setDue = (due: DueFilter) =>
    onChange(due === 'range' ? { due, from: search.from ?? ctx.today, to: search.to ?? addDays(ctx.today, 6) } : { due, from: null, to: null });

  return (
    <Dialog title={t('Filter')} onClose={onClose} sheet>
      <div className="filter-form">
        <label className="field">
          <span className="field__label">{t('Projekt')}</span>
          <select
            className="input"
            value={search.topic ?? ''}
            onChange={(e) => onChange({ topic: e.target.value === '' ? null : e.target.value })}
          >
            <option value="">{t('Alle Projekte')}</option>
            <option value="none">{t('Ohne Projekt')}</option>
            {topics.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </label>
        {labels.length > 0 && (
          <label className="field">
            <span className="field__label">{t('Label')}</span>
            <select className="input" value={search.label ?? ''} onChange={(e) => onChange({ label: e.target.value || null })}>
              <option value="">{t('Alle Labels')}</option>
              {labels.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="field">
          <span className="field__label">{t('Zuständig')}</span>
          <select className="input" value={search.assignee ?? ''} onChange={(e) => onChange({ assignee: e.target.value || null })}>
            <option value="">{t('Alle')}</option>
            <option value="me">{t('Mir')}</option>
            <option value="nobody">{t('Niemandem')}</option>
            {users.map((u) => (
              <option key={u.id} value={u.id}>
                {u.display_name}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span className="field__label">{t('Fällig')}</span>
          <select className="input" value={search.due} onChange={(e) => setDue(e.target.value as DueFilter)}>
            {(Object.keys(DUE_LABELS) as DueFilter[]).map((d) => (
              <option key={d} value={d}>
                {t(DUE_LABELS[d])}
              </option>
            ))}
          </select>
        </label>
        {search.due === 'range' && (
          <div className="field-grid">
            <label className="field">
              <span className="field__label">{t('Von')}</span>
              <input type="date" className="input" value={search.from ?? ''} onChange={(e) => onChange({ from: e.target.value || null })} />
            </label>
            <label className="field">
              <span className="field__label">{t('Bis')}</span>
              <input type="date" className="input" value={search.to ?? ''} onChange={(e) => onChange({ to: e.target.value || null })} />
            </label>
          </div>
        )}
      </div>
      <div className="dialog__actions">
        <button
          type="button"
          className="btn btn--secondary"
          onClick={() => onChange({ topic: null, label: null, assignee: null, due: 'any', from: null, to: null })}
        >
          {t('Zurücksetzen')}
        </button>
        <button type="button" className="btn btn--primary" onClick={onClose}>
          {t('Fertig')}
        </button>
      </div>
    </Dialog>
  );
}
