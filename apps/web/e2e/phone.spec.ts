import { expect, test, type Page } from '@playwright/test';
import { account, day, signIn } from './helpers.ts';

/** Nothing may stick out sideways: the page itself must not scroll horizontally. */
async function expectFits(page: Page, where: string) {
  const { content, screen } = await page.evaluate(() => ({ content: document.documentElement.scrollWidth, screen: document.documentElement.clientWidth }));
  expect(content, where).toBeLessThanOrEqual(screen);
}

for (const width of [412, 340]) {
  test(`pages fit a phone ${width} px wide`, async ({ page, request }) => {
    const user = await account(request);
    await page.setViewportSize({ width, height: 800 });
    await user.api('POST', '/tasks', { title: 'Steuererklärungsunterlagen zusammensuchen und abgeben', due_date: day(1), due_time: '10:00' });
    await user.api('POST', '/tasks', { title: 'Geburtstagsgeschenk', due_date: day(2) });
    await signIn(page, user);
    for (const path of ['/', '/tasks', '/topics', '/settings', '/settings/security', '/settings/keys', ...['day', 'days7', 'week', 'weeks3'].map((m) => `/calendar/${m}/${day(1)}`)]) {
      await page.goto(path);
      await expect(page.locator('.page').first()).toBeVisible();
      if (path.startsWith('/calendar')) await expect(page.getByText('Steuererklärungsunterlagen').first()).toBeVisible();
      await expectFits(page, path);
    }
  });
}
