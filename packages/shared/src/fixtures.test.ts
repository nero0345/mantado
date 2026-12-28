/// <reference types="node" />
// Shared test cases for other implementations of the rules (Android app, Kotlin).
//
// The cases are computed with the TypeScript code and stored in packages/shared/fixtures/rules.json.
// This test fails when the file is out of date; regenerate it with
//   UPDATE_FIXTURES=1 npx vitest run packages/shared/src/fixtures.test.ts
// The Kotlin tests (apps/android) read the same file and must produce the same results.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { calendarWeeks, daysFrom, layoutDay, periodRange, shiftPeriod, tasksByDate, weekDays, weeksGrid, type CalendarMode } from './calendar.ts';
import { addDays, epochToZoned, isoWeekday, nextWeekStart, zonedTimeToEpoch } from './dates.ts';
import { HybridLogicalClock } from './hlc.ts';
import { parseQuickAdd, type QuickPartKind } from './quick-parse.ts';
import { dailySummary } from './summary.ts';
import { describeDay, describeDue, reminderMessage } from './notify-text.ts';
import { postponeDate, postponeLabels, type PostponeTarget } from './postpone.ts';
import { describeRule, followUpId, formatRule, nextDueDate, nextInRotation, parseRule, ruleForDate, skipDate } from './recurrence.ts';
import { isQuietTime, remindersForTask, type ReminderPrefs } from './reminders.ts';
import { DEFAULT_TASK_SEARCH, countInbox, isInInbox, normalizeSearchText, searchTasks, type TaskSearch } from './search.ts';
import { guessTopicIcon, TOPIC_ICONS } from './topic-icons.ts';
import { darkVariant } from './colors.ts';
import { guessSection, mergeShoppingItem, openItem, parseShoppingItem, rememberItems, suggestItems, sectionOf, shoppingKey, stepShoppingItem, withSectionOverride } from './shopping.ts';
import { linksIn, mentionedUsers, mentionName, mentionSuggestions, richText } from './rich-text.ts';
import { OWN_WORDS, SAME_MEANING, openTitles, sameOpenTasks, sameWords, titleWords } from './same-task.ts';
import { planTemplate, templateHasDates, templateItems } from './templates.ts';
import { weekReview } from './review.ts';
import { sharedTask } from './shared-text.ts';
import { sortKeyAfterAll, sortKeyBetween } from './sort.ts';
import { TASK_STATUSES, type ReminderItem, type Task, type TaskStatus, type Topic, type Uuid } from './types.ts';
import { buildInbox, buildKanban, buildStartView, buildTopicList, kanbanMove, subtasksOf, type TopicFilter } from './views.ts';

const FILE = fileURLToPath(new URL('../fixtures/rules.json', import.meta.url));
const TZ = 'Europe/Berlin';
const ME = '00000000-0000-4000-8000-00000000000a';
const OTHER = '00000000-0000-4000-8000-00000000000b';
const THIRD = '00000000-0000-4000-8000-00000000000c';

let n = 0;
function task(fields: Partial<Task>): Task {
  n++;
  const id = `10000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
  return {
    id,
    title: `Task ${n}`,
    description: null,
    topic_id: null,
    parent_id: null,
    label_ids: [],
    due_date: null,
    due_time: null,
    duration_min: null,
    location: null,
    priority: 0,
    status: 'open',
    done_at: null,
    creator_id: ME,
    assignee_id: null,
    recurrence: null,
    series_id: null,
    postpone_count: 0,
    sort_key: `a${String.fromCharCode(48 + (n % 10))}`,
    created_at: `2026-11-01T00:00:${String(n % 60).padStart(2, '0')}.000Z`,
    deleted_at: null,
    seq: n,
    access: 'full',
    ...fields,
  };
}

const ids = (tasks: Task[]) => tasks.map((t) => t.id);

function hlcCases() {
  // A clock driven by a scripted physical time; each step is a local event or a receive.
  let physical = 1_795_600_000_000;
  const clock = new HybridLogicalClock('node1', () => physical);
  const steps: { physical: number; op: 'now' | 'receive'; remote?: string; result: string }[] = [];
  const now = (p: number) => {
    physical = p;
    steps.push({ physical: p, op: 'now', result: clock.now() });
  };
  const receive = (p: number, remote: string) => {
    physical = p;
    clock.receive(remote);
    steps.push({ physical: p, op: 'receive', remote, result: clock.current() });
  };
  now(1_795_600_000_000);
  now(1_795_600_000_000);
  now(1_795_599_999_000); // clock went backwards
  receive(1_795_600_000_500, '001795600005000-000a-server');
  now(1_795_600_001_000);
  receive(1_795_600_010_000, '001795600002000-0003-server');
  receive(1_795_600_010_000, '001795600010000-0007-server');
  now(1_795_600_020_000);
  return { node: 'node1', start: null, steps };
}

function sortCases() {
  const between: { before: string | null; after: string | null; result: string }[] = [];
  const pairs: [string | null, string | null][] = [
    [null, null],
    ['a0', null],
    [null, 'a0'],
    ['a0', 'a1'],
    ['a0', 'a0V'],
    ['a1', 'a2'],
    ['Zz', 'a0'],
    ['a9', null],
    ['az', null],
    ['b00', null],
    ['a0', 'a0'], // invalid order: placed after
    ['a5', 'a3'],
  ];
  for (const [before, after] of pairs) between.push({ before, after, result: sortKeyBetween(before, after) });
  let key: string | null = null;
  const chain: string[] = [];
  for (let i = 0; i < 70; i++) {
    key = sortKeyBetween(key, null);
    chain.push(key);
  }
  const afterAll = [
    { keys: [] as string[], result: sortKeyAfterAll([]) },
    { keys: ['a0', 'a3', 'a1'], result: sortKeyAfterAll(['a0', 'a3', 'a1']) },
    { keys: ['', 'Zz'], result: sortKeyAfterAll(['', 'Zz']) },
  ];
  return { between, chain, after_all: afterAll };
}

function dateCases() {
  const add = [
    ['2026-11-21', 1],
    ['2026-11-30', 1],
    ['2026-12-31', 1],
    ['2027-03-01', -1],
    ['2028-02-28', 1],
    ['2026-03-29', 1],
    ['2026-10-25', -1],
    ['2026-11-21', -30],
  ].map(([date, days]) => ({ date, days, result: addDays(date as string, days as number) }));
  const week = ['2026-11-21', '2026-11-22', '2026-11-23', '2026-12-28'].map((date) => ({
    date,
    next_week: nextWeekStart(date),
    weekday: isoWeekday(date),
  }));
  const zoned = [
    ['2026-11-21', '10:00'],
    ['2026-07-01', '00:00'],
    ['2026-03-29', '02:30'], // skipped (spring forward)
    ['2026-03-29', '03:00'],
    ['2026-10-25', '02:30'], // repeated (fall back): first occurrence
    ['2026-10-25', '03:00'],
    ['2026-12-31', '23:59'],
  ].map(([date, time]) => {
    const epoch = zonedTimeToEpoch(date!, time!, TZ);
    return { date, time, epoch, back: epochToZoned(epoch, TZ) };
  });
  return { time_zone: TZ, add_days: add, weeks: week, zoned };
}

function viewCases() {
  n = 0;
  const today = '2026-11-21';
  const tasks = [
    task({ title: 'overdue', due_date: '2026-11-19' }),
    task({ title: 'overdue done', due_date: '2026-11-19', status: 'done', done_at: '2026-11-19T10:00:00.000Z' }),
    task({ title: 'today timed', due_date: today, due_time: '09:00' }),
    task({ title: 'today all-day low', due_date: today, priority: 1 }),
    task({ title: 'today all-day high', due_date: today, priority: 3 }),
    task({ title: 'today done', due_date: today, status: 'done', done_at: '2026-11-21T08:00:00.000Z' }),
    task({ title: 'today timed early', due_date: today, due_time: '07:30' }),
    task({ title: 'tomorrow', due_date: '2026-11-22' }),
    task({ title: 'later', due_date: '2026-11-25' }),
    task({ title: 'delegated', due_date: today, assignee_id: OTHER }),
    task({ title: 'assigned to me', due_date: today, creator_id: OTHER, assignee_id: ME, access: 'assignee', topic_id: 'aaaaaaaa-0000-4000-8000-000000000001' }),
    task({ title: 'others', due_date: today, creator_id: OTHER, assignee_id: THIRD, topic_id: 'aaaaaaaa-0000-4000-8000-000000000002' }),
    task({ title: 'shared unassigned', due_date: '2026-11-22', creator_id: OTHER, topic_id: 'aaaaaaaa-0000-4000-8000-000000000002' }),
    task({ title: 'inbox no date' }),
    task({ title: 'inbox of other', creator_id: OTHER }),
    task({ title: 'deleted', due_date: today, deleted_at: '2026-11-20T00:00:00.000Z' }),
    task({ title: 'in topic', topic_id: 'aaaaaaaa-0000-4000-8000-000000000002', priority: 2, due_date: '2026-11-30' }),
    task({ title: 'in topic done', topic_id: 'aaaaaaaa-0000-4000-8000-000000000002', status: 'done', done_at: '2026-11-20T00:00:00.000Z' }),
  ];
  const parent = tasks[0]!;
  tasks.push(task({ title: 'subtask b', parent_id: parent.id, sort_key: 'a2' }));
  tasks.push(task({ title: 'subtask a', parent_id: parent.id, sort_key: 'a1', status: 'done' }));
  const label = 'bbbbbbbb-0000-4000-8000-000000000001';
  const topicId = 'aaaaaaaa-0000-4000-8000-000000000002';
  const visibleTopicsFor = new Set([topicId]);
  tasks.push(task({ title: 'topic in progress mine', topic_id: topicId, status: 'in_progress', assignee_id: ME, label_ids: [label], sort_key: 'a0' }));
  tasks.push(task({ title: 'topic labelled', topic_id: topicId, label_ids: [label] }));
  tasks.push(task({ title: 'topic done mine', topic_id: topicId, status: 'done', done_at: '2026-11-21T09:00:00.000Z', assignee_id: ME }));
  // Only for the "Aufgaben" search (D-100): text in description, location and a subtask.
  const searchable = [
    ...tasks,
    task({ title: 'Fußübung', description: 'Mit dem BALL üben', location: 'Garten' }),
    task({ title: 'Crème brûlée', topic_id: topicId, due_date: '2026-11-24', assignee_id: OTHER }),
    task({ title: 'Kuchen backen', due_date: '2026-11-27', label_ids: [label] }),
  ];
  searchable.push(task({ title: 'Straße fegen', parent_id: searchable[searchable.length - 1]!.id }));
  const searches: Partial<TaskSearch>[] = [
    {},
    { preset: 'all' },
    { preset: 'all', text: 'fuss ball' },
    { preset: 'all', text: 'GARTEN' },
    { preset: 'all', text: 'creme' },
    { preset: 'all', text: 'strasse' },
    { preset: 'all', text: 'schlussel' },
    { preset: 'all', text: 'nachbar' },
    { preset: 'inbox', text: 'kuchen' },
    { preset: 'overdue' },
    { preset: 'mine' },
    { preset: 'in_progress' },
    { preset: 'done' },
    { preset: 'all', topic: 'none' },
    { preset: 'all', topic: topicId },
    { preset: 'all', label },
    { preset: 'all', assignee: 'me' },
    { preset: 'all', assignee: 'nobody' },
    { preset: 'all', assignee: OTHER },
    { preset: 'all', due: 'none' },
    { preset: 'all', due: 'today' },
    { preset: 'all', due: 'next7' },
    { preset: 'all', due: 'range', from: '2026-11-22', to: '2026-11-25' },
    { preset: 'all', due: 'range', from: '2026-11-25', to: null },
    { preset: 'mine', topic: topicId, due: 'any' },
  ];
  const comments = [
    { id: 'c1', task_id: searchable[0]!.id, body: 'Schlüssel liegt beim Nachbarn', deleted_at: null },
    { id: 'c2', task_id: searchable.find((t) => t.parent_id !== null)!.id, body: 'Schlüssel für den Keller', deleted_at: null },
    { id: 'c3', task_id: searchable[1]!.id, body: 'Schlüssel gelöscht', deleted_at: '2026-11-20T10:00:00.000Z' },
  ].map((c) => ({ ...c, author_id: ME, created_at: '2026-11-19T10:00:00.000Z', edited_at: null, seq: 1 }));
  const search = {
    comments,
    tasks: searchable,
    visible_topic_ids: [...visibleTopicsFor],
    normalize: ['Fußübung', 'STRASSE', 'Crème brûlée', 'Ärger Öl Übel', 'ẞ'].map((value) => ({ value, result: normalizeSearchText(value) })),
    inbox: ids(searchable.filter((t) => isInInbox(t, visibleTopicsFor, ME))),
    inbox_count: countInbox(searchable, visibleTopicsFor, ME),
    cases: searches.map((partial) => {
      const s = { ...DEFAULT_TASK_SEARCH, ...partial };
      const result = searchTasks(searchable, s, visibleTopicsFor, ME, today, comments);
      return { search: s, open: ids(result.open), done: ids(result.done) };
    }),
  };
  const mine = buildStartView(tasks, today, ME, 'mine');
  const delegated = buildStartView(tasks, today, ME, 'delegated');
  const visibleTopics = new Set(['aaaaaaaa-0000-4000-8000-000000000002']);
  const topic = 'aaaaaaaa-0000-4000-8000-000000000002';
  return {
    me: ME,
    today,
    tasks,
    start_mine: { overdue: ids(mine.overdue), today: ids(mine.today), tomorrow: ids(mine.tomorrow) },
    start_delegated: { overdue: ids(delegated.overdue), today: ids(delegated.today), tomorrow: ids(delegated.tomorrow) },
    inbox: { visible_topic_ids: [...visibleTopics], result: ids(buildInbox(tasks, visibleTopics, ME)) },
    search,
    topic: Object.fromEntries(
      (['manual', 'date', 'priority'] as const).map((sort) => {
        const list = buildTopicList(tasks, topic, sort);
        return [sort, { topic_id: topic, open: ids(list.open), done: ids(list.done) }];
      }),
    ),
    subtasks: { parent_id: parent.id, result: ids(subtasksOf(tasks, parent.id)) },
    filters: ([
      { assignee: null, label: null },
      { assignee: 'me', label: null },
      { assignee: 'nobody', label: null },
      { assignee: THIRD, label: null },
      { assignee: null, label },
      { assignee: 'me', label },
    ] satisfies TopicFilter[]).map((filter) => {
      const board = buildKanban(tasks, topic, filter, ME);
      const list = buildTopicList(tasks, topic, 'manual', filter, ME);
      return {
        filter,
        kanban: { open: ids(board.open), in_progress: ids(board.in_progress), done: ids(board.done) },
        list: { open: ids(list.open), done: ids(list.done) },
      };
    }),
    kanban_moves: (() => {
      const board = buildKanban(tasks, topic);
      const cards = [...board.open, ...board.in_progress, ...board.done];
      const moves: { task_id: Uuid; to: TaskStatus; index: number; result: ReturnType<typeof kanbanMove> }[] = [];
      for (const card of cards) {
        for (const to of TASK_STATUSES) {
          for (const index of [0, 1, 99]) moves.push({ task_id: card.id, to, index, result: kanbanMove(board, card, to, index) });
        }
      }
      return moves;
    })(),
  };
}

function reminderCases() {
  n = 100;
  const prefs: ReminderPrefs = { default_reminder_min: 15, allday_reminder_time: '12:00', allday_reminder_days_before: 1 };
  const cases: { task: Task; items: ReminderItem[] | null; prefs: ReminderPrefs; repeat: number | null; result: number[]; tags: string[] }[] = [];
  const add = (t: Task, items: ReminderItem[] | null, p: ReminderPrefs = prefs, repeat: number | null = null) => {
    const planned = remindersForTask(t, items, ME, p, TZ, repeat);
    cases.push({ task: t, items, prefs: p, repeat, result: planned.map((r) => r.fire_at), tags: [...new Set(planned.map((r) => r.tag))] });
  };
  add(task({ due_date: '2026-11-21', due_time: '10:00' }), [{ offset_min: 60 }, { offset_min: 0 }], prefs, 60);
  add(task({ due_date: '2026-10-24', due_time: '22:00' }), null, prefs, 30); // over the DST change
  add(task({ due_date: '2026-11-21', due_time: '10:00' }), [], prefs, 30);
  add(task({ due_date: '2026-11-21', due_time: '10:00', status: 'done' }), null, prefs, 30);
  add(task({ due_date: '2026-11-21', due_time: '10:00' }), null, prefs, 1);
  add(task({ due_date: '2026-11-21', due_time: '10:00' }), null);
  add(task({ due_date: '2026-11-21' }), null);
  add(task({ due_date: '2026-11-21' }), null, { ...prefs, allday_reminder_time: '08:00', allday_reminder_days_before: 0 });
  add(task({ due_date: '2026-11-21', due_time: '10:00' }), null, { ...prefs, default_reminder_min: null });
  add(task({ due_date: '2026-11-21', due_time: '10:00', assignee_id: OTHER }), null); // delegated
  add(task({ due_date: '2026-11-21', due_time: '10:00', creator_id: OTHER, assignee_id: THIRD }), null);
  add(task({ due_date: '2026-11-21', due_time: '10:00', assignee_id: OTHER }), [{ offset_min: 60 }]); // explicit
  add(task({ due_date: '2026-11-21', due_time: '10:00' }), []);
  add(task({ due_date: '2026-11-21', due_time: '10:00' }), [{ offset_min: 0 }, { offset_min: 1440 }, { at: '2026-11-20T18:30' }, { offset_min: 0 }]);
  add(task({ due_date: '2026-11-21' }), [{ offset_min: 30 }, { at: '2026-11-21T07:00' }]); // no lead without time
  add(task({ due_date: '2026-11-21', due_time: '10:00', status: 'done' }), null);
  add(task({ due_date: '2026-03-29', due_time: '03:00' }), [{ offset_min: 45 }]); // across DST
  add(task({ due_date: null }), [{ at: '2026-12-01T09:00' }]);
  const quiet = [
    { settings: { notify_days: [1, 2, 3, 4, 5, 6, 7], quiet_start: null, quiet_end: null }, epoch: Date.parse('2026-11-21T21:30:00Z') },
    { settings: { notify_days: [1, 2, 3, 4, 5, 6, 7], quiet_start: '22:00', quiet_end: '07:00' }, epoch: Date.parse('2026-11-21T21:30:00Z') },
    { settings: { notify_days: [1, 2, 3, 4, 5, 6, 7], quiet_start: '22:00', quiet_end: '07:00' }, epoch: Date.parse('2026-11-21T06:30:00Z') },
    { settings: { notify_days: [1, 2, 3, 4, 5, 6, 7], quiet_start: '12:00', quiet_end: '14:00' }, epoch: Date.parse('2026-11-21T12:59:00Z') },
    { settings: { notify_days: [1, 2, 3, 4, 5], quiet_start: null, quiet_end: null }, epoch: Date.parse('2026-11-21T10:00:00Z') },
  ].map((c) => ({ ...c, result: isQuietTime(c.settings, c.epoch, TZ) }));
  return { me: ME, time_zone: TZ, cases, quiet };
}

function postponeCases() {
  const targets: PostponeTarget[] = ['tomorrow', 'next_week', { date: '2026-12-24' }];
  type Labels = { tomorrow: string; next_week: string };
  const result: { due: string | null; today: string; target: PostponeTarget; date: string; labels: Labels; labels_en: Labels }[] = [];
  for (const due of [null, '2026-11-19', '2026-11-21', '2026-11-23', '2026-11-28']) {
    for (const target of targets) {
      result.push({
        due,
        today: '2026-11-21',
        target,
        date: postponeDate(target, due, '2026-11-21'),
        labels: postponeLabels(due, '2026-11-21', 'de'),
        labels_en: postponeLabels(due, '2026-11-21', 'en'),
      });
    }
  }
  return result;
}

function textCases() {
  n = 200;
  const now = Date.parse('2026-11-21T08:00:00Z');
  const days = ['2026-11-21', '2026-11-22', '2026-11-20', '2026-11-27', '2027-01-04'].map((date) => ({
    date,
    today: '2026-11-21',
    result: describeDay(date, '2026-11-21', 'de'),
    result_en: describeDay(date, '2026-11-21', 'en'),
  }));
  const due = [
    { due_date: '2026-11-21', due_time: '10:00' },
    { due_date: '2026-11-22', due_time: null },
    { due_date: null, due_time: null },
  ].map((t) => ({ ...t, now, result: describeDue(t, now, TZ, 'de'), result_en: describeDue(t, now, TZ, 'en') }));
  const reminders = [
    task({ title: 'Zahnarzt', due_date: '2026-11-21', due_time: '10:00', location: 'Praxis' }),
    task({ title: 'Müll', due_date: '2026-11-22' }),
    task({ title: 'Ohne Datum' }),
  ].map((t) => {
    const fireAt = Date.parse('2026-11-21T08:45:00Z');
    const m = reminderMessage(t, `reminder:${t.id}:${fireAt}`, fireAt, TZ, 'de');
    const e = reminderMessage(t, `reminder:${t.id}:${fireAt}`, fireAt, TZ, 'en');
    return { task: t, fire_at: fireAt, title: m.title, body: m.body, postpone_title: m.postpone_title, tag: m.tag, body_en: e.body, postpone_title_en: e.postpone_title };
  });
  return { time_zone: TZ, days, due, reminders };
}

function calendarCases() {
  n = 300;
  const tasks = [
    task({ due_date: '2026-11-21', due_time: '10:00' }),
    task({ due_date: '2026-11-21', due_time: '10:15', duration_min: 60 }),
    task({ due_date: '2026-11-21', due_time: '10:40' }),
    task({ due_date: '2026-11-21', due_time: '12:00', duration_min: 15 }),
    task({ due_date: '2026-11-21', due_time: '23:45', duration_min: 120 }),
    task({ due_date: '2026-11-21' }),
    task({ due_date: '2026-11-21', priority: 2 }),
    task({ due_date: '2026-11-22', assignee_id: OTHER }),
    task({ due_date: '2026-11-23', creator_id: OTHER }),
    task({ due_date: '2026-11-23', creator_id: OTHER, assignee_id: ME }),
    task({ due_date: '2026-11-30', status: 'done' }),
    task({ due_date: '2026-12-01' }),
    task({ due_date: '2026-11-22', deleted_at: '2026-11-20T00:00:00.000Z' }),
  ];
  tasks.push(task({ due_date: '2026-11-21', parent_id: tasks[0]!.id }));
  const byDate = (scope: 'all' | 'mine') =>
    Object.fromEntries([...tasksByDate(tasks, '2026-11-16', '2026-11-30', ME, scope)].map(([d, list]) => [d, ids(list)]));
  const day = layoutDay(tasksByDate(tasks, '2026-11-21', '2026-11-21', ME, 'all').get('2026-11-21') ?? []);
  const periods: { date: string; mode: CalendarMode; step: number; shifted: string; range: { from: string; to: string } }[] = [];
  for (const mode of ['day', 'days7', 'week', 'weeks3'] as const) {
    for (const [date, step] of [['2026-11-21', 1], ['2026-11-21', -1], ['2026-12-31', 1], ['2026-01-31', 1]] as const) {
      periods.push({ date, mode, step, shifted: shiftPeriod(date, mode, step), range: periodRange(date, mode) });
    }
  }
  return {
    me: ME,
    tasks,
    by_date: { from: '2026-11-16', to: '2026-11-30', all: byDate('all'), mine: byDate('mine') },
    day: {
      all_day: ids(day.allDay),
      timed: day.timed.map((b) => ({ id: b.task.id, start: b.start, end: b.end, column: b.column, columns: b.columns })),
    },
    week_days: weekDays('2026-11-21'),
    weeks_grids: ([['2026-11-21', 2], ['2026-12-30', 3], ['2026-03-01', 3]] as const).map(([date, count]) => ({ date, count, weeks: weeksGrid(date, count) })),
    days_from: [{ date: '2026-12-29', count: 7, days: daysFrom('2026-12-29', 7) }],
    calendar_weeks: (['day', 'days7', 'week', 'weeks3'] as const).map((mode) => ({ date: '2026-12-05', mode, weeks: calendarWeeks('2026-12-05', mode) })),
    periods,
  };
}

function recurrenceCases() {
  const rules = [
    'FREQ=DAILY',
    'FREQ=DAILY;INTERVAL=3',
    'FREQ=DAILY;INTERVAL=3;X-FROM=DONE',
    'FREQ=WEEKLY',
    'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR',
    'FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,TH',
    'FREQ=WEEKLY;INTERVAL=2;X-FROM=DONE',
    'FREQ=MONTHLY;BYMONTHDAY=31',
    'FREQ=MONTHLY;BYMONTHDAY=-1;UNTIL=20271231',
    'FREQ=MONTHLY;BYDAY=2TU',
    'FREQ=MONTHLY;INTERVAL=3;BYDAY=-1FR',
    'FREQ=MONTHLY;X-FROM=DONE',
    'FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=29',
    'FREQ=YEARLY;INTERVAL=2;BYMONTH=12;BYMONTHDAY=24',
    'FREQ=WEEKLY;BYDAY=SA;UNTIL=20261205',
    'rrule:freq=weekly;byday=th,mo;interval=1',
  ];
  const invalid = [
    '',
    'FREQ=HOURLY',
    'FREQ=DAILY;INTERVAL=0',
    'FREQ=DAILY;INTERVAL=100',
    'FREQ=DAILY;COUNT=3',
    'FREQ=DAILY;BYDAY=MO',
    'FREQ=WEEKLY;BYDAY=MO,MO',
    'FREQ=MONTHLY;BYDAY=5MO',
    'FREQ=MONTHLY;BYDAY=1MO;BYMONTHDAY=3',
    'FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=30',
    'FREQ=YEARLY;BYMONTHDAY=-1',
    'FREQ=WEEKLY;BYDAY=MO;X-FROM=DONE',
    'FREQ=DAILY;UNTIL=20270230',
    'FREQ=DAILY;FREQ=DAILY',
    'FREQ=DAILY;X-FROM=NOW',
  ];
  const situations: [string | null, string][] = [
    ['2026-11-22', '2026-11-22'],
    ['2026-11-17', '2026-11-22'],
    ['2026-11-27', '2026-11-24'],
    ['2027-01-31', '2027-01-31'],
    ['2027-02-28', '2027-02-28'],
    ['2028-02-29', '2028-02-29'],
    ['2026-11-10', '2026-11-10'],
    ['2026-11-27', '2026-11-27'],
    ['2026-11-28', '2026-12-01'],
    [null, '2026-11-22'],
    ['2026-12-24', '2026-12-24'],
  ];
  const parsed = rules.map((text) => {
    const rule = parseRule(text)!;
    return {
      text,
      canonical: formatRule(rule),
      description: describeRule(rule, 'de'),
      description_en: describeRule(rule, 'en'),
      next: situations.map(([due, today]) => ({ due, today, result: nextDueDate(rule, due, today) })),
    };
  });
  const ids = [
    '10000000-0000-4000-8000-000000000001',
    'A1B2C3D4-0000-4000-8000-000000000001',
    followUpId('10000000-0000-4000-8000-000000000001'),
  ].map((id) => ({ id, follow_up: followUpId(id) }));
  const ruleForDates = (['weekly', 'monthly', 'yearly'] as const).flatMap((freq) =>
    ['2026-11-25', '2027-01-31', '2028-02-29'].map((date) => ({ freq, date, result: formatRule(ruleForDate(freq, date)) })),
  );
  const people = ['a', 'b', 'c'];
  const rotation = [
    { ids: people, current: 'a', inactive: [] },
    { ids: people, current: 'c', inactive: [] },
    { ids: people, current: 'a', inactive: ['b'] },
    { ids: people, current: 'x', inactive: [] },
    { ids: people, current: null, inactive: ['a'] },
    { ids: people, current: 'b', inactive: ['a', 'c'] },
    { ids: people, current: 'b', inactive: people },
    { ids: ['a'], current: 'b', inactive: [] },
    { ids: [], current: 'b', inactive: [] },
  ].map((c: { ids: string[]; current: string | null; inactive: string[] }) => ({ ...c, result: nextInRotation(c.ids, c.current, (id) => !c.inactive.includes(id)) }));
  const skip = [
    { recurrence: 'FREQ=WEEKLY;BYDAY=MO', due_date: '2026-11-23' },
    { recurrence: 'FREQ=WEEKLY;BYDAY=MO', due_date: '2026-11-09' },
    { recurrence: 'FREQ=DAILY;INTERVAL=3;X-FROM=DONE', due_date: '2026-11-21' },
    { recurrence: 'FREQ=DAILY;INTERVAL=3;X-FROM=DONE', due_date: '2026-11-25' },
    { recurrence: 'FREQ=DAILY;UNTIL=20261122', due_date: '2026-11-22' },
    { recurrence: 'FREQ=MONTHLY;BYMONTHDAY=-1', due_date: '2026-11-30' },
    { recurrence: null, due_date: '2026-11-22' },
  ].map((c) => ({ ...c, today: '2026-11-21', result: skipDate({ ...c, parent_id: null }, '2026-11-21') }));
  return { rules: parsed, invalid, ids, rule_for_date: ruleForDates, rotation, skip };
}

function shoppingCases() {
  const titles = [
    'Milch', '2 Milch', '2x Milch', '2 × Milch', 'Milch x2', 'Milch 3x', 'zwei Brote', 'three apples', '500 g Mehl', '1,5 kg Kartoffeln',
    '2 Liter Milch', '  3   Eier ', '7', 'Hafermilch', 'Erdnussbutter', 'Butter', 'Äpfel', 'Tomaten', 'Bananen', 'Vollkornbrot',
    'Apfelsaft', 'Reis', 'Vanilleeis', 'Leberwurst', 'Toilettenpapier', 'Zahnpasta', 'Olive oil', 'Rote Bete', 'Geschenkpapier',
    'TK Erbsen', 'Sonnenblumenöl', 'Kokosmilch', 'Brötchen', 'Eistee', 'Küchenrolle', 'Spülmaschinentabs', 'Chips', 'Kaffee',
    'Rosenkohl', 'Grünkohl', 'Frischkäse', 'Hackfleisch', '2× Hafermilch!', 'peanut butter', 'oat milk', 'Bio-Eier', '',
  ];
  const items = titles.map((title) => ({
    title,
    parsed: parseShoppingItem(title),
    key: shoppingKey(title),
    section: guessSection(title),
    plus: stepShoppingItem(title, 1),
    minus: stepShoppingItem(title, -1),
  }));
  const open = [
    { id: 'a', title: 'Milch' },
    { id: 'b', title: '500 g Mehl' },
    { id: 'c', title: '2× Eier' },
  ];
  const merge = ['milch', '3 Milch', 'Brot', 'Mehl', '1 kg Mehl', 'eier', '2 Eier'].map((title) => ({ title, result: mergeShoppingItem(open, title) }));
  const overrideCases: { overrides: Record<string, string>; title: string; section: string | null }[] = [
    { overrides: {}, title: 'Hafermilch', section: 'dairy' },
    { overrides: { hafermilch: 'dairy' }, title: 'Hafermilch', section: 'drinks' },
    { overrides: { hafermilch: 'dairy' }, title: '2× Hafermilch', section: null },
    { overrides: { milch: 'garden' }, title: 'Milch', section: 'frozen' },
  ];
  const overrides = overrideCases.map((c) => {
    const result = withSectionOverride(c.overrides, c.title, c.section);
    return { ...c, result, section_of: sectionOf(c.title, result), unknown_kept: sectionOf('Milch', { milch: 'garden' }) };
  });
  const known = ['Hafermilch', 'Bio Milch', 'Mehl', 'Milchreis', 'Käse', 'Mineralwasser', 'Mais', 'Marmelade'];
  const suggest = ['mi', '2 Mi', '500 g Me', 'Milch', 'KÄ', 'm', 'x', ' ', 'wasser'].map((text) => ({
    text,
    result: suggestItems(text, ['2× Mais'], ['Minze', 'mehl'], known),
    open: openItem(text, ['2× Mais', 'Milch']),
  }));
  const remember = [
    { known: ['Milch', 'Brot'], titles: ['2× brot', '500 g Mehl', '!!'], result: rememberItems(['Milch', 'Brot'], ['2× brot', '500 g Mehl', '!!']) },
    { known: [], titles: [], result: rememberItems([], []) },
  ];
  return { open, items, merge, overrides, known, suggest, remember };
}

function quickCases() {
  const today = '2026-12-09';
  const topics = [
    { id: 'h', name: 'Haushalt' },
    { id: 's', name: 'Sommer Urlaub' },
    { id: 'g', name: 'Garten' },
  ];
  const texts = [
    'Zahnarzt morgen 10 Uhr #Haushalt !hoch', 'Müll heute', 'Müll heute abend', 'Müll übermorgen', 'call mum tomorrow',
    'Reifen in 3 Tagen', 'Reifen in zwei Wochen', 'dentist in a month', 'Reifen in einem Monat', 'Plan nächste Woche',
    'plan next week', 'Sport am Freitag', 'Sport Mittwoch', 'gym next monday', 'Treffen nächsten Dienstag', 'Geschenke 24.12.',
    'Steuer am 31.5.', 'Steuer 31.5.2028', 'Steuer 1.3.27', 'Party 3. Januar', 'Party am 3. Jan. 2028', 'party jan 3rd',
    'party March 1, 2027', 'Termin 2027-02-01', 'Termin 31.2.', 'Anruf um 14:30', 'Anruf 9.15 Uhr', 'call at 3pm',
    'call 12am', 'call 7:45 pm', 'Anruf um 25', 'Anruf gegen 8 Uhr', 'Rechnung !1', 'Rechnung !mittel', 'Rechnung !!!',
    'Rechnung !!', 'Hallo!hoch', 'Zahnarzt #Haushalt! Hoch', 'Rechnung ! hoch', 'Rechnung Ausrufezeichen hoch', 'Rechnung Priorität 3', 'Rechnung mit hoher Priorität', 'invoice low priority', 'Super! Hochbeet bauen', 'Koffer #sommer urlaub packen', 'Rasen #Gartenhaus', 'Rasen #Unbekannt',
    'Heute-Show schauen', 'Morgenroutine planen', 'Version 1.2.3 testen', 'Morgen', '  Brot   morgen  ',
    'morgen oder übermorgen anrufen', 'Zahnarzt morgen um 10 Uhr', 'Termin bis Freitag, dann Urlaub', 'Abgabe am 1. April um 9',
    '#Garten Rasen mähen !2 Samstag', '', 'Fußball 18 Uhr', 'Feb 29', '29. Februar 2028',
    // D-186
    'Steuer nächsten Monat', 'Steuer im kommenden Monat', 'taxes next month', 'Urlaub nächstes Jahr', 'holiday next year',
    'Pass in einem Jahr', 'Pass in 2 Jahren', 'Plan übernächste Woche', 'Miete Ende des Monats', 'Miete bis zum Monatsende', 'pay rent at the end of the month',
    'Bilanz Jahresende', 'Bäcker morgen früh', 'Bäcker morgen Morgen', 'Joggen am Morgen', 'Am Morgen joggen', 'Joggen morgens',
    'Anruf vormittags', 'Essen heute Mittag', 'Post nachmittags', 'Kino Freitagabend', 'Kino am Sonntagnachmittag',
    'Kino Freitag Abend', 'Teleskop nachts', 'Teleskop in der Nacht', 'call mum tomorrow morning', 'call mum tonight',
    'lunch at noon', 'Kino morgen Abend um 8', 'Kino um 8 Uhr abends', 'Kino abends 20 Uhr', 'Zug um 2 nachts',
    'Zug um 11 nachts', 'Essen um 1 mittags', 'Bäcker morgen früh um 7', 'Feierabend planen', 'Abendessen kochen',
    'Nacht der Museen', 'Frühstück machen', 'Morgenroutine morgen', 'gemeinsam morgen kochen', 'Freitags Sport',
    'abends abends', 'Kino heute Abend, Freitag Nacht',
  ];
  const ignores: QuickPartKind[][] = [[], ['date'], ['time', 'topic'], ['priority']];
  return {
    today,
    topics,
    cases: texts.flatMap((text) =>
      ignores.map((ignore) => ({ text, ignore, result: parseQuickAdd(text, today, topics, new Set(ignore)) })),
    ),
  };
}

function topicIconCases() {
  const names = [
    'Haushalt', 'Sommerurlaub', 'Einkaufsliste', 'Baumarkt', 'Summer holiday', 'Steuererklärung', 'Garten & Balkon',
    'Kitchen', 'IT', 'Rewe', 'Arbeit', 'Hund Bello', 'Geburtstag Oma', 'Kinderzimmer', 'Putzplan', 'Auto', 'Uni',
    'Musik', 'Fotos 2026', 'Weihnachten', 'Fitness', 'Rezepte', 'Hochzeit', 'Arzttermine', 'Bücherliste', 'Allerlei',
  ];
  return {
    keys: [...TOPIC_ICONS],
    cases: names.flatMap((name) => [false, true].map((shopping) => ({ name, shopping, icon: guessTopicIcon(name, shopping) }))),
  };
}

function summaryCases() {
  const tasks = [
    task({ title: 'Müll', due_date: '2026-11-21' }),
    task({ title: 'Zahnarzt', due_date: '2026-11-21', due_time: '10:00' }),
    task({ title: 'Elternabend', due_date: '2026-11-21', due_time: '19:00' }),
    task({ title: 'Blumen', due_date: '2026-11-21' }),
    task({ title: 'Steuer', due_date: '2026-11-18' }),
    task({ title: 'Fertig', due_date: '2026-11-21', status: 'done', done_at: '2026-11-21T07:00:00.000Z' }),
    task({ title: 'Delegiert', due_date: '2026-11-21', assignee_id: OTHER }),
    task({ title: 'Von Ben', due_date: '2026-11-22', creator_id: OTHER, assignee_id: ME }),
    task({ title: 'Alt', due_date: '2026-11-10', creator_id: OTHER, assignee_id: ME }),
  ];
  const days = ['2026-11-21', '2026-11-22', '2026-11-23', '2026-11-01'];
  return {
    me: ME,
    tasks,
    cases: days.flatMap((today) => (['de', 'en'] as const).map((lang) => ({ today, lang, result: dailySummary(tasks, today, ME, 1, lang) }))),
  };
}

function richTextCases() {
  const users = [
    { id: 'anna', username: 'anna', display_name: 'Anna' },
    { id: 'annam', username: 'am', display_name: 'Anna Müller' },
    { id: 'ben', username: 'ben.k', display_name: 'Ben' },
    { id: 'ben2', username: 'ben2', display_name: 'Ben' },
    { id: 'oemer', username: 'oe-mer', display_name: 'Ömer' },
  ];
  const texts = [
    '', 'nichts Besonderes', 'https://example.org', 'Siehe https://example.org/a?b=1&c=2#d.', 'www.example.org, bitte!',
    '(https://de.wikipedia.org/wiki/Manta_(Rochen))', '(siehe https://example.org/x)', 'HTTP://EXAMPLE.ORG', 'javascript:alert(1) mailto:a@b.de ftp://x.de',
    'http:// leer', 'xhttps://example.org', 'https://müller.de/straße „https://example.org“', '<https://example.org/a>', 'https://a.de https://b.de\nhttps://a.de',
    'https://example.org/\u202Egpj.exe', 'https://example.org/@anna', '[Text](https://example.org/a)', 'https://example.org/a…', 'https://user@example.org:8080/x_y-z~',
    '@Anna kannst du?', 'Hallo @anna, @BEN.K und @am!', '@Anna Müller macht das', '@Annabell', 'mail@anna.de', '@Ben', '@ben2.', '@ömer: ja', '(@Anna)', '@@anna', '@', '@Anna_x', 'a @oe-mer b @Unbekannt',
  ];
  const queries: [string, number][] = [
    ['@', 1], ['@an', 3], ['Hallo @mü', 9], ['Hallo @be und', 9], ['@anna ', 6], ['@anna m', 7], ['a@an', 4], ['@xyz', 4], ['ohne', 4], ['@a\nb', 4], ['', 0], ['@OEM', 4], ['@öm', 3],
  ];
  return {
    users,
    texts: texts.map((text) => ({ text, parts: richText(text, users), links: linksIn(text), mentioned: mentionedUsers(text, users) })),
    names: users.map((u) => ({ id: u.id, name: mentionName(u, users) })),
    suggestions: queries.map(([text, caret]) => {
      const r = mentionSuggestions(text, caret, users);
      return { text, caret, result: r && { start: r.start, users: r.users.map((u) => u.id) } };
    }),
  };
}

function sharedTextCases() {
  const cases: [string | null, string | null][] = [
    [null, null], ['Rezept', 'https://example.org/rezept'], ['Gleich', 'Gleich'], [null, 'Milch kaufen'], [null, '\n  Erste Zeile \r\nZweite Zeile'],
    [null, 'x'.repeat(130)], ['y'.repeat(130), null], ['Lang', 'z'.repeat(4100)], ['  ', ' https://example.org '],
  ];
  return cases.map(([subject, text]) => ({ subject, text, result: sharedTask(subject, text) }));
}

function templateCases() {
  const party = task({ title: 'Geburtstag feiern', due_date: '2026-12-12', due_time: '15:00', priority: 2, sort_key: 'c', label_ids: ['20000000-0000-4000-8000-000000000001'], location: 'Zuhause', assignee_id: OTHER, recurrence: 'FREQ=YEARLY', postpone_count: 2 });
  const invite = task({ title: 'Einladungen', description: 'Zehn Stück', due_date: '2026-11-28', sort_key: 'a', assignee_id: THIRD });
  const cake = task({ title: 'Kuchen', sort_key: 'b' });
  const gone = task({ title: 'Weg', due_date: '2026-12-30', deleted_at: '2026-11-02T00:00:00.000Z' });
  const subs = [
    task({ title: 'Kerzen', parent_id: cake.id, due_date: '2026-12-11', sort_key: 'b', status: 'done' }),
    task({ title: 'Mehl', parent_id: cake.id, sort_key: 'a', description: '1 kg' }),
    task({ title: 'Alt', parent_id: cake.id, deleted_at: '2026-11-02T00:00:00.000Z' }),
  ];
  const single = task({ title: 'Koffer packen', due_time: null });
  const singleSub = task({ title: 'Pass', parent_id: single.id });
  const tasks = [party, invite, cake, gone, ...subs, single, singleSub];
  const groups = [[party, invite, cake, gone], [single], [invite], []];
  const active = [ME, OTHER];
  return groups.map((group) => {
    const items = templateItems(group, tasks);
    const plans = ([['2027-03-06', '2027-01-10'], ['2027-03-06', '2027-03-01'], ['2026-01-01', '2027-01-10'], [null, '2027-01-10']] as const).map(([date, today]) => ({
      date, today, result: planTemplate(items, date, today, (u) => active.includes(u)),
    }));
    return { tasks, roots: ids(group), active, items, has_dates: templateHasDates(items), plans };
  });
}

function reviewCases() {
  const shop = '30000000-0000-4000-8000-000000000001';
  const old = '30000000-0000-4000-8000-000000000002';
  const house = '30000000-0000-4000-8000-000000000003';
  const topics = [
    { id: shop, shopping: true, archived: false },
    { id: old, shopping: false, archived: true },
    { id: house, shopping: false, archived: false },
  ];
  const done = (at: string, fields: Partial<Task> = {}) => task({ status: 'done', done_at: at, ...fields });
  const tasks = [
    done('2026-11-15T22:59:59.000Z'), // Sunday before, local time
    done('2026-11-15T23:00:00.000Z'), // Monday, local time
    done('2026-11-18T10:00:00.000Z', { topic_id: house }),
    done('2026-11-18T10:00:00.000Z', { topic_id: old }),
    done('2026-11-18T11:00:00.000Z', { topic_id: shop }),
    done('2026-11-19T11:00:00.000Z', { creator_id: ME, assignee_id: OTHER }),
    done('2026-11-22T22:59:00.000Z', { assignee_id: ME, creator_id: OTHER }),
    done('2026-11-22T23:00:00.000Z'),
    done('2026-11-10T08:00:00.000Z'),
    task({ status: 'done', done_at: null }),
    task({ due_date: '2026-11-17' }),
    task({ due_date: '2026-11-10', postpone_count: 3 }),
    task({ due_date: '2026-11-20', postpone_count: 7, assignee_id: OTHER }),
    task({ due_date: '2026-11-22' }),
    task({ due_date: '2026-11-23' }),
    task({ due_date: '2026-11-12', topic_id: old, postpone_count: 5 }),
    task({ due_date: '2026-12-20', postpone_count: 5 }),
    task({ due_date: '2026-11-18', parent_id: '10000000-0000-4000-8000-000000000001' }),
    task({ due_date: '2026-11-18', deleted_at: '2026-11-19T00:00:00.000Z' }),
    task({ postpone_count: 2 }),
  ];
  return {
    time_zone: TZ,
    topics,
    tasks,
    cases: ([['mine', '2026-11-16', '2026-11-21'], ['all', '2026-11-16', '2026-11-21'], ['mine', '2026-11-16', '2026-11-25'], ['all', '2026-11-09', '2026-11-25'], ['mine', '2026-11-23', '2026-11-23']] as const).map(([scope, start, today]) => {
      const r = weekReview(tasks, topics as Topic[], ME, scope, start, today, TZ);
      return { scope, start, today, end: r.end, done: ids(r.done), days: r.days, before: r.before, left: ids(r.left), postponed: ids(r.postponed) };
    }),
  };
}

function sameTaskCases() {
  const pairs: [string, string][] = [
    ['Auto Waschen', 'Autowäsche'], ['Auto Waschen', 'Waschen Auto'], ['Autowäsche', 'Waschen Auto'], ['auto waschen!', 'Das Auto waschen'],
    ['Rasen mähen', 'Rasenmähen'], ['Müll rausbringen', 'Den Müll raus bringen'], ['Fenster putzen', 'Fensterputzen'], ['Reifenwechsel', 'Reifen wechseln'],
    ['Termin beim Zahnarzt', 'Zahnarzttermin'], ['Auto-Reinigung', 'Auto reinigen'], ['Geburtstagsfeier planen', 'Geburtstag Feier planen'],
    ['Ölwechsel', 'Öl wechseln'], ['Wash the car', 'car washing'], ['Straße kehren', 'strasse kehren'], ['Auto in der Garage waschen', 'Autowäsche Garage'],
    ['Auto waschen', 'Auto'], ['Auto waschen', 'Auto putzen'], ['Auto waschen', 'Wäsche waschen'], ['Waschen', 'Wäsche waschen'], ['Auto waschen', 'Fahrrad waschen'],
    ['Rate 1 zahlen', 'Rate 2 zahlen'], ['Oma anrufen', 'Opa anrufen'], ['Auto waschen', 'Auto waschen und saugen'], ['Autowäsche', 'Auto'],
    ['An', 'an'], ['An', 'Auf'], ['', ''], ['!!!', '???'], ['🚗 waschen', 'Waschen'], ['a b c d e f g h', 'abcdefgh'],
    // Typos in longer words, but no opposites, numbers or short names.
    ['Auto waschen', 'Auto wachsen'], ['Müll rausbringen', 'Müll rausbrigen'], ['Zahnarzttermin', 'Zahnarztermin'], ['Fenster streichen', 'Fenster streixhen'],
    ['Kind anmelden', 'Kind abmelden'], ['Keller aufräumen', 'Keller ausräumen'], ['Kissen waschen', 'Kisten waschen'], ['Rechnung 1234567', 'Rechnung 1234568'],
    ['Christian schreiben', 'Christina schreiben'],
    // The same meaning, also inside compounds.
    ['Wagen waschen', 'Autowäsche'], ['Wagenwäsche', 'Auto waschen'], ['Bad putzen', 'Badreinigung'], ['Bad reinigen', 'Bad säubern'], ['Oma anrufen', 'mit Oma telefonieren'],
    ['Reifen tauschen', 'Reifenwechsel'], ['Rechnung bezahlen', 'Rechnung überweisen'], ['Austauschen', 'aus tauschen'], ['Milch kaufen', 'Milch besorgen'],
    // Words that must not lose their difference.
    ['Küche putzen', 'Kuchen putzen'], ['Küche putzen', 'Küchen putzen'], ['Küchenschrank', 'Schrank Küche'], ['Schule anrufen', 'Schüler anrufen'],
    ['Rechner bezahlen', 'Rechnung bezahlen'], ['Taschenrechner', 'Taschen Rechner'], ['Zeit nehmen', 'Zeitung nehmen'], ['constructor', 'toString'],
  ];
  const titles = ['Auto Waschen', 'Die Küche', 'Ku\u0308che', 'Wagen säubern', 'Rechnung 12/2026 zahlen', 'An'];
  const shop = '30000000-0000-4000-8000-000000000001';
  const old = '30000000-0000-4000-8000-000000000002';
  const topics = [{ id: shop, shopping: true, archived: false }, { id: old, shopping: false, archived: true }];
  const tasks = [
    task({ title: 'Auto waschen' }),
    task({ title: 'Autowäsche', due_date: '2026-12-30' }),
    task({ title: 'Auto waschen', status: 'done', done_at: '2026-11-18T10:00:00.000Z' }),
    task({ title: 'Auto waschen', deleted_at: '2026-11-18T10:00:00.000Z' }),
    task({ title: 'Auto waschen', parent_id: '10000000-0000-4000-8000-000000000001' }),
    task({ title: 'Auto waschen', topic_id: shop }),
    task({ title: 'Auto waschen', topic_id: old }),
    task({ title: 'Einkaufen' }),
  ];
  return {
    same_meaning: SAME_MEANING,
    own_words: OWN_WORDS,
    pairs: pairs.map(([a, b]) => ({ a, b, same: sameWords(titleWords(a), titleWords(b)) })),
    words: titles.map((title) => ({ title, words: titleWords(title) })),
    topics,
    tasks,
    found: ['waschen auto', 'Einkauf', 'Garten'].map((title) => ({ title, ids: ids(sameOpenTasks(title, openTitles(tasks, topics as Topic[]))) })),
  };
}

function build() {
  return {
    note: 'Generated by packages/shared/src/fixtures.test.ts, do not edit.',
    hlc: hlcCases(),
    sort: sortCases(),
    dates: dateCases(),
    views: viewCases(),
    reminders: reminderCases(),
    postpone: postponeCases(),
    texts: textCases(),
    calendar: calendarCases(),
    recurrence: recurrenceCases(),
    shopping: shoppingCases(),
    quick: quickCases(),
    summary: summaryCases(),
    topicIcons: topicIconCases(),
    richText: richTextCases(),
    sharedText: sharedTextCases(),
    templates: templateCases(),
    review: reviewCases(),
    sameTask: sameTaskCases(),
    darkColors: ['#22706A', '#3B7DBF', '#7A5BC7', '#C2417A', '#C2412D', '#D08A1E', '#6B8E23', '#6B7280', '#35628A', '#2E8B57', '#8E6C3A', '#D35400', '#C0392B', '#2E86C1', '#000000', '#FFFFFF'].map((color) => ({ color, dark: darkVariant(color) })),
  };
}

describe('shared fixtures', () => {
  it('are up to date (UPDATE_FIXTURES=1 regenerates them)', () => {
    const json = `${JSON.stringify(build(), null, 2)}\n`;
    if (process.env.UPDATE_FIXTURES) writeFileSync(FILE, json);
    expect(readFileSync(FILE, 'utf8')).toBe(json);
  });
});
