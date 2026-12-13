// The browser's profile client with a fetch the tests answer.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { listProfiles, createProfile, loadProfile, saveLearner, createSaver } from '../src/lib/profiles.js';

const BASE = 'http://api.test/wordopedia/api/';
const data = (over = {}) => ({ lang: 'de', settings: { dir: 'x-bg' }, setByLang: {}, stats: {}, math: {}, okTotal: 0,
  ach: { earned: {}, seen: [], c: {}, retro: null }, ...over });
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const tick = (ms = 0) => new Promise(r => setTimeout(r, ms));

// A fetch that records each call and answers with the next handler's result.
function fakeFetch(...answers) {
  const calls = [];
  const f = async (url, opts = {}) => {
    const call = { url, method: opts.method || 'GET', body: opts.body ? JSON.parse(opts.body) : undefined, opts };
    calls.push(call);
    const a = answers.length > 1 ? answers.shift() : answers[0];
    return a(call);
  };
  f.calls = calls;
  return f;
}
// Lets a test hold a response until it releases it.
function gate() {
  let open;
  const p = new Promise(r => { open = r; });
  return { wait: () => p, open };
}

test('list, create and load call the API without caching', async () => {
  const f = fakeFetch(() => json(200, [{ id: 'a', name: 'Ана' }]), () => json(201, { id: 'b', name: 'Бо', emoji: '🦊', rev: 0 }),
    () => json(200, { id: 'b', name: 'Бо', emoji: '🦊', rev: 3, data: data() }));
  assert.deepEqual(await listProfiles(BASE, f), [{ id: 'a', name: 'Ана' }]);
  assert.equal((await createProfile(BASE, { name: 'Бо', emoji: '🦊' }, f)).id, 'b');
  assert.equal((await loadProfile(BASE, 'b', f)).rev, 3);
  assert.deepEqual(f.calls.map(c => [c.method, c.url]), [['GET', BASE + 'profiles'], ['POST', BASE + 'profiles'], ['GET', BASE + 'profiles/b']]);
  assert.ok(f.calls.every(c => c.opts.cache === 'no-store'));
  assert.deepEqual(f.calls[1].body, { name: 'Бо', emoji: '🦊' });
});

test('errors carry a kind: taken, gone, fatal, offline', async () => {
  await assert.rejects(createProfile(BASE, { name: 'Ана', emoji: '🦊' }, fakeFetch(() => json(409, { error: 'name taken' }))), { kind: 'taken' });
  await assert.rejects(loadProfile(BASE, 'x', fakeFetch(() => json(404, { error: 'not found' }))), { kind: 'gone' });
  await assert.rejects(loadProfile(BASE, 'x', fakeFetch(() => json(502, {}))), { kind: 'offline' });
  await assert.rejects(loadProfile(BASE, 'x', fakeFetch(() => { throw new TypeError('Failed to fetch'); })), { kind: 'offline' });
  const snap = { profileId: 'p', rev: 0, data: data() };
  await assert.rejects(saveLearner(BASE, snap, fakeFetch(() => json(400, { error: 'bad' }))), { kind: 'fatal' });
  await assert.rejects(saveLearner(BASE, snap, fakeFetch(() => json(413, { error: 'too large' }))), { kind: 'fatal' });
});

test('save: 200 returns the new revision and nothing to merge', async () => {
  const f = fakeFetch(() => json(200, { rev: 4 }));
  const r = await saveLearner(BASE, { profileId: 'p', rev: 3, data: data({ okTotal: 2 }), merge: true }, f);
  assert.deepEqual(r, { rev: 4, merged: null });
  assert.equal(f.calls[0].method, 'PUT');
  assert.equal(f.calls[0].url, BASE + 'profiles/p');
  assert.deepEqual(f.calls[0].body, { rev: 3, data: data({ okTotal: 2 }), merge: true });
  assert.equal(f.calls[0].opts.keepalive, false);
});

test('save: 409 merges with the current copy, saves again with its revision and returns the merged data', async () => {
  const server = data({ okTotal: 30, stats: { b: { c: 4, w: 0 } } });
  const f = fakeFetch(() => json(409, { rev: 7, data: server }), () => json(200, { rev: 8 }));
  const mine = data({ okTotal: 12, stats: { a: { c: 1, w: 0 } } });
  const r = await saveLearner(BASE, { profileId: 'p', rev: 5, data: mine }, f);
  assert.equal(r.rev, 8);
  assert.equal(r.merged.okTotal, 30);
  assert.deepEqual(r.merged.stats, { a: { c: 1, w: 0 }, b: { c: 4, w: 0 } });
  assert.equal(f.calls.length, 2);
  assert.equal(f.calls[1].body.rev, 7);
  assert.deepEqual(f.calls[1].body.data, r.merged);
});

test('save: keepalive only for bodies up to 60 KB', async () => {
  const f = fakeFetch(() => json(200, { rev: 1 }));
  await saveLearner(BASE, { profileId: 'p', rev: 0, data: data() }, f, { keepalive: true });
  const big = data({ stats: Object.fromEntries(Array.from({ length: 3000 }, (_, i) => [`de:2026-12|word number ${i}`, { c: 1, w: 0 }])) });
  await saveLearner(BASE, { profileId: 'p', rev: 1, data: big }, f, { keepalive: true });
  assert.deepEqual(f.calls.map(c => c.opts.keepalive), [true, false]);
});

// A saver around a fake store: one profile, a revision, data that changes.
function setup(fetchFn, over = {}) {
  const st = { profileId: 'p', rev: 0, data: data(), dirty: true };
  const applied = [], errors = [];
  const saver = createSaver({
    save: (snap, opts) => saveLearner(BASE, snap, fetchFn, opts),
    snapshot: () => (st.dirty ? { profileId: st.profileId, rev: st.rev, data: st.data } : null),
    current: () => st.profileId,
    apply: (r, snap) => { applied.push([r, snap]); st.rev = r.rev; if (snap.data === st.data) st.dirty = false; },
    onError: e => errors.push(e),
    delay: 20, retry: 30, ...over,
  });
  return { st, saver, applied, errors };
}

test('saver: a burst of changes is one PUT', async () => {
  const f = fakeFetch(() => json(200, { rev: 1 }));
  const { saver, applied } = setup(f);
  for (let i = 0; i < 5; i++) { saver.changed(); await tick(5); }
  await tick(60);
  assert.equal(f.calls.length, 1);
  assert.equal(applied.length, 1);
});

test('saver: one request in flight; changes made meanwhile are saved by exactly one more request', async () => {
  const g = gate();
  let inFlight = 0, most = 0, rev = 0;
  const f = fakeFetch(async () => { inFlight++; most = Math.max(most, inFlight); await g.wait(); inFlight--; return json(200, { rev: ++rev }); });
  const { st, saver } = setup(f);
  const first = saver.flush();
  await tick();
  st.data = data({ okTotal: 1 });
  saver.flush(); saver.flush(); saver.changed();
  await tick(40);
  assert.equal(f.calls.length, 1);
  g.open();
  await first;
  await tick(60);
  assert.equal(most, 1);
  assert.equal(f.calls.length, 2);
  assert.equal(f.calls[1].body.rev, 1);
  assert.equal(f.calls[1].body.data.okTotal, 1);
  assert.equal(st.dirty, false);
});

test('saver: a 409 hands the merged data to the app', async () => {
  const f = fakeFetch(() => json(409, { rev: 2, data: data({ okTotal: 50 }) }), () => json(200, { rev: 3 }));
  const { saver, applied } = setup(f);
  assert.equal(await saver.flush(), true);
  assert.equal(applied.length, 1);
  assert.equal(applied[0][0].rev, 3);
  assert.equal(applied[0][0].merged.okTotal, 50);
});

test('saver: a response for a profile that is no longer the current one is dropped', async () => {
  const g = gate();
  const f = fakeFetch(async () => { await g.wait(); return json(200, { rev: 1 }); });
  const { st, saver, applied, errors } = setup(f);
  const p = saver.flush();
  await tick();
  st.profileId = 'q';
  g.open();
  await p;
  assert.equal(applied.length, 0);
  assert.equal(errors.length, 0);
});

test('saver: no server stops nothing, it tries again later', async () => {
  const f = fakeFetch(() => { throw new TypeError('Failed to fetch'); }, () => json(200, { rev: 1 }));
  const { saver, applied, errors } = setup(f);
  assert.equal(await saver.flush(), false);
  assert.equal(errors[0].kind, 'offline');
  await tick(80);
  assert.equal(f.calls.length, 2);
  assert.equal(applied.length, 1);
  assert.equal(errors.at(-1), null);
});

for (const status of [400, 413]) {
  test(`saver: stops on ${status} and does not try again`, async () => {
    const f = fakeFetch(() => json(status, { error: 'x' }));
    const { saver, errors } = setup(f);
    assert.equal(await saver.flush(), false);
    assert.equal(errors[0].kind, 'fatal');
    saver.changed();
    await tick(100);
    assert.equal(await saver.flush(), false);
    assert.equal(f.calls.length, 1);
    saver.reset();
    await saver.flush();
    assert.equal(f.calls.length, 2);
  });
}

test('saver: settle waits for the request in flight, then saves what is left', async () => {
  const g = gate();
  let rev = 0;
  const f = fakeFetch(async () => { await g.wait(); return json(200, { rev: ++rev }); });
  const { st, saver } = setup(f);
  saver.flush();
  await tick();
  st.data = data({ okTotal: 3 });
  const done = saver.settle();
  g.open();
  assert.equal(await done, true);
  assert.equal(f.calls.length, 2);
  assert.equal(st.dirty, false);
  st.dirty = false;
  assert.equal(await saver.settle(), true);
  assert.equal(f.calls.length, 2);
});

test('saver: after a 400 it reports the stop, so switching away may proceed; reset() tries again', async () => {
  const f = fakeFetch(() => json(400, { error: 'x' }), () => json(200, { rev: 1 }));
  const { saver, errors, applied } = setup(f);
  assert.equal(await saver.settle(), false);
  assert.equal(errors[0].kind, 'fatal');
  assert.equal(saver.stopped(), true);
  saver.reset();
  assert.equal(saver.stopped(), false);
  assert.equal(await saver.flush(), true);
  assert.equal(applied.length, 1);
  assert.equal(f.calls.length, 2);
});
