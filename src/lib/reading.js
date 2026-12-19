// Reading comprehension ("Четене с разбиране"): dictionary/<course path>/reading.json, short texts with questions.
// Pure module: works in plain Node (scripts/check-content.mjs uses it).
//
// {"texts": [{"id": "bei-oma", "set": "2026-12-18", "title": "Bei Oma",
//   "lines": [{"text": "Am Sonntag bin ich bei Oma.", "bg": "В неделя съм при баба."}],
//   "questions": [{"q": "Was möchte Oma noch einmal hören?", "bg": "Какво иска баба да чуе още веднъж?",
//                  "options": ["Das Lied.", "Die Flöte.", "Einen Kuchen."]},
//                 {"tf": "Oma singt mit.", "bg": "Баба пее заедно с детето.", "answer": true}]}]}
// A question with "options" lists the right answer first (the app shuffles them); "tf" is a statement that is true or
// false ("Richtig" / "Falsch"). "set" (optional) is a set id of words.csv, as for dialogues.
// Progress: "<course key>:rd:<text id>:<question number>".
import { normApos } from './langs.js';
import { shuffle } from './match.js';

const tidy = s => normApos(s).replace(/\s+/g, ' ').trim();
const TF = ['Richtig', 'Falsch'];

// Returns {list: [{id, set, title, lines: [{text, bg}], questions}], problems}; a question is
// {id, text: text id, n, q, bg, right, options (right first), tf}.
export function parseReading(data, L) {
  const list = [], problems = [];
  if (!data) return { list, problems };
  const arr = Array.isArray(data) ? data : data.texts;
  if (!Array.isArray(arr)) { problems.push('"texts" must be a list'); return { list, problems }; }
  const ids = new Set();
  arr.forEach((t, i) => {
    const at = t && typeof t.id === 'string' ? t.id : `text ${i + 1}`;
    if (!t || typeof t.id !== 'string' || !/^[a-z0-9-]+$/.test(t.id)) { problems.push(`${at}: the id must use a-z, 0-9 and "-"`); return; }
    if (ids.has(t.id)) { problems.push(`${at}: the id is used twice`); return; }
    ids.add(t.id);
    const lines = (Array.isArray(t.lines) ? t.lines : []).map(l => ({ text: tidy((l && l.text) || ''), bg: tidy((l && l.bg) || '') }));
    if (!lines.length || lines.some(l => !l.text)) { problems.push(`${at}: every line needs a text`); return; }
    lines.forEach((l, j) => { if (!l.bg) problems.push(`${at}, line ${j + 1}: no Bulgarian translation`); });
    const qs = [];
    (Array.isArray(t.questions) ? t.questions : []).forEach((x, n) => {
      const qat = `${at}, question ${n + 1}`, base = { id: `${L.key}:rd:${t.id}:${n}`, text: t.id, set: String(t.set || ''), n, bg: tidy((x && x.bg) || '') };
      if (x && typeof x.tf === 'string' && x.tf.trim()) {
        if (typeof x.answer !== 'boolean') { problems.push(`${qat}: "answer" must be true or false`); return; }
        qs.push({ ...base, q: tidy(x.tf), tf: true, right: x.answer ? TF[0] : TF[1], options: x.answer ? TF.slice() : TF.slice().reverse() });
      } else if (x && typeof x.q === 'string' && x.q.trim()) {
        const options = (Array.isArray(x.options) ? x.options : []).map(tidy).filter(Boolean);
        if (options.length < 2 || new Set(options).size !== options.length) { problems.push(`${qat}: at least two different options, the right one first`); return; }
        qs.push({ ...base, q: tidy(x.q), tf: false, right: options[0], options });
      } else { problems.push(`${qat}: "q" with "options", or "tf" with "answer"`); return; }
      if (!base.bg) problems.push(`${qat}: no Bulgarian translation`);
    });
    if (!qs.length) { problems.push(`${at}: no questions`); return; }
    list.push({ id: t.id, set: String(t.set || ''), title: tidy(t.title || ''), lines, questions: qs });
  });
  return { list, problems };
}
// Options as shown: shuffled, "Richtig" before "Falsch".
export const readOptions = q => (q.tf ? TF.slice() : shuffle(q.options.slice()));
// The question in the result list.
export const readText = q => `${q.q} ${q.right}`;
