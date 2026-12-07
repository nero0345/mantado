// In-app help (D-139): the help page and the small question marks next to tricky settings. The
// texts come from @family-tasks/shared (help.json), the same as on Android; the Linux app gets
// its own entries (tray, autostart) instead of the browser ones.
import { useEffect, useMemo, useRef, useState } from 'react';
import { CircleHelp, Search, X } from 'lucide-react';
import { Link } from 'wouter';
import { helpBlocks, helpFor, helpItem, searchHelp, t, type HelpPlatform } from '@family-tasks/shared';
import { useSession } from '../lib/hooks.ts';
import { isDesktop } from '../lib/platform.ts';
import { EmptyState } from './common.tsx';
import { WaveHeader } from './PageHeader.tsx';
import { Popover } from './Popover.tsx';

const platform = (): HelpPlatform => (isDesktop() ? 'desktop' : 'web');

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

export function HelpPage() {
  const all = useMemo(() => helpFor(platform()), []);
  const [query, setQuery] = useState('');
  // /help#recurrence opens that entry, as the question marks link here.
  const [initial] = useState(() => decodeURIComponent(location.hash.slice(1)));
  const shown = searchHelp(all, query);
  const searching = query.trim() !== '';

  useEffect(() => {
    if (initial) document.getElementById(`help-${initial}`)?.scrollIntoView({ block: 'center' });
  }, [initial]);

  return (
    <>
      <WaveHeader title={t('Hilfe')} subtitle={t('Kurz erklärt, wie Mantado funktioniert.')} />
      <div className="page">
        <div className="task-search help-search">
          <label className="task-search__field">
            <Search size={18} aria-hidden />
            <input
              type="search"
              className="task-search__input"
              placeholder={t('Hilfe durchsuchen …')}
              aria-label={t('Hilfe durchsuchen')}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              enterKeyHint="search"
            />
            {query && (
              <button type="button" className="icon-btn icon-btn--sm" aria-label={t('Suche leeren')} onClick={() => setQuery('')}>
                <X size={16} />
              </button>
            )}
          </label>
        </div>
        {shown.length === 0 && <EmptyState>{t('Dazu steht hier nichts. Versuch es mit einem anderen Wort.')}</EmptyState>}
        {shown.map((s) => (
          <section className="panel help" key={s.id}>
            <h2>{s.title}</h2>
            {s.items.map((i) => (
              // While searching, every hit is open; otherwise only the one the link asked for.
              <details key={`${i.id}${searching ? '-q' : ''}`} id={`help-${i.id}`} className="help__item" open={searching || i.id === initial}>
                <summary>{i.title}</summary>
                <HelpBody body={i.body} />
              </details>
            ))}
          </section>
        ))}
      </div>
    </>
  );
}

/** A small question mark that shows one help entry next to the setting it explains. */
export function HelpHint({ id }: { id: string }) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const session = useSession();
  const item = helpItem(id, platform());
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
