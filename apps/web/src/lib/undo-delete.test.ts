// Deleting with "Rückgängig" (D-154).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const deleted = vi.hoisted(() => [] as string[]);
vi.mock('./actions.ts', () => ({ deleteTask: vi.fn(async (id: string) => void deleted.push(id)) }));

const { UNDO_MS, deleteWithUndo, flushDeletes, hiddenTaskIds, withoutHidden } = await import('./undo-delete.ts');
const { currentToasts } = await import('./ui-state.ts');

describe('deleting with undo', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    deleted.length = 0;
  });
  afterEach(() => vi.useRealTimers());

  it('hides at once and deletes when the time is up', async () => {
    deleteWithUndo([{ id: 'a' }, { id: 'b' }], '2 Einträge entfernt');
    expect([...hiddenTaskIds()]).toEqual(['a', 'b']);
    await vi.advanceTimersByTimeAsync(UNDO_MS - 1);
    expect(deleted).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(deleted).toEqual(['a', 'b']);
    expect(hiddenTaskIds().size).toBe(0);
  });

  it('undo brings them back and deletes nothing', async () => {
    deleteWithUndo([{ id: 'u' }], '„Brot“ gelöscht');
    const toast = currentToasts().at(-1)!;
    expect(toast).toMatchObject({ message: '„Brot“ gelöscht', action: { label: 'Rückgängig' } });
    toast.action!.run();
    expect(hiddenTaskIds().has('u')).toBe(false);
    await vi.advanceTimersByTimeAsync(UNDO_MS * 2);
    expect(deleted).toEqual([]);
  });

  it('flushes right away and only once', async () => {
    deleteWithUndo([{ id: 'c' }], '„Milch“ gelöscht');
    await flushDeletes();
    expect(deleted).toEqual(['c']);
    await vi.advanceTimersByTimeAsync(UNDO_MS * 2);
    expect(deleted).toEqual(['c']);
  });

  it('leaves out hidden tasks and their subtasks', () => {
    const tasks = [
      { id: 'a', parent_id: null },
      { id: 'a1', parent_id: 'a' },
      { id: 'b', parent_id: null },
    ] as Parameters<typeof withoutHidden>[0];
    expect(withoutHidden(tasks, new Set(['a'])).map((t) => t.id)).toEqual(['b']);
    expect(withoutHidden(tasks, new Set())).toBe(tasks);
  });
});
