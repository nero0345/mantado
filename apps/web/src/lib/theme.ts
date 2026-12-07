// Colour scheme of this device (D-114, D-118): follow the system, or one of the schemes from
// packages/shared/themes/themes.json. Stored per browser like the other view settings. The colours
// go onto <html> as CSS variables, `data-theme` says whether the scheme is light or dark.
import { useSyncExternalStore } from 'react';
import { SYSTEM_THEME, THEME_COLOR_KEYS, colorTheme, resolveColorTheme, type ColorTheme, type ThemeColorKey } from '@family-tasks/shared';

const KEY = 'mantado.theme';
const listeners = new Set<() => void>();

/** "system" or the id of a scheme. */
export function themeChoice(): string {
  try {
    const v = localStorage.getItem(KEY);
    return v && colorTheme(v) ? v : SYSTEM_THEME;
  } catch {
    return SYSTEM_THEME;
  }
}

let current = typeof localStorage === 'undefined' ? SYSTEM_THEME : themeChoice();

export function useThemeChoice(): string {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
    () => SYSTEM_THEME,
  );
}

/** A colour of the scheme in use, e.g. for drawings that cannot read CSS variables. */
export function themeColor(key: ThemeColorKey, fallback: string): string {
  if (typeof document === 'undefined') return fallback;
  return document.documentElement.style.getPropertyValue(`--${key}`).trim() || fallback;
}

const media = () => window.matchMedia?.('(prefers-color-scheme: dark)');

/** The CSS variables of a scheme, e.g. `--header-bg`. */
export function themeVariables(theme: ColorTheme): [string, string][] {
  return THEME_COLOR_KEYS.map((k) => [`--${k}`, theme.colors[k]]);
}

/** Sets the colours, `data-theme` and the browser bar colour from the stored choice and the system. */
export function applyTheme(choice: string = current): void {
  const theme = resolveColorTheme(choice, media()?.matches ?? false);
  const root = document.documentElement;
  for (const [name, value] of themeVariables(theme)) root.style.setProperty(name, value);
  const mode = theme.dark ? 'dark' : 'light';
  root.dataset.theme = mode;
  root.dataset.scheme = theme.id;
  root.style.colorScheme = mode;
  // Same colour as the header, so the browser bar and the wave form one surface (D-116).
  for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
    meta.content = theme.colors['header-bg'];
    meta.removeAttribute('media');
  }
}

export function setThemeChoice(choice: string): void {
  try {
    if (choice === SYSTEM_THEME) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, choice);
  } catch {
    // private mode: applies until the page is closed
  }
  current = choice;
  applyTheme(choice);
  for (const l of listeners) l();
}

/** Once at start: apply, and follow the system while "system" is chosen. */
export function initTheme(): void {
  applyTheme();
  media()?.addEventListener('change', () => applyTheme());
  // Another tab changed it.
  window.addEventListener('storage', (e) => {
    if (e.key !== KEY) return;
    current = themeChoice();
    applyTheme();
    for (const l of listeners) l();
  });
}
