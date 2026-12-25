import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, Camera, ChevronRight, Copy, LogOut, Plus, Trash2 } from 'lucide-react';
import { Link, Redirect } from 'wouter';
import { LANGUAGES, t, type AppRelease, type AttachmentUsage, type Device, type Label, type Me, type User } from '@family-tasks/shared';
import { ExternalLink } from '../components/RichText.tsx';
import { Avatar, ColorDot, Dialog, Segmented } from '../components/common.tsx';
import { removeAvatar, uploadAvatar } from '../lib/avatars.ts';
import { Popover } from '../components/Popover.tsx';
import { DeviceNotificationSettings, ReminderSettings } from '../components/NotificationSettings.tsx';
import { api, ApiRequestError } from '../lib/api.ts';
import { createLabel, deleteLabel, updateLabel } from '../lib/actions.ts';
import { formatBytes } from '../lib/attachments.ts';
import { TOPIC_COLORS, formatTimestamp, shownColor } from '../lib/format.ts';
import { useLabels, useSession } from '../lib/hooks.ts';
import { getSession, setSession } from '../lib/session.ts';
import { apiUrl, isDesktop, webOrigin } from '../lib/platform.ts';
import { desktopVersion } from '../lib/desktop.ts';
import { sync } from '../lib/sync.ts';
import { langChoice, setLangChoice, type LangChoice } from '../lib/language.ts';
import { MantaPicker } from '../components/Manta.tsx';
import { AccessKeys, BackupInfo, TwoFactorSettings } from '../components/SecuritySettings.tsx';
import { ThemePicker } from '../components/ThemePicker.tsx';
import { errorText } from '../lib/error-text.ts';
import { logout } from '../lib/logout.ts';
import { showToast } from '../lib/ui-state.ts';
import { FlatWaveBand, WaveHeader } from '../components/PageHeader.tsx';

export type SettingsSectionId = 'profile' | 'security' | 'devices' | 'keys' | 'storage' | 'appearance' | 'notifications' | 'reminders' | 'labels' | 'users' | 'invites' | 'backup' | 'wipe' | 'apps';

/** A row of the overview (D-182); it opens the sub page /settings/<section>. */
export interface SettingsRow {
  section: SettingsSectionId;
  title: string;
  subtitle: string;
}

/** The groups of the overview, in the order the user chose (D-182); "Admin" only for admins. */
export function settingsGroups({ admin }: { admin: boolean }): { title: string; rows: SettingsRow[] }[] {
  const groups: { title: string; rows: SettingsRow[] }[] = [
    {
      title: t('Konto'),
      rows: [
        { section: 'profile', title: t('Profil und Passwort'), subtitle: t('Foto, Name, neue Aufgaben, Passwort') },
        { section: 'security', title: t('Zweiter Faktor'), subtitle: t('Beim Anmelden zusätzlich ein Code vom Handy') },
        { section: 'devices', title: t('Geräte'), subtitle: t('Anmeldungen ansehen und sperren') },
        { section: 'keys', title: t('Zugangsschlüssel'), subtitle: t('Für Home Assistant und andere Programme') },
        { section: 'storage', title: t('Speicher für Anhänge'), subtitle: t('Speicherbelegung auf dem Server') },
      ],
    },
    {
      title: t('Darstellung'),
      rows: [{ section: 'appearance', title: t('Sprache, Farbe und Manta'), subtitle: t('Gilt nur für dieses Gerät bzw. diesen Browser.') }],
    },
    {
      title: t('Aufgaben'),
      rows: [
        { section: 'notifications', title: t('Benachrichtigungen'), subtitle: t('Dieses Gerät: an oder aus, Ruhezeit, Testnachricht') },
        { section: 'reminders', title: t('Erinnerungen'), subtitle: t('Standard-Erinnerungen und Morgen-Zusammenfassung') },
        { section: 'labels', title: t('Labels'), subtitle: t('Für alle Nutzer gemeinsam') },
      ],
    },
  ];
  if (admin) {
    groups.push({
      title: t('Admin'),
      rows: [
        { section: 'users', title: t('Nutzer verwalten'), subtitle: t('Konten anlegen, Rollen, deaktivieren') },
        { section: 'invites', title: t('Einladungen'), subtitle: t('Links für neue Konten') },
        { section: 'backup', title: t('Backup'), subtitle: t('Wann der Server zuletzt gesichert wurde') },
        { section: 'wipe', title: t('Alles löschen'), subtitle: t('Aufgaben, Projekte und Listen aller Nutzer') },
      ],
    });
  }
  return groups;
}

/** The row under "App" (D-184), shown when the server offers the Android apps. */
export const appsRow = (): SettingsRow => ({ section: 'apps', title: t('Android-App und Uhr'), subtitle: t('Apps von diesem Server herunterladen') });

/** Title of a sub page; null if there is none of that name for this user. */
export function settingsSectionTitle(section: string, admin: boolean): string | null {
  const row = [...settingsGroups({ admin }).flatMap((g) => g.rows), appsRow()].find((r) => r.section === section);
  return row?.title ?? null;
}

function NavRow({ row }: { row: SettingsRow }) {
  return (
    <li>
      <Link href={`/settings/${row.section}`} className="nav-row">
        <span className="nav-row__text">
          <strong>{row.title}</strong>
          <span className="hint">{row.subtitle}</span>
        </span>
        <ChevronRight size={18} aria-hidden className="nav-row__chevron" />
      </Link>
    </li>
  );
}

/** Whether the server offers the Android apps (D-125, D-144). */
function useAppsOffered(): boolean {
  const [offered, setOffered] = useState(false);
  useEffect(() => {
    let live = true;
    void Promise.allSettled([api('GET', '/apps/android'), api('GET', '/apps/wear')]).then((r) => {
      if (live) setOffered(r.some((x) => x.status === 'fulfilled'));
    });
    return () => {
      live = false;
    };
  }, []);
  return offered;
}

/** The overview: groups of rows like in the Android app (D-174, D-182). */
export function SettingsPage() {
  const session = useSession()!;
  const apps = useAppsOffered();
  return (
    <>
      <WaveHeader title={t('Einstellungen')} />
      <div className="page">
        {settingsGroups({ admin: session.user.role === 'admin' }).map((g) => (
          <section className="panel" key={g.title}>
            <h2>{g.title}</h2>
            <ul className="nav-rows">
              {g.rows.map((r) => (
                <NavRow key={r.section} row={r} />
              ))}
            </ul>
          </section>
        ))}
        {apps && (
          <section className="panel">
            <h2>{t('App')}</h2>
            <ul className="nav-rows">
              <NavRow row={appsRow()} />
            </ul>
          </section>
        )}
        <section className="panel">
          <h2>{t('Hilfe')}</h2>
          <ul className="nav-rows">
            <li>
              <Link href="/help" className="nav-row">
                <span className="nav-row__text">
                  <strong>{t('Hilfe')}</strong>
                  <span className="hint">{t('Kurz erklärt, wie Mantado funktioniert, und was hilft, wenn etwas nicht klappt.')}</span>
                </span>
                <ChevronRight size={18} aria-hidden className="nav-row__chevron" />
              </Link>
            </li>
          </ul>
        </section>
        <section className="panel">
          <h2>{t('Über Mantado')}</h2>
          <p className="hint">{t('Mantado ist eine Aufgaben-App für dich allein oder gemeinsam mit anderen. Sie läuft auf deinem eigenen Server und ist freie Software unter der AGPL.')}</p>
          <Versions />
        </section>
        <section className="panel">
          <button className="btn btn--secondary" onClick={() => void logout()}>
            <LogOut size={18} /> {t('Abmelden')}
          </button>
        </section>
      </div>
    </>
  );
}

/** A sub page of the settings, with the way back to the overview. */
export function SettingsSubPage({ section }: { section: string }) {
  const session = useSession()!;
  const title = settingsSectionTitle(section, session.user.role === 'admin');
  if (!title) return <Redirect to="/settings" replace />;
  return (
    <>
      <FlatWaveBand />
      <div className="page">
        <header className="page__header">
          <Link href="/settings" className="icon-btn" aria-label={t('Zurück zu den Einstellungen')} title={t('Zurück zu den Einstellungen')}>
            <ArrowLeft size={20} />
          </Link>
          <h1>{title}</h1>
        </header>
        <SettingsSection section={section as SettingsSectionId} me={session.user} />
      </div>
    </>
  );
}

function SettingsSection({ section, me }: { section: SettingsSectionId; me: Me }) {
  switch (section) {
    case 'profile':
      return <Profile me={me} />;
    case 'security':
      return <TwoFactorSettings />;
    case 'keys':
      return <AccessKeys />;
    case 'backup':
      return <BackupInfo />;
    case 'devices':
      return <Devices />;
    case 'storage':
      return <Storage />;
    case 'appearance':
      return <Appearance />;
    case 'notifications':
      return <DeviceNotificationSettings />;
    case 'reminders':
      return <ReminderSettings />;
    case 'labels':
      return <Labels />;
    case 'users':
      return <Admin />;
    case 'invites':
      return <Invites />;
    case 'wipe':
      return <WipeAll />;
    case 'apps':
      return <AndroidApp />;
  }
}

/** Colour scheme (D-114, D-118), language (D-115) and manta (D-117) of this device. */
function Appearance() {
  return (
    <section className="panel">
      <div className="field">
        <span className="field__label">Sprache · Language</span>
        <Segmented<LangChoice>
          label="Sprache · Language"
          value={langChoice()}
          options={[{ value: 'system', label: t('Wie System') }, ...LANGUAGES]}
          onChange={setLangChoice}
        />
      </div>
      <div className="field">
        <span className="field__label">{t('Farbschema')}</span>
        <ThemePicker />
      </div>
      <div className="field">
        <span className="field__label">{t('Manta')}</span>
        <MantaPicker />
        <p className="hint">{t('Der Manta zeigt sich ab und zu von selbst. Wo sonst noch, findest du selbst heraus.')}</p>
      </div>
      <p className="hint">{t('Gilt nur für dieses Gerät bzw. diesen Browser.')}</p>
    </section>
  );
}

/** Profile photo (D-167): shown next to tasks, comments and in shared projects. */
function ProfilePhoto({ me }: { me: Me }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  // An older server does not know photos and sends no field.
  if (me.avatar === undefined) return null;
  const apply = async (change: () => Promise<Me>, done: string) => {
    setBusy(true);
    try {
      const user = await change();
      setSession({ ...getSession()!, user });
      showToast(done);
      sync.schedule(0);
    } catch (err) {
      showToast(err instanceof ApiRequestError && err.status === 413 ? t('Das Bild ist größer als 10 MB.') : err instanceof ApiRequestError && err.status === 400 ? t('Das ist kein Bild, das Mantado lesen kann.') : errorText(err), 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="profile-photo">
      <Avatar id={me.id} name={me.display_name} size={64} photo={me.avatar} />
      <div className="profile-photo__actions">
        <button type="button" className="btn btn--secondary" disabled={busy} onClick={() => input.current?.click()}>
          <Camera size={16} aria-hidden /> {me.avatar ? t('Anderes Foto') : t('Foto wählen')}
        </button>
        {me.avatar && (
          <button type="button" className="btn btn--secondary" disabled={busy} onClick={() => void apply(removeAvatar, t('Foto entfernt'))}>
            {t('Entfernen')}
          </button>
        )}
        <p className="hint">{t('Die anderen sehen es bei Aufgaben, Kommentaren und in geteilten Projekten. Ohne Foto stehen dort deine Initialen.')}</p>
      </div>
      <input
        ref={input}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) void apply(() => uploadAvatar(file), t('Foto gespeichert'));
        }}
      />
    </div>
  );
}

function Profile({ me }: { me: Me }) {
  const [name, setName] = useState(me.display_name);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  return (
    <>
      <section className="panel">
        <ProfilePhoto me={me} />
        <form
          className="form-row"
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              const user = await api<Me>('PATCH', '/me', { display_name: name.trim() });
              setSession({ ...getSession()!, user });
              showToast(t('Anzeigename gespeichert'));
              sync.schedule(0);
            } catch (err) {
              showToast(errorText(err), 'error');
            }
          }}
        >
          <label className="field field--grow">
            <span className="field__label">{t('Anzeigename')}</span>
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} required />
          </label>
          <button className="btn btn--secondary" type="submit">
            {t('Speichern')}
          </button>
        </form>
        <p className="hint">{t('Benutzername: {name}', { name: me.username })} · {t('Rolle: {role}', { role: me.role === 'admin' ? t('Admin') : t('Nutzer') })}</p>
        <AssignSetting me={me} />
      </section>
      <section className="panel">
        <h2>{t('Passwort ändern')}</h2>
        <form
          className="form-row form-row--stack"
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              await api('POST', '/me/password', { current_password: current, new_password: next, revoke_other_devices: true });
              setCurrent('');
              setNext('');
              showToast(t('Passwort geändert. Andere Geräte wurden abgemeldet.'));
            } catch (err) {
              showToast(err instanceof ApiRequestError && err.status === 403 ? t('Das aktuelle Passwort stimmt nicht.') : errorText(err), 'error');
            }
          }}
        >
          <label className="field field--grow">
            <span className="field__label">{t('Aktuelles Passwort')}</span>
            <input className="input" type="password" value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" required />
          </label>
          <label className="field field--grow">
            <span className="field__label">{t('Neues Passwort (mind. 10 Zeichen)')}</span>
            <input className="input" type="password" value={next} onChange={(e) => setNext(e.target.value)} minLength={10} autoComplete="new-password" required />
          </label>
          <button className="btn btn--secondary" type="submit">
            {t('Ändern')}
          </button>
        </form>
      </section>
    </>
  );
}

/** D-097: whether new tasks are assigned to their creator or to nobody. */
function AssignSetting({ me }: { me: Me }) {
  const [busy, setBusy] = useState(false);
  const on = me.assign_new_tasks_to_me ?? false;
  const change = async (value: boolean) => {
    setBusy(true);
    try {
      const user = await api<Me>('PATCH', '/me', { assign_new_tasks_to_me: value });
      setSession({ ...getSession()!, user });
    } catch (err) {
      showToast(errorText(err), 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="field">
      <span className="field__label">{t('Neue Aufgaben zuweisen an')}</span>
      <Segmented
        label={t('Neue Aufgaben zuweisen an')}
        value={on ? 'me' : 'nobody'}
        disabled={busy}
        onChange={(v) => void change(v === 'me')}
        options={[
          { value: 'nobody', label: t('Niemanden') },
          { value: 'me', label: t('Mich') },
        ]}
      />
      <span className="hint">
        {on
          ? t('Was du anlegst, ist dir zugewiesen. Andere sehen es in geteilten Projekten, aber nicht unter „Meine“.')
          : t('Was du anlegst, ist niemandem zugewiesen. In geteilten Projekten steht es bei allen unter „Meine“, bis es jemand übernimmt.')}
      </span>
    </div>
  );
}

function Labels() {
  const labels = useLabels();
  const [name, setName] = useState('');
  return (
    <section className="panel">
      <p className="hint">{t('Labels markieren Aufgaben quer über alle Projekte, zum Beispiel „Einkauf“ oder „Telefonat“. Sie gelten für alle Nutzer.')}</p>
      <ul className="settings-list">
        {labels.map((l, i) => (
          <li key={l.id} className="label-row">
            <LabelColor label={l} />
            <input
              className="input input--inline"
              defaultValue={l.name}
              aria-label={t('Label {n}', { n: i + 1 })}
              maxLength={60}
              onBlur={(e) => {
                const v = e.target.value.trim();
                if (v && v !== l.name) void updateLabel(l.id, { name: v });
              }}
            />
            <button className="icon-btn icon-btn--danger" aria-label={t('Label „{name}“ löschen', { name: l.name })} onClick={() => void deleteLabel(l.id)}>
              <Trash2 size={18} />
            </button>
          </li>
        ))}
      </ul>
      <form
        className="form-row"
        onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim()) return;
          void createLabel({ name, color: TOPIC_COLORS[labels.length % TOPIC_COLORS.length]! });
          setName('');
        }}
      >
        <input className="input field--grow" value={name} onChange={(e) => setName(e.target.value)} placeholder={t('Neues Label')} maxLength={60} aria-label={t('Neues Label')} />
        <button className="btn btn--secondary" type="submit">
          <Plus size={18} /> {t('Hinzufügen')}
        </button>
      </form>
    </section>
  );
}

/** A round button in the label's colour; it opens all colours to pick from. */
function LabelColor({ label }: { label: Label }) {
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button
        ref={anchor}
        type="button"
        className="label-color"
        style={{ background: shownColor(label.color) }}
        aria-label={t('Farbe von „{name}“ ändern', { name: label.name })}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      />
      {open && (
        <Popover anchor={anchor} onClose={() => setOpen(false)} title={t('Farbe')} subtitle={label.name}>
          <div className="swatches popover__swatches" role="radiogroup" aria-label={t('Farbe')}>
            {TOPIC_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                role="radio"
                aria-checked={c === label.color}
                aria-label={c}
                className={`swatch${c === label.color ? ' is-active' : ''}`}
                style={{ background: c }}
                onClick={() => {
                  setOpen(false);
                  if (c !== label.color) void updateLabel(label.id, { color: c });
                }}
              />
            ))}
          </div>
        </Popover>
      )}
    </>
  );
}

/** Attachment storage of all users on the server (ATTACHMENT_STORAGE_GB). */
function Storage() {
  const [usage, setUsage] = useState<AttachmentUsage | null | 'offline'>(null);
  useEffect(() => {
    api<AttachmentUsage>('GET', '/attachments/usage').then(setUsage, () => setUsage('offline'));
  }, []);
  if (usage === null) return null;
  return (
    <section className="panel">
      {usage === 'offline' ? (
        <p className="hint">{t('Nur mit Verbindung zum Server sichtbar.')}</p>
      ) : (
        <>
          <p>
            {usage.limit_bytes === null
              ? t('{used} belegt (kein Gesamtlimit)', { used: formatBytes(usage.used_bytes) })
              : t('{used} von {limit} belegt', { used: formatBytes(usage.used_bytes), limit: formatBytes(usage.limit_bytes) })}
          </p>
          {usage.limit_bytes !== null && (
            <meter className="storage-meter" min={0} max={usage.limit_bytes} high={usage.limit_bytes * 0.9} value={usage.used_bytes} />
          )}
          <p className="hint">
            {usage.count === 1 ? t('1 Anhang auf dem Server') : t('{n} Anhänge auf dem Server', { n: usage.count })} ·{' '}
            {t('höchstens {size} pro Datei. Die Grenzen legt der Server fest (ATTACHMENT_STORAGE_GB, MAX_ATTACHMENT_MB).', { size: formatBytes(usage.max_file_bytes) })}
          </p>
        </>
      )}
    </section>
  );
}

/**
 * The version the server runs, which is also the version of this web app (the server delivers it).
 * The Linux app brings its own client, so it shows its own version as well (D-184).
 */
function Versions() {
  const [server, setServer] = useState<string | null>(null);
  const [desktop, setDesktop] = useState<string | null>(null);
  useEffect(() => {
    api<{ version?: string }>('GET', '/health').then((health) => setServer(health.version ?? null), () => setServer(null));
    if (isDesktop()) desktopVersion().then(setDesktop, () => setDesktop(null));
  }, []);
  return (
    <>
      {desktop && <p className="hint">{t('Linux-App {version}', { version: desktop })}</p>}
      {server && <p className="hint">{t('Server {version}', { version: server })}</p>}
    </>
  );
}

/** Download of the Android apps, when the server offers them: phone (D-125) and watch (D-144). */
function AndroidApp() {
  const [phone, setPhone] = useState<AppRelease | null>(null);
  const [watch, setWatch] = useState<AppRelease | null>(null);
  useEffect(() => {
    api<AppRelease>('GET', '/apps/android').then(setPhone, () => setPhone(null));
    api<AppRelease>('GET', '/apps/wear').then(setWatch, () => setWatch(null));
  }, []);
  if (!phone && !watch) return null;
  return (
    <>
      {phone && (
        <section className="panel">
          <h2>{t('Android-App')}</h2>
          <p>{t('Version {version} liegt auf diesem Server bereit ({size}).', { version: phone.version_name, size: formatBytes(phone.size_bytes) })}</p>
          <ExternalLink className="btn btn--secondary" href={apiUrl(phone.url)} download>
            {t('Android-App herunterladen')}
          </ExternalLink>
          <p className="hint">{t('Auf dem Handy herunterladen und öffnen. Später meldet die App selbst, wenn eine neue Version bereitliegt.')}</p>
        </section>
      )}
      {watch && (
        <section className="panel">
          <h2>{t('Uhr-App')}</h2>
          <p>{t('Für Wear-OS-Uhren liegt Version {version} bereit ({size}).', { version: watch.version_name, size: formatBytes(watch.size_bytes) })}</p>
          <ExternalLink className="btn btn--secondary" href={apiUrl(watch.url)} download>
            {t('Uhr-App herunterladen')}
          </ExternalLink>
          <p className="hint">
            {t('Beim ersten Mal kommt die Uhr-App mit adb oder einer Installer-App auf die Uhr. Danach bringt die Handy-App neue Versionen selbst hinüber.')}
          </p>
        </section>
      )}
    </>
  );
}

function Devices() {
  const [devices, setDevices] = useState<Device[] | null>(null);
  const load = useCallback(async () => {
    try {
      setDevices(await api<Device[]>('GET', '/devices'));
    } catch {
      setDevices(null);
    }
  }, []);
  useEffect(() => void load(), [load]);
  return (
    <section className="panel">
      <p className="hint">{t('Jedes Gerät hat eine eigene Anmeldung. Ein verlorenes Gerät kannst du hier sperren.')}</p>
      <p className="hint">{t('Mit dem Schalter stellst du die Benachrichtigungen eines anderen Geräts ein. Einschalten wirkt bei einem Browser erst, wenn er sie dort selbst erlaubt hat.')}</p>
      {devices === null ? (
        <p className="hint">{t('Geräteliste nur mit Verbindung verfügbar.')}</p>
      ) : (
        <ul className="settings-list">
          {devices.map((d) => (
            <li key={d.id} className={d.revoked_at ? 'is-muted' : ''}>
              <div className="settings-list__main">
                <strong>{d.name}</strong>
                {d.current && <span className="chip chip--info">{t('dieses Gerät')}</span>}
                <span className="hint">
                  {d.revoked_at ? t('gesperrt {when}', { when: formatTimestamp(d.revoked_at) }) : d.last_seen_at ? t('zuletzt aktiv {when}', { when: formatTimestamp(d.last_seen_at) }) : ''}
                </span>
                {!d.revoked_at && !d.current && !d.notifications_enabled && <span className="hint">{t('Benachrichtigungen aus')}</span>}
                {!d.revoked_at && !d.current && d.notifications_enabled && d.push_kind === null && (
                  <span className="hint">{t('Benachrichtigungen dort noch nicht eingerichtet')}</span>
                )}
              </div>
              {!d.revoked_at && !d.current && (
                <label className="toggle">
                  <input
                    type="checkbox"
                    checked={d.notifications_enabled}
                    onChange={async (e) => {
                      try {
                        await api('PATCH', `/devices/${d.id}`, { notifications_enabled: e.target.checked });
                        await load();
                      } catch (err) {
                        showToast(errorText(err), 'error');
                      }
                    }}
                  />
                  <span>{t('Benachrichtigungen')}</span>
                </label>
              )}
              {!d.revoked_at && !d.current && (
                <button
                  className="btn btn--danger btn--sm"
                  onClick={async () => {
                    if (!confirm(t('„{name}“ sperren? Das Gerät muss sich danach neu anmelden.', { name: d.name }))) return;
                    try {
                      await api('POST', `/devices/${d.id}/revoke`);
                      await load();
                    } catch (err) {
                      showToast(errorText(err), 'error');
                    }
                  }}
                >
                  {t('Sperren')}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** "Alles löschen" (D-178): tasks, projects and shopping lists of everyone; accounts stay. */
function WipeAll() {
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <section className="panel">
      <p className="hint">
        {t('Löscht alle Aufgaben, Projekte und Einkaufslisten auf dem Server, auch die der anderen, mit Kommentaren und Anhängen. Konten, Geräte, Labels und Einstellungen bleiben. Die Geräte räumen beim nächsten Abgleich auf.')}
      </p>
      {!open ? (
        <button className="btn btn--secondary" onClick={() => setOpen(true)}>
          <Trash2 size={18} /> {t('Alles löschen …')}
        </button>
      ) : (
        <form
          className="form-row form-row--stack"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!confirm(t('Wirklich alle Aufgaben, Projekte und Einkaufslisten für alle löschen? Das lässt sich nicht rückgängig machen.'))) return;
            setBusy(true);
            try {
              const res = await api<{ tasks: number; topics: number }>('POST', '/wipe', { password });
              setPassword('');
              setOpen(false);
              showToast(t('Gelöscht: {tasks} Aufgaben, {topics} Projekte und Listen.', { tasks: String(res.tasks), topics: String(res.topics) }));
              sync.schedule(0);
            } catch (err) {
              showToast(err instanceof ApiRequestError && err.status === 403 ? t('Das Passwort stimmt nicht.') : errorText(err), 'error');
            } finally {
              setBusy(false);
            }
          }}
        >
          <label className="field field--grow">
            <span className="field__label">{t('Zur Bestätigung dein Passwort')}</span>
            <input className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
          </label>
          <button className="btn btn--danger" type="submit" disabled={busy}>
            {t('Endgültig löschen')}
          </button>
          <button className="btn btn--secondary" type="button" onClick={() => setOpen(false)}>
            {t('Abbrechen')}
          </button>
        </form>
      )}
    </section>
  );
}

/** A new password for someone who forgot theirs (D-207). */
function ResetPassword({ user, onClose }: { user: User; onClose: () => void }) {
  const [next, setNext] = useState('');
  const [own, setOwn] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <Dialog title={t('Neues Passwort für {name}', { name: user.display_name })} onClose={onClose}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          try {
            await api('POST', `/users/${user.id}/password`, { new_password: next, current_password: own });
            showToast(t('Neues Passwort gesetzt'));
            onClose();
          } catch (err) {
            showToast(err instanceof ApiRequestError && err.code === 'password_wrong' ? t('Das Passwort stimmt nicht.') : errorText(err), 'error');
          } finally {
            setBusy(false);
          }
        }}
      >
        <p>
          {t('{name} wird auf allen Geräten abgemeldet und meldet sich mit dem neuen Passwort an. Ein zweiter Faktor wird ausgeschaltet.', {
            name: user.display_name,
          })}
        </p>
        <label className="field">
          <span className="field__label">{t('Neues Passwort (mind. {n} Zeichen)', { n: 10 })}</span>
          <input className="input" value={next} onChange={(e) => setNext(e.target.value)} minLength={10} maxLength={200} autoComplete="off" autoCapitalize="none" spellCheck={false} autoFocus required />
        </label>
        <label className="field">
          <span className="field__label">{t('Zur Bestätigung dein Passwort')}</span>
          <input className="input" type="password" value={own} onChange={(e) => setOwn(e.target.value)} autoComplete="current-password" required />
        </label>
        <div className="dialog__actions">
          <button className="btn btn--secondary" type="button" onClick={onClose}>
            {t('Abbrechen')}
          </button>
          <button className="btn btn--primary" type="submit" disabled={busy}>
            {t('Speichern')}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

function Admin() {
  const me = useSession()!.user;
  const [users, setUsers] = useState<User[] | null>(null);
  const [form, setForm] = useState({ username: '', display_name: '', password: '' });
  const load = useCallback(async () => {
    try {
      setUsers(await api<User[]>('GET', '/users'));
    } catch {
      setUsers(null);
    }
  }, []);
  useEffect(() => void load(), [load]);

  // Handing out admin rights needs the own password (D-201); the server says when.
  const [resetting, setResetting] = useState<User | null>(null);
  const [confirming, setConfirming] = useState<{ id: string; body: object } | null>(null);
  const [password, setPassword] = useState('');
  const stopConfirming = () => {
    setConfirming(null);
    setPassword('');
  };

  const patch = async (id: string, body: object, current_password?: string) => {
    try {
      await api('PATCH', `/users/${id}`, { ...body, ...(current_password ? { current_password } : {}) });
      stopConfirming();
      await load();
      sync.schedule(0);
    } catch (err) {
      const code = err instanceof ApiRequestError ? err.code : null;
      if (code === 'password_required') return setConfirming({ id, body });
      showToast(code === 'password_wrong' ? t('Das Passwort stimmt nicht.') : errorText(err), 'error');
    }
  };
  return (
    <>
      {resetting && <ResetPassword user={resetting} onClose={() => setResetting(null)} />}
      {confirming && (
        <Dialog title={t('Admin-Rechte vergeben')} subtitle={users?.find((u) => u.id === confirming.id)?.display_name} onClose={stopConfirming}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void patch(confirming.id, confirming.body, password);
            }}
          >
            <p>{t('Admins verwalten alle Konten, können Passwörter neu setzen und alles löschen.')}</p>
            <label className="field">
              <span className="field__label">{t('Zur Bestätigung dein Passwort')}</span>
              <input className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" autoFocus required />
            </label>
            <div className="dialog__actions">
              <button className="btn btn--secondary" type="button" onClick={stopConfirming}>
                {t('Abbrechen')}
              </button>
              <button className="btn btn--primary" type="submit">
                {t('Bestätigen')}
              </button>
            </div>
          </form>
        </Dialog>
      )}
      <section className="panel">
        {users && (
          <ul className="settings-list">
            {users.map((u) => (
              <li key={u.id} className={u.disabled ? 'is-muted' : ''}>
                <div className="settings-list__main">
                  <strong>{u.display_name}</strong>
                  <span className="hint">
                    {u.username}
                    {u.disabled ? ` · ${t('deaktiviert')}` : ''}
                  </span>
                </div>
                <select
                  className="input input--inline"
                  value={u.role}
                  aria-label={t('Rolle von {name}', { name: u.display_name })}
                  onChange={(e) => void patch(u.id, { role: e.target.value })}
                >
                  <option value="user">{t('Nutzer')}</option>
                  <option value="admin">{t('Admin')}</option>
                </select>
                {u.id !== me.id && (
                  <button className="btn btn--secondary btn--sm" aria-label={t('Neues Passwort für {name}', { name: u.display_name })} onClick={() => setResetting(u)}>
                    {t('Neues Passwort')}
                  </button>
                )}
                {u.id !== me.id && (
                  <button className="btn btn--secondary btn--sm" onClick={() => void patch(u.id, { disabled: !u.disabled })}>
                    {u.disabled ? t('Aktivieren') : t('Deaktivieren')}
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="panel">
        <h2>{t('Konto anlegen')}</h2>
        <form
          className="form-row form-row--wrap"
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              await api('POST', '/users', form);
              setForm({ username: '', display_name: '', password: '' });
              showToast(t('Konto angelegt'));
              await load();
              sync.schedule(0);
            } catch (err) {
              showToast(errorText(err), 'error');
            }
          }}
        >
          <input className="input" placeholder={t('Benutzername')} value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} required pattern="[a-zA-Z0-9._\-]{2,32}" aria-label={t('Benutzername')} />
          <input className="input" placeholder={t('Anzeigename')} value={form.display_name} onChange={(e) => setForm({ ...form, display_name: e.target.value })} required maxLength={60} aria-label={t('Anzeigename')} />
          <input className="input" type="password" placeholder={t('Startpasswort (mind. 10)')} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required minLength={10} aria-label={t('Startpasswort')} autoComplete="new-password" />
          <button className="btn btn--secondary" type="submit">
            {t('Anlegen')}
          </button>
        </form>
      </section>
    </>
  );
}

interface OpenInvite {
  id: string;
  role: 'user' | 'admin';
  created_by: string;
  created_at: string;
  expires_at: string;
}

const inviteLink = (code: string) => `${webOrigin()}/#invite=${encodeURIComponent(code)}`;

/**
 * Every link is for one person; for several people one creates several links. All of them stay
 * listed until used, expired or withdrawn. The server keeps only a hash of the code, so a link can
 * be copied only right after it was created, on this page.
 */
function Invites() {
  const [open, setOpen] = useState<OpenInvite[] | null>(null);
  const [codes, setCodes] = useState<Record<string, string>>({});
  const load = useCallback(async () => {
    try {
      setOpen(await api<OpenInvite[]>('GET', '/invites'));
    } catch {
      setOpen(null);
    }
  }, []);
  useEffect(() => void load(), [load]);
  // Someone may have used a link meanwhile.
  useEffect(() => {
    const onFocus = () => void load();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [load]);

  const create = async () => {
    try {
      const created = await api<{ id: string; code: string }>('POST', '/invites', {});
      setCodes((c) => ({ ...c, [created.id]: created.code }));
      await load();
    } catch (err) {
      showToast(errorText(err), 'error');
    }
  };
  const withdraw = async (id: string) => {
    try {
      await api('DELETE', `/invites/${id}`);
      showToast(t('Einladung zurückgezogen'));
    } catch (err) {
      // Used just now: the list below shows what is still open.
      if (!(err instanceof ApiRequestError && err.status === 404)) showToast(errorText(err), 'error');
    }
    await load();
  };

  // Newest first, so a link just created is at the top.
  const list = [...(open ?? [])].reverse();
  return (
    <section className="panel">
      <p className="hint">
        {t('Jeder Link gilt 72 Stunden und nur für ein Konto. Für mehrere Personen erzeugst du einfach mehrere Links. Die eingeladene Person öffnet ihn im Browser oder fügt ihn in der Android-App unter „Ich habe eine Einladung“ ein.')}
      </p>
      <button className="btn btn--secondary" onClick={() => void create()}>
        <Plus size={18} /> {t('Einladungslink erzeugen')}
      </button>
      {list.length > 0 && (
        <>
          <h4 className="invites__title">{t('Offene Einladungen')}</h4>
          <ul className="invites">
            {list.map((i) => {
              const code = codes[i.id];
              return (
                <li key={i.id} className="invite">
                  <div className="invite__main">
                    {code ? <code>{inviteLink(code)}</code> : <span className="hint">{t('Link nur direkt nach dem Erzeugen sichtbar')}</span>}
                    <span className="hint">{t('gültig bis {when}', { when: formatTimestamp(i.expires_at) })}</span>
                  </div>
                  {code && (
                    <button
                      className="icon-btn"
                      aria-label={t('Link kopieren')}
                      onClick={() => void navigator.clipboard?.writeText(inviteLink(code)).then(() => showToast(t('Link kopiert')))}
                    >
                      <Copy size={18} />
                    </button>
                  )}
                  <button className="icon-btn" aria-label={t('Einladung zurückziehen')} title={t('Einladung zurückziehen')} onClick={() => void withdraw(i.id)}>
                    <Trash2 size={18} />
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}
