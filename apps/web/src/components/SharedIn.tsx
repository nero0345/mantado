// "Teilen → Mantado" (D-206): shows what another app shared with the installed web app. The title
// can be changed; only a tap on "Speichern" creates the task in the inbox, like on Android (D-120).
import { useEffect, useRef, useState } from 'react';
import { t } from '@family-tasks/shared';
import { createTask } from '../lib/actions.ts';
import { addFiles } from '../lib/attachments.ts';
import { forgetShared, readShared, type SharedIn as Shared } from '../lib/shared-in.ts';
import { showToast } from '../lib/ui-state.ts';
import { Dialog } from './common.tsx';
import { SameTaskHint, useSameTasks } from './SameTask.tsx';

export function SharedIn() {
  const [shared, setShared] = useState<Shared | null>(null);
  const [title, setTitle] = useState('');
  const saving = useRef(false);
  const same = useSameTasks(title, shared !== null);
  useEffect(() => {
    void readShared().then((s) => {
      if (!s) return;
      setShared(s);
      setTitle(s.title || (s.files.length === 1 ? s.files[0]!.name.replace(/\.[^.]+$/, '') : t('{n} Dateien', { n: s.files.length })));
    });
  }, []);
  if (!shared) return null;

  const close = () => {
    setShared(null);
    void forgetShared();
  };
  const save = async () => {
    // A second tap must not create a second task.
    if (saving.current) return;
    saving.current = true;
    try {
      const task = await createTask({ title, description: shared.description });
      if (shared.files.length > 0) await addFiles(task.id, shared.files);
      showToast(t('In der Inbox gespeichert'));
      close();
    } catch {
      // For example no space left for the files: what was shared stays here.
      showToast(t('Das hat nicht geklappt.'), 'error');
    }
    saving.current = false;
  };

  return (
    <Dialog title={t('In die Inbox')} onClose={close}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (title.trim() && !same.stop()) void save();
        }}
      >
        <label className="field">
          <span className="field__label">{t('Titel')}</span>
          <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={500} autoFocus required />
        </label>
        <SameTaskHint same={same} onOpen={close} />
        {shared.description && <p className="hint shared-in__text">{shared.description}</p>}
        {shared.files.length > 0 && (
          <p className="hint">
            {shared.files.length === 1 ? t('1 Datei wird angehängt') : t('{n} Dateien werden angehängt', { n: shared.files.length })}:{' '}
            {shared.files.map((f) => f.name).join(', ')}
          </p>
        )}
        <div className="dialog__actions">
          <button type="button" className="btn btn--secondary" onClick={close}>
            {t('Abbrechen')}
          </button>
          <button type="submit" className="btn btn--primary" disabled={!title.trim()}>
            {same.asked ? t('Trotzdem anlegen') : t('Speichern')}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
