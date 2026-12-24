import { expect, test } from '@playwright/test';
import { account, signIn } from './helpers.ts';

// The calendar, projects, settings and help load on their own (D-196).
test.use({ serviceWorkers: 'block' });

test('pages nobody opened yet work offline, even without a service worker', async ({ page, request, context }) => {
  const user = await account(request);
  const loaded = page.waitForResponse(/assets\/SettingsPage-.*\.js$/);
  await signIn(page, user);
  await (await loaded).finished();
  await context.setOffline(true);
  await page.getByRole('link', { name: 'Kalender' }).first().click();
  await expect(page.locator('.cal-cell').first()).toBeVisible();
  await page.getByRole('link', { name: 'Einstellungen' }).first().click();
  await expect(page.getByText('Zugangsschlüssel')).toBeVisible();
});

test('a page whose file is gone after an update reloads the app once', async ({ page, request }) => {
  const user = await account(request);
  await page.route(/assets\/CalendarPage-/, (route) => route.fulfill({ status: 404 }));
  await signIn(page, user);
  const reload = page.waitForEvent('load');
  await page.getByRole('link', { name: 'Kalender' }).first().click();
  await reload;
  // Still gone after the reload: a note instead of an endless loop.
  await expect(page.getByText('Das lässt sich gerade nicht anzeigen.')).toBeVisible();
  await page.unroute(/assets\/CalendarPage-/);
  await page.reload();
  await expect(page.locator('.cal-cell').first()).toBeVisible();
});

test('the help page opens offline, as it was fetched after the start (D-200)', async ({ page, request, context }) => {
  const user = await account(request);
  const loaded = page.waitForResponse((r) => /\/assets\/HelpPage-.*\.js$/.test(r.url()));
  await signIn(page, user);
  await (await loaded).finished();
  await context.setOffline(true);
  await page.evaluate(() => {
    history.pushState(null, '', '/help');
  });
  await expect(page.getByRole('heading', { name: 'Hilfe', exact: true })).toBeVisible();
  await page.getByLabel('Hilfe durchsuchen').fill('Wiederholung');
  await expect(page.locator('details[open]').first()).toBeVisible();
});
