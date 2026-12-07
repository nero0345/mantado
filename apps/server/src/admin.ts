// Entry point of mantado-admin (D-133). Opens the same database as the server, which may keep
// running: SQLite waits for the server's write lock (busy_timeout) instead of failing.
import fs from 'node:fs';
import { loadConfig } from './config.ts';
import { openDatabase } from './db/database.ts';
import { runAdmin } from './admin/commands.ts';

const config = loadConfig();
if (!fs.existsSync(config.dbPath)) {
  console.error(`Keine Datenbank unter ${config.dbPath}. Läuft der Befehl im Mantado-Container?`);
  process.exit(1);
}
const db = openDatabase(config.dbPath);
const code = await runAdmin(process.argv.slice(2), db, Date.now, { out: console.log, err: console.error });
db.close();
process.exit(code);
