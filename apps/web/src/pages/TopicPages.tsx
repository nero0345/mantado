import { useMemo, useState } from 'react';
import { Link, useLocation } from 'wouter';
import { Archive, ArchiveRestore, ChevronDown, ChevronRight, LayoutTemplate, Pencil, Plus, ShoppingCart, Users } from 'lucide-react';
import { NO_TOPIC_FILTER, buildKanban, buildTopicList, guessTopicIcon, openItem, suggestItems, templateTasksOfTopic, type Topic, type TopicFilter, type TopicSort, t } from '@family-tasks/shared';
import { Avatar, Dialog, Segmented } from '../components/common.tsx';
import { Kanban } from '../components/Kanban.tsx';
import { ShoppingList, addToShoppingList } from '../components/ShoppingList.tsx';
import { QuickAdd, TaskSection, useRowContext } from '../components/TaskList.tsx';
import { SaveTemplate } from '../components/SaveTemplate.tsx';
import { createTopic, deleteTopic, updateTopic } from '../lib/actions.ts';
import { TOPIC_COLORS, userName } from '../lib/format.ts';
import { useMaps, useSession, useTasks, useTopics, useUsers } from '../lib/hooks.ts';
import { UNDO_MS } from '../lib/undo-delete.ts';
import { showToast } from '../lib/ui-state.ts';
import { FlatWaveBand, WaveHeader } from '../components/PageHeader.tsx';
import { TopicIconPicker, TopicMark } from '../components/TopicIcon.tsx';

/** Into the archive (D-211), with the way back in the message. */
async function archiveTopic(topic: Topic): Promise<void> {
  await updateTopic(topic.id, { archived: true });
  showToast(t('„{name}“ ist im Archiv', { name: topic.name }), 'info', { label: t('Rückgängig'), run: () => void updateTopic(topic.id, { archived: false }) }, UNDO_MS);
}

export function TopicsPage() {
  const all = useTopics();
  const topics = useMemo(() => all.filter((t) => !t.archived), [all]);
  const archived = useMemo(() => all.filter((t) => t.archived), [all]);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const tasks = useTasks();
  const { users } = useMaps();
  const [creating, setCreating] = useState(false);
  const openCounts = useMemo(() => {
    const m = new Map<string, number>();
    for (const t of tasks) {
      if (t.topic_id && !t.parent_id && !t.deleted_at && t.status !== 'done') m.set(t.topic_id, (m.get(t.topic_id) ?? 0) + 1);
    }
    return m;
  }, [tasks]);

  return (
    <>
      <WaveHeader
        title={t('Projekte')}
        actions={
          <>
            <Link href="/templates" className="btn btn--secondary" title={t('Vorlagen')} aria-label={t('Vorlagen')}>
              <LayoutTemplate size={18} />
            </Link>
            <button className="btn btn--secondary" onClick={() => setCreating(true)}>
              <Plus size={18} /> {t('Neues Projekt')}
            </button>
          </>
        }
      />
      <div className="page">
        <p className="hint page__hint">
          {t('Jede Aufgabe gehört zu höchstens einem Projekt. Das Projekt bestimmt, wer sie sieht: ein privates nur du, ein geteiltes alle Mitglieder.')}
        </p>
        {topics.length === 0 ? (
          <p className="empty">{t('Noch keine Projekte. Lege zum Beispiel „Haushalt“ oder „Urlaub“ an.')}</p>
        ) : (
          <ul className="card-list">
            {topics.map((topic) => (
              <li key={topic.id}>
                <Link href={`/topics/${topic.id}`} className="card-list__item">
                  <TopicMark topic={topic} size={12} />
                  <span className="card-list__title">{topic.name}</span>
                  {topic.shared && (
                    <span className="chip">
                      <Users size={12} />{' '}
                      {topic.access === 'member' ? t('geteilt von {name}', { name: userName(users, topic.owner_id) }) : t('geteilt')}
                    </span>
                  )}
                  <span className="card-list__count">{openCounts.get(topic.id) ?? 0}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        {archived.length > 0 && (
          <section className="section">
            <h2 className="section__header">
              <button className="section__toggle" onClick={() => setArchiveOpen(!archiveOpen)} aria-expanded={archiveOpen}>
                {archiveOpen ? <ChevronDown size={18} /> : <ChevronRight size={18} />}
                <span className="section__title">{t('Archiv')}</span>
                <span className="section__count">{archived.length}</span>
              </button>
            </h2>
            {archiveOpen && (
              <ul className="card-list card-list--archived">
                {archived.map((topic) => (
                  <li key={topic.id}>
                    <Link href={`/topics/${topic.id}`} className="card-list__item">
                      <TopicMark topic={topic} size={12} />
                      <span className="card-list__title">{topic.name}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
        {creating && <TopicDialog onClose={() => setCreating(false)} />}
      </div>
    </>
  );
}

export function TopicDialog({ topic, onClose }: { topic?: Topic; onClose: () => void }) {
  const session = useSession();
  const users = useUsers();
  const [, navigate] = useLocation();
  const me = session!.user.id;
  const isOwner = !topic || topic.owner_id === me;
  const [name, setName] = useState(topic?.name ?? '');
  const [color, setColor] = useState(topic?.color ?? TOPIC_COLORS[0]!);
  const [shared, setShared] = useState(topic?.shared ?? false);
  const [members, setMembers] = useState<string[]>(topic?.member_ids ?? []);
  const [shopping, setShopping] = useState(topic?.shopping ?? false);
  const [sorted, setSorted] = useState(topic?.shopping_sorted ?? true);
  // A new project gets a symbol guessed from its name until one is picked (D-166).
  const [icon, setIcon] = useState<string | null>(topic?.icon ?? null);
  const [iconPicked, setIconPicked] = useState(!!topic);
  const shownIcon = iconPicked ? icon : guessTopicIcon(name, shopping);
  const others = users.filter((u) => u.id !== (topic?.owner_id ?? me) && !u.disabled);

  const save = async () => {
    if (!name.trim()) return;
    if (topic) {
      await updateTopic(topic.id, {
        name: name.trim(),
        color,
        shopping,
        shopping_sorted: sorted,
        ...(shownIcon !== (topic.icon ?? null) ? { icon: shownIcon } : {}),
        ...(isOwner ? { shared, member_ids: shared ? members : [] } : {}),
      });
    } else {
      const created = await createTopic({ name, color, icon: shownIcon, shared, member_ids: shared ? members : [], shopping, shopping_sorted: sorted });
      navigate(`/topics/${created.id}`);
    }
    onClose();
  };

  return (
    <Dialog title={topic ? t('Projekt bearbeiten') : t('Neues Projekt')} onClose={onClose}>
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <label className="field">
          <span className="field__label">{t('Name')}</span>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} required maxLength={100} autoFocus />
        </label>
        <div className="field">
          <span className="field__label">{t('Farbe')}</span>
          <div className="swatches" role="radiogroup" aria-label={t('Farbe')}>
            {TOPIC_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                role="radio"
                aria-checked={c === color}
                aria-label={c}
                className={`swatch${c === color ? ' is-active' : ''}`}
                style={{ background: c }}
                onClick={() => setColor(c)}
              />
            ))}
          </div>
        </div>
        <div className="field">
          <span className="field__label">{t('Symbol')}</span>
          <TopicIconPicker
            value={shownIcon}
            color={color}
            onChange={(v) => {
              setIcon(v);
              setIconPicked(true);
            }}
          />
        </div>
        <label className="toggle">
          <input type="checkbox" checked={shopping} onChange={(e) => setShopping(e.target.checked)} />
          <span>
            {t('Als Einkaufsliste anzeigen')}
            <small className="toggle__hint">{t('Ein Tipp hakt ab, Erledigtes rutscht nach unten.')}</small>
          </span>
        </label>
        {shopping && (
          <label className="toggle toggle--sub">
            <input type="checkbox" checked={sorted} onChange={(e) => setSorted(e.target.checked)} />
            <span>
              {t('Nach Abteilungen sortieren')}
              <small className="toggle__hint">{t('Wie im Supermarkt. Ausgeschaltet, etwa für den Baumarkt, bleiben die Einträge in der Reihenfolge, in der sie dazukamen.')}</small>
            </span>
          </label>
        )}
        {isOwner ? (
          <>
            <label className="toggle">
              <input type="checkbox" checked={shared} onChange={(e) => setShared(e.target.checked)} />
              <span>{t('Mit anderen teilen')}</span>
            </label>
            {shared && (
              <fieldset className="field">
                <legend className="field__label">{t('Mitglieder')}</legend>
                {others.length === 0 && <p className="hint">{t('Es gibt noch keine anderen Konten.')}</p>}
                {others.map((u) => (
                  <label key={u.id} className="toggle">
                    <input
                      type="checkbox"
                      checked={members.includes(u.id)}
                      onChange={(e) => setMembers(e.target.checked ? [...members, u.id] : members.filter((m) => m !== u.id))}
                    />
                    <span>{u.display_name}</span>
                  </label>
                ))}
              </fieldset>
            )}
          </>
        ) : (
          <p className="hint">{t('Teilen und Mitglieder verwaltet die Eigentümerin bzw. der Eigentümer des Projekts.')}</p>
        )}
        <div className="form__actions">
          {topic && isOwner && (
            <button
              type="button"
              className="btn btn--danger"
              onClick={() => {
                const question = topic.shopping
                  ? t('Einkaufsliste „{name}“ mit allen Einträgen löschen?', { name: topic.name })
                  : t('Projekt „{name}“ löschen? Die Aufgaben landen in der Inbox der Person, die sie angelegt hat.', { name: topic.name });
                if (confirm(question)) {
                  void deleteTopic(topic.id);
                  onClose();
                  navigate('/topics');
                }
              }}
            >
              {t('Löschen')}
            </button>
          )}
          {topic && isOwner && !topic.archived && (
            <button
              type="button"
              className="btn btn--secondary"
              title={t('Das Projekt verschwindet aus den Listen, bleibt aber erhalten.')}
              onClick={() => {
                void archiveTopic(topic);
                onClose();
                navigate('/topics');
              }}
            >
              <Archive size={16} /> {t('Archivieren')}
            </button>
          )}
          <span className="spacer" />
          <button type="button" className="btn btn--secondary" onClick={onClose}>
            {t('Abbrechen')}
          </button>
          <button type="submit" className="btn btn--primary">
            {t('Speichern')}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

type TopicView = 'list' | 'kanban';
const VIEW_KEY = 'mantado.topicView';

function storedView(): TopicView {
  try {
    return localStorage.getItem(VIEW_KEY) === 'kanban' ? 'kanban' : 'list';
  } catch {
    return 'list';
  }
}

export function TopicPage({ id }: { id: string }) {
  const ctx = useRowContext();
  const tasks = useTasks();
  const topic = ctx.topics.get(id);
  const [sort, setSort] = useState<TopicSort>('manual');
  const [view, setView] = useState<TopicView>(storedView);
  const [filter, setFilter] = useState<TopicFilter>(NO_TOPIC_FILTER);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const list = useMemo(() => buildTopicList(tasks, id, sort, filter, ctx.me), [tasks, id, sort, filter, ctx.me]);
  // All items of a shopping list, whatever filter a project view had before.
  const items = useMemo(() => buildTopicList(tasks, id, 'manual'), [tasks, id]);
  const board = useMemo(() => buildKanban(tasks, id, filter, ctx.me), [tasks, id, filter, ctx.me]);

  if (!topic) {
    return (
      <div className="page">
        <p className="empty">{t('Dieses Projekt gibt es nicht (mehr) oder es ist nicht für dich freigegeben.')}</p>
      </div>
    );
  }
  const suggest = (text: string) => {
    const open = items.open.map((item) => item.title);
    return { items: suggestItems(text, open, items.done.map((item) => item.title), topic.shopping_known), open: openItem(text, open) };
  };
  const memberIds = [topic.owner_id, ...topic.member_ids];
  const members = memberIds.map((u) => userName(ctx.users, u));
  const changeView = (v: TopicView) => {
    setView(v);
    try {
      localStorage.setItem(VIEW_KEY, v);
    } catch {
      // private mode: the choice just isn't remembered
    }
  };
  const filtered = filter.assignee !== null || filter.label !== null;
  const kanban = view === 'kanban' && !topic.shopping;

  return (
    <>
      <FlatWaveBand />
      <div className={`page page--with-quickadd${kanban ? ' page--wide' : ''}`}>
        <header className="page__header">
          <h1>
            {topic.shopping && !topic.icon ? <ShoppingCart size={20} aria-hidden /> : <TopicMark topic={topic} size={14} />} {topic.name}
          </h1>
          {items.open.length > 0 && (
            <button className="icon-btn" onClick={() => setSaving(true)} aria-label={t('Als Vorlage speichern')} title={t('Als Vorlage speichern')}>
              <LayoutTemplate size={18} />
            </button>
          )}
          <button className="icon-btn" onClick={() => setEditing(true)} aria-label={t('Projekt bearbeiten')}>
            <Pencil size={18} />
          </button>
          {topic.shared && (
            <span className="page__subtitle members">
              <span className="avatar-stack" aria-hidden>
                {memberIds.slice(0, 6).map((id) => (
                  <Avatar key={id} id={id} name={userName(ctx.users, id)} size={26} photo={ctx.users.get(id)?.avatar} />
                ))}
              </span>
              <span className="members__names">{members.join(', ')}</span>
            </span>
          )}
        </header>
        {topic.archived && (
          <div className="archive-note" role="note">
            <Archive size={18} aria-hidden />
            <span>{t('Dieses Projekt ist im Archiv. Seine Aufgaben erscheinen nur hier, und niemand wird erinnert.')}</span>
            {topic.owner_id === ctx.me && (
              <button type="button" className="btn btn--secondary btn--sm" onClick={() => void updateTopic(topic.id, { archived: false })}>
                <ArchiveRestore size={16} /> {t('Zurückholen')}
              </button>
            )}
          </div>
        )}
        {!topic.shopping && (
          <div className="toolbar toolbar--row">
            <Segmented
              label={t('Ansicht')}
              value={view}
              onChange={changeView}
              options={[
                { value: 'list', label: t('Liste') },
                { value: 'kanban', label: t('Kanban') },
              ]}
            />
            {view === 'list' && (
              <Segmented
                label={t('Sortierung')}
                value={sort}
                onChange={setSort}
                options={[
                  { value: 'manual', label: t('Manuell') },
                  { value: 'date', label: t('Datum') },
                  { value: 'priority', label: t('Priorität') },
                ]}
              />
            )}
            <button
              type="button"
              className={`chip chip--select${filter.assignee === 'me' ? ' is-active' : ''}`}
              aria-pressed={filter.assignee === 'me'}
              onClick={() => setFilter({ ...filter, assignee: filter.assignee === 'me' ? null : 'me' })}
            >
              {t('Mir zugewiesen')}
            </button>
            <select
              className="input input--inline input--compact"
              aria-label={t('Nach Zuständigen filtern')}
              value={filter.assignee ?? ''}
              onChange={(e) => setFilter({ ...filter, assignee: e.target.value || null })}
            >
              <option value="">{t('Alle Zuständigen')}</option>
              <option value="me">{t('Mir')}</option>
              <option value="nobody">{t('Niemandem')}</option>
              {memberIds
                .filter((u) => u !== ctx.me)
                .map((u) => (
                  <option key={u} value={u}>
                    {userName(ctx.users, u)}
                  </option>
                ))}
            </select>
            {ctx.labels.size > 0 && (
              <select
                className="input input--inline input--compact"
                aria-label={t('Nach Label filtern')}
                value={filter.label ?? ''}
                onChange={(e) => setFilter({ ...filter, label: e.target.value || null })}
              >
                <option value="">{t('Alle Labels')}</option>
                {[...ctx.labels.values()].map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </select>
            )}
            {filtered && (
              <button type="button" className="btn btn--secondary btn--sm" onClick={() => setFilter(NO_TOPIC_FILTER)}>
                {t('Filter zurücksetzen')}
              </button>
            )}
          </div>
        )}
        {topic.shopping ? (
          <ShoppingList topic={topic} />
        ) : kanban ? (
          <Kanban board={board} ctx={ctx} />
        ) : (
          <>
            <TaskSection
              title={t('Offen')}
              tasks={list.open}
              ctx={ctx}
              showDate
              showTopic={false}
              empty={filtered ? t('Keine offenen Aufgaben für diesen Filter.') : t('Keine offenen Aufgaben.')}
            />
            {list.done.length > 0 && <TaskSection title={t('Erledigt')} tasks={list.done} ctx={ctx} showTopic={false} collapsible />}
          </>
        )}
        {!topic.archived && <QuickAdd
          targets={[{ key: 'topic', label: topic.name, fields: { topic_id: topic.id } }]}
          placeholder={topic.shopping ? t('Was fehlt?') : undefined}
          onAdd={topic.shopping ? (text) => addToShoppingList(topic.id, text) : undefined}
          suggest={topic.shopping ? suggest : undefined}
        />}
        {saving && <SaveTemplate name={topic.name} tasks={templateTasksOfTopic(tasks, topic)} topicId={topic.id} onClose={() => setSaving(false)} />}
        {editing && <TopicDialog topic={topic} onClose={() => setEditing(false)} />}
      </div>
    </>
  );
}
