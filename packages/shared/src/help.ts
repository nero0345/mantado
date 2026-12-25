// In-app help (D-139). The texts live in ../help/help.json, which the Android app reads as well,
// so web, Linux app and phone explain things in the same words. This file picks what fits the
// platform and language, searches it and splits a body into paragraphs and lists.
import data from '../help/help.json' with { type: 'json' };
import { language, type Lang } from './i18n.ts';

export type HelpPlatform = 'web' | 'desktop' | 'android';
export const HELP_PLATFORMS: readonly HelpPlatform[] = ['web', 'desktop', 'android'];

interface Text {
  de: string;
  en: string;
}

interface RawItem {
  id: string;
  title: Text;
  body: Text;
  platforms?: HelpPlatform[];
  /** Tips only: the entry behind "Mehr dazu". */
  more?: string;
}

interface RawSection {
  id: string;
  title: Text;
  items: RawItem[];
}

export interface HelpItem {
  id: string;
  title: string;
  body: string;
}

export interface HelpSection {
  id: string;
  title: string;
  items: HelpItem[];
}

/** A block of a body: a paragraph, or a list of short lines. */
export type HelpBlock = { kind: 'text'; text: string } | { kind: 'list'; items: string[] };

export const HELP_RAW = data as { sections: RawSection[] };

/** The help for one platform in one language; sections without an entry left out. */
export function helpFor(platform: HelpPlatform, lang: Lang = language()): HelpSection[] {
  return HELP_RAW.sections
    .map((s) => ({
      id: s.id,
      title: s.title[lang],
      items: s.items
        .filter((i) => !i.platforms || i.platforms.includes(platform))
        .map((i) => ({ id: i.id, title: i.title[lang], body: i.body[lang] })),
    }))
    .filter((s) => s.items.length > 0);
}

/** Lower case without accents, so "Schlummern" finds "schlummern" and "Ubersicht" "Übersicht". */
function fold(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/** Entries whose title or text contains every word of the query; all of them for an empty query. */
export function searchHelp(sections: HelpSection[], query: string): HelpSection[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return sections;
  return sections
    .map((s) => ({ ...s, items: s.items.filter((i) => words.every((w) => fold(`${i.title} ${i.body}`).includes(w))) }))
    .filter((s) => s.items.length > 0);
}

export function helpBlocks(body: string): HelpBlock[] {
  return body.split(/\n\s*\n/).map((part) => {
    const lines = part.split('\n').map((l) => l.trim()).filter(Boolean);
    return lines.every((l) => l.startsWith('- '))
      ? { kind: 'list', items: lines.map((l) => l.slice(2)) }
      : { kind: 'text', text: lines.join(' ') };
  });
}

/** One entry by id, for the small question marks; undefined if it does not exist on this platform. */
export function helpItem(id: string, platform: HelpPlatform, lang: Lang = language()): HelpItem | undefined {
  for (const s of helpFor(platform, lang)) {
    const item = s.items.find((i) => i.id === id);
    if (item) return item;
  }
  return undefined;
}

/** The help section that feeds the "Wusstest du?" card on the start page (D-180). */
export const TIPS_SECTION = 'tips';

export interface Tip extends HelpItem {
  /** The help entry with the details, if any. */
  more?: string;
}

/** The tips for one platform, newest first, as they stand in help.json. */
export function tipsFor(platform: HelpPlatform, lang: Lang = language()): Tip[] {
  const section = HELP_RAW.sections.find((s) => s.id === TIPS_SECTION);
  return (section?.items ?? [])
    .filter((i) => !i.platforms || i.platforms.includes(platform))
    .map((i) => ({ id: i.id, title: i.title[lang], body: i.body[lang], ...(i.more ? { more: i.more } : {}) }));
}

/** What the card still has to show: every tip this device has not seen yet, in order. */
export function unseenTips(tips: readonly Tip[], seen: Iterable<string>): Tip[] {
  const known = new Set(seen);
  return tips.filter((t) => !known.has(t.id));
}

/** Entries the question marks next to tricky settings open, on every platform. */
export const HELP_LINKS = {
  recurrence: 'recurrence',
  quietHours: 'quiet-hours',
  serverAddress: 'server-address',
  delegate: 'delegate',
  rotation: 'rotation',
} as const;
