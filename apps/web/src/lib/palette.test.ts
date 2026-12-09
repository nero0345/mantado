import { describe, expect, it } from 'vitest';
import { matches, moveActive, paletteItems, type PaletteItem } from './palette.ts';

const pages = [
  { kind: 'page' as const, id: 'start', label: 'Start', href: '/' },
  { kind: 'page' as const, id: 'calendar', label: 'Kalender', href: '/calendar' },
];
const topics = [{ kind: 'topic' as const, id: 't1', label: 'Garten', href: '/topics/t1', color: null }];
const tasks = Array.from({ length: 10 }, (_, i) => ({ kind: 'task' as const, id: `k${i}`, label: `Aufgabe ${i}`, hint: null, done: false }));
const create = (title: string) => `Neue Aufgabe „${title}“`;

describe('command palette (D-161)', () => {
  it('matches words in any order, ignoring case and accents', () => {
    expect(matches('Gärten umgraben', 'garten')).toBe(true);
    expect(matches('Gärten umgraben', 'umgraben gar')).toBe(true);
    expect(matches('Kalender', 'kal x')).toBe(false);
    expect(matches('Kalender', '  ')).toBe(true);
  });

  it('shows pages and projects without a query', () => {
    expect(paletteItems('', pages, topics, tasks, create).map((i) => i.id)).toEqual(['start', 'calendar', 't1']);
  });

  it('filters and ends with up to eight tasks and "create"', () => {
    const items: PaletteItem[] = paletteItems('gar', pages, topics, tasks, create);
    expect(items.map((i) => i.kind)).toEqual(['topic', ...Array(8).fill('task'), 'create']);
    expect(items.at(-1)).toMatchObject({ kind: 'create', title: 'gar', label: 'Neue Aufgabe „gar“' });
  });

  it('wraps the active row', () => {
    expect(moveActive(0, -1, 3)).toBe(2);
    expect(moveActive(2, 1, 3)).toBe(0);
    expect(moveActive(0, 1, 0)).toBe(0);
  });
});
