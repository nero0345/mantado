// Several tasks at once (D-163).
import { describe, expect, it } from 'vitest';
import type { Task } from '@family-tasks/shared';
import { mayChange, previousFields } from './bulk.ts';
import { toggled } from './selection.ts';

describe('multi-select', () => {
  it('toggles a row in and out', () => {
    const one = toggled(new Set(), 'a');
    expect([...one]).toEqual(['a']);
    expect([...toggled(one, 'b')]).toEqual(['a', 'b']);
    expect([...toggled(one, 'a')]).toEqual([]);
  });

  it('remembers exactly the fields it changes', () => {
    const task = { id: 'a', status: 'open', done_at: null, due_date: '2026-12-09', topic_id: 't' } as unknown as Task;
    expect(previousFields(task, { status: 'done', done_at: 'x' })).toEqual({ status: 'open', done_at: null });
    expect(previousFields(task, { due_date: null })).toEqual({ due_date: '2026-12-09' });
  });

  it('lets the assignee tick off and reschedule, nothing else', () => {
    expect(mayChange({ access: 'assignee' }, 'status')).toBe(true);
    expect(mayChange({ access: 'assignee' }, 'date')).toBe(true);
    expect(mayChange({ access: 'assignee' }, 'topic')).toBe(false);
    expect(mayChange({ access: 'assignee' }, 'delete')).toBe(false);
    expect(mayChange({ access: 'full' }, 'delete')).toBe(true);
  });
});
