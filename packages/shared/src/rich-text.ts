// Links and mentions in notes and comments (D-202, D-204). Texts stay plain text: a link is
// whatever starts with http(s):// or www., a mention is "@" plus the name of a user. The same
// rules in Kotlin: apps/android/…/core/RichText.kt, with common test cases in fixtures/rules.json.
import { normalizeSearchText } from './search.ts';
import type { Task, Topic, Uuid } from './types.ts';

export interface Mentionable {
  id: Uuid;
  username: string;
  display_name: string;
}

export type TextPart =
  | { kind: 'text'; text: string }
  | { kind: 'link'; text: string; href: string }
  | { kind: 'mention'; text: string; user_ids: Uuid[] };

// Only http and https, so a text can never smuggle in javascript: or another app's scheme. Characters
// that turn the reading direction around are not part of a link: they could disguise its target.
const LINK = /(?<![\p{L}\p{N}_])(?:https?:\/\/|www\.)[\p{L}\p{N}][^\s<>"\u200e\u200f\u202a-\u202e\u2066-\u2069]*/giu;
const TRAILING = /[.,;:!?'»“”‘’…*]$/u;
const BRACKETS: Record<string, string> = { ')': '(', ']': '[', '}': '{' };

/** A full stop or bracket after a link belongs to the sentence, not to the link. */
function trimLink(link: string): string {
  let s = link;
  for (;;) {
    const last = s.slice(-1);
    const open = BRACKETS[last];
    if (TRAILING.test(s) || (open !== undefined && s.split(last).length > s.split(open).length)) s = s.slice(0, -1);
    else return s;
  }
}

const isWord = (char: string | undefined) => char !== undefined && /[\p{L}\p{N}_]/u.test(char);

/** The longest name of a user right after the "@" at `at`, with everyone who has it. */
function mentionAt(text: string, at: number, users: readonly Mentionable[]): { end: number; user_ids: Uuid[] } | null {
  if (at > 0 && isWord(text[at - 1])) return null;
  let length = 0;
  let ids: Uuid[] = [];
  for (const u of users) {
    for (const name of new Set([u.display_name.trim(), u.username])) {
      if (!name || name.length < length || isWord(text[at + 1 + name.length])) continue;
      if (text.slice(at + 1, at + 1 + name.length).toLowerCase() !== name.toLowerCase()) continue;
      if (name.length > length) ids = [];
      length = name.length;
      if (!ids.includes(u.id)) ids.push(u.id);
    }
  }
  return length > 0 ? { end: at + 1 + length, user_ids: ids } : null;
}

/** Splits a text into plain parts, links and mentions. */
export function richText(text: string, users: readonly Mentionable[] = []): TextPart[] {
  const parts: TextPart[] = [];
  const plain = (from: number, to: number) => {
    let start = from;
    for (let at = text.indexOf('@', from); at !== -1 && at < to; at = text.indexOf('@', at + 1)) {
      const mention = mentionAt(text, at, users);
      if (!mention || mention.end > to) continue;
      if (at > start) parts.push({ kind: 'text', text: text.slice(start, at) });
      parts.push({ kind: 'mention', text: text.slice(at, mention.end), user_ids: mention.user_ids });
      start = mention.end;
      at = mention.end - 1;
    }
    if (start < to) parts.push({ kind: 'text', text: text.slice(start, to) });
  };
  let done = 0;
  for (const m of text.matchAll(LINK)) {
    const link = trimLink(m[0]);
    plain(done, m.index);
    parts.push({ kind: 'link', text: link, href: /^www\./i.test(link) ? `https://${link}` : link });
    done = m.index + link.length;
  }
  plain(done, text.length);
  return parts;
}

/** The links of a text, each once. */
export function linksIn(text: string): { text: string; href: string }[] {
  const seen = new Set<string>();
  return richText(text).flatMap((p) => (p.kind === 'link' && !seen.has(p.href) && seen.add(p.href) ? [{ text: p.text, href: p.href }] : []));
}

/** Everyone a text mentions. */
export function mentionedUsers(text: string, users: readonly Mentionable[]): Uuid[] {
  return [...new Set(richText(text, users).flatMap((p) => (p.kind === 'mention' ? p.user_ids : [])))];
}

/** Who can see a task, as far as this device knows: those who can be mentioned on it. For a subtask, pass its parent. */
export function taskAudience(task: Pick<Task, 'creator_id' | 'assignee_id'>, topic: Pick<Topic, 'owner_id' | 'shared' | 'member_ids'> | undefined): Set<Uuid> {
  const ids = new Set<Uuid>(topic ? [topic.owner_id, ...(topic.shared ? topic.member_ids : [])] : [task.creator_id]);
  if (task.assignee_id) ids.add(task.assignee_id);
  return ids;
}

const MAX_QUERY = 60;

/** While typing "@an": where the "@" is and who could be meant; null when nothing is being mentioned. */
export function mentionSuggestions<T extends Mentionable>(text: string, caret: number, users: readonly T[]): { start: number; users: T[] } | null {
  const start = text.lastIndexOf('@', caret - 1);
  if (start === -1 || caret < 1 || caret - start > MAX_QUERY || (start > 0 && isWord(text[start - 1]))) return null;
  const query = normalizeSearchText(text.slice(start + 1, caret));
  if (/\s$/.test(text.slice(start + 1, caret)) || text.slice(start, caret).includes('\n')) return null;
  const matches = users.filter((u) => {
    const name = normalizeSearchText(u.display_name);
    return name.startsWith(query) || name.includes(` ${query}`) || normalizeSearchText(u.username).startsWith(query);
  });
  return matches.length > 0 ? { start, users: matches } : null;
}

/** What to write for a user: the display name, or the username where two people share a name. */
export function mentionName(user: Mentionable, users: readonly Mentionable[]): string {
  const name = user.display_name.trim();
  const same = (s: string) => s.trim().toLowerCase() === name.toLowerCase();
  const unique = name !== '' && users.every((u) => u.id === user.id || (!same(u.display_name) && !same(u.username)));
  return unique ? name : user.username;
}
