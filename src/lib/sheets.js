// Written exercises ("Писмени упражнения"): dictionary/<course path>/worksheets.json, the tasks of a homework sheet.
// Pure module: works in plain Node (scripts/check-content.mjs uses it).
//
// {"sheets": [{"id": "hobbys-talente", "set": "2026-12-18", "title": "Hobbys und Talente", "tasks": [
//   {"type": "letters", "title": "Ergänze die Wörter.", "items": ["tan[z]en", "schwi[mm]en"]},
//   {"type": "translate", "title": "Übersetze ins Deutsche.", "items": ["Klavier", "Seil"]},
//   {"type": "bank", "title": "Ergänze die Sätze.", "bank": ["leider", "singen"],
//    "items": [{"text": "Wir [singen] ein Lied.", "bg": "Ние [пеем] песен."}]},
//   {"type": "verbs", "title": "Ergänze die Verben.", "example": {"text": "Ich [male] gern.", "bg": "Обичам да [рисувам]."},
//    "items": [{"text": "Ich [singe] gern.", "bg": "Обичам да [пея]."}]}]}]}
// Task types (each at most once per sheet):
// - letters: a word of the list with missing letters in brackets; "wrong" (optional) lists distractors for the test format
//   ({"text": "tan[z]en", "wrong": ["s", "tz", "c"]}), otherwise they come from LOOKALIKE;
// - translate: words of the list ("Klavier" or "das Klavier"), translated from Bulgarian with the article;
// - bank: sentences with one gap each, filled in from the word bank ("bank", default: the answers in item order);
// - verbs: sentences with one gap each, a form from the verb tables; the infinitive is shown in brackets.
// "set" (optional) is a set id of words.csv: the word-list menu chooses the sheets by it, as for dialogues.
// Progress: "<course key>:ws:<sheet id>:<type>:<item number>", e.g. "de:ws:hobbys-talente:letters:0".
import { full } from './dictionary.js';
import { joinArt, norm, normApos, splitArticle } from './langs.js';
import { lev, nbg, options, shuffle } from './match.js';
import { GAP, gapSyn, resolve, lineText } from './dialogs.js';

const TASKS = ['letters', 'translate', 'bank', 'verbs'];
// Names of the sections (the "Задача" choice and the result list).
export const TASK_NAMES = { letters: 'Букви', translate: 'Превод', bank: 'Изречения', verbs: 'Глаголи' };
const LETTERS = /^([^[\]]*)\[([^[\]|]+)\]([^[\]]*)$/;
const tidy = s => normApos(s).replace(/\s+/g, ' ').trim();

// Spellings that are easy to confuse: the other members of the group are the distractors.
const LOOKALIKE = [
  ['z', 'tz', 's', 'c', 'ts'], ['tz', 'z', 'ts', 'zz'], ['ie', 'i', 'ei', 'ih'], ['ei', 'ai', 'ie', 'ey'], ['au', 'ao', 'eu', 'ou'],
  ['eu', 'äu', 'oi', 'au'], ['äu', 'eu', 'oi', 'au'], ['ng', 'nk', 'n', 'gn'], ['nk', 'ng', 'k', 'nc'], ['ck', 'k', 'kk', 'c'],
  ['ß', 'ss', 's', 'sz'], ['ss', 'ß', 's', 'z'], ['sch', 'sh', 'ch', 'sj'], ['ch', 'sch', 'h', 'k'], ['v', 'f', 'w', 'ph'],
  ['f', 'v', 'ph', 'pf'], ['pf', 'f', 'p', 'ph'], ['ph', 'f', 'v', 'pf'], ['gr', 'kr', 'g', 'r'], ['ä', 'e', 'a', 'ae'],
  ['ö', 'o', 'e', 'oe'], ['ü', 'u', 'i', 'ue'], ['h', 'hh', 'ch', 'e'], ['qu', 'kw', 'q', 'kv'], ['x', 'cks', 'ks', 'chs'],
];
const PAIRS = { b: 'p', p: 'b', d: 't', t: 'd', g: 'k', k: 'g', s: 'z', m: 'n', n: 'm', l: 'r', r: 'l', a: 'e', e: 'a', i: 'e', o: 'u', u: 'o' };
// Three wrong spellings of the missing letters: the look-alike group, then doubled or single consonants, then single
// letters swapped for similar ones.
function letterAlts(a) {
  const low = a.toLowerCase(), cap = a !== low ? s => s[0].toUpperCase() + s.slice(1) : s => s;
  const out = [];
  const put = s => { if (s && s.toLowerCase() !== low && !out.includes(s)) out.push(s); };
  (LOOKALIKE.find(g => g[0] === low) || []).slice(1).forEach(put);
  const dbl = /^([b-df-hj-np-tv-z])\1$/.exec(low);
  if (dbl) { put(dbl[1]); put((PAIRS[dbl[1]] || 'n').repeat(2)); }
  else if (/^[b-df-hj-np-tv-z]$/.test(low)) put(low + low);
  for (let i = 0; i < low.length && out.length < 3; i++) if (PAIRS[low[i]]) put(low.slice(0, i) + PAIRS[low[i]] + low.slice(i + 1));
  ['e', 'h', 'r', 'n'].forEach(x => out.length < 3 && put(low + x));
  return out.slice(0, 3).map(cap);
}

function sentence(L, raw, words, verbs) {
  const item = typeof raw === 'string' ? { text: raw } : raw || {};
  const text = tidy(item.text || ''), parts = [], gaps = [];
  const re = new RegExp(GAP.source, 'g');
  let pos = 0, m;
  while ((m = re.exec(text))) {
    if (m.index > pos) parts.push({ t: text.slice(pos, m.index) });
    const answer = tidy(m[1]), r = resolve(L, answer, m[2], words, verbs);
    const start = !text.slice(0, m.index).trim() || /[.!?…:]\s*$/.test(text.slice(0, m.index));
    gaps.push({ ...(r || { kind: 'text' }), syn: r ? gapSyn(L, r, words, verbs) : [], resolved: !!r, answer, de: answer, start });
    parts.push({ gap: gaps.length - 1 });
    pos = m.index + m[0].length;
  }
  if (pos < text.length) parts.push({ t: text.slice(pos) });
  return { parts, gaps, text: lineText(text), bg: tidy(item.bg || '') };
}

// Parses worksheets.json against the course's words (parseDictionary) and verbs (parseVerbs).
// Returns {list: [{id, set, title, tasks: [{type, title, bank, example, items}], items}], problems}; every item is a
// question: {id, sheet, set, task, n, of, ...} with, per type, pre/answer/post/full/word/wrong (letters), word/answer
// (translate) or parts/g/text/bg (bank: also bank; verbs: also inf).
export function parseSheets(data, L, words = [], verbs = []) {
  const list = [], problems = [];
  if (!data) return { list, problems };
  const arr = Array.isArray(data) ? data : data.sheets;
  if (!Array.isArray(arr)) { problems.push('"sheets" must be a list'); return { list, problems }; }
  const ids = new Set();
  const findWord = s => { const { art, word } = splitArticle(L, s); return words.find(w => w.de === word && (!art || w.art === art)) || null; };
  arr.forEach((sh, i) => {
    const at = sh && typeof sh.id === 'string' ? sh.id : `sheet ${i + 1}`;
    if (!sh || typeof sh.id !== 'string' || !/^[a-z0-9-]+$/.test(sh.id)) { problems.push(`${at}: the id must use a-z, 0-9 and "-"`); return; }
    if (ids.has(sh.id)) { problems.push(`${at}: the id is used twice`); return; }
    ids.add(sh.id);
    if (!Array.isArray(sh.tasks) || !sh.tasks.length) { problems.push(`${at}: no tasks`); return; }
    const tasks = [], types = new Set();
    sh.tasks.forEach((tk, k) => {
      const tat = `${at}, task ${k + 1}`;
      if (!tk || !TASKS.includes(tk.type)) { problems.push(`${tat}: the type must be one of ${TASKS.join(', ')}`); return; }
      if (types.has(tk.type)) { problems.push(`${tat}: a sheet has at most one "${tk.type}" task`); return; }
      types.add(tk.type);
      if (!Array.isArray(tk.items) || !tk.items.length) { problems.push(`${tat}: no items`); return; }
      const base = { sheet: sh.id, sheetTitle: tidy(sh.title || ''), set: String(sh.set || ''), task: tk.type, taskN: tasks.length + 1, title: tidy(tk.title || ''), of: tk.items.length };
      const items = [];
      tk.items.forEach((raw, n) => {
        const id = `${L.key}:ws:${sh.id}:${tk.type}:${n}`, iat = `${tat}, item ${n + 1}`;
        const q = { ...base, id, n };
        if (tk.type === 'letters') {
          const text = tidy(typeof raw === 'string' ? raw : (raw && raw.text) || ''), m = LETTERS.exec(text);
          if (!m || !m[2].trim()) { problems.push(`${iat}: write the word with the missing letters in brackets, e.g. "tan[z]en"`); return; }
          const fullWord = m[1] + m[2] + m[3], word = findWord(fullWord);
          if (!word) problems.push(`${iat}: "${fullWord}" is not a word of the list`);
          const wrong = (raw && Array.isArray(raw.wrong) ? raw.wrong.map(tidy).filter(Boolean) : []).filter(x => x !== m[2]);
          items.push({ ...q, pre: m[1], answer: m[2], post: m[3], full: fullWord, word, wrong, de: fullWord });
        } else if (tk.type === 'translate') {
          const word = typeof raw === 'string' ? findWord(tidy(raw)) : null;
          if (!word) { problems.push(`${iat}: "${raw}" is not a word of the list`); return; }
          items.push({ ...q, word, answer: full(word), de: word.de });
        } else {
          const s = sentence(L, raw, words, verbs);
          if (s.gaps.length !== 1) { problems.push(`${iat}: a sentence needs exactly one gap in brackets`); return; }
          if (!s.bg) problems.push(`${iat}: no Bulgarian translation`);
          const g = s.gaps[0];
          // Verbs task: the infinitive in brackets names the verb, so a same-meaning verb does not count.
          if (tk.type === 'verbs') g.syn = [];
          if (tk.type === 'verbs' && g.kind !== 'form') { problems.push(`${iat}: "${g.answer}" is not a form in the verb tables`); return; }
          items.push({ ...q, parts: s.parts, g, answer: g.answer, de: g.answer, text: s.text, bg: s.bg, inf: g.kind === 'form' ? g.verb.verb : '' });
        }
      });
      if (items.length !== tk.items.length) return;
      let bank = null;
      if (tk.type === 'bank') {
        bank = Array.isArray(tk.bank) && tk.bank.length ? tk.bank.map(tidy) : items.map(x => x.answer);
        items.filter(x => !bank.includes(x.answer)).forEach(x => problems.push(`${tat}: "${x.answer}" is not in the word bank`));
        items.forEach(x => { x.bank = bank; });
      }
      const ex = tk.example ? sentence(L, tk.example, words, verbs) : null;
      if (ex && ex.gaps.length !== 1) problems.push(`${tat}: the example needs exactly one gap in brackets`);
      const example = ex && ex.gaps.length === 1 ? { parts: ex.parts, answer: ex.gaps[0].answer, inf: ex.gaps[0].kind === 'form' ? ex.gaps[0].verb.verb : '', bg: ex.bg } : null;
      tasks.push({ type: tk.type, title: base.title, bank, example, items });
    });
    if (tasks.length !== sh.tasks.length) return;
    list.push({ id: sh.id, set: String(sh.set || ''), title: tidy(sh.title || ''), tasks, items: tasks.flatMap(t => t.items) });
  });
  return { list, problems };
}

// Task types present in a list of sheets, in the usual order.
export const sheetTasks = list => TASKS.filter(t => list.some(s => s.tasks.some(k => k.type === t)));
// The item in the result list: "tanzen", "das Klavier", "Wir singen ein Lied."
export const sheetText = q => (q.task === 'letters' ? q.full : q.task === 'translate' ? q.answer : q.text);
// Text to play after an answer: the word (as recorded for the word list) or the whole sentence.
export const sheetSay = q => (q.task === 'letters' ? (q.word ? full(q.word) : q.full) : q.task === 'translate' ? q.answer : q.text);

// Missing letters, typed: the letters alone or the whole word. Spelling counts, so "a" for "ä" is a mistake.
export function checkLetters(L, q, typed) {
  const t = tidy(typed);
  if (t === q.answer || t === q.full) return { ok: true };
  const lo = s => s.toLowerCase();
  if (lo(t) === lo(q.answer) || lo(t) === lo(q.full)) return { ok: true, warn: `Правилно изписване: ${q.full}.` };
  if (norm(L, t) === norm(L, q.answer) || norm(L, t) === norm(L, q.full)) return { ok: false, msg: 'Почти. Знакът над буквата не е точен.' };
  if (t.length > q.answer.length + 2 && lev(lo(t), lo(q.full)) === 1) return { ok: false, msg: 'Почти. Правописът не е точен.' };
  return { ok: false, msg: 'Неверен отговор.' };
}
// Four whole words to choose from for a letters item.
export function letterOptions(q) {
  const alts = [...q.wrong, ...letterAlts(q.answer)].filter((x, i, a) => x !== q.answer && a.indexOf(x) === i).slice(0, 3);
  const right = q.full;
  return { right, list: shuffle([right, ...alts.map(a => q.pre + a + q.post)]) };
}
// Translation with the article, test format: the noun with each article, plus another noun of the same list (so both the
// meaning and the article count); other words as in the vocabulary test.
export function translateOptions(L, q, words) {
  const w = q.word, arts = (L.quizArticles || []).slice(0, 3);
  if (w.type !== 'n' || !arts.includes(w.art)) return options(L, w, 'bg-x', words);
  const mean = new Set(w.bg.map(nbg));
  const other = words.filter(x => x !== w && x.type === 'n' && arts.includes(x.art) && x.de !== w.de && !x.bg.some(b => mean.has(nbg(b))));
  const pick = shuffle(other.filter(x => x.set === w.set))[0] || shuffle(other)[0];
  return { right: full(w), list: shuffle([...arts.map(a => joinArt(a, w.de)), ...(pick ? [full(pick)] : [])]) };
}
// The word bank of a sentence: the words already used for the earlier sentences of this task (seen: ids answered).
export const bankUsed = (q, items, seen) => items.filter(x => x.sheet === q.sheet && x.task === 'bank' && x.id !== q.id && seen.has(x.id)).map(x => x.answer);
