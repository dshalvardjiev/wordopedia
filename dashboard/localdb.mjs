// The dashboard's local copy of the events database (docs/tracking.md, section "Dashboard"): a SQLite file with the
// same tables and views as D1, built from worker/migrations/, so the report queries run here and cost D1 nothing.
// sync() downloads only what changed:
//   events          rows received since the last sync (the rx index keeps D1's rows read to those rows)
//   word_summary    whole table, only after the monthly job moved old events into it (the oldest rx changed)
//   blocked_devices whole table (a few rows)
// and deletes local events the monthly job deleted. A migration that rewrites stored rows runs on the copy too, when
// it is applied here; `--full` (sync.mjs) downloads everything again.
// The file holds raw usage events: it lives in dashboard/data/ (git-ignored) and must never be committed.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { Problem } from './cloudflare.mjs';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const MIGRATIONS = path.join(DIR, '..', 'worker', 'migrations');
export const DEFAULT_FILE = process.env.DASHBOARD_DB || path.join(DIR, 'data', 'events.db'); // DASHBOARD_DB: tests
const PAGE = 2000; // events per request; more than a batch's events (200), so one receive time never fills a page

export function openLocal(file = DEFAULT_FILE) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL');
  db.exec('CREATE TABLE IF NOT EXISTS _migrations (name TEXT PRIMARY KEY, at INTEGER)');
  db.exec('CREATE TABLE IF NOT EXISTS _sync (k TEXT PRIMARY KEY, v)');
  const done = new Set(db.prepare('SELECT name FROM _migrations').all().map(r => r.name));
  for (const name of fs.readdirSync(MIGRATIONS).filter(f => f.endsWith('.sql')).sort()) {
    if (done.has(name)) continue;
    tx(db, () => {
      db.exec(fs.readFileSync(path.join(MIGRATIONS, name), 'utf8'));
      db.prepare('INSERT INTO _migrations (name, at) VALUES (?, ?)').run(name, Date.now());
    });
  }
  const get = k => { const r = db.prepare('SELECT v FROM _sync WHERE k = ?').get(k); return r ? r.v : null; };
  const set = (k, v) => db.prepare('INSERT INTO _sync (k, v) VALUES (?, ?) ON CONFLICT (k) DO UPDATE SET v = excluded.v').run(k, v);
  let running = null; // one sync at a time

  return {
    all: sql => db.prepare(sql).all(),
    syncedAt: () => get('synced_at'),
    // remote: async (sql) => rows. Returns { added, removed, ms }.
    sync(remote, { full = false } = {}) {
      if (!running) running = sync(db, remote, get, set, full).finally(() => { running = null; });
      return running;
    },
    close: () => db.close(),
  };
}

function tx(db, fn) {
  db.exec('BEGIN');
  try { fn(); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; }
}
const columns = (db, table) => db.prepare(`SELECT name FROM pragma_table_info('${table}')`).all().map(r => r.name);
// Inserts remote rows, keeping the columns the local table has (a newer remote column waits for its migration here).
function put(db, table, rows) {
  if (!rows.length) return;
  const cols = columns(db, table).filter(c => c in rows[0]);
  const st = db.prepare(`INSERT OR REPLACE INTO ${table} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`);
  for (const r of rows) st.run(...cols.map(c => r[c] ?? null));
}

async function sync(db, remote, get, set, full) {
  const t0 = Date.now();
  if (full) tx(db, () => { db.exec('DELETE FROM events; DELETE FROM word_summary; DELETE FROM blocked_devices; DELETE FROM _sync'); });
  // Events received since the last sync. ">=" re-reads the last receive time, in case another batch arrived in the
  // same millisecond after the previous sync; the event id keeps them single.
  const total = () => db.prepare('SELECT COUNT(*) AS n FROM events').get().n;
  const before = total();
  let since = get('last_rx') ?? 0;
  for (;;) {
    const rows = await remote(`SELECT * FROM events WHERE rx >= ${Number(since)} ORDER BY rx LIMIT ${PAGE}`);
    tx(db, () => put(db, 'events', rows));
    if (!rows.length) break;
    const last = rows[rows.length - 1].rx;
    if (rows.length < PAGE) { since = last; break; }
    if (last === since) throw new Problem(`More than ${PAGE} events share one receive time; run a full sync.`);
    since = last;
    set('last_rx', since); // a later failure resumes from here
  }
  set('last_rx', since);
  const added = total() - before;
  // The monthly job moved events older than 12 months into word_summary and deleted them: same here.
  const [{ min_rx: minRx = null } = {}] = await remote('SELECT MIN(rx) AS min_rx FROM events');
  let removed = 0;
  if (full || get('min_rx') === null || minRx !== get('min_rx')) {
    const summary = await remote('SELECT * FROM word_summary');
    tx(db, () => {
      db.exec('DELETE FROM word_summary');
      put(db, 'word_summary', summary);
      if (minRx !== null) removed = Number(db.prepare('DELETE FROM events WHERE rx < ?').run(minRx).changes);
    });
    if (minRx !== null) set('min_rx', minRx);
  }
  const blocked = await remote('SELECT * FROM blocked_devices');
  tx(db, () => { db.exec('DELETE FROM blocked_devices'); put(db, 'blocked_devices', blocked); });
  set('synced_at', Date.now());
  return { added, removed, ms: Date.now() - t0 };
}
