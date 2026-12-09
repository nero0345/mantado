// What the command palette (Ctrl+K, D-161) offers for a query: pages, projects, tasks and
// "new task". Pure; components/CommandPalette.tsx shows it.
import { normalizeSearchText, searchWords } from '@family-tasks/shared';

export type PaletteItem =
  | { kind: 'page'; id: string; label: string; href: string }
  | { kind: 'topic'; id: string; label: string; href: string; color: string | null; icon?: string | null }
  | { kind: 'task'; id: string; label: string; hint: string | null; done: boolean }
  | { kind: 'create'; id: string; label: string; title: string };

/** True when every word of the query appears in the label (accents and case ignored). */
export function matches(label: string, query: string): boolean {
  const words = searchWords(query);
  if (words.length === 0) return true;
  const text = normalizeSearchText(label);
  return words.every((w) => text.includes(w));
}

const MAX_TASKS = 8;

/**
 * Items in the order shown. Without a query: pages and projects. With one: matching pages and
 * projects, then up to eight tasks (open before done, as `tasks` comes), last "create".
 */
export function paletteItems(
  query: string,
  pages: readonly Extract<PaletteItem, { kind: 'page' }>[],
  topics: readonly Extract<PaletteItem, { kind: 'topic' }>[],
  tasks: readonly Extract<PaletteItem, { kind: 'task' }>[],
  createLabel: (title: string) => string,
): PaletteItem[] {
  const q = query.trim();
  const items: PaletteItem[] = [...pages.filter((p) => matches(p.label, q)), ...topics.filter((t) => matches(t.label, q))];
  if (!q) return items;
  items.push(...tasks.slice(0, MAX_TASKS));
  items.push({ kind: 'create', id: 'create', label: createLabel(q), title: q });
  return items;
}

/** Arrow keys wrap around. */
export function moveActive(index: number, delta: number, count: number): number {
  if (count === 0) return 0;
  return (((index + delta) % count) + count) % count;
}
