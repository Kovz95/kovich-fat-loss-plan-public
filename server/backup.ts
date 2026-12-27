// Automatic SQLite backups.
//
// Takes a consistent online snapshot of data.db (better-sqlite3's backup API,
// safe while the app is writing) shortly after start-up and then every 24 h,
// into ./backups next to data.db. Keeps the newest BACKUP_KEEP (default 14).
// Override the folder with BACKUP_DIR.

import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import type Database from "better-sqlite3";

const DAY_MS = 24 * 60 * 60 * 1000;

function stamp(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

export async function backupNow(db: Database.Database, dir: string, keep: number): Promise<string> {
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `data-${stamp()}.db`);
  await db.backup(file);
  const old = fs.readdirSync(dir)
    .filter(f => /^data-\d{8}-\d{6}\.db$/.test(f))
    .sort()
    .reverse()
    .slice(keep);
  for (const f of old) fs.rmSync(path.join(dir, f), { force: true });
  return file;
}

/** Write a one-off snapshot to a temp file (for the download endpoint). Caller deletes it. */
export async function snapshotToTemp(db: Database.Database): Promise<string> {
  const file = path.join(os.tmpdir(), `kfl-export-${process.pid}-${Date.now()}.db`);
  await db.backup(file);
  return file;
}

export function scheduleBackups(db: Database.Database) {
  if (process.env.BACKUPS === "off") return;
  const dir = path.resolve(process.env.BACKUP_DIR ?? "backups");
  const keep = Math.max(1, parseInt(process.env.BACKUP_KEEP ?? "14", 10) || 14);
  const run = () =>
    backupNow(db, dir, keep)
      .then(f => console.log(`[backup] wrote ${f}`))
      .catch(e => console.error("[backup] failed:", e));
  // First snapshot a minute after start (keeps restarts snappy), then daily.
  setTimeout(run, 60_000).unref();
  setInterval(run, DAY_MS).unref();
}
