import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import en from '../i18n/mantado.en.json' with { type: 'json' };
import manta from '../manta/manta.json' with { type: 'json' };
import themes from '../themes/themes.json' with { type: 'json' };
import { languageFor, translate } from './i18n.ts';

const ROOT = join(import.meta.dirname, '../../..');
const SOURCES = [
  ['packages/shared/src', /\.ts$/],
  ['apps/web/src', /\.tsx?$/],
  ['apps/server/src', /\.ts$/],
  ['apps/android/app/src/main/java', /\.kt$/],
  ['apps/android/wear/src/main/java', /\.kt$/],
  ['apps/android/wearlink/src/main/java', /\.kt$/],
] as const;

function files(dir: string, pattern: RegExp): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return files(path, pattern);
    return pattern.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

// t('…'), tr("…"), N_('…') and translate(lang, '…'): the first string argument is the key.
const CALL = /(?:(?<![\w.])(?:t|tr|N_)\(|(?<![\w.])translate\(\s*[\w.]+\s*,)\s*(['"])((?:\\.|(?!\1)[^\\\n])*)\1/g;

function keysInCode(): Map<string, string> {
  const found = new Map<string, string>();
  for (const [dir, pattern] of SOURCES) {
    for (const file of files(join(ROOT, dir), pattern)) {
      const text = readFileSync(file, 'utf8');
      for (const m of text.matchAll(CALL)) {
        const key = m[2]!.replace(/\\(['"\\$])/g, '$1').replace(/\\n/g, '\n');
        if (!found.has(key)) found.set(key, file.slice(ROOT.length + 1));
      }
    }
  }
  // Names of the manta kinds (D-117) are translated where they are shown.
  for (const v of manta.variants) found.set(v.name, 'packages/shared/manta/manta.json');
  // Names of the colour schemes (D-118) as well.
  for (const v of themes.themes) found.set(v.name, 'packages/shared/themes/themes.json');
  return found;
}

const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe('translations', () => {
  const catalog = en as Record<string, string>;
  const used = keysInCode();

  it('cover every text in the code', () => {
    const missing = [...used].filter(([key]) => !(key in catalog)).map(([key, file]) => `${file}: ${key}`);
    expect(missing).toEqual([]);
  });

  it('have no entries the code no longer uses', () => {
    expect(Object.keys(catalog).filter((key) => !used.has(key))).toEqual([]);
  });

  it('keep the placeholders', () => {
    const wrong = Object.entries(catalog).filter(([de, text]) => placeholders(de).join() !== placeholders(text).join());
    expect(wrong).toEqual([]);
  });

  it('fill in placeholders and fall back to German', () => {
    expect(translate('de', '„{title}“ angelegt', { title: 'Müll' })).toBe('„Müll“ angelegt');
    expect(translate('en', 'Text, den es nicht gibt')).toBe('Text, den es nicht gibt');
  });

  it('choose German only for German devices', () => {
    expect(languageFor('de-AT')).toBe('de');
    expect(languageFor('en-US')).toBe('en');
    expect(languageFor('fr')).toBe('en');
    expect(languageFor(undefined)).toBe('en');
  });
});
