// Browser tests (D-194): npm run test:e2e. They use the built web client (npm run build) and a real
// server with an empty database, so they cover what the unit tests cannot: layout, service worker,
// offline storage and dragging.
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig, devices } from '@playwright/test';

const PORT = 3987;
// The config is loaded again in every worker; only the first one starts the server.
const dataDir = (process.env.MANTADO_E2E_DATA ??= mkdtempSync(join(tmpdir(), 'mantado-e2e-')));

export default defineConfig({
  testDir: './e2e',
  // One server for all: every test signs in as its own user, so they do not disturb each other.
  fullyParallel: true,
  workers: 3,
  timeout: 30_000,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    locale: 'de-DE',
    timezoneId: 'Europe/Berlin',
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] }, testIgnore: /phone/ },
    { name: 'phone', use: { ...devices['Pixel 7'] }, testMatch: /phone/ },
  ],
  webServer: {
    command: 'node src/main.ts',
    cwd: '../server',
    url: `http://localhost:${PORT}/api/v1/health`,
    env: {
      PORT: String(PORT),
      HOST: '127.0.0.1',
      DATA_DIR: dataDir,
      WEB_DIR: '../web/dist',
      TZ: 'Europe/Berlin',
      ADMIN_USERNAME: 'admin',
      ADMIN_PASSWORD: 'e2e-admin-password',
      LOG_LEVEL: 'warn',
      APP_UPDATE_REPO: '',
      LOGIN_RATE_LIMIT_PER_MINUTE: '1000',
    },
  },
});
