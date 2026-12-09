import { describe, expect, it } from 'vitest';
import { dailySummary } from './summary.ts';
import type { Task } from './types.ts';

const ME = 'me';
const TODAY = '2026-12-09';
let n = 0;
function task(fields: Partial<Task>): Task {
  n++;
  return {
    id: `t${n}`, title: `Task ${n}`, description: null, topic_id: null, parent_id: null, label_ids: [], due_date: null, due_time: null,
    duration_min: null, location: null, priority: 0, status: 'open', done_at: null, creator_id: ME, assignee_id: null, recurrence: null,
    series_id: null, postpone_count: 0, sort_key: `a${n}`, created_at: '2026-12-01T00:00:00.000Z', deleted_at: null, seq: n, access: 'full',
    ...fields,
  };
}

describe('the morning summary (D-164)', () => {
  it('names the first tasks of today, the timed ones first, and counts the overdue', () => {
    const msg = dailySummary(
      [
        task({ title: 'Müll', due_date: TODAY }),
        task({ title: 'Zahnarzt', due_date: TODAY, due_time: '10:00' }),
        task({ title: 'Elternabend', due_date: TODAY, due_time: '19:00' }),
        task({ title: 'Blumen', due_date: TODAY }),
        task({ title: 'Steuer', due_date: '2026-12-05' }),
        task({ title: 'Fertig', due_date: TODAY, status: 'done' }),
        task({ title: 'Morgen', due_date: '2026-12-10' }),
        task({ title: 'Delegiert', due_date: TODAY, assignee_id: 'other' }),
      ],
      TODAY, ME, 1, 'de',
    );
    expect(msg).toMatchObject({
      type: 'summary',
      tag: 'summary',
      title: 'Heute: 4 Aufgaben',
      body: '10:00 Zahnarzt, 19:00 Elternabend, Müll und 1 weitere · 1 überfällig',
      actions: false,
    });
  });

  it('speaks English', () => {
    const msg = dailySummary([task({ title: 'Call', due_date: TODAY }), task({ due_date: '2026-12-01' }), task({ due_date: '2026-12-02' })], TODAY, ME, 1, 'en');
    expect(msg).toMatchObject({ title: 'Today: 1 task', body: 'Call · 2 overdue' });
  });

  it('says so when only old things are open', () => {
    expect(dailySummary([task({ due_date: '2026-12-01' })], TODAY, ME, 1, 'de')).toMatchObject({ title: 'Heute ist nichts Neues fällig', body: '1 überfällig' });
  });

  it('stays quiet on an empty day', () => {
    expect(dailySummary([task({ due_date: '2026-12-10' }), task({ due_date: TODAY, status: 'done' })], TODAY, ME, 1, 'de')).toBeNull();
  });
});
