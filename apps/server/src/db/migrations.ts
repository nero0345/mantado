// Schema migrations. Applied automatically and in order on every start (see database.ts).
// Never edit a migration that has been released; add a new one instead.

export interface Migration {
  id: number;
  name: string;
  sql: string;
}

export const migrations: Migration[] = [
  {
    id: 1,
    name: 'initial schema',
    sql: /* sql */ `
      CREATE TABLE meta (
        key   TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
      INSERT INTO meta (key, value) VALUES ('seq', '0'), ('purge_seq', '0');

      CREATE TABLE users (
        id                   TEXT PRIMARY KEY,
        username             TEXT NOT NULL UNIQUE COLLATE NOCASE,
        display_name         TEXT NOT NULL,
        password_hash        TEXT NOT NULL,
        role                 TEXT NOT NULL CHECK (role IN ('admin', 'user')),
        default_reminder_min INTEGER NOT NULL DEFAULT 15,
        created_at           TEXT NOT NULL,
        disabled_at          TEXT,
        seq                  INTEGER NOT NULL
      );
      CREATE INDEX users_seq ON users (seq);

      CREATE TABLE devices (
        id                    TEXT PRIMARY KEY,
        user_id               TEXT NOT NULL REFERENCES users (id),
        name                  TEXT NOT NULL,
        platform              TEXT NOT NULL CHECK (platform IN ('web', 'android', 'wear', 'linux', 'other')),
        token_hash            TEXT NOT NULL UNIQUE,
        push_kind             TEXT,
        push_endpoint         TEXT,
        push_keys             TEXT,
        notifications_enabled INTEGER NOT NULL DEFAULT 1,
        created_at            TEXT NOT NULL,
        last_seen_at          TEXT,
        revoked_at            TEXT
      );
      CREATE INDEX devices_user ON devices (user_id);

      CREATE TABLE invites (
        id         TEXT PRIMARY KEY,
        code_hash  TEXT NOT NULL UNIQUE,
        role       TEXT NOT NULL CHECK (role IN ('admin', 'user')),
        created_by TEXT NOT NULL REFERENCES users (id),
        created_at TEXT NOT NULL,
        expires_at TEXT NOT NULL,
        used_at    TEXT,
        used_by    TEXT REFERENCES users (id)
      );

      -- Synced tables: every row carries
      --   hlc  JSON object field -> HLC of its last accepted change (per-field LWW)
      --   seq  global change counter, the sync cursor is based on it
      --   deleted_at  tombstone; rows are purged after the retention period

      CREATE TABLE topics (
        id         TEXT PRIMARY KEY,
        name       TEXT NOT NULL,
        color      TEXT,
        owner_id   TEXT NOT NULL REFERENCES users (id),
        shared     INTEGER NOT NULL DEFAULT 0,
        sort_key   TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        deleted_at TEXT,
        hlc        TEXT NOT NULL DEFAULT '{}',
        seq        INTEGER NOT NULL
      );
      CREATE INDEX topics_seq ON topics (seq);

      CREATE TABLE topic_members (
        topic_id TEXT NOT NULL REFERENCES topics (id) ON DELETE CASCADE,
        user_id  TEXT NOT NULL REFERENCES users (id),
        PRIMARY KEY (topic_id, user_id)
      );
      CREATE INDEX topic_members_user ON topic_members (user_id);

      CREATE TABLE labels (
        id         TEXT PRIMARY KEY,
        name       TEXT NOT NULL,
        color      TEXT,
        created_at TEXT NOT NULL,
        deleted_at TEXT,
        hlc        TEXT NOT NULL DEFAULT '{}',
        seq        INTEGER NOT NULL
      );
      CREATE INDEX labels_seq ON labels (seq);

      -- topic_id / parent_id / assignee_id are checked in code (offline clients may send
      -- changes in any order, and tombstones are purged independently).
      CREATE TABLE tasks (
        id             TEXT PRIMARY KEY,
        title          TEXT NOT NULL,
        description    TEXT,
        topic_id       TEXT,
        parent_id      TEXT,
        label_ids      TEXT NOT NULL DEFAULT '[]',
        due_date       TEXT,
        due_time       TEXT,
        duration_min   INTEGER,
        location       TEXT,
        priority       INTEGER NOT NULL DEFAULT 0 CHECK (priority BETWEEN 0 AND 3),
        status         TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_progress', 'done')),
        done_at        TEXT,
        creator_id     TEXT NOT NULL,
        assignee_id    TEXT,
        recurrence     TEXT,
        series_id      TEXT,
        postpone_count INTEGER NOT NULL DEFAULT 0,
        sort_key       TEXT NOT NULL DEFAULT '',
        created_at     TEXT NOT NULL,
        deleted_at     TEXT,
        hlc            TEXT NOT NULL DEFAULT '{}',
        seq            INTEGER NOT NULL
      );
      CREATE INDEX tasks_seq ON tasks (seq);
      CREATE INDEX tasks_topic ON tasks (topic_id);
      CREATE INDEX tasks_parent ON tasks (parent_id);
      CREATE INDEX tasks_assignee ON tasks (assignee_id);

      -- Prepared for phase 2 (reminders are planned locally on each device).
      CREATE TABLE reminders (
        id         TEXT PRIMARY KEY,
        task_id    TEXT NOT NULL,
        user_id    TEXT,
        offset_min INTEGER,
        remind_at  TEXT,
        created_at TEXT NOT NULL,
        deleted_at TEXT,
        hlc        TEXT NOT NULL DEFAULT '{}',
        seq        INTEGER NOT NULL,
        CHECK (offset_min IS NOT NULL OR remind_at IS NOT NULL)
      );
      CREATE INDEX reminders_seq ON reminders (seq);
      CREATE INDEX reminders_task ON reminders (task_id);

      -- Prepared for phase 4 (files live in DATA_DIR/attachments, metadata here).
      CREATE TABLE attachments (
        id           TEXT PRIMARY KEY,
        task_id      TEXT NOT NULL,
        uploader_id  TEXT NOT NULL,
        file_name    TEXT NOT NULL,
        mime_type    TEXT NOT NULL,
        size_bytes   INTEGER NOT NULL,
        sha256       TEXT NOT NULL,
        storage_path TEXT NOT NULL,
        has_preview  INTEGER NOT NULL DEFAULT 0,
        created_at   TEXT NOT NULL,
        deleted_at   TEXT,
        hlc          TEXT NOT NULL DEFAULT '{}',
        seq          INTEGER NOT NULL
      );
      CREATE INDEX attachments_seq ON attachments (seq);
      CREATE INDEX attachments_task ON attachments (task_id);

      -- A user lost visibility of a record: their devices must drop it.
      CREATE TABLE revocations (
        seq        INTEGER PRIMARY KEY,
        user_id    TEXT NOT NULL,
        entity     TEXT NOT NULL,
        entity_id  TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE INDEX revocations_user ON revocations (user_id, seq);

      -- Idempotency of the outbox: a retried change is not applied twice.
      CREATE TABLE applied_ops (
        op_id      TEXT PRIMARY KEY,
        device_id  TEXT NOT NULL,
        entity     TEXT NOT NULL,
        entity_id  TEXT NOT NULL,
        applied_at TEXT NOT NULL
      );
      CREATE INDEX applied_ops_time ON applied_ops (applied_at);

      -- Ids of purged tombstones: they can never be re-created by a stale device.
      CREATE TABLE purged (
        entity    TEXT NOT NULL,
        id        TEXT NOT NULL,
        purged_at TEXT NOT NULL,
        PRIMARY KEY (entity, id)
      );
    `,
  },
  {
    id: 2,
    name: 'reminders per user, push settings, notification queue',
    sql: /* sql */ `
      -- Phase 1 prepared one row per reminder. Reminders are personal and edited as a list,
      -- so they become one record per task and user (decision D-043). The old table was never used.
      DROP TABLE reminders;
      CREATE TABLE task_reminders (
        task_id TEXT NOT NULL,
        user_id TEXT NOT NULL REFERENCES users (id),
        items   TEXT,                       -- JSON array, NULL = the user's defaults
        hlc     TEXT NOT NULL DEFAULT '{}',
        seq     INTEGER NOT NULL,
        PRIMARY KEY (task_id, user_id)
      );
      CREATE INDEX task_reminders_user_seq ON task_reminders (user_id, seq);

      -- default_reminder_min cannot become nullable in place; the new column replaces it.
      ALTER TABLE users ADD COLUMN default_lead_min INTEGER;
      UPDATE users SET default_lead_min = default_reminder_min;
      ALTER TABLE users ADD COLUMN allday_reminder_time TEXT;

      ALTER TABLE devices ADD COLUMN quiet_start TEXT;
      ALTER TABLE devices ADD COLUMN quiet_end TEXT;
      ALTER TABLE devices ADD COLUMN notify_days TEXT NOT NULL DEFAULT '[1,2,3,4,5,6,7]';

      -- Change notifications wait briefly so several edits become one message.
      CREATE TABLE notification_queue (
        id         INTEGER PRIMARY KEY AUTOINCREMENT, -- never reused: part of the delivery key
        user_id    TEXT NOT NULL,             -- recipient
        task_id    TEXT NOT NULL,
        actor_id   TEXT NOT NULL,
        kinds      TEXT NOT NULL,             -- JSON array
        detail     TEXT,                      -- JSON, e.g. title of a ticked subtask
        created_at TEXT NOT NULL,
        send_after INTEGER NOT NULL           -- epoch ms
      );
      CREATE UNIQUE INDEX notification_queue_key ON notification_queue (user_id, task_id);

      -- What was sent to which device: nothing is delivered twice, also across restarts.
      CREATE TABLE notification_log (
        device_id TEXT NOT NULL,
        key       TEXT NOT NULL,
        sent_at   TEXT NOT NULL,
        PRIMARY KEY (device_id, key)
      );
      CREATE INDEX notification_log_time ON notification_log (sent_at);
    `,
  },
  {
    id: 3,
    name: 'all-day reminders before the day, closing notifications on other devices',
    sql: /* sql */ `
      -- All-day tasks remind a number of days before their date at a time of day (D-056).
      -- Default for everyone: the day before at 12:00. Phase 2 has not been deployed yet, so
      -- accounts without an all-day reminder get the new default as well.
      ALTER TABLE users ADD COLUMN allday_reminder_days INTEGER NOT NULL DEFAULT 1;
      UPDATE users SET allday_reminder_time = '12:00' WHERE allday_reminder_time IS NULL;

      -- Which notification a device shows for which task, so it can be closed there when the
      -- task is done, deleted or moved (D-057). dismiss: NULL, 'pending' or 'sent'.
      ALTER TABLE notification_log ADD COLUMN task_id TEXT;
      ALTER TABLE notification_log ADD COLUMN tag TEXT;
      ALTER TABLE notification_log ADD COLUMN dismiss TEXT;
      CREATE INDEX notification_log_task ON notification_log (task_id);
      CREATE INDEX notification_log_dismiss ON notification_log (dismiss);
    `,
  },
  {
    id: 4,
    name: 'message inbox for devices without push',
    sql: /* sql */ `
      -- Devices without a push service (the Android app, D-059) fetch their notifications.
      -- Rows are deleted once the device confirms them, or after the purge period.
      CREATE TABLE device_messages (
        id         INTEGER PRIMARY KEY AUTOINCREMENT,
        device_id  TEXT NOT NULL,
        tag        TEXT NOT NULL,
        message    TEXT NOT NULL,          -- JSON NotificationMessage
        created_at TEXT NOT NULL
      );
      CREATE INDEX device_messages_device ON device_messages (device_id, id);
    `,
  },
  {
    id: 5,
    name: 'assign new tasks to their creator',
    sql: /* sql */ `
      -- Profile setting (D-097): new tasks are assigned to the person who creates them.
      -- Off by default, so tasks stay with whoever sees the topic, as before.
      ALTER TABLE users ADD COLUMN assign_self INTEGER NOT NULL DEFAULT 0;
    `,
  },
  {
    id: 6,
    name: 'snoozed reminders',
    sql: /* sql */ `
      -- "Schlummern" in the browser (D-112): the reminder comes back to this one device later.
      -- The row is deleted when it is sent (or dropped because the task is done meanwhile).
      CREATE TABLE snoozes (
        device_id TEXT NOT NULL,
        tag       TEXT NOT NULL,
        task_id   TEXT NOT NULL,
        fire_at   INTEGER NOT NULL,
        PRIMARY KEY (device_id, tag)
      );
      CREATE INDEX snoozes_fire ON snoozes (fire_at);
    `,
  },
  {
    id: 7,
    name: 'device language',
    sql: /* sql */ `
      -- Language of the notification texts for this device (D-115); the client reports it.
      ALTER TABLE devices ADD COLUMN language TEXT NOT NULL DEFAULT 'de';
    `,
  },
  {
    id: 8,
    name: 'comments',
    sql: /* sql */ `
      -- Comments on tasks (D-123). Visible with their task; task_id is checked in code like the
      -- other references, because offline clients may send changes in any order.
      CREATE TABLE comments (
        id         TEXT PRIMARY KEY,
        task_id    TEXT NOT NULL,
        author_id  TEXT NOT NULL,
        body       TEXT NOT NULL,
        created_at TEXT NOT NULL,
        edited_at  TEXT,
        deleted_at TEXT,
        hlc        TEXT NOT NULL DEFAULT '{}',
        seq        INTEGER NOT NULL
      );
      CREATE INDEX comments_seq ON comments (seq);
      CREATE INDEX comments_task ON comments (task_id);
    `,
  },
  {
    id: 9,
    name: 'shopping lists',
    sql: /* sql */ `
      -- A project can be shown as a shopping list (D-124).
      ALTER TABLE topics ADD COLUMN shopping INTEGER NOT NULL DEFAULT 0;
    `,
  },
  {
    id: 10,
    name: 'shopping departments',
    sql: /* sql */ `
      -- Departments a shopping list remembers by item name (D-157), as JSON.
      ALTER TABLE topics ADD COLUMN shopping_sections TEXT NOT NULL DEFAULT '{}';
    `,
  },
  {
    id: 11,
    name: 'shopping sorted',
    sql: /* sql */ `
      -- A shopping list can be kept in the order items were added, e.g. for a DIY store (D-159).
      ALTER TABLE topics ADD COLUMN shopping_sorted INTEGER NOT NULL DEFAULT 1;
    `,
  },
  {
    id: 12,
    name: 'daily summary',
    sql: /* sql */ `
      -- Time of the morning summary (D-164), HH:MM in the household time zone; NULL = off.
      ALTER TABLE users ADD COLUMN daily_summary_time TEXT;
    `,
  },
  {
    id: 13,
    name: 'task history',
    sql: /* sql */ `
      -- What happened to a task, for its history (D-165). old/new are JSON.
      CREATE TABLE task_history (
        id       INTEGER PRIMARY KEY AUTOINCREMENT,
        task_id  TEXT NOT NULL,
        actor_id TEXT NOT NULL,
        at       TEXT NOT NULL,
        kind     TEXT NOT NULL,
        old      TEXT,
        new      TEXT
      );
      CREATE INDEX task_history_task ON task_history (task_id, id);
    `,
  },
  {
    id: 14,
    name: 'project icons and profile photos',
    sql: /* sql */ `
      -- Symbol of a project (D-166), a key such as 'home'; NULL = only the colour dot.
      ALTER TABLE topics ADD COLUMN icon TEXT;
      -- Version of the profile photo (D-167); the picture is DATA_DIR/avatars/<user id>.webp. NULL = initials.
      ALTER TABLE users ADD COLUMN avatar TEXT;
    `,
  },
  {
    id: 15,
    name: 'second factor and access keys',
    sql: /* sql */ `
      -- Codes of an authenticator app (D-193). totp_pending: setup not confirmed yet.
      -- totp_last_step: the last time step used, so a code works only once.
      ALTER TABLE users ADD COLUMN totp_secret TEXT;
      ALTER TABLE users ADD COLUMN totp_pending TEXT;
      ALTER TABLE users ADD COLUMN totp_last_step INTEGER NOT NULL DEFAULT -1;
      ALTER TABLE users ADD COLUMN totp_recovery TEXT NOT NULL DEFAULT '[]';   -- JSON, sha256 of unused codes
      -- An access key for another program (D-192) is a device that may only use tasks, projects and labels.
      ALTER TABLE devices ADD COLUMN api_key INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE devices ADD COLUMN key_read_only INTEGER NOT NULL DEFAULT 0;
    `,
  },
  {
    id: 16,
    name: 'taking turns, left out dates, archive, known items',
    sql: /* sql */ `
      -- Who takes turns with a recurring task (D-208): JSON array of user ids, in order.
      ALTER TABLE tasks ADD COLUMN rotation_ids TEXT NOT NULL DEFAULT '[]';
      -- How often a date of the series was left out (D-209).
      ALTER TABLE tasks ADD COLUMN skip_count INTEGER NOT NULL DEFAULT 0;
      -- Items a shopping list had before, newest first (D-210): JSON array of names.
      ALTER TABLE topics ADD COLUMN shopping_known TEXT NOT NULL DEFAULT '[]';
      -- Put away by its owner (D-211).
      ALTER TABLE topics ADD COLUMN archived INTEGER NOT NULL DEFAULT 0;
    `,
  },
  {
    id: 17,
    name: 'repeated reminders, templates',
    sql: /* sql */ `
      -- After the last reminder again every so many minutes until the task is done (D-218); NULL = once.
      ALTER TABLE task_reminders ADD COLUMN repeat_min INTEGER;
      -- Tasks to create again later (D-217). items is JSON (TemplateItem[]). Not synced.
      CREATE TABLE templates (
        id         TEXT PRIMARY KEY,
        owner_id   TEXT NOT NULL,
        name       TEXT NOT NULL,
        shared     INTEGER NOT NULL DEFAULT 0,
        topic_id   TEXT,
        items      TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX templates_owner ON templates (owner_id);
    `,
  },
];
