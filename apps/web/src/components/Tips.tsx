// "Wusstest du?" (D-180): a card on the start page with one tip at a time, from the section "tips"
// of help.json. Each browser shows a tip once; a tip for a new feature shows up after the update.
// All of them stay in the help under "Tipps".
import { useMemo, useState } from 'react';
import { Lightbulb, X } from 'lucide-react';
import { Link } from 'wouter';
import { t, tipsFor, unseenTips } from '@family-tasks/shared';
import { isDesktop } from '../lib/platform.ts';
import { showToast } from '../lib/ui-state.ts';

const SEEN_KEY = 'mantado.tipsSeen';

export function loadSeenTips(): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(SEEN_KEY) ?? '[]') as unknown;
    return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function saveSeenTips(ids: readonly string[]) {
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify(ids));
  } catch {
    // private mode: the tips come again next time
  }
}

export function TipCard() {
  const all = useMemo(() => tipsFor(isDesktop() ? 'desktop' : 'web'), []);
  const [seen, setSeen] = useState(loadSeenTips);
  const unseen = unseenTips(all, seen);
  // How many there were when the card appeared, for "2 von 5".
  const [total] = useState(unseen.length);
  const tip = unseen[0];
  if (!tip) return null;
  const position = Math.max(1, total - unseen.length + 1);
  const last = unseen.length === 1;
  const done = (ids: string[]) => {
    const next = [...new Set([...seen, ...ids])];
    saveSeenTips(next);
    setSeen(next);
    if (unseenTips(all, next).length === 0) showToast(t('Alle Tipps stehen in der Hilfe unter „Tipps“.'));
  };
  return (
    <aside className="tip-card" aria-label={t('Wusstest du?')}>
      <div className="tip-card__head">
        <Lightbulb size={18} aria-hidden />
        <span className="tip-card__label">{t('Wusstest du?')}</span>
        {total > 1 && <span className="tip-card__count">{t('{n} von {total}', { n: position, total })}</span>}
        <button type="button" className="icon-btn icon-btn--sm tip-card__close" aria-label={t('Tipps ausblenden')} title={t('Tipps ausblenden')} onClick={() => done(unseen.map((x) => x.id))}>
          <X size={16} />
        </button>
      </div>
      <strong className="tip-card__title">{tip.title}</strong>
      <p className="tip-card__body">{tip.body}</p>
      <div className="tip-card__actions">
        {tip.more && (
          <Link href={`/help#${tip.more}`} className="tip-card__more">
            {t('Mehr dazu')}
          </Link>
        )}
        <button type="button" className="btn btn--secondary btn--sm" onClick={() => done([tip.id])}>
          {last ? t('Fertig') : t('Nächster Tipp')}
        </button>
      </div>
    </aside>
  );
}
