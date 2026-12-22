// When the last backup ran (D-191). deploy/backup.sh leaves last-backup.json in the data volume
// after every archive; the server only reads it. Without the file nothing is known: the settings
// say so, but nobody is warned, because backups may be made another way.
import fs from 'node:fs';
import path from 'node:path';
import type { BackupStatus } from '@family-tasks/shared';

const DAY_MS = 86_400_000;

/** SCRIPT_VERSION of the deploy/backup.sh that belongs to this server (D-197). */
export const BACKUP_SCRIPT_VERSION = 1;

export function readBackupStatus(dataDir: string, warnAfterDays: number, now: number, scriptVersion = BACKUP_SCRIPT_VERSION): BackupStatus {
  const none: BackupStatus = { last_at: null, size_bytes: null, warn_after_days: warnAfterDays, overdue: false, script_outdated: false };
  let raw: { at?: unknown; size_bytes?: unknown; script_version?: unknown } | null;
  try {
    raw = JSON.parse(fs.readFileSync(path.join(dataDir, 'last-backup.json'), 'utf8')) as typeof raw;
  } catch {
    return none;
  }
  const at = typeof raw?.at === 'string' ? Date.parse(raw.at) : NaN;
  if (!Number.isFinite(at)) return none;
  return {
    ...none,
    last_at: new Date(at).toISOString(),
    size_bytes: Number.isInteger(raw?.size_bytes) ? (raw!.size_bytes as number) : null,
    overdue: warnAfterDays > 0 && now - at > warnAfterDays * DAY_MS,
    // The first script that wrote this file did not name its version yet.
    script_outdated: (Number.isInteger(raw?.script_version) ? (raw!.script_version as number) : 1) < scriptVersion,
  };
}
