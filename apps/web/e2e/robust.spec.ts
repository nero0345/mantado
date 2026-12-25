// Input that must not get lost, and passwords an admin sets again (D-207).
import { expect, test } from '@playwright/test';
import { account, day, signIn } from './helpers.ts';

interface Task {
  id: string;
  title: string;
  description: string | null;
  due_date: string | null;
  due_time: string | null;
  postpone_count: number;
}

test('a date typed by hand is saved once, and half deleted it stays', async ({ page, request }) => {
  const user = await account(request);
  const task = await user.api<Task>('POST', '/tasks', { title: 'Reise', due_date: day(0), due_time: '10:00' });
  const saved = () => user.api<Task>('GET', `/tasks/${task.id}`);
  await signIn(page, user);
  await page.getByText('Reise', { exact: true }).first().click();
  const date = page.locator('.detail input[type=date]').first();
  await date.click({ position: { x: 20, y: 15 } });
  await page.keyboard.type('05012031', { delay: 60 });
  await expect.poll(async () => (await saved()).due_date).toMatch(/^2031-0[15]-0[15]$/);
  expect((await saved()).postpone_count).toBe(1);

  const before = (await saved()).due_date;
  await date.click({ position: { x: 20, y: 15 } });
  await page.keyboard.press('Backspace');
  await page.getByLabel('Beschreibung', { exact: true }).click();
  await expect(date).toHaveValue(before!);
  await page.waitForTimeout(1500);
  expect(await saved()).toMatchObject({ due_date: before, due_time: '10:00' });
});

test('a change from elsewhere does not replace what is being typed', async ({ page, request }) => {
  const user = await account(request);
  const task = await user.api<Task>('POST', '/tasks', { title: 'Liste', due_date: day(0), description: 'alt' });
  await signIn(page, user);
  await page.getByText('Liste', { exact: true }).first().click();
  const note = page.getByLabel('Beschreibung', { exact: true });
  await note.fill('mein Entwurf');
  await user.api('PATCH', `/tasks/${task.id}`, { title: 'Neue Liste', description: 'von anderswo' });
  await expect(page.getByLabel('Titel', { exact: true })).toHaveValue('Neue Liste');
  await expect(note).toHaveValue('mein Entwurf');
  await note.blur();
  await expect.poll(async () => (await user.api<Task>('GET', `/tasks/${task.id}`)).description).toBe('mein Entwurf');
});

test('a new access key is shown even if the connection breaks right after', async ({ page, request }) => {
  const user = await account(request);
  await signIn(page, user);
  await page.goto('/settings/keys');
  await page.getByLabel('Wofür?').fill('Home Assistant');
  await page.getByLabel('Zur Bestätigung dein Passwort').fill(user.password);
  await page.route('**/me/keys', (route) => (route.request().method() === 'GET' ? route.abort() : route.continue()));
  await page.getByRole('button', { name: 'Schlüssel anlegen' }).click();
  await expect(page.getByText('Nur mit Verbindung zum Server sichtbar.')).toBeVisible();
  await expect(page.locator('.new-key .secret-code')).not.toBeEmpty();
});

test('signing out warns about files that are not uploaded yet', async ({ page, request, context }) => {
  const user = await account(request);
  await user.api('POST', '/tasks', { title: 'Belege', due_date: day(0) });
  await signIn(page, user);
  await page.getByText('Belege', { exact: true }).first().click();
  await context.setOffline(true);
  await page.locator('input[type=file]').first().setInputFiles({ name: 'beleg.txt', mimeType: 'text/plain', buffer: Buffer.from('12 Euro') });
  await expect(page.getByText('beleg.txt').first()).toBeVisible();
  await page.getByRole('button', { name: 'Schließen' }).click();
  await page.getByRole('link', { name: 'Einstellungen' }).first().click();
  let asked = '';
  page.on('dialog', (d) => {
    asked = d.message();
    void d.dismiss();
  });
  await page.getByRole('button', { name: 'Abmelden' }).click();
  await expect.poll(() => asked).toContain('1 Änderungen');
  await expect(page.getByRole('button', { name: 'Abmelden' })).toBeVisible();
});

test('an admin sets a new password for someone who forgot theirs', async ({ page, request }) => {
  const user = await account(request);
  await signIn(page, { ...user, username: 'admin', password: 'e2e-admin-password' });
  await page.goto('/settings/users');
  await page.getByRole('button', { name: 'Neues Passwort für Test' }).and(page.getByRole('listitem').filter({ hasText: user.username }).getByRole('button')).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Neues Passwort (mind. 10 Zeichen)').fill('ganz-neues-passwort');
  await dialog.getByLabel('Zur Bestätigung dein Passwort').fill('falsch-falsch');
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByText('Das Passwort stimmt nicht.')).toBeVisible();
  await dialog.getByLabel('Zur Bestätigung dein Passwort').fill('e2e-admin-password');
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await expect(dialog).toBeHidden();
  const login = (password: string) =>
    request.post('/api/v1/auth/login', { data: { username: user.username, password, device_name: 'e2e', platform: 'other' } });
  expect((await login('ganz-neues-passwort')).status()).toBe(200);
  expect((await login(user.password)).status()).toBe(401);
});
