// Languages (D-115). German is the source language: the German text is the key, and
// i18n/mantado.en.json maps it to English. Web, server, phone and watch read the same file, so a
// text has one translation everywhere. A missing entry falls back to German; i18n.test.ts checks
// that every text in the code has one.
import en from '../i18n/mantado.en.json' with { type: 'json' };

export type Lang = 'de' | 'en';

/** Choices in the settings, each in its own language. */
export const LANGUAGES: { value: Lang; label: string }[] = [
  { value: 'de', label: 'Deutsch' },
  { value: 'en', label: 'English' },
];

const CATALOGS: Record<Lang, Record<string, string> | null> = { de: null, en };

let current: Lang = 'de';

/** Language of this client; the server passes the language of each device instead. */
export function setLanguage(lang: Lang): void {
  current = lang;
}

export function language(): Lang {
  return current;
}

export function isLang(value: unknown): value is Lang {
  return value === 'de' || value === 'en';
}

/** Language for a device language tag: German for German, English for everything else. */
export function languageFor(tag: string | null | undefined): Lang {
  return tag?.toLowerCase().startsWith('de') ? 'de' : 'en';
}

export type Params = Record<string, string | number>;

/** The text in the given language, with {name} placeholders filled in. */
export function translate(lang: Lang, text: string, params?: Params): string {
  const out = CATALOGS[lang]?.[text] ?? text;
  return params ? out.replace(/\{(\w+)\}/g, (m, k: string) => (k in params ? String(params[k]) : m)) : out;
}

/** The text in this client's language. */
export function t(text: string, params?: Params): string {
  return translate(current, text, params);
}

/** Marks a text for translation without translating it yet (tables built once); translate with t(). */
export function N_(text: string): string {
  return text;
}

/** Locale for Intl formatting: 24-hour clock and day before month in both languages. */
export function intlLocale(lang: Lang = current): string {
  return lang === 'de' ? 'de-DE' : 'en-GB';
}
