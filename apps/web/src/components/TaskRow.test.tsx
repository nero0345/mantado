// Swiping left on a task row (D-098, D-150).
import { describe, expect, it } from 'vitest';
import { leftSwipe } from './TaskRow.tsx';

describe('swiping left', () => {
  it('postpones open tasks', () => {
    expect(leftSwipe({ status: 'open', access: 'full' })).toBe('postpone');
    expect(leftSwipe({ status: 'in_progress', access: 'assignee' })).toBe('postpone');
  });

  it('deletes done tasks only for whoever may delete them', () => {
    expect(leftSwipe({ status: 'done', access: 'full' })).toBe('delete');
    expect(leftSwipe({ status: 'done', access: 'assignee' })).toBeNull();
  });
});
