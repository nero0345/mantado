// Colour schemes (D-114, D-118). The palettes live in ../themes/themes.json, which the phone app
// reads as well, so a scheme looks the same in the browser, the Linux app and on Android.
import data from '../themes/themes.json' with { type: 'json' };

/** The colour roles of a scheme, named like the CSS variables in apps/web/src/styles/tokens.css. */
export const THEME_COLOR_KEYS = [
  'bg', 'surface', 'surface-2', 'surface-3', 'border', 'outline', 'text', 'text-muted', 'text-subtle',
  'primary', 'primary-strong', 'primary-soft', 'on-primary', 'accent', 'on-accent', 'nav-active',
  'on-nav-active', 'logo-body', 'logo-wing', 'danger', 'danger-soft', 'warning', 'success', 'info',
  'overlay', 'header-bg', 'header-title', 'header-subtitle', 'header-line',
] as const;

export type ThemeColorKey = (typeof THEME_COLOR_KEYS)[number];

export interface ColorTheme {
  id: string;
  /** German name, the key for t(). */
  name: string;
  /** A dark scheme: system bars, shadows and the manta follow this. */
  dark: boolean;
  /** "#rrggbb", or "#rrggbbaa" where something lies on top of other colours. */
  colors: Record<ThemeColorKey, string>;
}

interface ThemeData {
  default: { light: string; dark: string };
  themes: ColorTheme[];
}

const THEMES = data as ThemeData;

export const COLOR_THEMES: readonly ColorTheme[] = THEMES.themes;

/** "system" follows the light or dark setting of the device; anything else is a scheme id. */
export const SYSTEM_THEME = 'system';

export function colorTheme(id: string | null | undefined): ColorTheme | undefined {
  return COLOR_THEMES.find((t) => t.id === id);
}

/** Which scheme to show for a choice, given whether the device is dark right now. */
export function resolveColorTheme(choice: string | null | undefined, systemDark: boolean): ColorTheme {
  return colorTheme(choice) ?? colorTheme(systemDark ? THEMES.default.dark : THEMES.default.light)!;
}

/** WCAG contrast ratio of two "#rrggbb" colours, from 1 to 21. */
export function contrastRatio(a: string, b: string): number {
  const lum = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}
