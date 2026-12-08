import { describe, expect, it } from 'vitest';
import { toastBottom } from './toast-lift.ts';

const box = (top: number, height: number) => ({ top, height, bottom: top + height });

describe('toastBottom', () => {
  it('leaves the toasts alone without bars at the bottom', () => {
    expect(toastBottom([], 800)).toBeNull();
  });

  it('ignores the full-height sidebar on wide screens', () => {
    expect(toastBottom([box(0, 800)], 800)).toBeNull();
  });

  it('sits above the bottom navigation', () => {
    expect(toastBottom([box(751, 61)], 812, 12)).toBe(73);
  });

  it('sits above the quick-add field when it is on top of the navigation', () => {
    expect(toastBottom([box(751, 61), box(701, 50)], 812, 12)).toBe(123);
  });

  it('skips hidden bars', () => {
    expect(toastBottom([box(0, 0), box(750, 62)], 812, 12)).toBe(74);
  });
});
