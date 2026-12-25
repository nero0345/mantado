// Shopping lists by department and with quantities (D-157).
//
// Departments: a word list (../shopping/sections.json, read by the Android app as well) assigns
// "Milch" to the chilled shelf and "Äpfel" to fruit and vegetables. A word also matches as the end
// of a German compound ("Hafermilch" → "milch"), and the longest matching word wins, so
// "Erdnussbutter" lands at breakfast and not next to the butter. What the list gets wrong can be
// changed per list: the topic keeps a map from item name to department (`shopping_sections`), so
// the choice holds for every member and for the next "Milch" as well.
//
// Quantities live in the title, so typing and dictation just work: "2 Milch", "2x Milch",
// "Milch x2" or "500 g Mehl". A plain count can be raised and lowered with + and −; adding an item
// that is already open raises its count instead of adding a second line.
//
// The rules are shared with the Android app through packages/shared/fixtures/rules.json.
import data from '../shopping/sections.json' with { type: 'json' };
import type { Lang } from './i18n.ts';

export type ShoppingSectionId = string;

export interface ShoppingSection {
  id: ShoppingSectionId;
  name: { de: string; en: string };
}

interface RawSection extends ShoppingSection {
  words: string[];
}

const RAW = data as { sections: RawSection[]; other: ShoppingSection };

/** All departments in store order, "other" last. */
export const SHOPPING_SECTIONS: readonly ShoppingSection[] = [...RAW.sections.map(({ id, name }) => ({ id, name })), RAW.other];
export const OTHER_SECTION: ShoppingSectionId = RAW.other.id;
/** The most departments a list may remember (also in openapi.yaml). */
export const MAX_SECTION_OVERRIDES = 500;

export function sectionName(id: ShoppingSectionId, lang: Lang): string {
  const section = SHOPPING_SECTIONS.find((s) => s.id === id) ?? RAW.other;
  return section.name[lang];
}

export function isSectionId(value: unknown): value is ShoppingSectionId {
  return typeof value === 'string' && SHOPPING_SECTIONS.some((s) => s.id === value);
}

// ---------------------------------------------------------------- quantities

const NUMBER_WORDS: Record<string, number> = {
  zwei: 2, drei: 3, vier: 4, fünf: 5, sechs: 6, sieben: 7, acht: 8, neun: 9, zehn: 10, elf: 11, zwölf: 12,
  two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
};

const UNITS =
  'g|gr|kg|mg|ml|cl|l|liter|litre|stück|stk|st|pck|pkg|packung|packungen|pack|packs|dose|dosen|flasche|flaschen|becher|bund|glas|gläser|tüte|tüten|beutel|rolle|rollen|kiste|kisten|pcs|pc|can|cans|bottle|bottles|bunch|jar|jars|tin|tins|box|boxes';

const COUNT_FIRST = /^(\d{1,3})\s*(?:[x×*]\s*|\s)(.+)$/i;
const COUNT_LAST = /^(.+?)\s+(?:[x×*]\s*(\d{1,3})|(\d{1,3})\s*[x×*])$/i;
const AMOUNT_FIRST = new RegExp(`^(\\d+(?:[.,]\\d+)?)\\s*(${UNITS})\\.?\\s+(.+)$`, 'i');
const WORD_FIRST = new RegExp(`^(${Object.keys(NUMBER_WORDS).join('|')})\\s+(.+)$`, 'i');

/** An item split into name and quantity. */
export interface ShoppingItem {
  /** The name without the quantity, as typed. */
  name: string;
  /** A plain count ("2× Milch"), 1 when none was given; null when [amount] is set. */
  count: number | null;
  /** An amount with a unit ("500 g"), shown as it was typed; null for a plain count. */
  amount: string | null;
}

export function parseShoppingItem(title: string): ShoppingItem {
  const text = title.trim().replace(/\s+/g, ' ');
  let m = AMOUNT_FIRST.exec(text);
  if (m && m[3]!.trim()) return { name: m[3]!.trim(), count: null, amount: `${m[1]} ${m[2]}` };
  m = COUNT_FIRST.exec(text);
  if (m && Number(m[1]) > 0 && m[2]!.trim()) return { name: m[2]!.trim(), count: Number(m[1]), amount: null };
  m = COUNT_LAST.exec(text);
  if (m && Number(m[2] ?? m[3]) > 0) return { name: m[1]!.trim(), count: Number(m[2] ?? m[3]), amount: null };
  m = WORD_FIRST.exec(text);
  if (m && m[2]!.trim()) return { name: m[2]!.trim(), count: NUMBER_WORDS[m[1]!.toLowerCase()]!, amount: null };
  return { name: text, count: 1, amount: null };
}

/** The title for an item: "Milch", "2× Milch" or "500 g Mehl". */
export function formatShoppingItem(item: ShoppingItem): string {
  if (item.amount) return `${item.amount} ${item.name}`;
  return item.count !== null && item.count > 1 ? `${item.count}× ${item.name}` : item.name;
}

export const MAX_COUNT = 999;

/** The title with the count changed by [delta], or null if it cannot change (an amount, or below 1). */
export function stepShoppingItem(title: string, delta: number): string | null {
  const item = parseShoppingItem(title);
  if (item.count === null) return null;
  const count = item.count + delta;
  if (count < 1 || count > MAX_COUNT) return null;
  return formatShoppingItem({ ...item, count });
}

/** The name in the form used for comparing and for remembered departments. */
export function shoppingKey(title: string): string {
  return parseShoppingItem(title)
    .name.toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Adding [title] to a list whose open items are [open]: either the id of an open item with the
 * same name and its new title (the counts add up), or null to add a new item. Items with an
 * amount ("500 g") are never merged.
 */
export function mergeShoppingItem(open: readonly { id: string; title: string }[], title: string): { id: string; title: string } | null {
  const added = parseShoppingItem(title);
  if (added.count === null) return null;
  const key = shoppingKey(title);
  for (const item of open) {
    const existing = parseShoppingItem(item.title);
    if (existing.count === null || shoppingKey(item.title) !== key) continue;
    const count = Math.min(existing.count + added.count, MAX_COUNT);
    return { id: item.id, title: formatShoppingItem({ ...existing, count }) };
  }
  return null;
}

// ---------------------------------------------------------------- suggestions

/** The most items a list remembers, and how long a remembered name may be (also in openapi.yaml). */
export const MAX_KNOWN_ITEMS = 300;
export const MAX_KNOWN_LENGTH = 100;
export const MAX_SUGGESTIONS = 4;

/** The remembered items after `titles` leave the list (newest first, without quantity, each name once) (D-210). */
export function rememberItems(known: readonly string[] | null | undefined, titles: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const title of [...titles, ...(known ?? [])]) {
    const name = parseShoppingItem(title).name;
    const key = shoppingKey(name);
    if (!key || name.length > MAX_KNOWN_LENGTH || seen.has(key)) continue;
    seen.add(key);
    out.push(name);
  }
  return out.slice(0, MAX_KNOWN_ITEMS);
}

/**
 * What to offer while `text` is typed (D-210): names the list had before and that are not open now,
 * as complete titles with the quantity typed so far. Names starting with the text come first, then
 * those with a word starting with it.
 */
export function suggestItems(text: string, open: readonly string[], done: readonly string[], known: readonly string[] | null | undefined): string[] {
  const typed = parseShoppingItem(text);
  const wanted = shoppingKey(typed.name);
  if (!wanted) return [];
  const taken = new Set(open.map(shoppingKey));
  const first: string[] = [];
  const later: string[] = [];
  for (const name of rememberItems(known, done)) {
    const key = shoppingKey(name);
    if (key === wanted || taken.has(key)) continue;
    if (key.startsWith(wanted)) first.push(name);
    else if (key.split(/[\s-]/).some((word) => word.startsWith(wanted))) later.push(name);
  }
  return [...first, ...later].slice(0, MAX_SUGGESTIONS).map((name) => formatShoppingItem({ ...typed, name }));
}

/** The open item that is meant by `text`, if there is one: adding it again raises its count. */
export function openItem(text: string, open: readonly string[]): string | null {
  const key = shoppingKey(text);
  return key ? (open.find((title) => shoppingKey(title) === key) ?? null) : null;
}

// ---------------------------------------------------------------- departments

interface Word {
  word: string;
  section: ShoppingSectionId;
  multi: boolean;
}

const WORDS: Word[] = RAW.sections.flatMap((s) => s.words.map((w) => ({ word: w.toLowerCase(), section: s.id, multi: w.includes(' ') })));
const SINGLE = new Map<string, ShoppingSectionId>();
for (const w of WORDS) if (!w.multi && !SINGLE.has(w.word)) SINGLE.set(w.word, w.section);
const MULTI = WORDS.filter((w) => w.multi);
const SECTION_ORDER = new Map(SHOPPING_SECTIONS.map((s, i) => [s.id, i]));

/** Shortest word that also matches as the end of a compound. */
const MIN_SUFFIX = 3;

/** A token and its forms without a plural ending ("tomaten" → "tomate"). */
function forms(token: string): string[] {
  const out = [token];
  for (const end of ['en', 'n', 'e', 's']) if (token.length > end.length + 2 && token.endsWith(end)) out.push(token.slice(0, -end.length));
  return out;
}

/** The department the word list gives an item, or "other". */
export function guessSection(title: string): ShoppingSectionId {
  const key = shoppingKey(title);
  if (!key) return OTHER_SECTION;
  let best: { section: ShoppingSectionId; length: number; exact: boolean } | null = null;
  const offer = (section: ShoppingSectionId, length: number, exact: boolean) => {
    if (
      !best ||
      length > best.length ||
      (length === best.length && exact && !best.exact) ||
      (length === best.length && exact === best.exact && SECTION_ORDER.get(section)! < SECTION_ORDER.get(best.section)!)
    ) {
      best = { section, length, exact };
    }
  };
  const padded = ` ${key} `;
  for (const w of MULTI) if (padded.includes(` ${w.word} `)) offer(w.section, w.word.length, true);
  for (const token of key.split(/[\s-]+/)) {
    for (const form of forms(token)) {
      const exact = SINGLE.get(form);
      if (exact) offer(exact, form.length, true);
      // The end of a compound: "hafermilch" → "milch".
      for (let i = 1; i <= form.length - MIN_SUFFIX; i++) {
        const tail = form.slice(i);
        const section = SINGLE.get(tail);
        if (section) {
          offer(section, tail.length, false);
          break; // longer tails come first
        }
      }
    }
  }
  return (best as { section: ShoppingSectionId } | null)?.section ?? OTHER_SECTION;
}

/** The department of an item: what the list remembers for its name, else the word list. */
export function sectionOf(title: string, overrides: Readonly<Record<string, string>> | null | undefined): ShoppingSectionId {
  const remembered = overrides?.[shoppingKey(title)];
  return isSectionId(remembered) ? remembered : guessSection(title);
}

/** The overrides after choosing [section] for [title]; null brings back the word list. */
export function withSectionOverride(
  overrides: Readonly<Record<string, string>> | null | undefined,
  title: string,
  section: ShoppingSectionId | null,
): Record<string, string> {
  const next = { ...(overrides ?? {}) };
  const key = shoppingKey(title);
  if (!key) return next;
  if (section === null || section === guessSection(title)) delete next[key];
  else next[key] = section;
  // Keep the map bounded: the oldest entries go first.
  const keys = Object.keys(next);
  for (const k of keys.slice(0, Math.max(0, keys.length - MAX_SECTION_OVERRIDES))) delete next[k];
  return next;
}

/** Open items grouped by department in store order; items keep their order within a group. */
export function groupBySection<T extends { title: string }>(
  items: readonly T[],
  overrides: Readonly<Record<string, string>> | null | undefined,
): { section: ShoppingSectionId; items: T[] }[] {
  const groups = new Map<ShoppingSectionId, T[]>();
  for (const item of items) {
    const section = sectionOf(item.title, overrides);
    const list = groups.get(section);
    if (list) list.push(item);
    else groups.set(section, [item]);
  }
  return SHOPPING_SECTIONS.filter((s) => groups.has(s.id)).map((s) => ({ section: s.id, items: groups.get(s.id)! }));
}
