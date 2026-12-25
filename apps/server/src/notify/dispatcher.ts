// Sends push notifications: queued change notifications and due reminders.
//
// tick() runs every few seconds (app.ts). Reminders are computed for the window since the last
// tick, so each one is sent once; notification_log additionally prevents duplicates per device
// (also across restarts). Reminders more than MAX_LATE_MS late (server was down) are skipped.
// The web client shows reminders itself while it is open, with the same tag: the device then
// shows a single notification. Stale notifications are closed on the other devices (dismiss()).
//
// Devices register either a Web Push subscription or "poll" (the Android app without a push
// service, D-059): their messages go into device_messages, which the device fetches on every
// sync; an open event stream is woken up at once. Reminders are not put there: the app plans
// them itself with exact alarms, from its local data (concept: "lokal am Gerät geplant").
// A reminder snoozed in the browser (D-112) comes back to that one device.
// Reminders a push service did not take for the moment are tried again for a while (D-199).
import {
  dailySummary,
  describeDue,
  isLang,
  isQuietTime,
  latestPerTag,
  translate,
  type Lang,
  reminderMessage,
  remindersBetween,
  type NotificationMessage,
  type ReminderItem,
  type Task,
  zonedTimeToEpoch,
  zonedToday,
} from '@family-tasks/shared';
import type { DeviceRow } from '../auth/service.ts';
import { readBackupStatus } from '../backup.ts';
import type { Config } from '../config.ts';
import { getMeta, setMeta, type Db, type Row } from '../db/database.ts';
import { AccessContext } from '../domain/access.ts';
import { taskFromRow, taskToWire } from '../domain/records.ts';
import { KIND_PRIORITY, type ChangeKind } from './changes.ts';
import type { PushSender, SendResult } from './push.ts';

export const TICK_INTERVAL_MS = 15_000;
const MAX_LATE_MS = 30 * 60_000;
const FIRST_LOOKBACK_MS = 60_000;
/** Waiting times before each further attempt of a reminder, about 18 minutes in all. */
const RETRY_DELAYS_MS = [30_000, 60_000, 120_000, 300_000, 600_000];

export interface Logger {
  warn(obj: object, msg: string): void;
}

export interface NotifierDeps {
  db: Db;
  config: Config;
  now: () => number;
  sender: PushSender;
  log: Logger;
}

export interface TickStats {
  sent: number;
  skippedQuiet: number;
  gone: number;
  failed: number;
  /** Devices told to close stale notifications. */
  dismissed: number;
}

interface Job {
  userId: string;
  /** Only this device (snoozed reminders); otherwise all devices of the user. */
  deviceId?: string;
  taskId: string;
  key: string;
  /** A repeat (D-218) of the reminder with this tag: not while the device snoozes that one. */
  repeatOf?: string;
  /** Built per device, in the device's language (D-115). */
  message: (lang: Lang) => NotificationMessage;
  ttlSeconds: number;
  urgency: 'normal' | 'high';
  /** Reminders only: the job as of now for another attempt, null if it is no longer wanted (done, moved, ...). */
  rebuild?: (access: AccessContext, now: number) => Job | null;
  /** Failed attempts before this one. */
  failed?: number;
}

interface Retry {
  deviceId: string;
  rebuild: NonNullable<Job['rebuild']>;
  failed: number;
  nextAt: number;
}

const deviceLang = (device: DeviceRow): Lang => (isLang(device.language) ? device.language : 'de');

const DELIVERABLE = `revoked_at IS NULL AND notifications_enabled = 1
  AND ((push_kind = 'webpush' AND push_endpoint IS NOT NULL) OR push_kind = 'poll')`;

export class Notifier {
  private readonly deps: NotifierDeps;
  private running = false;
  /** Reminders to try again, by device and key. In memory only: lost on a restart, like before D-199. */
  private readonly retries = new Map<string, Retry>();
  /** Set by the app: wakes the event stream of a device that has new messages. */
  wake: (deviceId: string) => void = () => {};

  constructor(deps: NotifierDeps) {
    this.deps = deps;
  }

  async tick(): Promise<TickStats> {
    const stats: TickStats = { sent: 0, skippedQuiet: 0, gone: 0, failed: 0, dismissed: 0 };
    if (this.running) return stats;
    this.running = true;
    try {
      const now = this.deps.now();
      const access = new AccessContext(this.deps.db);
      // Closing first: a new message with the same tag (e.g. "deleted") must not be closed again.
      await this.dismiss(now, stats);
      // Each stage and each job on its own (D-129): one bad record of one user must not stop
      // notifications for the whole household.
      for (const job of this.stage('retries', () => this.retryJobs(access, now))) await this.deliverSafely(job, now, stats);
      const jobs = [...this.stage('changes', () => this.changeJobs(access, now)), ...this.stage('reminders', () => this.reminderJobs(access, now))];
      for (const job of jobs) await this.deliverSafely(job, now, stats);
      for (const job of this.stage('snoozes', () => this.snoozeJobs(access, now))) await this.deliverSafely(job, now, stats);
      for (const job of this.stage('summaries', () => this.summaryJobs(access, now))) await this.deliverSafely(job, now, stats);
      for (const job of this.stage('backup', () => this.backupJobs(access, now))) await this.deliverSafely(job, now, stats);
      return stats;
    } finally {
      this.running = false;
    }
  }

  private stage(name: string, build: () => Job[]): Job[] {
    try {
      return build();
    } catch (err) {
      this.deps.log.warn({ stage: name, err: String(err) }, 'notification stage failed');
      return [];
    }
  }

  private async deliverSafely(job: Job, now: number, stats: TickStats): Promise<void> {
    try {
      await this.deliver(job, now, stats);
    } catch (err) {
      stats.failed++;
      this.deps.log.warn({ user: job.userId, task: job.taskId, key: job.key, err: String(err) }, 'notification skipped');
    }
  }

  /** Test message to one device, regardless of quiet hours. */
  async sendTest(device: DeviceRow): Promise<SendResult> {
    const lang = deviceLang(device);
    const message: NotificationMessage = {
      type: 'test',
      tag: 'test',
      title: 'Mantado',
      lang,
      body: translate(lang, 'Benachrichtigungen funktionieren auf diesem Gerät.'),
      url: '/settings/notifications',
      actions: false,
      timestamp: this.deps.now(),
    };
    const result = await this.send(device, message, { ttlSeconds: 300, urgency: 'high' });
    if (result.outcome === 'gone') this.forgetSubscription(device.id);
    return result;
  }

  // ------------------------------------------------------------------ change notifications

  private changeJobs(access: AccessContext, now: number): Job[] {
    const { db } = this.deps;
    const rows = db.prepare('SELECT * FROM notification_queue WHERE send_after <= ? ORDER BY send_after').all(now) as Row[];
    const jobs: Job[] = [];
    for (const row of rows) {
      // Taken off the queue before sending: a message is sent at most once.
      db.prepare('DELETE FROM notification_queue WHERE id = ?').run(Number(row.id));
      let message: ((lang: Lang) => NotificationMessage) | null;
      try {
        message = this.changeMessage(access, row, now);
      } catch (err) {
        this.deps.log.warn({ user: String(row.user_id), task: String(row.task_id), err: String(err) }, 'change notification skipped');
        continue;
      }
      if (message) {
        jobs.push({
          userId: String(row.user_id),
          taskId: String(row.task_id),
          key: `task:${row.task_id}:${row.id}`,
          message,
          ttlSeconds: 86_400,
          urgency: 'normal',
        });
      }
    }
    return jobs;
  }

  private changeMessage(access: AccessContext, row: Row, now: number): ((lang: Lang) => NotificationMessage) | null {
    const task = access.getTask(String(row.task_id));
    if (!task) return null;
    const userId = String(row.user_id);
    const actorName = access.users.get(String(row.actor_id))?.display_name;
    const detail = row.detail ? (JSON.parse(String(row.detail)) as { subtask?: string; comment?: string; mention?: string; mention_by?: string }) : {};
    let kinds = JSON.parse(String(row.kinds)) as ChangeKind[];
    if (!kinds.includes('deleted')) {
      // Re-check at send time: things may have changed during the wait.
      if (task.deleted_at || !access.isActiveUser(userId) || !access.taskAccess(task, userId)) return null;
      kinds = kinds.filter((k) => (k !== 'assigned' && k !== 'turn') || (task.assignee_id ?? task.creator_id) === userId);
    }
    const kind = KIND_PRIORITY.find((k) => kinds.includes(k));
    if (!kind) return null;
    const timezone = this.deps.config.timezone;
    return (lang) => {
      const tr = (text: string, params?: Record<string, string>) => translate(lang, text, params);
      const actor = actorName ?? tr('Jemand');
      const due = describeDue(task, now, timezone, lang);
      const body = (): string => {
        switch (kind) {
          case 'deleted':
            return tr('{actor} hat die Aufgabe gelöscht.', { actor });
          case 'restored':
            return tr('{actor} hat die Aufgabe wiederhergestellt.', { actor });
          case 'assigned':
            if (task.assignee_id === null) return tr('{actor} hat sie dir zurückgegeben.', { actor });
            return due ? tr('{actor} hat sie dir zugewiesen (fällig {due}).', { actor, due }) : tr('{actor} hat sie dir zugewiesen.', { actor });
          case 'turn':
            return due ? tr('Du bist an der Reihe (fällig {due}).', { due }) : tr('Du bist an der Reihe.');
          case 'done':
            return tr('{actor} hat sie erledigt.', { actor });
          case 'reopened':
            return tr('{actor} hat sie wieder geöffnet.', { actor });
          case 'postponed':
            return tr('{actor} hat sie auf {due} verschoben.', { actor, due });
          case 'rescheduled':
            return due ? tr('{actor} hat den Termin auf {due} geändert.', { actor, due }) : tr('{actor} hat das Datum entfernt.', { actor });
          case 'started':
            return tr('{actor} hat damit angefangen.', { actor });
          case 'subtask_done':
            return tr('{actor} hat „{subtask}“ abgehakt.', { actor, subtask: detail.subtask ?? tr('eine Unteraufgabe') });
          case 'changed':
            return tr('{actor} hat sie geändert.', { actor });
          case 'mentioned': {
            const by = access.users.get(detail.mention_by ?? '')?.display_name ?? actor;
            return tr('{actor} hat dich erwähnt: „{comment}“', { actor: by, comment: detail.mention ?? '' });
          }
          case 'commented':
            return tr('{actor}: „{comment}“', { actor, comment: detail.comment ?? '' });
        }
      };
      return {
        type: 'task',
        tag: `task:${task.id}`,
        title: task.title,
        body: body(),
        task_id: task.id,
        url: kind === 'deleted' ? '/' : `/?task=${task.id}`,
        actions: kind !== 'deleted' && task.status !== 'done',
        timestamp: now,
        lang,
      };
    };
  }

  // ------------------------------------------------------------------ reminders

  private reminderJobs(access: AccessContext, now: number): Job[] {
    const { db, config } = this.deps;
    const last = Number(getMeta(db, 'reminders_checked_until') ?? 0);
    const from = Math.max(last || now - FIRST_LOOKBACK_MS, now - MAX_LATE_MS);
    setMeta(db, 'reminders_checked_until', String(now));
    if (now <= from) return [];

    return this.planReminders(access, from, now);
  }

  /** Reminders due in (from, to] of everyone, or only of one user and task. */
  private planReminders(access: AccessContext, from: number, to: number, only?: { userId: string; taskId: string }): Job[] {
    const { db, config } = this.deps;
    const open = "SELECT * FROM tasks WHERE deleted_at IS NULL AND parent_id IS NULL AND status != 'done'";
    const rows = only ? db.prepare(`${open} AND id = ?`).all(only.taskId) : db.prepare(open).all();
    const tasks = (rows as Row[]).map(taskFromRow);
    const itemsByUser = new Map<string, Map<string, ReminderItem[] | null>>();
    const repeatsByUser = new Map<string, Map<string, number>>();
    for (const r of db.prepare('SELECT task_id, user_id, items, repeat_min FROM task_reminders').all() as Row[]) {
      const map = itemsByUser.get(String(r.user_id)) ?? new Map<string, ReminderItem[] | null>();
      map.set(String(r.task_id), r.items === null ? null : (JSON.parse(String(r.items)) as ReminderItem[]));
      itemsByUser.set(String(r.user_id), map);
      if (r.repeat_min !== null) {
        const repeats = repeatsByUser.get(String(r.user_id)) ?? new Map<string, number>();
        repeats.set(String(r.task_id), Number(r.repeat_min));
        repeatsByUser.set(String(r.user_id), repeats);
      }
    }

    const jobs: Job[] = [];
    for (const user of access.users.values()) {
      if (user.disabled_at || (only && user.id !== only.userId)) continue;
      const visible = new Map<string, Task>();
      for (const t of tasks) {
        const level = access.isArchived(t, user.id) ? null : access.taskAccess(t, user.id);
        if (level) visible.set(t.id, taskToWire(t, level));
      }
      const items = itemsByUser.get(user.id) ?? new Map<string, ReminderItem[] | null>();
      const repeats = repeatsByUser.get(user.id);
      const prefs = {
        default_reminder_min: user.default_lead_min,
        allday_reminder_time: user.allday_reminder_time,
        allday_reminder_days_before: user.allday_reminder_days,
      };
      // Planned task by task: an unplannable record (e.g. a broken date) only loses its own reminder.
      const planned = [...visible.values()].flatMap((task) => {
        try {
          return remindersBetween([task], items, user.id, prefs, config.timezone, from, to, repeats);
        } catch (err) {
          this.deps.log.warn({ user: user.id, task: task.id, err: String(err) }, 'reminder skipped');
          return [];
        }
      });
      // After a pause of the server only the newest of several repeats (D-218).
      for (const r of latestPerTag(planned)) {
        const repeat = r.key !== r.tag;
        jobs.push({
          userId: user.id,
          taskId: r.task_id,
          key: r.key,
          ...(repeat ? { repeatOf: r.tag } : {}),
          message: (lang) => reminderMessage(visible.get(r.task_id)!, r.tag, r.fire_at, config.timezone, lang, repeat),
          ttlSeconds: 3600,
          urgency: 'high',
          rebuild: (current) =>
            this.planReminders(current, r.fire_at - 1, r.fire_at, { userId: user.id, taskId: r.task_id }).find((j) => j.key === r.key) ?? null,
        });
      }
    }
    return jobs;
  }

  /** Reminders whose next attempt is due, planned afresh from the current data. */
  private retryJobs(access: AccessContext, now: number): Job[] {
    const jobs: Job[] = [];
    for (const [id, retry] of this.retries) {
      if (retry.nextAt > now) continue;
      this.retries.delete(id); // back in if this attempt fails as well
      const job = retry.rebuild(access, now);
      if (job) jobs.push({ ...job, deviceId: retry.deviceId, failed: retry.failed });
    }
    return jobs;
  }

  private planRetry(device: DeviceRow, job: Job, now: number): void {
    const failed = job.failed ?? 0;
    const delay = RETRY_DELAYS_MS[failed];
    if (!job.rebuild || delay === undefined) return;
    this.retries.set(`${device.id}|${job.key}`, { deviceId: device.id, rebuild: job.rebuild, failed: failed + 1, nextAt: now + delay });
  }

  // ------------------------------------------------------------------ morning summary

  /**
   * The morning summary (D-164) of every user whose chosen time fell into the window since the
   * last tick. Skipped in a device's quiet hours like any other message; nothing on an empty day.
   */
  private summaryJobs(access: AccessContext, now: number): Job[] {
    const { db, config } = this.deps;
    const last = Number(getMeta(db, 'summaries_checked_until') ?? 0);
    const from = Math.max(last || now - FIRST_LOOKBACK_MS, now - MAX_LATE_MS);
    setMeta(db, 'summaries_checked_until', String(now));
    if (now <= from) return [];
    const users = [...access.users.values()].filter((u) => !u.disabled_at && u.daily_summary_time);
    if (users.length === 0) return [];

    const tasks = (
      db.prepare("SELECT * FROM tasks WHERE deleted_at IS NULL AND parent_id IS NULL AND status != 'done'").all() as Row[]
    ).map(taskFromRow);
    // The window is at most half an hour, so it touches at most two days.
    const days = [...new Set([zonedToday(from, config.timezone), zonedToday(now, config.timezone)])];
    const jobs: Job[] = [];
    for (const user of users) {
      for (const day of days) {
        const fireAt = zonedTimeToEpoch(day, user.daily_summary_time!, config.timezone);
        if (fireAt <= from || fireAt > now) continue;
        const visible: Task[] = [];
        for (const t of tasks) {
          const level = access.isArchived(t, user.id) ? null : access.taskAccess(t, user.id);
          if (level) visible.push(taskToWire(t, level));
        }
        if (!dailySummary(visible, day, user.id, fireAt, 'de')) continue;
        jobs.push({
          userId: user.id,
          taskId: '',
          key: `summary:${day}`,
          message: (lang) => dailySummary(visible, day, user.id, fireAt, lang)!,
          ttlSeconds: 3 * 3600,
          urgency: 'normal',
        });
      }
    }
    return jobs;
  }

  // ------------------------------------------------------------------ missing backup

  /**
   * Tells the admins when the nightly backup stopped (D-191), once a week until it runs again.
   * Looked at once an hour. The log key stays the same for the whole week, so a device in its
   * quiet hours gets the message at a later check, and every device gets it once.
   */
  private backupJobs(access: AccessContext, now: number): Job[] {
    const { db, config } = this.deps;
    if (config.backupWarnDays === 0 || now - Number(getMeta(db, 'backup_checked_at') ?? 0) < 3_600_000) return [];
    setMeta(db, 'backup_checked_at', String(now));
    const status = readBackupStatus(config.dataDir, config.backupWarnDays, now);
    if (!status.overdue) return [];
    const days = Math.floor((now - Date.parse(status.last_at!)) / 86_400_000);
    const week = Math.floor(days / 7);
    return [...access.users.values()]
      .filter((u) => u.role === 'admin' && !u.disabled_at)
      .map((u) => ({
        userId: u.id,
        taskId: '',
        key: `backup:${status.last_at}:${week}`,
        message: (lang: Lang): NotificationMessage => ({
          type: 'system',
          tag: 'backup',
          title: translate(lang, 'Kein aktuelles Backup'),
          body: translate(lang, 'Das letzte Backup von Mantado ist {n} Tage alt.', { n: days }),
          url: '/settings/backup',
          actions: false,
          timestamp: now,
          lang,
        }),
        ttlSeconds: 86_400,
        urgency: 'normal' as const,
      }));
  }

  // ------------------------------------------------------------------ snoozed reminders

  /** Snoozed reminders that are due (D-112): back to the one device that snoozed them. */
  private snoozeJobs(access: AccessContext, now: number): Job[] {
    const { db } = this.deps;
    const rows = db.prepare('SELECT * FROM snoozes WHERE fire_at <= ?').all(now) as Row[];
    const jobs: Job[] = [];
    for (const row of rows) {
      db.prepare('DELETE FROM snoozes WHERE device_id = ? AND tag = ?').run(String(row.device_id), String(row.tag));
      try {
        this.snoozeJob(access, row, now, jobs);
      } catch (err) {
        this.deps.log.warn({ device: String(row.device_id), task: String(row.task_id), err: String(err) }, 'snoozed reminder skipped');
      }
    }
    return jobs;
  }

  private snoozeJob(access: AccessContext, row: Row, now: number, jobs: Job[]): void {
    const { db, config } = this.deps;
    const device = db.prepare('SELECT user_id FROM devices WHERE id = ?').get(String(row.device_id)) as Row | undefined;
    const task = access.getTask(String(row.task_id));
    if (!device || !task || task.deleted_at || task.status === 'done') return;
    const level = access.taskAccess(task, String(device.user_id));
    if (!level) return;
    const fireAt = Number(row.fire_at);
    jobs.push({
      userId: String(device.user_id),
      deviceId: String(row.device_id),
      taskId: task.id,
      key: `snooze:${String(row.tag)}:${fireAt}`,
      message: (lang) => reminderMessage(taskToWire(task, level), String(row.tag), now, config.timezone, lang),
      ttlSeconds: 3600,
      urgency: 'high',
      rebuild: (current, later) => {
        const again: Job[] = [];
        this.snoozeJob(current, row, later, again);
        return again[0] ?? null;
      },
    });
  }

  // ------------------------------------------------------------------ delivery

  private async deliver(job: Job, now: number, stats: TickStats): Promise<void> {
    const { db, log, config } = this.deps;
    const devices = db.prepare(`SELECT * FROM devices WHERE user_id = ? AND ${DELIVERABLE}`).all(job.userId) as unknown as DeviceRow[];
    for (const device of devices) {
      if (job.deviceId && device.id !== job.deviceId) continue;
      const message = job.message(deviceLang(device));
      // Poll devices plan reminders and the summary themselves; a snoozed one (desktop app) is delivered though.
      if (device.push_kind === 'poll' && (message.type === 'reminder' || message.type === 'summary') && !job.deviceId) continue;
      if (job.repeatOf && db.prepare('SELECT 1 FROM snoozes WHERE device_id = ? AND tag = ?').get(device.id, job.repeatOf)) continue;
      if (isQuiet(device, now, config.timezone)) {
        stats.skippedQuiet++;
        continue;
      }
      if (db.prepare('SELECT 1 FROM notification_log WHERE device_id = ? AND key = ?').get(device.id, job.key)) continue;
      const result = await this.send(device, message, { ttlSeconds: job.ttlSeconds, urgency: job.urgency });
      if (result.outcome === 'sent') {
        db.prepare('INSERT OR IGNORE INTO notification_log (device_id, key, sent_at, task_id, tag) VALUES (?, ?, ?, ?, ?)').run(
          device.id,
          job.key,
          new Date(now).toISOString(),
          job.taskId,
          message.tag,
        );
        stats.sent++;
      } else if (result.outcome === 'gone') {
        this.forgetSubscription(device.id);
        stats.gone++;
      } else {
        log.warn({ device: device.id, status: result.status, error: result.error }, 'push delivery failed');
        stats.failed++;
        if (result.temporary) this.planRetry(device, job, now);
      }
    }
  }

  // ------------------------------------------------------------------ closing stale notifications

  /**
   * Closes notifications on devices where they became stale (changes.ts marks them). One message
   * per device lists the tags; it shows nothing and is sent also during quiet hours.
   */
  private async dismiss(now: number, stats: TickStats): Promise<void> {
    const { db, log } = this.deps;
    const rows = db.prepare("SELECT device_id, key, tag FROM notification_log WHERE dismiss = 'pending'").all() as Row[];
    const byDevice = new Map<string, Row[]>();
    for (const row of rows) byDevice.set(String(row.device_id), [...(byDevice.get(String(row.device_id)) ?? []), row]);
    const done = db.prepare("UPDATE notification_log SET dismiss = 'sent' WHERE device_id = ? AND key = ?");
    for (const [deviceId, entries] of byDevice) {
      // Marked first: a dismissal is attempted once, a lost one only leaves a stale notification.
      for (const e of entries) done.run(deviceId, String(e.key));
      const device = db.prepare(`SELECT * FROM devices WHERE id = ? AND ${DELIVERABLE}`).get(deviceId) as unknown as DeviceRow | undefined;
      if (!device) continue;
      const tags = [...new Set(entries.map((e) => String(e.tag)))];
      const message: NotificationMessage = { type: 'dismiss', tag: 'dismiss', title: '', body: '', url: '/', actions: false, timestamp: now, tags };
      const result = await this.send(device, message, { ttlSeconds: 86_400, urgency: 'normal' });
      if (result.outcome === 'sent') stats.dismissed++;
      else if (result.outcome === 'gone') {
        this.forgetSubscription(device.id);
        stats.gone++;
      } else {
        log.warn({ device: device.id, status: result.status, error: result.error }, 'push dismissal failed');
        stats.failed++;
      }
    }
  }

  /** Web Push, or into the inbox of a device that fetches its messages. */
  private async send(device: DeviceRow, message: NotificationMessage, options: { ttlSeconds: number; urgency: 'normal' | 'high' }): Promise<SendResult> {
    if (device.push_kind !== 'poll') return this.deps.sender.send(target(device), message, options);
    const { db, now } = this.deps;
    if (message.type === 'dismiss') {
      // Not fetched yet: simply gone. The dismissal itself still goes out for fetched ones.
      const drop = db.prepare('DELETE FROM device_messages WHERE device_id = ? AND tag = ?');
      for (const tag of message.tags ?? []) drop.run(device.id, tag);
    } else {
      // A newer message with the same tag replaces an unfetched older one, like on screen.
      db.prepare('DELETE FROM device_messages WHERE device_id = ? AND tag = ?').run(device.id, message.tag);
    }
    db.prepare('INSERT INTO device_messages (device_id, tag, message, created_at) VALUES (?, ?, ?, ?)').run(
      device.id,
      message.tag,
      JSON.stringify(message),
      new Date(now()).toISOString(),
    );
    this.wake(device.id);
    return { outcome: 'sent' };
  }

  private forgetSubscription(deviceId: string): void {
    this.deps.db
      .prepare('UPDATE devices SET push_kind = NULL, push_endpoint = NULL, push_keys = NULL WHERE id = ?')
      .run(deviceId);
  }
}

function target(device: DeviceRow) {
  const keys = JSON.parse(device.push_keys ?? '{}') as { p256dh: string; auth: string };
  return { endpoint: device.push_endpoint!, keys };
}

function isQuiet(device: DeviceRow, now: number, timeZone: string): boolean {
  return isQuietTime(
    { notify_days: JSON.parse(device.notify_days ?? '[1,2,3,4,5,6,7]') as number[], quiet_start: device.quiet_start, quiet_end: device.quiet_end },
    now,
    timeZone,
  );
}
