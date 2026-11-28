// Updates the dashboard's local copy (dashboard/data/events.db) from Cloudflare D1, downloading only new events.
//   npm run dashboard:sync             new events since the last sync
//   npm run dashboard:sync -- --full   everything again (after a migration that rewrote stored rows in D1)
import { loadEnv, remoteD1, Problem } from './cloudflare.mjs';
import { openLocal, DEFAULT_FILE } from './localdb.mjs';

loadEnv();
const db = openLocal();
try {
  const r = await db.sync(remoteD1(), { full: process.argv.includes('--full') });
  const total = db.all('SELECT COUNT(*) AS n FROM events')[0].n;
  console.log(`${DEFAULT_FILE}: ${r.added} new events, ${r.removed} removed by retention, ${total} in all (${r.ms} ms).`);
} catch (e) {
  console.error(e instanceof Problem ? e.message : e);
  process.exitCode = 1;
} finally { db.close(); }
