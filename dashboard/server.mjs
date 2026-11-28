// Local usage dashboard (docs/tracking.md): serves dashboard/index.html on http://127.0.0.1:8788 and answers the
// /api/ routes with the report queries, run against a local copy of the events database (localdb.mjs).
//
//   npm run dashboard          the local copy, updated from Cloudflare D1 at start and by the page's Refresh button
//                              (only new events are downloaded); needs CLOUDFLARE_API_TOKEN (Account > D1 > Read) and
//                              CLOUDFLARE_ACCOUNT_ID, from the environment or dashboard/.env (git-ignored)
//   npm run dashboard:sync     update the local copy without the page
//   npm run dashboard:local    the local database of `wrangler dev` in worker/ (development)
//
// Report queries scan the whole events table, many times per page: run against D1 they used up its daily rows-read
// allowance, so they never run there. The token stays in this process: the browser only ever talks to 127.0.0.1.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseFilter, reportQueries, deviceQueries, activityQueries, sessionsQueries, sessionQueries } from './queries.mjs';
import { loadEnv, remoteD1, Problem, DB_NAME } from './cloudflare.mjs';
import { openLocal } from './localdb.mjs';
// Achievement names and symbols from the app's catalogue (pure module, no browser needed).
import { BY_ID } from '../src/lib/ach.js';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const LOCAL = process.argv.includes('--local');
const PORT = +(process.argv.find(a => a.startsWith('--port='))?.slice(7) || 8788);
loadEnv();

// ----- sources -----
// Default: the local copy, and the outcome of the last update from D1 (shown on the page).
const copy = LOCAL ? null : openLocal();
const remote = LOCAL ? null : remoteD1();
let lastSync = { at: copy ? copy.syncedAt() : null, error: null, added: 0 };
async function syncCopy() {
  try {
    const r = await copy.sync(remote);
    lastSync = { at: copy.syncedAt(), error: null, added: r.added };
    console.log(`Local copy updated: ${r.added} new events, ${r.removed} removed by retention (${r.ms} ms).`);
  } catch (e) {
    lastSync = { ...lastSync, error: e instanceof Problem ? e.message : 'Unexpected error: ' + e.message };
    if (!(e instanceof Problem)) console.error(e);
    console.log('Local copy not updated: ' + lastSync.error);
  }
  return lastSync;
}
// `wrangler dev` database (development): one wrangler run per query.
function wranglerQuery(sql) {
  return new Promise((resolve, reject) => {
    execFile('npx', ['wrangler', 'd1', 'execute', DB_NAME, '--local', '--json', '--command', sql],
      { cwd: path.join(DIR, '..', 'worker'), maxBuffer: 32 << 20 }, (err, stdout, stderr) => {
        if (err) return reject(new Problem('wrangler d1 execute --local failed: ' + (stderr || err.message).slice(0, 300)));
        try { resolve(JSON.parse(stdout)[0].results || []); } catch (e) { reject(new Problem('Unexpected wrangler output')); }
      });
  });
}

// API routes: each builds a set of named SELECT queries from the request (null = invalid request).
const ROUTES = {
  '/api/report': q => reportQueries(parseFilter({ ...q, dev: '' })),
  '/api/devices': q => deviceQueries(parseFilter(q)),
  '/api/activity': q => activityQueries(parseFilter(q)),
  '/api/sessions': q => sessionsQueries(parseFilter(q), q.dev),
  '/api/session': q => sessionQueries(q.id),
};

async function run(route, query) {
  if (route === '/api/sync') {
    if (LOCAL) return { sync: { at: Date.now(), error: null, added: 0 } };
    return { sync: await syncCopy() };
  }
  const f = parseFilter(query);
  const qs = ROUTES[route](query);
  if (!qs) throw new Problem('Invalid request.');
  const out = { filter: f, source: LOCAL ? 'local' : 'copy', at: Date.now(), sync: lastSync };
  const names = Object.keys(qs);
  if (LOCAL) { for (const k of names) out[k] = await wranglerQuery(qs[k]); } // one SQLite file: one query at a time
  else for (const k of names) out[k] = copy.all(qs[k]);
  if (out.tiles) out.tiles = out.tiles[0] || {};
  if (out.freshness) out.freshness = out.freshness[0] || {};
  if (out.end) out.end = out.end[0] || null;
  const named = a => ({ ...a, name: (BY_ID[a.item] || {}).name || a.item, emoji: (BY_ID[a.item] || {}).emoji || '' });
  if (out.awards) out.awards = out.awards.map(named);
  if (out.earned) out.earned = out.earned.map(named);
  return out;
}

// ----- HTTP -----
const send = (res, status, type, body) => {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(body);
};
const server = http.createServer(async (req, res) => {
  // Only this machine, by name: a web page elsewhere cannot reach the API through DNS tricks.
  const host = (req.headers.host || '').replace(/:\d+$/, '');
  if (host !== '127.0.0.1' && host !== 'localhost') return send(res, 403, 'text/plain', 'forbidden');
  let url;
  try { url = new URL(req.url, 'http://127.0.0.1'); } catch (e) { return send(res, 400, 'text/plain', 'bad request'); }
  if (req.method !== 'GET') return send(res, 405, 'text/plain', 'method not allowed');
  if (url.pathname === '/' || url.pathname === '/index.html') {
    return send(res, 200, 'text/html; charset=utf-8', fs.readFileSync(path.join(DIR, 'index.html')));
  }
  if (ROUTES[url.pathname] || url.pathname === '/api/sync') {
    // Only the dashboard page: another web page can make the browser send a request here (and spend the database's
    // daily read allowance) but cannot add this header without a CORS approval, which this server never gives.
    if (req.headers['x-dashboard'] !== '1' || req.headers['sec-fetch-site'] === 'cross-site') return send(res, 403, 'text/plain', 'forbidden');
    try {
      return send(res, 200, 'application/json', JSON.stringify(await run(url.pathname, Object.fromEntries(url.searchParams))));
    } catch (e) {
      const msg = e instanceof Problem ? e.message : 'Unexpected error: ' + e.message;
      if (!(e instanceof Problem)) console.error(e);
      return send(res, 502, 'application/json', JSON.stringify({ error: msg }));
    }
  }
  send(res, 404, 'text/plain', 'not found');
});
server.listen(PORT, '127.0.0.1', () => {
  console.log(`Wordopedia dashboard (${LOCAL ? 'local wrangler database' : 'local copy of Cloudflare D1'}): http://127.0.0.1:${PORT}/`);
  if (!LOCAL) syncCopy();
});
