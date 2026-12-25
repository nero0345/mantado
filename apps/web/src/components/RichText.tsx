// Notes and comments with clickable links (D-202) and highlighted mentions (D-204).
import type { MouseEvent, ReactNode } from 'react';
import { ExternalLink as LinkIcon, MapPin } from 'lucide-react';
import { linksIn, richText, t, type Mentionable } from '@family-tasks/shared';
import { openInBrowser } from '../lib/desktop.ts';
import { placeHref } from '../lib/places.ts';
import { isDesktop } from '../lib/platform.ts';
import { showToast } from '../lib/ui-state.ts';

/** A link out of the app: a new tab, in the desktop app the default browser. */
export function ExternalLink({ href, className, download, children }: { href: string; className?: string; /** A file of the server: the browser saves it. */ download?: boolean; children: ReactNode }) {
  // Another app takes these over (maps); a new tab would stay behind empty.
  const web = /^https?:/i.test(href);
  const open = (e: MouseEvent) => {
    e.stopPropagation();
    if (!isDesktop()) return;
    e.preventDefault();
    openInBrowser(href).catch(() => showToast(t('Der Link ließ sich nicht öffnen.'), 'error'));
  };
  return (
    <a href={href} className={className} download={download || undefined} target={web && !download ? '_blank' : undefined} rel="noopener noreferrer" onClick={open} onAuxClick={(e) => e.button === 1 && open(e)}>
      {children}
    </a>
  );
}

export function RichText({ text, users, me }: { text: string; users: readonly Mentionable[]; me: string }) {
  return richText(text, users).map((p, i) => {
    if (p.kind === 'link') {
      return (
        <ExternalLink key={i} href={p.href} className="text-link">
          {p.text}
        </ExternalLink>
      );
    }
    if (p.kind === 'mention') {
      return (
        <span key={i} className={`mention${p.user_ids.includes(me) ? ' mention--me' : ''}`}>
          {p.text}
        </span>
      );
    }
    return p.text;
  });
}

/** The links of a note, below its text field: inside the field they could not be tapped. */
export function NoteLinks({ text }: { text: string }) {
  const links = linksIn(text);
  if (links.length === 0) return null;
  return (
    <ul className="note-links" aria-label={t('Links in der Beschreibung')}>
      {links.map((l) => (
        <li key={l.href}>
          <ExternalLink href={l.href} className="text-link note-link">
            <LinkIcon size={14} aria-hidden /> <span>{l.text}</span>
          </ExternalLink>
        </li>
      ))}
    </ul>
  );
}

export function PlaceLink({ place }: { place: string }) {
  const { href, map } = placeHref(place, navigator.userAgent, /Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  return (
    <ExternalLink href={href} className="text-link note-link">
      {map ? <MapPin size={14} aria-hidden /> : <LinkIcon size={14} aria-hidden />} <span>{map ? t('In Karten öffnen') : t('Link öffnen')}</span>
    </ExternalLink>
  );
}
