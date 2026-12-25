// Templates (D-217): start one for a date, share, tidy up or delete one's own.
import { useEffect, useMemo, useState } from 'react';
import { useLocation } from 'wouter';
import { Pencil, Play, Trash2, Users, X } from 'lucide-react';
import { addDays, planTemplate, templateHasDates, t, type Template, type TemplateItem } from '@family-tasks/shared';
import { Dialog } from '../components/common.tsx';
import { FlatWaveBand } from '../components/PageHeader.tsx';
import { errorText } from '../lib/error-text.ts';
import { formatRelativeDate, userName } from '../lib/format.ts';
import { useActiveTopics, useMaps, useSession, useToday } from '../lib/hooks.ts';
import { deleteTemplate, refreshTemplates, saveTemplate, startTemplate, useTemplates, type TemplateTarget } from '../lib/templates.ts';
import { showToast } from '../lib/ui-state.ts';

const taskCount = (n: number) => (n === 1 ? t('1 Aufgabe') : t('{n} Aufgaben', { n }));

export function TemplatesPage() {
  const templates = useTemplates();
  const me = useSession()!.user.id;
  const { users } = useMaps();
  const [failed, setFailed] = useState(false);
  const [starting, setStarting] = useState<Template | null>(null);
  const [editing, setEditing] = useState<Template | null>(null);

  useEffect(() => {
    let live = true;
    refreshTemplates().then(
      () => live && setFailed(false),
      () => live && setFailed(true),
    );
    return () => {
      live = false;
    };
  }, []);

  const remove = (template: Template) => {
    if (!confirm(t('Vorlage „{name}“ löschen?', { name: template.name }))) return;
    deleteTemplate(template.id).catch((err: unknown) => showToast(errorText(err), 'error'));
  };

  return (
    <>
      <FlatWaveBand />
      <div className="page">
        <header className="page__header">
          <h1>{t('Vorlagen')}</h1>
        </header>
        <p className="hint page__hint">
          {t('Was immer wieder gleich abläuft, etwa „Urlaub packen“, einmal anlegen und dann für ein neues Datum starten. Neue Vorlagen entstehen aus einer Aufgabe oder einem Projekt über „Als Vorlage speichern“.')}
        </p>
        {failed && <p className="hint page__hint">{t('Server nicht erreichbar. Du siehst den letzten Stand; starten geht trotzdem.')}</p>}
        {templates && templates.length === 0 && <p className="empty">{t('Noch keine Vorlagen.')}</p>}
        {templates && templates.length > 0 && (
          <ul className="card-list">
            {templates.map((template) => (
              <li key={template.id} className="card-list__item card-list__item--actions">
                <span className="card-list__title">
                  {template.name}
                  <small className="card-list__meta">{taskCount(template.items.length)}</small>
                </span>
                {template.shared && (
                  <span className="chip">
                    <Users size={12} /> {template.owner_id === me ? t('geteilt') : t('geteilt von {name}', { name: userName(users, template.owner_id) })}
                  </span>
                )}
                {template.owner_id === me && (
                  <>
                    <button className="icon-btn" onClick={() => setEditing(template)} aria-label={t('„{name}“ bearbeiten', { name: template.name })}>
                      <Pencil size={18} />
                    </button>
                    <button className="icon-btn icon-btn--danger" onClick={() => remove(template)} aria-label={t('„{name}“ löschen', { name: template.name })}>
                      <Trash2 size={18} />
                    </button>
                  </>
                )}
                <button className="btn btn--primary btn--sm" onClick={() => setStarting(template)} aria-label={t('„{name}“ starten', { name: template.name })}>
                  <Play size={16} /> {t('Starten')}
                </button>
              </li>
            ))}
          </ul>
        )}
        {starting && <StartDialog template={starting} onClose={() => setStarting(null)} />}
        {editing && <EditDialog template={editing} onClose={() => setEditing(null)} />}
      </div>
    </>
  );
}

function StartDialog({ template, onClose }: { template: Template; onClose: () => void }) {
  const today = useToday();
  const topics = useActiveTopics();
  const [, navigate] = useLocation();
  const dated = templateHasDates(template.items) || template.items.length === 1;
  // So that what has to be done first is due today, not in the past.
  const [date, setDate] = useState(() => {
    const days = template.items.flatMap((i) => [i.day, ...i.subtasks.map((s) => s.day)]).filter((d): d is number => d !== null);
    return addDays(today, -Math.min(0, ...days));
  });
  const known = topics.some((topic) => topic.id === template.topic_id) ? template.topic_id! : null;
  const [target, setTarget] = useState(known ?? (template.items.length === 1 ? 'inbox' : 'new'));
  const [name, setName] = useState(template.name);
  const [busy, setBusy] = useState(false);
  const chosen = dated && date !== '' ? date : null;
  const plan = useMemo(() => planTemplate(template.items, chosen, today), [template, chosen, today]);

  const start = async () => {
    if (busy || (target === 'new' && !name.trim())) return;
    setBusy(true);
    const to: TemplateTarget = target === 'inbox' ? { kind: 'inbox' } : target === 'new' ? { kind: 'new', name: name.trim() } : { kind: 'topic', id: target };
    const { topicId, count } = await startTemplate(template, chosen, to, today);
    showToast(count === 1 ? t('1 Aufgabe angelegt') : t('{n} Aufgaben angelegt', { n: count }));
    onClose();
    if (topicId) navigate(`/topics/${topicId}`);
  };

  return (
    <Dialog title={t('Vorlage starten')} subtitle={template.name} onClose={onClose} sheet>
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault();
          void start();
        }}
      >
        {dated && (
          <label className="field">
            <span className="field__label">{t('Für welchen Tag?')}</span>
            <input type="date" className="input" value={date} min="1000-01-01" max="9999-12-31" onChange={(e) => setDate(e.target.value)} />
            <span className="hint">{t('Leer lassen für Aufgaben ohne Datum.')}</span>
          </label>
        )}
        <label className="field">
          <span className="field__label">{t('Wohin?')}</span>
          <select className="input" value={target} onChange={(e) => setTarget(e.target.value)}>
            <option value="inbox">{t('Inbox')}</option>
            <option value="new">{t('Neues Projekt')}</option>
            {topics.map((topic) => (
              <option key={topic.id} value={topic.id}>
                {topic.name}
              </option>
            ))}
          </select>
        </label>
        {target === 'new' && (
          <label className="field">
            <span className="field__label">{t('Name des Projekts')}</span>
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} required maxLength={100} />
          </label>
        )}
        <ul className="template-plan" aria-label={t('Das wird angelegt')}>
          {plan.map((p, i) => (
            <li key={i}>
              <span>
                {p.fields.title}
                {p.subtasks.length > 0 && <small> +{p.subtasks.length}</small>}
              </span>
              {p.fields.due_date && <small>{formatRelativeDate(p.fields.due_date, today)}</small>}
            </li>
          ))}
        </ul>
        <div className="form__actions">
          <span className="spacer" />
          <button type="button" className="btn btn--secondary" onClick={onClose}>
            {t('Abbrechen')}
          </button>
          <button type="submit" className="btn btn--primary" disabled={busy}>
            {t('Starten')}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

function EditDialog({ template, onClose }: { template: Template; onClose: () => void }) {
  const [name, setName] = useState(template.name);
  const [shared, setShared] = useState(template.shared);
  const [items, setItems] = useState<TemplateItem[]>(template.items);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    if (busy || !name.trim()) return;
    setBusy(true);
    try {
      await saveTemplate({ name: name.trim(), shared, topic_id: template.topic_id, items }, template.id);
      onClose();
    } catch (err) {
      showToast(errorText(err), 'error');
      setBusy(false);
    }
  };

  return (
    <Dialog title={t('Vorlage bearbeiten')} onClose={onClose} sheet>
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <label className="field">
          <span className="field__label">{t('Name')}</span>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} required maxLength={100} />
        </label>
        <label className="toggle">
          <input type="checkbox" checked={shared} onChange={(e) => setShared(e.target.checked)} />
          <span>{t('Alle auf diesem Server dürfen sie benutzen')}</span>
        </label>
        <ul className="template-plan" aria-label={t('Aufgaben')}>
          {items.map((item, i) => (
            <li key={i}>
              <span>
                {item.title}
                {item.subtasks.length > 0 && <small> +{item.subtasks.length}</small>}
              </span>
              {items.length > 1 && (
                <button type="button" className="icon-btn icon-btn--sm" aria-label={t('„{title}“ entfernen', { title: item.title })} onClick={() => setItems(items.filter((_, j) => j !== i))}>
                  <X size={14} />
                </button>
              )}
            </li>
          ))}
        </ul>
        <div className="form__actions">
          <span className="spacer" />
          <button type="button" className="btn btn--secondary" onClick={onClose}>
            {t('Abbrechen')}
          </button>
          <button type="submit" className="btn btn--primary" disabled={busy}>
            {t('Speichern')}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
