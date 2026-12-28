// Calendar as an overview, not a diary (D-093): the day is a list, week and three weeks are
// grids of whole weeks listing every task of a day, "7 Tage" one row from today (D-101). A time is a hint ("gegen 17:00"), so there is
// no hour grid. Tapping the free space of a day creates a task there; dragging a task to another
// day moves it (D-195). Without a mouse the date is changed in the task or with "Verschieben".
import { useEffect, useMemo, useRef, useState, type CSSProperties, type DragEvent } from 'react';
import { useLocation } from 'wouter';
import { CalendarDays, ChevronLeft, ChevronRight, LayoutGrid, List } from 'lucide-react';
import { addDays, calendarWeeks, daysFrom, parseLocalDate, periodRange, shiftPeriod, tasksByDate, weekRows, type CalendarMode, type CalendarScope, type LocalDate, textOn, type Task, t, intlLocale, language } from '@family-tasks/shared';
import { SameTaskHint, useSameTasks } from '../components/SameTask.tsx';
import { Avatar, Dialog, Segmented } from '../components/common.tsx';
import { TaskRow, type RowContext } from '../components/TaskRow.tsx';
import { MotionList, useRowContext } from '../components/TaskList.tsx';
import { createTask } from '../lib/actions.ts';
import { bulkUpdate, mayChange } from '../lib/bulk.ts';
import { formatRelativeDate, userName, shownColor } from '../lib/format.ts';
import { useActiveTasks } from '../lib/hooks.ts';
import { openTask } from '../lib/ui-state.ts';
import { WaveHeader } from '../components/PageHeader.tsx';

const MODES: CalendarMode[] = ['day', 'days7', 'week', 'weeks3'];
const MODE_KEY = 'mantado.calendarMode';
const SCOPE_KEY = 'mantado.calendarScope';
/** "7 Tage" as grid (default) or as a list per day (D-101). */
const LAYOUT_KEY = 'mantado.calendar7Layout';
type DaysLayout = 'grid' | 'list';

function stored<T extends string>(key: string, allowed: readonly T[], fallback: T): T {
  try {
    const v = localStorage.getItem(key) as T | null;
    return v && allowed.includes(v) ? v : fallback;
  } catch {
    return fallback;
  }
}

function remember(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // private mode: not remembered
  }
}

const dayTitle = new Intl.DateTimeFormat(intlLocale(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const shortDay = new Intl.DateTimeFormat(intlLocale(), { day: 'numeric', month: 'short' });
const monthShort = new Intl.DateTimeFormat(intlLocale(), { month: 'short' });
const weekdayShort = new Intl.DateTimeFormat(intlLocale(), { weekday: 'short' });
const dropDay = new Intl.DateTimeFormat(intlLocale(), { weekday: 'short', day: 'numeric', month: 'numeric' });
const weekdayLong = new Intl.DateTimeFormat(intlLocale(), { weekday: 'long' });

/** "Heute" / "Morgen" / "Gestern", otherwise the weekday. */
function dayName(date: LocalDate, today: LocalDate): string {
  const near = date === today || date === addDays(today, 1) || date === addDays(today, -1);
  return near ? formatRelativeDate(date, today) : weekdayLong.format(parseLocalDate(date));
}

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

function isoWeekNumber(date: LocalDate): number {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  const thursday = new Date(Date.UTC(y, m - 1, d));
  thursday.setUTCDate(thursday.getUTCDate() + 3 - ((thursday.getUTCDay() + 6) % 7));
  const yearStart = Date.UTC(thursday.getUTCFullYear(), 0, 1);
  return Math.ceil(((thursday.getTime() - yearStart) / 86_400_000 + 1) / 7);
}

function periodTitle(date: LocalDate, mode: CalendarMode): string {
  if (mode === 'day') return dayTitle.format(parseLocalDate(date));
  const { from, to } = periodRange(date, mode);
  if (mode === 'days7') {
    // "5.–11. Dez." within a month, otherwise "29. Dez. – 4. Jan."
    const sameMonth = from.slice(0, 7) === to.slice(0, 7);
    return sameMonth
      ? `${Number(from.slice(8))}${language() === 'de' ? '.' : ''}–${shortDay.format(parseLocalDate(to))}`
      : `${shortDay.format(parseLocalDate(from))} – ${shortDay.format(parseLocalDate(to))}`;
  }
  const weeks = weekRows(mode) ?? 1;
  const kw = weeks === 1 ? t('KW {n}', { n: isoWeekNumber(from) }) : t('KW {from}–{to}', { from: isoWeekNumber(from), to: isoWeekNumber(to) });
  return `${kw} · ${shortDay.format(parseLocalDate(from))} – ${shortDay.format(parseLocalDate(to))}`;
}


/** Opens the browser's date picker; where showPicker is missing, a click on the field does it. */
function openPicker(input: HTMLInputElement | null): void {
  if (!input) return;
  try {
    input.showPicker();
  } catch {
    input.focus();
    input.click();
  }
}

/** Redirect /calendar to the remembered mode and today. */
export function CalendarRedirect() {
  const ctx = useRowContext();
  const [, navigate] = useLocation();
  useEffect(() => {
    navigate(`/calendar/${stored(MODE_KEY, MODES, 'week')}/${ctx.today}`, { replace: true });
  }, []);
  return null;
}

interface Draft {
  date: LocalDate;
  time: string | null;
}

export function CalendarPage({ mode: rawMode, date: rawDate }: { mode: string; date: string }) {
  const ctx = useRowContext();
  const tasks = useActiveTasks();
  const [, navigate] = useLocation();
  const [scope, setScope] = useState<CalendarScope>(() => stored(SCOPE_KEY, ['all', 'mine'] as const, 'all'));
  const [draft, setDraft] = useState<Draft | null>(null);
  const [layout, setLayout] = useState<DaysLayout>(() => stored(LAYOUT_KEY, ['grid', 'list'] as const, 'grid'));
  const jump = useRef<HTMLInputElement>(null);

  const mode: CalendarMode = MODES.includes(rawMode as CalendarMode) ? (rawMode as CalendarMode) : 'week';
  const date = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : ctx.today;
  const go = (nextMode: CalendarMode, nextDate: LocalDate) => {
    remember(MODE_KEY, nextMode);
    navigate(`/calendar/${nextMode}/${nextDate}`);
  };

  const { from, to } = periodRange(date, mode);
  const byDate = useMemo(() => tasksByDate(tasks, from, to, ctx.me, scope), [tasks, from, to, ctx.me, scope]);

  return (
    <>
      <WaveHeader title={t('Kalender')} />
      <div className="page page--calendar">
        <div className="page__header cal-header">
          <div className="cal-nav">
            <button className="icon-btn" onClick={() => go(mode, shiftPeriod(date, mode, -1))} aria-label={t('Zurück')}>
              <ChevronLeft size={20} />
            </button>
            <button className="btn btn--secondary btn--sm" onClick={() => go(mode, ctx.today)}>
              {t('Heute')}
            </button>
            <button className="icon-btn" onClick={() => go(mode, shiftPeriod(date, mode, 1))} aria-label={t('Weiter')}>
              <ChevronRight size={20} />
            </button>
            <button
              type="button"
              className="cal-nav__title"
              onClick={() => openPicker(jump.current)}
              title={t('Zu einem Datum springen')}
              aria-label={t('{period}, zu einem Datum springen', { period: periodTitle(date, mode) })}
            >
              {periodTitle(date, mode)}
              <CalendarDays size={16} aria-hidden />
            </button>
            <input
              ref={jump}
              type="date"
              className="cal-nav__picker"
              tabIndex={-1}
              aria-hidden
              value={date}
              onChange={(e) => e.target.value && go(mode, e.target.value)}
            />
          </div>
          <span className="spacer" />
          <Segmented
            label={t('Ansicht')}
            value={mode}
            onChange={(m) => go(m, m === 'days7' && from <= ctx.today && ctx.today <= to ? ctx.today : date)}
            options={[
              { value: 'day', label: capitalize(t('Tag')) },
              { value: 'days7', label: t('7 Tage') },
              { value: 'week', label: capitalize(t('Woche')) },
              { value: 'weeks3', label: t('3 Wochen') },
            ]}
          />
          {mode === 'days7' && (
            <button
              type="button"
              className="icon-btn cal-layout"
              onClick={() => {
                const next = layout === 'grid' ? 'list' : 'grid';
                setLayout(next);
                remember(LAYOUT_KEY, next);
              }}
              aria-label={layout === 'grid' ? t('Als Liste zeigen') : t('Als Raster zeigen')}
              title={layout === 'grid' ? t('Als Liste zeigen') : t('Als Raster zeigen')}
            >
              {layout === 'grid' ? <List size={20} /> : <LayoutGrid size={20} />}
            </button>
          )}
          <Segmented
            label={t('Welche Aufgaben')}
            value={scope}
            onChange={(s) => {
              setScope(s);
              remember(SCOPE_KEY, s);
            }}
            options={[
              { value: 'all', label: t('Alle') },
              { value: 'mine', label: t('Meine') },
            ]}
          />
        </div>

        {mode === 'day' || (mode === 'days7' && layout === 'list') ? (
          // "7 Tage" can also be a list per day: titles stay whole, swiping works (D-101).
          <Agenda
            days={mode === 'day' ? [date] : daysFrom(date, 7)}
            byDate={byDate}
            ctx={ctx}
            onCreate={(d) => setDraft({ date: d, time: null })}
          />
        ) : (
          <WeeksView
            weeks={calendarWeeks(date, mode)}
            byDate={byDate}
            ctx={ctx}
            onDay={(d) => go('day', d)}
            onCreate={(d) => setDraft({ date: d, time: null })}
          />
        )}

        {draft && <CreateDialog draft={draft} today={ctx.today} onClose={() => setDraft(null)} />}
      </div>
    </>
  );
}

// ---------------------------------------------------------------- shared

function blockStyle(task: Task, ctx: RowContext): CSSProperties {
  const topic = task.topic_id ? ctx.topics.get(task.topic_id) : undefined;
  const text = topic?.color ? textOn(topic.color) : null;
  return {
    '--event-color': shownColor(topic?.color, 'var(--primary)'),
    '--event-solid': topic?.color ?? 'var(--primary)',
    '--on-event': text ?? 'var(--on-primary)',
    // Hovering moves away from the text colour, so it stays readable.
    '--event-shade': text === '#000000' ? 'white' : 'black',
  } as CSSProperties;
}

function EventLabel({ task, ctx, time }: { task: Task; ctx: RowContext; time?: string }) {
  const other = task.assignee_id && task.assignee_id !== ctx.me;
  return (
    <>
      {time && <span className="event__time">{time}</span>}
      <span className="event__title">{task.title}</span>
      {other && <Avatar id={task.assignee_id!} name={userName(ctx.users, task.assignee_id)} size={16} photo={ctx.users.get(task.assignee_id!)?.avatar} />}
    </>
  );
}

/** The day view, and "7 Tage" as a list: each day's tasks as a normal list, without times on a grid. */
function Agenda({
  days,
  byDate,
  ctx,
  onCreate,
}: {
  days: LocalDate[];
  byDate: Map<LocalDate, Task[]>;
  ctx: RowContext;
  onCreate: (d: LocalDate) => void;
}) {
  return (
    <div className="agenda">
      {days.map((d) => {
        const list = byDate.get(d) ?? [];
        return (
          <section key={d} className="section">
            <h2 className="section__header">
              <span className="section__toggle">
                <span className={`section__title${d === ctx.today ? ' is-today' : ''}`}>{dayName(d, ctx.today)}</span>
                <span className="section__subtitle">{shortDay.format(parseLocalDate(d))}</span>
              </span>
              <span className="spacer" />
              <button className="btn btn--sm btn--secondary" onClick={() => onCreate(d)} aria-label={t('Aufgabe am {date} anlegen', { date: d })}>
                +
              </button>
            </h2>
            {list.length > 0 ? (
              <MotionList>
                {list.map((t) => (
                  <TaskRow key={t.id} task={t} ctx={ctx} />
                ))}
              </MotionList>
            ) : (
              <p className="agenda__empty">{t('Nichts geplant.')}</p>
            )}
          </section>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------- weeks

/** Two or three week rows; every task of a day is listed, a row grows with its fullest day. */
function WeeksView({
  weeks,
  byDate,
  ctx,
  onDay,
  onCreate,
}: {
  weeks: LocalDate[][];
  byDate: Map<LocalDate, Task[]>;
  ctx: RowContext;
  onDay: (d: LocalDate) => void;
  onCreate: (d: LocalDate) => void;
}) {
  const [dragging, setDragging] = useState<Task | null>(null);
  const [over, setOver] = useState<LocalDate | null>(null);
  const end = () => {
    setDragging(null);
    setOver(null);
  };
  const accepts = (d: LocalDate) => dragging !== null && dragging.due_date !== d;
  const onDrop = (d: LocalDate) => (e: DragEvent) => {
    e.preventDefault();
    if (dragging && accepts(d)) {
      const message = t('Verschoben auf {date}', { date: dropDay.format(parseLocalDate(d)) });
      void bulkUpdate([dragging], () => ({ due_date: d }), () => message);
    }
    end();
  };
  return (
    <div className="cal-weeks" role="grid" aria-label={weeks.length === 1 ? t('{n} Tage', { n: weeks[0]!.length }) : t('{n} Wochen', { n: weeks.length })} style={{ '--weeks': weeks.length } as CSSProperties}>
      <div className="cal-weeks__head" role="row">
        {weeks[0]!.map((d) => (
          <span key={d} role="columnheader">
            {weekdayShort.format(parseLocalDate(d))}
          </span>
        ))}
      </div>
      {weeks.map((week) => (
        <div key={week[0]} className="cal-weeks__row" role="row">
          {week.map((d) => {
            const list = byDate.get(d) ?? [];
            return (
              <div
                key={d}
                role="gridcell"
                className={`cal-cell${d < ctx.today ? ' is-past' : ''}${d === ctx.today ? ' is-today' : ''}${over === d && accepts(d) ? ' is-over' : ''}`}
                data-date={d}
                onDragOver={(e) => {
                  if (!accepts(d)) return;
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                  if (over !== d) setOver(d);
                }}
                onDragLeave={(e) => {
                  if (over === d && !e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(null);
                }}
                onDrop={onDrop(d)}
                onClick={(e) => e.target === e.currentTarget && onCreate(d)}
                title={t('Aufgabe anlegen')}
              >
                <button className="cal-cell__num" onClick={() => onDay(d)} aria-label={t('Tag {date} öffnen', { date: d })}>
                  {Number(d.slice(8))}
                  {(Number(d.slice(8)) === 1 || d === week[0]) && <span className="cal-cell__month">{language() === 'de' ? '. ' : ' '}{monthShort.format(parseLocalDate(d))}</span>}
                </button>
                {list.map((task) => (
                  // Not a <button>: Firefox does not start a drag from one.
                  <div
                    key={task.id}
                    role="button"
                    tabIndex={0}
                    className={`event event--cell${task.due_time ? '' : ' event--allday'}${task.status === 'done' ? ' is-done' : ''}${dragging?.id === task.id ? ' is-dragging' : ''}`}
                    draggable={task.status !== 'done' && mayChange(task, 'date')}
                    onDragStart={(e) => {
                      e.dataTransfer.setData('text/plain', task.title);
                      e.dataTransfer.effectAllowed = 'move';
                      setDragging(task);
                    }}
                    onDragEnd={end}
                    onKeyDown={(e) => {
                      if (e.key !== 'Enter' && e.key !== ' ') return;
                      e.preventDefault();
                      openTask(task.id);
                    }}
                    style={blockStyle(task, ctx)}
                    onClick={() => openTask(task.id)}
                    title={task.due_time ? t('gegen {time}: {title}', { time: task.due_time, title: task.title }) : task.title}
                  >
                    <EventLabel task={task} ctx={ctx} time={task.due_time ?? undefined} />
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- create

function CreateDialog({ draft, today, onClose }: { draft: Draft; today: LocalDate; onClose: () => void }) {
  const [title, setTitle] = useState('');
  const [time, setTime] = useState(draft.time ?? '');
  const same = useSameTasks(title);
  const input = useRef<HTMLInputElement>(null);
  // showModal() focuses the first button; the title field is what you want to type into.
  useEffect(() => {
    const id = setTimeout(() => input.current?.focus(), 0);
    return () => clearTimeout(id);
  }, []);
  const when = `${formatRelativeDate(draft.date, today)}, ${time ? t('{time} Uhr', { time }) : t('ganztägig')}`;
  return (
    <Dialog title={t('Neue Aufgabe')} onClose={onClose}>
      <form
        className="cal-create"
        onSubmit={(e) => {
          e.preventDefault();
          const value = title.trim();
          if (!value || same.stop()) return;
          void createTask({ title: value, due_date: draft.date, due_time: time || null }).then((t) => openTask(t.id));
          onClose();
        }}
      >
        <p className="hint">{when}</p>
        <input
          ref={input}
          className="input"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder={t('Was steht an?')}
          aria-label={t('Titel')}
          maxLength={500}
        />
        <SameTaskHint same={same} onOpen={onClose} />
        <label className="field">
          <span className="field__label">{t('Uhrzeit (leer = ganztägig)')}</span>
          <input type="time" className="input" value={time} onChange={(e) => setTime(e.target.value)} />
        </label>
        <div className="form__actions">
          <button type="button" className="btn btn--secondary" onClick={onClose}>
            {t('Abbrechen')}
          </button>
          <button className="btn btn--primary" disabled={!title.trim()}>
            {same.asked ? t('Trotzdem anlegen') : t('Anlegen')}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

