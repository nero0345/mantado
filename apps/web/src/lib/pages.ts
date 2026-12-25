// Pages that are not needed for the first screen load on their own (D-196), so the app starts with
// less code. Shortly after the start all of them are fetched, so they open at once and offline,
// also where there is no service worker (plain HTTP in the home network).
import { lazy, type ComponentType } from 'react';

const calendar = () => import('../pages/CalendarPage.tsx');
const settings = () => import('../pages/SettingsPage.tsx');
const topics = () => import('../pages/TopicPages.tsx');
const templates = () => import('../pages/TemplatesPage.tsx');
const trash = () => import('../pages/TrashPage.tsx');
const review = () => import('../pages/ReviewPage.tsx');
const help = () => import('../pages/HelpPage.tsx');

const RELOADED = 'mantado.reloaded-for-page';

/**
 * After an update the server no longer has the files of the version still open in this tab. Opening
 * a page then reloads the app once; at most once a minute, so a real fault does not end in a loop.
 */
function page<P>(load: () => Promise<ComponentType<P>>) {
  return lazy(async () => {
    try {
      return { default: await load() };
    } catch (err) {
      if (navigator.onLine && Date.now() - Number(sessionStorage.getItem(RELOADED) ?? 0) > 60_000) {
        sessionStorage.setItem(RELOADED, String(Date.now()));
        location.reload();
        await new Promise(() => undefined);
      }
      throw err;
    }
  });
}

export const CalendarPage = page(async () => (await calendar()).CalendarPage);
export const CalendarRedirect = page(async () => (await calendar()).CalendarRedirect);
export const SettingsPage = page(async () => (await settings()).SettingsPage);
export const SettingsSubPage = page(async () => (await settings()).SettingsSubPage);
export const TopicPage = page(async () => (await topics()).TopicPage);
export const TopicsPage = page(async () => (await topics()).TopicsPage);
export const TemplatesPage = page(async () => (await templates()).TemplatesPage);
export const TrashPage = page(async () => (await trash()).TrashPage);
export const ReviewPage = page(async () => (await review()).ReviewPage);
export const HelpPage = page(async () => (await help()).HelpPage);

/** Fetches the pages in the background; returns a function that calls it off. */
export function loadPages(): () => void {
  const timer = setTimeout(() => void Promise.allSettled([calendar(), topics(), settings(), help(), templates(), trash(), review()]), 1500);
  return () => clearTimeout(timer);
}
