// In-app help (D-139): the small question marks next to tricky settings. The help page itself is
// pages/HelpPage.tsx, so that it loads on its own (D-200). The texts come from
// @family-tasks/shared (help.json), the same as on Android; the Linux app gets its own entries
// (tray, autostart) instead of the browser ones.
import { useRef, useState } from 'react';
import { CircleHelp } from 'lucide-react';
import { Link } from 'wouter';
import { helpBlocks, helpItem, t, type HelpPlatform } from '@family-tasks/shared';
import { useSession } from '../lib/hooks.ts';
import { isDesktop } from '../lib/platform.ts';
import { Popover } from './Popover.tsx';

export const helpPlatform = (): HelpPlatform => (isDesktop() ? 'desktop' : 'web');

/** A body from help.json: paragraphs and short lists. */
export function HelpBody({ body }: { body: string }) {
  return (
    <div className="help-body">
      {helpBlocks(body).map((b, i) =>
        b.kind === 'list' ? (
          <ul key={i}>
            {b.items.map((item, k) => (
              <li key={k}>{item}</li>
            ))}
          </ul>
        ) : (
          <p key={i}>{b.text}</p>
        ),
      )}
    </div>
  );
}

/** A small question mark that shows one help entry next to the setting it explains. */
export function HelpHint({ id }: { id: string }) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const session = useSession();
  const item = helpItem(id, helpPlatform());
  if (!item) return null;
  return (
    <>
      <button
        type="button"
        ref={button}
        className="icon-btn icon-btn--sm help-hint"
        aria-label={t('Hilfe: {title}', { title: item.title })}
        title={t('Hilfe')}
        aria-expanded={open}
        onClick={(e) => {
          // Inside a label the click would otherwise also go to its field.
          e.preventDefault();
          setOpen((o) => !o);
        }}
      >
        <CircleHelp size={16} />
      </button>
      {open && (
        <Popover anchor={button} onClose={() => setOpen(false)} title={item.title}>
          <div className="help-pop">
            <strong className="help-pop__title">{item.title}</strong>
            <HelpBody body={item.body} />
            {session && (
              <Link href={`/help#${id}`} className="help-pop__more" onClick={() => setOpen(false)}>
                {t('Mehr in der Hilfe')}
              </Link>
            )}
          </div>
        </Popover>
      )}
    </>
  );
}
