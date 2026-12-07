import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.ts';
import { testConfig } from '../src/config.ts';
import { migrate, openDatabase } from '../src/db/database.ts';
import { migrations } from '../src/db/migrations.ts';

describe('migrations', () => {
  it('apply on a fresh database and are idempotent', () => {
    const db = openDatabase(':memory:');
    expect(migrate(db)).toEqual(migrations.map((m) => m.id));
    expect(migrate(db)).toEqual([]);
    const tables = (db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]).map(
      (t) => t.name,
    );
    for (const t of ['users', 'devices', 'topics', 'tasks', 'labels', 'task_reminders', 'attachments', 'notification_queue', 'revocations']) {
      expect(tables).toContain(t);
    }
    const columns = (db.prepare('PRAGMA table_info(tasks)').all() as { name: string }[]).map((c) => c.name);
    for (const c of ['status', 'recurrence', 'series_id', 'postpone_count', 'sort_key', 'hlc', 'deleted_at']) {
      expect(columns).toContain(c);
    }
  });

  it('roll back a failing migration completely', () => {
    const db = openDatabase(':memory:');
    migrate(db);
    expect(() => migrate(db, [...migrations, { id: 99, name: 'broken', sql: 'CREATE TABLE x (a); SELECT nope FROM nowhere;' }])).toThrow();
    expect(db.prepare("SELECT name FROM sqlite_master WHERE name = 'x'").get()).toBeUndefined();
    expect(db.prepare('SELECT id FROM schema_migrations WHERE id = 99').get()).toBeUndefined();
  });

  it('run automatically on start and keep data across restarts', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'family-tasks-'));
    const config = testConfig({
      dbPath: path.join(dir, 'family-tasks.db'),
      admin: { username: 'admin', password: 'admin-password-1', displayName: 'Admin' },
    });
    try {
      const first = await buildApp(config);
      await first.app.close();
      const second = await buildApp(config);
      const login = await second.app.inject({
        method: 'POST',
        url: '/api/v1/auth/login',
        payload: { username: 'admin', password: 'admin-password-1', device_name: 'x', platform: 'web' },
      });
      expect(login.statusCode).toBe(200);
      await second.app.close();
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
