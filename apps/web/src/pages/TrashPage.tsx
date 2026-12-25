// "Zuletzt gelöscht" (D-216): what the server can still bring back. Needs a connection.
import { useEffect, useState } from 'react';
import { ArchiveRestore, Folder, ShoppingCart, SquareCheck } from 'lucide-react';
import { t, type TrashEntry } from '@family-tasks/shared';
import { FlatWaveBand } from '../components/PageHeader.tsx';
import { api, ApiRequestError } from '../lib/api.ts';
import { errorText } from '../lib/error-text.ts';
import { formatTimestamp } from '../lib/format.ts';
import { sync } from '../lib/sync.ts';
import { showToast } from '../lib/ui-state.ts';

function details(e: TrashEntry): string {
  const days = Math.max(0, Math.ceil((Date.parse(e.expires_at) - Date.now()) / 86_400_000));
  const parts = [
    e.context,
    e.count > 0 ? (e.entity === 'topic' ? (e.count === 1 ? t('mit 1 Aufgabe') : t('mit {n} Aufgaben', { n: e.count })) : e.count === 1 ? t('mit 1 Unteraufgabe') : t('mit {n} Unteraufgaben', { n: e.count })) : null,
    t('gelöscht {when}', { when: formatTimestamp(e.deleted_at) }),
    days === 1 ? t('noch 1 Tag') : t('noch {n} Tage', { n: days }),
  ];
  return parts.filter(Boolean).join(' · ');
}

export function TrashPage() {
  const [entries, setEntries] = useState<TrashEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = async () => {
    try {
      setEntries(await api<TrashEntry[]>('GET', '/trash'));
      setError(null);
    } catch (err) {
      setError(err instanceof ApiRequestError ? errorText(err) : t('Server nicht erreichbar. „Zuletzt gelöscht“ braucht eine Verbindung.'));
    }
  };

  useEffect(() => {
    // What was deleted here a moment ago should be in the list already.
    void sync.syncNow().then(load);
  }, []);

  const restore = async (e: TrashEntry) => {
    setBusy(e.id);
    try {
      await api('POST', '/trash/restore', { entity: e.entity, id: e.id });
      showToast(t('„{title}“ ist wieder da', { title: e.title }));
      await sync.syncNow();
    } catch (err) {
      showToast(err instanceof ApiRequestError && err.status === 404 ? t('Das lässt sich nicht mehr zurückholen.') : errorText(err), 'error');
    }
    await load();
    setBusy(null);
  };

  return (
    <>
      <FlatWaveBand />
      <div className="page">
        <header className="page__header">
          <h1>{t('Zuletzt gelöscht')}</h1>
        </header>
        <p className="hint page__hint">{t('Gelöschte Aufgaben und eigene Projekte lassen sich von hier zurückholen, bis der Server sie endgültig entfernt.')}</p>
        {error && <p className="empty">{error}</p>}
        {!error && entries?.length === 0 && <p className="empty">{t('Hier liegt nichts.')}</p>}
        {!error && entries && entries.length > 0 && (
          <ul className="card-list">
            {entries.map((e) => (
              <li key={`${e.entity}:${e.id}`} className="card-list__item">
                {e.entity === 'task' ? <SquareCheck size={18} aria-hidden /> : e.shopping ? <ShoppingCart size={18} aria-hidden /> : <Folder size={18} aria-hidden />}
                <span className="card-list__title">
                  {e.title}
                  <small className="card-list__meta">{details(e)}</small>
                </span>
                <button className="btn btn--secondary btn--sm" disabled={busy !== null} onClick={() => void restore(e)} aria-label={t('„{title}“ zurückholen', { title: e.title })}>
                  <ArchiveRestore size={16} /> <span className="card-list__action">{t('Zurückholen')}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}
