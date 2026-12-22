// Account rescue from the command line (D-133), for when nobody can sign in as admin any more.
// Runs inside the container next to the server: docker exec mantado mantado-admin <command>
import { randomBytes } from 'node:crypto';
import { hashPassword } from '../auth/crypto.ts';
import { findUserByUsername, revokeAllDevices } from '../auth/service.ts';
import { clearTwoFactor } from '../auth/totp.ts';
import { transaction, type Db, type Row } from '../db/database.ts';

export interface AdminIo {
  out: (line: string) => void;
  err: (line: string) => void;
}

export const USAGE = [
  'Aufruf: mantado-admin <Befehl>',
  '',
  '  users                      alle Konten mit Rolle und Status',
  '  reset-password <name>      neues Zufallspasswort setzen, zweiten Faktor ausschalten, alle Geräte abmelden',
].join('\n');

/** A random password that is easy to type off a terminal: 16 characters, letters and digits. */
export function randomPassword(): string {
  const alphabet = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return [...randomBytes(16)].map((b) => alphabet[b % alphabet.length]).join('');
}

/** Runs one command and returns the exit code. */
export async function runAdmin(args: string[], db: Db, now: () => number, io: AdminIo): Promise<number> {
  const [command, ...rest] = args;
  if (command === 'users' && rest.length === 0) {
    const rows = db
      .prepare('SELECT username, display_name, role, disabled_at FROM users ORDER BY username COLLATE NOCASE')
      .all() as Row[];
    if (rows.length === 0) io.out('Noch keine Konten.');
    for (const r of rows) {
      const status = r.disabled_at ? ', deaktiviert' : '';
      io.out(`${String(r.username)} (${String(r.display_name)}) ${String(r.role)}${status}`);
    }
    return 0;
  }
  if (command === 'reset-password' && rest.length === 1) {
    const user = findUserByUsername(db, rest[0]!);
    if (!user) {
      io.err(`Kein Konto mit dem Namen „${rest[0]}“. Alle Konten zeigt: mantado-admin users`);
      return 1;
    }
    const password = randomPassword();
    const hash = await hashPassword(password);
    transaction(db, () => {
      db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hash, user.id);
      clearTwoFactor(db, user.id);
      revokeAllDevices(db, user.id, now);
    });
    io.out(`Neues Passwort für ${user.username}: ${password}`);
    io.out('Alle Geräte dieses Kontos sind abgemeldet. Nach dem Anmelden unter Einstellungen ein eigenes Passwort setzen.');
    return 0;
  }
  io.err(USAGE);
  return 2;
}
