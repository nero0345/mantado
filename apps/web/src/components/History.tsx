// "Verlauf" in the task detail (D-165): who changed what, for tasks other people work on too.
// Kept on the server only; fetched when opened, again when the task changes.
import { useEffect, useState } from 'react';
import { History as HistoryIcon } from 'lucide-react';
import { t } from '@family-tasks/shared';
import { api } from '../lib/api.ts';
import { formatTimestamp } from '../lib/format.ts';

interface Entry {
  id: number;
  actor_id: string;
  at: string;
  kind: string;
  text: string;
}

export function History({ taskId, version }: { taskId: string; version: number }) {
  const [open, setOpen] = useState(false);
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!open) return;
    let live = true;
    api<{ entries: Entry[] }>('GET', `/tasks/${taskId}/history`).then(
      (res) => live && (setEntries(res.entries), setFailed(false)),
      () => live && setFailed(true),
    );
    return () => {
      live = false;
    };
  }, [open, taskId, version]);

  return (
    <details className="field history" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="field__label history__summary">
        <HistoryIcon size={14} aria-hidden /> {t('Verlauf')}
      </summary>
      {failed && <p className="hint">{t('Den Verlauf gibt es nur mit Verbindung zum Server.')}</p>}
      {!failed && entries?.length === 0 && <p className="hint">{t('Noch keine Änderungen.')}</p>}
      {!failed && entries && entries.length > 0 && (
        <ol className="history__list">
          {entries.map((e) => (
            <li key={e.id} className="history__entry">
              <span>{e.text}</span>
              <time dateTime={e.at} className="history__time">
                {formatTimestamp(e.at)}
              </time>
            </li>
          ))}
        </ol>
      )}
    </details>
  );
}
