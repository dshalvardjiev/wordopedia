# Wordopedia

Web app for practising words in German, French and English with Bulgarian translations, plus maths (the
multiplication table). Bulgarian is always one side; there is no French–English practice. The app installs on
Android and iPhone and works offline.

The app is published as several **instances**, one folder each, each offering its own selection of courses
(defined in `dictionary/instances/<id>.json`):

| Address | Instance | Courses |
|---|---|---|
| https://dshalvardjiev.github.io/wordopedia/ | none: start page only | |
| …/wordopedia/production/ | `production` | all courses and maths |
| …/wordopedia/staging/ | `staging`, built from the `staging` branch | all courses and maths |
| …/wordopedia/lora/ | `lora` | German, maths |
| …/wordopedia/german/ | `german` | German |
| …/wordopedia/rada/ | `rada` | Elementary English, shown as "Английски" |

Instance folders are public: anyone with the address can open them, and all content is readable in this repository.

## Install on a phone
Open the instance's address (not the start page), then:
- **Android (Chrome):** menu ⋮ → *Add to Home screen* / *Install app*.
- **iPhone (Safari):** Share → *Add to Home Screen*.

Each instance installs as a separate app with its own progress.

## What the app offers
- **Words** (per course): translate foreign → Bulgarian or Bulgarian → foreign, choosing from four answers or
  typing; German and French also practise the article. Typed answers must be correct to continue; hints and
  "show answer" help. Missed words come back in the same round.
- **Думи** tab: the vocabulary of the course, by set or A–Z, with search; tap a word to hear it; marks for learned
  and often-confused words.
- **Matching** (Свързване): boards of 10 words; each foreign word is paired with its Bulgarian translation by tapping
  both, in either order. A noun then gets its article (der/die/das, le/la/l'/les, a/an). +1 point for every right
  pair or article, −1 for every wrong one; the result shows the points. The article has one try: a wrong article is a
  mistake that cannot be corrected (the word turns red and the right article is shown). A word that was first paired
  wrongly also ends red. The number of boards (1, 2, 3 or 5) is chosen
  on the start screen. Two words that could be confused on one board (der See / die See, or a translation that fits
  both) are put on different boards. English "a"/"an" follows the spelling with the usual exceptions (an hour, a
  unicorn); uncountable and plural-only English nouns (milk, scissors) are listed in `src/lib/langs.js` (`NO_INDEF`)
  and get no article step: a new one must be added there.
- **Verb conjugation** (German, French): three formats. **Таблица**: every form hidden until tapped; tapping plays
  the form. **Тест** / **Свободен отговор**: a pronoun and a verb (`nous` + `être`), the form chosen from four or typed
  (`sommes` or `nous sommes`), with specific feedback (another person's form, the infinitive, a missing `j'`); progress
  per verb and pronoun, missed forms come back in the same round.
- **Dialogues** (Диалози): short conversations, in three formats. **Тест** / **Свободен отговор** (German): the lines
  appear one after another on the ruled page, each with its Bulgarian translation; every gap is a word of the course's
  list or a form from its verb tables, chosen from four (other forms of the same verb; nouns of the same gender and
  number; words of the same kind) or typed. **Подреждане** (German, French, English): the lines come shuffled and are
  put in order by dragging the handle (or with the arrow keys), then checked; the translation shows once they are in
  order. **Подреждане и попълване** (German): the lines come shuffled with their gaps blank, are put in order, then the
  gaps are typed one by one. The word-list menu chooses the dialogues (one without a list only with all words); 1, 2, 3
  or all per round.
  Every line can be heard.
- **Written exercises** (Писмени упражнения, German): the tasks of a homework sheet, in sheet order or one section at
  a time (**Задача**): **Букви** (missing letters in a word), **Превод** (from Bulgarian, with the article),
  **Изречения** (a word from the word bank, each word once), **Глаголи** (the verb in brackets in the right form; the
  sheet's example shown above). Formats **Тест** (four options: spellings, the noun with each article, the bank words,
  forms of the verb) and **Свободен отговор** (typed, with hints). The word-list menu chooses the sheets.
- **Reading comprehension** (Четене с разбиране, German): a short text on the ruled page (a tap on a sentence plays it,
  **Превод** shows the translation), then its questions: a choice of answers or a statement marked Richtig / Falsch.
  1, 2, 3 or all texts of the chosen list per round.
- **Sentence matching** (Свързване на изречения): boards of 5 whole sentences and their shuffled translations, paired by
  tapping; +1 per right pair, −1 per wrong one. The sentences come from the dialogues, reading texts, written
  exercises and the example sentences in the word notes ("Ich laufe schnell. = Тичам бързо.") of the chosen list.
- **Word lists**: every exercise offers all words, the newest list, the last 4 lists or one list; the conjugation
  exercise offers the last 4 verb groups when a course has more than four.
- **Maths**: multiplication table up to 12, typed answers only, with specific hints and the time taken. An optional
  time per answer (5, 10 or 15 s): when it runs out, the answer is shown and the example comes back later in the round.
- **Rewards**: confetti with "10 верни отговора" at every 10th correct answer (no mistake, no hint), counted across
  rounds and exercises on each device; a round finished without a single mistake ends on an animated gold medal and
  "Без нито една грешка" instead of the score ring. With "reduce motion" on, the label and medal show without
  animation.
- **Награди** (achievements): a third tab (in maths the second) with medals for correct answers, rounds without a
  mistake, runs of correct answers, learned words and lists, days of practice, articles, typing, conjugation,
  multiplication tables, speed and a few secret ones. Each device shows only the achievements its courses can
  earn ("N от M" counts those), the three closest to being earned, and per category the date earned or the progress.
  New achievements appear on the result screen after a round, never during a question; the tab shows how many are
  new. The first start after the update grants what earlier progress already proves (learned words, correct answers,
  verbs, tables); streaks, speed and days count from then on. Achievements are kept on the device only, like progress.

Learners cannot add or change words, answers or verbs in the app. All content comes from the `dictionary/` folder.

## Changing content (no new release needed)
1. Edit the file on github.com (pencil icon) and commit to `staging` to try it at …/wordopedia/staging/, or to
   `main` to publish it.
2. The app updates by itself when it opens or comes back to the screen, at most every 6 hours per course.
   To update at once: language menu → **Обновяване на думите**.
3. The *Recordings for new words* workflow records new words and verb forms within 1–2 minutes; the next update
   in the app downloads them for offline use.

```
dictionary/
  languages.json            which languages and courses are on, and each language's voice
  de/words.csv              German words          de/verbs.csv   German conjugation tables
  de/audio/                 German recordings (all courses of a language share one folder)
  de/images.json, de/img/   German word pictures and where each comes from (shared like the recordings)
  de/dialogues.json         German dialogues (gaps are words of de/words.csv or forms of de/verbs.csv)
  de/worksheets.json        German written exercises (homework sheets)
  de/reading.json           German reading comprehension texts and questions
  fr/dialogues.json, en/elementary/dialogues.json   dialogues for ordering
  dialogues/images.json, dialogues/img/   pictures of the dialogues' people and scenes (all languages)
  fr/words.csv              French words (topics)  fr/verbs.csv   French conjugation tables
  en/elementary/words.csv   Elementary English (alphabet book, letters A–Z and sounds)
  en/basic/words.csv        Basic English (inactive until it has words)
  en/audio/, fr/audio/
```

### words.csv
Columns: `set, article, german, bulgarian, type, plural, alt, note` (the third column may be called `foreign`).

| column | meaning |
|---|---|
| set | date and name, e.g. `2026-12 Декември`; the newest date is "Последни". Sets without a date (e.g. `Букви M–R`) count in file order: the last one is "Последни" |
| article | German `der/die/das`, French `le/la/l'/les`, English empty |
| german / foreign | the foreign word |
| bulgarian | accepted answers separated by `;`; the first one is shown |
| type | `n` noun, `v` verb, `a` adjective/adverb (Bulgarian gender forms are accepted automatically), `o` other |
| plural | e.g. `die Hunde`, shown after answering and in the vocabulary |
| alt | other correct foreign words separated by `;`, e.g. `das Bild` |
| note | shown after answering and in the vocabulary |

```
2026-12 Декември,der,Hund,куче; кученце,n,die Hunde,,
2026-12 Декември,l',eau,вода,n,,,
2026-12 Декември,,dog,куче,n,dogs,,
```

### verbs.csv
Columns: `verb, bulgarian`, one column per pronoun, and optionally `set` (verb group, offered in the Тест / Свободен
отговор formats) and `note` (shown after answering).

| language | pronoun columns | example |
|---|---|---|
| de | `ich, du, er, wir, ihr, sie` | `sein,съм,bin,bist,ist,sind,seid,sind` |
| fr | `je, tu, il, nous, vous, ils` | `Основни,être,съм,suis,es,est,sommes,êtes,sont,` (with `set` first and `note` last) |

- Every pronoun column must be filled in; an incomplete row is left out (`npm run check` reports it).
- Forms are written without the subject pronoun; reflexive verbs keep their own: `m'habille`, `nous habillons`.
- French `je` becomes `j'` before a vowel or `h` (`j'ai`, `j'habite`), in the table and in the recordings.
- Progress is stored per verb and pronoun under `<course key>:conj:<verb>:<column>` (e.g. `fr:conj:être:nous`):
  renaming a verb resets it, moving it to another group does not.

### dialogues.json (dialogue exercise)
Optional, per course, next to `words.csv`. The «Диалози» tile appears when the course has at least one dialogue.

```json
{"people": {"anna": {"name": "Anna", "img": "girl"}},
 "dialogues": [{"id": "apfelbaum", "set": "2026-11-27", "title": "Под ябълката", "img": "waving-hand", "lines": [
  {"who": "anna", "text": "Schau, der [Baum] hat viele [Äpfel]!", "bg": "Виж, [дървото] има много [ябълки]!"},
  {"who": "Ben", "text": "Die [Ärmel|die Ärmel] sind [bunt].", "bg": "[Ръкавите] са [шарени]."}]}]}
```

- `who` is a key of `people` (name and picture, shown in Подреждане) or just a name. `img` of a person or dialogue is
  a name in `dictionary/dialogues/images.json` (files in `dictionary/dialogues/img/`, shared by all languages).
- `set` (optional) is a set id of `words.csv` (`2026-11-27`, `Цветове`): the word-list menu chooses dialogues by it.
  A dialogue without a set is offered with all words only.
- A dialogue with gaps can be filled in (Тест, Свободен отговор); one with 3 to 8 lines of different text can be put
  in order (Подреждане). A dialogue must allow at least one of the two.
- A gap in `[...]` must be a word of the list (the word, its plural or an alternative) or a form in `verbs.csv`
  (`[zähle]`, `[Kannst]`). A verb without a table can only be asked as its infinitive (`wir [spielen]`, `kann
  [jodeln]`). When the gap text is not enough, name the word after `|`: `[Ärmel|die Ärmel]` (plural that looks like
  the singular), `[See|die See]`. Keep the noun's form unchanged (`den [Apfel]`, not `den Affen`).
- Brackets in `bg` only highlight the translation of a gap. Lines without gaps are fine.
- Progress: filling in per gap under `<course key>:dlg:<id>:<gap number>` (adding or removing a gap moves the
  progress of the later gaps of that dialogue), ordering per dialogue under `<course key>:dlg:<id>`. Renaming a
  dialogue resets both.
- Lines are recorded like words (`scripts/make_audio.py`, gaps filled in). `npm run check` reports a gap that is not
  a word or a form, an unknown set and a missing translation.

### reading.json (reading comprehension)
Optional, per course, next to `words.csv`. The «Четене с разбиране» tile appears when the course has at least one text.

```json
{"texts": [{"id": "bei-oma", "set": "2026-12-18", "title": "Bei Oma",
  "lines": [{"text": "Am Sonntag bin ich bei Oma.", "bg": "В неделя съм при баба."}],
  "questions": [{"q": "Was möchte Oma noch einmal hören?", "bg": "Какво иска баба да чуе още веднъж?",
                 "options": ["Das Lied.", "Die Flöte.", "Einen Kuchen."]},
                {"tf": "Oma singt mit.", "bg": "Баба пее заедно с детето.", "answer": true}]}]}
```

- `lines` are the text's sentences (each can be heard); `bg` is shown under the text with **Превод**.
- A question with `options` lists the right answer first (the app shuffles them); `tf` is a statement answered with
  Richtig / Falsch (`answer`: true or false). Every question needs `bg`.
- `set` (optional) is a set id of `words.csv`, as for dialogues. Progress per question under
  `<course key>:rd:<text id>:<question number>`.
- Lines and questions are recorded (`scripts/make_audio.py`). `npm run check` reports missing translations, a choice
  question with fewer than two different options and an unknown set.

### Sentence matching (no file of its own)
Sentences come from the course's dialogue lines (with `bg`), reading lines, written-exercise sentences and the word
notes' example sentences, written `Ich laufe schnell. = Тичам бързо.` (several in a row; a leading remark in brackets
is skipped). Only sentences of 3 or more words and up to 80 characters are used; each sentence once. Progress per
sentence under `<course key>:sent:<slug of the sentence>`, so editing a sentence resets it. Note sentences are recorded
(`note_pairs()` in `scripts/make_audio.py` must match `notePairs()` in `src/lib/sentences.js`).

### worksheets.json (written exercises)
Optional, per course, next to `words.csv`. The «Писмени упражнения» tile appears when the course has at least one sheet.

```json
{"sheets": [{"id": "hobbys-talente", "set": "2026-12-18", "title": "Hobbys und Talente", "tasks": [
  {"type": "letters", "title": "Ergänze die Wörter.", "items": ["tan[z]en", {"text": "l[au]fen", "wrong": ["ao", "eu", "äu"]}]},
  {"type": "translate", "title": "Übersetze ins Deutsche.", "items": ["Klavier", "das Seil"]},
  {"type": "bank", "title": "Ergänze die Sätze.", "bank": ["leider", "singen"],
   "items": [{"text": "Wir [singen] ein Lied.", "bg": "Ние [пеем] песен."}]},
  {"type": "verbs", "title": "Ergänze die Verben.", "example": {"text": "Ich [male] gern.", "bg": "Обичам да [рисувам]."},
   "items": [{"text": "Ich [singe] gern.", "bg": "Обичам да [пея]."}]}]}]}
```

- Task types, each at most once per sheet, shown in file order: `letters` (a word of the list, missing letters in
  brackets; `wrong` optionally gives the three wrong spellings of the test format, otherwise they come from look-alike
  spellings in `src/lib/sheets.js`), `translate` (words of the list), `bank` (sentences with one gap; `bank` defaults
  to the answers in item order), `verbs` (sentences with one gap that is a form in `verbs.csv`; the infinitive is
  shown in brackets).
- `set` (optional) is a set id of `words.csv`, as for dialogues. `title` is the task's heading on the sheet.
- Progress per item under `<course key>:ws:<sheet id>:<type>:<item number>`; renaming a sheet or reordering its items
  moves or resets it.
- Sentences are recorded like dialogue lines (`scripts/make_audio.py`); letters and translations use the words'
  recordings. `npm run check` reports a word that is not in the list, a sentence without exactly one gap, a verb gap
  that is not a form of `verbs.csv`, an answer missing from the bank and an unknown set.

### images.json and img/ (word pictures)
Optional, per language: `dictionary/<code>/images.json` lists the pictures in `dictionary/<code>/img/`. A picture
shows on the question card in every word exercise, in the verb table and the conjugation exercise (for a verb's
infinitive), and next to the word in **Думи**. Words without a picture show none.
In the exercises (question cards, matching, conjugation questions) pictures are off by default: **Още настройки →
Картинки към думите** (`settings.pics`, per device) turns them on. **Думи** and the verb table always show them;
dialogue pictures are not affected.
```json
{ "sources": { "fluent": { "name": "Microsoft Fluent Emoji", "license": "MIT", "url": "https://github.com/microsoft/fluentui-emoji" } },
  "images": {
    "die Katze": { "file": "die-katze.svg", "source": "fluent" },
    "das Cello": { "file": "das-cello.png", "title": "Cello 1.svg", "author": "papapishu", "license": "CC0",
                   "url": "https://commons.wikimedia.org/wiki/File:Cello_1.svg" } } }
```
- The key is the word as shown, with its article (`die Katze`), or a verb's infinitive (`kochen`).
- `file`: lower case letters, digits and `-`, ending in `.svg`, `.png`, `.jpg` or `.webp`; by convention the same
  name as the word's recording (`die-katze`).
- Each picture names a shared `source`, or its own `license` and `url` (and `author`). The app lists them under
  **Думи → Източници на изображенията**; keep `img/LICENSE-fluent-emoji.txt` beside Fluent Emoji pictures (MIT).
- Only openly licensed pictures: public domain, CC0, CC BY or CC BY-SA. Every picture is checked by the owner
  before it is published.
- The app downloads the list and the pictures with the words and keeps them for offline use.
  `npm run check` reports missing files, entries without a licence, and words that no course has.

### languages.json
A language or course with `"active": false` is shown as "скоро" and cannot be chosen. To switch one on, add words to
its file first, then set `"active": true`. A language can have courses, each with its own words and progress:
```json
{ "code": "en", "active": true, "voice": "en/en_GB/cori/high/en_GB-cori-high",
  "courses": [ { "id": "elementary", "name": "Elementary English", "active": true },
               { "id": "basic", "name": "Basic English", "active": false } ] }
```

| code | voice (Piper TTS) | articles in the exercises |
|---|---|---|
| de | de_DE-thorsten-high | der, die, das |
| fr | fr_FR-siwis-medium | le, la, l', les |
| en | en_GB-cori-high | none; "the", "a/an" and "to" are optional in answers |

### instances/&lt;id&gt;.json
Which courses an instance offers, in display order. The file name is the folder name (lower case letters, digits,
`-`). Course keys: a language code (`de`, `fr`), `<code>-<course id>` for languages with courses (`en-elementary`),
and `math`.
```json
{ "name": "Wordopedia", "courses": [ { "course": "en-elementary", "label": "Английски" } ] }
```
- `"courses": "all"` offers every course and maths (used by `production` and `staging`, so new courses appear there
  without editing them).
- `label` and `subtitle` replace the course's title and subtitle in this instance only.
- `name` is the installed app's name.
- An instance with a single course opens it directly, without the course picker; its menu only offers
  **Обновяване на думите**.

To add an instance, add its file and push to `main`: the deploy publishes …/wordopedia/&lt;id&gt;/ within a few minutes.
Changing the course list of an existing instance needs no release: the app downloads its instance file with the
other content. `npm run check` (also run in CI) rejects unknown courses, duplicates and two courses with the same
visible title in one instance.

## Usage statistics
Instances with `"tracking": true` send anonymous usage events (exercise, word, result, timing; no names, no typed
text, no instance name) to a Cloudflare Worker with a database in the EU. Reports are per course: which words are hard,
which exercises are finished or dropped. Parents can switch it off in the course menu (**Анонимна статистика**);
`"tracking": {"enabled": false}` in `languages.json` stops it everywhere. Reports: `npm run dashboard` (a local page;
needs a read-only Cloudflare token), with an overview per course and a replay of each session per device. Details: [docs/tracking.md](docs/tracking.md).

## Development
```
npm install
npm run dev                       # local server, "production" instance
VITE_INSTANCE=lora npm run dev    # another instance
npm run check                     # validate languages, instances, word lists, verb tables and pictures
npm run build                     # one instance in dist/ (VITE_INSTANCE, default production)
npm run build:all                 # start page + every instance except staging in dist/
python scripts/make_audio.py dictionary voice   # record missing words locally (needs piper-tts and ffmpeg)
```
Changes under `dictionary/` do not need a release, except a new instance file. See `CLAUDE.md` for architecture
notes.

### Branches and deployment
- A push to `main` runs *Deploy app*. A push to `staging` runs *Deploy staging*, which starts *Deploy app* on
  `main`. *Deploy app* builds the start page and every instance from `main`, plus the `staging` instance from the
  `staging` branch (if it exists), and publishes them together. GitHub Pages serves one site per repository.
- The staging instance reads its content from the `staging` branch and shows a red "staging" tag. If its build
  fails, production is still published, without /staging/.
- To create or reset the staging branch: `git push origin main:staging`.

### Former root app
Until November 2026 the app itself lived at the root address, storing data under `woerter.v1`. Now:
- The start page shows a link to `production/` to visitors who still have that data.
- On its first start, `production` copies that data and leaves the original as it is.
- `landing/sw.js` replaces the old app's service worker on installed phones. It deletes only that worker's cached
  files and reloads the window.
