// Repeat rule of a task (phase 7, D-089). The rule always names weekday, day or month
// explicitly, taken from the due date, so a series does not drift.
import { useEffect, useState } from 'react';
import { MAX_INTERVAL, MAX_ROTATION, nextInRotation, describeRule, emptyRule, formatRule, isoWeekday, nextDueDate, parseRule, ruleForDate, toLocalDate, type Frequency, type RecurrenceRule, type Task, type TaskFields, t, N_, ordinal, WEEKDAY_SHORT, WEEKDAY_LONG } from '@family-tasks/shared';
import { useUsers } from '../lib/hooks.ts';
import { formatRelativeDate } from '../lib/format.ts';
import { HELP_LINKS } from '@family-tasks/shared';
import { HelpHint } from './Help.tsx';
import { TimeField } from './TimeField.tsx';

const FREQ_OPTIONS: { value: Frequency | ''; label: string }[] = [
  { value: '', label: N_('Nie') },
  { value: 'daily', label: N_('Täglich') },
  { value: 'weekly', label: N_('Wöchentlich') },
  { value: 'monthly', label: N_('Monatlich') },
  { value: 'yearly', label: N_('Jährlich') },
];
const UNITS: Record<Frequency, [string, string]> = {
  daily: [N_('Tag'), N_('Tage')],
  weekly: [N_('Woche'), N_('Wochen')],
  monthly: [N_('Monat'), N_('Monate')],
  yearly: [N_('Jahr'), N_('Jahre')],
};

/** The ways a monthly rule can follow a date: same day, same weekday of the month, last day. */
function monthlyOptions(date: string): { key: string; label: string; apply: (r: RecurrenceRule) => RecurrenceRule }[] {
  const day = Number(date.slice(8, 10));
  const weekday = isoWeekday(date);
  const nth = Math.ceil(day / 7);
  const lastDay = new Date(Number(date.slice(0, 4)), Number(date.slice(5, 7)), 0).getDate();
  const options: { key: string; label: string; apply: (r: RecurrenceRule) => RecurrenceRule }[] = [
    { key: `d${day}`, label: t('am {day}', { day: ordinal(day) }), apply: (r) => ({ ...r, monthDay: day, nthWeekday: null }) },
  ];
  if (nth <= 4) {
    options.push({
      key: `w${nth}${weekday}`,
      label: t('am {n} {weekday}', { n: ordinal(nth), weekday: t(WEEKDAY_LONG[weekday - 1]!) }),
      apply: (r) => ({ ...r, monthDay: null, nthWeekday: { n: nth, weekday } }),
    });
  }
  if (day + 7 > lastDay) {
    options.push({
      key: `w-1${weekday}`,
      label: t('am letzten {weekday}', { weekday: t(WEEKDAY_LONG[weekday - 1]!) }),
      apply: (r) => ({ ...r, monthDay: null, nthWeekday: { n: -1, weekday } }),
    });
  }
  if (day === lastDay) {
    options.push({ key: 'd-1', label: t('am letzten Tag'), apply: (r) => ({ ...r, monthDay: -1, nthWeekday: null }) });
  }
  return options;
}

function monthlyKey(rule: RecurrenceRule): string {
  if (rule.nthWeekday) return `w${rule.nthWeekday.n}${rule.nthWeekday.weekday}`;
  return `d${rule.monthDay ?? ''}`;
}

/**
 * Who takes turns (D-208): tapping people puts them in order. The next task of the series goes to
 * the one after whoever has it now.
 */
function RotationEditor({ task, disabled, me, onChange }: { task: Task; disabled: boolean; me: string; onChange: (f: TaskFields) => void }) {
  const users = useUsers();
  const ids = task.rotation_ids ?? [];
  const people = users.filter((u) => !u.disabled || ids.includes(u.id));
  if (disabled ? ids.length < 2 : people.length < 2) return null;
  const name = (id: string) => users.find((u) => u.id === id)?.display_name ?? '?';

  const toggle = (id: string) => {
    let next = ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id];
    // The first tap on someone else: whoever has the task now starts.
    if (ids.length === 0 && task.assignee_id && task.assignee_id !== id) next = [task.assignee_id, id];
    if (next.length > MAX_ROTATION) return;
    const takesPart = task.assignee_id !== null && next.includes(task.assignee_id);
    onChange({ rotation_ids: next, ...(next.length >= 2 && !takesPart ? { assignee_id: next[0]! } : {}) });
  };
  const upcoming = nextInRotation(ids, task.assignee_id, (id) => !users.find((u) => u.id === id)?.disabled);

  return (
    <div className="recurrence__rotation">
      <span className="field__label" id={`rotation-${task.id}`}>
        {t('Reihum zuweisen')} <HelpHint id={HELP_LINKS.rotation} />
      </span>
      <div className="chips" role="group" aria-labelledby={`rotation-${task.id}`}>
        {people.map((u) => {
          const at = ids.indexOf(u.id);
          return (
            <button key={u.id} type="button" className={`chip chip--select${at >= 0 ? ' is-active' : ''}`} aria-pressed={at >= 0} disabled={disabled} onClick={() => toggle(u.id)}>
              {at >= 0 && <span className="rotation__place">{at + 1}.</span>} {u.id === me ? t('{name} (ich)', { name: u.display_name }) : u.display_name}
            </button>
          );
        })}
      </div>
      <p className="hint">
        {ids.length === 0
          ? t('Tippe die Personen in der Reihenfolge an, in der sie dran sind.')
          : ids.length === 1
            ? t('Wähle noch jemanden aus, damit gewechselt wird.')
            : upcoming === task.assignee_id
              ? t('Als Nächstes wieder {name}.', { name: name(upcoming!) })
              : t('Als Nächstes ist {name} an der Reihe.', { name: name(upcoming!) })}
      </p>
    </div>
  );
}

export function RecurrenceEditor({ task, disabled, me, onChange }: { task: Task; disabled: boolean; me: string; onChange: (f: TaskFields) => void }) {
  const today = toLocalDate(new Date());
  const rule = parseRule(task.recurrence);
  const unknown = task.recurrence !== null && rule === null;
  const date = task.due_date ?? today;
  const [interval, setIntervalText] = useState(String(rule?.interval ?? 1));
  useEffect(() => setIntervalText(String(rule?.interval ?? 1)), [rule?.interval]);

  const save = (next: RecurrenceRule | null) => {
    const fields: TaskFields = { recurrence: next ? formatRule(next) : null };
    // A series needs a start; without a date it starts today.
    if (next && !task.due_date) fields.due_date = today;
    if (!next && task.rotation_ids?.length) fields.rotation_ids = [];
    onChange(fields);
  };
  const setFreq = (freq: Frequency | '') => {
    if (!freq) return save(null);
    const keep = { interval: rule?.interval ?? 1, until: rule?.until ?? null };
    save(rule?.fromDone ? { ...emptyRule(freq), ...keep, fromDone: true } : { ...ruleForDate(freq, date), ...keep });
  };
  const commitInterval = () => {
    if (!rule) return;
    const n = Math.min(MAX_INTERVAL, Math.max(1, Math.round(Number(interval)) || 1));
    setIntervalText(String(n));
    if (n !== rule.interval) save({ ...rule, interval: n });
  };
  const toggleDay = (day: number) => {
    if (!rule) return;
    const days = rule.weekdays.includes(day) ? rule.weekdays.filter((d) => d !== day) : [...rule.weekdays, day].sort((a, b) => a - b);
    if (days.length) save({ ...rule, weekdays: days });
  };
  const setFromDone = (fromDone: boolean) => {
    if (!rule) return;
    const keep = { interval: rule.interval, until: rule.until, fromDone };
    save(fromDone ? { ...emptyRule(rule.freq), ...keep } : { ...ruleForDate(rule.freq, date), ...keep });
  };

  const next = rule ? nextDueDate(rule, task.due_date, today) : null;
  const units = rule ? UNITS[rule.freq] : null;
  const months = rule?.freq === 'monthly' && !rule.fromDone ? monthlyOptions(date) : [];

  return (
    <div className="field recurrence">
      <label className="field__label" htmlFor={`recurrence-${task.id}`}>
        {t('Wiederholung')} <HelpHint id={HELP_LINKS.recurrence} />
      </label>
      <div className="form-row recurrence__row">
        <select
          id={`recurrence-${task.id}`}
          className="input"
          value={unknown ? 'unknown' : (rule?.freq ?? '')}
          disabled={disabled}
          onChange={(e) => setFreq(e.target.value as Frequency | '')}
        >
          {unknown && <option value="unknown">{t('Unbekannte Regel')}</option>}
          {FREQ_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {t(o.label)}
            </option>
          ))}
        </select>
        {rule && units && (
          <label className="recurrence__interval">
            {t('alle')}
            <input
              type="number"
              className="input"
              min={1}
              max={MAX_INTERVAL}
              value={interval}
              disabled={disabled}
              aria-label={t('Abstand')}
              onChange={(e) => setIntervalText(e.target.value)}
              onBlur={commitInterval}
              onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
            />
            {t(Number(interval) === 1 ? units[0] : units[1])}
          </label>
        )}
      </div>

      {rule?.freq === 'weekly' && !rule.fromDone && (
        <div className="chips" role="group" aria-label={t('Wochentage')}>
          {WEEKDAY_SHORT.map((label, i) => {
            const on = rule.weekdays.includes(i + 1);
            return (
              <button
                key={label}
                type="button"
                className={`chip chip--select${on ? ' is-active' : ''}`}
                aria-pressed={on}
                disabled={disabled || (on && rule.weekdays.length === 1)}
                onClick={() => toggleDay(i + 1)}
              >
                {t(label)}
              </button>
            );
          })}
        </div>
      )}

      {months.length > 1 && rule && (
        <select
          className="input"
          aria-label={t('Tag im Monat')}
          value={monthlyKey(rule)}
          disabled={disabled}
          onChange={(e) => {
            const option = months.find((o) => o.key === e.target.value);
            if (option) save(option.apply(rule));
          }}
        >
          {!months.some((o) => o.key === monthlyKey(rule)) && <option value={monthlyKey(rule)}>{describeRule(rule)}</option>}
          {months.map((o) => (
            <option key={o.key} value={o.key}>
              {o.label}
            </option>
          ))}
        </select>
      )}

      {rule && (
        <div className="recurrence__options">
          <label className="toggle">
            <input type="checkbox" checked={rule.fromDone} disabled={disabled} onChange={(e) => setFromDone(e.target.checked)} />
            <span>{t('ab dem Tag des Erledigens zählen')}</span>
          </label>
          <label className="recurrence__until">
            {t('Endet')}
            <TimeField
              type="date"
              value={rule.until}
              min={task.due_date ?? undefined}
              disabled={disabled}
              label={t('Endet am')}
              onCommit={(until) => save({ ...rule, until })}
            />
          </label>
        </div>
      )}

      {rule && (
        <p className="hint">
          {describeRule(rule)} · {next ? t('nach dem Erledigen wieder {date}', { date: formatRelativeDate(next, today) }) : t('danach endet die Serie')}
        </p>
      )}
      {rule && <RotationEditor task={task} disabled={disabled} me={me} onChange={onChange} />}
      {unknown && <p className="hint">{t('Diese Regel kann Mantado nicht anzeigen. Eine neue Auswahl ersetzt sie.')}</p>}
    </div>
  );
}
