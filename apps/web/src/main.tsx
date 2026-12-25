import './lib/boot.ts';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/inter';
import '@fontsource-variable/nunito/wght.css';
import './styles/tokens.css';
import './styles/app.css';
import { App } from './App.tsx';
import { initTheme } from './lib/theme.ts';

import { isDesktop } from './lib/platform.ts';
import { followOtherTabs } from './lib/session.ts';
import { reloadWhenSaved } from './lib/unsaved.ts';

// Before the first render, so a chosen light or dark scheme does not flash (D-114).
initTheme();
followOtherTabs(() => location.reload());

// Service worker for the browser: offline app shell and push. The desktop app has its files
// locally and shows notifications natively (D-087), so it has none.
if (import.meta.env.PROD && 'serviceWorker' in navigator && !isDesktop()) {
  window.addEventListener('load', () => void navigator.serviceWorker.register('/sw.js', { scope: '/' }));
}

// A new app version took over (service worker): reload once to use the new assets.
if ('serviceWorker' in navigator && !isDesktop()) {
  const hadController = !!navigator.serviceWorker.controller;
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloading) return;
    reloading = true;
    reloadWhenSaved(() => location.reload());
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
