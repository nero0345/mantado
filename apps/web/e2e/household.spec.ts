// Taking turns, leaving out a date, shopping suggestions, the archive and comments in the search (D-208 to D-212).
import { expect, test } from '@playwright/test';
import { account, day, signIn } from './helpers.ts';

interface Task {
  id: string;
  title: string;
  assignee_id: string | null;
  due_date: string | null;
  rotation_ids: string[];
  postpone_count: number;
  skip_count: number;
}

test('a repeating task goes round, and a date can be skipped and taken back', async ({ page, request }) => {
  // Every account of these tests can be chosen, so Ben needs a name of his own.
  const name = `Ben ${crypto.randomUUID().slice(0, 6)}`;
  const [anna, ben] = [await account(request, 'Anna'), await account(request, name)];
  const ids = [(await anna.api<{ id: string }>('GET', '/me')).id, (await ben.api<{ id: string }>('GET', '/me')).id];
  const topic = await anna.api<{ id: string }>('POST', '/topics', { name: 'Haus', shared: true, member_ids: [ids[1]] });
  const task = await anna.api<Task>('POST', '/tasks', { title: 'Müll', due_date: day(0), topic_id: topic.id, recurrence: 'FREQ=DAILY;INTERVAL=7', assignee_id: ids[0] });
  const load = () => anna.api<Task>('GET', `/tasks/${task.id}`);
  await signIn(page, anna);
  await page.getByText('Müll', { exact: true }).first().click();

  const people = page.getByRole('group', { name: 'Reihum zuweisen' });
  await people.getByRole('button', { name }).click();
  await expect(people.getByRole('button', { pressed: true })).toHaveCount(2);
  await expect(page.getByText(`Als Nächstes ist ${name} an der Reihe.`)).toBeVisible();
  await expect.poll(async () => (await load()).rotation_ids).toEqual(ids);

  await page.locator('.detail').getByRole('button', { name: 'Termin überspringen' }).click();
  await expect.poll(load).toMatchObject({ due_date: day(7), skip_count: 1, postpone_count: 0 });
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect.poll(load).toMatchObject({ due_date: day(0), skip_count: 0, postpone_count: 0 });

  await page.locator('.detail').getByRole('button', { name: 'Erledigen' }).click();
  await expect
    .poll(async () => (await ben.api<Task[]>('GET', '/tasks?include_done=false')).map((t) => [t.title, t.assignee_id, t.due_date]))
    .toEqual([['Müll', ids[1], day(7)]]);
});

test('a shopping list suggests what it had before and points out what is still open', async ({ page, request }) => {
  const user = await account(request);
  const topic = await user.api<{ id: string }>('POST', '/topics', { name: 'Einkauf', shopping: true });
  await user.api('POST', '/tasks', { title: '2× Milch', topic_id: topic.id, status: 'done' });
  await user.api('POST', '/tasks', { title: 'Mineralwasser', topic_id: topic.id });
  await signIn(page, user);
  await page.goto(`/topics/${topic.id}`);
  await page.getByRole('button', { name: 'Erledigte entfernen' }).click();
  await expect(page.getByText('Ein Eintrag entfernt')).toBeVisible();

  const field = page.getByPlaceholder('Was fehlt?');
  await field.fill('miner');
  await expect(page.locator('.quick-add__suggest')).toHaveCount(0);
  await field.fill('mineralwasser');
  await expect(page.getByText('Steht schon auf der Liste: „Mineralwasser“')).toBeVisible();
  await field.fill('3 mi');
  await page.getByRole('button', { name: '„3× Milch“ auf die Liste setzen' }).click();
  await expect(field).toHaveValue('');
  await expect(field).toBeFocused();
  await expect.poll(async () => (await user.api<Task[]>('GET', '/tasks?include_done=false')).map((t) => t.title).sort()).toEqual(['3× Milch', 'Mineralwasser']);
});

test('an archived project leaves the lists and comes back; comments are searched', async ({ page, request }) => {
  const user = await account(request);
  const topic = await user.api<{ id: string }>('POST', '/topics', { name: 'Umzug' });
  await user.api('POST', '/tasks', { title: 'Kartons', topic_id: topic.id, due_date: day(0) });
  const other = await user.api<Task>('POST', '/tasks', { title: 'Blumen', due_date: day(0) });
  await user.api('POST', '/sync', {
    cursor: null,
    changes: [{ op_id: crypto.randomUUID(), entity: 'comment', id: crypto.randomUUID(), hlc: `${String(Date.now()).padStart(15, '0')}-0000-e2e`, fields: { task_id: other.id, body: 'Schlüssel beim Nachbarn' } }],
    limit: 10,
  });
  await signIn(page, user);
  await expect(page.getByText('Kartons')).toBeVisible();

  await page.goto(`/topics/${topic.id}`);
  await page.getByRole('button', { name: 'Projekt bearbeiten' }).click();
  await page.getByRole('button', { name: 'Archivieren' }).click();
  await expect(page).toHaveURL(/\/topics$/);
  await expect(page.locator('.sidebar__topics')).not.toContainText('Umzug');
  await page.goto('/');
  await expect(page.getByText('Blumen')).toBeVisible();
  await expect(page.getByText('Kartons')).toHaveCount(0);

  await page.goto('/tasks');
  await page.getByLabel('Aufgaben durchsuchen').fill('nachbar');
  await expect(page.locator('.task-list')).toContainText('Blumen');
  await page.getByLabel('Aufgaben durchsuchen').fill('kartons');
  await expect(page.locator('.task-list li')).toHaveCount(0);

  await page.goto('/topics');
  await page.getByRole('button', { name: /^Archiv/ }).click();
  await page.locator('.card-list--archived').getByRole('link', { name: 'Umzug' }).click();
  await expect(page.getByText('Kartons')).toBeVisible();
  await page.getByRole('button', { name: 'Zurückholen' }).click();
  await expect(page.locator('.sidebar__topics')).toContainText('Umzug');
});
