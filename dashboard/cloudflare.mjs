// Cloudflare D1 over its REST API, used only to update the dashboard's local copy (localdb.mjs). The token stays in
// this process. Settings come from the environment or dashboard/.env (KEY=value lines; the file is git-ignored):
//   CLOUDFLARE_API_TOKEN   Account > D1 > Read
//   CLOUDFLARE_ACCOUNT_ID
//   CLOUDFLARE_API_BASE    for tests only: another address that answers like the Cloudflare API
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = path.dirname(fileURLToPath(import.meta.url));
export const DB_NAME = 'wordopedia-events';

// A problem worth showing as it is (no stack trace).
export class Problem extends Error {}

// dashboard/.env: KEY=value per line; the environment wins.
export function loadEnv() {
  const file = path.join(DIR, '.env');
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
  }
}

// -> async (sql) => rows, against the remote database. Every call counts towards D1's daily rows-read allowance.
export function remoteD1() {
  const TOKEN = process.env.CLOUDFLARE_API_TOKEN;
  const ACCOUNT = process.env.CLOUDFLARE_ACCOUNT_ID;
  const API = process.env.CLOUDFLARE_API_BASE || 'https://api.cloudflare.com/client/v4';
  let dbId = null;
  async function cf(pathname, init) {
    if (!TOKEN || !ACCOUNT) throw new Problem('CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID are not set (environment or dashboard/.env).');
    let r;
    try {
      r = await fetch(`${API}/accounts/${ACCOUNT}${pathname}`,
        { ...init, headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' } });
    } catch (e) { throw new Problem('Cloudflare API not reachable: ' + e.message); }
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.success === false) {
      const msg = (j.errors || []).map(e => e.message).join('; ') || `HTTP ${r.status}`;
      throw new Problem(r.status === 401 || r.status === 403
        ? `Cloudflare refused the token (${msg}). It needs Account > D1 > Read for this account.` : `Cloudflare API: ${msg}`);
    }
    return j.result;
  }
  return async function query(sql) {
    if (!dbId) {
      const list = await cf(`/d1/database?name=${encodeURIComponent(DB_NAME)}`);
      const db = (list || []).find(d => d.name === DB_NAME);
      if (!db) throw new Problem(`No D1 database named ${DB_NAME} in this account.`);
      dbId = db.uuid;
    }
    const res = await cf(`/d1/database/${dbId}/query`, { method: 'POST', body: JSON.stringify({ sql }) });
    return (res && res[0] && res[0].results) || [];
  };
}
