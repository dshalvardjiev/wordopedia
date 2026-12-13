# Wordopedia: notes for Claude

Vocabulary and maths practice PWA for a Bulgarian-speaking learner (a child). Owner: D (dshalvardjiev).
UI text is Bulgarian; code, comments, commits and docs are English. See README.md for content formats, docs/tracking.md
for usage tracking and docs/profiles.md for profiles, saved progress and the scoreboard.

## Stack and deployment
- React 18 + Vite 5 + vite-plugin-pwa (`registerType: 'autoUpdate'`). No backend apart from the optional profiles server
  (`profiles/server.mjs`, switched on per instance). Tests: `npm test` (`node --test`, `test/`).
- GitHub Pages via `.github/workflows/deploy.yml` on push to `main` (paths outside `dictionary/`, plus
  `dictionary/instances/`); a push to `staging` starts it on `main` through `staging.yml`, because the Pages
  environment deploys from the default branch. One Vite build per instance (`scripts/build-all.mjs`): start page `landing/` at the
  root, `<instance>/` folders from `main`, the `staging` instance from the `staging` branch into `staging/`.
  `.github/workflows/audio.yml` records missing words/verb forms with Piper TTS and commits them to the same branch.
  `.github/workflows/check.yml` runs `npm run check` (content validation), and for PRs `npm test` and a build of all instances.
- Commit directly to `main` (owner's instruction). Every merge or finished change also goes to `staging` right away
  (`git push origin HEAD:staging` when it fast-forwards; otherwise merge into `staging` and push), so it can be tried
  at …/wordopedia/staging/ (owner's instruction). Content in `dictionary/` is fetched at runtime from
  raw.githubusercontent.com, so content changes need no release; the bundled copy is only the first-start fallback.

## Code map
- `src/App.jsx`: state, course selection, session engine (`run/next/settle`), automatic updates (`syncCourse`),
  achievements glue (`achX` context, `achEvent`, `endRound`, retro grant on the first start), profiles (picker gate,
  `applyLearner`, saver, `syncProfile`, `chooseProfile`).
- `src/lib/langs.js`: per-language rules (articles, letter keys, pronouns, normalisation). `courses.js`: courses from
  `languages.json`, and `instanceCourses()` for an instance's selection and labels. `content.js`: build-time
  instance (`VITE_INSTANCE`), environment (`VITE_ENV`), bundled instance file, storage key. `dictionary.js`/`csv.js`/`verbs.js`: parsing. `match.js`: answer checking and quiz options.
  `conj.js`: conjugation exercise (questions per verb and pronoun, answer checking, options).
  `audio.js`: recordings (Cache Storage) and device-voice fallback. `sync.js`: downloads. `store.js`: localStorage.
  `math.js`: maths tests. `track.js`: usage events (queue, batches to the Worker; see docs/tracking.md).
  `images.js`: word pictures (`parseImages` is pure, also used by `check-content.mjs`).
  `dialogs.js`: dialogue exercise (`parseDialogues` checks each gap against the course's words and verb tables; options,
  answer checking; line order helpers); pure, also used by `check-content.mjs`.
  Pictures of dialogue people and scenes: `dictionary/dialogues/images.json` + `img/` (all languages).
  `pairs.js`: matching exercise (boards of 10 without clashing words, article step per language, points); pure.
  `progress.js`: `isLearned`/`isWeak`. `ach.js`: achievements (catalogue of 98, deferred ones listed in a comment;
  visibility, progress, counters `onAnswer`/`onEvent`/`onRound`, `grants`, `retro`); pure, runs in Node.
  `learner.js`: the learner's own data (`learnerOf`, schema check `cleanLearner` with the counter list `COUNTERS`,
  `mergeLearner`, `summarize`, profile names and pictures); pure, also used by `profiles/server.mjs`.
  `profiles.js`: profiles API client and the saver (one request in flight, 409 merge-and-retry); no React.
- `src/components/`: `Home`, `Quiz`, `Result`, `Words` (vocabulary), `Conj` (conjugation table), `ConjQuiz`
  (conjugation test / typed; not keyed by question, like `MathQuiz`), `MatchQuiz` (matching exercise: whole boards
  from `S.rounds`; App settles each finished word through `settleWord`, which sets `S.cur`), `LangPick`,
  `Chrome` (language menu, tab bar: three tabs, two in maths, with the count of new achievements),
  `ui` (flags, icons, segmented control), `math/`, `Pic` (a word's picture),
  `DialogQuiz` (dialogues, formats test/open: gaps; not keyed by question, like `ConjQuiz`; lines from `S.dialogs`;
  CSS `dl-*`), `DialogOrder` (dialogues, format order: lines dragged into order; keyed by question; CSS `do-*`),
  `Confetti` (reward burst; canvas with `pointer-events: none`, never takes focus). `Result` exports `isPerfect(S)`.
  `Awards` (the Награди tab: summary, categories, detail sheet, Retro panel; `NewAwards` for the result screen).
  `Profiles` (profile picker and new-profile form; `Scoreboard`, rendered by `Awards` as `board`; CSS `prof-*`, `sb`).
- `profiles/server.mjs`: profiles server (node:http + node:sqlite, no dependencies; handler factory with the database
  and a clock injected, for `test/server.test.mjs`). See docs/profiles.md.
- `scripts/make_audio.py`: used by the recordings workflow; runs locally with piper-tts and ffmpeg.
- `worker/`: Cloudflare Worker + D1 (EU) for usage events; deployed by `.github/workflows/worker.yml`.
- `dashboard/`: local reports page (`npm run dashboard`, http://127.0.0.1:8788); `queries.mjs` mirrors the views in
  `worker/migrations/` with filters, so a view change needs the same change there. Token in `dashboard/.env` (D1 Read).
  Queries run on a local SQLite copy (`dashboard/data/events.db`, git-ignored, never commit it; `localdb.mjs`,
  `node:sqlite`), updated incrementally by `rx`; never run report queries against D1 (they used up the free daily
  rows-read allowance).
  Tabs: Overview (aggregates) and Devices (per device: Activity, the reports narrowed by `dev`; Sessions, replay). Ids from the browser are validated before
  they are inlined into SQL (`validId`); device names live only in the browser's localStorage.

## Invariants (break these and saved progress or audio silently breaks)
- Course key vs language: `L.code` is the language (rules, voice, `dictionary/<code>/audio/`); `L.key` and `L.path`
  belong to the course (storage, word ids, `dictionary/<path>/words.csv`). Single-course languages use key = code.
- Rewards: `settle(clean)` raises `store.okTotal` (correct answers ever, per instance) and plays confetti at every
  multiple of 10; a perfect round (`isPerfect`) clears that confetti and shows the medal on the result screen. A
  question's "повторение" badge is decided when it appears (`useState`/`useMemo` on `S.qid`), not after `settle`.
- Achievements (`store.ach`; per device, synced only through a profile, see Profiles below): `{earned: {id: ISO date},
  seen: [ids], c: {counters}, q: [ids for the next result screen], retro: [ids] | null}`; `null` until the first start
  with achievements, which grants what earlier progress proves (`retro()`: only `retro` entries, never `fix-*`;
  `c.ok0` = stored correct answers above `okTotal`) and shows the Retro panel on the first visit to the tab. Earned ones stay earned.
  Counters live in the `achC` ref (like `okTotal`); store updaters only assign finished objects (StrictMode runs
  them twice). Keep counters small: no per-word logs (the localStorage quota is shared by all instances). Keys:
  `ok0`, `run`/`runB` (correct in a row, best), `pf` (perfect rounds of 10+), `pfd {d, n}`, `fin`, `weak`, days in
  local time `d`/`st`/`stB`/`dt`, week `wk`/`wb` (Monday-based bits), `art`/`der`/`die`/`das`, `xbg`/`bgx`, `typed`,
  `tnh`/`tnhB` (typed without hint, wrong try or shown answer), `acc` (French accents typed exactly), `fix` (weak ->
  learned in `settle`), `listen` (explicit taps only), `ex {course: tiles}`, `crs`, `tl {d, l}`, `table`, `words`.
  A new counter also goes into `COUNTERS` in `learner.js` with its type (otherwise it is dropped on load and refused by
  the profiles server) and into the merge rules there when it is day- or week-scoped.
  Grants are computed at round end (`endRound`) and for events outside rounds (`achEvent`: speaker/word taps, Думи
  tab, conjugation table; queued in `q`), never during a question, so the answer input is never re-mounted.
- Achievement visibility: computed at runtime from the instance's active courses and their live word lists, verb
  tables and maths (`achContext`), by `scope` (all, vocab, de, fr, verbs, math, articles, dated, multi2, langs2,
  lang3), `need` ([words | sets | verbs | letters, n]) and `EXTRA` (pillar or irregular verbs present, a set of 20+,
  Katze and Tatze). Hidden ones never show, not even locked; "N от M" counts visible ones. Ids must not change once
  published (earned dates are keyed by them).
- Word id = `<courseKey>:<setId>|<article word>`; progress (`stats`) is keyed by it. Changing a set id or a word
  resets that word's progress.
- localStorage key `wordopedia.<instance>`, `version: 2`. All instances share one origin, so the key is the only
  separation. `production` copies the former root app's `woerter.v1` on first start: never delete that key.
  Migrate in `store.js` when the shape changes; `migrate()` runs only for a missing version or one below 2
  (newer data is kept as it is, so a later version never gets its ids prefixed again). `loadStore` keeps only the
  fields it lists: a new field must be added there. The learner's own fields go through `normLearner` (schema check
  of learner.js, defaults). The audio cache `woerter-audio-v1` is shared by all instances.
- Instance ids (folder names) and course keys must not be renamed once published.
- `navigateFallback: null` in `vite.config.js`: otherwise one folder's service worker answers navigations to another
  folder. `landing/sw.js` must stay: it retires the former root app's service worker on installed phones.
- Must match between JS and Python: `slug` (audio.js ↔ make_audio.py), article lists (langs.js `articles` ↔
  `ARTICLES`), pronouns (langs.js `pronouns` ↔ `PRONOUNS`), French elision (langs.js `elide` + verbs.js `VOWEL` ↔
  `ELIDE` + `VOWEL`), dialogue lines (dialogs.js `lineText` ↔ `line_text`): recordings of verb forms are found by their text (`j'ai`, `er, sie, es ist`).
- Dialogue progress id = `<courseKey>:dlg:<dialogue id>:<gap number>` (gaps) or `<courseKey>:dlg:<dialogue id>`
  (ordering); kind `dialog`, exercise `dialog`, formats `test` | `open` | `order` (`settings.dlgMode`); gap dialogues are
  whole in a round (no repeats inside it). Word-list choice `setByLang[key]`: `all` | `latest` | `last4` | set id
  (`setIds()` in dictionary.js); verb groups also take `last4` (last four groups of verbs.csv).
- Conjugation progress id = `<courseKey>:conj:<verb>:<column>` (e.g. `fr:conj:être:nous`); sessions carry `kind`
  (`words` | `conj`). The verb group is `setByLang['<courseKey>:conj']`; the format is `settings.conjMode`.
- Learners must not be able to add or change words, answers or verbs in the app (owner's decision).
- Profiles (instance key `profiles`; docs/profiles.md): without the key the app makes no profiles request and shows no
  picker. Learner data = `lang`, `settings`, `setByLang`, `stats`, `math`, `okTotal`, `resets`, `ach`; `settings.track`,
  `ach.q`, `ach.retro`, `ach.c.run` and `ach.c.tnh` never leave the device (`learnerOf`). Learner data only grows: a
  new way to clear progress goes through `resetStats` (dated marker per stats id prefix) or is device-only, otherwise
  merging brings it back. `applyLearner` is the only way server data enters the store and resets the
  `okTotal`/`achC` refs; merging is `mergeLearner` only (app and server), never lowers progress except through a
  maths-table reset (which clears that table on every copy, including answers a copy gave before it saw the reset;
  markers only `math:<test>:`, at most 32, never carried in by a joining device), and must stay pure
  (StrictMode, deep-frozen test inputs). Saves are triggered by reference changes of the learner fields, so content
  downloads must keep those references. Switching profiles saves the current one first and never merges it into the
  next. Tracking never sends profile names or ids.
- Usage events: the lists of event kinds, exercises, formats, results, statuses, sections and award kinds must match
  between `App.jsx` / `track.js` / `MatchQuiz` and `toRow` in `worker/src/index.js` (the Worker drops events it does not
  know); a new event field also needs a column (new migration), `COLUMNS` and `KEEP` in the Worker. Never send the instance,
  names or typed text. `track.js` must not touch React state. Device code = 8 characters (`wordopedia.<instance>.dev`,
  backup in Cache Storage `wordopedia-id`); the Worker keeps only the first 8 characters of `dev`, and the menu shows
  and changes the code (`deviceCode`/`setDeviceCode`): changing that length splits every device's history. `worker/migrations/` is append-only once applied. `images.js`: word pictures (`parseImages` is pure, also used by `check-content.mjs`).

## Pitfalls already hit
- Phone keyboards: never re-mount or re-key the answer `<input>` while typing (Android/iOS keyboards close or drop
  composed text). Shake via `classList`; `MathQuiz` keeps one input mounted across questions.
- iOS audio: `play()` must run inside the tap. `prepare()` builds blob URLs ahead; blobs need type `audio/mpeg`.
- Never fall back to a voice of another language; show a message instead.
- CSS class names are global: `.form` was once reused for conjugation cells and broke the search field.
- Two downloads for one course must not run at once: only `syncCourse` downloads (it has a lock).

## Verifying changes
- `npm test` (learner merge and schema, profiles server, client saver), `npm run check`, `npm run build:all` (and `node scripts/build-all.mjs --env staging --out <dir>`); serve the output
  under a `/wordopedia/` path to reproduce GitHub Pages.
- `npx vite build`, then headless Chromium (Playwright, `is_mobile`, `has_touch`) against `dist/` served locally.
- Point the app at a local dictionary copy with `VITE_DICT_BASE=http://127.0.0.1:8081/<dir>/ npx vite build
  --outDir dist-test` and a static server that sends `Access-Control-Allow-Origin: *`.
- Simulate phone keyboards with CDP `Input.imeSetComposition` + `Input.insertText`, not `keyboard.type`.
- Playwright `text=` selectors match substrings; prefer class or `aria-label` selectors.
- Unused code: `npx -y knip@5`.
- Transcribing handwritten lists: check line by line, flag notebook mistakes instead of copying them
  (e.g. "der Ente" was stored as die Ente), and have a second pass compare the CSV with the photos.

## Design
Exercise-book theme: ruled sheet with red margin for words, squared sheet for maths; ink-blue actions
(`--pen`); der/die/das colours are a teaching code (blue/red/green), keep them. Copy: plain Bulgarian, sentence
case, no all-caps labels. Formal and impersonal: no second- or first-person forms (owner's request), so
"Превод", "Проверка", "Показване на отговора", not "превеждаш", "Провери", "Обновявам".
