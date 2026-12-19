// Dialogues: dictionary/<course path>/dialogues.json, short conversations used in two ways:
// - filling in (formats Тест / Свободен отговор): some words are left out; every gap is a word of the course's word
//   list or a form from its verb tables, so the same words are practised in sentences;
// - ordering (format Подреждане): the lines come shuffled and are put in order.
// Pictures of people and scenes: dictionary/dialogues/images.json and img/ (shared by all languages).
// Pure module: works in plain Node (scripts/check-content.mjs uses it).
//
// {"people": {"anna": {"name": "Anna", "img": "girl"}},
//  "dialogues": [{"id": "apfelbaum", "set": "2026-11-27", "title": "Под ябълката", "img": "waving-hand",
//   "lines": [{"who": "anna", "text": "Der [Baum] hat viele [Äpfel].", "bg": "[Дървото] има много [ябълки]."}]}]}
// "who" is a key of "people" (name and picture) or just a name. "set" (optional) is a set id of words.csv ("2026-11-27",
// "Цветове"): the word-list menu chooses dialogues by it; one without a set is offered with all words only.
// "[Äpfel]" is a gap; "[spielt|spielen]" names the word when it cannot be found from the gap text. Brackets in "bg" only
// highlight the translation of a gap. A dialogue without gaps is used for ordering only; ordering needs 3 to 8 lines
// with different texts.
// Progress: filling in under "<course key>:dlg:<dialogue id>:<gap number>" (e.g. "de:dlg:apfelbaum:0"; changing the
// gaps of a published dialogue moves the progress of its later gaps), ordering under "<course key>:dlg:<dialogue id>".
import { joinArt, norm, normApos, splitArticle } from './langs.js';
import { lev, nbg, sameMeaning, shuffle } from './match.js';

export const GAP = /\[([^\]|]+)(?:\|([^\]]+))?\]/g;
const tidy = s => normApos(s).replace(/\s+/g, ' ').trim();
// A line as spoken and recorded, gaps filled in. Must match line_text() in scripts/make_audio.py.
export const lineText = t => tidy(String(t).replace(GAP, '$1'));
// Plural without its article and notes: "die Wörter (die Worte)" -> "Wörter".
const plural = (L, w) => (w.pl ? splitArticle(L, w.pl.replace(/\s*\(.*?\)/g, '')).word : '');
const bare = s => s.replace(/[?!.]+$/, '');

// The word or verb form a gap stands for: {kind: form | inf | noun | word, word, verb, col, num}, or null.
export function resolve(L, answer, link, words, verbs) {
  const key = tidy(link || answer);
  const tries = [s => s, s => norm(L, s)];
  for (const f of tries) {
    const eq = a => !!a && f(tidy(a)) === f(key);
    const eqA = a => !!a && f(tidy(a)) === f(tidy(answer));
    // A form of a verb with a table: "zähle", "kann"; with a link the verb itself ("[zähle|zählen]").
    for (const v of verbs) {
      const own = link ? eq(v.verb) : true;
      const fm = own && v.forms.find(x => eqA(x.form));
      if (fm) return { kind: 'form', verb: v, col: fm.col, word: words.find(w => w.type === 'v' && w.de === v.verb) || null };
    }
    for (const w of words) {
      if (link && !(eq(joinArt(w.art, w.de)) || eq(w.de))) continue;
      if (eqA(w.de) || (!link && w.alt.some(a => eqA(a)))) {
        if (w.type === 'n') return { kind: 'noun', num: 'sg', word: w };
        return { kind: w.type === 'v' ? 'inf' : 'word', word: w };
      }
      if (w.type === 'n' && eqA(plural(L, w))) return { kind: 'noun', num: 'pl', word: w };
    }
    // A plural that looks like the singular ("die Ärmel") is named by its plural: "[Ärmel|die Ärmel]".
    if (link) for (const w of words) {
      if (w.type === 'n' && w.pl && eq(w.pl.replace(/\s*\(.*?\)/g, '')) && eqA(plural(L, w))) return { kind: 'noun', num: 'pl', word: w };
    }
  }
  return null;
}

// Parses dialogues.json against the course's words (parseDictionary) and verbs (parseVerbs).
// Returns {list: [{id, set, title, img, order: progress id or null when it cannot be ordered,
//   lines: [{who, name, img, parts: [{t} | {gap}], bg, text}], gaps}], problems}.
export function parseDialogues(data, L, words = [], verbs = []) {
  const list = [], problems = [];
  if (!data) return { list, problems };
  const arr = Array.isArray(data) ? data : data.dialogues;
  if (!Array.isArray(arr)) { problems.push('"dialogues" must be a list'); return { list, problems }; }
  const people = data.people && typeof data.people === 'object' ? data.people : {};
  const ids = new Set();
  arr.forEach((d, i) => {
    const at = d && typeof d.id === 'string' ? d.id : `dialogue ${i + 1}`;
    if (!d || typeof d.id !== 'string' || !/^[a-z0-9-]+$/.test(d.id)) { problems.push(`${at}: the id must use a-z, 0-9 and "-"`); return; }
    if (ids.has(d.id)) { problems.push(`${at}: the id is used twice`); return; }
    ids.add(d.id);
    if (!Array.isArray(d.lines) || !d.lines.length) { problems.push(`${at}: no lines`); return; }
    const gaps = [], lines = [];
    d.lines.forEach((ln, j) => {
      if (!ln || typeof ln.text !== 'string' || !ln.text.trim()) { problems.push(`${at}, line ${j + 1}: no text`); return; }
      if (typeof ln.bg !== 'string' || !ln.bg.trim()) problems.push(`${at}, line ${j + 1}: no Bulgarian translation`);
      const parts = [], text = tidy(ln.text), said = lineText(text);
      // Own regex instance: lineText() uses GAP with replace(), which would reset a shared lastIndex.
      const re = new RegExp(GAP.source, 'g');
      let pos = 0, m;
      while ((m = re.exec(text))) {
        if (m.index > pos) parts.push({ t: text.slice(pos, m.index) });
        const answer = tidy(m[1]), r = resolve(L, answer, m[2], words, verbs);
        if (!r) { problems.push(`${at}, line ${j + 1}: "${answer}" is neither a word of the list nor a form in the verb tables`); parts.push({ t: answer }); }
        else {
          const n = gaps.length;
          // At the start of a sentence: the options are capitalised like the answer.
          const start = !text.slice(0, m.index).trim() || /[.!?…:]\s*$/.test(text.slice(0, m.index));
          gaps.push({ ...r, syn: gapSyn(L, r, words, verbs), start, id: `${L.key}:dlg:${d.id}:${n}`, n, dlg: d.id, set: d.set, line: j, answer, de: answer, text: said });
          parts.push({ gap: n });
        }
        pos = m.index + m[0].length;
      }
      if (pos < text.length) parts.push({ t: text.slice(pos) });
      const who = tidy(ln.who || ''), p = people[who];
      lines.push({ who, name: p && p.name ? tidy(p.name) : who, img: (p && p.img) || '', parts, bg: tidy(ln.bg || ''), text: said });
    });
    if (lines.length !== d.lines.length) return;
    const order = lines.length >= 3 && lines.length <= 8 && new Set(lines.map(x => x.text)).size === lines.length;
    if (!gaps.length && !order) { problems.push(`${at}: neither gaps to fill in nor 3 to 8 different lines to put in order`); return; }
    list.push({ id: d.id, set: String(d.set || ''), title: tidy(d.title || ''), img: String(d.img || ''), order: order ? `${L.key}:dlg:${d.id}` : null, lines, gaps });
  });
  return { list, problems };
}

// Gaps of the result list: "zähle: Ich zähle die Äpfel."
export const gapText = g => `${g.answer}: ${g.text}`;
// A dialogue in the result list of the ordering format.
export const dialogueText = d => `${d.title}: ${d.lines[0].text} …`;
// Formats a course's dialogues allow: Тест and Свободен отговор need gaps, Подреждане lines to put in order,
// Подреждане и попълване (mixed) needs a dialogue with both.
export const dlgFormats = list => [...(list.some(d => d.gaps.length) ? ['test', 'open'] : []), ...(list.some(d => d.order) ? ['order'] : []),
  ...(list.some(d => d.order && d.gaps.length) ? ['mixed'] : [])];
// The chosen format, or the first one the course allows (French dialogues, for example, are for ordering only).
export const dlgFormat = (mode, list) => { const f = dlgFormats(list); return f.includes(mode || 'test') ? mode || 'test' : f[0] || 'test'; };
// Questions of the ordering format: the dialogue itself, under its progress id.
export const orderItem = d => ({ ...d, key: d.id, id: d.order });

// The lines' indexes in a random order that is not the right one.
export function shuffledOrder(n) {
  const idx = Array.from({ length: n }, (_, i) => i);
  for (let k = 0; k < 10; k++) { shuffle(idx); if (idx.some((v, i) => v !== i)) break; }
  return idx;
}
// Per position: is the line there the right one?
export const placed = order => order.map((v, i) => v === i);

// Four options: other forms of the same verb (then the same person of other verbs), or words of the same kind: nouns
// of the same gender and number, other infinitives, other words of the same type, preferring the dialogue's own set.
// A word that means the same as the answer is never offered.
// Other words that fit a gap equally well: a noun, verb or adjective of the same kind and first meaning (Rad / Fahrrad),
// never a multi-word entry or a small word such as für / über, or the same
// person's form of a verb with the same meaning (male / zeichne). Accepted when typed, never offered as a wrong option.
export function gapSyn(L, g, words, verbs) {
  const vm = v => { const w = words.find(x => x.de === v.verb && x.type === 'v'); return w ? w.bg : String(v.bg).split(/\s*[,;]\s*/); };
  if (g.kind === 'form') {
    const m = vm(g.verb);
    return verbs.filter(v => v !== g.verb && !/\s/.test(v.verb) && sameMeaning(m, vm(v))).map(v => (v.forms.find(f => f.col === g.col) || {}).form).filter(Boolean);
  }
  const w = g.word;
  if (!w) return [];
  const as = g.kind === 'noun' ? (g.num === 'pl' ? x => plural(L, x) : x => x.de) : g.kind === 'inf' ? x => x.de : x => bare(x.de);
  if (!['n', 'v', 'a'].includes(w.type)) return [];
  return words.filter(x => x !== w && x.de !== w.de && x.type === w.type && !/\s/.test(x.de) && (g.kind !== 'noun' || x.art === w.art || g.num === 'pl') && sameMeaning(w.bg, x.bg))
    .map(as).filter(Boolean);
}

export function gapOptions(L, g, words, verbs) {
  const flat = s => norm(L, s), right = g.answer;
  let pool;
  if (g.kind === 'form') {
    pool = [...shuffle(g.verb.forms.map(f => f.form)), ...shuffle(verbs.filter(v => v !== g.verb).map(v => (v.forms.find(f => f.col === g.col) || {}).form).filter(Boolean))];
  } else {
    const w = g.word, mean = new Set(w.bg.map(nbg));
    const fits = x => x !== w && !x.bg.some(b => mean.has(nbg(b)));
    const as = g.kind === 'noun' ? (g.num === 'pl' ? x => (x.type === 'n' ? plural(L, x) : '') : x => (x.type === 'n' && x.art === w.art ? x.de : ''))
      : g.kind === 'inf' ? x => (x.type === 'v' && !/\s/.test(x.de) ? x.de : '')
      : x => (x.type === w.type ? bare(x.de) : '');
    const cand = words.filter(fits).filter(x => as(x));
    pool = [...shuffle(cand.filter(x => x.set === w.set)), ...shuffle(cand.filter(x => x.set !== w.set))].map(as);
    // Few nouns of that gender: any noun of the same number.
    if (g.kind === 'noun' && g.num === 'sg') pool.push(...shuffle(words.filter(fits).filter(x => x.type === 'n')).map(x => x.de));
  }
  // Options look like the answer: capitalised at the start of a sentence, otherwise in lower case (nouns as they are).
  const cap = g.kind === 'noun' ? s => s : g.start ? s => s[0].toUpperCase() + s.slice(1) : s => s[0].toLowerCase() + s.slice(1);
  const seen = new Set([flat(right), ...(g.syn || []).map(flat)]), pick = [];
  for (const x of pool.map(cap)) { if (seen.has(flat(x))) continue; seen.add(flat(x)); pick.push(x); if (pick.length === 3) break; }
  return { right, list: shuffle([right, ...pick]) };
}

// Typed answer: {ok, warn?} or {ok: false, msg}. Case only matters for German nouns (a warning, not a mistake);
// a noun typed with its article counts.
export function checkGap(L, g, typed) {
  let t = tidy(typed).replace(/[.,!?;:]+$/, '');
  if (g.kind === 'noun' && L.articles.length) { const s = splitArticle(L, t); if (s.art) t = s.word; }
  const a = g.answer, flat = s => norm(L, s);
  if (t === a) return { ok: true };
  if (t.toLowerCase() === a.toLowerCase()) {
    if (L.capNouns && g.kind === 'noun') return { ok: true, warn: `Съществителните се пишат с главна буква: ${a}.` };
    return { ok: true };
  }
  if (flat(t) === flat(a)) return { ok: true, warn: `Правилно изписване: ${a}.` };
  const syn = (g.syn || []).find(s => flat(s) === flat(t));
  if (syn) return { ok: true, warn: `Също вярно. В текста е „${a}“.` };
  if (g.kind === 'form' && g.verb.forms.some(f => flat(f.form) === flat(t))) return { ok: false, msg: `Това е друга форма на „${g.verb.verb}“. Нужна е формата за лицето в изречението.` };
  if (g.kind === 'form' && flat(t) === flat(g.verb.verb)) return { ok: false, msg: `Това е инфинитивът. Нужна е формата за лицето в изречението.` };
  if (g.kind === 'noun' && g.num === 'pl' && flat(t) === flat(g.word.de)) return { ok: false, msg: 'Тук е нужно множествено число.' };
  if (g.kind === 'noun' && g.num === 'sg' && flat(t) === flat(plural(L, g.word))) return { ok: false, msg: 'Тук е нужно единствено число.' };
  if (flat(a).length >= 3 && lev(flat(t), flat(a)) === 1) return { ok: false, msg: 'Почти. Правописът не е точен.' };
  return { ok: false, msg: 'Неверен отговор.' };
}
