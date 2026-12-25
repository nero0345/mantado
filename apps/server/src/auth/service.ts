import { isLang } from '@family-tasks/shared';
import { uuid, type Device, type Platform, type PushKind, type Role } from '@family-tasks/shared';
import { nextSeq, transaction, type Db, type Row } from '../db/database.ts';
import { userFromRow, type UserRow } from '../domain/records.ts';
import { conflict } from '../errors.ts';
import { generateToken, hashPassword, sha256 } from './crypto.ts';

export interface DeviceRow {
  id: string;
  user_id: string;
  name: string;
  platform: Platform;
  notifications_enabled: number;
  push_kind: PushKind | null;
  push_endpoint: string | null;
  push_keys: string | null;
  quiet_start: string | null;
  quiet_end: string | null;
  notify_days: string;
  language: string;
  /** 1 = access key for another program (D-192). */
  api_key: number;
  /** 1 = this access key may only read. */
  key_read_only: number;
  created_at: string;
  last_seen_at: string | null;
  revoked_at: string | null;
}

export function deviceToWire(d: DeviceRow, currentDeviceId: string | null): Device {
  return {
    id: d.id,
    user_id: d.user_id,
    name: d.name,
    platform: d.platform,
    notifications_enabled: Number(d.notifications_enabled) === 1,
    push_kind: d.push_kind ?? null,
    quiet_start: d.quiet_start ?? null,
    quiet_end: d.quiet_end ?? null,
    notify_days: JSON.parse(d.notify_days ?? '[1,2,3,4,5,6,7]') as number[],
    language: isLang(d.language) ? d.language : 'de',
    created_at: d.created_at,
    last_seen_at: d.last_seen_at,
    revoked_at: d.revoked_at,
    current: d.id === currentDeviceId,
  };
}

export function countUsers(db: Db): number {
  return Number((db.prepare('SELECT COUNT(*) AS c FROM users').get() as { c: number }).c);
}

export function findUserByUsername(db: Db, username: string): UserRow | null {
  const r = db.prepare('SELECT * FROM users WHERE username = ? COLLATE NOCASE').get(username) as Row | undefined;
  return r ? userFromRow(r) : null;
}

export function findUser(db: Db, id: string): UserRow | null {
  const r = db.prepare('SELECT * FROM users WHERE id = ?').get(id) as Row | undefined;
  return r ? userFromRow(r) : null;
}

/** Creates a user. The very first user always becomes admin. */
export async function createUser(
  db: Db,
  input: { username: string; display_name: string; password: string; role?: Role },
  now: () => number,
): Promise<UserRow> {
  const passwordHash = await hashPassword(input.password);
  return transaction(db, () => insertUser(db, input, passwordHash, now));
}

/** The part of [createUser] after hashing, to be run inside a transaction together with other changes. */
export function insertUser(
  db: Db,
  input: { username: string; display_name: string; role?: Role },
  passwordHash: string,
  now: () => number,
): UserRow {
  if (findUserByUsername(db, input.username)) throw conflict('username already taken');
  const role: Role = countUsers(db) === 0 ? 'admin' : (input.role ?? 'user');
  const id = uuid();
  db.prepare(
    `INSERT INTO users (id, username, display_name, password_hash, role, default_lead_min, allday_reminder_time,
                        allday_reminder_days, created_at, seq)
     VALUES (?, ?, ?, ?, ?, 15, '12:00', 1, ?, ?)`,
  ).run(id, input.username, input.display_name, passwordHash, role, new Date(now()).toISOString(), nextSeq(db));
  return findUser(db, id)!;
}

export function createDevice(
  db: Db,
  userId: string,
  name: string,
  platform: Platform,
  now: () => number,
): { device: DeviceRow; token: string } {
  const token = generateToken('mtd');
  const id = uuid();
  const nowIso = new Date(now()).toISOString();
  db.prepare(
    `INSERT INTO devices (id, user_id, name, platform, token_hash, created_at, last_seen_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(id, userId, name, platform, sha256(token), nowIso, nowIso);
  return { device: getDevice(db, id)!, token };
}

export function getDevice(db: Db, id: string): DeviceRow | null {
  return (db.prepare('SELECT * FROM devices WHERE id = ?').get(id) as DeviceRow | undefined) ?? null;
}

export function rotateDeviceToken(db: Db, deviceId: string): string {
  const token = generateToken('mtd');
  db.prepare('UPDATE devices SET token_hash = ? WHERE id = ?').run(sha256(token), deviceId);
  return token;
}

export function revokeDevice(db: Db, deviceId: string, now: () => number): void {
  db.prepare('UPDATE devices SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL').run(
    new Date(now()).toISOString(),
    deviceId,
  );
}

export function revokeAllDevices(db: Db, userId: string, now: () => number, exceptDeviceId?: string): void {
  db.prepare('UPDATE devices SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL AND id IS NOT ?').run(
    new Date(now()).toISOString(),
    userId,
    exceptDeviceId ?? null,
  );
}

const LAST_SEEN_RESOLUTION_MS = 5 * 60_000;

/** Resolves a bearer token to an active user and device. */
export function authenticateToken(db: Db, token: string, now: () => number): { user: UserRow; device: DeviceRow } | null {
  const device = db.prepare('SELECT * FROM devices WHERE token_hash = ?').get(sha256(token)) as DeviceRow | undefined;
  if (!device || device.revoked_at) return null;
  const user = findUser(db, device.user_id);
  if (!user || user.disabled_at) return null;
  const t = now();
  if (!device.last_seen_at || t - Date.parse(device.last_seen_at) > LAST_SEEN_RESOLUTION_MS) {
    const iso = new Date(t).toISOString();
    db.prepare('UPDATE devices SET last_seen_at = ? WHERE id = ?').run(iso, device.id);
    device.last_seen_at = iso;
  }
  return { user, device };
}

/** Bumps the user's seq so all clients receive the changed public profile. */
export function touchUser(db: Db, userId: string): void {
  db.prepare('UPDATE users SET seq = ? WHERE id = ?').run(nextSeq(db), userId);
}
