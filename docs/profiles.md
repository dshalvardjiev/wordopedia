# Profiles, saved progress and the weekly scoreboard

Optional, per instance. Code: `profiles/server.mjs` (server), `src/lib/learner.js` (data, merge, schema check; shared
by app and server), `src/lib/profiles.js` (API client and saver), `src/components/Profiles.jsx` (picker, scoreboard),
the profiles section of `src/App.jsx`. Tests: `test/` (`npm test`).

An instance file with `"profiles": "<API base URL>"` switches on:
- a picker ("Кой ще се упражнява?") on a device without a chosen profile: the server's profiles and a form for a new
  one (name and picture from a fixed list); no PIN;
- saving the learner's own data to the server and loading it back, merged, on every device using the profile;
- a weekly scoreboard of all profiles in the Награди tab.

Without the key nothing of this runs: no picker, no requests, no menu entry; the store only gains `profile: null`.
A copy of the instance file downloaded before the key existed defers to the one built into the app (like `tracking`).

## Learner data
`{lang, settings, setByLang, stats, math, okTotal, ach}` (`learnerOf`): the only part that leaves the device.
`settings.track` (the parent's consent to usage statistics) and `ach.q` (the next result screen's list) stay on the
device. Content caches (`dicts`, `verbs`, `images`, …) are never sent.

Schema check (`cleanLearner`, used by the server on every save and by `normLearner` in `store.js` for local and
downloaded data): `stats` ids are strings up to 200 characters with integer `c`/`w` >= 0; `okTotal` an integer >= 0;
`settings`, `setByLang`, `math` flat objects of plain values; `ach.earned` values ISO dates; `ach.c` only the counters
listed in `COUNTERS` (learner.js), each of its type. Keys `__proto__`, `constructor` and `prototype` are dropped.
A counter added to `ach.js` must be added to `COUNTERS`, or it is dropped on load and refused by the server (a test
runs the `ach.js` counter functions against the list).

## Merge (`mergeLearner(preferred, other)`)
Two-way, never loses an answer that was counted; merging a copy with itself changes nothing.
- `stats`: union of ids; `c` and `w` each the larger. `okTotal`: the larger.
- `ach`: null on one side takes the other. `earned`: union, each with the earlier date. `seen`: union. `retro`: the
  preferred side's unless null. `q`: union (only the device's own copy has one).
- `ach.c`: day group `d`/`st` from the side with the later day (same day: the longer streak); week group `wk`/`wb` from
  the later week (same week: bits combined); `pfd {d, n}` and `tl {d, l}` from the later day (same day: the larger `n`,
  the union of `l`); every other number the larger, lists and per-course lists a union.
- `lang`, `settings`, `setByLang`, `math`: the preferred side's, the other's where missing.

Two copies of a profile that were both practised on (e.g. Safari and the home-screen app on one iPad) keep the larger
of the two totals, not their sum.

## App
- `applyLearner(data, mode)` in App.jsx is the only way server data enters the store; it also resets the refs seeded
  from the store (`okTotal`, `achC`). `merge` (app opens, comes back to the screen, a save answered 409): the device's
  choices win. `join` (the first profile chosen on a device): the same, but the server's choices win while the device
  has no language yet. `replace` (switching to another profile): the server's data alone; `ach.q` is cleared.
  Choices are never changed while a round runs.
- The first profile chosen on a device receives the device's progress; its first save is flagged `merge`, so that
  progress does not count for the week. Switching to another profile saves the current one first and is refused
  (message) while that save fails; the previous profile's data never moves to the next one.
- Saving: a learner field changes (reference comparison, so downloads never trigger it) -> `store.profile.unsaved`
  (persisted) and a save 3 seconds after the last change; data loaded from the server is saved back at once when the
  device had more. One request in flight; a response for a profile that is no longer the current one is dropped. 409:
  merged with the server's copy and saved again; the merged data comes back into the store. No connection or a server
  error: message "Няма връзка със сървъра. Нов опит след малко." once, then a new try every 30 seconds. 400/413:
  message, no more tries until the profile is chosen again.
- Leaving the screen (`visibilitychange` hidden, `pagehide`) saves at once with `keepalive` when the body is up to
  60 KB; best effort only: the `unsaved` marker makes the next start save what did not get through.
- A profile the server no longer knows (404) is forgotten and the picker shows again; the device keeps its data, which
  joins the next profile chosen.
- Tracking never sends profile names or ids.

Store field `profile`: `{id, name, emoji, rev, unsaved, join}` or `null` (`join`: the next save carries the device's
earlier progress, flagged `merge`).

## HTTP API
JSON; every response has `Cache-Control: no-store`; the app fetches with `cache: 'no-store'`.
- `GET /health` -> 200 `ok`.
- `GET /profiles` -> `[{id, name, emoji, learned, okTotal, achievements, week}]`, best `week` first, then by name.
- `POST /profiles` `{name, emoji}` -> 201 `{id, name, emoji, rev: 0}`; 400 invalid; 409 name taken (names are unique
  ignoring case and Unicode form: `name.normalize('NFC').toLocaleLowerCase('bg')`, a UNIQUE index).
- `GET /profiles/:id` -> `{id, name, emoji, rev, data}` (`data` null before the first save); 404 unknown.
- `PUT /profiles/:id` `{rev, data, merge?}` -> 200 `{rev}` when `rev` is the current one; 409 `{rev, data}` (the current
  copy) when not; 400 invalid; 404 unknown; 413 body over 1 MB. The server merges the stored copy into `data`
  (`mergeLearner`, `data` preferred), so no client lowers stored progress, and computes the summary itself
  (`summarize`: questions learned, `okTotal`, achievements earned).
- `OPTIONS` -> 204; CORS headers only with `ORIGIN` set.

Weekly figure: the server keeps `week_start` (Monday of the week, server time zone `TZ`) and `week_base`. The first
save sets the base to its `okTotal`; the first save of a later week moves the base to the `okTotal` stored before it;
a save flagged `merge: true` raises the base by its jump. `week` = `okTotal - week_base` while `week_start` is the
current Monday, else 0.

## Running a server
Node 22.5 or later (`node:sqlite`), no dependencies. It imports `src/lib/learner.js` and `src/lib/progress.js`, so a
copy keeps the repository's paths (`profiles/server.mjs`, `src/lib/`).
```
PORT=3510 DB=/srv/wordopedia/profiles.db TZ=Europe/Sofia node --disable-warning=ExperimentalWarning profiles/server.mjs
```
- Listens on 127.0.0.1 only; put a reverse proxy in front that strips the path prefix, e.g. nginx:
  `location /wordopedia/api/ { client_max_body_size 1m; proxy_pass http://127.0.0.1:3510/; }`, and the instance file
  `"profiles": "/wordopedia/api/"`.
- No authentication: anyone who can reach it can list, create and save profiles. Meant for a home network; do not
  publish it on the internet as it is.
- `ORIGIN=https://<site>` allows one other origin (CORS), for an app served from another site. An https app can only
  call an https server.
- Back up the database file; there is no delete or rename (edit the database by hand).
