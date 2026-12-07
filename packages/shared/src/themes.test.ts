import { describe, expect, it } from 'vitest';
import en from '../i18n/mantado.en.json' with { type: 'json' };
import { COLOR_THEMES, THEME_COLOR_KEYS, colorTheme, contrastRatio, resolveColorTheme } from './themes.ts';

describe('colour schemes', () => {
  it('has light and dark plus eight more', () => {
    expect(COLOR_THEMES.map((t) => t.id)).toEqual([
      'light', 'dark', 'salbei', 'sand', 'lavendel', 'rose', 'mitternacht', 'wald', 'aubergine', 'graphit',
    ]);
    expect(COLOR_THEMES.filter((t) => t.dark)).toHaveLength(5);
  });

  it('keeps the original light and dark colours', () => {
    expect(colorTheme('light')!.colors['header-bg']).toBe('#35628a');
    expect(colorTheme('dark')!.colors['header-bg']).toBe('#22384d');
    expect(resolveColorTheme(undefined, true).id).toBe('dark');
  });

  it('gives every scheme every colour, in a form both clients read', () => {
    for (const t of COLOR_THEMES) {
      expect(Object.keys(t.colors).sort(), t.id).toEqual([...THEME_COLOR_KEYS].sort());
      for (const [k, v] of Object.entries(t.colors)) expect(v, `${t.id} ${k}`).toMatch(/^#[0-9a-f]{6}([0-9a-f]{2})?$/);
    }
  });

  it('names every scheme in the English catalogue', () => {
    for (const t of COLOR_THEMES) expect((en as Record<string, string>)[t.name], t.name).toBeTruthy();
  });

  it('stays readable (WCAG AA) in every scheme', () => {
    for (const { id, colors: c } of COLOR_THEMES) {
      for (const bg of [c.bg, c.surface, c['surface-2']]) {
        expect(contrastRatio(c.text, bg), `${id} text`).toBeGreaterThanOrEqual(7);
        expect(contrastRatio(c['text-muted'], bg), `${id} muted`).toBeGreaterThanOrEqual(4.5);
      }
      expect(contrastRatio(c['on-primary'], c.primary), `${id} button`).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(c.primary, c.surface), `${id} primary`).toBeGreaterThanOrEqual(3);
      expect(contrastRatio(c['header-title'], c['header-bg']), `${id} header`).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(c['header-subtitle'], c['header-bg']), `${id} subtitle`).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(c['on-nav-active'], c['nav-active']), `${id} nav`).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(c.danger, c.surface), `${id} danger`).toBeGreaterThanOrEqual(3);
    }
  });
});
