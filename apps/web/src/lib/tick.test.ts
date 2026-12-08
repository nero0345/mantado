// The pop when ticking a task off.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Task } from '@family-tasks/shared';

const toggleDone = vi.fn((_task: Task) => Promise.resolve());
vi.mock('./actions.ts', () => ({ toggleDone: (task: Task) => toggleDone(task) }));
let reduced = false;
vi.mock('./manta.ts', () => ({ prefersReducedMotion: () => reduced }));

const { tick, TICK_MS } = await import('./tick.ts');

/** Enough of an element for tick(): a class list. */
function fakeCheck() {
  const classes = new Set<string>();
  return { classList: { add: (c: string) => classes.add(c), remove: (c: string) => classes.delete(c), contains: (c: string) => classes.has(c) } } as unknown as Element;
}

const task = (id: string, status: Task['status'] = 'open') => ({ id, status }) as Task;

describe('tick', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    toggleDone.mockClear();
    reduced = false;
  });
  afterEach(() => vi.useRealTimers());

  it('pops the check first and then marks the task done', async () => {
    const check = fakeCheck();
    const done = tick(task('a'), check);
    expect(check.classList.contains('check--pop')).toBe(true);
    expect(toggleDone).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(TICK_MS);
    await done;
    expect(toggleDone).toHaveBeenCalledTimes(1);
    expect(check.classList.contains('check--pop')).toBe(false);
  });

  it('ignores a second tap during the pop', async () => {
    const check = fakeCheck();
    const t = task('b');
    void tick(t, check);
    void tick(t, check);
    await vi.advanceTimersByTimeAsync(TICK_MS);
    expect(toggleDone).toHaveBeenCalledTimes(1);
  });

  it('reopens a done task at once', async () => {
    await tick(task('c', 'done'), fakeCheck());
    expect(toggleDone).toHaveBeenCalledTimes(1);
  });

  it('skips the pop with reduced motion', async () => {
    reduced = true;
    const check = fakeCheck();
    await tick(task('d'), check);
    expect(toggleDone).toHaveBeenCalledTimes(1);
    expect(check.classList.contains('check--pop')).toBe(false);
  });
});
