import { describe, expect, it } from 'vitest';
import { darkVariant, MIN_LUMINANCE, relativeLuminance, textOn } from './colors.ts';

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

describe('textOn (D-189)', () => {
  it('is readable on every project colour', () => {
    for (const hex of ['#22706A', '#3B7DBF', '#7A5BC7', '#C2417A', '#C2412D', '#D08A1E', '#6B8E23', '#6B7280', '#FFFF00', '#000000']) {
      const [a, b] = [relativeLuminance(hex), relativeLuminance(textOn(hex))].sort((x, y) => y - x) as [number, number];
      expect((a + 0.05) / (b + 0.05), hex).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('prefers white', () => {
    expect(textOn('#22706A')).toBe('#FFFFFF');
    expect(textOn('#D08A1E')).toBe('#000000');
  });
});
