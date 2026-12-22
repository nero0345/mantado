import os from 'node:os';
import path from 'node:path';
import { DESKTOP_ORIGINS, parseOrigins } from './cors.ts';
import { WEBPUSH_HOSTS } from './notify/push.ts';

export interface Config {
  port: number;
  host: string;
  dataDir: string;
  /** ':memory:' for tests. */
  dbPath: string;
  webDir: string | null;
  logLevel: string;
  /**
   * Which peers may set X-Forwarded-For: false (none), true (every hop, only for tests and
   * special setups) or a list of addresses, CIDR ranges or the names loopback, linklocal, uniquelocal.
   */
  trustProxy: boolean | string[];
  publicUrl: string | null;
  admin: { username: string; password: string; displayName: string } | null;
  /** Uploaded files and their previews. */
  attachmentsDir: string;
  /** Profile photos (D-167). */
  avatarsDir: string;
  /** App releases offered for download (D-125): apps/android/ holds the APK and its output-metadata.json. */
  appsDir: string;
  /**
   * owner/name of the GitHub repository whose published releases the server installs as Android
   * app update (D-134). null = off, the admin publishes the APK by hand.
   */
  appUpdateRepo: string | null;
  maxAttachmentMb: number;
  /** Total size of all attachments in bytes. 0 = unlimited. */
  attachmentStorageBytes: number;
  tombstoneRetentionDays: number;
  /** Admins are warned when the last backup is older (D-191). 0 = never. */
  backupWarnDays: number;
  /** Changes stamped further in the future are re-stamped with server time. */
  maxClockDriftMs: number;
  loginRateLimitPerMinute: number;
  /** Household time zone (IANA). Reminder times and "tomorrow" are computed in it. */
  timezone: string;
  /** Web Push keys. null = generated on first start and stored in the database. */
  vapid: { publicKey: string; privateKey: string } | null;
  /** Contact for push services (mailto: or https: URL). */
  vapidSubject: string;
  /** Origins allowed to call the API from another origin (desktop app, D-086). */
  corsOrigins: string[];
  /** Hosts Web Push subscriptions may point at (D-131): the browsers' services plus WEBPUSH_EXTRA_HOSTS. */
  pushHosts: string[];
}

function timezone(value: string | undefined): string {
  const tz = value?.trim() || 'Europe/Berlin';
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz });
  } catch {
    throw new Error(`Invalid time zone in TZ: ${tz}`);
  }
  return tz;
}

function int(value: string | undefined, fallback: number): number {
  if (value === undefined || value === '') return fallback;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 0) throw new Error(`Invalid integer in environment: ${value}`);
  return n;
}

/** Non-negative decimal number, e.g. "2.5". */
function decimal(value: string | undefined, fallback: number): number {
  if (value === undefined || value.trim() === '') return fallback;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) throw new Error(`Invalid number in environment: ${value}`);
  return n;
}

/** Proxies in the same host, Docker network or home network (D-129). */
export const PRIVATE_PROXIES = ['loopback', 'linklocal', 'uniquelocal'];

/**
 * TRUST_PROXY (D-129): "true" (default) trusts only proxies on private addresses, so a client on the
 * internet cannot pick its own IP via X-Forwarded-For. "all" trusts every hop (old behaviour),
 * "false" none; anything else is a comma-separated list of proxy addresses or CIDR ranges.
 */
export function trustProxy(value: string | undefined): boolean | string[] {
  const v = value?.trim().toLowerCase() ?? '';
  if (v === '' || ['1', 'true', 'yes', 'on'].includes(v)) return PRIVATE_PROXIES;
  if (['0', 'false', 'no', 'off'].includes(v)) return false;
  if (v === 'all') return true;
  const list = value!.split(',').map((s) => s.trim()).filter(Boolean);
  if (list.some((s) => /^\d+$/.test(s))) throw new Error('TRUST_PROXY: hop counts are not supported, list the proxy addresses');
  return list;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const dataDir = path.resolve(env.DATA_DIR ?? './data');
  const adminUser = env.ADMIN_USERNAME?.trim();
  const adminPassword = env.ADMIN_PASSWORD;
  if (adminUser && !adminPassword) throw new Error('ADMIN_USERNAME is set but ADMIN_PASSWORD is missing');
  return {
    port: int(env.PORT, 3000),
    host: env.HOST ?? '0.0.0.0',
    dataDir,
    dbPath: path.join(dataDir, 'family-tasks.db'),
    webDir: env.WEB_DIR === '' ? null : path.resolve(env.WEB_DIR ?? '../web/dist'),
    logLevel: env.LOG_LEVEL ?? 'info',
    trustProxy: trustProxy(env.TRUST_PROXY),
    publicUrl: env.PUBLIC_URL || null,
    admin:
      adminUser && adminPassword
        ? { username: adminUser, password: adminPassword, displayName: env.ADMIN_DISPLAY_NAME || adminUser }
        : null,
    attachmentsDir: path.join(dataDir, 'attachments'),
    avatarsDir: path.join(dataDir, 'avatars'),
    appsDir: path.join(dataDir, 'apps'),
    appUpdateRepo: appUpdateRepo(env.APP_UPDATE_REPO),
    maxAttachmentMb: int(env.MAX_ATTACHMENT_MB, 25),
    attachmentStorageBytes: Math.round(decimal(env.ATTACHMENT_STORAGE_GB, 10) * 1024 ** 3),
    tombstoneRetentionDays: int(env.TOMBSTONE_RETENTION_DAYS, 30),
    backupWarnDays: int(env.BACKUP_WARN_DAYS, 3),
    maxClockDriftMs: int(env.MAX_CLOCK_DRIFT_SECONDS, 600) * 1000,
    loginRateLimitPerMinute: int(env.LOGIN_RATE_LIMIT_PER_MINUTE, 10),
    timezone: timezone(env.TZ),
    vapid:
      env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY
        ? { publicKey: env.VAPID_PUBLIC_KEY, privateKey: env.VAPID_PRIVATE_KEY }
        : null,
    vapidSubject: env.VAPID_SUBJECT || (env.PUBLIC_URL?.startsWith('https://') ? env.PUBLIC_URL : 'mailto:mantado@localhost'),
    corsOrigins: parseOrigins(env.CORS_ORIGINS),
    pushHosts: [...WEBPUSH_HOSTS, ...list(env.WEBPUSH_EXTRA_HOSTS)],
  };
}

export const DEFAULT_APP_UPDATE_REPO = 'nero0345/mantado';

function appUpdateRepo(value: string | undefined): string | null {
  if (value === undefined) return DEFAULT_APP_UPDATE_REPO;
  const repo = value.trim();
  if (!repo) return null;
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo)) throw new Error(`APP_UPDATE_REPO must look like owner/name, not ${repo}`);
  return repo;
}

function list(value: string | undefined): string[] {
  return (value ?? '').split(',').map((v) => v.trim()).filter(Boolean);
}

export function testConfig(overrides: Partial<Config> = {}): Config {
  return {
    port: 0,
    host: '127.0.0.1',
    dataDir: ':memory:',
    dbPath: ':memory:',
    webDir: null,
    logLevel: 'silent',
    trustProxy: false,
    publicUrl: null,
    admin: null,
    // Each test server gets its own directory; TestServer.close removes it.
    attachmentsDir: path.join(os.tmpdir(), `mantado-test-${process.pid}-${Math.random().toString(36).slice(2)}`),
    avatarsDir: path.join(os.tmpdir(), `mantado-test-avatars-${process.pid}-${Math.random().toString(36).slice(2)}`),
    appsDir: path.join(os.tmpdir(), `mantado-test-apps-${process.pid}-${Math.random().toString(36).slice(2)}`),
    appUpdateRepo: null,
    maxAttachmentMb: 25,
    attachmentStorageBytes: 0,
    tombstoneRetentionDays: 30,
    backupWarnDays: 3,
    maxClockDriftMs: 600_000,
    loginRateLimitPerMinute: 1000,
    timezone: 'Europe/Berlin',
    vapid: null,
    vapidSubject: 'mailto:test@localhost',
    corsOrigins: DESKTOP_ORIGINS,
    // The fake push service of the tests (test/helpers.ts).
    pushHosts: [...WEBPUSH_HOSTS, 'push.example'],
    ...overrides,
  };
}
