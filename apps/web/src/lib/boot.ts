// Imported first by main.tsx: modules that build formatters at load time see the chosen language.
// What is imported here runs before that, so it must not format anything while loading.
import { setDesktopLanguage } from './desktop.ts';
import { initLanguage } from './language.ts';
import { isDesktop } from './platform.ts';

const lang = initLanguage();
if (isDesktop()) void setDesktopLanguage(lang).catch(() => undefined);
