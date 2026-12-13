// Spelling exercise (Правопис): missing letters filled from tiles, or typical mistakes found by tapping. Pure: everything
// is computed from the word, the language's tables (langs.js `spell`) and a seed, so a question never changes.
import { splitArticle, normApos } from './langs.js';

// Progress id per format, so spelling never changes a word's translation progress:
// "de:2026-11|der Hund" -> "de:spell:gaps:2026-11|der Hund".
export const spellId = (w, fmt) => { const i = w.id.indexOf(':'); return `${w.id.slice(0, i)}:spell:${fmt}:${w.id.slice(i + 1)}`; };
export const spellFmt = id => id.split(':')[2];

export function seedOf(...parts) {
  let h = 2166136261;
  for (const ch of parts.join('|')) h = Math.imul(h ^ ch.codePointAt(0), 16777619);
  return h >>> 0;
}
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const shuffle = (a, r) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

const LETTER = /\p{L}/u;
const lc = ch => ch.toLowerCase();
const same = (a, b) => a !== undefined && b !== undefined && lc(a) === lc(b);
// Case of `like` on `ch`; null when the other case is not one letter (ß has no single capital).
const caseOf = (ch, like) => { const x = like === lc(like) ? lc(ch) : ch.toUpperCase(); return x.length === 1 ? x : null; };

export const letterSlots = t => Array.from({ length: t.length }, (_, i) => i).filter(i => LETTER.test(t[i]));

// Letters that are easy to get wrong: the language's own (umlauts, accents, ie, ck…) and every doubled letter.
function trickySlots(t, L) {
  const out = new Set();
  if (L.spell) for (const m of t.matchAll(new RegExp(L.spell.tricky, 'giu'))) for (let i = 0; i < m[0].length; i++) out.add(m.index + i);
  for (let i = 1; i < t.length; i++) if (LETTER.test(t[i]) && same(t[i - 1], t[i])) { out.add(i - 1); out.add(i); }
  return out;
}

// About one letter in three, at least 1 and at most 4, tricky letters first; sorted positions in t.
export function pickGaps(t, L, seed) {
  const r = rng(seed), slots = letterSlots(t), tricky = trickySlots(t, L);
  const n = Math.max(1, Math.min(4, Math.round(slots.length / 3)));
  const pick = [...shuffle(slots.filter(i => tricky.has(i)), r), ...shuffle(slots.filter(i => !tricky.has(i)), r)];
  return pick.slice(0, n).sort((a, b) => a - b);
}

// Look-alike letters for any language; a language's table (langs.js `spell.look`) comes first.
const LOOK = { a: 'eo', b: 'dp', c: 'ks', d: 'bt', e: 'ai', f: 'tv', g: 'qj', h: 'kn', i: 'lj', j: 'ig', k: 'ch', l: 'it', m: 'nw',
  n: 'mu', o: 'ae', p: 'bq', q: 'pg', r: 'nt', s: 'zc', t: 'fd', u: 'nv', v: 'uw', w: 'vm', x: 'ks', y: 'ij', z: 'sx' };
const ALPHABET = 'abcdefghijklmnopqrstuvwxyz';

// Tiles for the gaps: every missing letter as often as it is missing, plus 3 (4 from three gaps on) look-alikes that
// are none of the missing letters; shuffled.
export function tilesFor(t, gaps, L, seed) {
  const r = rng(seed ^ 0x5bd1e995), missing = gaps.map(i => t[i]), taken = new Set(missing.map(lc));
  const want = missing.length <= 2 ? 3 : 4, extra = [];
  const add = ch => { if (ch && !taken.has(lc(ch))) { taken.add(lc(ch)); extra.push(ch); } };
  const looks = shuffle(missing.flatMap(m => [...(((L.spell && L.spell.look[lc(m)]) || '') + (LOOK[lc(m)] || ''))].map(ch => caseOf(ch, m))), r);
  looks.forEach(ch => extra.length < want && add(ch));
  const like = missing.every(m => m !== lc(m)) ? missing[0] : 'a';
  shuffle([...ALPHABET + (L.keys || []).join('')], r).forEach(ch => extra.length < want && add(caseOf(ch, like)));
  return shuffle([...missing, ...extra], r);
}

const nextEmpty = (filled, from) => {
  for (let d = 1; d <= filled.length; d++) { const k = (from + d) % filled.length; if (!filled[k]) return k; }
  return -1;
};
// A tile tapped. st: {filled: letter per gap ('' while empty), sel: the selected gap}. r: 'fill' (the selected gap takes
// it; the selection moves to the next empty gap), 'other' (it belongs to another empty gap; nothing changes) or 'wrong'.
export function tapTile(t, gaps, st, ch) {
  if (st.sel >= 0 && !st.filled[st.sel] && t[gaps[st.sel]] === ch) {
    const filled = st.filled.map((c, k) => (k === st.sel ? ch : c)), sel = nextEmpty(filled, st.sel);
    return { st: { filled, sel }, r: 'fill', done: sel < 0 };
  }
  return { st, r: st.filled.some((c, k) => !c && t[gaps[k]] === ch) ? 'other' : 'wrong', done: false };
}

// Every correct spelling of a course: words, alternatives and plurals, with and without their article.
export function othersOf(words, L) {
  const out = new Set();
  for (const w of words) for (const x of [w.de, ...w.alt, ...(w.pl ? [w.pl] : [])]) { out.add(normApos(x)); out.add(normApos(splitArticle(L, x).word)); }
  return out;
}

const VOWEL = /[aeiouyäöüàâéèêëîïôùûœ]/i;
const DOUBLE = 'bcdfgklmnprst';
// Possible single mistakes of w.de: {at, len, to} replaces len letters at `at` with `to`. Never a deletion; every wrong
// letter stays visible.
function candidates(w, L) {
  const t = w.de, low = t.toLowerCase(), sp = L.spell || {}, out = [];
  if (low.length !== t.length) return out;
  const isL = i => i >= 0 && i < t.length && LETTER.test(t[i]);
  const start = i => !isL(i - 1), end = i => !isL(i + 1);
  const inRun = i => same(t[i - 1], t[i]) || same(t[i + 1], t[i]);
  for (const [from, to] of sp.mistakes || []) {
    for (let i = low.indexOf(from); i >= 0; i = low.indexOf(from, i + 1)) {
      if ((to.length > from.length && start(i)) || (from.length === 1 && inRun(i))) continue;
      const first = caseOf(to[0], t[i]);
      if (first) out.push({ at: i, len: from.length, to: first + to.slice(1) });
    }
  }
  for (const [from, to] of sp.final || []) for (let i = 0; i < t.length; i++) if (t[i] === from && end(i) && !start(i) && !inRun(i)) out.push({ at: i, len: 1, to });
  for (let i = 1; i < t.length; i++) if (DOUBLE.includes(t[i]) && !start(i) && VOWEL.test(t[i - 1]) && !inRun(i)) out.push({ at: i, len: 1, to: t[i] + t[i] });
  if (L.capNouns && w.type === 'n' && t[0] !== lc(t[0])) out.push({ at: 0, len: 1, to: lc(t[0]) });
  // Without a table of its own, a language gets two neighbouring letters swapped.
  if (!sp.mistakes) for (let i = 1; i < t.length - 1; i++) if (isL(i) && isL(i + 1) && !start(i) && !same(t[i], t[i + 1])) out.push({ at: i, len: 2, to: t[i + 1] + t[i] });
  return out;
}
function apply(t, list) {
  let shown = '', pos = 0;
  const spans = [];
  for (const c of list) {
    shown += t.slice(pos, c.at);
    spans.push({ from: shown.length, to: shown.length + c.to.length, orig: t.slice(c.at, c.at + c.len) });
    shown += c.to; pos = c.at + c.len;
  }
  return { shown: shown + t.slice(pos), spans };
}
// A real misspelling, and each mistake told apart from its neighbours: no span starts or ends beside the same letter.
const valid = (m, w, others) => m.shown !== w.de && !others.has(m.shown)
  && m.spans.every(s => !same(m.shown[s.from - 1], m.shown[s.from]) && !same(m.shown[s.to], m.shown[s.to - 1]));

const MIN_TWO = 7; // letters from which a word gets two mistakes
const singles = (w, L, others) => candidates(w, L).map(c => apply(w.de, [c])).filter(m => valid(m, w, others));
function pairs(w, L, others) {
  if (letterSlots(w.de).length < MIN_TWO) return [];
  const cs = candidates(w, L).sort((a, b) => a.at - b.at), out = [];
  for (let i = 0; i < cs.length; i++) for (let j = i + 1; j < cs.length; j++) {
    if (cs[i].at + cs[i].len >= cs[j].at) continue;
    const m = apply(w.de, [cs[i], cs[j]]);
    if (valid(m, w, others)) out.push(m);
  }
  return out;
}

// The word w.de with two typical mistakes (one for short words, or when two are impossible): {shown, spans: [{from, to,
// orig}]}, spans in `shown`, in order, never touching; null when no mistake makes a word that is not a correct spelling
// in others (othersOf).
export function misspell(w, L, seed, others) {
  const p = pairs(w, L, others), list = p.length ? p : singles(w, L, others);
  return list.length ? list[Math.floor(rng(seed)() * list.length)] : null;
}
export const canMisspell = (w, L, others) => singles(w, L, others).length > 0 || pairs(w, L, others).length > 0;

export const spanAt = (spans, i) => spans.findIndex(s => i >= s.from && i < s.to);
