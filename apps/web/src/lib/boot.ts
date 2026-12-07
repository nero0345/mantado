// Imported first by main.tsx: modules that build formatters at load time see the chosen language.
import { initLanguage } from './language.ts';
import { isDesktop } from './platform.ts';

const lang = initLanguage();
if (isDesktop()) void import('./desktop.ts').then((d) => d.setDesktopLanguage(lang)).catch(() => undefined);
