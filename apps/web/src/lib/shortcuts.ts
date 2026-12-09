// Keyboard shortcuts of the web app and the Linux app (D-161). Pure, so they can be tested
// without a browser; components/Shortcuts.tsx carries out what this returns.
import { N_ } from '@family-tasks/shared';

export type ShortcutAction =
  | 'palette'
  | 'help'
  | 'new'
  | 'search'
  | 'next'
  | 'prev'
  | 'toggle'
  | 'go-start'
  | 'go-tasks'
  | 'go-calendar'
  | 'go-topics'
  | 'go-settings';

export interface KeyLike {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  target: { tagName?: string; isContentEditable?: boolean } | null;
}

/** Typing into a field: letters belong to the text, not to shortcuts. */
export function isTyping(target: KeyLike['target']): boolean {
  if (!target) return false;
  const tag = (target.tagName ?? '').toUpperCase();
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable === true;
}

const AFTER_G: Record<string, ShortcutAction> = {
  s: 'go-start',
  t: 'go-tasks',
  c: 'go-calendar',
  p: 'go-topics',
  ',': 'go-settings',
};

const SINGLE: Record<string, ShortcutAction> = {
  '?': 'help',
  n: 'new',
  '/': 'search',
  j: 'next',
  k: 'prev',
  x: 'toggle',
};

/**
 * What a key press means. `afterG` is true when the previous key was a lone "g" (go to …).
 * Returns 'g' for that first half, null for keys that are not shortcuts.
 */
export function shortcutFor(e: KeyLike, afterG: boolean): ShortcutAction | 'g' | null {
  // Ctrl+K / Cmd+K works everywhere, also inside a text field.
  if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'k') return 'palette';
  if (e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target)) return null;
  if (afterG) return AFTER_G[e.key.toLowerCase()] ?? null;
  if (e.key === 'g') return 'g';
  return SINGLE[e.key] ?? null;
}

/** For the overview behind "?". Keys as shown, description as an i18n key. */
export const SHORTCUT_LIST: readonly { keys: string[]; label: string }[] = [
  { keys: ['Strg', 'K'], label: N_('Befehle und Suche') },
  { keys: ['N'], label: N_('Neue Aufgabe') },
  { keys: ['/'], label: N_('Aufgaben durchsuchen') },
  { keys: ['J'], label: N_('Nächste Aufgabe') },
  { keys: ['K'], label: N_('Vorige Aufgabe') },
  { keys: ['X'], label: N_('Erledigen oder wieder öffnen') },
  { keys: ['Enter'], label: N_('Aufgabe öffnen') },
  { keys: ['Esc'], label: N_('Schließen') },
  { keys: ['G', 'S'], label: N_('Zur Startseite') },
  { keys: ['G', 'T'], label: N_('Zu den Aufgaben') },
  { keys: ['G', 'C'], label: N_('Zum Kalender') },
  { keys: ['G', 'P'], label: N_('Zu den Projekten') },
  { keys: ['G', ','], label: N_('Zu den Einstellungen') },
  { keys: ['?'], label: N_('Diese Übersicht') },
];
