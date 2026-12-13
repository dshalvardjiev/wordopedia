import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EMOJI, profileName, nameKey, learnerOf, cleanLearner, mergeLearner, summarize, sameLearner, resetStats, joinLearner } from '../src/lib/learner.js';
import { onAnswer, onEvent, onRound, achContext } from '../src/lib/ach.js';

const deepFreeze = o => { if (o && typeof o === 'object') { Object.values(o).forEach(deepFreeze); Object.freeze(o); } return o; };
const ach = (over = {}) => ({ earned: {}, seen: [], c: {}, q: [], retro: null, ...over });
const learner = (over = {}) => ({ lang: 'de', settings: { dir: 'x-bg' }, setByLang: {}, stats: {}, math: { test: 'mul' }, okTotal: 0, resets: {}, ach: ach(), ...over });
const counters = (a, b) => mergeLearner(learner({ ach: ach({ c: a }) }), learner({ ach: ach({ c: b }) })).ach.c;

test('stats: union of ids, c and w each the larger', () => {
  const m = mergeLearner(learner({ stats: { a: { c: 3, w: 0 }, b: { c: 1, w: 4 } } }), learner({ stats: { a: { c: 1, w: 2 }, c: { c: 2, w: 0 } } }));
  assert.deepEqual(m.stats, { a: { c: 3, w: 2 }, b: { c: 1, w: 4 }, c: { c: 2, w: 0 } });
});

test('okTotal: the larger', () => {
  assert.equal(mergeLearner(learner({ okTotal: 5 }), learner({ okTotal: 40 })).okTotal, 40);
  assert.equal(mergeLearner(learner({ okTotal: 41 }), learner({ okTotal: 40 })).okTotal, 41);
});

test('ach: null on one side takes the other', () => {
  const a = ach({ earned: { 'ok-10': '2026-12-01T10:00:00.000Z' } });
  assert.deepEqual(mergeLearner(learner({ ach: null }), learner({ ach: a })).ach.earned, a.earned);
  assert.deepEqual(mergeLearner(learner({ ach: a }), learner({ ach: null })).ach.earned, a.earned);
  assert.equal(mergeLearner(learner({ ach: null }), learner({ ach: null })).ach, null);
});

test('ach: earned is a union with the earlier date, seen a union, retro the preferred side unless null, q kept', () => {
  const m = mergeLearner(
    learner({ ach: ach({ earned: { x: '2026-12-05T10:00:00.000Z', y: '2026-12-01T10:00:00.000Z' }, seen: ['x'], q: ['y'], retro: ['y'] }) }),
    learner({ ach: ach({ earned: { x: '2026-12-02T10:00:00.000Z', z: '2026-12-03T10:00:00.000Z' }, seen: ['z', 'x'], retro: ['z'] }) }));
  assert.deepEqual(m.ach.earned, { x: '2026-12-02T10:00:00.000Z', y: '2026-12-01T10:00:00.000Z', z: '2026-12-03T10:00:00.000Z' });
  assert.deepEqual(m.ach.seen, ['x', 'z']);
  assert.deepEqual(m.ach.retro, ['y']);
  assert.deepEqual(m.ach.q, ['y']);
  assert.deepEqual(mergeLearner(learner({ ach: ach({ retro: null }) }), learner({ ach: ach({ retro: ['z'] }) })).ach.retro, ['z']);
});

test('lang, settings, setByLang, math: the preferred side, the other where missing', () => {
  const m = mergeLearner(
    learner({ lang: null, settings: { dir: 'art' }, setByLang: { de: 'latest' }, math: { test: 'mul', size: '10' } }),
    learner({ lang: 'fr', settings: { dir: 'x-bg', mode: 'open' }, setByLang: { de: 'all', fr: 'last4' }, math: { size: '20', timer: '5' } }));
  assert.equal(m.lang, 'fr');
  assert.deepEqual(m.settings, { dir: 'art', mode: 'open' });
  assert.deepEqual(m.setByLang, { de: 'latest', fr: 'last4' });
  assert.deepEqual(m.math, { test: 'mul', size: '10', timer: '5' });
  assert.equal(mergeLearner(learner({ lang: 'de' }), learner({ lang: 'fr' })).lang, 'de');
});

test('ach.c day group (d, st): the side with the later day as a unit, same day the longer streak', () => {
  assert.deepEqual(counters({ d: '2026-12-10', st: 5 }, { d: '2026-12-12', st: 1 }), { d: '2026-12-12', st: 1 });
  assert.deepEqual(counters({ d: '2026-12-12', st: 1 }, { d: '2026-12-10', st: 5 }), { d: '2026-12-12', st: 1 });
  assert.deepEqual(counters({ d: '2026-12-12', st: 2 }, { d: '2026-12-12', st: 4 }), { d: '2026-12-12', st: 4 });
  assert.deepEqual(counters({}, { d: '2026-12-12', st: 4 }), { d: '2026-12-12', st: 4 });
});

test('ach.c week group (wk, wb): the later week as a unit, same week the bits combined', () => {
  assert.deepEqual(counters({ wk: '2026-12-07', wb: 3 }, { wk: '2026-11-30', wb: 127 }), { wk: '2026-12-07', wb: 3 });
  assert.deepEqual(counters({ wk: '2026-12-07', wb: 3 }, { wk: '2026-12-07', wb: 12 }), { wk: '2026-12-07', wb: 15 });
});

test('ach.c pfd and tl: the later day, combined on the same day', () => {
  assert.deepEqual(counters({ pfd: { d: '2026-12-12', n: 1 } }, { pfd: { d: '2026-12-11', n: 3 } }), { pfd: { d: '2026-12-12', n: 1 } });
  assert.deepEqual(counters({ pfd: { d: '2026-12-12', n: 1 } }, { pfd: { d: '2026-12-12', n: 2 } }), { pfd: { d: '2026-12-12', n: 2 } });
  assert.deepEqual(counters({ tl: { d: '2026-12-11', l: ['de', 'fr'] } }, { tl: { d: '2026-12-12', l: ['en'] } }), { tl: { d: '2026-12-12', l: ['en'] } });
  assert.deepEqual(counters({ tl: { d: '2026-12-12', l: ['de'] } }, { tl: { d: '2026-12-12', l: ['en', 'de'] } }), { tl: { d: '2026-12-12', l: ['de', 'en'] } });
});

test('ach.c totals and bests: the larger; lists and per-course lists: union', () => {
  assert.deepEqual(counters({ runB: 7, dt: 3, ok0: 0, run: 2, listen: 4 }, { runB: 5, dt: 9, ok0: 12, table: 1 }),
    { runB: 7, dt: 9, ok0: 12, run: 2, listen: 4, table: 1 });
  assert.deepEqual(counters({ crs: ['de'], ex: { de: ['x-bg'] } }, { crs: ['math', 'de'], ex: { de: ['art', 'x-bg'], fr: ['match'] } }),
    { crs: ['de', 'math'], ex: { de: ['x-bg', 'art'], fr: ['match'] } });
});

test('merge reads deep-frozen inputs without writing to them, and the result is a new object', () => {
  const a = deepFreeze(learner({ stats: { a: { c: 1, w: 0 } }, okTotal: 3, ach: ach({ c: { d: '2026-12-12', st: 1, ex: { de: ['x-bg'] }, tl: { d: '2026-12-12', l: ['de'] } }, seen: ['x'] }) }));
  const b = deepFreeze(learner({ stats: { a: { c: 0, w: 2 } }, okTotal: 1, ach: ach({ c: { d: '2026-12-12', st: 2, ex: { de: ['art'] }, tl: { d: '2026-12-12', l: ['fr'] } }, seen: ['y'] }) }));
  const m = mergeLearner(a, b);
  assert.deepEqual(m.stats.a, { c: 1, w: 2 });
  assert.notEqual(m.stats, a.stats);
  m.stats.b = { c: 1, w: 1 };
  assert.equal(a.stats.b, undefined);
});

test('merging a copy with itself changes nothing', () => {
  const a = learner({ stats: { a: { c: 2, w: 1 } }, okTotal: 9, ach: ach({ earned: { x: '2026-12-01T00:00:00.000Z' }, seen: ['x'], c: { pfd: { d: '2026-12-12', n: 2 }, wk: '2026-12-07', wb: 5, runB: 4 } }) });
  assert.ok(sameLearner(mergeLearner(a, a), a));
});

test('__proto__, constructor and prototype keys are skipped and never reach Object.prototype', () => {
  const evil = JSON.parse('{"lang":"de","settings":{"__proto__":{"polluted":1},"dir":"x-bg"},"setByLang":{"constructor":"x"},' +
    '"stats":{"__proto__":{"c":1,"w":0},"prototype":{"c":1,"w":0},"ok":{"c":1,"w":0}},"math":{},"okTotal":1,' +
    '"ach":{"earned":{"__proto__":"2026-12-01T00:00:00.000Z"},"seen":[],"c":{"__proto__":{"x":1},"ex":{"__proto__":["a"]}},"q":[],"retro":null}}');
  const m = mergeLearner(learner(), evil);
  assert.equal(({}).polluted, undefined);
  assert.equal(Object.getPrototypeOf(m.settings), Object.prototype);
  assert.deepEqual(Object.keys(m.stats), ['ok']);
  assert.ok(!Object.hasOwn(m.setByLang, 'constructor'));
  assert.ok(!Object.hasOwn(m.ach.earned, '__proto__'));
  const { data } = cleanLearner(evil);
  assert.deepEqual(Object.keys(data.stats), ['ok']);
  assert.ok(!Object.hasOwn(data.settings, '__proto__'));
  assert.equal(Object.getPrototypeOf(data.settings), Object.prototype);
  assert.deepEqual(data.ach.c, { ex: {} });
});

test('schema check: a valid copy passes unchanged, missing fields are filled', () => {
  const a = learner({ stats: { 'de:2026-11|der Hund': { c: 2, w: 1 } }, okTotal: 4,
    ach: ach({ earned: { 'ok-10': '2026-12-01T10:00:00.000Z' }, seen: ['ok-10'], c: { d: '2026-12-12', st: 2, wk: '2026-12-07', wb: 3, pfd: { d: '2026-12-12', n: 1 }, tl: { d: '2026-12-12', l: ['de'] }, ex: { de: ['x-bg'] }, crs: ['de'], runB: 3 }, q: ['ok-10'], retro: ['ok-10'] }) });
  const r = cleanLearner(a);
  assert.deepEqual(r.problems, []);
  assert.deepEqual(r.data, a);
  const e = cleanLearner({});
  assert.deepEqual(e.problems, []);
  assert.deepEqual(e.data, { lang: null, settings: {}, setByLang: {}, stats: {}, math: {}, okTotal: 0, resets: {}, ach: null });
});

test('schema check: wrong types and sizes are problems and are left out', () => {
  const bad = [
    [{ stats: { a: { c: -1, w: 0 } } }, d => assert.deepEqual(d.stats, {})],
    [{ stats: { a: { c: 1.5, w: 0 } } }, d => assert.deepEqual(d.stats, {})],
    [{ stats: { ['x'.repeat(201)]: { c: 1, w: 0 } } }, d => assert.deepEqual(d.stats, {})],
    [{ okTotal: -3 }, d => assert.equal(d.okTotal, 0)],
    [{ okTotal: '7' }, d => assert.equal(d.okTotal, 0)],
    [{ lang: 7 }, d => assert.equal(d.lang, null)],
    [{ settings: [] }, d => assert.deepEqual(d.settings, {})],
    [{ settings: { dir: { x: 1 } } }, d => assert.deepEqual(d.settings, {})],
    [{ ach: { earned: { x: 'yesterday' } } }, d => assert.deepEqual(d.ach.earned, {})],
    [{ ach: { c: { nope: 1 } } }, d => assert.deepEqual(d.ach.c, {})],
    [{ ach: { c: { runB: 'many' } } }, d => assert.deepEqual(d.ach.c, {})],
    [{ ach: { c: { d: '12.12.2026' } } }, d => assert.deepEqual(d.ach.c, {})],
    [{ ach: { c: { pfd: { d: '2026-12-12', n: -1 } } } }, d => assert.deepEqual(d.ach.c, {})],
    [{ ach: { seen: 'x' } }, d => assert.deepEqual(d.ach.seen, [])],
    [{ ach: 5 }, d => assert.equal(d.ach, null)],
  ];
  for (const [input, check] of bad) {
    const r = cleanLearner(input);
    assert.ok(r.problems.length > 0, JSON.stringify(input));
    check(r.data);
  }
  assert.ok(cleanLearner(null).problems.length > 0);
  assert.ok(cleanLearner([]).problems.length > 0);
});

test('every counter key ach.js writes passes the schema check', () => {
  const x = achContext([{ key: 'de', kind: 'vocab', lang: 'de', arts: true, dialogs: 1, words: [{ id: 'de:1|der Hund', set: '1', de: 'Hund', art: 'der' }],
    sets: [{ id: '1' }], verbs: [{ verb: 'sein', ids: ['de:conj:sein:ich'] }] }, { key: 'math', kind: 'math' }]);
  const now = new Date(2026, 11, 12, 7, 0);
  let c = {};
  for (const a of [{ ex: 'art', art: 'der' }, { ex: 'x-bg' }, { ex: 'bg-x', lang: 'fr', word: 'été' }]) {
    c = onAnswer(c, { clean: true, result: 'ok', kind: 'words', fmt: 'open', lang: 'de', fixed: true, now, ...a });
  }
  for (const k of ['listen', 'words', 'table']) c = onEvent(c, k, 'de');
  const R = { kind: 'words', ex: 'x-bg', course: 'de', lang: 'de', weak: true, total: 20, answered: 20, firstOk: 20, done: true, perfect: true,
    start: now, end: now, log: Array(20).fill(true), okWords: [], ids: [], tables: 0 };
  c = onRound(c, R, x).c;
  c = { ...c, ok0: 3 };
  const r = cleanLearner({ ach: { c } });
  assert.deepEqual(r.problems, []);
  assert.deepEqual(r.data.ach.c, c);
});

test('learnerOf keeps the learner fields only, without settings.track and ach.q', () => {
  const store = { version: 2, ...learner({ settings: { dir: 'x-bg', track: false }, ach: ach({ q: ['x'], seen: ['x'] }) }), dicts: { de: {} }, langConf: {}, profile: { id: 'p' } };
  const l = learnerOf(store);
  assert.deepEqual(Object.keys(l).sort(), ['ach', 'lang', 'math', 'okTotal', 'resets', 'setByLang', 'settings', 'stats']);
  assert.deepEqual(l.settings, { dir: 'x-bg' });
  assert.ok(!('q' in l.ach));
  assert.deepEqual(l.ach.seen, ['x']);
  assert.equal(learnerOf({ ...learner(), ach: null }).ach, null);
});

test('summarize: learned questions, correct answers, achievements', () => {
  const s = summarize(learner({ stats: { a: { c: 2, w: 1 }, b: { c: 1, w: 0 }, c: { c: 3, w: 3 }, d: { c: 5, w: 0 } }, okTotal: 30,
    ach: ach({ earned: { x: '2026-12-01T00:00:00.000Z', y: '2026-12-02T00:00:00.000Z' } }) }));
  assert.deepEqual(s, { learned: 2, okTotal: 30, achievements: 2 });
  assert.deepEqual(summarize(learner({ ach: null })), { learned: 0, okTotal: 0, achievements: 0 });
});

test('sameLearner ignores key order and device-only fields', () => {
  assert.ok(sameLearner({ ...learner(), settings: { a: 1, b: 2 } }, { ...learner(), settings: { b: 2, a: 1 } }));
  assert.ok(sameLearner({ ...learner(), settings: { a: 1, track: false } }, { ...learner(), settings: { a: 1 } }));
  assert.ok(!sameLearner(learner({ okTotal: 1 }), learner({ okTotal: 2 })));
  assert.ok(!sameLearner(learner(), null));
});

test('profile names: trimmed, 1-24 characters, no control characters; uniqueness ignores case', () => {
  assert.equal(profileName('  Сани '), 'Сани');
  assert.equal(profileName(''), null);
  assert.equal(profileName('   '), null);
  assert.equal(profileName('А'.repeat(24)), 'А'.repeat(24));
  assert.equal(profileName('А'.repeat(25)), null);
  assert.equal(profileName('a\u0000b'), null);
  assert.equal(profileName(7), null);
  assert.equal(nameKey('САНИ'), nameKey('сани'));
  assert.equal(nameKey('Й'), nameKey('Й'));
  assert.ok(EMOJI.length >= 8 && EMOJI.every(e => typeof e === 'string' && e.length > 0));
});

test('resetStats removes the entries under a prefix and records a dated marker', () => {
  const d = deepFreeze(learner({ stats: { 'math:mul:3x4': { c: 2, w: 0 }, 'math:mul:5x5': { c: 1, w: 1 }, 'de:1|der Hund': { c: 3, w: 0 } } }));
  const r = resetStats(d, 'math:mul:', '2026-12-13T10:00:00.000Z');
  assert.deepEqual(r.stats, { 'de:1|der Hund': { c: 3, w: 0 } });
  assert.deepEqual(r.resets, { 'math:mul:': '2026-12-13T10:00:00.000Z' });
});

test('a stats reset survives merging: the later marker wins and only its side keeps entries under the prefix', () => {
  const old = learner({ stats: { 'math:mul:3x4': { c: 5, w: 0 }, 'math:mul:2x2': { c: 2, w: 0 }, 'de:1|der Hund': { c: 1, w: 0 } } });
  const fresh = learner({ ...resetStats(old, 'math:mul:', '2026-12-13T10:00:00.000Z'), okTotal: 0 });
  fresh.stats = { ...fresh.stats, 'math:mul:2x2': { c: 1, w: 0 } }; // practised again after the reset
  for (const m of [mergeLearner(fresh, old), mergeLearner(old, fresh)]) {
    assert.deepEqual(m.stats, { 'de:1|der Hund': { c: 1, w: 0 }, 'math:mul:2x2': { c: 1, w: 0 } });
    assert.deepEqual(m.resets, { 'math:mul:': '2026-12-13T10:00:00.000Z' });
  }
  // A later reset on the other side wins in turn; the same marker on both sides keeps both sides' entries.
  const later = learner({ ...resetStats(fresh, 'math:mul:', '2026-12-14T10:00:00.000Z') });
  assert.deepEqual(mergeLearner(fresh, later).stats, { 'de:1|der Hund': { c: 1, w: 0 } });
  const twin = learner({ stats: { 'math:mul:9x9': { c: 2, w: 0 } }, resets: { 'math:mul:': '2026-12-13T10:00:00.000Z' } });
  assert.deepEqual(mergeLearner(fresh, twin).stats['math:mul:9x9'], { c: 2, w: 0 });
  assert.deepEqual(mergeLearner(fresh, twin).stats['math:mul:2x2'], { c: 1, w: 0 });
  assert.ok(sameLearner(mergeLearner(fresh, fresh), fresh));
});

test('schema check: reset markers are prefixes with ISO dates', () => {
  assert.deepEqual(cleanLearner({ resets: { 'math:mul:': '2026-12-13T10:00:00.000Z' } }).problems, []);
  assert.ok(cleanLearner({ resets: { 'math:mul:': 'today' } }).problems.length > 0);
  assert.deepEqual(cleanLearner({}).data.resets, {});
});

test('device-only: ach.retro and the current runs ach.c.run, ach.c.tnh are not saved and the device keeps its own', () => {
  const dev = learner({ ach: ach({ retro: ['ok-1'], c: { run: 2, runB: 9, tnh: 0, tnhB: 4 } }) });
  const l = learnerOf(dev);
  assert.ok(!('retro' in l.ach));
  assert.deepEqual(l.ach.c, { runB: 9, tnhB: 4 });
  const server = learnerOf(learner({ ach: ach({ retro: ['x'], c: { run: 30, runB: 30, tnh: 12, tnhB: 12 } }) }));
  const m = mergeLearner(dev, server);
  assert.deepEqual(m.ach.retro, ['ok-1']);
  assert.deepEqual(m.ach.c, { run: 2, runB: 30, tnh: 0, tnhB: 12 });
  assert.equal(mergeLearner(learner({ ach: ach({ retro: null }) }), server).ach.retro, null);
});

test('profile names: zero-width and direction characters are refused', () => {
  assert.equal(profileName('Сани\u200B'), null);
  assert.equal(profileName('\u202EСани'), null);
  assert.equal(profileName('Са\u200Dни'), null);
});

test('schema check: reset markers only for maths tables (math:<test>:), at most 32, dates in one form', () => {
  const at = '2026-12-13T10:00:00.000Z';
  for (const bad of ['', 'de:', 'math:', 'math:mul', 'math:Mul:', 'math:mul:3x4', 'x'.repeat(40)]) {
    const r = cleanLearner({ resets: { [bad]: at } });
    assert.ok(r.problems.length > 0, JSON.stringify(bad));
    assert.deepEqual(r.data.resets, {}, JSON.stringify(bad));
  }
  const many = Object.fromEntries(Array.from({ length: 33 }, (_, i) => [`math:t${i}:`, `2026-12-${String(i % 28 + 1).padStart(2, '0')}T10:00:00.000Z`]));
  const r = cleanLearner({ resets: many });
  assert.ok(r.problems.length > 0);
  assert.equal(Object.keys(r.data.resets).length, 32);
  assert.deepEqual(cleanLearner({ resets: { 'math:mul:': '2026-12-13T10:00:00Z' } }).data.resets, { 'math:mul:': at });
});

test('a reset marker outside the maths shape clears nothing in a merge', () => {
  const words = learner({ stats: { 'de:1|der Hund': { c: 3, w: 0 }, 'math:mul:2x2': { c: 2, w: 0 } } });
  const evil = learner({ resets: { '': '9999-12-31T23:59:59.000Z', 'de:': '9999-12-31T23:59:59.000Z' } });
  assert.deepEqual(mergeLearner(evil, words).stats, words.stats);
  assert.deepEqual(mergeLearner(words, evil).stats, words.stats);
});

test('merging a copy with many reset markers and many ids takes time linear in its size', () => {
  const resets = {}, stats = {};
  for (let i = 0; i < 12000; i++) resets['math:r' + i + ':'] = '2026-01-01T00:00:00.000Z';
  for (let i = 0; i < 21000; i++) stats['math:mul:' + i] = { c: 1, w: 0 };
  const a = learner({ resets, stats }), b = learner({ stats: { ...stats, extra: { c: 1, w: 0 } } });
  const t = Date.now();
  mergeLearner(a, b);
  mergeLearner(b, a);
  assert.ok(Date.now() - t < 3000, `took ${Date.now() - t} ms`);
});

test('a joining device does not bring its own older reset into the profile', () => {
  const profile = learner({ stats: { 'math:mul:6x7': { c: 2, w: 0 }, 'math:mul:8x8': { c: 3, w: 0 } }, okTotal: 5,
    ach: ach({ earned: { 'mt-6': '2026-12-19T10:00:00.000Z' } }) });
  const device = learner({ ...resetStats(learner({ stats: { 'math:mul:2x2': { c: 1, w: 0 }, 'de:1|der Hund': { c: 2, w: 0 } } }), 'math:mul:', '2026-12-01T10:00:00.000Z'), okTotal: 2 });
  for (const first of [false, true]) {
    const m = joinLearner(device, profile, first);
    assert.deepEqual(m.stats, { 'de:1|der Hund': { c: 2, w: 0 }, 'math:mul:6x7': { c: 2, w: 0 }, 'math:mul:8x8': { c: 3, w: 0 } });
    assert.deepEqual(m.resets, {});
  }
});
