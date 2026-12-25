// My own reminders for one task (private, synced to my other devices).
// "Standard" follows my profile defaults, "Keine" switches them off, "Eigene" picks lead times
// and/or fixed points in time.
import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { X } from 'lucide-react';
import { describeDue, epochToZoned, REPEAT_OPTIONS, isDelegatedByMe, isRelevantForMe, reminderPrefsOf, remindersForTask, type Me, type ReminderItem, type Task, t } from '@family-tasks/shared';
import { setReminders } from '../lib/actions.ts';
import { db } from '../lib/db.ts';
import { householdTimeZone } from '../lib/notifications.ts';
import { Segmented } from './common.tsx';
import { ALLDAY_DAY_OPTIONS, LEAD_OPTIONS } from './NotificationSettings.tsx';

type Mode = 'default' | 'none' | 'custom';

const OFFSETS = [0, 5, 15, 30, 60, 1440];

function leadText(min: number): string {
  if (min === 0) return t('zum Termin');
  const label = LEAD_OPTIONS.find((o) => o.value === min)?.label;
  return label ? t(label) : t('{n} Minuten vorher', { n: min });
}

function chipText(min: number): string {
  if (min === 0) return t('Zum Termin');
  if (min < 60) return t('{n} Min.', { n: min });
  if (min < 1440) return t('{n} Std.', { n: min / 60 });
  return t('{n} Tag', { n: min / 1440 });
}

const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

function allDayText(daysBefore: number): string {
  const label = ALLDAY_DAY_OPTIONS.find((o) => o.value === daysBefore)?.label;
  return label ? t(label) : t('{n} Tage vorher', { n: daysBefore });
}

function defaultText(task: Task, me: Me): string {
  const mine = isRelevantForMe(task, me.id) && !isDelegatedByMe(task, me.id);
  if (!mine) return t('Standard: keine, du erledigst die Aufgabe nicht selbst.');
  if (!task.due_date) return t('Standard: keine, die Aufgabe hat kein Datum.');
  const prefs = reminderPrefsOf(me);
  if (task.due_time) {
    const lead = prefs.default_reminder_min;
    return lead === null ? t('Standard: keine (in den Einstellungen abgeschaltet).') : t('Standard: {lead}.', { lead: leadText(lead) });
  }
  return prefs.allday_reminder_time
    ? t('Standard: {days} um {time} Uhr.', { days: lowerFirst(allDayText(prefs.allday_reminder_days_before)), time: prefs.allday_reminder_time })
    : t('Standard: keine für ganztägige Aufgaben (einstellbar unter Einstellungen).');
}

export function ReminderEditor({ task, me }: { task: Task; me: Me }) {
  const record = useLiveQuery(() => db.reminders.get(task.id), [task.id]);
  const items = record?.items ?? null;
  const repeat = record?.repeat_min ?? null;
  const mode: Mode = items === null ? 'default' : items.length === 0 ? 'none' : 'custom';
  const [customOpen, setCustomOpen] = useState(false);
  const [at, setAt] = useState('');
  const tz = householdTimeZone(me);
  const showCustom = mode === 'custom' || customOpen;

  const next = useMemo(() => {
    const now = Date.now();
    const upcoming = remindersForTask(task, items, me.id, reminderPrefsOf(me), tz).filter((r) => r.fire_at > now);
    if (!upcoming.length) return null;
    const z = epochToZoned(upcoming[0]!.fire_at, tz);
    return describeDue({ due_date: z.date, due_time: z.time }, now, tz);
  }, [task, items, me, tz]);

  const write = (value: ReminderItem[] | null) => void setReminders(task.id, { items: value });
  const offsets = (items ?? []).filter((i): i is { offset_min: number } => 'offset_min' in i).map((i) => i.offset_min);
  const fixed = (items ?? []).filter((i): i is { at: string } => 'at' in i);

  const toggleOffset = (min: number) => {
    const current = items ?? [];
    const has = offsets.includes(min);
    write(has ? current.filter((i) => !('offset_min' in i && i.offset_min === min)) : [...current, { offset_min: min }]);
  };

  return (
    <div className="field">
      <span className="field__label">{t('Meine Erinnerung')}</span>
      <Segmented
        label={t('Erinnerung')}
        value={showCustom ? 'custom' : mode}
        onChange={(m) => {
          setCustomOpen(m === 'custom');
          if (m === 'default') write(null);
          if (m === 'none') write([]);
        }}
        options={[
          { value: 'default', label: t('Standard') },
          { value: 'none', label: t('Keine') },
          { value: 'custom', label: t('Eigene') },
        ]}
      />
      {mode === 'default' && !customOpen && <p className="hint">{defaultText(task, me)}</p>}
      {showCustom && (
        <div className="reminder-custom">
          {task.due_time ? (
            <div className="chips" role="group" aria-label={t('Vorlauf')}>
              {OFFSETS.map((min) => {
                const on = offsets.includes(min);
                return (
                  <button key={min} type="button" className={`chip chip--select${on ? ' is-active' : ''}`} aria-pressed={on} onClick={() => toggleOffset(min)}>
                    {chipText(min)}
                  </button>
                );
              })}
            </div>
          ) : (
            <p className="hint">{t('Ohne Uhrzeit gibt es keinen Vorlauf, aber feste Zeitpunkte.')}</p>
          )}
          {fixed.length > 0 && (
            <ul className="reminder-list">
              {fixed.map((f) => (
                <li key={f.at}>
                  {t('{time} Uhr', { time: describeDue({ due_date: f.at.slice(0, 10), due_time: f.at.slice(11) }, Date.now(), tz) })}
                  <button
                    className="icon-btn icon-btn--sm"
                    aria-label={t('Zeitpunkt entfernen')}
                    onClick={() => write((items ?? []).filter((i) => !('at' in i && i.at === f.at)))}
                  >
                    <X size={14} />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="form-row">
            <input type="datetime-local" className="input" value={at} onChange={(e) => setAt(e.target.value)} aria-label={t('Fester Zeitpunkt')} />
            <button
              type="button"
              className="btn btn--secondary btn--sm"
              disabled={!at || fixed.some((f) => f.at === at.slice(0, 16))}
              onClick={() => {
                write([...(items ?? []), { at: at.slice(0, 16) }]);
                setAt('');
              }}
            >
              {t('Hinzufügen')}
            </button>
          </div>
        </div>
      )}
      {mode !== 'none' && (
        <label className="field field--inline">
          <span className="hint">{t('Wiederholen, bis erledigt')}</span>
          <select className="input input--inline input--compact" value={repeat ?? ''} onChange={(e) => void setReminders(task.id, { repeat_min: e.target.value ? Number(e.target.value) : null })}>
            <option value="">{t('Nein')}</option>
            {[...new Set([...REPEAT_OPTIONS, ...(repeat ? [repeat] : [])])].map((min) => (
              <option key={min} value={min}>
                {t('alle {n} Minuten', { n: min })}
              </option>
            ))}
          </select>
        </label>
      )}
      {next && <p className="hint">{t('Nächste Erinnerung: {time} Uhr', { time: next })}</p>}
    </div>
  );
}
