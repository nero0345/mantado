// Shopping lists by department and with quantities (D-157).
import { describe, expect, it } from 'vitest';
import {
  formatShoppingItem,
  groupBySection,
  guessSection,
  mergeShoppingItem,
  parseShoppingItem,
  sectionName,
  sectionOf,
  shoppingKey,
  stepShoppingItem,
  withSectionOverride,
} from './shopping.ts';

describe('parseShoppingItem', () => {
  it.each([
    ['Milch', { name: 'Milch', count: 1, amount: null }],
    ['2 Milch', { name: 'Milch', count: 2, amount: null }],
    ['2x Milch', { name: 'Milch', count: 2, amount: null }],
    ['2 × Milch', { name: 'Milch', count: 2, amount: null }],
    ['Milch x2', { name: 'Milch', count: 2, amount: null }],
    ['Milch 3x', { name: 'Milch', count: 3, amount: null }],
    ['zwei Brote', { name: 'Brote', count: 2, amount: null }],
    ['500 g Mehl', { name: 'Mehl', count: null, amount: '500 g' }],
    ['1,5 kg Kartoffeln', { name: 'Kartoffeln', count: null, amount: '1,5 kg' }],
    ['2 Liter Milch', { name: 'Milch', count: null, amount: '2 Liter' }],
    ['  3   Eier ', { name: 'Eier', count: 3, amount: null }],
    ['7', { name: '7', count: 1, amount: null }],
  ])('%s', (title, expected) => {
    expect(parseShoppingItem(title)).toEqual(expected);
  });

  it('writes counts as "2× name" and leaves amounts as typed', () => {
    expect(formatShoppingItem({ name: 'Milch', count: 1, amount: null })).toBe('Milch');
    expect(formatShoppingItem({ name: 'Milch', count: 2, amount: null })).toBe('2× Milch');
    expect(formatShoppingItem({ name: 'Mehl', count: null, amount: '500 g' })).toBe('500 g Mehl');
  });
});

describe('stepShoppingItem', () => {
  it('raises and lowers a plain count', () => {
    expect(stepShoppingItem('Milch', 1)).toBe('2× Milch');
    expect(stepShoppingItem('2x Milch', 1)).toBe('3× Milch');
    expect(stepShoppingItem('2× Milch', -1)).toBe('Milch');
  });

  it('stops at one and leaves amounts alone', () => {
    expect(stepShoppingItem('Milch', -1)).toBeNull();
    expect(stepShoppingItem('500 g Mehl', 1)).toBeNull();
  });
});

describe('mergeShoppingItem', () => {
  const open = [
    { id: 'a', title: 'Milch' },
    { id: 'b', title: '500 g Mehl' },
  ];

  it('adds up counts of the same item', () => {
    expect(mergeShoppingItem(open, 'milch')).toEqual({ id: 'a', title: '2× Milch' });
    expect(mergeShoppingItem(open, '3 Milch')).toEqual({ id: 'a', title: '4× Milch' });
  });

  it('adds a new line for other items and amounts', () => {
    expect(mergeShoppingItem(open, 'Brot')).toBeNull();
    expect(mergeShoppingItem(open, 'Mehl')).toBeNull();
    expect(mergeShoppingItem(open, '1 kg Mehl')).toBeNull();
  });
});

describe('guessSection', () => {
  it.each([
    ['Milch', 'dairy'],
    ['2 Liter Milch', 'dairy'],
    ['Hafermilch', 'drinks'],
    ['Erdnussbutter', 'breakfast'],
    ['Butter', 'dairy'],
    ['Äpfel', 'produce'],
    ['Tomaten', 'produce'],
    ['Bananen', 'produce'],
    ['Vollkornbrot', 'bakery'],
    ['Apfelsaft', 'drinks'],
    ['Reis', 'pantry'],
    ['Vanilleeis', 'frozen'],
    ['Leberwurst', 'meat'],
    ['Toilettenpapier', 'household'],
    ['Zahnpasta', 'drugstore'],
    ['Olive oil', 'pantry'],
    ['Rote Bete', 'produce'],
    ['Geschenkpapier', 'other'],
    ['', 'other'],
  ])('%s → %s', (title, section) => {
    expect(guessSection(title)).toBe(section);
  });
});

describe('remembered departments', () => {
  it('wins over the word list and ignores the quantity', () => {
    const overrides = withSectionOverride({}, 'Hafermilch', 'dairy');
    expect(overrides).toEqual({ hafermilch: 'dairy' });
    expect(sectionOf('2× Hafermilch', overrides)).toBe('dairy');
  });

  it('is dropped when it matches the word list again or is reset', () => {
    expect(withSectionOverride({ hafermilch: 'dairy' }, 'Hafermilch', 'drinks')).toEqual({});
    expect(withSectionOverride({ hafermilch: 'dairy' }, 'Hafermilch', null)).toEqual({});
  });

  it('ignores unknown departments', () => {
    expect(sectionOf('Milch', { milch: 'garden' })).toBe('dairy');
  });
});

describe('groupBySection', () => {
  it('groups in store order and keeps the order inside a group', () => {
    const items = [{ title: 'Zahnpasta' }, { title: 'Käse' }, { title: 'Äpfel' }, { title: 'Milch' }, { title: 'Geschenkpapier' }];
    expect(groupBySection(items, {}).map((g) => [g.section, g.items.map((i) => i.title)])).toEqual([
      ['produce', ['Äpfel']],
      ['dairy', ['Käse', 'Milch']],
      ['drugstore', ['Zahnpasta']],
      ['other', ['Geschenkpapier']],
    ]);
  });

  it('names departments in both languages', () => {
    expect(sectionName('dairy', 'de')).toBe('Kühlregal');
    expect(sectionName('dairy', 'en')).toBe('Dairy and chilled');
    expect(sectionName('nope', 'de')).toBe('Sonstiges');
  });
});

describe('shoppingKey', () => {
  it('compares names without case, quantity and punctuation', () => {
    expect(shoppingKey('2× Milch!')).toBe('milch');
    expect(shoppingKey('  Rote   Bete ')).toBe('rote bete');
  });
});
