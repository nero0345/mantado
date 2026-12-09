import { describe, expect, it } from 'vitest';
import { darkVariant, MIN_LUMINANCE, relativeLuminance } from './colors.ts';

describe('darkVariant', () => {
  it('lightens dark colours until they are readable on dark surfaces', () => {
    const v = darkVariant('#35628A');
    expect(v).not.toBe('#35628A');
    expect(relativeLuminance(v)).toBeGreaterThanOrEqual(MIN_LUMINANCE);
    // Not more than needed: one step less would still be too dark.
    expect(relativeLuminance(v)).toBeLessThan(MIN_LUMINANCE + 0.08);
  });

  it('keeps light colours and ignores what is not a colour', () => {
    expect(darkVariant('#D08A1E')).toBe('#D08A1E');
    expect(darkVariant('nonsense')).toBe('nonsense');
    expect(darkVariant('#000000')).toMatch(/^#[0-9A-F]{6}$/);
  });
});
