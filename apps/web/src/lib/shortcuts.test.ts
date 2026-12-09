import { describe, expect, it } from 'vitest';
import { isTyping, shortcutFor, type KeyLike } from './shortcuts.ts';

const key = (k: string, extra: Partial<KeyLike> = {}): KeyLike => ({
  key: k,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  target: { tagName: 'BODY' },
  ...extra,
});

describe('keyboard shortcuts (D-161)', () => {
  it('maps single keys', () => {
    expect(shortcutFor(key('n'), false)).toBe('new');
    expect(shortcutFor(key('/'), false)).toBe('search');
    expect(shortcutFor(key('j'), false)).toBe('next');
    expect(shortcutFor(key('k'), false)).toBe('prev');
    expect(shortcutFor(key('x'), false)).toBe('toggle');
    expect(shortcutFor(key('?'), false)).toBe('help');
    expect(shortcutFor(key('q'), false)).toBeNull();
  });

  it('goes somewhere after g', () => {
    expect(shortcutFor(key('g'), false)).toBe('g');
    expect(shortcutFor(key('s'), true)).toBe('go-start');
    expect(shortcutFor(key('t'), true)).toBe('go-tasks');
    expect(shortcutFor(key('c'), true)).toBe('go-calendar');
    expect(shortcutFor(key('p'), true)).toBe('go-topics');
    expect(shortcutFor(key(','), true)).toBe('go-settings');
    expect(shortcutFor(key('n'), true)).toBeNull();
  });

  it('leaves typing alone, except Ctrl+K', () => {
    const input = { tagName: 'INPUT' };
    expect(shortcutFor(key('n', { target: input }), false)).toBeNull();
    expect(shortcutFor(key('x', { target: { tagName: 'DIV', isContentEditable: true } }), false)).toBeNull();
    expect(shortcutFor(key('k', { ctrlKey: true, target: input }), false)).toBe('palette');
    expect(shortcutFor(key('K', { metaKey: true }), false)).toBe('palette');
  });

  it('ignores keys with modifiers, so browser shortcuts keep working', () => {
    expect(shortcutFor(key('n', { ctrlKey: true }), false)).toBeNull();
    expect(shortcutFor(key('j', { altKey: true }), false)).toBeNull();
    expect(shortcutFor(key('k', { ctrlKey: true, altKey: true }), false)).toBeNull();
  });

  it('knows what counts as typing', () => {
    expect(isTyping({ tagName: 'textarea' })).toBe(true);
    expect(isTyping({ tagName: 'SELECT' })).toBe(true);
    expect(isTyping({ tagName: 'BUTTON' })).toBe(false);
    expect(isTyping(null)).toBe(false);
  });
});
