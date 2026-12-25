import { afterEach, expect, it, vi } from 'vitest';
import { reloadWhenSaved } from './unsaved.ts';

afterEach(() => vi.useRealTimers());

it('reloads at once without a draft, otherwise once it is saved (D-207)', () => {
  vi.useFakeTimers();
  const reload = vi.fn();
  let draft: Element | null = null;
  const page = { querySelector: () => draft };
  reloadWhenSaved(reload, page);
  expect(reload).toHaveBeenCalledTimes(1);

  draft = {} as Element;
  reloadWhenSaved(reload, page);
  vi.advanceTimersByTime(60_000);
  expect(reload).toHaveBeenCalledTimes(1);
  draft = null;
  vi.advanceTimersByTime(2_000);
  expect(reload).toHaveBeenCalledTimes(2);
  vi.advanceTimersByTime(60_000);
  expect(reload).toHaveBeenCalledTimes(2);
});
