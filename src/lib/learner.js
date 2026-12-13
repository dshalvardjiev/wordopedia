// The learner's own data (progress, achievements, choices) as it is saved to a profiles server, merged and checked.
// Pure module: used by the app (App.jsx, store.js, profiles.js) and by profiles/server.mjs. See docs/profiles.md.
import { isLearned } from './progress.js';

// Pictures a profile can have; the server accepts only these.
export const EMOJI = ['🦊', '🐼', '🐯', '🐸', '🐙', '🦄', '🐝', '🐢', '🦉', '🐬', '🐨', '🦁', '🐧', '🐞', '🌻', '🚀'];
const NAME_MAX = 24;

// A profile name, trimmed, or null when it is empty, longer than 24 characters or contains control or format characters
// (zero-width and direction marks would let two names look the same).
export function profileName(raw) {
  if (typeof raw !== 'string') return null;
  const name = raw.normalize('NFC').trim();
  const n = [...name].length;
  return n >= 1 && n <= NAME_MAX && !/[\p{Cc}\p{Cf}]/u.test(name) ? name : null;
}
// Two names that differ only in case or Unicode form are the same name.
export const nameKey = name => name.normalize('NFC').toLocaleLowerCase('bg');

// Keys that would reach an object's prototype when assigned.
const BAD_KEY = new Set(['__proto__', 'constructor', 'prototype']);
const isObj = x => !!x && typeof x === 'object' && !Array.isArray(x);
const ownKeys = o => (isObj(o) ? Object.keys(o).filter(k => !BAD_KEY.has(k)) : []);
const isCount = x => Number.isSafeInteger(x) && x >= 0;
const isDay = x => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x);
const isIso = x => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/.test(x) && !isNaN(Date.parse(x));
const isStr = (x, max) => typeof x === 'string' && x.length <= max;
const isStrList = x => Array.isArray(x) && x.length <= 2000 && x.every(v => isStr(v, 200));
const ID_MAX = 200;
// Reset markers (resetStats): only for a maths table, the one kind of progress the app clears, and only a few.
const RESET_KEY = /^math:[a-z0-9-]+:$/;
const RESET_OF = /^math:[a-z0-9-]+:/; // the reset prefix of a question id
const RESETS_MAX = 32;

// Achievement counters (ach.js) and the type of each; the schema check refuses any other key.
const COUNT = 'count', DAY = 'day', LIST = 'list';
const COUNTERS = {
  ok0: COUNT, run: COUNT, runB: COUNT, pf: COUNT, fin: COUNT, weak: COUNT, st: COUNT, stB: COUNT, dt: COUNT, wb: COUNT,
  art: COUNT, der: COUNT, die: COUNT, das: COUNT, xbg: COUNT, bgx: COUNT, typed: COUNT, tnh: COUNT, tnhB: COUNT,
  acc: COUNT, fix: COUNT, listen: COUNT, table: COUNT, words: COUNT,
  d: DAY, wk: DAY, crs: LIST,
  pfd: v => isObj(v) && isDay(v.d) && isCount(v.n) && { d: v.d, n: v.n },
  tl: v => isObj(v) && isDay(v.d) && isStrList(v.l) && { d: v.d, l: [...v.l] },
  ex: v => isObj(v) && ownKeys(v).every(k => isStrList(v[k])) && Object.fromEntries(ownKeys(v).map(k => [k, [...v[k]]])),
};
const checkCounter = (type, v) => (type === COUNT ? isCount(v) && v : type === DAY ? isDay(v) && v : type === LIST ? isStrList(v) && [...v] : type(v));

// A flat object whose values pass ok (settings, setByLang, maths settings); bad entries are left out.
function flat(o, ok, name, problems) {
  if (o === undefined || o === null) return {};
  if (!isObj(o)) { problems.push(name + ': not an object'); return {}; }
  const out = {};
  for (const k of ownKeys(o)) {
    if (k.length <= ID_MAX && ok(o[k])) out[k] = Array.isArray(o[k]) ? [...o[k]] : o[k];
    else problems.push(`${name}.${k.slice(0, 40)}: invalid`);
  }
  return out;
}
const isPrim = v => v === null || typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v)) || isStr(v, 200);
const isMathValue = v => isPrim(v) || (Array.isArray(v) && v.length <= 50 && v.every(isPrim));

function cleanAch(a, problems) {
  if (a === undefined || a === null) return null;
  if (!isObj(a)) { problems.push('ach: not an object'); return null; }
  const earned = flat(a.earned, isIso, 'ach.earned', problems);
  const list = (v, name) => { if (v === undefined) return []; if (isStrList(v)) return [...v]; problems.push(name + ': invalid'); return []; };
  const c = {};
  if (a.c !== undefined && !isObj(a.c)) problems.push('ach.c: not an object');
  for (const k of ownKeys(a.c)) {
    const v = Object.hasOwn(COUNTERS, k) && checkCounter(COUNTERS[k], a.c[k]);
    if (v === false) problems.push(`ach.c.${k.slice(0, 40)}: invalid`); else c[k] = v;
  }
  let retro = null;
  if (a.retro !== undefined && a.retro !== null) { if (isStrList(a.retro)) retro = [...a.retro]; else problems.push('ach.retro: invalid'); }
  const out = { earned, seen: list(a.seen, 'ach.seen'), c };
  if (a.q !== undefined) out.q = list(a.q, 'ach.q');
  out.retro = retro;
  return out;
}

// Valid markers with their dates in one form (toISOString); beyond RESETS_MAX the latest are kept.
function cleanResets(r, problems) {
  if (r === undefined || r === null) return {};
  if (!isObj(r)) { problems.push('resets: not an object'); return {}; }
  const ok = [];
  for (const k of ownKeys(r)) {
    if (RESET_KEY.test(k) && isIso(r[k])) ok.push([k, new Date(r[k]).toISOString()]);
    else problems.push(`resets.${k.slice(0, 40)}: invalid`);
  }
  if (ok.length > RESETS_MAX) {
    problems.push(`resets: more than ${RESETS_MAX}`);
    ok.sort((a, b) => (a[1] < b[1] ? 1 : a[1] > b[1] ? -1 : 0));
    ok.length = RESETS_MAX;
  }
  return Object.fromEntries(ok);
}

// The schema check: learner data with every field of the right type and size, missing fields filled in, entries that
// fail left out and listed in problems (the server refuses data with problems; the app keeps what passes).
export function cleanLearner(x) {
  const problems = [];
  if (!isObj(x)) return { data: cleanLearner({}).data, problems: ['not an object'] };
  const stats = {};
  if (x.stats !== undefined && !isObj(x.stats)) problems.push('stats: not an object');
  for (const id of ownKeys(x.stats)) {
    const v = x.stats[id];
    const c = isObj(v) ? v.c ?? 0 : -1, w = isObj(v) ? v.w ?? 0 : -1;
    if (id.length <= ID_MAX && isCount(c) && isCount(w)) stats[id] = { c, w };
    else problems.push(`stats.${id.slice(0, 40)}: invalid`);
  }
  let lang = null;
  if (x.lang !== undefined && x.lang !== null) { if (isStr(x.lang, 64)) lang = x.lang; else problems.push('lang: invalid'); }
  let okTotal = 0;
  if (x.okTotal !== undefined) { if (isCount(x.okTotal)) okTotal = x.okTotal; else problems.push('okTotal: invalid'); }
  return {
    data: {
      lang,
      settings: flat(x.settings, isPrim, 'settings', problems),
      setByLang: flat(x.setByLang, v => isStr(v, ID_MAX), 'setByLang', problems),
      stats,
      math: flat(x.math, isMathValue, 'math', problems),
      okTotal,
      resets: cleanResets(x.resets, problems),
      ach: cleanAch(x.ach, problems),
    },
    problems,
  };
}

// The part of the store that is saved to the server. Device-only, never saved: settings.track (the parent's consent to
// usage statistics), ach.q (the next result screen's list), ach.retro (the Retro panel, until it is closed here) and
// the current runs ach.c.run and ach.c.tnh (they drop to 0 on a mistake, which a merge by maximum would undo).
const DEVICE_COUNTERS = ['run', 'tnh'];
export function learnerOf(st) {
  const settings = { ...st.settings };
  delete settings.track;
  let ach = null;
  if (st.ach) {
    ach = { ...st.ach, c: { ...st.ach.c } };
    delete ach.q;
    delete ach.retro;
    DEVICE_COUNTERS.forEach(k => delete ach.c[k]);
  }
  return { lang: st.lang ?? null, settings, setByLang: st.setByLang || {}, stats: st.stats || {}, math: st.math || {}, okTotal: st.okTotal || 0,
    resets: st.resets || {}, ach };
}

// ----- merge -----
const union = (a = [], b = []) => [...new Set([...a, ...b])];
const later = (a, b) => (b > a ? b : a);
// Values of one side over the other's, key by key (own keys only).
function over(pref = {}, other = {}) {
  const out = {};
  for (const k of ownKeys(other)) out[k] = other[k];
  for (const k of ownKeys(pref)) out[k] = pref[k];
  return out;
}
// Unlisted counters: numbers the larger, strings (days) the later, lists a union, objects key by key.
function deepMax(a, b) {
  if (a === undefined) return b;
  if (b === undefined) return a;
  if (typeof a === 'number' && typeof b === 'number') return Math.max(a, b);
  if (typeof a === 'string' && typeof b === 'string') return later(a, b);
  if (Array.isArray(a) && Array.isArray(b)) return union(a, b);
  if (isObj(a) && isObj(b)) {
    const out = {};
    for (const k of union(ownKeys(a), ownKeys(b))) out[k] = deepMax(a[k], b[k]);
    return out;
  }
  return a;
}
// A group of counters that belongs to one day or week: the side with the later date as a unit; on the same date both.
function byDate(a, b, key, same) {
  if (!a || !a[key]) return b;
  if (!b || !b[key]) return a;
  return a[key] === b[key] ? same(a, b) : a[key] > b[key] ? a : b;
}
function mergeCounters(a = {}, b = {}) {
  const c = deepMax(a, b);
  const day = byDate(a.d && a, b.d && b, 'd', (x, y) => ({ d: x.d, st: Math.max(x.st || 0, y.st || 0) }));
  if (day) { c.d = day.d; if (day.st !== undefined) c.st = day.st; }
  const week = byDate(a.wk && a, b.wk && b, 'wk', (x, y) => ({ wk: x.wk, wb: (x.wb || 0) | (y.wb || 0) }));
  if (week) { c.wk = week.wk; if (week.wb !== undefined) c.wb = week.wb; }
  if (a.pfd || b.pfd) c.pfd = { ...byDate(a.pfd, b.pfd, 'd', (x, y) => ({ d: x.d, n: Math.max(x.n, y.n) })) };
  if (a.tl || b.tl) { const t = byDate(a.tl, b.tl, 'd', (x, y) => ({ d: x.d, l: union(x.l, y.l) })); c.tl = { d: t.d, l: [...t.l] }; }
  return c;
}
function mergeAch(a, b) {
  if (!a && !b) return null;
  if (!a || !b) return mergeAch(a || b, {});
  const earned = over(a.earned, b.earned);
  for (const k of ownKeys(a.earned)) if (Object.hasOwn(b.earned || {}, k) && b.earned[k] < earned[k]) earned[k] = b.earned[k];
  const out = { earned, seen: union(a.seen, b.seen), c: mergeCounters(a.c, b.c) };
  if (a.q || b.q) out.q = union(a.q, b.q);
  out.retro = a.retro ? [...a.retro] : b.retro ? [...b.retro] : null;
  return out;
}

// Two copies of one learner's data combined: progress and achievements the larger or both; choices (language,
// settings, word lists, maths) from preferred, the other's where preferred has none. The one exception to "the larger":
// a maths-table reset (resetStats) clears that table on every copy, including answers a copy gave before it saw the
// reset; for each reset prefix the later marker is kept, and only the side carrying it keeps entries under that
// prefix. Reads only own keys and never writes to its inputs.
export function mergeLearner(pref, other) {
  if (!other) return mergeLearner(pref, {});
  if (!pref) return mergeLearner({}, other);
  const own = (o, k) => (o && Object.hasOwn(o, k) ? o[k] : undefined);
  const resets = {};
  for (const k of union(ownKeys(pref.resets), ownKeys(other.resets))) resets[k] = later(own(pref.resets, k) || '', own(other.resets, k) || '');
  const kept = (side, id) => {
    const p = RESET_OF.exec(id);
    return !p || !Object.hasOwn(resets, p[0]) || own(side.resets, p[0]) === resets[p[0]];
  };
  const stats = {};
  for (const id of union(ownKeys(pref.stats), ownKeys(other.stats))) {
    const a = kept(pref, id) ? own(pref.stats, id) : undefined, b = kept(other, id) ? own(other.stats, id) : undefined;
    if (!a && !b) continue;
    stats[id] = { c: Math.max((a && a.c) || 0, (b && b.c) || 0), w: Math.max((a && a.w) || 0, (b && b.w) || 0) };
  }
  return {
    lang: pref.lang ?? other.lang ?? null,
    settings: over(pref.settings, other.settings),
    setByLang: over(pref.setByLang, other.setByLang),
    stats,
    math: over(pref.math, other.math),
    okTotal: Math.max(pref.okTotal || 0, other.okTotal || 0),
    resets,
    ach: mergeAch(pref.ach, other.ach),
  };
}

// For the scoreboard: questions learned, correct answers ever, achievements earned.
export function summarize(data) {
  return {
    learned: Object.values(data.stats || {}).filter(isLearned).length,
    okTotal: data.okTotal || 0,
    achievements: data.ach ? Object.keys(data.ach.earned || {}).length : 0,
  };
}

// The same saved content (device-only fields and key order do not count).
const canon = x => (Array.isArray(x) ? x.map(canon) : isObj(x) ? Object.fromEntries(Object.keys(x).sort().map(k => [k, canon(x[k])])) : x);
export const sameLearner = (a, b) => !!a && !!b && JSON.stringify(canon(learnerOf(a))) === JSON.stringify(canon(learnerOf(b)));

// Clears the progress of every question whose id starts with prefix (e.g. 'math:mul:'), with a dated marker (at: ISO
// date) so that merging with an older copy does not bring the entries back. Returns the new {stats, resets}.
export function resetStats(data, prefix, at) {
  const stats = {};
  for (const id of ownKeys(data.stats)) if (!id.startsWith(prefix)) stats[id] = data.stats[id];
  return { stats, resets: { ...over(data.resets), [prefix]: at } };
}

// A device's data joining a profile (the first profile chosen on the device): profileFirst when the profile's choices
// win (the device has no language yet). The device's reset markers stay behind: its own stats already reflect them,
// and they must not clear the profile's answers, which may be newer.
export function joinLearner(device, profile, profileFirst) {
  const d = { ...device, resets: {} };
  return profileFirst ? mergeLearner(profile, d) : mergeLearner(d, profile);
}
