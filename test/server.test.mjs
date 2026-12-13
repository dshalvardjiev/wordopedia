// The profiles server's request handler on an in-memory database, with a clock the tests set.
process.env.TZ = 'Europe/Sofia';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { openDb, createHandler } from '../profiles/server.mjs';
import { EMOJI, mergeLearner, resetStats } from '../src/lib/learner.js';

let clock = new Date('2026-12-10T10:00:00Z');
async function serve(origin = '') {
  const server = http.createServer(createHandler({ db: openDb(':memory:'), now: () => clock, origin }));
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, path, body, headers = {}) => {
    const r = await fetch(base + path, { method, headers: body === undefined ? headers : { 'Content-Type': 'application/json', ...headers },
      body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) });
    const text = await r.text();
    let json = null;
    try { json = JSON.parse(text); } catch (e) { /* not JSON */ }
    return { status: r.status, json, text, headers: r.headers };
  };
  // A body sent in chunks, without Content-Length.
  const chunked = (path, chunks) => new Promise((resolve, reject) => {
    const req = http.request(base + path, { method: 'PUT', headers: { 'Content-Type': 'application/json' } }, res => {
      res.resume(); res.on('end', () => resolve(res.statusCode));
    });
    req.on('error', reject);
    (async () => { for (const c of chunks) { if (!req.write(c)) await new Promise(r => req.once('drain', r)); } req.end(); })().catch(() => {});
  });
  return { base, call, chunked, close: () => new Promise(r => server.close(r)) };
}
const data = (over = {}) => ({ lang: 'de', settings: { dir: 'x-bg' }, setByLang: {}, stats: {}, math: {}, okTotal: 0,
  ach: { earned: {}, seen: [], c: {}, retro: null }, ...over });

test('health, unknown paths', async () => {
  const s = await serve();
  try {
    const h = await s.call('GET', '/health');
    assert.equal(h.status, 200);
    assert.equal(h.text, 'ok');
    assert.equal((await s.call('GET', '/nothing')).status, 404);
    assert.equal((await s.call('GET', '/profiles/unknownid123')).status, 404);
    assert.equal((await s.call('GET', '/profiles/a/b')).status, 404);
    assert.equal((await s.call('PUT', '/profiles/unknownid123', { rev: 0, data: data() })).status, 404);
    assert.equal((await s.call('DELETE', '/profiles')).status, 405);
  } finally { await s.close(); }
});

test('create: 201 with a new id; names unique ignoring case, spaces and Unicode form; invalid input is 400', async () => {
  const s = await serve();
  try {
    const a = await s.call('POST', '/profiles', { name: ' Сани ', emoji: EMOJI[0] });
    assert.equal(a.status, 201);
    assert.deepEqual(Object.keys(a.json).sort(), ['emoji', 'id', 'name', 'rev']);
    assert.equal(a.json.name, 'Сани');
    assert.equal(a.json.rev, 0);
    assert.match(a.json.id, /^[A-Za-z0-9_-]{12}$/);
    assert.equal((await s.call('POST', '/profiles', { name: 'САНИ', emoji: EMOJI[1] })).status, 409);
    assert.equal((await s.call('POST', '/profiles', { name: 'сани', emoji: EMOJI[1] })).status, 409);
    assert.equal((await s.call('POST', '/profiles', { name: 'Йоана', emoji: EMOJI[1] })).status, 201);
    assert.equal((await s.call('POST', '/profiles', { name: 'Йоана', emoji: EMOJI[1] })).status, 409);
    for (const body of [{ name: '', emoji: EMOJI[0] }, { name: 'x'.repeat(25), emoji: EMOJI[0] }, { name: 'Ana', emoji: '💩' }, { name: 'Ana' },
      { name: 5, emoji: EMOJI[0] }, [], 'null', '{bad json']) {
      const r = await s.call('POST', '/profiles', body);
      assert.equal(r.status, 400, JSON.stringify(body));
      assert.equal(typeof r.json.error, 'string');
    }
    const list = await s.call('GET', '/profiles');
    assert.equal(list.status, 200);
    assert.deepEqual(list.json.map(p => p.name), ['Йоана', 'Сани']);
    assert.deepEqual(Object.keys(list.json[0]).sort(), ['achievements', 'emoji', 'id', 'learned', 'name', 'okTotal', 'week']);
  } finally { await s.close(); }
});

test('GET and PUT: revisions, stale revision 409 with the current data', async () => {
  const s = await serve();
  try {
    const { json: p } = await s.call('POST', '/profiles', { name: 'Ана', emoji: EMOJI[2] });
    const g0 = await s.call('GET', `/profiles/${p.id}`);
    assert.deepEqual(g0.json, { id: p.id, name: 'Ана', emoji: EMOJI[2], rev: 0, data: null });
    const d1 = data({ okTotal: 5, stats: { 'de:1|der Hund': { c: 2, w: 0 } } });
    const r1 = await s.call('PUT', `/profiles/${p.id}`, { rev: 0, data: d1 });
    assert.equal(r1.status, 200);
    assert.deepEqual(r1.json, { rev: 1 });
    const stale = await s.call('PUT', `/profiles/${p.id}`, { rev: 0, data: data({ okTotal: 9 }) });
    assert.equal(stale.status, 409);
    assert.equal(stale.json.rev, 1);
    assert.equal(stale.json.data.okTotal, 5);
    assert.deepEqual(stale.json.data.stats, d1.stats);
    const g1 = await s.call('GET', `/profiles/${p.id}`);
    assert.equal(g1.json.rev, 1);
    assert.equal(g1.json.data.okTotal, 5);
  } finally { await s.close(); }
});

test('PUT merges with the stored copy: without a reset, progress is never lowered, earned dates keep the earlier one', async () => {
  const s = await serve();
  try {
    const { json: p } = await s.call('POST', '/profiles', { name: 'Ана', emoji: EMOJI[2] });
    await s.call('PUT', `/profiles/${p.id}`, { rev: 0, data: data({ okTotal: 20, stats: { a: { c: 5, w: 1 } },
      ach: { earned: { 'ok-10': '2026-12-01T10:00:00.000Z' }, seen: ['ok-10'], c: { runB: 8 }, retro: null } }) });
    const r = await s.call('PUT', `/profiles/${p.id}`, { rev: 1, data: data({ okTotal: 3, stats: { a: { c: 2, w: 3 }, b: { c: 1, w: 0 } },
      settings: { dir: 'art' }, ach: { earned: { 'ok-10': '2026-12-09T10:00:00.000Z', 'w-10': '2026-12-09T10:00:00.000Z' }, seen: [], c: { runB: 2 }, retro: null } }) });
    assert.equal(r.status, 200);
    const { json: g } = await s.call('GET', `/profiles/${p.id}`);
    assert.equal(g.data.okTotal, 20);
    assert.deepEqual(g.data.stats, { a: { c: 5, w: 3 }, b: { c: 1, w: 0 } });
    assert.deepEqual(g.data.ach.earned, { 'ok-10': '2026-12-01T10:00:00.000Z', 'w-10': '2026-12-09T10:00:00.000Z' });
    assert.equal(g.data.ach.c.runB, 8);
    assert.equal(g.data.settings.dir, 'art');
    const list = (await s.call('GET', '/profiles')).json;
    assert.equal(list[0].okTotal, 20);
    assert.equal(list[0].learned, 1);
    assert.equal(list[0].achievements, 2);
  } finally { await s.close(); }
});

test('PUT: device-only fields are not stored; __proto__ keys are dropped', async () => {
  const s = await serve();
  try {
    const { json: p } = await s.call('POST', '/profiles', { name: 'Ана', emoji: EMOJI[2] });
    const body = '{"rev":0,"data":{"lang":"de","settings":{"dir":"x-bg","track":false},"setByLang":{},"math":{},"okTotal":1,' +
      '"stats":{"__proto__":{"c":1,"w":0},"ok":{"c":1,"w":0}},"ach":{"earned":{},"seen":[],"c":{},"q":["x"],"retro":null}}}';
    assert.equal((await s.call('PUT', `/profiles/${p.id}`, body)).status, 200);
    const { json: g } = await s.call('GET', `/profiles/${p.id}`);
    assert.deepEqual(g.data.settings, { dir: 'x-bg' });
    assert.ok(!('q' in g.data.ach));
    assert.deepEqual(Object.keys(g.data.stats), ['ok']);
    assert.equal(({}).c, undefined);
  } finally { await s.close(); }
});

test('PUT: invalid input is 400, a body over 1 MB is 413', async () => {
  const s = await serve();
  try {
    const { json: p } = await s.call('POST', '/profiles', { name: 'Ана', emoji: EMOJI[2] });
    const bad = [
      { rev: 0 }, { rev: -1, data: data() }, { rev: 'x', data: data() }, { rev: 0.5, data: data() }, { rev: 0, data: data(), merge: 'yes' },
      { rev: 0, data: data({ stats: { a: { c: -1, w: 0 } } }) }, { rev: 0, data: data({ okTotal: 1.5 }) },
      { rev: 0, data: data({ ach: { earned: { x: 'soon' }, seen: [], c: {}, retro: null } }) },
      { rev: 0, data: data({ ach: { earned: {}, seen: [], c: { unknown: 1 }, retro: null } }) }, { rev: 0, data: 'x' }, '[1]', 'not json',
    ];
    for (const body of bad) assert.equal((await s.call('PUT', `/profiles/${p.id}`, body)).status, 400, JSON.stringify(body));
    const big = data({ stats: Object.fromEntries(Array.from({ length: 40000 }, (_, i) => [`de:2026-12|word number ${i}`, { c: 1, w: 0 }])) });
    const r = await s.call('PUT', `/profiles/${p.id}`, { rev: 0, data: big });
    assert.equal(r.status, 413);
    assert.equal(await s.chunked(`/profiles/${p.id}`, ['{"rev":0,"data":{"stats":{"', ...Array(20).fill('x'.repeat(64 * 1024)), '":{"c":1}}}}']), 413);
    assert.equal((await s.call('GET', `/profiles/${p.id}`)).json.rev, 0);
  } finally { await s.close(); }
});

test('weekly figure: Monday-based in server time (Europe/Sofia), first save is the base, merge:true not counted', async () => {
  const s = await serve();
  try {
    const { json: p } = await s.call('POST', '/profiles', { name: 'Ана', emoji: EMOJI[2] });
    const week = async () => (await s.call('GET', '/profiles')).json.find(x => x.id === p.id).week;
    let rev = 0;
    const put = async (okTotal, merge) => {
      const r = await s.call('PUT', `/profiles/${p.id}`, { rev, data: data({ okTotal }), ...(merge === undefined ? {} : { merge }) });
      assert.equal(r.status, 200);
      rev = r.json.rev;
    };
    clock = new Date('2026-12-13T21:30:00Z'); // Sunday 23:30 in Sofia (Sunday 21:30 UTC)
    await put(10);
    assert.equal(await week(), 0);
    await put(15);
    assert.equal(await week(), 5);
    clock = new Date('2026-12-13T22:30:00Z'); // Monday 00:30 in Sofia, still Sunday in UTC
    assert.equal(await week(), 0);
    await put(18);
    assert.equal(await week(), 3);
    await put(118, true); // old progress of another device joins the profile
    assert.equal(await week(), 3);
    await put(120, false);
    assert.equal(await week(), 5);
    clock = new Date('2026-12-21T08:00:00Z'); // the following Monday: no save yet this week
    assert.equal(await week(), 0);
    const other = (await s.call('POST', '/profiles', { name: 'Боби', emoji: EMOJI[3] })).json;
    const r = await s.call('PUT', `/profiles/${other.id}`, { rev: 0, data: data({ okTotal: 40 }), merge: true });
    assert.equal(r.status, 200);
    await s.call('PUT', `/profiles/${other.id}`, { rev: 1, data: data({ okTotal: 47 }) });
    await put(121);
    const list = (await s.call('GET', '/profiles')).json;
    assert.deepEqual(list.map(x => [x.name, x.week]), [['Боби', 7], ['Ана', 1]]);
  } finally { await s.close(); }
});

test('API responses are not cached; CORS only with ORIGIN set', async () => {
  const s = await serve();
  try {
    for (const r of [await s.call('GET', '/profiles'), await s.call('GET', '/profiles/unknownid123'), await s.call('POST', '/profiles', '{')]) {
      assert.equal(r.headers.get('cache-control'), 'no-store');
      assert.equal(r.headers.get('access-control-allow-origin'), null);
    }
    const o = await s.call('OPTIONS', '/profiles', undefined, { Origin: 'https://example.org', 'Access-Control-Request-Method': 'PUT' });
    assert.equal(o.status, 204);
    assert.equal(o.headers.get('access-control-allow-origin'), null);
  } finally { await s.close(); }
  const c = await serve('https://dshalvardjiev.github.io');
  try {
    const o = await c.call('OPTIONS', '/profiles/abc', undefined, { Origin: 'https://dshalvardjiev.github.io', 'Access-Control-Request-Method': 'PUT' });
    assert.equal(o.status, 204);
    assert.equal(o.headers.get('access-control-allow-origin'), 'https://dshalvardjiev.github.io');
    assert.match(o.headers.get('access-control-allow-methods'), /PUT/);
    assert.match(o.headers.get('access-control-allow-headers'), /Content-Type/i);
    const g = await c.call('GET', '/profiles');
    assert.equal(g.headers.get('access-control-allow-origin'), 'https://dshalvardjiev.github.io');
    assert.equal(g.headers.get('cache-control'), 'no-store');
  } finally { await c.close(); }
});

test('a stats reset and a closed Retro panel stay cleared after saving and merging', async () => {
  const s = await serve();
  try {
    const { json: p } = await s.call('POST', '/profiles', { name: 'Ана', emoji: EMOJI[2] });
    const d1 = data({ stats: { 'math:mul:3x4': { c: 3, w: 0 }, 'de:1|der Hund': { c: 2, w: 0 } }, okTotal: 5,
      ach: { earned: { 'ok-1': '2026-12-01T10:00:00.000Z' }, seen: [], c: {}, retro: ['ok-1'] } });
    assert.equal((await s.call('PUT', `/profiles/${p.id}`, { rev: 0, data: d1 })).status, 200);
    const d2 = { ...d1, ...resetStats(d1, 'math:mul:', '2026-12-13T10:00:00.000Z'), ach: { ...d1.ach, retro: null } };
    assert.equal((await s.call('PUT', `/profiles/${p.id}`, { rev: 1, data: d2 })).status, 200);
    const { json: g } = await s.call('GET', `/profiles/${p.id}`);
    assert.deepEqual(Object.keys(g.data.stats), ['de:1|der Hund']);
    assert.ok(!g.data.ach.retro);
    const back = mergeLearner(d2, g.data);
    assert.deepEqual(Object.keys(back.stats), ['de:1|der Hund']);
    assert.equal(back.ach.retro, null);
    // A device that missed the reset does not bring the entries back.
    const stale = mergeLearner(d1, g.data);
    assert.ok(!('math:mul:3x4' in stale.stats));
  } finally { await s.close(); }
});

test('a save whose merged copy would exceed the stored-size cap is 413 and leaves the stored copy unchanged', async () => {
  const s = await serve();
  try {
    const { json: p } = await s.call('POST', '/profiles', { name: 'Ана', emoji: EMOJI[2] });
    const half = tag => data({ stats: Object.fromEntries(Array.from({ length: 16000 }, (_, i) => [`de:2026-12|${tag} ${i}`, { c: 1, w: 0 }])) });
    const a = half('first'), b = half('second');
    assert.ok(JSON.stringify(a).length < 1024 * 1024 && JSON.stringify(b).length < 1024 * 1024);
    assert.equal((await s.call('PUT', `/profiles/${p.id}`, { rev: 0, data: a })).status, 200);
    const r = await s.call('PUT', `/profiles/${p.id}`, { rev: 1, data: b });
    assert.equal(r.status, 413);
    const { json: g } = await s.call('GET', `/profiles/${p.id}`);
    assert.equal(g.rev, 1);
    assert.equal(Object.keys(g.data.stats).length, 16000);
    assert.ok(Object.keys(g.data.stats).every(k => k.includes('first')));
  } finally { await s.close(); }
});

test('POST and PUT refuse bodies that are not application/json with 415', async () => {
  const s = await serve();
  try {
    const { json: p } = await s.call('POST', '/profiles', { name: 'Ана', emoji: EMOJI[2] });
    const raw = async (method, path, type) => {
      const r = await fetch(s.base + path, { method, headers: type ? { 'Content-Type': type } : {}, body: JSON.stringify(method === 'POST' ? { name: 'Боби', emoji: EMOJI[0] } : { rev: 0, data: data() }) });
      return r.status;
    };
    assert.equal(await raw('POST', '/profiles', 'text/plain'), 415);
    assert.equal(await raw('POST', '/profiles', 'application/x-www-form-urlencoded'), 415);
    assert.equal(await raw('PUT', `/profiles/${p.id}`, 'text/plain;charset=UTF-8'), 415);
    assert.equal(await raw('POST', '/profiles', 'application/json; charset=utf-8'), 201);
    assert.equal((await s.call('GET', '/profiles')).json.length, 2);
  } finally { await s.close(); }
});

test('reset markers outside the maths shape, or too many, are refused and the stats stay', async () => {
  const s = await serve();
  try {
    const { json: p } = await s.call('POST', '/profiles', { name: 'Ана', emoji: EMOJI[2] });
    const stats = Object.fromEntries(Array.from({ length: 50 }, (_, i) => [`de:s1|der Hund${i}`, { c: 5, w: 0 }]));
    assert.equal((await s.call('PUT', `/profiles/${p.id}`, { rev: 0, data: data({ stats, okTotal: 250 }) })).status, 200);
    for (const resets of [{ '': '9999-12-31T23:59:59Z' }, { 'de:': '2026-12-01T00:00:00Z' },
      Object.fromEntries(Array.from({ length: 33 }, (_, i) => [`math:t${i}:`, '2026-12-01T00:00:00Z']))]) {
      const r = await s.call('PUT', `/profiles/${p.id}`, { rev: 1, data: data({ resets }) });
      assert.equal(r.status, 400, JSON.stringify(resets).slice(0, 60));
    }
    const { json: g } = await s.call('GET', `/profiles/${p.id}`);
    assert.equal(g.rev, 1);
    assert.equal(Object.keys(g.data.stats).length, 50);
    assert.equal((await s.call('GET', '/profiles')).json[0].learned, 50);
  } finally { await s.close(); }
});

test('a reset marker dated after the server clock is stored with the server time', async () => {
  clock = new Date('2026-12-20T10:00:00Z');
  const s = await serve();
  try {
    const { json: p } = await s.call('POST', '/profiles', { name: 'Ана', emoji: EMOJI[2] });
    const r = await s.call('PUT', `/profiles/${p.id}`, { rev: 0, data: data({ resets: { 'math:mul:': '9999-12-31T23:59:59Z' } }) });
    assert.equal(r.status, 200);
    const { json: g } = await s.call('GET', `/profiles/${p.id}`);
    assert.deepEqual(g.data.resets, { 'math:mul:': '2026-12-20T10:00:00.000Z' });
    // A genuine later reset then wins.
    await s.call('PUT', `/profiles/${p.id}`, { rev: 1, data: data({ stats: { 'math:mul:2x2': { c: 1, w: 0 } }, resets: { 'math:mul:': '2026-12-20T09:00:00.000Z' } }) });
    clock = new Date('2026-12-21T10:00:00Z');
    await s.call('PUT', `/profiles/${p.id}`, { rev: 2, data: data({ resets: { 'math:mul:': '2026-12-21T09:00:00.000Z' } }) });
    const { json: g2 } = await s.call('GET', `/profiles/${p.id}`);
    assert.deepEqual(g2.data.resets, { 'math:mul:': '2026-12-21T09:00:00.000Z' });
    assert.deepEqual(g2.data.stats, {});
  } finally { await s.close(); }
});

test("a device joining with its own older reset keeps the profile's later answers", async () => {
  clock = new Date('2026-12-20T10:00:00Z');
  const s = await serve();
  try {
    const { json: p } = await s.call('POST', '/profiles', { name: 'Ана', emoji: EMOJI[2] });
    const later = { 'math:mul:6x7': { c: 2, w: 0 }, 'math:mul:8x8': { c: 3, w: 0 } }; // given on 2026-12-19 on another device
    assert.equal((await s.call('PUT', `/profiles/${p.id}`, { rev: 0, data: data({ stats: later, okTotal: 5 }) })).status, 200);
    const device = data({ stats: { 'de:1|der Hund': { c: 2, w: 0 } }, okTotal: 2, resets: { 'math:mul:': '2026-12-01T10:00:00.000Z' } });
    assert.equal((await s.call('PUT', `/profiles/${p.id}`, { rev: 1, data: device, merge: true })).status, 200);
    const { json: g } = await s.call('GET', `/profiles/${p.id}`);
    assert.deepEqual(g.data.stats, { 'de:1|der Hund': { c: 2, w: 0 }, ...later });
  } finally { await s.close(); }
});
