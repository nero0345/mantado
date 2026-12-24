// The help page (D-139): all entries of help.json for this platform, searchable.
import { useEffect, useMemo, useState } from 'react';
import { Search, X } from 'lucide-react';
import { helpFor, searchHelp, t } from '@family-tasks/shared';
import { EmptyState } from '../components/common.tsx';
import { HelpBody, helpPlatform } from '../components/Help.tsx';
import { WaveHeader } from '../components/PageHeader.tsx';

export function HelpPage() {
  const all = useMemo(() => helpFor(helpPlatform()), []);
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
