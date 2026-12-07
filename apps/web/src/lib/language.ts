// Language of this device (D-115): follow the browser, or always German or English. Stored per
// browser like the colour scheme. Read once at start, before any module formats a text, so a
// change takes effect with a reload.
import { isLang, languageFor, setLanguage, type Lang } from '@family-tasks/shared';

export type LangChoice = 'system' | Lang;

const KEY = 'mantado.lang';

export function langChoice(): LangChoice {
  try {
    const v = localStorage.getItem(KEY);
    return isLang(v) ? v : 'system';
  } catch {
    return 'system';
  }
}

export function resolveLanguage(choice: LangChoice, browserTag: string | undefined): Lang {
  return choice === 'system' ? languageFor(browserTag) : choice;
}

/** Sets the language of this client and `lang` on <html>. */
export function initLanguage(): Lang {
  const lang = resolveLanguage(langChoice(), typeof navigator === 'undefined' ? undefined : navigator.language);
  setLanguage(lang);
  if (typeof document !== 'undefined') document.documentElement.lang = lang;
  return lang;
}

/** Stores the choice and reloads, so every text and date format follows. */
export function setLangChoice(choice: LangChoice): void {
  try {
    if (choice === 'system') localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, choice);
  } catch {
    // private mode: nothing to keep
  }
  location.reload();
}
