import { describe, expect, it } from 'vitest';
import { HELP_LINKS, HELP_PLATFORMS, HELP_RAW, TIPS_SECTION, helpBlocks, helpFor, helpItem, searchHelp, tipsFor, unseenTips } from './help.ts';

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

  describe('tips (D-180)', () => {
    it('come first in the help and are short', () => {
      expect(HELP_RAW.sections[0]!.id).toBe(TIPS_SECTION);
      for (const p of HELP_PLATFORMS) {
        const tips = tipsFor(p, 'de');
        expect(tips.length, p).toBeGreaterThan(2);
        for (const lang of ['de', 'en'] as const)
          for (const tip of tipsFor(p, lang)) {
            expect(tip.id).toMatch(/^tip-/);
            // One paragraph that fits on the card.
            expect(helpBlocks(tip.body), tip.id).toHaveLength(1);
            expect(tip.body.length, `${tip.id} ${lang}`).toBeLessThan(220);
          }
      }
    });

    it('point "Mehr dazu" at an entry that exists wherever the tip is shown', () => {
      for (const p of HELP_PLATFORMS)
        for (const tip of tipsFor(p, 'en')) {
          expect(tip.more, tip.id).toBeDefined();
          expect(tip.more).not.toMatch(/^tip-/);
          expect(helpItem(tip.more!, p, 'en'), `${tip.id} on ${p}`).toBeDefined();
        }
    });

    it('shows only what a device has not seen, in order', () => {
      const tips = tipsFor('android', 'de');
      expect(unseenTips(tips, [])).toEqual(tips);
      expect(unseenTips(tips, [tips[0]!.id]).map((t) => t.id)).toEqual(tips.slice(1).map((t) => t.id));
      expect(unseenTips(tips, tips.map((t) => t.id))).toEqual([]);
      // A tip that no longer exists in help.json does no harm.
      expect(unseenTips(tips, ['tip-gone'])).toHaveLength(tips.length);
    });

    it('differ between web and phone', () => {
      expect(tipsFor('web', 'de').map((t) => t.id)).toContain('tip-keyboard');
      expect(tipsFor('web', 'de').map((t) => t.id)).not.toContain('tip-swipe');
      expect(tipsFor('android', 'de').map((t) => t.id)).toContain('tip-swipe');
    });
  });
});
