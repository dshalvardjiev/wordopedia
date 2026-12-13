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
`{lang, settings, setByLang, stats, math, okTotal, resets, ach}` (`learnerOf`): the only part that leaves the device.
Device-only, never sent or stored by the server, and always the device's own after a merge: `settings.track` (the
parent's consent to usage statistics), `ach.q` (the next result screen's list), `ach.retro` (the Retro panel until it
is closed on this device) and the current runs `ach.c.run` and `ach.c.tnh` (they drop to 0 on a mistake). Content
caches (`dicts`, `verbs`, `images`, …) are never sent.

Learner data only grows, with one exception: clearing progress. Clearing goes through `resetStats(data, prefix, date)`
(learner.js), which removes the `stats` entries whose ids start with `prefix` and records `resets[prefix] = date`.
Today the only caller is the maths reset ("Статистиката за таблицата е нулирана", prefix `math:<test>:`). Everything
else that gets smaller is device-only (above) or a choice that is replaced, not merged (`settings`, `setByLang`,
`math`, `lang`). A new way to clear learner data must use `resetStats` or be device-only, or a merge brings it back.

Schema check (`cleanLearner`, used by the server on every save and by `normLearner` in `store.js` for local and
downloaded data): `stats` ids are strings up to 200 characters with integer `c`/`w` >= 0; `okTotal` an integer >= 0;
`settings`, `setByLang`, `math` flat objects of plain values; `ach.earned` values ISO dates; `resets` keys only of the
form `math:<test>:` (`/^math:[a-z0-9-]+:$/`), at most 32, values ISO dates kept in `toISOString` form (the server
refuses other keys or more markers with 400; on the device `normLearner` drops entries of another form and, beyond 32,
keeps the 32 latest); `ach.c` only the counters listed in `COUNTERS` (learner.js), each of its type. Keys `__proto__`,
`constructor` and `prototype` are dropped. A counter added to `ach.js` must be added to `COUNTERS`, or it is dropped
on load and refused by the server (a test runs the `ach.js` counter functions against the list).

## Merge (`mergeLearner(preferred, other)`)
Two-way; no answer that was counted is lost, with one exception: a maths-table reset clears that table on every copy,
including answers a copy gave before it saw the reset. Merging a copy with itself changes nothing.
- `resets`: per prefix the later date. `stats`: union of ids; `c` and `w` each the larger; for each reset prefix only
  the side carrying the later marker keeps entries under it (same date on both sides: both keep theirs), so a reset is
  never undone by an older copy. Answers given under that prefix on a copy that had not yet seen the reset are dropped
  too. An entry is looked up only under its own `math:<test>:` prefix, so a merge takes time linear in the copy's
  size. `okTotal`: the larger (a reset does not lower it).
- `ach`: null on one side takes the other. `earned`: union, each with the earlier date. `seen`: union. `retro`, `q`:
  whichever side has them (only the device's own copy does).
- `ach.c`: day group `d`/`st` from the side with the later day (same day: the longer streak); week group `wk`/`wb` from
  the later week (same week: bits combined); `pfd {d, n}` and `tl {d, l}` from the later day (same day: the larger `n`,
  the union of `l`); every other number the larger, lists and per-course lists a union.
- `lang`, `settings`, `setByLang`, `math`: the preferred side's, the other's where missing.

Two copies of a profile that were both practised on (e.g. Safari and the home-screen app on one iPad) keep the larger
of the two totals, not their sum.

## App
- `applyLearner(data, mode)` in App.jsx is the only way server data enters the store; it also resets the refs seeded
  from the store (`okTotal`, `achC`). `merge` (app opens, comes back to the screen, a save answered 409): the device's
  choices win. `join` (the first profile chosen on a device, `joinLearner`): the same, but the server's choices win
  while the device has no language yet, and the device's reset markers stay behind (its stats already reflect them;
  they must not clear the profile's answers, which may be newer, e.g. after a 404 the device's data joins another
  profile). `replace` (switching to another profile): the server's data alone; `ach.q` and `ach.retro`
  are cleared. Choices are never changed while a round runs. Device-only fields are removed from the server's copy
  (`learnerOf`) before it is merged.
- The first profile chosen on a device receives the device's progress; its first save is flagged `merge`, so that
  progress does not count for the week. Switching to another profile saves the current one first and is refused
  (message) while that save fails for want of a connection; the previous profile's data never moves to the next one.
- Saving: a learner field changes (reference comparison, so downloads never trigger it) -> `store.profile.unsaved`
  (persisted) and a save 3 seconds after the last change; data loaded from the server is saved back at once when the
  device had more. One request in flight; a response for a profile that is no longer the current one is dropped. 409:
  merged with the server's copy and saved again; the merged data comes back into the store. No connection or a server
  error: message "Няма връзка със сървъра. Нов опит след малко." once, then a new try every 30 seconds.
- 400/413 (the server refuses the data): message "Данните не могат да бъдат запазени на сървъра.", and the saver stops.
  Choosing a profile in the picker (Смяна на профила), the same one included, lets it try again. Switching to another
  profile is allowed while it is stopped; the changes the server refused are then left behind.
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
  ignoring case and Unicode form: `name.normalize('NFC').toLocaleLowerCase('bg')`, a UNIQUE index). Names: 1–24
  characters after trimming, no control or format characters (zero-width and direction marks).
- `GET /profiles/:id` -> `{id, name, emoji, rev, data}` (`data` null before the first save); 404 unknown.
- `PUT /profiles/:id` `{rev, data, merge?}` -> 200 `{rev}` when `rev` is the current one; 409 `{rev, data}` (the
  current copy) when not; 400 invalid; 404 unknown; 413 body over 1 MB, or the merged copy over 900 KB (the stored
  copy is left as it was). The server merges the stored copy into `data` (`mergeLearner`, `data` preferred), so no
  client lowers stored progress except through a maths-table reset (it clears that table on every copy, including
  answers a copy gave before it saw the reset), stores it without device-only fields, and computes the
  summary itself (`summarize`: questions learned, `okTotal`, achievements earned). The 900 KB cap keeps the stored
  copy small enough for a device to send back within the 1 MB limit. A reset marker dated after the server's clock is
  stored with the server's time (so it cannot outrank a later reset; a device whose clock runs ahead can still save);
  a save flagged `merge` (a device joining) brings no reset markers.
- `POST` and `PUT` take only `Content-Type: application/json`, else 415 (no cross-site form or text/plain request).
- `OPTIONS` -> 204; CORS headers only with `ORIGIN` set.

Weekly figure: the server keeps `week_start` (Monday of the week, server time zone `TZ`) and `week_base`. The first
save sets the base to its `okTotal`; the first save of a later week moves the base to the `okTotal` stored before it;
a save flagged `merge: true` raises the base by its jump. `week` = `okTotal - week_base` while `week_start` is the
current Monday, else 0.

## Running a server
Node 22.13 or later (`node:sqlite` without `--experimental-sqlite`), no dependencies. It imports `src/lib/learner.js`
and `src/lib/progress.js`, so a copy keeps the repository's paths (`profiles/server.mjs`, `src/lib/`).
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
