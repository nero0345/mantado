// Choice of the colour scheme (D-118): "like the system" and one small preview per scheme.
import type { ReactNode } from 'react';
import { COLOR_THEMES, SYSTEM_THEME, colorTheme, t, type ColorTheme } from '@family-tasks/shared';
import { setThemeChoice, useThemeChoice } from '../lib/theme.ts';

/** A tiny page in the scheme's colours: header with wave, a card with a ticked task. */
function Preview({ theme, clip }: { theme: ColorTheme; clip?: string }) {
  const c = theme.colors;
  return (
    <g clipPath={clip}>
      <rect width="80" height="56" fill={c.bg} />
      <path d="M0 0H80V15C62 20 46 13 30 17S8 19 0 16Z" fill={c['header-bg']} />
      <rect x="7" y="5" width="26" height="4" rx="2" fill={c['header-title']} />
      <rect x="7" y="24" width="66" height="24" rx="4" fill={c.surface} />
      <circle cx="15" cy="32" r="3.2" fill={c.primary} />
      <rect x="22" y="30.5" width="40" height="3" rx="1.5" fill={c.text} />
      <circle cx="15" cy="41" r="3" fill="none" stroke={c['text-muted']} strokeWidth="1.2" />
      <rect x="22" y="39.5" width="30" height="3" rx="1.5" fill={c['text-muted']} />
    </g>
  );
}

function Tile({ value, label, children }: { value: string; label: string; children: ReactNode }) {
  const chosen = useThemeChoice() === value;
  return (
    <button
      type="button"
      role="radio"
      aria-checked={chosen}
      className={`theme-picker__item${chosen ? ' is-active' : ''}`}
      onClick={() => setThemeChoice(value)}
    >
      <svg className="theme-picker__preview" viewBox="0 0 80 56" aria-hidden="true">
        {children}
      </svg>
      <span>{label}</span>
    </button>
  );
}

export function ThemePicker() {
  return (
    <div className="theme-picker" role="radiogroup" aria-label={t('Farbschema')}>
      <Tile value={SYSTEM_THEME} label={t('Wie System')}>
        <defs>
          <clipPath id="theme-picker-half">
            <path d="M48 0H80V56H32Z" />
          </clipPath>
        </defs>
        <Preview theme={colorTheme('light')!} />
        <Preview theme={colorTheme('dark')!} clip="url(#theme-picker-half)" />
      </Tile>
      {COLOR_THEMES.map((theme) => (
        <Tile key={theme.id} value={theme.id} label={t(theme.name)}>
          <Preview theme={theme} />
        </Tile>
      ))}
    </div>
  );
}
