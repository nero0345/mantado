import { afterEach, describe, expect, it, vi } from 'vitest';
import { COLOR_THEMES, resolveColorTheme } from '@family-tasks/shared';
import { themeVariables } from './theme.ts';

describe('colour scheme', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('follows the system unless a scheme is chosen', () => {
    expect(resolveColorTheme('system', true).id).toBe('dark');
    expect(resolveColorTheme('system', false).id).toBe('light');
    expect(resolveColorTheme('light', true).id).toBe('light');
    expect(resolveColorTheme('wald', false).id).toBe('wald');
    expect(resolveColorTheme('gibt-es-nicht', true).id).toBe('dark');
  });

  it('turns a scheme into the CSS variables of tokens.css', () => {
    const vars = Object.fromEntries(themeVariables(COLOR_THEMES.find((t) => t.id === 'light')!));
    expect(vars['--header-bg']).toBe('#35628a');
    expect(vars['--text']).toBe('#243342');
  });

  it('ignores a stored scheme that no longer exists', async () => {
    vi.resetModules();
    vi.stubGlobal('localStorage', { getItem: () => 'sepia' });
    const { themeChoice } = await import('./theme.ts');
    expect(themeChoice()).toBe('system');
  });
});
