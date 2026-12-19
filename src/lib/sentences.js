// Sentence matching ("Свързване на изречения"): whole sentences paired with their Bulgarian translations, on boards
// like the word matching (pairs.js, MatchQuiz). No content file of its own: the sentences come from the course's
// dialogue lines, written-exercise sentences, reading texts and the example sentences in the word notes
// ("Ich laufe schnell. = Тичам бързо."). Pure module: works in plain Node.
// Progress: "<course key>:sent:<slug of the sentence>" (the slug of its recording), so the same sentence in a dialogue
// and in a note is one question; changing a sentence's text resets it.
import { normApos } from './langs.js';
import { slug } from './slug.js';

export const SENT_PER_ROUND = 5;
const tidy = s => normApos(s).replace(/\s+/g, ' ').trim();
const CYR = /[а-яА-Я]/;
const END = /[.!?…]["“”»]?$/;

// Example sentences of a word note: "Ich laufe schnell. = Тичам бързо." and several in a row
// ("A. = Б. C. = Д."); a leading remark in brackets is dropped ("(без мн. ч.) Ich esse gern Quark. = …").
// Must match note_pairs() in scripts/make_audio.py (the sentences are recorded).
function notePairs(note) {
  const segs = tidy(note || '').split(/\s=\s/);
  const out = [];
  let de = segs[0];
  for (let i = 1; i < segs.length; i++) {
    let bg = segs[i], next = '';
    if (i < segs.length - 1) {
      const m = /^(.*?[.!?…])\s+([A-Za-zÄÖÜäöüßÀ-ÿ„"(].*)$/.exec(bg);
      if (!m) break;
      bg = m[1]; next = m[2];
    }
    const g = de.replace(/^(\([^)]*\)\s*)+/, '').trim();
    if (g && !CYR.test(g) && CYR.test(bg) && END.test(g) && END.test(bg)) out.push({ de: g, bg: bg.trim() });
    de = next;
  }
  return out;
}

const fit = de => de.split(' ').length >= 3 && de.length <= 80;
// All sentence pairs of a course, unique by sentence; set: the word-list set they belong to ('' for none).
// dialogs: parseDialogues().list, sheets: parseSheets().list, texts: parseReading().list.
export function collectSentences(L, words = [], dialogs = [], sheets = [], texts = []) {
  const out = [], seen = new Set();
  const put = (de, bg, set) => {
    de = tidy(de); bg = tidy(String(bg).replace(/[[\]]/g, ''));
    const id = `${L.key}:sent:${slug(de)}`;
    if (!fit(de) || !bg || seen.has(id)) return;
    seen.add(id);
    out.push({ id, de, art: '', type: 's', bg: [bg], set: String(set || ''), img: '', alt: [] });
  };
  texts.forEach(t => t.lines.forEach(l => put(l.text, l.bg, t.set)));
  dialogs.forEach(d => d.lines.forEach(l => put(l.text, l.bg, d.set)));
  sheets.forEach(s => s.items.forEach(q => { if (q.text) put(q.text, q.bg, s.set); }));
  words.forEach(w => notePairs(w.note).forEach(p => put(p.de, p.bg, w.set)));
  return out;
}
export const sentText = w => `${w.de} = ${w.bg[0]}`;
