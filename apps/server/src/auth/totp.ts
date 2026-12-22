// Second factor at sign-in (D-193): six-digit codes of an authenticator app (RFC 6238 with SHA-1,
// 30 seconds, the settings every app understands) and one-time recovery codes.
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { transaction, type Db, type Row } from '../db/database.ts';
import { HttpError } from '../errors.ts';
import { sha256 } from './crypto.ts';

const STEP_MS = 30_000;
const DIGITS = 6;
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const RECOVERY_CODES = 10;

export function base32(data: Buffer): string {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of data) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
    value &= (1 << bits) - 1;
  }
  return bits > 0 ? out + ALPHABET[(value << (5 - bits)) & 31] : out;
}

export function fromBase32(text: string): Buffer {
  const out: number[] = [];
  let bits = 0;
  let value = 0;
  for (const c of text) {
    value = (value << 5) | ALPHABET.indexOf(c);
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
    value &= (1 << bits) - 1;
  }
  return Buffer.from(out);
}

export function totpCode(secret: string, step: number): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const mac = createHmac('sha1', fromBase32(secret)).update(counter).digest();
  const offset = mac[mac.length - 1]! & 15;
  return String((mac.readUInt32BE(offset) & 0x7fffffff) % 10 ** DIGITS).padStart(DIGITS, '0');
}

export const currentStep = (now: number): number => Math.floor(now / STEP_MS);

/** The time step a code belongs to (one step of clock drift either way), or null. Steps up to `after` are used up. */
export function matchingStep(secret: string, code: string, now: number, after = -1): number | null {
  if (!/^\d{6}$/.test(code)) return null;
  const at = currentStep(now);
  for (const step of [at, at - 1, at + 1]) {
    if (step > after && timingSafeEqual(Buffer.from(totpCode(secret, step)), Buffer.from(code))) return step;
  }
  return null;
}

interface Factor {
  secret: string | null;
  pending: string | null;
  lastStep: number;
  recovery: string[];
}

function load(db: Db, userId: string): Factor {
  const r = db.prepare('SELECT totp_secret, totp_pending, totp_last_step, totp_recovery FROM users WHERE id = ?').get(userId) as Row;
  return {
    secret: r.totp_secret === null ? null : String(r.totp_secret),
    pending: r.totp_pending === null ? null : String(r.totp_pending),
    lastStep: Number(r.totp_last_step),
    recovery: JSON.parse(String(r.totp_recovery)) as string[],
  };
}

export function twoFactorStatus(db: Db, userId: string): { enabled: boolean; recovery_codes_left: number } {
  const f = load(db, userId);
  return { enabled: f.secret !== null, recovery_codes_left: f.secret === null ? 0 : f.recovery.length };
}

/** A new secret that only counts once a code from it was entered (enableTwoFactor). */
export function beginTwoFactor(db: Db, userId: string, account: string): { secret: string; otpauth_url: string } {
  if (load(db, userId).secret !== null) throw new HttpError(409, 'conflict', 'two-factor sign-in is already on');
  const secret = base32(randomBytes(20));
  db.prepare('UPDATE users SET totp_pending = ? WHERE id = ?').run(secret, userId);
  const label = encodeURIComponent(`Mantado:${account}`);
  return { secret, otpauth_url: `otpauth://totp/${label}?secret=${secret}&issuer=Mantado` };
}

const normalizeRecovery = (code: string) => code.toLowerCase().replace(/[^a-z0-9]/g, '');

/** Turns it on and returns the recovery codes, which are shown only this once. null = wrong code. */
export function enableTwoFactor(db: Db, userId: string, code: string, now: number): string[] | null {
  const { pending } = load(db, userId);
  if (pending === null) throw new HttpError(409, 'conflict', 'start the setup first');
  const step = matchingStep(pending, code, now);
  if (step === null) return null;
  const codes = Array.from({ length: RECOVERY_CODES }, () => {
    const raw = base32(randomBytes(7)).toLowerCase().slice(0, 10);
    return `${raw.slice(0, 5)}-${raw.slice(5)}`;
  });
  db.prepare('UPDATE users SET totp_secret = totp_pending, totp_pending = NULL, totp_last_step = ?, totp_recovery = ? WHERE id = ?').run(
    step,
    JSON.stringify(codes.map((c) => sha256(normalizeRecovery(c)))),
    userId,
  );
  return codes;
}

export function clearTwoFactor(db: Db, userId: string): void {
  db.prepare("UPDATE users SET totp_secret = NULL, totp_pending = NULL, totp_last_step = -1, totp_recovery = '[]' WHERE id = ?").run(userId);
}

/** Checks a code of the app or a recovery code and uses it up, so neither works twice. */
export function useSecondFactor(db: Db, userId: string, code: string, now: number): boolean {
  return transaction(db, () => {
    const f = load(db, userId);
    if (f.secret === null) return true;
    const step = matchingStep(f.secret, code.replace(/\s/g, ''), now, f.lastStep);
    if (step !== null) {
      db.prepare('UPDATE users SET totp_last_step = ? WHERE id = ?').run(step, userId);
      return true;
    }
    const hash = sha256(normalizeRecovery(code));
    if (!f.recovery.includes(hash)) return false;
    db.prepare('UPDATE users SET totp_recovery = ? WHERE id = ?').run(JSON.stringify(f.recovery.filter((h) => h !== hash)), userId);
    return true;
  });
}

const MAX_FAILURES = 10;
const LOCK_MS = 15 * 60_000;
const MAX_LOCK_MS = 24 * 60 * 60_000;

/**
 * Limits guesses per account, on top of the limit per address: ten wrong codes, then a lock of 15
 * minutes that doubles with every further wrong code, up to a day. Otherwise someone patient could
 * guess for months. Only someone who already knows the password gets here, so a stranger cannot lock
 * anybody out; a new password lifts the lock.
 */
export class FactorLimiter {
  private readonly failures = new Map<string, { count: number; until: number }>();

  check(userId: string, now: number): void {
    const f = this.failures.get(userId);
    if (f && f.count >= MAX_FAILURES && f.until > now) throw new HttpError(429, 'rate_limited', 'too many wrong codes, try again later');
  }

  failed(userId: string, now: number): void {
    const before = this.failures.get(userId);
    // Forgotten after a quiet day (counted from the end of the lock).
    const count = before && now - before.until < MAX_LOCK_MS ? before.count + 1 : 1;
    const lock = Math.min(LOCK_MS * 2 ** Math.max(0, count - MAX_FAILURES), MAX_LOCK_MS);
    this.failures.set(userId, { count, until: now + lock });
  }

  passed(userId: string): void {
    this.failures.delete(userId);
  }
}
