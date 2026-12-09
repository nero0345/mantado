import { describe, expect, it } from 'vitest';
import { guessTopicIcon, isTopicIcon, TOPIC_ICONS } from './topic-icons.ts';

describe('topic icons', () => {
  it('guesses from words and compounds', () => {
    expect(guessTopicIcon('Haushalt')).toBe('home');
    expect(guessTopicIcon('Sommerurlaub')).toBe('travel');
    expect(guessTopicIcon('Einkaufsliste')).toBe('cart');
    expect(guessTopicIcon('Baumarkt')).toBe('tools');
    expect(guessTopicIcon('Summer holiday')).toBe('travel');
    expect(guessTopicIcon('Steuererklärung')).toBe('money');
    expect(guessTopicIcon('Garten & Balkon')).toBe('garden');
  });

  it('leaves short keys to whole words', () => {
    expect(guessTopicIcon('Kitchen')).toBeNull(); // not "it"
    expect(guessTopicIcon('IT')).toBe('computer');
  });

  it('gives shopping lists the cart', () => {
    expect(guessTopicIcon('Rewe', true)).toBe('cart');
    expect(guessTopicIcon('Rewe')).toBeNull();
  });

  it('knows its keys', () => {
    expect(TOPIC_ICONS).toHaveLength(24);
    expect(isTopicIcon('home')).toBe(true);
    expect(isTopicIcon('rocket')).toBe(false);
    expect(isTopicIcon(null)).toBe(false);
  });
});
