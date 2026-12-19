import { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import bundledConf from '../dictionary/languages.json';
import { parseDictionary, full, EMPTY, setIds, LAST_N } from './lib/dictionary.js';
import { LANGS } from './lib/langs.js';
import { coursesFrom, courseL, instanceCourses } from './lib/courses.js';
import { BUNDLED_INSTANCE, INSTANCE, ENV } from './lib/content.js';
import { loadStore, saveStore, sortSets, DEFAULT_DICT_BASE } from './lib/store.js';
import { audioBase, speak as speakAudio, prefetchAll, resetPrepared } from './lib/audio.js';
import { fetchLangConf, fetchInstance, fetchDictionary, fetchVerbs, fetchImages, fetchDialogs, fetchDialogueImages, fetchSheets, fetchReading } from './lib/sync.js';
import { imgBase, parseImages, prefetchImages } from './lib/images.js';
import { shuffle } from './lib/match.js';
import LangPick from './components/LangPick.jsx';
import { LangMenu, TabBar } from './components/Chrome.jsx';
import MathHome from './components/math/MathHome.jsx';
import MathQuiz from './components/math/MathQuiz.jsx';
import { MATH, TESTS, factText, limitMs } from './lib/math.js';
import Home from './components/Home.jsx';
import Quiz from './components/Quiz.jsx';
import Result, { isPerfect } from './components/Result.jsx';
import Confetti from './components/Confetti.jsx';
import Words from './components/Words.jsx';
import Conj from './components/Conj.jsx';
import ConjQuiz from './components/ConjQuiz.jsx';
import MatchQuiz from './components/MatchQuiz.jsx';
import DialogQuiz from './components/DialogQuiz.jsx';
import DialogOrder from './components/DialogOrder.jsx';
import SheetQuiz from './components/SheetQuiz.jsx';
import { parseSheets, sheetText, sheetTasks } from './lib/sheets.js';
import ReadQuiz from './components/ReadQuiz.jsx';
import { parseReading, readText } from './lib/reading.js';
import { collectSentences, sentText, SENT_PER_ROUND } from './lib/sentences.js';
import { parseDialogues, gapText, dialogueText, orderItem, dlgFormat } from './lib/dialogs.js';
import { buildRounds, maxPoints } from './lib/pairs.js';
import { conjFacts, conjText } from './lib/conj.js';
import { parseVerbs, formText } from './lib/verbs.js';
import * as track from './lib/track.js';
const DEVICE = { get: track.deviceCode, set: track.setDeviceCode }; // device code in the course menu
import Awards from './components/Awards.jsx';
import { achContext, visibleAch, grants, retro, onAnswer, onEvent, onRound, BY_ID } from './lib/ach.js';
import { isLearned, isWeak } from './lib/progress.js';

// Every dictionary/<path>/words.csv is built into the app, so the first start works without a network.
const BUNDLED_CSV = import.meta.glob('../dictionary/**/words.csv', { query: '?raw', import: 'default', eager: true });
function parseSafe(csv, L) { try { return parseDictionary(csv, L); } catch (e) { return null; } }
const bundledFor = L => parseSafe(BUNDLED_CSV[`../dictionary/${L.path}/words.csv`] || '', L) || EMPTY;
const BUNDLED_VERBS = import.meta.glob('../dictionary/**/verbs.csv', { query: '?raw', import: 'default', eager: true });
// Picture lists (not the pictures): dictionary/<lang>/images.json.
const BUNDLED_IMAGES = import.meta.glob('../dictionary/*/images.json', { import: 'default', eager: true });
// Dialogues (optional): dictionary/<path>/dialogues.json.
const BUNDLED_DIALOGS = import.meta.glob('../dictionary/**/dialogues.json', { import: 'default', eager: true });
// Pictures of the dialogues' people and scenes, shared by all languages.
const BUNDLED_DLG_IMG = import.meta.glob('../dictionary/dialogues/images.json', { import: 'default', eager: true })['../dictionary/dialogues/images.json'] || null;
const dialogsOf = (st, CL, d, vb) => parseDialogues((st.dialogs[CL.key] && st.dialogs[CL.key].json) || BUNDLED_DIALOGS[`../dictionary/${CL.path}/dialogues.json`] || null, CL, d.words, vb).list;
// Written exercises (optional): dictionary/<path>/worksheets.json.
const BUNDLED_SHEETS = import.meta.glob('../dictionary/**/worksheets.json', { import: 'default', eager: true });
const sheetsOf = (st, CL, d, vb) => parseSheets((st.sheets[CL.key] && st.sheets[CL.key].json) || BUNDLED_SHEETS[`../dictionary/${CL.path}/worksheets.json`] || null, CL, d.words, vb).list;
// Reading comprehension (optional): dictionary/<path>/reading.json.
const BUNDLED_READING = import.meta.glob('../dictionary/**/reading.json', { import: 'default', eager: true });
const readingOf = (st, CL) => parseReading((st.reading[CL.key] && st.reading[CL.key].json) || BUNDLED_READING[`../dictionary/${CL.path}/reading.json`] || null, CL).list;
const NO_ACH = { earned: {}, seen: [], c: {}, q: [], retro: null };

export default function App() {
  const [store, setStore] = useState(loadStore);
  const [view, setView] = useState(() => 'home');
  const [toastMsg, setToastMsg] = useState('');
  const [, setTick] = useState(0);
  const session = useRef(null);
  const [party, setParty] = useState(null);   // confetti: {id, n} while it plays
  const okTotal = useRef(store.okTotal || 0);  // correct answers ever; saved as store.okTotal
  const achC = useRef((store.ach && store.ach.c) || {}); // achievement counters; saved as store.ach.c
  const toastT = useRef(0);

  useEffect(() => { saveStore(store); }, [store]);
  const update = useCallback(fn => setStore(s => { const n = { ...s }; fn(n); return n; }), []);
  const toast = useCallback(msg => { setToastMsg(msg); clearTimeout(toastT.current); toastT.current = setTimeout(() => setToastMsg(''), 2600); }, []);

  // Languages that are switched on in dictionary/languages.json (downloaded copy, or the one built into the app).
  const conf = store.langConf || bundledConf;
  const courses = useMemo(() => coursesFrom(conf), [conf]);
  const byKey = k => courses.find(c => c.key === k);
  // What this instance offers (dictionary/instances/<instance>.json), with its own labels; maths is one of them.
  const inst = store.instConf || BUNDLED_INSTANCE;
  const offered = useMemo(() => instanceCourses(courses, inst), [courses, inst]);
  const usable = offered.filter(c => c.active);
  // An instance with a single course opens it directly, without the course picker.
  const cur = usable.find(c => c.key === store.lang) || (offered.length === 1 && usable.length === 1 ? usable[0] : null);
  const lang = cur ? cur.key : null;
  const isMath = lang === MATH;
  const L = courseL((cur && !isMath && cur) || byKey('de') || courses[0]);
  const base = store.dictBase || DEFAULT_DICT_BASE;

  // Dictionary of the chosen course: the downloaded copy, or the one built into the app.
  const dictFor = useCallback(key => {
    const c = courses.find(x => x.key === key); if (!c) return EMPTY;
    const CL = courseL(c);
    return (store.dicts[key] && parseSafe(store.dicts[key].csv, CL)) || bundledFor(CL);
  }, [store.dicts, courses]);
  const dict = useMemo(() => dictFor(L.key), [dictFor, L.key]);
  const verbs = useMemo(() => parseVerbs((store.verbs[L.key] && store.verbs[L.key].csv) || BUNDLED_VERBS[`../dictionary/${L.path}/verbs.csv`] || '', L), [store.verbs, L]);
  const sets = useMemo(() => {
    const m = new Map(dict.sets.map(s => [s.id, s]));
    return sortSets([...m.values()]);
  }, [dict]);
  // Pictures of this course's language: the downloaded list, or the one built into the app.
  // Always shown in Думи and the verb table; in the exercises only when settings.pics is on (Още настройки).
  const images = useMemo(() => parseImages((store.images[L.code] && store.images[L.code].json) || BUNDLED_IMAGES[`../dictionary/${L.code}/images.json`] || null), [store.images, L.code]);
  const ibase = imgBase(base, L.code);
  const picFor = useCallback(text => images.byWord.get(text) || '', [images]);
  // Words come only from the curated dictionary; learners cannot add words or answers.
  const words = useMemo(() => dict.words.map(w => ({ ...w, on: true, img: images.byWord.get(full(w)) || '' })), [dict, images]);
  // Dialogues of this course, their gaps checked against its words and verb tables.
  const dialogs = useMemo(() => dialogsOf(store, L, dict, verbs), [store.dialogs, L, dict, verbs]); // eslint-disable-line react-hooks/exhaustive-deps
  // Written exercises of this course (worksheets.json), checked against its words and verb tables.
  const sheets = useMemo(() => sheetsOf(store, L, dict, verbs), [store.sheets, L, dict, verbs]); // eslint-disable-line react-hooks/exhaustive-deps
  // Reading texts, and the sentences for the sentence matching (from dialogues, written exercises, texts and word notes).
  const texts = useMemo(() => readingOf(store, L), [store.reading, L]); // eslint-disable-line react-hooks/exhaustive-deps
  const sents = useMemo(() => collectSentences(L, dict.words, dialogs, sheets, texts), [L, dict, dialogs, sheets, texts]);
  const dlgPics = useMemo(() => parseImages((store.dlgImages && store.dlgImages.json) || BUNDLED_DLG_IMG), [store.dlgImages]);
  const dlgBase = base + 'dialogues/img/';
  const dlgPicFor = useCallback(name => dlgPics.byWord.get(name) || '', [dlgPics]);
  const abase = audioBase(base, L.code);
  const say = useCallback(text => speakAudio(L, abase, text, toast), [L, abase, toast]);

  const s = store.settings;
  // No article exercise for English; conjugation only where the course has verb tables.
  const dir = (s.dir === 'art' && !L.quizArticles.length) || (s.dir === 'conj' && !verbs.length) || (s.dir === 'dialog' && !dialogs.length) || (s.dir === 'sheet' && !sheets.length)
    || (s.dir === 'read' && !texts.length) || (s.dir === 'sent' && sents.length < 2) ? 'x-bg' : s.dir;
  const setSel = store.setByLang[L.key] || 'all';
  // Sets of the chosen word list: one set, the newest, the last four, or all (null).
  const activeSets = setIds(setSel, sets);
  const passFilter = w => {
    if (s.filter === 'n') return w.type === 'n';
    if (s.filter === 'v') return w.type === 'v';
    if (s.filter === 'other') return w.type !== 'n' && w.type !== 'v';
    if (s.filter === 'weak') { const st = store.stats[w.id]; return !!(st && st.w > 0 && st.w >= st.c); }
    return true;
  };
  const isArtWord = w => w.type === 'n' && L.quizArticles.includes(w.art);
  const eligible = words.filter(w => w.on && (!activeSets || activeSets.includes(w.set)) && (dir !== 'art' || isArtWord(w)) && passFilter(w));
  // Conjugation exercise: one question per verb and pronoun; verb group stored under "<course key>:conj".
  const conjAll = useMemo(() => conjFacts(L, verbs), [L, verbs]);
  const conjGroups = useMemo(() => [...new Set(verbs.map(v => v.set).filter(Boolean))], [verbs]);
  // Verb groups in file order: "last 4" are the last four groups of verbs.csv.
  const conjRaw = store.setByLang[L.key + ':conj'];
  const conjSel = conjGroups.includes(conjRaw) || (conjRaw === 'last4' && conjGroups.length > LAST_N) ? conjRaw : 'all';
  const conjSets = conjSel === 'all' ? null : conjSel === 'last4' ? conjGroups.slice(-LAST_N) : [conjSel];
  const conjEligible = conjAll.filter(f => !conjSets || conjSets.includes(f.set));
  const conjMode = s.conjMode || 'table';
  // Dialogue exercise: the dialogues of the chosen word list (one without a set only with all words) that the format
  // can use: gaps for Тест / Свободен отговор, lines to put in order for Подреждане.
  const dlgMode = dlgFormat(s.dlgMode, dialogs), dlgOrder = dlgMode === 'order', dlgMix = dlgMode === 'mixed';
  const dlgEligible = dialogs.filter(d => (!activeSets || activeSets.includes(d.set)) && (dlgMix ? d.order && d.gaps.length : dlgOrder ? d.order : d.gaps.length));
  // Reading: texts of the chosen word list, 1, 2, 3 or all per round; sentences: those of the list's sets.
  const readSel = texts.filter(t => !activeSets || activeSets.includes(t.set));
  const readN = s.rdSize === 'all' ? readSel.length : Math.min(readSel.length, +(s.rdSize || 1));
  const sentSel = sents.filter(x => !activeSets || activeSets.includes(x.set));
  // Written exercises: the sheets of the chosen word list (newest first; one without a set only with all words), all
  // their tasks or one section (settings.sheetTask).
  const sheetMode = s.sheetMode === 'test' ? 'test' : 'open';
  const sheetSel = sheets.slice().reverse().filter(x => !activeSets || activeSets.includes(x.set));
  const sheetTask = s.sheetTask && s.sheetTask !== 'all' && sheetTasks(sheetSel).includes(s.sheetTask) ? s.sheetTask : 'all';
  const sheetItems = sheetSel.flatMap(x => x.items.filter(q => sheetTask === 'all' || q.task === sheetTask));

  // ----- achievements (lib/ach.js) -----
  // What this device's courses offer, from the live word lists and verb tables: decides which achievements it shows.
  const achX = useMemo(() => achContext(offered.filter(c => c.active).map(c => {
    if (c.kind === 'math') return { key: MATH, kind: 'math' };
    const CL = courseL(c), d = dictFor(c.key);
    const vb = parseVerbs((store.verbs[c.key] && store.verbs[c.key].csv) || BUNDLED_VERBS[`../dictionary/${CL.path}/verbs.csv`] || '', CL);
    const facts = conjFacts(CL, vb);
    const dl = dialogsOf(store, CL, d, vb), sh = sheetsOf(store, CL, d, vb), tx = readingOf(store, CL);
    return { dialogs: dl.length, sheets: sh.length, texts: tx.length, mix: dl.filter(x => x.order && x.gaps.length).length,
      sents: collectSentences(CL, d.words, dl, sh, tx).length, key: c.key, kind: 'vocab', lang: c.lang, arts: CL.quizArticles.length > 0, words: d.words, sets: sortSets(d.sets),
      verbs: vb.map(v => ({ verb: v.verb, ids: facts.filter(f => f.verb === v.verb).map(f => f.id) })) };
  })), [offered, dictFor, store.verbs, store.dialogs, store.sheets, store.reading]); // eslint-disable-line react-hooks/exhaustive-deps
  const A = store.ach || NO_ACH;
  // First start with achievements: grant what earlier progress proves (shown on the first visit to the tab).
  useEffect(() => {
    if (store.ach) return;
    const r = retro(achX, store.stats, okTotal.current), date = new Date().toISOString();
    achC.current = r.c;
    update(n => { if (!n.ach) n.ach = { earned: Object.fromEntries(r.ids.map(id => [id, date])), seen: [], c: r.c, q: [], retro: r.ids.length ? r.ids : null }; });
    // After this render's effects, so the tracking settings (configured further down) are in place.
    setTimeout(() => track.awards(r.ids, 'retro'), 0);
  }, [store.ach, achX]); // eslint-disable-line react-hooks/exhaustive-deps
  const grantDate = (a, ids, date) => ({ ...a.earned, ...Object.fromEntries(ids.map(id => [id, date])) });
  // Outside a round (a speaker tap, the Думи tab, the conjugation table): new achievements wait for the next result screen.
  function achEvent(kind, course) {
    const c0 = achC.current, c = onEvent(c0, kind, course);
    if (c === c0) return;
    achC.current = c;
    const st = storeRef.current, now = new Date();
    const got = grants(achX, { stats: st.stats, ok: okTotal.current, c, now }, (st.ach || NO_ACH).earned);
    track.awards(got, 'new', course || lang);
    update(n => { const a = n.ach || NO_ACH; n.ach = { ...a, c, earned: grantDate(a, got, now.toISOString()), q: [...a.q.filter(id => !got.includes(id)), ...got] }; });
  }
  // End of a round with at least one answer: counters of the round, then every achievement now met.
  function endRound(S) {
    if (S.ended) return;
    S.ended = true;
    const st = storeRef.current, a0 = st.ach || NO_ACH, end = new Date(S.finishedAt || Date.now());
    const math = S.kind === 'math';
    const R = { kind: S.kind, ex: S.info.ex, course: S.info.course, lang: math ? null : L.code, weak: S.weak, total: S.total, answered: S.seen.size,
      firstOk: S.firstOk, done: !S.early, perfect: isPerfect(S), start: new Date(S.startedAt), end, log: S.log, okWords: S.okWords, ids: [...S.seen],
      fmt: S.info.fmt,
      read: S.kind === 'read' ? { done: S.texts.filter(t => t.questions.every(q => S.seen.has(q.id))).map(t => t.id),
        perfect: S.texts.some(t => t.questions.every(q => S.seen.has(q.id) && !S.missed.has(q.id))) } : null,
      sheet: S.kind === 'sheet' ? { full: S.full, sheets: S.sheets.map(x => x.id), bank: S.sheets.some(x => { const b = x.items.filter(q => q.task === 'bank'); return b.length > 0 && b.every(q => S.seen.has(q.id) && !S.missed.has(q.id)); }) } : null,
      tables: math ? new Set([...S.seen].map(id => id.split(':')[2].split('x')[0])).size : 0 };
    const { c, hits } = onRound(achC.current, R, achX);
    achC.current = c;
    const got = grants(achX, { stats: st.stats, ok: okTotal.current, c, now: end }, a0.earned, hits);
    track.awards(got, 'new', S.info.course);
    S.news = [...a0.q.filter(id => !a0.seen.includes(id) && !got.includes(id)), ...got].map(id => BY_ID[id]).filter(Boolean);
    update(n => { const a = n.ach || NO_ACH; n.ach = { ...a, c, q: [], earned: grantDate(a, got, end.toISOString()) }; });
  }
  const hear = text => { achEvent('listen'); say(text); };

  // ----- usage tracking (docs/tracking.md) -----
  // On when this instance allows it ("tracking": true), languages.json gives a URL and has not switched it off,
  // and the parent's switch in the menu is on.
  // A copy of languages.json or the instance file downloaded before tracking existed has no "tracking" key: then the
  // files built into this version decide, rather than tracking staying off until the next update (up to 6 hours).
  const trackConf = store.langConf && 'tracking' in store.langConf ? store.langConf.tracking : bundledConf.tracking;
  const instTracking = store.instConf && 'tracking' in store.instConf ? store.instConf.tracking : BUNDLED_INSTANCE.tracking;
  const trackUrl = import.meta.env.VITE_TRACK_URL || (trackConf && trackConf.url) || '';
  const trackAllowed = instTracking === true && !(trackConf && trackConf.enabled === false) && !!trackUrl;
  const trackOn = trackAllowed && s.track !== false;
  useEffect(() => { track.configure({ on: trackOn, url: trackUrl }); track.appOpened(lang); }, [trackOn, trackUrl, lang]);

  // ----- downloads -----
  // Downloads languages.json and this instance's file; returns the titles of the courses now available here.
  async function checkLangs() {
    const [c, i] = await Promise.all([fetchLangConf(base), fetchInstance(base, INSTANCE).catch(() => null)]);
    update(n => { n.langConf = c; if (i) n.instConf = i; });
    return instanceCourses(coursesFrom(c), i || inst).filter(x => x.active).map(x => x.title);
  }
  async function pullLang(code, onAudio) {
    const c = byKey(code); if (!c) throw new Error('непознат курс');
    const CL = courseL(c);
    const { text, parsed } = await fetchDictionary(base, CL);
    const before = new Set(dictFor(code).words.map(w => w.id)), after = new Set(parsed.words.map(w => w.id));
    if (!after.size && before.size) throw new Error('във файла няма разпознати думи');
    update(n => { n.dicts = { ...n.dicts, [code]: { csv: text, updatedAt: Date.now(), problems: parsed.problems } }; });
    resetPrepared();
    // Verb tables are optional: a course without verbs.csv keeps working.
    let vb = [];
    try { const vt = await fetchVerbs(base, CL); if (vt !== null) { update(n => { n.verbs = { ...n.verbs, [code]: { csv: vt, updatedAt: Date.now() } }; }); vb = parseVerbs(vt, CL); } } catch (e) { /* keep the previous tables */ }
    // Dialogues are optional too.
    let dl = [];
    try { const dj = await fetchDialogs(base, CL); if (dj !== null) { update(n => { n.dialogs = { ...n.dialogs, [code]: { json: dj, updatedAt: Date.now() } }; }); dl = parseDialogues(dj, CL, parsed.words, vb).list; } } catch (e) { /* keep the previous dialogues */ }
    // Their pictures are shared by all languages.
    try {
      const pj = dl.length ? await fetchDialogueImages(base) : null;
      if (pj) { update(n => { n.dlgImages = { json: pj, updatedAt: Date.now() }; }); await prefetchImages(base + 'dialogues/img/', [...new Set(parseImages(pj).byWord.values())]); }
    } catch (e) { /* keep the previous list */ }
    // Written exercises are optional too; their sentences are recorded like dialogue lines.
    let ws = [];
    try { const sj = await fetchSheets(base, CL); if (sj !== null) { update(n => { n.sheets = { ...n.sheets, [code]: { json: sj, updatedAt: Date.now() } }; }); ws = parseSheets(sj, CL, parsed.words, vb).list; } } catch (e) { /* keep the previous sheets */ }
    let rt = [];
    try { const rj = await fetchReading(base, CL); if (rj !== null) { update(n => { n.reading = { ...n.reading, [code]: { json: rj, updatedAt: Date.now() } }; }); rt = parseReading(rj, CL).list; } } catch (e) { /* keep the previous texts */ }
    const audioTexts = [...parsed.words.map(full), ...vb.map(v => v.verb), ...vb.flatMap(v => v.forms.map(formText)), ...dl.flatMap(d => d.lines.map(l => l.text)),
      ...ws.flatMap(x => x.items.filter(q => q.text).map(q => q.text)), ...rt.flatMap(t => [...t.lines.map(l => l.text), ...t.questions.map(q => q.q)]),
      ...collectSentences(CL, parsed.words, dl, ws, rt).map(x => x.de)];
    const audio = await prefetchAll(audioBase(base, CL.code), audioTexts, onAudio);
    // Pictures are optional: without images.json (or offline) the words simply show none.
    try {
      const ij = await fetchImages(base, CL);
      if (ij) { update(n => { n.images = { ...n.images, [CL.code]: { json: ij, updatedAt: Date.now() } }; }); await prefetchImages(imgBase(base, CL.code), [...new Set(parseImages(ij).byWord.values())]); }
    } catch (e) { /* keep the previous list */ }
    return { parsed, audio, added: [...after].filter(x => !before.has(x)).length, removed: [...before].filter(x => !after.has(x)).length };
  }
  // Automatic updates: when the app opens or comes back to the screen, at most every 6 hours per course.
  const syncing = useRef(false), storeRef = useRef(store);
  storeRef.current = store;
  async function syncCourse(key, force) {
    if (syncing.current || !key || (typeof navigator !== 'undefined' && navigator.onLine === false)) return null;
    const last = (storeRef.current.syncAt || {})[key] || 0;
    if (!force && Date.now() - last < 6 * 3600e3) return null;
    syncing.current = true;
    try {
      try { await checkLangs(); } catch (e) { /* languages.json is optional for a word update */ }
      // Maths has no words: only the course list (languages.json, the instance file) is updated.
      if (key === MATH) { update(n => { n.syncAt = { ...(n.syncAt || {}), [key]: Date.now() }; }); return null; }
      const r = await pullLang(key);
      update(n => { n.syncAt = { ...(n.syncAt || {}), [key]: Date.now() }; });
      return r;
    } finally { syncing.current = false; }
  }
  useEffect(() => {
    const run = () => {
      syncCourse(lang).then(r => {
        if (!r || !r.added) return;
        toast(r.added === r.parsed.words.length ? `Изтеглени думи: ${r.added}` : `Нови думи: ${r.added}`);
      }).catch(e => { if (lang && lang !== MATH && !dictFor(lang).words.length) toast('Неуспешно изтегляне: ' + e.message); });
    };
    run();
    const onVis = () => { if (document.visibilityState === 'visible') run(); };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [lang]); // eslint-disable-line
  // "Обновяване на думите" in the language menu: courses and the current course's words, now.
  async function refreshNow() {
    if (isMath) return 'Налични курсове: ' + (await checkLangs()).join(', ');
    const r = await syncCourse(lang, true);
    if (!r) return 'Обновяването вече тече';
    return `Думите са обновени: ${r.parsed.words.length}` + (r.added ? `, нови ${r.added}` : '') + (r.audio.missing ? `. Без запис: ${r.audio.missing}` : '');
  }
  async function chooseLang(code) {
    update(n => { n.lang = code; });
    setView('home');
    // A course switched on after this version was built has no words inside the app yet:
    // the automatic update (effect on lang) downloads them; no second download here.
    if (code !== MATH && !dictFor(code).words.length) toast('Изтегляне на думите…');
  }

  // ----- session -----
  // extra: fields added to the session, e.g. limit (ms per answer in maths; 0 = none) and weak (a round of the
  // often-confused or missed questions, counted for an achievement).
  function run(pool, retry, kind, info, extra) {
    session.current = { ...extra, kind: kind || 'words', queue: pool.slice(), total: pool.length, firstOk: 0, seen: new Set(), missed: new Map(), reins: {}, cur: null, qid: 0, early: false, retry, startedAt: Date.now(), finishedAt: 0, shownAt: 0,
      info, weak: !!(extra && extra.weak), log: [], okWords: [] };
    track.sessionStart({ ...info, size: pool.length, rounds: extra && extra.rounds ? extra.rounds.length : 0 });
    // The matching exercise shows whole boards (S.rounds) instead of one question at a time.
    if (!session.current.rounds) next();
    setView('quiz');
  }
  function start(ids) {
    let pool = ids ? words.filter(w => ids.includes(w.id)) : eligible.slice();
    if (dir === 'art') pool = pool.filter(isArtWord);
    if (!pool.length) { toast('Няма думи за тези настройки'); return; }
    shuffle(pool);
    if (!ids && s.size !== 'all') pool = pool.slice(0, +s.size);
    run(pool, s.retry, 'words', { course: L.key, ex: dir, fmt: s.mode }, { weak: !!ids || s.filter === 'weak' });
  }
  // Matching: boards of up to 10 words, as many as chosen (fewer when the list is short); the given words (missed or
  // often confused ones) as boards too.
  function startMatch(ids) {
    const pool = shuffle(ids ? words.filter(w => ids.includes(w.id)) : eligible.slice());
    // A board needs a few words: a short list of missed words is filled up with other words of the course.
    if (ids && pool.length < 4) pool.push(...shuffle(words.filter(w => !ids.includes(w.id))).slice(0, 4 - pool.length));
    const rounds = buildRounds(L, pool, ids ? Math.ceil(pool.length / 2) : +(s.rounds || 1));
    if (!rounds.length) { toast('Нужни са поне две думи'); return; }
    const list = rounds.flat();
    run(list, false, 'words', { course: L.key, ex: 'match', fmt: 'test' }, { rounds, points: 0, maxPoints: rounds.reduce((n, r) => n + maxPoints(L, r), 0), weak: !!ids });
    session.current.cur = list[0]; session.current.shownAt = Date.now();
  }
  // A word of the matching board is finished: settled like a question.
  function settleWord(w, clean, info) { const S = session.current; if (!S) return; S.cur = w; S.maxSeen = (S.maxSeen || 0) + maxPoints(L, [w]); settle(clean, info); S.shownAt = Date.now(); }
  // Points of a matching session for usage statistics; a stopped one counts the words finished so far.
  const matchScore = (S, early) => (S.rounds ? { score: Math.max(0, S.points || 0), max_score: early ? S.maxSeen || 0 : S.maxPoints } : undefined);
  function finishMatch() { const S = session.current; if (!S || S.finishedAt) return; S.queue = []; next(); }
  // Conjugation: the given questions (missed or often confused ones), or the chosen verb group.
  function startConj(ids) {
    let pool = ids ? conjAll.filter(f => ids.includes(f.id)) : conjEligible.slice();
    if (!pool.length) { toast('Няма глаголи за тези настройки'); return; }
    shuffle(pool);
    if (!ids && s.size !== 'all') pool = pool.slice(0, +s.size);
    run(pool, s.retry, 'conj', { course: L.key, ex: 'conj', fmt: conjMode }, { weak: !!ids });
  }
  // Dialogues. Filling in: whole dialogues in order, gap by gap; the given questions (missed or often confused gaps)
  // bring back their dialogues; a wrong answer is not repeated within the round, the dialogue goes on.
  // Ordering: one question per dialogue; a dialogue put in order only after a mistake comes back (with "retry").
  function startDialog(ids) {
    let list = ids ? dialogs.filter(d => (dlgMix ? d.order && d.gaps.length && (ids.includes(d.order) || d.gaps.some(g => ids.includes(g.id))) : dlgOrder ? ids.includes(d.order) : d.gaps.some(g => ids.includes(g.id)))) : shuffle(dlgEligible.slice());
    if (!list.length) { toast('Няма диалози за тези настройки'); return; }
    if (!ids && s.dlgSize !== 'all') list = list.slice(0, +(s.dlgSize || 2));
    if (dlgOrder) run(list.map(orderItem), s.retry, 'dialog', { course: L.key, ex: 'dialog', fmt: 'order' }, { weak: !!ids });
    // Подреждане и попълване: each dialogue is first put in order (lines with blanks), then its gaps are typed.
    else if (dlgMix) run(list.flatMap(d => [orderItem(d), ...d.gaps]), false, 'dialog', { course: L.key, ex: 'dialog', fmt: 'mixed' }, { weak: !!ids, dialogs: list });
    else run(list.flatMap(d => d.gaps), false, 'dialog', { course: L.key, ex: 'dialog', fmt: dlgMode }, { weak: !!ids, dialogs: list });
  }
  // Written exercises: the tasks in sheet order; the given questions (missed or often confused ones) of any sheet.
  function startSheet(ids) {
    const list = ids ? sheets.filter(x => x.items.some(q => ids.includes(q.id))) : sheetSel;
    const items = ids ? list.flatMap(x => x.items.filter(q => ids.includes(q.id))) : sheetItems;
    if (!items.length) { toast('Няма упражнения за тези настройки'); return; }
    run(items, s.retry, 'sheet', { course: L.key, ex: 'sheet', fmt: sheetMode }, { weak: !!ids, sheets: list, items, full: !ids && sheetTask === 'all' });
  }
  // Reading: the questions of the chosen texts in order; the given questions (missed or often confused) of any text.
  function startRead(ids) {
    // Texts at random, those with questions not yet learned first, so every text of the list comes up.
    const open = t => t.questions.filter(q => !isLearned(store.stats[q.id])).length;
    const list = ids ? texts.filter(t => t.questions.some(q => ids.includes(q.id)))
      : shuffle(readSel.slice()).sort((a, b) => (open(b) > 0) - (open(a) > 0)).slice(0, readN);
    const items = list.flatMap(t => t.questions.filter(q => !ids || ids.includes(q.id)));
    if (!items.length) { toast('Няма текстове за тези настройки'); return; }
    run(items, false, 'read', { course: L.key, ex: 'read', fmt: 'test' }, { weak: !!ids, texts: list });
  }
  // Sentence matching: boards of 5 sentences (fewer boards when the list is short); missed sentences as boards too.
  function startSent(ids) {
    const pool = shuffle(ids ? sents.filter(x => ids.includes(x.id)) : sentSel.slice());
    if (ids && pool.length < 3) pool.push(...shuffle(sentSel.filter(x => !ids.includes(x.id))).slice(0, 3 - pool.length));
    const rounds = buildRounds(L, pool, ids ? Math.ceil(pool.length / 2) : +(s.sentRounds || 1), SENT_PER_ROUND);
    if (!rounds.length) { toast('Нужни са поне две изречения'); return; }
    const list = rounds.flat();
    run(list, false, 'sent', { course: L.key, ex: 'sent', fmt: 'test' }, { rounds, points: 0, maxPoints: list.length, weak: !!ids });
    session.current.cur = list[0]; session.current.shownAt = Date.now();
  }
  // Maths: a given list of facts (e.g. the often-confused ones), or the chosen tables in the chosen order.
  function startMath(list) {
    const m = store.math;
    let pool = list ? list.slice() : TESTS[m.test].facts(m.tables);
    if (!pool.length) { toast('Няма избрана таблица'); return; }
    if (list || m.order === 'mixed') shuffle(pool);
    if (!list && m.size !== 'all') pool = pool.slice(0, +m.size);
    run(pool, true, 'math', { course: MATH, ex: 'math', fmt: 'open' }, { limit: limitMs(m.timer), weak: !!list });
  }
  // The conjugation table: no answers, but opening and time spent count as a session.
  function openTable() { track.sessionStart({ course: L.key, ex: 'conj-table', fmt: 'table', size: verbs.length }); achEvent('table', L.key); setView('conj'); }
  function next() {
    const S = session.current;
    if (!S) return;
    if (!S.queue.length) {
      S.finishedAt = Date.now(); track.sessionEnd('done', matchScore(S, false)); endRound(S);
      // A round without a single mistake gets its own celebration on the result screen; it replaces a milestone label.
      if (isPerfect(S)) setParty(null);
      setView('result'); setTick(t => t + 1); return;
    }
    S.cur = S.queue.shift(); S.qid++; S.shownAt = Date.now();
    setTick(t => t + 1);
  }
  // info: { result: ok | typo | wrong | hint | shown | time, pick: wrong option chosen in the test format }.
  function settle(clean, info) {
    const S = session.current, w = S.cur, first = !S.seen.has(w.id);
    track.answer({ word: w.id, first, result: (info && info.result) || (clean ? 'ok' : 'wrong'), ms: Math.max(0, Date.now() - S.shownAt), pick: info && info.pick });
    S.seen.add(w.id);
    if (clean && first) S.firstOk++;
    // Reward: confetti after every 10 correct answers (no mistake, no hint; a repeated word counts too), counted across
    // rounds and exercises and kept on the device, so 10, 20, 30, ... whatever the length of a round.
    if (clean) {
      const n = ++okTotal.current;
      update(x => { x.okTotal = n; });
      if (n % 10 === 0) setParty({ id: Date.now(), n });
    }
    if (!clean) S.missed.set(w.id, w);
    // Achievement counters: kept in a ref like okTotal, so the store update only assigns a finished object.
    const before = storeRef.current.stats[w.id], after = { c: 0, w: 0, ...before };
    clean ? after.c++ : after.w++;
    S.log.push(clean);
    if (clean && S.kind === 'words') S.okWords.push(w.de);
    // Gaps of the dialogue format Подреждане и попълване are typed: they count like Свободен отговор.
    const c = onAnswer(achC.current, { clean, task: w.task, result: (info && info.result) || (clean ? 'ok' : 'wrong'), kind: S.kind, ex: S.info.ex, fmt: S.info.fmt === 'mixed' && !w.lines ? 'open' : S.info.fmt,
      lang: S.kind === 'math' ? null : L.code, art: w.art, word: w.de, fixed: isWeak(before) && isLearned(after), now: new Date() });
    achC.current = c;
    update(n => { n.ach = { ...(n.ach || NO_ACH), c }; });
    update(n => { const st = { ...(n.stats[w.id] || { c: 0, w: 0 }) }; clean ? st.c++ : st.w++; n.stats = { ...n.stats, [w.id]: st }; });
    if (!clean && S.retry && (S.reins[w.id] || 0) < 2) {
      S.reins[w.id] = (S.reins[w.id] || 0) + 1;
      S.queue.splice(Math.min(S.queue.length, 3 + Math.floor(Math.random() * 3)), 0, w);
    }
    setTick(t => t + 1);
  }
  function quit() {
    const S = session.current;
    track.sessionEnd('quit', S && matchScore(S, true));
    if (!S || !S.seen.size) { session.current = null; setView('home'); return; }
    S.early = true; S.finishedAt = Date.now(); endRound(S); setView('result');
  }


  const S = session.current;
  const shown = !lang ? 'lang' : view;
  const counts = Object.fromEntries(courses.map(c => [c.key, dictFor(c.key).words.length]));
  const withTabs = (isMath ? ['home', 'awards'] : ['home', 'words', 'awards']).includes(shown);
  const withTop = withTabs;
  // Achievements earned and not yet opened in the tab.
  const badge = useMemo(() => visibleAch(achX, A.earned).filter(e => A.earned[e.id] && !A.seen.includes(e.id)).length, [achX, A]);
  const toAwards = () => { session.current = null; setView('awards'); };
  // Usage statistics: time spent in the Думи and Награди tabs.
  useEffect(() => { if (shown === 'words' || shown === 'awards') track.sectionOpen(shown, lang); else track.sectionClose(); }, [shown, lang]);
  useEffect(() => { document.title = cur ? `Wordopedia: ${cur.title}` : 'Wordopedia'; }, [cur && cur.title]); // eslint-disable-line
  return (
    <div className={'wrap' + (withTabs ? '' : ' notabs')}>
      {withTop && (
        <div className="topbar">
          <LangMenu L={L} isMath={isMath} courses={offered} counts={counts} onPick={chooseLang} onRefresh={refreshNow} toast={toast}
            stats={trackAllowed ? s.track !== false : null} onStats={v => update(n => { n.settings = { ...n.settings, track: v }; })}
            device={trackOn ? DEVICE : null} />
        </div>
      )}
      {shown === 'lang' && <LangPick courses={offered} counts={counts} onPick={chooseLang} onCheck={checkLangs} toast={toast} />}
      {isMath && shown === 'home' && <MathHome store={store} update={update} toast={toast} onStart={startMath} />}
      {isMath && shown === 'quiz' && S && S.cur && <MathQuiz S={S} onSettle={settle} onNext={next} onQuit={quit} />}
      {isMath && shown === 'result' && S && <Result S={S} item={f => `${factText(f)} = ${f.answer}`} news={S.news} onAwards={toAwards} onAgain={() => startMath()} onMissed={ids => startMath([...S.missed.values()].filter(f => ids.includes(f.id)))} onHome={() => { session.current = null; setView('home'); }} />}
      {!isMath && shown === 'home' && <Home L={L} dir={dir} store={store} update={update} sets={sets} words={words} eligibleCount={eligible.length} setSel={setSel}
        verbs={verbs} conjAll={conjAll} conjGroups={conjGroups} conjSel={conjSel} conjSets={conjSets} conjCount={conjEligible.length}
        dialogs={dlgEligible} dlgAll={dialogs} hasPics={images.byWord.size > 0} sheetsAll={sheets} sheetTask={sheetTask} sheetMode={sheetMode} sheetSel={sheetSel} sheetCount={sheetItems.length}
        texts={readSel} textsAll={texts} readN={readN} sents={sentSel} sentsAll={sents}
        onStart={() => (dir === 'match' ? startMatch() : dir === 'dialog' ? startDialog() : dir === 'sheet' ? startSheet() : dir === 'read' ? startRead() : dir === 'sent' ? startSent() : dir !== 'conj' ? start() : conjMode === 'table' ? openTable() : startConj())}
        onPractise={ids => (dir === 'conj' ? startConj(ids) : dir === 'sheet' ? startSheet(ids) : dir === 'read' ? startRead(ids) : dir === 'sent' ? startSent(ids) : dir === 'match' ? startMatch(ids) : dir === 'dialog' ? startDialog(ids) : start(ids))} />}
      {!isMath && shown === 'conj' && verbs.length > 0 && <Conj verbs={verbs} abase={abase} say={say} hear={hear} ibase={ibase} picFor={picFor} onClose={() => { track.sessionEnd('done'); setView('home'); }} />}
      {!isMath && shown === 'quiz' && S && S.cur && S.kind === 'conj' && <ConjQuiz L={L} S={S} facts={conjAll} mode={conjMode} retry={s.retry} autoSpeak={s.autoSpeak} pics={s.pics}
        say={say} hear={hear} abase={abase} ibase={ibase} picFor={picFor} onSettle={settle} onNext={next} onQuit={quit} />}
      {!isMath && shown === 'quiz' && S && S.rounds && <MatchQuiz key={S.startedAt} L={L} S={S} settings={s} say={say} hear={hear} abase={abase} ibase={ibase}
        onSettle={settleWord} onFinish={finishMatch} onQuit={quit} />}
      {!isMath && shown === 'quiz' && S && S.cur && S.kind === 'dialog' && S.info.fmt !== 'order' && !S.cur.lines && <DialogQuiz key={S.startedAt} L={L} S={S} mode={S.info.fmt === 'mixed' ? 'open' : S.info.fmt} autoSpeak={s.dlgSpeak !== false} words={dict.words} verbs={verbs}
        say={say} hear={hear} abase={abase} onSettle={settle} onNext={next} onQuit={quit} />}
      {!isMath && shown === 'quiz' && S && S.cur && S.kind === 'dialog' && S.cur.lines && <DialogOrder key={S.qid} S={S} retry={S.retry} blanks={S.info.fmt === 'mixed'} hear={hear} abase={abase}
        picBase={dlgBase} picFor={dlgPicFor} onSettle={settle} onNext={next} onQuit={quit} />}
      {!isMath && shown === 'quiz' && S && S.cur && S.kind === 'sheet' && <SheetQuiz key={S.startedAt} L={L} S={S} mode={S.info.fmt} autoSpeak={s.autoSpeak} words={dict.words} verbs={verbs}
        say={say} hear={hear} abase={abase} onSettle={settle} onNext={next} onQuit={quit} />}
      {!isMath && shown === 'quiz' && S && S.cur && S.kind === 'read' && <ReadQuiz key={S.startedAt} L={L} S={S} hear={hear} abase={abase} onSettle={settle} onNext={next} onQuit={quit} />}
      {!isMath && shown === 'quiz' && S && S.cur && S.kind !== 'conj' && S.kind !== 'dialog' && S.kind !== 'sheet' && S.kind !== 'read' && !S.rounds && <Quiz key={S.qid} L={L} dir={dir} S={S} settings={s} words={words} say={say} hear={hear} abase={abase} ibase={ibase}
        onSettle={settle} onNext={next} onQuit={quit} />}
      {!isMath && shown === 'result' && S && <Result S={S} item={S.kind === 'conj' ? conjText : S.kind === 'sheet' ? sheetText : S.kind === 'read' ? readText : S.kind === 'sent' ? sentText : S.kind === 'dialog' ? (x => (x.lines ? dialogueText(x) : gapText(x))) : null} news={S.news} onAwards={toAwards}
        onAgain={() => (S.kind === 'conj' ? startConj() : S.kind === 'sheet' ? startSheet() : S.kind === 'read' ? startRead() : S.kind === 'sent' ? startSent() : S.kind === 'dialog' ? startDialog() : S.rounds ? startMatch() : start())}
        onMissed={ids => (S.kind === 'conj' ? startConj(ids) : S.kind === 'sheet' ? startSheet(ids) : S.kind === 'read' ? startRead(ids) : S.kind === 'sent' ? startSent(ids) : S.kind === 'dialog' ? startDialog(ids) : S.rounds ? startMatch(ids) : start(ids))} onHome={() => { session.current = null; setView('home'); }} />}
      {shown === 'words' && <Words L={L} store={store} sets={sets} words={words} say={hear} abase={abase} ibase={ibase} images={images} />}
      {shown === 'awards' && <Awards x={achX} D={{ stats: store.stats, ok: store.okTotal, c: A.c, now: new Date() }} A={A} onDetail={id => track.awardOpened(id, lang)}
        onSeen={ids => update(n => { const a = n.ach || NO_ACH; n.ach = { ...a, seen: [...new Set([...a.seen, ...ids])] }; })}
        onRetroDone={() => update(n => { n.ach = { ...(n.ach || NO_ACH), retro: null }; })} onLater={() => setView('home')} />}
      {withTabs && <TabBar view={shown} isMath={isMath} badge={badge} onView={v => { if (v === 'words') achEvent('words'); setView(v); }} />}
      {party && <Confetti key={party.id} label={`${party.n} верни отговора`} onDone={() => setParty(null)} />}
      {ENV !== 'production' && <div className="envtag" aria-hidden="true">{ENV}</div>}
      <div className={'toast' + (toastMsg ? ' show' : '')} role="status" aria-live="polite">{toastMsg}</div>
    </div>
  );
}
