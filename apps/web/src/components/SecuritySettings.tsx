// Settings pages for the second factor (D-193), access keys (D-192) and the backup status (D-191).
import { useCallback, useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { Copy, Plus } from 'lucide-react';
import qrcode from 'qrcode-generator';
import { t, type AccessKey, type BackupStatus, type CreatedAccessKey, type TwoFactorSetup, type TwoFactorStatus } from '@family-tasks/shared';
import { api, ApiRequestError } from '../lib/api.ts';
import { formatBytes } from '../lib/attachments.ts';
import { errorText } from '../lib/error-text.ts';
import { formatTimestamp } from '../lib/format.ts';
import { webOrigin } from '../lib/platform.ts';
import { showToast } from '../lib/ui-state.ts';

/** Loads once; null while loading, 'offline' when the server did not answer. */
function useServer<T>(path: string): [T | null | 'offline', () => Promise<void>] {
  const [value, setValue] = useState<T | null | 'offline'>(null);
  const load = useCallback(async () => {
    try {
      setValue(await api<T>('GET', path));
    } catch {
      setValue('offline');
    }
  }, [path]);
  useEffect(() => void load(), [load]);
  return [value, load];
}

const Offline = () => (
  <section className="panel">
    <p className="hint">{t('Nur mit Verbindung zum Server sichtbar.')}</p>
  </section>
);

function copy(text: string, done: string) {
  void navigator.clipboard?.writeText(text).then(() => showToast(done));
}

function PasswordField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <label className="field field--grow">
      <span className="field__label">{t('Zur Bestätigung dein Passwort')}</span>
      <input className="input" type="password" value={value} onChange={(e) => onChange(e.target.value)} autoComplete="current-password" required />
    </label>
  );
}

function CodeField({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  return (
    <label className="field field--grow">
      <span className="field__label">{label}</span>
      <input className="input" value={value} onChange={(e) => onChange(e.target.value)} autoComplete="one-time-code" autoCapitalize="none" spellCheck={false} minLength={6} maxLength={40} required />
    </label>
  );
}

function QrCode({ text }: { text: string }) {
  const { size, path } = useMemo(() => {
    const qr = qrcode(0, 'M');
    qr.addData(text);
    qr.make();
    const n = qr.getModuleCount();
    let d = '';
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.isDark(y, x)) d += `M${x + 4} ${y + 4}h1v1h-1z`;
    return { size: n + 8, path: d };
  }, [text]);
  return (
    <svg className="qr-code" viewBox={`0 0 ${size} ${size}`} role="img" aria-label={t('QR-Code für die Authenticator-App')} shapeRendering="crispEdges">
      <path fill="#fff" d={`M0 0h${size}v${size}H0z`} />
      <path fill="#000" d={path} />
    </svg>
  );
}

export function TwoFactorSettings() {
  const [status, load] = useServer<TwoFactorStatus>('/me/2fa');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [setup, setSetup] = useState<TwoFactorSetup | null>(null);
  const [recovery, setRecovery] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = (action: () => Promise<void>) => async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await action();
    } catch (err) {
      const wrong = err instanceof ApiRequestError && err.status === 403;
      showToast(wrong ? (err.message.startsWith('code') ? t('Der Code stimmt nicht.') : t('Das Passwort stimmt nicht.')) : errorText(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  let content: ReactNode;
  // Shown only once, so also when the status could not be loaded again right after.
  if (recovery) {
    content = (
      <>
        <h2>{t('Wiederherstellungscodes')}</h2>
        <p>{t('Die Anmeldung mit Code ist eingeschaltet. Bewahre diese Codes sicher auf, am besten ausgedruckt oder im Passwortmanager. Mit jedem kommst du einmal ohne dein Handy hinein. Sie werden nur jetzt angezeigt.')}</p>
        <ul className="recovery-codes">
          {recovery.map((c) => (
            <li key={c}>
              <code>{c}</code>
            </li>
          ))}
        </ul>
        <div className="form-row">
          <button className="btn btn--secondary" onClick={() => copy(recovery.join('\n'), t('Codes kopiert'))}>
            <Copy size={18} /> {t('Kopieren')}
          </button>
          <button className="btn btn--primary" onClick={() => setRecovery(null)}>
            {t('Ich habe sie gesichert')}
          </button>
        </div>
      </>
    );
  } else if (status === null) {
    return null;
  } else if (status === 'offline') {
    return <Offline />;
  } else if (status.enabled) {
    content = (
      <>
        <p>{t('Eingeschaltet. Bei jeder neuen Anmeldung fragt Mantado nach dem Code aus deiner Authenticator-App.')}</p>
        <p className="hint">{t('Unbenutzte Wiederherstellungscodes: {n}. Neue bekommst du, wenn du aus- und wieder einschaltest.', { n: status.recovery_codes_left })}</p>
        <form
          className="form-row form-row--stack"
          onSubmit={submit(async () => {
            await api('POST', '/me/2fa/disable', { password, code });
            setPassword('');
            setCode('');
            showToast(t('Anmeldung mit Code ausgeschaltet'));
            await load();
          })}
        >
          <PasswordField value={password} onChange={setPassword} />
          <CodeField value={code} onChange={setCode} label={t('Code aus der App oder Wiederherstellungscode')} />
          <button className="btn btn--danger" type="submit" disabled={busy}>
            {t('Ausschalten')}
          </button>
        </form>
      </>
    );
  } else if (setup) {
    content = (
      <>
        <p>{t('Scanne den QR-Code mit deiner Authenticator-App und gib den sechsstelligen Code ein, den sie anzeigt.')}</p>
        <QrCode text={setup.otpauth_url} />
        <p className="hint">
          {t('Ohne Kamera: diesen Schlüssel von Hand eintragen.')} <code className="secret-code">{setup.secret.replace(/(.{4})(?=.)/g, '$1 ')}</code>
        </p>
        <form
          className="form-row form-row--stack"
          onSubmit={submit(async () => {
            const res = await api<{ recovery_codes: string[] }>('POST', '/me/2fa/enable', { code });
            setCode('');
            setSetup(null);
            setRecovery(res.recovery_codes);
            await load();
          })}
        >
          <CodeField value={code} onChange={setCode} label={t('Code aus der App')} />
          <button className="btn btn--primary" type="submit" disabled={busy}>
            {t('Einschalten')}
          </button>
          <button className="btn btn--secondary" type="button" onClick={() => setSetup(null)}>
            {t('Abbrechen')}
          </button>
        </form>
      </>
    );
  } else {
    content = (
      <>
        <p>{t('Mit dem zweiten Faktor reicht das Passwort allein nicht mehr zum Anmelden. Zusätzlich brauchst du einen Code aus einer Authenticator-App auf deinem Handy, zum Beispiel Aegis, Google Authenticator oder einem Passwortmanager.')}</p>
        <p className="hint">{t('Geräte, die schon angemeldet sind, bleiben es. Halte die Android-App aktuell: Ältere Versionen fragen nicht nach dem Code und können sich dann nicht anmelden.')}</p>
        <form
          className="form-row form-row--stack"
          onSubmit={submit(async () => {
            setSetup(await api<TwoFactorSetup>('POST', '/me/2fa/setup', { password }));
            setPassword('');
          })}
        >
          <PasswordField value={password} onChange={setPassword} />
          <button className="btn btn--secondary" type="submit" disabled={busy}>
            {t('Einrichten')}
          </button>
        </form>
      </>
    );
  }
  return <section className="panel">{content}</section>;
}

export function AccessKeys() {
  const [keys, load] = useServer<AccessKey[]>('/me/keys');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [readOnly, setReadOnly] = useState(false);
  const [created, setCreated] = useState<CreatedAccessKey | null>(null);
  const [busy, setBusy] = useState(false);
  // Shown only once, so also when the list could not be loaded again right after.
  const secret = created && (
    <div className="new-key">
      <strong>{t('Schlüssel für „{name}“', { name: created.name })}</strong>
      <code className="secret-code">{created.token}</code>
      <p className="hint">{t('Nur jetzt sichtbar. Adresse der Schnittstelle: {url}', { url: `${webOrigin()}/api/v1` })}</p>
      <button className="btn btn--secondary btn--sm" onClick={() => copy(created.token, t('Schlüssel kopiert'))}>
        <Copy size={16} /> {t('Kopieren')}
      </button>
    </div>
  );
  if (keys === null) return null;
  if (keys === 'offline') {
    return (
      <>
        {secret && <section className="panel">{secret}</section>}
        <Offline />
      </>
    );
  }
  return (
    <>
      <section className="panel">
        <p className="hint">
          {t('Mit einem Zugangsschlüssel kann ein anderes Programm in deinem Namen arbeiten, zum Beispiel Home Assistant: Aufgaben, Projekte und Labels lesen, anlegen, ändern und löschen. An dein Konto, deine Geräte und die Verwaltung kommt es damit nicht.')}
        </p>
        {secret}
        <ul className="settings-list">
          {keys.map((k) => (
            <li key={k.id}>
              <div className="settings-list__main">
                <strong>{k.name}</strong>
                <span className="hint">{k.read_only && `${t('nur lesen')} · `}{k.last_used_at ? t('zuletzt benutzt {when}', { when: formatTimestamp(k.last_used_at) }) : t('noch nicht benutzt')}</span>
              </div>
              <button
                className="btn btn--danger btn--sm"
                onClick={async () => {
                  if (!confirm(t('Schlüssel „{name}“ widerrufen? Das Programm hat danach keinen Zugang mehr.', { name: k.name }))) return;
                  try {
                    await api('POST', `/devices/${k.id}/revoke`);
                    if (created?.id === k.id) setCreated(null);
                    await load();
                  } catch (err) {
                    showToast(errorText(err), 'error');
                  }
                }}
              >
                {t('Widerrufen')}
              </button>
            </li>
          ))}
        </ul>
      </section>
      <section className="panel">
        <h2>{t('Neuer Schlüssel')}</h2>
        <form
          className="form-row form-row--stack"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            try {
              setCreated(await api<CreatedAccessKey>('POST', '/me/keys', { name: name.trim(), password, read_only: readOnly }));
              setName('');
              setReadOnly(false);
              setPassword('');
              await load();
            } catch (err) {
              showToast(err instanceof ApiRequestError && err.status === 403 ? t('Das Passwort stimmt nicht.') : errorText(err), 'error');
            } finally {
              setBusy(false);
            }
          }}
        >
          <label className="field field--grow">
            <span className="field__label">{t('Wofür?')}</span>
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Home Assistant" maxLength={80} required />
          </label>
          <label className="check">
            <input type="checkbox" checked={readOnly} onChange={(e) => setReadOnly(e.target.checked)} />
            <span>{t('Nur lesen, reicht für eine Anzeige')}</span>
          </label>
          <PasswordField value={password} onChange={setPassword} />
          <button className="btn btn--secondary" type="submit" disabled={busy || !name.trim()}>
            <Plus size={18} /> {t('Schlüssel anlegen')}
          </button>
        </form>
        <p className="hint">{t('Wenn du dein Passwort änderst, werden alle Schlüssel ungültig, wie die Anmeldungen anderer Geräte.')}</p>
      </section>
    </>
  );
}

export function BackupInfo() {
  const [status] = useServer<BackupStatus>('/backup');
  if (status === null) return null;
  if (status === 'offline') return <Offline />;
  return (
    <section className="panel">
      {status.last_at === null ? (
        <>
          <p>{t('Kein Backup bekannt.')}</p>
          <p className="hint">{t('Mantado sieht nur Backups, die das mitgelieferte Skript backup.sh macht, und erst ab der Version des Skripts, die zu diesem Server gehört. Wie du es einrichtest, steht in der Anleitung „Server betreiben“.')}</p>
        </>
      ) : (
        <>
          <p>
            {t('Letztes Backup: {when}', { when: formatTimestamp(status.last_at) })}
            {status.size_bytes !== null && ` · ${formatBytes(status.size_bytes)}`}
          </p>
          {status.overdue && (
            <p className="form-error" role="alert">
              {t('Das ist länger her als erwartet. Sieh auf dem Server nach, ob backup.sh noch läuft.')}
            </p>
          )}
          {status.script_outdated && <p role="status">{t('Auf dem Server läuft eine ältere Version von backup.sh. Hole backup.sh und restore.sh neu, die Befehle stehen in der Anleitung „Server betreiben“. Nach dem nächsten Backup verschwindet dieser Hinweis.')}</p>}
          <p className="hint">
            {status.warn_after_days > 0
              ? t('Ist das letzte Backup älter als {n} Tage, bekommen alle Admins eine Benachrichtigung (BACKUP_WARN_DAYS).', { n: status.warn_after_days })
              : t('Die Warnung vor ausbleibenden Backups ist ausgeschaltet (BACKUP_WARN_DAYS).')}
          </p>
        </>
      )}
    </section>
  );
}
