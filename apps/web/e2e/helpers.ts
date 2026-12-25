import { expect, type APIRequestContext, type Page } from '@playwright/test';

const PASSWORD = 'e2e-user-password';
let admin: string | null = null;

async function token(request: APIRequestContext, username: string, password: string): Promise<string> {
  const res = await request.post('/api/v1/auth/login', { data: { username, password, device_name: 'e2e-api', platform: 'other' } });
  expect(res.ok()).toBe(true);
  return ((await res.json()) as { token: string }).token;
}

export interface TestAccount {
  username: string;
  password: string;
  /** Calls the API as this user, past the browser. */
  api<T>(method: 'GET' | 'POST' | 'PATCH', path: string, data?: unknown): Promise<T>;
}

/** A fresh account for one test. */
export async function account(request: APIRequestContext, name = 'Test'): Promise<TestAccount> {
  admin ??= await token(request, 'admin', 'e2e-admin-password');
  const username = `u${crypto.randomUUID().slice(0, 12)}`;
  const created = await request.post('/api/v1/users', {
    headers: { Authorization: `Bearer ${admin}` },
    data: { username, display_name: name, password: PASSWORD },
  });
  expect(created.status()).toBe(201);
  const own = await token(request, username, PASSWORD);
  return {
    username,
    password: PASSWORD,
    async api<T>(method: 'GET' | 'POST' | 'PATCH', path: string, data?: unknown) {
      const res = await request.fetch(`/api/v1${path}`, { method, data, headers: { Authorization: `Bearer ${own}` } });
      expect(res.ok(), `${method} ${path}`).toBe(true);
      return (await res.json()) as T;
    },
  };
}

export async function fillLogin(page: Page, user: { username: string; password: string }): Promise<void> {
  await page.goto('/');
  await page.getByLabel('Benutzername').fill(user.username);
  await page.getByLabel('Passwort').fill(user.password);
  await page.getByRole('button', { name: 'Anmelden' }).click();
}

export async function signIn(page: Page, user: TestAccount): Promise<void> {
  await fillLogin(page, user);
  await expect(page.getByLabel('Neue Aufgabe', { exact: true })).toBeVisible();
}

/** Today plus n days, YYYY-MM-DD, in the time zone of the tests. */
export function day(n: number): string {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(Date.now() + n * 86_400_000);
}
