// "Gibt es schon" (D-220): the first Enter stops at an open task that means the same.
import { expect, test } from '@playwright/test';
import { account, signIn } from './helpers.ts';

test('a task that is already open is not added by accident', async ({ page, request }) => {
  const user = await account(request);
  await signIn(page, user);
  const titles = async () => (await user.api<{ title: string }[]>('GET', '/tasks')).map((t) => t.title).sort();
  const field = page.getByLabel('Neue Aufgabe', { exact: true });
  await field.fill('Auto Waschen');
  await field.press('Enter');
  await expect(field).toHaveValue('');

  await field.pressSequentially('Autowäsche morgen');
  // Fast typing with a held-down key does not get past the question either.
  await field.press('Enter');
  await field.press('Enter');
  await expect(page.getByRole('alert')).toContainText('Schon offen');
  await expect(field).toHaveValue('Autowäsche morgen');
  await field.fill('Waschen Auto');
  await expect(page.getByText('Schon offen:')).toBeVisible();
  await page.screenshot({ path: 'test-results/same-task.png' });
  await page.getByRole('button', { name: '„Auto Waschen“ öffnen' }).click();
  await expect(field).toHaveValue('');
  await expect.poll(titles).toEqual(['Auto Waschen']);
  await page.keyboard.press('Escape');

  // Other tasks go straight in; a second, deliberate Enter adds the same one.
  await field.fill('Fahrrad waschen');
  await field.press('Enter');
  await expect(field).toHaveValue('');
  await field.fill('Autowäsche');
  await field.press('Enter');
  await expect(page.getByRole('button', { name: 'Trotzdem anlegen' })).toBeVisible();
  await page.screenshot({ path: 'test-results/same-task-asked.png' });
  await page.waitForTimeout(500);
  await field.press('Enter');
  await expect(field).toHaveValue('');
  await expect.poll(titles).toEqual(['Auto Waschen', 'Autowäsche', 'Fahrrad waschen']);
});

test('the command palette offers the open task before a new one', async ({ page, request }) => {
  const user = await account(request);
  await user.api('POST', '/tasks', { title: 'Auto Waschen' });
  await signIn(page, user);
  await page.keyboard.press('Control+k');
  await page.getByRole('combobox').fill('Autowäsche');
  await expect(page.getByRole('option').first()).toContainText('Auto Waschen');
  await expect(page.getByRole('option').last()).toContainText('Neue Aufgabe');
});
