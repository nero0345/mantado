// "Zuletzt gelöscht", templates, reminders until done and the week in review (D-216 to D-219).
import { expect, test } from '@playwright/test';
import { account, day, signIn } from './helpers.ts';

interface Task {
  id: string;
  title: string;
  topic_id: string | null;
  parent_id: string | null;
  due_date: string | null;
}

test('a deleted task and a deleted project come back', async ({ page, request }) => {
  const user = await account(request);
  const topic = await user.api<{ id: string }>('POST', '/topics', { name: 'Umzug' });
  await user.api('POST', '/tasks', { title: 'Kisten', topic_id: topic.id });
  const task = await user.api<Task>('POST', '/tasks', { title: 'Keller', due_date: day(0) });
  await user.api('POST', '/tasks', { title: 'Regal', parent_id: task.id });
  await signIn(page, user);
  await page.getByText('Keller', { exact: true }).click();
  await page.getByRole('button', { name: 'Aufgabe löschen' }).click();
  await expect(page.getByText('„Keller“ gelöscht')).toBeVisible();
  await expect(page.getByText('„Keller“ gelöscht')).toBeHidden({ timeout: 10_000 });

  page.on('dialog', (d) => void d.accept());
  await page.getByRole('link', { name: 'Projekte' }).first().click();
  await page.locator('.card-list').getByText('Umzug').click();
  await page.getByRole('button', { name: 'Projekt bearbeiten' }).click();
  await page.getByRole('button', { name: 'Löschen' }).click();
  await page.getByRole('link', { name: 'Aufgaben' }).first().click();
  await page.getByRole('link', { name: 'Zuletzt gelöscht' }).click();

  await expect(page.getByText('mit 1 Unteraufgabe', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: '„Keller“ zurückholen' }).click();
  await expect(page.getByText('„Keller“ ist wieder da')).toBeVisible();
  await page.getByRole('button', { name: '„Umzug“ zurückholen' }).click();
  await expect(page.getByText('Hier liegt nichts.')).toBeVisible();
  const tasks = await user.api<Task[]>('GET', '/tasks');
  expect(tasks.map((t) => t.title).sort()).toEqual(['Keller', 'Kisten', 'Regal']);
  expect(tasks.find((t) => t.title === 'Kisten')!.topic_id).toBe(topic.id);
  await page.getByRole('link', { name: 'Start' }).first().click();
  await expect(page.getByText('Keller', { exact: true })).toBeVisible();
});

test('a project becomes a template and is started for another day, also offline', async ({ page, request, context }) => {
  const user = await account(request);
  const topic = await user.api<{ id: string }>('POST', '/topics', { name: 'Kindergeburtstag' });
  const invite = await user.api<Task>('POST', '/tasks', { title: 'Einladungen', topic_id: topic.id, due_date: day(6) });
  await user.api('POST', '/tasks', { title: 'Briefmarken', parent_id: invite.id });
  await user.api('POST', '/tasks', { title: 'Feiern', topic_id: topic.id, due_date: day(20) });
  await signIn(page, user);
  await page.goto(`/topics/${topic.id}`);
  await page.getByRole('button', { name: 'Als Vorlage speichern' }).click();
  await page.getByRole('button', { name: 'Speichern', exact: true }).click();
  await page.getByRole('button', { name: 'Anzeigen' }).click();
  await expect(page.getByText('2 Aufgaben', { exact: true })).toBeVisible();

  await context.setOffline(true);
  await page.getByRole('button', { name: '„Kindergeburtstag“ starten' }).click();
  // The invitations are due 14 days before the party: today at the earliest.
  await expect(page.getByLabel('Für welchen Tag?')).toHaveValue(day(14));
  await page.getByLabel('Für welchen Tag?').fill(day(100));
  await page.getByLabel('Wohin?').selectOption({ label: 'Neues Projekt' });
  await page.getByLabel('Name des Projekts').fill('Geburtstag Mia');
  await page.getByRole('button', { name: 'Starten', exact: true }).last().click();
  await expect(page.getByRole('heading', { name: 'Geburtstag Mia' })).toBeVisible();
  await expect(page.getByText('Feiern', { exact: true })).toBeVisible();
  await context.setOffline(false);
  await expect
    .poll(async () => (await user.api<Task[]>('GET', '/tasks')).filter((t) => t.topic_id !== topic.id).map((t) => [t.title, t.due_date]).sort(), { timeout: 15_000 })
    .toEqual([['Briefmarken', null], ['Einladungen', day(86)], ['Feiern', day(100)]]);

  page.on('dialog', (d) => void d.accept());
  await page.goto('/templates');
  await page.getByRole('button', { name: '„Kindergeburtstag“ löschen' }).click();
  await expect(page.getByText('Noch keine Vorlagen.')).toBeVisible();
});

test('a reminder can repeat until the task is done', async ({ page, request }) => {
  const user = await account(request);
  const task = await user.api<Task>('POST', '/tasks', { title: 'Tablette', due_date: day(0), due_time: '23:30' });
  await signIn(page, user);
  await page.getByText('Tablette', { exact: true }).click();
  const repeat = page.getByLabel('Wiederholen, bis erledigt');
  await repeat.selectOption({ label: 'alle 15 Minuten' });
  await expect
    .poll(async () => {
      const { items } = await user.api<{ items: { entity: string; id: string; data: object }[] }>('POST', '/sync', { cursor: null, changes: [], limit: 1000 });
      return items.find((i) => i.entity === 'reminder' && i.id === task.id)?.data;
    })
    .toMatchObject({ items: null, repeat_min: 15 });
  await page.getByRole('radiogroup', { name: 'Erinnerung' }).getByRole('radio', { name: 'Keine' }).click();
  await expect(repeat).toBeHidden();
});

test('the week in review shows what was done and what was left', async ({ page, request }) => {
  const user = await account(request);
  const done = await user.api<Task>('POST', '/tasks', { title: 'Fenster putzen' });
  await user.api('PATCH', `/tasks/${done.id}`, { status: 'done' });
  await user.api('POST', '/tasks', { title: 'Steuer', due_date: day(-1) });
  const late = await user.api<Task>('POST', '/tasks', { title: 'Zahnarzt', due_date: day(1) });
  for (const n of [2, 3, 4]) await user.api('PATCH', `/tasks/${late.id}`, { due_date: day(n) });
  await signIn(page, user);
  await page.getByRole('link', { name: 'Wochenrückblick' }).click();
  await expect(page.locator('.review-card__count')).toHaveText('1');
  await expect(page.locator('.section', { hasText: 'Liegen geblieben' }).getByText('Steuer')).toBeVisible();
  await expect(page.locator('.section', { hasText: 'Oft verschoben' }).getByText('Zahnarzt')).toBeVisible();
  await page.getByRole('button', { name: 'Woche davor' }).click();
  await expect(page.locator('.review-card__count')).toHaveText('0');
  await expect(page.getByText('Letzte Woche')).toBeVisible();
});
