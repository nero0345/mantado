import { expect, test, type Locator, type Page } from '@playwright/test';
import { account, day, fillLogin, signIn } from './helpers.ts';

interface Task {
  title: string;
  due_date: string | null;
  status: string;
}

/** Drags like a hand: a short move starts the drag. dragTo() jumps, which Chromium does not take for one here. */
async function drag(page: Page, from: Locator, to: Locator) {
  const a = (await from.boundingBox())!;
  const b = (await to.boundingBox())!;
  await page.mouse.move(a.x + 10, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(a.x + 30, a.y + a.height / 2 + 4, { steps: 4 });
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 8 });
  await page.mouse.up();
}

test('a wrong password is explained', async ({ page, request }) => {
  const user = await account(request);
  await fillLogin(page, { ...user, password: 'ganz-falsches-passwort' });
  await expect(page.getByRole('alert')).toHaveText('Benutzername oder Passwort stimmt nicht.');
});

test('quick add creates a task with the date from the text', async ({ page, request }) => {
  const user = await account(request);
  await signIn(page, user);
  await page.getByLabel('Neue Aufgabe', { exact: true }).fill('Zahnarzt morgen');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: '„Zahnarzt“ erledigen' })).toBeVisible();
  await expect.poll(() => user.api<Task[]>('GET', '/tasks')).toMatchObject([{ title: 'Zahnarzt', due_date: day(1) }]);
});

test('ticking off works offline, also after a reload, and is sent later', async ({ page, request, context }) => {
  const user = await account(request);
  await user.api('POST', '/tasks', { title: 'Müll', due_date: day(0) });
  await signIn(page, user);
  const box = page.getByRole('button', { name: '„Müll“ erledigen' });
  await expect(box).toBeVisible();
  // The reload below is served by the service worker.
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) await new Promise((r) => navigator.serviceWorker.addEventListener('controllerchange', r, { once: true }));
  });

  await context.setOffline(true);
  await page.reload();
  await box.click();
  await expect(box).toBeHidden();
  expect((await user.api<Task[]>('GET', '/tasks'))[0]!.status).toBe('open');

  await context.setOffline(false);
  await expect.poll(async () => (await user.api<Task[]>('GET', '/tasks'))[0]!.status, { timeout: 15_000 }).toBe('done');
});

test('dragging a task to another day in the calendar moves it, and it can be undone', async ({ page, request }) => {
  const user = await account(request);
  await user.api('POST', '/tasks', { title: 'Fenster putzen', due_date: day(1) });
  await signIn(page, user);
  await page.goto(`/calendar/days7/${day(0)}`);
  const cell = (n: number) => page.locator(`[data-date="${day(n)}"]`);
  await expect(cell(1).getByText('Fenster putzen')).toBeVisible();

  await drag(page, cell(1).getByText('Fenster putzen'), cell(4));
  await expect(cell(4).getByText('Fenster putzen')).toBeVisible();
  await expect.poll(async () => (await user.api<Task[]>('GET', '/tasks'))[0]!.due_date).toBe(day(4));

  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(cell(1).getByText('Fenster putzen')).toBeVisible();

  // Still opens with the keyboard.
  await cell(1).getByRole('button', { name: 'Fenster putzen' }).press('Enter');
  await expect(page.getByLabel('Titel').first()).toHaveValue('Fenster putzen');
});

test('all-day tasks are readable in every project colour, light and dark', async ({ page, request }) => {
  const user = await account(request);
  for (const color of ['#D08A1E', '#6B8E23', '#3B7DBF', '#22706A']) {
    const topic = await user.api<{ id: string }>('POST', '/topics', { name: color, color });
    await user.api('POST', '/tasks', { title: `Aufgabe ${color}`, topic_id: topic.id, due_date: day(1) });
  }
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    if (colorScheme === 'light') await signIn(page, user);
    await page.goto(`/calendar/days7/${day(0)}`);
    await expect(page.locator('.event--allday')).toHaveCount(4);
    const ratios = await page.locator('.event--allday').evaluateAll((els) =>
      els.map((el) => {
        const lum = (css: string) => {
          const [r, g, b] = css.match(/[\d.]+/g)!.slice(0, 3).map((v) => (Number(v) / 255 <= 0.04045 ? Number(v) / 255 / 12.92 : ((Number(v) / 255 + 0.055) / 1.055) ** 2.4)) as [number, number, number];
          return 0.2126 * r + 0.7152 * g + 0.0722 * b;
        };
        const s = getComputedStyle(el);
        const [a, b] = [lum(s.color), lum(s.backgroundColor)].sort((x, y) => y - x) as [number, number];
        return (a + 0.05) / (b + 0.05);
      }),
    );
    for (const r of ratios) expect(r, colorScheme).toBeGreaterThanOrEqual(4.5);
  }
});
