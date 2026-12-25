import { Link } from 'wouter';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowLeft, Check, Copy, LayoutTemplate, Lock, SkipForward, Trash2, X } from 'lucide-react';
import { SHOPPING_SECTIONS, guessSection, isSectionId, language, sectionName, shoppingKey, skipDate, subtasksOf, toLocalDate, type Task, type TaskFields, t } from '@family-tasks/shared';
import { db } from '../lib/db.ts';
import { createTask, deleteTask, duplicateTask, setShoppingSection, setStatus, updateTask } from '../lib/actions.ts';
import { tick } from '../lib/tick.ts';
import { deleteWithUndo } from '../lib/undo-delete.ts';
import { priorityLabels, statusLabel, formatTimestamp, userName, shownColor } from '../lib/format.ts';
import { useLabels, useMaps, useSession, useTasks, useTopics, useUsers } from '../lib/hooks.ts';
import { openTask, showToast } from '../lib/ui-state.ts';
import { Segmented } from './common.tsx';
import { SaveTemplate } from './SaveTemplate.tsx';
import { ReminderEditor } from './ReminderEditor.tsx';
import { skipWithUndo } from './PostponeMenu.tsx';
import { RecurrenceEditor } from './RecurrenceEditor.tsx';
import { Attachments } from './Attachments.tsx';
import { Comments } from './Comments.tsx';
import { History } from './History.tsx';
import { NoteLinks, PlaceLink } from './RichText.tsx';
import { TimeField } from './TimeField.tsx';
import { FlatWaveBand } from './PageHeader.tsx';
import { HELP_LINKS } from '@family-tasks/shared';
import { HelpHint } from './Help.tsx';
import { TopicMark } from './TopicIcon.tsx';

/** Text field that writes on blur / Enter, so typing does not create one change per keystroke. */
function CommitInput({
  value,
  onCommit,
  disabled,
  multiline,
  grow,
  required,
  ...rest
}: {
  value: string;
  onCommit: (v: string) => void;
  disabled?: boolean;
  multiline?: boolean;
  /** One line of text that wraps and grows instead of being cut off (the title). */
  grow?: boolean;
  required?: boolean;
  placeholder?: string;
  maxLength?: number;
  className?: string;
  'aria-label'?: string;
  id?: string;
}) {
  const [draft, setDraft] = useState(value);
  // A new saved value (from a sync) shows, unless something else is being typed (D-207).
  const known = useRef(value);
  useEffect(() => {
    const before = known.current;
    known.current = value;
    setDraft((d) => (d === before ? value : d));
  }, [value]);
  const area = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = area.current;
    if (!grow || !el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [grow, draft]);
  const commit = () => {
    const next = draft.trim();
    if (required && !next) return setDraft(value);
    setDraft(next);
    if (next !== value) onCommit(next);
  };
  const unsaved = draft.trim() !== value.trim() || undefined;
  if (grow) {
    return (
      <textarea
        {...rest}
        data-unsaved={unsaved}
        ref={area}
        className={`input input--grow ${rest.className ?? ''}`}
        value={draft}
        disabled={disabled}
        rows={1}
        onChange={(e) => setDraft(e.target.value.replace(/[\r\n]+/g, ' '))}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            e.currentTarget.blur();
          }
          if (e.key === 'Escape') setDraft(value);
        }}
      />
    );
  }
  if (multiline) {
    return (
      <textarea
        {...rest}
        data-unsaved={unsaved}
        className={`input input--area ${rest.className ?? ''}`}
        value={draft}
        disabled={disabled}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        rows={3}
      />
    );
  }
  return (
    <input
      {...rest}
      data-unsaved={unsaved}
      className={`input ${rest.className ?? ''}`}
      value={draft}
      disabled={disabled}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
        if (e.key === 'Escape') setDraft(value);
      }}
    />
  );
}

export function TaskDetail({ id }: { id: string }) {
  const task = useLiveQuery(() => db.tasks.get(id), [id]);
  const tasks = useTasks();
  const session = useSession();
  const maps = useMaps();
  const topics = useTopics();
  const labels = useLabels();
  const users = useUsers();
  const subtasks = useMemo(() => subtasksOf(tasks, id), [tasks, id]);
  const [newSub, setNewSub] = useState('');
  const duplicating = useRef(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)) {
        openTask(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (task === undefined) {
    return (
      <aside className="detail" aria-label={t('Aufgabe')}>
        <div className="detail__toolbar">
          <button className="icon-btn" onClick={() => openTask(null)} aria-label={t('Schließen')}>
            <X size={20} />
          </button>
        </div>
        <p className="empty">{t('Diese Aufgabe gibt es nicht mehr.')}</p>
      </aside>
    );
  }

  const me = session!.user.id;
  const full = task.access === 'full';
  const isSub = task.parent_id !== null;
  const creatorName = userName(maps.users, task.creator_id);
  const lockHint = full ? undefined : t('Nur {name} kann das ändern', { name: creatorName });
  const set = (fields: TaskFields) => void updateTask(task.id, fields);
  const parent = isSub ? tasks.find((t) => t.id === task.parent_id) : undefined;
  const topicHidden = task.topic_id !== null && !maps.topics.has(task.topic_id);
  // An item of a shopping list can be put into another department (D-157).
  const shoppingTopic = task.parent_id === null && task.topic_id ? maps.topics.get(task.topic_id) : undefined;
  const departments = shoppingTopic?.shopping === true && shoppingTopic.shopping_sorted !== false;
  const sectionChoice = shoppingTopic?.shopping ? shoppingTopic.shopping_sections?.[shoppingKey(task.title)] : undefined;
  // The project's colour along the top, its symbol and name in the toolbar, so one sees where the task lives.
  const topic = task.topic_id ? maps.topics.get(task.topic_id) : undefined;

  return (
    <aside className="detail" aria-label={t('Aufgabe {title}', { title: task.title })}>
      {topic && <div className="detail__stripe" style={{ background: shownColor(topic.color) }} aria-hidden />}
      <FlatWaveBand />
      <div className="detail__toolbar">
        <button className="icon-btn detail__back" onClick={() => openTask(parent ? parent.id : null)} aria-label={t('Zurück')}>
          <ArrowLeft size={20} />
        </button>
        {parent && (
          <button className="link" onClick={() => openTask(parent.id)}>
            {parent.title}
          </button>
        )}
        {!parent && topic && (
          <Link href={`/topics/${topic.id}`} className="detail__topic">
            <TopicMark topic={topic} size={8} /> <span>{topic.name}</span>
          </Link>
        )}
        <span className="spacer" />
        {full && !isSub && (
          <button
            className="icon-btn"
            aria-label={t('Aufgabe duplizieren')}
            title={t('Aufgabe duplizieren')}
            onClick={() => {
              // A double click makes one copy.
              if (duplicating.current) return;
              duplicating.current = true;
              void duplicateTask(task)
                .then((copy) => {
                  openTask(copy.id);
                  showToast(t('Kopie angelegt. Du siehst jetzt die Kopie.'));
                })
                .finally(() => (duplicating.current = false));
            }}
          >
            <Copy size={20} />
          </button>
        )}
        {full && !isSub && (
          <button className="icon-btn" aria-label={t('Als Vorlage speichern')} title={t('Als Vorlage speichern')} onClick={() => setSaving(true)}>
            <LayoutTemplate size={20} />
          </button>
        )}
        {full && (
          <button
            className="icon-btn icon-btn--danger"
            aria-label={t('Aufgabe löschen')}
            onClick={() => {
              // No question: the message offers "Rückgängig" (D-154).
              deleteWithUndo([task], t('„{title}“ gelöscht', { title: task.title }));
              openTask(parent ? parent.id : null);
            }}
          >
            <Trash2 size={20} />
          </button>
        )}
        <button className="icon-btn detail__close" onClick={() => openTask(null)} aria-label={t('Schließen')}>
          <X size={20} />
        </button>
      </div>

      {saving && <SaveTemplate name={task.title} tasks={[task]} topicId={topic ? topic.id : null} onClose={() => setSaving(false)} />}

      <div className="detail__body">
        <div className="detail__title-row">
          <button
            className={`check check--lg${task.status === 'done' ? ' is-checked' : ''}`}
            onClick={(e) => void tick(task, e.currentTarget)}
            aria-label={task.status === 'done' ? t('Wieder öffnen') : t('Erledigen')}
            aria-pressed={task.status === 'done'}
          >
            <span className="check__circle">
              <Check size={16} strokeWidth={3} />
            </span>
          </button>
          <CommitInput
            className="detail__title"
            grow
            value={task.title}
            onCommit={(title) => set({ title })}
            disabled={!full}
            required
            maxLength={500}
            aria-label={t('Titel')}
          />
        </div>
        {!full && (
          <p className="hint">
            <Lock size={14} /> {t('Von {name} an dich delegiert. Du kannst Status, Datum, Uhrzeit und Unteraufgaben ändern.', { name: creatorName })}
          </p>
        )}

        {shoppingTopic && departments && (
          <label className="field">
            <span className="field__label">{t('Abteilung')}</span>
            <select
              className="input"
              value={isSectionId(sectionChoice) ? sectionChoice : ''}
              onChange={(e) => void setShoppingSection(shoppingTopic, task.title, e.target.value || null)}
            >
              <option value="">{t('Automatisch: {name}', { name: sectionName(guessSection(task.title), language()) })}</option>
              {SHOPPING_SECTIONS.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name[language()]}
                </option>
              ))}
            </select>
            <span className="hint">{t('Gilt in dieser Liste für alle Einträge mit diesem Namen, für alle Mitglieder.')}</span>
          </label>
        )}

        <div className="field">
          <span className="field__label">{t('Status')}</span>
          <Segmented
            label={t('Status')}
            value={task.status}
            onChange={(status) => void setStatus(task, status)}
            options={(['open', 'in_progress', 'done'] as const).map((s) => ({ value: s, label: statusLabel(s) }))}
          />
        </div>

        <div className="field-grid">
          <label className="field">
            <span className="field__label">{t('Datum')}</span>
            <TimeField type="date" value={task.due_date} onCommit={(v) => set({ due_date: v, ...(v ? {} : { due_time: null }) })} />
          </label>
          <label className="field">
            <span className="field__label">{t('Uhrzeit')}</span>
            <TimeField value={task.due_time} disabled={!task.due_date} onCommit={(v) => set({ due_time: v })} />
          </label>
          <label className="field">
            <span className="field__label">{t('Dauer (Min.)')}</span>
            <input
              type="number"
              className="input"
              min={1}
              max={10080}
              value={task.duration_min ?? ''}
              disabled={!full}
              title={lockHint}
              onChange={(e) => set({ duration_min: e.target.value ? Math.max(1, Number(e.target.value)) : null })}
            />
          </label>
          <div className="field">
            <span className="field__label">{t('Ort')}</span>
            <CommitInput value={task.location ?? ''} onCommit={(v) => set({ location: v || null })} disabled={!full} maxLength={500} aria-label={t('Ort')} />
            {task.location && <PlaceLink place={task.location} />}
          </div>
        </div>

        {/* Postponing here is just changing the date above; the server counts it (D-098). */}
        {task.postpone_count > 0 && task.status !== 'done' && (
          <p className="hint">{task.postpone_count === 1 ? t('Bisher einmal verschoben') : t('Bisher {n}-mal verschoben', { n: task.postpone_count })}</p>
        )}

        {!isSub && (task.recurrence || full) && <RecurrenceEditor task={task} disabled={!full} me={me} onChange={set} />}
        {task.status !== 'done' && skipDate(task, toLocalDate(new Date())) && (
          <button type="button" className="btn btn--secondary btn--sm detail__skip" onClick={() => void skipWithUndo(task)}>
            <SkipForward size={16} /> {t('Termin überspringen')}
          </button>
        )}

        {!isSub && <ReminderEditor task={task} me={session!.user} />}

        <div className="field">
          <span className="field__label">{t('Priorität')}</span>
          <Segmented
            label={t('Priorität')}
            value={task.priority}
            disabled={!full}
            onChange={(priority) => set({ priority })}
            options={priorityLabels().map((label, value) => ({ value, label }))}
          />
        </div>

        {!isSub && (
          <div className="field-grid">
            <label className="field">
              <span className="field__label">{t('Projekt')}</span>
              <select
                className="input"
                value={task.topic_id ?? ''}
                disabled={!full}
                title={lockHint}
                onChange={(e) => set({ topic_id: e.target.value || null })}
              >
                {(task.creator_id === me || task.topic_id === null) && <option value="">{t('Inbox')}</option>}
                {topicHidden && <option value={task.topic_id!}>{t('Projekt von {name}', { name: creatorName })}</option>}
                {topics.filter((topic) => !topic.archived || topic.id === task.topic_id).map((topic) => (
                  <option key={topic.id} value={topic.id}>
                    {topic.name}
                    {topic.archived ? ` (${t('Archiv')})` : ''}
                    {topic.shared ? ` (${t('geteilt')})` : ''}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span className="field__label">
                {t('Zuständig')} <HelpHint id={HELP_LINKS.delegate} />
              </span>
              <select
                className="input"
                value={task.assignee_id ?? ''}
                disabled={!full}
                title={lockHint}
                onChange={(e) => set({ assignee_id: e.target.value || null })}
              >
                <option value="">{t('Niemand')}</option>
                {users
                  .filter((u) => !u.disabled || u.id === task.assignee_id)
                  .map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.id === me ? t('{name} (ich)', { name: u.display_name }) : u.display_name}
                    </option>
                  ))}
              </select>
            </label>
          </div>
        )}

        {labels.length > 0 && (
          <div className="field">
            <span className="field__label">{t('Labels')}</span>
            <div className="chips">
              {labels.map((l) => {
                const active = task.label_ids.includes(l.id);
                return (
                  <button
                    key={l.id}
                    type="button"
                    className={`chip chip--select${active ? ' is-active' : ''}`}
                    style={{ '--chip-color': shownColor(l.color) } as CSSProperties}
                    aria-pressed={active}
                    disabled={!full}
                    onClick={() =>
                      set({ label_ids: active ? task.label_ids.filter((x) => x !== l.id) : [...task.label_ids, l.id] })
                    }
                  >
                    {l.name}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="field">
          <span className="field__label">{t('Beschreibung')}</span>
          <CommitInput
            multiline
            value={task.description ?? ''}
            onCommit={(v) => set({ description: v || null })}
            disabled={!full}
            maxLength={4000}
            placeholder={t('Kurze Notiz')}
            aria-label={t('Beschreibung')}
          />
          {task.description && <NoteLinks text={task.description} />}
        </div>

        {!isSub && (
          <div className="field">
            <span className="field__label">
              {t('Unteraufgaben')} {subtasks.length > 0 && `${subtasks.filter((s) => s.status === 'done').length}/${subtasks.length}`}
            </span>
            <ul className="subtasks">
              {subtasks.map((s) => (
                <Subtask key={s.id} task={s} />
              ))}
            </ul>
            <form
              className="subtasks__add"
              onSubmit={(e) => {
                e.preventDefault();
                const title = newSub.trim();
                if (!title) return;
                setNewSub('');
                void createTask({ title, parent_id: task.id });
              }}
            >
              <input
                className="input"
                value={newSub}
                data-unsaved={newSub ? true : undefined}
                onChange={(e) => setNewSub(e.target.value)}
                placeholder={t('Unteraufgabe hinzufügen')}
                aria-label={t('Unteraufgabe hinzufügen')}
                maxLength={500}
              />
            </form>
          </div>
        )}

        <Attachments task={task} me={me} full={full} users={maps.users} />

        <Comments task={task} root={parent} topic={topic} me={me} users={maps.users} />

        {/* Only where others work on it too: in a shared project, or given by or to someone else (D-165). */}
        {(topicHidden ||
          (task.topic_id !== null && maps.topics.get(task.topic_id)?.shared) ||
          task.creator_id !== me ||
          (task.assignee_id !== null && task.assignee_id !== me)) && <History taskId={task.id} version={task.seq} />}

        <dl className="meta-list">
          <dt>{t('Erstellt von')}</dt>
          <dd>
            {creatorName}, {formatTimestamp(task.created_at)}
          </dd>
          {task.assignee_id && task.assignee_id !== me && task.creator_id === me && (
            <>
              <dt>{t('Delegiert an')}</dt>
              <dd>{userName(maps.users, task.assignee_id)}</dd>
            </>
          )}
          {task.done_at && (
            <>
              <dt>{t('Erledigt am')}</dt>
              <dd>{formatTimestamp(task.done_at)}</dd>
            </>
          )}
          {task.postpone_count > 0 && (task.status === 'done' || !task.due_date) && (
            <>
              <dt>{t('Verschoben')}</dt>
              <dd>{task.postpone_count === 1 ? t('einmal') : t('{n}-mal', { n: task.postpone_count })}</dd>
            </>
          )}
        </dl>
      </div>
    </aside>
  );
}

function Subtask({ task }: { task: Task }) {
  const done = task.status === 'done';
  return (
    <li className={`subtask${done ? ' is-done' : ''}`}>
      <button
        className={`check check--sm${done ? ' is-checked' : ''}`}
        onClick={(e) => void tick(task, e.currentTarget)}
        aria-label={done ? t('„{title}“ wieder öffnen', { title: task.title }) : t('„{title}“ erledigen', { title: task.title })}
        aria-pressed={done}
      >
        <span className="check__circle">
          <Check size={12} strokeWidth={3} />
        </span>
      </button>
      <CommitInput
        className="subtask__title"
        value={task.title}
        onCommit={(title) => void updateTask(task.id, { title })}
        required
        aria-label={t('Unteraufgabe')}
        maxLength={500}
      />
      <button className="icon-btn icon-btn--sm" aria-label={t('„{title}“ entfernen', { title: task.title })} onClick={() => void deleteTask(task.id)}>
        <X size={16} />
      </button>
    </li>
  );
}
