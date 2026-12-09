// Settings "Benachrichtigungen": this device (on/off, quiet hours, days, test) and my reminder
// defaults (lead time for tasks with time, time of day for all-day tasks).
import { useEffect, useState, useSyncExternalStore } from 'react';
import { BellOff, BellRing } from 'lucide-react';
import { DEFAULT_ALLDAY_TIME, reminderPrefsOf, type Device, type Me, t, N_, WEEKDAY_SHORT } from '@family-tasks/shared';
import { api, ApiRequestError } from '../lib/api.ts';
import { useSession } from '../lib/hooks.ts';
import {
  disablePush,
  enablePush,
  getCurrentDevice,
  loadCurrentDevice,
  onDeviceChange,
  permission,
  pushSupport,
  replanReminders,
  sendTestPush,
  updateCurrentDevice,
} from '../lib/notifications.ts';
import { autostart } from '../lib/desktop.ts';
import { isDesktop } from '../lib/platform.ts';
import { getSession, setSession } from '../lib/session.ts';
import { showToast } from '../lib/ui-state.ts';
import { HELP_LINKS } from '@family-tasks/shared';
import { HelpHint } from './Help.tsx';


export const LEAD_OPTIONS: { value: number; label: string }[] = [
  { value: 0, label: N_('Zum Termin') },
  { value: 5, label: N_('5 Minuten vorher') },
  { value: 10, label: N_('10 Minuten vorher') },
  { value: 15, label: N_('15 Minuten vorher') },
  { value: 30, label: N_('30 Minuten vorher') },
  { value: 60, label: N_('1 Stunde vorher') },
  { value: 120, label: N_('2 Stunden vorher') },
  { value: 1440, label: N_('1 Tag vorher') },
];

export const ALLDAY_DAY_OPTIONS: { value: number; label: string }[] = [
  { value: 0, label: N_('Am Tag selbst') },
  { value: 1, label: N_('Am Vortag') },
  { value: 2, label: N_('2 Tage vorher') },
  { value: 3, label: N_('3 Tage vorher') },
  { value: 7, label: N_('1 Woche vorher') },
];

function useCurrentDevice(): Device | null {
  return useSyncExternalStore(onDeviceChange, getCurrentDevice);
}

function failure(err: unknown): string {
  if (err instanceof Error && err.message === 'permission-denied') {
    return t('Der Browser hat Benachrichtigungen blockiert. Erlaube sie in den Website-Einstellungen und versuche es noch einmal.');
  }
  if (err instanceof ApiRequestError) return err.message;
  return t('Das hat nicht geklappt. Bist du online?');
}

export function NotificationSettings() {
  return (
    <section className="panel">
      <h2>{t('Benachrichtigungen')}</h2>
      <ThisDevice />
      {isDesktop() && <Autostart />}
      <ReminderDefaults />
      <DailySummary />
    </section>
  );
}

function ThisDevice() {
  const device = useCurrentDevice();
  const [busy, setBusy] = useState(false);
  const support = pushSupport();
  const perm = permission();
  useEffect(() => void loadCurrentDevice(), []);

  const run = async (fn: () => Promise<unknown>, ok?: string) => {
    setBusy(true);
    try {
      await fn();
      if (ok) showToast(ok);
    } catch (err) {
      showToast(failure(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  if (support !== 'ok') {
    return (
      <div className="notify-block">
        <h3>{t('Dieses Gerät')}</h3>
        <p className="hint">
          {support === 'insecure' &&
            t('Benachrichtigungen gehen nur über HTTPS. Rufe Mantado über die HTTPS-Adresse auf (lokal geht auch http://localhost).')}
          {support === 'ios-install' &&
            t('Auf iPhone und iPad gehen Benachrichtigungen nur aus der installierten App: im Teilen-Menü „Zum Home-Bildschirm“ wählen, Mantado von dort öffnen und hier einschalten.')}
          {support === 'unsupported' && t('Dieser Browser kann keine Benachrichtigungen anzeigen.')}
        </p>
      </div>
    );
  }
  if (!device) {
    return (
      <div className="notify-block">
        <h3>{t('Dieses Gerät')}</h3>
        <p className="hint">{t('Geräteeinstellungen nur mit Verbindung verfügbar.')}</p>
      </div>
    );
  }

  const desktop = isDesktop();
  const active = device.notifications_enabled && device.push_kind === (desktop ? 'poll' : 'webpush') && perm === 'granted';
  return (
    <div className="notify-block">
      <h3>{t('Dieses Gerät: {name}', { name: device.name })}</h3>
      <div className="notify-row">
        {active ? <BellRing size={20} className="notify-row__icon is-on" /> : <BellOff size={20} className="notify-row__icon" />}
        <div className="notify-row__text">
          <strong>{active ? t('Benachrichtigungen sind an') : t('Benachrichtigungen sind aus')}</strong>
          <span className="hint">
            {perm === 'denied'
              ? t('Im Browser blockiert. Erlaube Benachrichtigungen für diese Seite in den Website-Einstellungen.')
              : active
                ? desktop
                  ? t('Erinnerungen und Änderungen an deinen Aufgaben kommen, solange Mantado läuft, auch im Hintergrund (Symbol in der Leiste).')
                  : t('Erinnerungen und Änderungen an deinen Aufgaben kommen auch, wenn Mantado geschlossen ist.')
                : t('Schalte sie ein, um an Termine erinnert zu werden.')}
          </span>
        </div>
        {active ? (
          <button className="btn btn--secondary btn--sm" disabled={busy} onClick={() => void run(() => disablePush(), t('Benachrichtigungen aus'))}>
            {t('Ausschalten')}
          </button>
        ) : (
          <button className="btn btn--primary btn--sm" disabled={busy || perm === 'denied'} onClick={() => void run(() => enablePush(), t('Benachrichtigungen an'))}>
            {t('Einschalten')}
          </button>
        )}
      </div>

      {active && (
        <>
          <div className="form-row notify-fields">
            <label className="field">
              <span className="field__label">
                {t('Ruhezeit von')} <HelpHint id={HELP_LINKS.quietHours} />
              </span>
              <input
                type="time"
                className="input"
                value={device.quiet_start ?? ''}
                onChange={(e) =>
                  void run(() =>
                    updateCurrentDevice({
                      quiet_start: e.target.value || null,
                      ...(e.target.value && !device.quiet_end ? { quiet_end: '07:00' } : {}),
                      ...(e.target.value ? {} : { quiet_end: null }),
                    }),
                  )
                }
              />
            </label>
            <label className="field">
              <span className="field__label">{t('bis')}</span>
              <input
                type="time"
                className="input"
                value={device.quiet_end ?? ''}
                disabled={!device.quiet_start}
                onChange={(e) => void run(() => updateCurrentDevice({ quiet_end: e.target.value || null }))}
              />
            </label>
          </div>
          <div className="field">
            <span className="field__label">{t('An diesen Tagen benachrichtigen')}</span>
            <div className="chips" role="group" aria-label={t('Wochentage')}>
              {WEEKDAY_SHORT.map((label, i) => {
                const day = i + 1;
                const on = device.notify_days.includes(day);
                return (
                  <button
                    key={day}
                    type="button"
                    className={`chip chip--select${on ? ' is-active' : ''}`}
                    aria-pressed={on}
                    disabled={busy || (on && device.notify_days.length === 1)}
                    onClick={() =>
                      void run(() =>
                        updateCurrentDevice({ notify_days: on ? device.notify_days.filter((d) => d !== day) : [...device.notify_days, day] }),
                      )
                    }
                  >
                    {t(label)}
                  </button>
                );
              })}
            </div>
          </div>
          <p className="hint">{t('In der Ruhezeit und an abgewählten Tagen bleibt dieses Gerät still. Andere Geräte sind davon nicht betroffen.')}</p>
          <button
            className="btn btn--secondary btn--sm"
            disabled={busy}
            onClick={() => void run(() => sendTestPush(), t('Testnachricht gesendet'))}
          >
            {t('Testnachricht senden')}
          </button>
        </>
      )}
    </div>
  );
}

function ReminderDefaults() {
  const me = useSession()!.user;
  const save = async (patch: Partial<Pick<Me, 'default_reminder_min' | 'allday_reminder_time' | 'allday_reminder_days_before'>>) => {
    try {
      const user = await api<Me>('PATCH', '/me', patch);
      setSession({ ...getSession()!, user });
      replanReminders();
      showToast(t('Gespeichert'));
    } catch (err) {
      showToast(failure(err), 'error');
    }
  };
  const prefs = reminderPrefsOf(me);
  const lead = prefs.default_reminder_min;
  const allDayOff = prefs.allday_reminder_time === null;
  return (
    <div className="notify-block">
      <h3>{t('Meine Standard-Erinnerungen')}</h3>
      <p className="hint">{t('Gelten für Aufgaben, die du selbst erledigst. In jeder Aufgabe kannst du sie überschreiben.')}</p>
      <div className="form-row notify-fields">
        <label className="field">
          <span className="field__label">{t('Aufgaben mit Uhrzeit')}</span>
          <select
            className="input"
            value={lead === null ? '' : String(lead)}
            onChange={(e) => void save({ default_reminder_min: e.target.value === '' ? null : Number(e.target.value) })}
          >
            <option value="">{t('Keine Erinnerung')}</option>
            {LEAD_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {t(o.label)}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="form-row notify-fields">
        <label className="field">
          <span className="field__label">{t('Ganztägige Aufgaben')}</span>
          <select
            className="input"
            value={allDayOff ? '' : String(prefs.allday_reminder_days_before)}
            onChange={(e) =>
              void save(
                e.target.value === ''
                  ? { allday_reminder_time: null }
                  : {
                      allday_reminder_days_before: Number(e.target.value),
                      ...(allDayOff ? { allday_reminder_time: DEFAULT_ALLDAY_TIME } : {}),
                    },
              )
            }
          >
            <option value="">{t('Keine Erinnerung')}</option>
            {ALLDAY_DAY_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {t(o.label)}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span className="field__label">{t('um')}</span>
          <input
            type="time"
            className="input"
            disabled={allDayOff}
            value={prefs.allday_reminder_time ?? ''}
            onChange={(e) => e.target.value && void save({ allday_reminder_time: e.target.value })}
          />
        </label>
      </div>
    </div>
  );
}

const DEFAULT_SUMMARY_TIME = '07:30';

/** The morning summary (D-164): one message at a chosen time with what is due today. */
function DailySummary() {
  const me = useSession()!.user;
  // An older server does not know the setting; then there is nothing to show.
  if (me.daily_summary_time === undefined) return null;
  const time = me.daily_summary_time;
  const save = async (daily_summary_time: string | null) => {
    try {
      const user = await api<Me>('PATCH', '/me', { daily_summary_time });
      setSession({ ...getSession()!, user });
      showToast(t('Gespeichert'));
    } catch (err) {
      showToast(failure(err), 'error');
    }
  };
  return (
    <div className="notify-block">
      <h3>{t('Morgen-Zusammenfassung')}</h3>
      <label className="toggle">
        <input type="checkbox" checked={time !== null} onChange={(e) => void save(e.target.checked ? DEFAULT_SUMMARY_TIME : null)} />
        <span>{t('Jeden Tag eine Übersicht, was heute ansteht')}</span>
      </label>
      {time !== null && (
        <div className="form-row notify-fields">
          <label className="field">
            <span className="field__label">{t('um')}</span>
            <input type="time" className="input" value={time} onChange={(e) => e.target.value && void save(e.target.value)} />
          </label>
        </div>
      )}
      <p className="hint">
        {t('Nur an Tagen, an denen etwas fällig oder überfällig ist. In der Ruhezeit eines Geräts kommt sie dort nicht.')}
      </p>
    </div>
  );
}

/** Desktop app: start with the computer, hidden in the tray (concept: Autostart, Tray-Symbol). */
function Autostart() {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  useEffect(() => {
    autostart.isEnabled().then(setEnabled, () => setEnabled(null));
  }, []);
  const toggle = async (on: boolean) => {
    try {
      if (on) await autostart.enable();
      else await autostart.disable();
      setEnabled(await autostart.isEnabled());
    } catch {
      showToast(t('Der Autostart ließ sich nicht ändern.'), 'error');
    }
  };
  return (
    <div className="notify-block">
      <h3>{t('Programmstart')}</h3>
      <label className="toggle">
        <input type="checkbox" checked={enabled ?? false} disabled={enabled === null} onChange={(e) => void toggle(e.target.checked)} />
        <span>{t('Mit dem Rechner starten')}</span>
      </label>
      <p className="hint">{t('Mantado startet dann unsichtbar im Hintergrund, damit Erinnerungen kommen. Das Fenster öffnest du über das Symbol in der Leiste.')}</p>
    </div>
  );
}
