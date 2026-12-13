// Language rules. Bulgarian is always the learner's language; each entry is the foreign side.
// Which languages are switched on comes from dictionary/languages.json, so a language can be activated without a release.
export const LANGS = {
  de: {
    code: 'de', name: 'Немски', native: 'Deutsch', adj: 'немск', tts: 'de',
    articles: ['der', 'die', 'das'],     // accepted in the CSV and in typed answers
    quizArticles: ['der', 'die', 'das'], // buttons in the article exercise
    // Conjugation table (dictionary/de/verbs.csv columns ich..sie): label shown, words spoken in the recording.
    pronouns: [['ich', 'ich', 'ich'], ['du', 'du', 'du'], ['er', 'er/sie/es', 'er, sie, es'], ['wir', 'wir', 'wir'], ['ihr', 'ihr', 'ihr'], ['sie', 'sie/Sie', 'sie']],
    keys: ['ä', 'ö', 'ü', 'ß'], capNouns: true, placeholder: 'напр. der Hund', exampleNoun: 'der Affe',
    // Spelling exercise (spell.js): letters worth a gap, look-alike tiles per letter, typical mistakes [right, wrong],
    // and mistakes made only at the end of a word.
    spell: {
      tricky: '[äöüß]|ie|ei|ck|tz',
      look: { a: 'ä', ä: 'ae', o: 'ö', ö: 'o', u: 'ü', ü: 'u', s: 'ß', ß: 's', z: 's', d: 't', t: 'd', b: 'p', p: 'b', g: 'k', k: 'g', f: 'v', v: 'f' },
      mistakes: [['ä', 'a'], ['ä', 'e'], ['e', 'ä'], ['ö', 'o'], ['ü', 'u'], ['eu', 'äu'], ['äu', 'eu'], ['ß', 'ss'], ['ss', 'ß'], ['ie', 'ei'],
        ['ei', 'ie'], ['v', 'f'], ['f', 'v'], ['v', 'w'], ['w', 'v'], ['z', 'tz'], ['tz', 'z']],
      final: [['d', 't'], ['t', 'd'], ['b', 'p'], ['p', 'b'], ['g', 'k'], ['k', 'g']],
    },
  },
  fr: {
    code: 'fr', name: 'Френски', native: 'Français', adj: 'френск', tts: 'fr',
    articles: ['le', 'la', "l'", 'les'],
    quizArticles: ['le', 'la', "l'", 'les'],
    // Conjugation table (dictionary/fr/verbs.csv columns je..ils). "je" is elided before a vowel or h: j'ai, j'habite.
    pronouns: [['je', 'je', 'je'], ['tu', 'tu', 'tu'], ['il', 'il/elle/on', 'il'], ['nous', 'nous', 'nous'], ['vous', 'vous', 'vous'], ['ils', 'ils/elles', 'ils']],
    elide: { je: "j'" },
    keys: ['é', 'è', 'ê', 'à', 'â', 'ç', 'î', 'ô', 'ù', 'û', 'ë', 'œ'], capNouns: false, placeholder: 'напр. le chien', exampleNoun: 'le chat',
    spell: {
      tricky: '[àâçèéêëîïôùûœ]',
      look: { e: 'éè', é: 'eèê', è: 'éeê', ê: 'éè', ë: 'eé', a: 'àâ', à: 'aâ', â: 'aà', c: 'ç', ç: 'cs', i: 'î', î: 'iï', o: 'ô', ô: 'oœ', u: 'ù', ù: 'uû', û: 'uù', œ: 'oe' },
      mistakes: [['é', 'e'], ['é', 'è'], ['è', 'é'], ['è', 'e'], ['ê', 'é'], ['ê', 'e'], ['ë', 'e'], ['à', 'a'], ['â', 'a'], ['ç', 'c'], ['î', 'i'],
        ['ô', 'o'], ['ù', 'u'], ['û', 'u'], ['œ', 'oe'], ['e', 'é'], ['e', 'è'], ['a', 'à'], ['i', 'î'], ['o', 'ô'], ['u', 'û'],
        ['eu', 'œu'], ['œu', 'eu'], ['i', 'y'], ['y', 'i'], ['c', 'k'], ['qu', 'k'], ['eau', 'o'], ['au', 'o'], ['ph', 'f']],
    },
  },
  en: {
    code: 'en', name: 'Английски', native: 'English', adj: 'английск', tts: 'en-GB',
    articles: [], quizArticles: [],      // no article exercise for English
    optionalPrefixes: { n: ['the', 'a', 'an'], v: ['to'] }, // "to eat" = "eat", "the dog" = "dog"
    // "a" or "an" in the matching exercise, from the word; '' for nouns without it (uncountable, plural only).
    indef: word => indefArticle(word),
    keys: [], capNouns: false, placeholder: 'напр. dog', exampleNoun: 'dog',
  },
};
// English indefinite article by sound, approximated from spelling: "an" before a vowel letter, with the usual
// exceptions (an hour, a unicorn, a one). Nouns that take no "a/an" (milk, money, scissors) are listed: a new
// uncountable or plural-only English noun must be added to NO_INDEF, or the exercise asks for "a milk".
const NO_INDEF = new Set(['milk', 'money', 'juice', 'jam', 'ink', 'water', 'bread', 'rice', 'sugar', 'salt', 'butter', 'cheese',
  'tea', 'coffee', 'honey', 'soup', 'meat', 'snow', 'rain', 'air', 'sand', 'music', 'homework', 'information', 'advice',
  'furniture', 'luggage', 'news', 'trousers', 'scissors', 'jeans', 'glasses', 'pants', 'shorts', 'clothes', 'pyjamas']);
function indefArticle(word) {
  const w = String(word).trim().toLowerCase();
  if (!w || NO_INDEF.has(w)) return '';
  if (/^(hour|honest|honou?r|heir)/.test(w)) return 'an';
  if (/^(uni|use|usu|eu|ewe|one|once)/.test(w)) return 'a';
  return /^[aeiou]/.test(w) ? 'an' : 'a';
}
export const LANG_ORDER = ['de', 'fr', 'en'];

// "l'" joins without a space: l'eau; other articles take one: der Affe, le chat.
export const joinArt = (art, word) => (!art ? word : /'$/.test(art) ? art + word : art + ' ' + word);
export const normApos = s => String(s).replace(/[’`´ʼ]/g, "'");

// Split a typed answer into article and word for this language: "L’eau" -> {art:"l'", word:"eau"}.
export function splitArticle(L, raw) {
  const v = normApos(raw).trim().replace(/\s+/g, ' ');
  for (const a of [...L.articles].sort((x, y) => y.length - x.length)) {
    const elided = /'$/.test(a);
    const re = elided ? new RegExp('^' + a.replace("'", "'") + '\\s*(.+)$', 'i') : new RegExp('^' + a + '\\s+(.+)$', 'i');
    const m = re.exec(v);
    if (m) return { art: a, word: m[1] };
  }
  return { art: '', word: v };
}

// Spelling-insensitive key used for comparing answers in this language.
export function norm(L, s) {
  let x = normApos(s).toLowerCase();
  if (L.code === 'de') x = x.replace(/ß/g, 'ss').replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue');
  x = x.replace(/œ/g, 'oe').replace(/æ/g, 'ae').normalize('NFD').replace(/[̀-ͯ]/g, '');
  return x.replace(/[.,!?;:"'„“”]/g, '').replace(/\s+/g, ' ').trim();
}
