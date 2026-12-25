import { expect, test } from '@playwright/test';
import { currentStep, totpCode } from '../../server/src/auth/totp.ts';
import { account, day, fillLogin, signIn } from './helpers.ts';

test('second factor: set up, then needed at the next sign-in', async ({ page, request, browser }) => {
  const user = await account(request);
  await signIn(page, user);
  await page.goto('/settings/security');
  await page.getByLabel('Zur Bestätigung dein Passwort').fill(user.password);
  await page.getByRole('button', { name: 'Einrichten' }).click();
  await expect(page.getByRole('img', { name: 'QR-Code für die Authenticator-App' })).toBeVisible();
  const secret = (await page.locator('.secret-code').innerText()).replace(/\s/g, '');
  await page.getByLabel('Code aus der App').fill(totpCode(secret, currentStep(Date.now())));
  await page.getByRole('button', { name: 'Einschalten' }).click();
  await expect(page.locator('.recovery-codes code')).toHaveCount(10);
  const recovery = await page.locator('.recovery-codes code').allInnerTexts();
  expect(recovery).toHaveLength(10);

  const other = await (await browser.newContext()).newPage();
  await fillLogin(other, user);
  const code = other.getByLabel('Code aus der Authenticator-App');
  await code.fill('abcdef');
  await other.getByRole('button', { name: 'Anmelden' }).click();
  await expect(other.getByRole('alert')).toContainText('Der Code stimmt nicht');
  await code.fill(recovery[0]!);
  await other.getByRole('button', { name: 'Anmelden' }).click();
  await expect(other.getByLabel('Neue Aufgabe', { exact: true })).toBeVisible();
});

test('an access key creates tasks until it is revoked', async ({ page, request }) => {
  const user = await account(request);
  await signIn(page, user);
  await page.goto('/settings/keys');
  await page.getByLabel('Wofür?').fill('Home Assistant');
  await page.getByLabel('Zur Bestätigung dein Passwort').fill(user.password);
  await page.getByRole('button', { name: 'Schlüssel anlegen' }).click();
  const key = await page.locator('.new-key code').innerText();
  const create = () => request.post('/api/v1/tasks', { headers: { Authorization: `Bearer ${key}` }, data: { title: 'Wäsche', due_date: day(0) } });
  expect((await create()).status()).toBe(201);
  // The query of the Home Assistant guide.
  const open = await request.get(`/api/v1/tasks?include_done=false&due_to=${day(0)}`, { headers: { Authorization: `Bearer ${key}` } });
  expect(await open.json()).toHaveLength(1);
  page.on('dialog', (d) => void d.accept());
  await page.getByRole('button', { name: 'Widerrufen' }).click();
  await expect(page.locator('.new-key')).toBeHidden();
  expect((await create()).status()).toBe(401);
});
