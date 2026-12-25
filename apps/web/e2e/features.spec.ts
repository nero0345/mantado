// Links, places, duplicates, mentions, admin rights and the share target (D-201 to D-206).
import { expect, test, type Page } from '@playwright/test';
import { account, day, signIn } from './helpers.ts';

interface Task {
  id: string;
  title: string;
  description: string | null;
  parent_id: string | null;
}

async function openTask(page: Page, title: string) {
  await page.getByText(title, { exact: true }).first().click();
  await expect(page.getByLabel('Beschreibung', { exact: true })).toBeVisible();
}

test('links and the place of a task open outside, and the task can be duplicated', async ({ page, request }) => {
  const user = await account(request);
  const task = await user.api<Task>('POST', '/tasks', {
    title: 'Ausflug',
    due_date: day(0),
    description: 'Plan: https://example.org/plan. javascript:alert(1)',
    location: 'Café & Garten',
  });
  await user.api('POST', '/tasks', { title: 'Tickets', parent_id: task.id });
  await signIn(page, user);
  await openTask(page, 'Ausflug');
  const link = page.getByRole('link', { name: 'https://example.org/plan' });
  await expect(link).toHaveAttribute('href', 'https://example.org/plan');
  await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  await expect(page.locator('a[href^="javascript"]')).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'In Karten öffnen' })).toHaveAttribute('href', /q(uery)?=Caf%C3%A9%20%26%20Garten$/);

  await page.getByRole('button', { name: 'Aufgabe duplizieren' }).click();
  await expect(page.getByText('Kopie angelegt.', { exact: false })).toBeVisible();
  await expect
    .poll(async () => (await user.api<Task[]>('GET', '/tasks')).map((t) => t.title).sort())
    .toEqual(['Ausflug', 'Ausflug', 'Tickets', 'Tickets']);
});

test('typing @ offers the people who can see the task', async ({ page, request }) => {
  const [anna, ben] = [await account(request), await account(request)];
  const me = await ben.api<{ id: string }>('GET', '/me');
  const topic = await anna.api<{ id: string }>('POST', '/topics', { name: 'Haus', shared: true, member_ids: [me.id] });
  const task = await anna.api<Task>('POST', '/tasks', { title: 'Keller', due_date: day(0), topic_id: topic.id });
  await signIn(page, anna);
  await openTask(page, 'Keller');
  const field = page.getByPlaceholder('Kommentar schreiben, @ erwähnt jemanden');
  await field.pressSequentially('Hallo @te');
  // Only Ben: not Anna herself and none of the other accounts of these tests.
  await expect(page.getByRole('listbox', { name: 'Person erwähnen' }).getByRole('option')).toHaveCount(1);
  await field.press('Enter');
  await field.pressSequentially('schau mal www.example.org');
  await field.press('Control+Enter');
  await expect(page.locator('.comment__body .mention')).toHaveText(`@${ben.username}`);
  await expect(page.locator('.comment__body a')).toHaveAttribute('href', 'https://www.example.org');
  await expect
    .poll(async () => {
      const { items } = await ben.api<{ items: { entity: string; data: { task_id: string; body: string } }[] }>('POST', '/sync', { cursor: null, changes: [], limit: 1000 });
      return items.filter((i) => i.entity === 'comment' && i.data.task_id === task.id).map((i) => i.data.body);
    })
    .toEqual([`Hallo @${ben.username} schau mal www.example.org`]);
});

test('admin rights are only given out with the own password', async ({ page, request }) => {
  const user = await account(request);
  await page.goto('/');
  await page.getByLabel('Benutzername').fill('admin');
  await page.getByLabel('Passwort').fill('e2e-admin-password');
  await page.getByRole('button', { name: 'Anmelden' }).click();
  await expect(page.getByLabel('Neue Aufgabe', { exact: true })).toBeVisible();
  await page.goto('/settings/users');
  await page.getByRole('listitem').filter({ hasText: user.username }).getByRole('combobox').selectOption('admin');
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Zur Bestätigung dein Passwort').fill('falsch-falsch');
  await dialog.getByRole('button', { name: 'Bestätigen' }).click();
  await expect(page.getByText('Das Passwort stimmt nicht.')).toBeVisible();
  expect((await user.api<{ role: string }>('GET', '/me')).role).toBe('user');
  await dialog.getByLabel('Zur Bestätigung dein Passwort').fill('e2e-admin-password');
  await dialog.getByRole('button', { name: 'Bestätigen' }).click();
  await expect(dialog).toBeHidden();
  await expect.poll(async () => (await user.api<{ role: string }>('GET', '/me')).role).toBe('admin');
});

test('something shared with the installed app becomes a task after a tap', async ({ page, request }) => {
  const user = await account(request);
  await signIn(page, user);
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) await new Promise((r) => navigator.serviceWorker.addEventListener('controllerchange', r, { once: true }));
  });
  // What the browser does after "Teilen → Mantado".
  await page.evaluate(() => {
    const form = document.createElement('form');
    form.method = 'POST';
    form.action = '/share-target';
    form.enctype = 'multipart/form-data';
    for (const [name, value] of [['title', 'Rezept'], ['text', 'https://example.org/r']]) {
      const input = document.createElement('input');
      input.name = name!;
      input.value = value!;
      form.append(input);
    }
    document.body.append(form);
    form.submit();
  });
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel('Titel')).toHaveValue('Rezept');
  expect(await user.api<Task[]>('GET', '/tasks')).toEqual([]);
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await expect.poll(() => user.api<Task[]>('GET', '/tasks')).toMatchObject([{ title: 'Rezept', description: 'https://example.org/r' }]);
  await page.reload();
  await expect(page.getByLabel('Neue Aufgabe', { exact: true })).toBeVisible();
  await expect(dialog).toBeHidden();
});
