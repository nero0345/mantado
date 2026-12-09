// Carries out the keyboard shortcuts (D-161, lib/shortcuts.ts) and shows the overview behind "?".
import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'wouter';
import { t } from '@family-tasks/shared';
import { SHORTCUT_LIST, shortcutFor, type ShortcutAction } from '../lib/shortcuts.ts';
import { CommandPalette } from './CommandPalette.tsx';
import { Dialog } from './common.tsx';

const PALETTE_EVENT = 'mantado:palette';

/** Opens the command palette from a button (the search entry in the sidebar). */
export function openPalette() {
  window.dispatchEvent(new Event(PALETTE_EVENT));
}

/** Rows j and k walk through: tasks in lists, Kanban cards, shopping items. */
const ROWS = '.main .task-row__body, .main .kanban-card__body, .main .shopping-item__main';

function focusRow(delta: 1 | -1) {
  const rows = [...document.querySelectorAll<HTMLElement>(ROWS)].filter((el) => el.offsetParent !== null);
  if (rows.length === 0) return;
  const current = rows.findIndex((el) => el === document.activeElement);
  const next = current === -1 ? (delta === 1 ? 0 : rows.length - 1) : Math.min(rows.length - 1, Math.max(0, current + delta));
  rows[next]!.focus();
  rows[next]!.scrollIntoView({ block: 'nearest' });
}

function toggleFocused() {
  const el = document.activeElement as HTMLElement | null;
  if (!el?.matches(ROWS)) return;
  if (el.matches('.shopping-item__main')) return el.click();
  el.closest('li, .kanban-card')?.querySelector<HTMLElement>('.check')?.click();
}

/** Waits a moment for a page to render, then focuses its field. */
function focusLater(selector: string) {
  let tries = 0;
  const attempt = () => {
    const field = document.querySelector<HTMLElement>(selector);
    if (field) field.focus();
    else if (tries++ < 10) setTimeout(attempt, 30);
  };
  attempt();
}

export function Shortcuts() {
  const [, navigate] = useLocation();
  const [palette, setPalette] = useState(false);
  const [help, setHelp] = useState(false);
  const afterG = useRef<number | null>(null);

  useEffect(() => {
    const act = (action: ShortcutAction) => {
      switch (action) {
        case 'palette':
          return setPalette((open) => !open);
        case 'help':
          return setHelp(true);
        case 'new':
          if (!document.querySelector('.quick-add__input')) navigate('/');
          return focusLater('.quick-add__input');
        case 'search':
          navigate('/tasks');
          return focusLater('.task-search__input');
        case 'next':
          return focusRow(1);
        case 'prev':
          return focusRow(-1);
        case 'toggle':
          return toggleFocused();
        case 'go-start':
          return navigate('/');
        case 'go-tasks':
          return navigate('/tasks');
        case 'go-calendar':
          return navigate('/calendar');
        case 'go-topics':
          return navigate('/topics');
        case 'go-settings':
          return navigate('/settings');
      }
    };
    const onKey = (e: KeyboardEvent) => {
      // A dialog is open: it handles its own keys (Esc, arrows), except Ctrl+K for the palette.
      const inDialog = document.querySelector('dialog[open]') !== null;
      const target = e.target instanceof HTMLElement ? e.target : null;
      const result = shortcutFor({ key: e.key, ctrlKey: e.ctrlKey, metaKey: e.metaKey, altKey: e.altKey, target }, afterG.current !== null);
      if (afterG.current !== null) {
        window.clearTimeout(afterG.current);
        afterG.current = null;
      }
      if (result === null || (inDialog && result !== 'palette')) return;
      e.preventDefault();
      if (result === 'g') afterG.current = window.setTimeout(() => (afterG.current = null), 1200);
      else act(result);
    };
    const onOpen = () => setPalette(true);
    window.addEventListener('keydown', onKey);
    window.addEventListener(PALETTE_EVENT, onOpen);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener(PALETTE_EVENT, onOpen);
    };
  }, [navigate]);

  return (
    <>
      {palette && <CommandPalette onClose={() => setPalette(false)} onShortcuts={() => setHelp(true)} />}
      {help && (
        <Dialog title={t('Tastenkürzel')} onClose={() => setHelp(false)}>
          <dl className="shortcut-list">
            {SHORTCUT_LIST.map((s) => (
              <div key={s.label} className="shortcut-list__row">
                <dt>
                  {s.keys.map((k, i) => (
                    <kbd key={i} className="kbd">
                      {k === 'Strg' ? t('Strg') : k}
                    </kbd>
                  ))}
                </dt>
                <dd>{t(s.label)}</dd>
              </div>
            ))}
          </dl>
          <p className="hint">{t('Im Textfeld zählen die Buchstaben als Text. Nur Strg+K geht überall.')}</p>
        </Dialog>
      )}
    </>
  );
}
