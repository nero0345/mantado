// A time or date input that keeps what is being typed and saves a finished value (D-182, D-207).
//
// A controlled <input type="time"> bound straight to the saved value loses half-typed input when
// it renders again, and WebKitGTK (Linux app) reports the value only when the field loses focus.
// So the field keeps its own draft, saves a complete time shortly after typing stops or when the
// field is left, and saves an empty field only when it is left.
import { useEffect, useRef, useState } from 'react';

const COMMIT_DELAY_MS = 800;

export function isCompleteTime(value: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d(\.\d+)?)?$/.test(value);
}

/** While a year is being typed, browsers report "0002-05-01", "0020-05-01" and so on. */
export function isCompleteDate(value: string): boolean {
  return /^[1-9]\d{3}-\d{2}-\d{2}$/.test(value);
}

/** "07:00:00" from some browsers → "07:00", as the server stores it. */
export function shortTime(value: string): string {
  return value.slice(0, 5);
}

const complete = { time: isCompleteTime, date: isCompleteDate };
const stored = { time: shortTime, date: (value: string) => value };

export function TimeField({
  type = 'time',
  required,
  min,
  value,
  onCommit,
  disabled,
  label,
  className = 'input',
}: {
  type?: 'time' | 'date';
  /** Cannot be emptied: the saved value comes back. */
  required?: boolean;
  min?: string;
  value: string | null;
  onCommit: (value: string | null) => void;
  disabled?: boolean;
  label?: string;
  className?: string;
}) {
  const [draft, setDraft] = useState(value ?? '');
  const focused = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef({ draft, value, onCommit });
  latest.current = { draft, value, onCommit };

  // A new saved value (from the server, another tab) shows unless the field is being edited.
  useEffect(() => {
    if (!focused.current) setDraft(value ?? '');
  }, [value]);

  const commit = (v: string) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const next = v && complete[type](v) ? stored[type](v) : v ? null : '';
    if (next === null || (required && !next)) return; // half typed: wait
    const saved = latest.current.value ?? '';
    if (next !== saved) latest.current.onCommit(next || null);
  };

  // Leaving the page while a value waits still saves it.
  useEffect(
    () => () => {
      if (timer.current) commit(latest.current.draft);
    },
    [],
  );

  return (
    <input
      type={type}
      min={min}
      className={className}
      value={draft}
      disabled={disabled}
      aria-label={label}
      onFocus={() => (focused.current = true)}
      onChange={(e) => {
        const v = e.target.value;
        setDraft(v);
        if (timer.current) clearTimeout(timer.current);
        timer.current = v && complete[type](v) ? setTimeout(() => commit(v), COMMIT_DELAY_MS) : null;
      }}
      onBlur={(e) => {
        focused.current = false;
        const v = e.target.value;
        // Left with one part missing: nothing was meant to be deleted.
        if (e.target.validity.badInput || (v ? !complete[type](v) : required)) {
          if (timer.current) clearTimeout(timer.current);
          timer.current = null;
          return setDraft(value ?? '');
        }
        commit(v);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') commit(e.currentTarget.value);
      }}
    />
  );
}
