// Profiles server: learners' saved data and the weekly scoreboard (docs/profiles.md). node:http + node:sqlite, no
// dependencies. Run: PORT=3510 DB=/path/profiles.db [ORIGIN=https://…] [TZ=Europe/Sofia] node profiles/server.mjs
// Listens on 127.0.0.1 only; no authentication, meant for a home network behind a reverse proxy.
import http from 'node:http';
import { randomBytes } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { EMOJI, profileName, nameKey, cleanLearner, learnerOf, mergeLearner, summarize } from '../src/lib/learner.js';

const BODY_MAX = 1024 * 1024;
// A stored copy is merged with every save, so it can outgrow what one request may carry; capped below BODY_MAX so a
// device can always send the whole copy back.
const STORED_MAX = 900 * 1024;
const ID_RE = /^[A-Za-z0-9_-]{12}$/;

// One row per profile. week_start: Monday (server time) of the week week_base belongs to; week_base: okTotal at the
// start of that week. data: learner data as JSON, null before the first save.
export function openDb(file) {
  const db = new DatabaseSync(file);
  db.exec(`CREATE TABLE IF NOT EXISTS profiles (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    name_key TEXT NOT NULL UNIQUE,
    emoji TEXT NOT NULL,
    rev INTEGER NOT NULL DEFAULT 0,
    data TEXT,
    learned INTEGER NOT NULL DEFAULT 0,
    ok_total INTEGER NOT NULL DEFAULT 0,
    achievements INTEGER NOT NULL DEFAULT 0,
    week_start TEXT,
    week_base INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  )`);
  return db;
}

// Monday of the date's week in the server's time zone, as YYYY-MM-DD.
function monday(d) {
  const m = new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7));
  return `${m.getFullYear()}-${String(m.getMonth() + 1).padStart(2, '0')}-${String(m.getDate()).padStart(2, '0')}`;
}

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

// The request body as JSON. Only application/json: a cross-site form or text/plain request (no preflight) is refused.
function readJson(req) {
  return new Promise((resolve, reject) => {
    const type = (req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
    if (type !== 'application/json') { reject(new HttpError(415, 'Content-Type must be application/json')); return; }
    if (+req.headers['content-length'] > BODY_MAX) { reject(new HttpError(413, 'body over 1 MB')); return; }
    const chunks = [];
    let size = 0, over = false;
    req.on('data', c => {
      if (over) return;
      size += c.length;
      if (size > BODY_MAX) { over = true; reject(new HttpError(413, 'body over 1 MB')); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      if (over) return;
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch (e) { reject(new HttpError(400, 'invalid JSON')); }
    });
    req.on('error', reject);
  });
}

// The request handler. db: from openDb; now: the clock; origin: the one other origin allowed to call (CORS), or ''.
export function createHandler({ db, now = () => new Date(), origin = '' }) {
  const q = {
    list: db.prepare('SELECT id, name, emoji, learned, ok_total, achievements, week_start, week_base FROM profiles'),
    get: db.prepare('SELECT * FROM profiles WHERE id = ?'),
    byKey: db.prepare('SELECT id FROM profiles WHERE name_key = ?'),
    insert: db.prepare('INSERT INTO profiles (id, name, name_key, emoji, created_at) VALUES (?, ?, ?, ?, ?)'),
    save: db.prepare(`UPDATE profiles SET rev = rev + 1, data = ?, learned = ?, ok_total = ?, achievements = ?, week_start = ?, week_base = ?
      WHERE id = ? AND rev = ?`),
  };
  const cors = origin ? { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' } : {};

  function send(res, status, body) {
    const text = typeof body === 'string' ? body : JSON.stringify(body);
    res.writeHead(status, {
      'Content-Type': typeof body === 'string' ? 'text/plain; charset=utf-8' : 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...cors,
    });
    res.end(text);
  }

  function list() {
    const week = monday(now());
    return q.list.all().map(r => ({
      id: r.id, name: r.name, emoji: r.emoji, learned: r.learned, okTotal: r.ok_total, achievements: r.achievements,
      week: r.week_start === week ? Math.max(0, r.ok_total - r.week_base) : 0,
    })).sort((a, b) => b.week - a.week || a.name.localeCompare(b.name, 'bg'));
  }

  function create(body) {
    const name = profileName(body && body.name);
    if (!name) throw new HttpError(400, 'name: 1-24 characters');
    if (!EMOJI.includes(body.emoji)) throw new HttpError(400, 'emoji: not in the list');
    const key = nameKey(name);
    if (q.byKey.get(key)) throw new HttpError(409, 'name taken');
    const id = randomBytes(9).toString('base64url');
    q.insert.run(id, name, key, body.emoji, now().toISOString());
    return { id, name, emoji: body.emoji, rev: 0 };
  }

  // A save. The stored copy is merged in, so no client can lower stored progress, except through a maths-table reset,
  // which clears that table on every copy, including answers a copy gave before it saw the reset. Reset markers are
  // bounded by the schema check and clamped to this clock below. The weekly figure: the first save
  // sets its base; the first save of a later week moves the base to the okTotal stored before it; a save flagged
  // merge (another device's earlier progress joining the profile) raises the base by its jump.
  function save(row, body) {
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new HttpError(400, 'not an object');
    if (!Number.isSafeInteger(body.rev) || body.rev < 0) throw new HttpError(400, 'rev: not a revision');
    if (body.merge !== undefined && typeof body.merge !== 'boolean') throw new HttpError(400, 'merge: true or false');
    const { data, problems } = cleanLearner(body.data);
    if (problems.length) throw new HttpError(400, 'data: ' + problems[0]);
    // A marker dated after this clock would outrank every later reset: it gets this clock's time (a tablet whose clock
    // runs ahead can still save). A device joining the profile (merge) brings no markers (joinLearner).
    const nowIso = now().toISOString();
    for (const k of Object.keys(data.resets)) if (data.resets[k] > nowIso) data.resets[k] = nowIso;
    if (body.merge) data.resets = {};
    if (body.rev !== row.rev) return [409, { rev: row.rev, data: row.data ? JSON.parse(row.data) : null }];
    const before = row.data ? JSON.parse(row.data) : null;
    const stored = learnerOf(before ? mergeLearner(data, before) : data);
    const json = JSON.stringify(stored);
    if (Buffer.byteLength(json) > STORED_MAX) throw new HttpError(413, 'stored copy over 900 KB');
    const sum = summarize(stored), week = monday(now());
    let weekStart = row.week_start, weekBase = row.week_base;
    if (!before) { weekStart = week; weekBase = sum.okTotal; }
    else {
      if (weekStart !== week) { weekStart = week; weekBase = before.okTotal; }
      if (body.merge) weekBase += sum.okTotal - before.okTotal;
    }
    q.save.run(json, sum.learned, sum.okTotal, sum.achievements, weekStart, weekBase, row.id, row.rev);
    return [200, { rev: row.rev + 1 }];
  }

  async function route(req, res) {
    const path = new URL(req.url, 'http://localhost').pathname;
    if (req.method === 'OPTIONS') {
      res.writeHead(204, origin ? { ...cors, 'Access-Control-Allow-Methods': 'GET, POST, PUT', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400' } : {});
      res.end();
      return;
    }
    if (path === '/health' && req.method === 'GET') { send(res, 200, 'ok'); return; }
    if (path === '/profiles') {
      if (req.method === 'GET') { send(res, 200, list()); return; }
      if (req.method === 'POST') { send(res, 201, create(await readJson(req))); return; }
      throw new HttpError(405, 'method not allowed');
    }
    const m = /^\/profiles\/([^/]+)$/.exec(path);
    if (!m) throw new HttpError(404, 'not found');
    const row = ID_RE.test(m[1]) ? q.get.get(m[1]) : null;
    if (req.method === 'GET') {
      if (!row) throw new HttpError(404, 'not found');
      send(res, 200, { id: row.id, name: row.name, emoji: row.emoji, rev: row.rev, data: row.data ? JSON.parse(row.data) : null });
      return;
    }
    if (req.method === 'PUT') {
      const body = await readJson(req);
      // Read again after the body: another save may have landed meanwhile; from here on everything is synchronous.
      const cur = row && q.get.get(row.id);
      if (!cur) throw new HttpError(404, 'not found');
      const [status, out] = save(cur, body);
      send(res, status, out);
      return;
    }
    throw new HttpError(405, 'method not allowed');
  }

  return (req, res) => {
    route(req, res).catch(e => {
      if (!(e instanceof HttpError)) { console.error(e); e = new HttpError(500, 'server error'); }
      if (e.status === 413 || e.status === 415) { res.setHeader('Connection', 'close'); req.resume(); }
      send(res, e.status, { error: e.message });
    });
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { PORT, DB, ORIGIN = '' } = process.env;
  if (!PORT || !DB) { console.error('PORT and DB must be set'); process.exit(1); }
  const server = http.createServer(createHandler({ db: openDb(DB), origin: ORIGIN }));
  server.listen(+PORT, '127.0.0.1', () => console.log(`profiles server on 127.0.0.1:${PORT}, database ${DB}`));
}
