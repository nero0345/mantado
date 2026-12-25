// "Als Vorlage speichern" (D-217) for a task or the open tasks of a project.
import { useState } from 'react';
import { templateItems, t, type Task } from '@family-tasks/shared';
import { navigate } from 'wouter/use-browser-location';
import { errorText } from '../lib/error-text.ts';
import { useTasks } from '../lib/hooks.ts';
import { saveTemplate } from '../lib/templates.ts';
import { openTask, showToast } from '../lib/ui-state.ts';
import { Dialog } from './common.tsx';

export function SaveTemplate({ name: initial, tasks, topicId, onClose }: { name: string; tasks: Task[]; topicId: string | null; onClose: () => void }) {
  const all = useTasks();
  const [name, setName] = useState(initial.slice(0, 100));
  const [shared, setShared] = useState(false);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    if (!name.trim() || busy) return;
    setBusy(true);
    try {
      await saveTemplate({ name: name.trim(), shared, topic_id: topicId, items: templateItems(tasks, all) });
      showToast(t('Vorlage gespeichert'), 'info', {
        label: t('Anzeigen'),
        run: () => {
          openTask(null);
          navigate('/templates');
        },
      });
      onClose();
    } catch (err) {
      showToast(errorText(err), 'error');
      setBusy(false);
    }
  };

  return (
    <Dialog title={t('Als Vorlage speichern')} onClose={onClose} sheet>
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <p className="hint">{t('Aufgaben, Unteraufgaben und Notizen kommen in die Vorlage, Termine als Abstand zum letzten Datum. Serien, Erinnerungen, Kommentare und Anhänge nicht.')}</p>
        <label className="field">
          <span className="field__label">{t('Name')}</span>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} required maxLength={100} autoFocus />
        </label>
        <label className="toggle">
          <input type="checkbox" checked={shared} onChange={(e) => setShared(e.target.checked)} />
          <span>{t('Alle auf diesem Server dürfen sie benutzen')}</span>
        </label>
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
