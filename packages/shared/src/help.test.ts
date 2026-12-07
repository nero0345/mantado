import { describe, expect, it } from 'vitest';
import { HELP_LINKS, HELP_PLATFORMS, HELP_RAW, helpBlocks, helpFor, helpItem, searchHelp } from './help.ts';

describe('help (D-139)', () => {
  const items = HELP_RAW.sections.flatMap((s) => s.items);

  it('has every text in German and English', () => {
    for (const s of HELP_RAW.sections) {
      expect(s.title.de.trim() && s.title.en.trim(), s.id).toBeTruthy();
    }
    for (const i of items) {
      for (const lang of ['de', 'en'] as const) {
        expect(i.title[lang].trim(), `${i.id} title ${lang}`).not.toBe('');
        expect(i.body[lang].trim(), `${i.id} body ${lang}`).not.toBe('');
      }
      // Both languages have the same shape: as many paragraphs and list lines.
      const shape = (b: string) => helpBlocks(b).map((x) => (x.kind === 'list' ? `list${x.items.length}` : 'text'));
      expect(shape(i.body.en), i.id).toEqual(shape(i.body.de));
    }
  });

  it('has unique ids and only known platforms', () => {
    const ids = items.map((i) => i.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const i of items) for (const p of i.platforms ?? []) expect(HELP_PLATFORMS).toContain(p);
  });

  it('gives every platform its own entries and no title twice', () => {
    for (const p of HELP_PLATFORMS) {
      const titles = helpFor(p, 'de').flatMap((s) => s.items.map((i) => i.title));
      expect(titles.length).toBeGreaterThan(10);
      expect(new Set(titles).size, p).toBe(titles.length);
    }
    const android = helpFor('android', 'de').flatMap((s) => s.items.map((i) => i.id));
    expect(android).toContain('widgets');
    expect(android).not.toContain('install-web');
    expect(helpFor('web', 'de').flatMap((s) => s.items.map((i) => i.id))).not.toContain('widgets');
  });

  it('has the entries the question marks open, everywhere', () => {
    for (const p of HELP_PLATFORMS) for (const id of Object.values(HELP_LINKS)) expect(helpItem(id, p, 'en'), `${id} on ${p}`).toBeDefined();
  });

  it('searches all words, without caring for case or umlauts', () => {
    const help = helpFor('android', 'de');
    const ids = (q: string) => searchHelp(help, q).flatMap((s) => s.items.map((i) => i.id));
    expect(ids('schlummern')).toContain('postpone');
    expect(ids('UHR komplikationen')).toEqual(['watch']);
    expect(ids('ubersicht gibt es nicht')).toEqual([]);
    expect(ids('  ')).toHaveLength(help.flatMap((s) => s.items).length);
  });

  it('splits a body into paragraphs and lists', () => {
    expect(helpBlocks('Eins\nzwei.\n\n- a\n- b\n\nDrei.')).toEqual([
      { kind: 'text', text: 'Eins zwei.' },
      { kind: 'list', items: ['a', 'b'] },
      { kind: 'text', text: 'Drei.' },
    ]);
  });
});
