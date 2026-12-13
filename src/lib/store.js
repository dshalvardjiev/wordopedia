// Everything the learner owns lives in localStorage, one key per instance (see content.js);
// dictionaries are cached copies of the remote CSV files.
import { DEFAULT_MATH } from './math.js';
import { STORE_KEY as KEY, LEGACY_STORE_KEY } from './content.js';
import { cleanLearner } from './learner.js';

export const DEFAULT_DICT_BASE = import.meta.env.VITE_DICT_BASE ||
  'https://raw.githubusercontent.com/dshalvardjiev/wordopedia/main/dictionary/';
// rounds: boards of 10 words in the matching exercise ('1', '2', '3' or '5').
// dlgSize: dialogues per round in the dialogue exercise ('1', '2', '3' or 'all'); dlgMode: its format, 'test' (gaps,
// choice of four), 'open' (gaps, typed) or 'order' (lines put in order); dlgSpeak: a completed line is spoken in the gap
// formats (on by default; autoSpeak is the words' and conjugation's own switch).
// pics: word pictures in the exercises: question cards, matching, conjugation questions (off by default; Думи and the
// verb table always show them).
// conjMode: 'table' (forms revealed by tapping), 'test' (choice of four) or 'open' (typed) for the conjugation exercise.
const DEFAULT_SETTINGS = { dir: 'x-bg', mode: 'test', conjMode: 'table', filter: 'all', size: 'all', reqArt: true, retry: true, autoSpeak: false, track: true, rounds: '1', dlgSize: '2', dlgMode: 'test', dlgSpeak: true, pics: false };

// Version 1 ids never carry a language prefix, so every key gets one.
const prefixKeys = (o, l) => Object.fromEntries(Object.entries(o || {}).map(([k, v]) => [l + ':' + k, v]));

// Version 1 (German only) -> version 2 (several languages). Old progress becomes German progress.
// Own words, own synonyms and switched-off words of version 1 are dropped: learners no longer edit content.
// Only data without a version or with a version below 2 is converted; anything newer is kept as it is.
const isOld = s => typeof s.version !== 'number' || s.version < 2;
function migrate(s) {
  if (!isOld(s)) return s;
  const dirMap = { 'de-bg': 'x-bg', 'bg-de': 'bg-x', art: 'art' };
  const st = s.settings || {};
  return {
    version: 2,
    lang: 'de',
    settings: { ...st, dir: dirMap[st.dir] || 'x-bg' },
    setByLang: { de: st.set || 'all' },
    stats: prefixKeys(s.stats, 'de'),
    dicts: s.dict ? { de: { csv: s.dict.csv, updatedAt: s.dict.updatedAt, problems: s.dict.problems } } : {},
    // The folder layout changed (one sub-folder per language), so an old custom address cannot be reused.
    dictBase: null,
  };
}

export function loadStore() {
  let s = null;
  try {
    // First start of "production": take over the data of the former root app (the old key is left as it was).
    s = JSON.parse(localStorage.getItem(KEY) ?? (LEGACY_STORE_KEY && localStorage.getItem(LEGACY_STORE_KEY)));
  } catch (e) { /* storage unavailable */ }
  if (s && isOld(s)) s = migrate(s);
  s = s || { version: 2 };
  const l = normLearner(s);
  return {
    version: 2,
    lang: l.lang,                      // null until the learner picks a language
    settings: l.settings,
    setByLang: l.setByLang,            // lang -> 'all' | 'latest' | set id
    stats: l.stats,                    // word id -> {c, w}; ids start with the language code
    dicts: s.dicts || {},              // lang -> {csv, updatedAt, problems}
    langConf: s.langConf || null,      // last downloaded dictionary/languages.json
    instConf: s.instConf || null,      // last downloaded dictionary/instances/<instance>.json
    dictBase: s.dictBase || null,      // dictionary folder override (no UI; used for testing); null = default
    math: l.math,                      // maths settings: test, tables, order, size, timer
    okTotal: l.okTotal,                // correct answers ever (no mistake, no hint): confetti every 10
    resets: l.resets,                  // stats id prefix -> ISO date of its last reset (learner.js resetStats)
    syncAt: s.syncAt || {},            // course key -> time of the last automatic word update
    verbs: s.verbs || {},              // course key -> {csv, updatedAt}: downloaded verbs.csv
    images: s.images || {},            // language code -> {json, updatedAt}: downloaded images.json
    dialogs: s.dialogs || {},          // course key -> {json, updatedAt}: downloaded dialogues.json
    dlgImages: s.dlgImages || null,    // {json, updatedAt}: downloaded dialogues/images.json (people and scenes)
    ach: l.ach,                        // achievements (lib/ach.js); null until the first start with achievements
    // With a profiles server (docs/profiles.md): {id, name, emoji, rev, unsaved: learner data changed since the last
    // save, join: the next save brings this device's earlier progress into the profile}; null without one.
    profile: s.profile || null,
  };
}
// The learner's own fields (learner.js), checked, with defaults filled in. Achievements on this device: earned
// {id: ISO date}, seen [ids], c {counters}, q [ids for the next result screen], retro [ids granted from earlier
// progress, until their panel is closed] or null.
export function normLearner(x) {
  const { data } = cleanLearner(x);
  const a = data.ach;
  return {
    lang: data.lang,
    settings: { ...DEFAULT_SETTINGS, ...data.settings },
    setByLang: data.setByLang,
    stats: data.stats,
    math: { ...DEFAULT_MATH, ...data.math },
    okTotal: data.okTotal,
    resets: data.resets,
    ach: a && { earned: a.earned, seen: a.seen, c: a.c, q: a.q || [], retro: a.retro },
  };
}
export function saveStore(st) { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { /* ignore */ } }

// Dated sets ("2026-11") newest first, then undated sets, last one in the file first.
export function sortSets(sets) {
  const dated = sets.filter(s => /^\d/.test(s.id)).sort((a, b) => (a.id < b.id ? 1 : a.id > b.id ? -1 : 0));
  const undated = sets.filter(s => !/^\d/.test(s.id)).reverse();
  return [...dated, ...undated];
}
