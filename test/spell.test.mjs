import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseDictionary } from '../src/lib/dictionary.js';
import { coursesFrom, courseL } from '../src/lib/courses.js';
import { LANGS, splitArticle, normApos } from '../src/lib/langs.js';
import { spellId, spellFmt, seedOf, letterSlots, pickGaps, tilesFor, tapTile, othersOf, misspell, canMisspell, spanAt } from '../src/lib/spell.js';

const DICT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'dictionary');
const conf = JSON.parse(fs.readFileSync(path.join(DICT, 'languages.json'), 'utf8'));
// Every course of languages.json, switched on or not, with its words parsed by the app's own parser.
const COURSES = coursesFrom(conf).map(c => {
  const L = courseL(c);
  const file = path.join(DICT, c.path, 'words.csv');
  return { L, file, words: fs.existsSync(file) ? parseDictionary(fs.readFileSync(file, 'utf8'), L).words : [] };
});
const SEEDS = [1, 2, 3, 7, 42, 1234];
const LETTER = /\p{L}/u;
const lower = s => s.toLowerCase();
// Correct spellings of a course, computed here independently of spell.js: every word, alternative and plural, as
// written and without its article.
const formsOf = (L, words) => new Set(words.flatMap(w => [w.de, ...w.alt, ...(w.pl ? [w.pl] : [])].flatMap(x => [normApos(x), normApos(splitArticle(L, x).word)])));
const counts = list => list.reduce((m, x) => m.set(x, (m.get(x) || 0) + 1), new Map());
// A small deterministic generator for the tap sequences (not the one under test).
const lcg = s => () => ((s = (Math.imul(s, 1103515245) + 12345) >>> 0) / 4294967296);
const de = { ...LANGS.de, key: 'de', path: 'de' }, fr = { ...LANGS.fr, key: 'fr', path: 'fr' }, en = { ...LANGS.en, key: 'en', path: 'en' };
const word = (L, deText, over = {}) => ({ id: `${L.key}:x|${deText}`, lang: L.key, set: 'x', art: '', de: deText, bg: ['дума'], type: 'o', pl: '', alt: [], note: '', ...over });

test('every words.csv under dictionary/ is covered', () => {
  const found = [];
  const walk = d => fs.readdirSync(d, { withFileTypes: true }).forEach(e => {
    const p = path.join(d, e.name);
    if (e.isDirectory()) walk(p); else if (e.name === 'words.csv') found.push(p);
  });
  walk(DICT);
  assert.deepEqual(found.sort(), COURSES.map(c => c.file).filter(f => fs.existsSync(f)).sort());
  assert.ok(COURSES.reduce((n, c) => n + c.words.length, 0) > 800);
});

test('spell ids: per format, separate from the word id, format read back', () => {
  const w = { id: 'en-elementary:2026-11|Christmas tree' };
  assert.equal(spellId(w, 'gaps'), 'en-elementary:spell:gaps:2026-11|Christmas tree');
  assert.equal(spellId({ id: "fr:Maison|l'âne" }, 'errors'), "fr:spell:errors:Maison|l'âne");
  assert.equal(spellFmt(spellId(w, 'errors')), 'errors');
  assert.equal(spellFmt(spellId(w, 'gaps')), 'gaps');
  assert.notEqual(spellId(w, 'gaps'), w.id);
});

test('letter slots: never spaces, hyphens, apostrophes or punctuation', () => {
  const at = t => letterSlots(t).map(i => t[i]).join('');
  assert.equal(at("s'habiller"), 'shabiller');
  assert.equal(at('quel temps fait-il ?'), 'queltempsfaitil');
  assert.equal(at('Ski fahren'), 'Skifahren');
  assert.equal(at('Wer?'), 'Wer');
  assert.equal(at('âne'), 'âne');
  assert.equal(at('œuf'), 'œuf');
});

test('missing letters, every real word and seed: gaps on letters only, tiles hold the missing letters, every tap sequence finishes', () => {
  let checked = 0;
  for (const { L, words } of COURSES) for (const w of words) for (const seed of SEEDS) {
    const t = w.de, gaps = pickGaps(t, L, seed);
    const where = `${L.key} ${t} seed ${seed}`;
    assert.ok(gaps.length >= 1 && gaps.length <= 4, where);
    assert.deepEqual(gaps, [...new Set(gaps)].sort((a, b) => a - b), where);
    gaps.forEach(i => assert.ok(i >= 0 && i < t.length && LETTER.test(t[i]), `${where}: gap ${i}`));
    const missing = gaps.map(i => t[i]);
    const tiles = tilesFor(t, gaps, L, seed);
    const have = counts(tiles), need = counts(missing);
    need.forEach((n, ch) => assert.ok((have.get(ch) || 0) === n, `${where}: tile ${ch}`));
    tiles.filter(ch => !need.has(ch)).forEach(ch => assert.ok(!missing.map(lower).includes(lower(ch)), `${where}: distractor ${ch}`));
    assert.ok(tiles.length > missing.length, `${where}: no distractor`);
    // Random taps, with random box selections in between: always finishes, the unused tiles always cover the empty boxes.
    for (let run = 0; run < 3; run++) {
      const rnd = lcg(seed * 31 + run);
      let st = { filled: gaps.map(() => ''), sel: 0 }, done = false;
      const used = new Set();
      for (let step = 0; step < 400 && !done; step++) {
        if (rnd() < 0.2) {
          const empty = st.filled.map((c, k) => (c ? -1 : k)).filter(k => k >= 0);
          st = { ...st, sel: empty[Math.floor(rnd() * empty.length)] };
          continue;
        }
        const free = tiles.map((_, k) => k).filter(k => !used.has(k));
        const k = free[Math.floor(rnd() * free.length)];
        const r = tapTile(t, gaps, st, tiles[k]);
        if (r.r === 'fill') used.add(k);
        else assert.deepEqual(r.st, st, `${where}: ${r.r} changed the boxes`);
        st = r.st; done = r.done;
        const left = counts(gaps.filter((_, j) => !st.filled[j]).map(i => t[i]));
        const free2 = counts(tiles.filter((_, j) => !used.has(j)));
        left.forEach((n, ch) => assert.ok((free2.get(ch) || 0) >= n, `${where}: ${ch} can no longer be placed`));
      }
      assert.ok(done, `${where}: did not finish`);
      assert.deepEqual(st.filled, missing, where);
    }
    checked++;
  }
  assert.ok(checked > 5000);
});

test('tile taps: right letter fills the selected box, a letter of another box only shakes, any other letter is a wrong try', () => {
  const t = 'Hund', gaps = [1, 3]; // u, d
  const st = { filled: ['', ''], sel: 0 };
  assert.equal(tapTile(t, gaps, st, 'd').r, 'other');
  assert.equal(tapTile(t, gaps, st, 't').r, 'wrong');
  const a = tapTile(t, gaps, st, 'u');
  assert.deepEqual(a, { st: { filled: ['u', ''], sel: 1 }, r: 'fill', done: false });
  const b = tapTile(t, gaps, a.st, 'd');
  assert.deepEqual(b, { st: { filled: ['u', 'd'], sel: -1 }, r: 'fill', done: true });
  // Filling a box picked out of order moves on to the first empty box after it, then wraps around.
  const c = tapTile(t, gaps, { filled: ['', ''], sel: 1 }, 'd');
  assert.deepEqual(c.st, { filled: ['', 'd'], sel: 0 });
});

test('find the mistakes, every real word and seed: a real misspelling, spans map back, disjoint and not touching', () => {
  let words = 0, two = 0, none = [];
  for (const { L, words: list } of COURSES) {
    if (!list.length) continue;
    const forms = formsOf(L, list), others = othersOf(list, L);
    assert.deepEqual([...others].sort(), [...forms].sort(), `${L.key}: othersOf`);
    for (const w of list) {
      const able = canMisspell(w, L, others);
      if (!able) none.push(`${L.key} ${w.de}`);
      for (const seed of SEEDS) {
        const m = misspell(w, L, seed, others);
        const where = `${L.key} ${w.de} seed ${seed}`;
        assert.equal(m !== null, able, `${where}: canMisspell disagrees`);
        if (!m) continue;
        const { shown, spans } = m;
        assert.notEqual(shown, w.de, where);
        assert.ok(!forms.has(shown), `${where}: ${shown} is a correct spelling in the course`);
        assert.ok(spans.length === 1 || spans.length === 2, where);
        if (spans.length === 2) two++;
        let back = shown, prev = -1;
        for (const s of spans) {
          assert.ok(s.from < s.to && s.from > prev, `${where}: span ${s.from}-${s.to} overlaps or touches the one before`);
          assert.ok([...shown.slice(s.from, s.to)].every(ch => LETTER.test(ch)), `${where}: span on a non-letter`);
          prev = s.to;
        }
        for (const s of [...spans].reverse()) back = back.slice(0, s.from) + s.orig + back.slice(s.to);
        assert.equal(back, w.de, `${where}: spans do not map back (${shown})`);
        // The letters outside the spans are the word's own letters, in order.
        for (let i = 0; i < shown.length; i++) assert.equal(spanAt(spans, i) >= 0, spans.some(s => i >= s.from && i < s.to), where);
        words++;
      }
    }
  }
  assert.ok(words > 5000);
  assert.ok(two > 500, `only ${two} questions with two mistakes`);
  assert.ok(none.length < 20, `words without a mistake: ${none.join(', ')}`);
});

test('mistake kinds: German umlauts, ß, ie/ei, final consonants, lower-case nouns; French accents', () => {
  const kinds = (L, w) => new Set(Array.from({ length: 300 }, (_, seed) => misspell(w, L, seed, new Set()).shown));
  assert.ok(kinds(de, word(de, 'Fuß', { type: 'n', art: 'der' })).has('Fuss'));
  assert.ok(kinds(de, word(de, 'Fuß', { type: 'n', art: 'der' })).has('fuß'));
  assert.ok(kinds(de, word(de, 'Tür', { type: 'n', art: 'die' })).has('Tur'));
  assert.ok(kinds(de, word(de, 'Brief', { type: 'n', art: 'der' })).has('Breif'));
  assert.ok(kinds(de, word(de, 'Hund', { type: 'n', art: 'der' })).has('Hunt'));
  // Not a noun: no lower-case mistake.
  for (const shown of kinds(de, word(de, 'Wer?'))) assert.notEqual(shown[0], 'w');
  assert.ok(kinds(fr, word(fr, 'élève', { type: 'n', art: "l'" })).has('eleve') || kinds(fr, word(fr, 'élève', { type: 'n', art: "l'" })).has('elève'));
  // z -> tz never at the start of a word.
  for (const shown of kinds(de, word(de, 'Zug', { type: 'n', art: 'der' }))) assert.ok(!shown.startsWith('Tz'), shown);
});

test('no valid mistake: one mistake when two are impossible, left out when none is possible', () => {
  // Only vowels and one ö: that is the only mistake, even though the word is long enough for two.
  const w = word(de, 'uaiuaiuö');
  for (const seed of SEEDS) {
    const m = misspell(w, de, seed, new Set());
    assert.equal(m.spans.length, 1);
    assert.equal(m.shown, 'uaiuaiuo');
  }
  // That single mistake is another word of the course: none is left.
  assert.equal(canMisspell(w, de, new Set(['uaiuaiuo'])), false);
  SEEDS.forEach(seed => assert.equal(misspell(w, de, seed, new Set(['uaiuaiuo'])), null));
  // Nothing to change at all.
  assert.equal(canMisspell(word(de, 'ja'), de, new Set()), false);
  // English has no table: generic mistakes only (doubling, two neighbouring letters swapped).
  assert.equal(canMisspell(word(en, 'cat'), en, new Set()), true);
});

test('deterministic per seed, different between seeds', () => {
  const { L, words } = COURSES.find(c => c.L.key === 'fr');
  const others = othersOf(words, L);
  let differ = 0;
  for (const w of words.slice(0, 80)) {
    const a = seedOf(spellId(w, 'gaps'), 1765600000000, 3), b = seedOf(spellId(w, 'gaps'), 1765600000000, 3);
    assert.equal(a, b);
    const g = pickGaps(w.de, L, a);
    assert.deepEqual(pickGaps(w.de, L, a), g);
    assert.deepEqual(tilesFor(w.de, g, L, a), tilesFor(w.de, g, L, a));
    assert.deepEqual(misspell(w, L, a, others), misspell(w, L, a, others));
    const c = seedOf(spellId(w, 'gaps'), 1765600000000, 4);
    if (JSON.stringify([pickGaps(w.de, L, c), misspell(w, L, c, others)]) !== JSON.stringify([g, misspell(w, L, a, others)])) differ++;
  }
  assert.ok(differ > 40, `only ${differ} words changed with the seed`);
});
