/**
 * tongues.js -- a line of dialogue, as it sounds to someone who does not
 * speak the language it was said in.
 *
 * A prototype of the generator only: text in, text out, nothing on the page
 * reads it yet. `speak("The dwarves guard their gold.", 'dwarven')` gives the
 * line twice over -- in the language's own letters, and in ours so it can be
 * said aloud at the table.
 *
 * There is no dictionary to write or to ship. A language is a small sound
 * profile: the consonants a word may start on, the vowels, the ways a
 * syllable may close. A word of English is hashed with the language's name
 * and the hash picks the syllables, so "sword" is the same Dwarven word in
 * every session and on every machine, and any word anyone types has one. It
 * runs one way: the made-up word says nothing about the one it stands for,
 * so the line can be posted where everyone reads it, and whoever shares the
 * language is handed the original by some other road.
 *
 * Three things make the result read as a language and not a cipher:
 *
 *   - The words said most (I, you, not, and, of ...) are set by hand per
 *     language (`words`), since half of any sentence is made of them and they
 *     are what an ear learns to recognise. A handful of flavour words sit
 *     beside them. Everything else is generated.
 *   - Endings are taken off before the hash and put back in the language's
 *     own way (`endings`): "guard", "guards" and "guarded" share a root.
 *     The stemmer is light and often wrong about English, which does not
 *     matter -- nobody reads the result back; it only has to be the same
 *     every time.
 *   - Names are left alone, so a listener catches "... Valeros ..." in a run
 *     of Infernal, as they would.
 *
 * Each language is written in a real Unicode script, so the line is plain
 * text and pastes anywhere: Dwarven in runes, Elven in Georgian letters,
 * Infernal in Glagolitic. Whether a reader's device draws the rarer ones is
 * up to its fonts; the page that shows these should bring a font with it
 * (the Noto families cover all three, under the Open Font License).
 *
 * Nothing is imported and nothing here touches the document or the page.
 */

/* ------------------------------------------------------------------ hash */

/** FNV-1a, 32 bits: the same number for the same text everywhere. */
function hash(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** mulberry32: a run of numbers in [0, 1) from one seed. */
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pick = (list, next) => list[Math.floor(next() * list.length)];

/* ------------------------------------------------------------- languages */

/**
 * A list written as one string, for the tables below. An entry repeated is
 * an entry more likely; `_` is nothing at all (a word that starts on its
 * vowel, a syllable left open).
 */
const set = (s) => s.split(' ').map((x) => (x === '_' ? '' : x));

/**
 * The languages. For each:
 *
 *   initials   what a word may start on
 *   onsets     what a later syllable may start on
 *   clusters   heavier starts, allowed only after a syllable left open
 *   nuclei     the vowels
 *   codas      how a syllable inside a word may close
 *   open       how often it does not close at all
 *   finals     how a word may end
 *   syllables  [fewest, most, lean]: a word's length follows the length of
 *              the English one, pushed by `lean`
 *   endings    plural/-s, past, -ing and possessive: a prefix, or a suffix
 *              as [after a consonant, after a vowel]
 *   words      the words set by hand; an empty one is not said at all
 *   letters    our spelling to the script's, longest match first
 *   stops      punctuation the script has its own marks for
 */
export const LANGUAGES = {
  dwarven: {
    id: 'dwarven',
    name: 'Dwarven',
    aliases: ['dwarvish'],
    script: 'Runic',
    initials: set('k kh g d t th b r z m n h l d g b z k dr kr gr br thr sk st _'),
    onsets: set('k g d t b r z m n l d g z r'),
    clusters: set('dr gr kr br zd'),
    nuclei: set('a a a u u u o o i e ai'),
    codas: set('r n m z l k g d'),
    open: 0.35,
    finals: set('k r n m z d g l rk rn rd nd zd kh th rg ng k r n'),
    syllables: [1, 3, 0],
    endings: {
      s: { suffix: ['ar', 'r'] },
      past: { suffix: ['ud', 'd'] },
      prog: { suffix: ['ak', 'k'] },
      poss: { suffix: ['ul', 'l'] },
    },
    words: {
      the: '', a: '',
      i: 'ak', me: 'ak', you: 'dum', he: 'hur', him: 'hur', she: 'hir', it: 'ut',
      we: 'mun', us: 'mun', they: 'thun', them: 'thun',
      my: 'akul', your: 'dumul', his: 'hurul', her: 'hirul', its: 'utul', our: 'munul', their: 'thunul',
      is: 'az', was: 'azud', not: 'nuk', no: 'nu', yes: 'hai',
      and: 'ok', or: 'ur', but: 'brok', of: 'ul', to: 'du', in: 'im', on: 'ath', at: 'at',
      with: 'gan', for: 'zur', from: 'bar', by: 'bi', this: 'dak', that: 'dok',
      what: 'mak', who: 'man', where: 'mar', when: 'mund', why: 'maz', how: 'mog',
      will: 'skal', have: 'hab', do: 'dun', can: 'kun', all: 'al', if: 'ib',
      there: 'dor', here: 'dar',
      stone: 'dorn', gold: 'zarg', mountain: 'tundar', ale: 'brud', beard: 'skarn',
      axe: 'bardak', hammer: 'dolgan', hall: 'garn', kin: 'durn', king: 'karn',
      friend: 'hadrim', enemy: 'gorzak', death: 'murn', fire: 'zund', hello: 'hurrak',
    },
    letters: {
      a: 'ᚨ', b: 'ᛒ', d: 'ᛞ', e: 'ᛖ', f: 'ᚠ', g: 'ᚷ', h: 'ᚺ', i: 'ᛁ', j: 'ᛃ', k: 'ᚲ',
      l: 'ᛚ', m: 'ᛗ', n: 'ᚾ', o: 'ᛟ', p: 'ᛈ', r: 'ᚱ', s: 'ᛊ', t: 'ᛏ', u: 'ᚢ', w: 'ᚹ',
      z: 'ᛉ', th: 'ᚦ', ng: 'ᛜ',
    },
    stops: { '.': '᛬', ',': '᛫' },
  },

  elven: {
    id: 'elven',
    name: 'Elven',
    aliases: ['elvish'],
    script: 'Georgian',
    initials: set('l n m s th v r f h t d l s n _ _ _ _'),
    onsets: set('l n m s th v r f t d l n r l'),
    clusters: set('lth nd ll nn ss rn lv'),
    nuclei: set('a a e e i i o u ae ia ea ie ai io'),
    codas: set('l n r s'),
    open: 0.8,
    finals: set('_ _ _ _ l n r s th n l'),
    syllables: [2, 4, 1],
    endings: {
      s: { suffix: ['i', 'th'] },
      past: { suffix: ['ene', 'ne'] },
      prog: { suffix: ['iel', 'liel'] },
      poss: { suffix: ['eva', 'va'] },
    },
    words: {
      the: 'a', a: '',
      i: 'ne', me: 'ne', you: 'sa', he: 'elo', him: 'elo', she: 'ela', it: 'eli',
      we: 'nei', us: 'nei', they: 'elai', them: 'elai',
      my: 'neva', your: 'sava', his: 'elova', her: 'elava', its: 'eliva', our: 'neiva', their: 'elaiva',
      is: 'se', was: 'sene', not: 'vae', no: 'vai', yes: 'sia',
      and: 'eth', or: 'oth', but: 'nal', of: 'va', to: 'ti', in: 'en', on: 'sol', at: 'ath',
      with: 'lia', for: 'fae', from: 'aval', by: 'ria', this: 'thi', that: 'tha',
      what: 'hia', who: 'hio', where: 'hiel', when: 'hian', why: 'hiva', how: 'hise',
      will: 'vel', have: 'hal', do: 'fer', can: 'tian', all: 'olan', if: 'ai',
      there: 'thae', here: 'thie',
      star: 'sielan', forest: 'thaloren', tree: 'fael', moon: 'luneth', sun: 'soriel',
      song: 'siorae', water: 'neal', home: 'valea', king: 'tharion', sword: 'liseth',
      friend: 'nethian', enemy: 'vorath', death: 'nuvael', fire: 'fiara', hello: 'sialae',
    },
    letters: {
      a: 'ა', b: 'ბ', g: 'გ', d: 'დ', e: 'ე', v: 'ვ', z: 'ზ', i: 'ი', k: 'კ', l: 'ლ',
      m: 'მ', n: 'ნ', o: 'ო', p: 'პ', r: 'რ', s: 'ს', t: 'ტ', u: 'უ', f: 'ფ', h: 'ჰ',
      th: 'თ', sh: 'შ', ch: 'ჩ',
    },
    stops: {},
  },

  infernal: {
    id: 'infernal',
    name: 'Infernal',
    aliases: [],
    script: 'Glagolitic',
    initials: set('z x v sh zh k r t ts b g m n s d z x v vr zr kr shk dz _'),
    onsets: set('z x v sh zh k r t ts b g m n s d l'),
    clusters: set('vr zr kr shk xt st zg'),
    nuclei: set('a a a e e i o o u ia'),
    codas: set('x z sh r k s l n m'),
    open: 0.5,
    finals: set('x x z sh r k s l n ss zh rx sht sk x z'),
    syllables: [1, 3, 0],
    endings: {
      s: { suffix: ['ix', 'x'] },
      past: { prefix: "za'" },
      prog: { suffix: ['ash', 'sh'] },
      poss: { suffix: ["'z", "'z"] },
    },
    words: {
      the: '', a: '',
      i: 'zha', me: 'zha', you: 'ka', he: 'vor', him: 'vor', she: 'vax', it: 'ox',
      we: 'zhar', us: 'zhar', they: 'vorix', them: 'vorix',
      my: "zha'z", your: "ka'z", his: "vor'z", her: "vax'z", its: "ox'z", our: "zhar'z", their: "vorix'z",
      is: 'es', was: "za'es", not: 'nax', no: 'na', yes: 'ix',
      and: 'ut', or: 'ov', but: 'kesh', of: 'az', to: 'ad', in: 'en', on: 'osh', at: 'ak',
      with: 'kush', for: 'vra', from: 'ex', by: 'zet', this: 'xi', that: 'xo',
      what: 'kva', who: 'kvi', where: 'kvosh', when: 'kvan', why: 'kvur', how: 'kvom',
      will: 'vol', have: 'tem', do: 'fak', can: 'posh', all: 'omnix', if: 'zi',
      there: 'xor', here: 'xir',
      soul: 'zherak', contract: 'paktash', chain: 'katesh', blood: 'sangvesh',
      lord: 'archox', mortal: 'mortalix', gold: 'aurix', sword: 'gladax',
      friend: 'sokir', enemy: 'oshtix', death: 'mortix', fire: 'azhur', hello: 'xaresh',
    },
    letters: {
      a: 'ⰰ', b: 'ⰱ', v: 'ⰲ', g: 'ⰳ', d: 'ⰴ', e: 'ⰵ', z: 'ⰸ', i: 'ⰻ', k: 'ⰽ', l: 'ⰾ',
      m: 'ⰿ', n: 'ⱀ', o: 'ⱁ', p: 'ⱂ', r: 'ⱃ', s: 'ⱄ', t: 'ⱅ', u: 'ⱆ', f: 'ⱇ', x: 'ⱈ',
      h: 'ⱈ', zh: 'ⰶ', dz: 'ⰷ', ts: 'ⱌ', ch: 'ⱍ', sh: 'ⱎ', sht: 'ⱋ',
    },
    stops: {},
  },
};

/** The language a name means ("Dwarven", "dwarvish", the object itself), or null. */
export function findLanguage(name) {
  if (name && typeof name === 'object') return name;
  const key = String(name ?? '').trim().toLowerCase();
  if (!key) return null;
  for (const lang of Object.values(LANGUAGES)) {
    if (lang.id === key || lang.name.toLowerCase() === key || lang.aliases.includes(key)) return lang;
  }
  return null;
}

/* ---------------------------------------------------------------- English */

/** Forms that are another word's, with the ending they carry. */
const IRREGULAR = {
  am: ['is'], are: ['is'], were: ['was'], been: ['was'], be: ['is'], an: ['a'],
  has: ['have', 's'], had: ['have', 'past'], does: ['do', 's'], did: ['do', 'past'], done: ['do', 'past'],
  would: ['will', 'past'], could: ['can', 'past'], cannot: ['can'],
  these: ['this', 's'], those: ['that', 's'],
  men: ['man', 's'], women: ['woman', 's'], children: ['child', 's'], people: ['person', 's'],
  feet: ['foot', 's'], teeth: ['tooth', 's'], dwarves: ['dwarf', 's'], elves: ['elf', 's'],
  wolves: ['wolf', 's'], knives: ['knife', 's'], lives: ['life', 's'],
  went: ['go', 'past'], gone: ['go', 'past'], came: ['come', 'past'], saw: ['see', 'past'], seen: ['see', 'past'],
  said: ['say', 'past'], took: ['take', 'past'], taken: ['take', 'past'], gave: ['give', 'past'],
  given: ['give', 'past'], got: ['get', 'past'], made: ['make', 'past'], knew: ['know', 'past'],
  known: ['know', 'past'], thought: ['think', 'past'], told: ['tell', 'past'], found: ['find', 'past'],
  left: ['leave', 'past'], felt: ['feel', 'past'], fell: ['fall', 'past'], ran: ['run', 'past'],
  ate: ['eat', 'past'], drank: ['drink', 'past'], slept: ['sleep', 'past'], fought: ['fight', 'past'],
  spoke: ['speak', 'past'], spoken: ['speak', 'past'], stood: ['stand', 'past'], held: ['hold', 'past'],
  kept: ['keep', 'past'], heard: ['hear', 'past'], brought: ['bring', 'past'], bought: ['buy', 'past'],
  sold: ['sell', 'past'], lost: ['lose', 'past'], won: ['win', 'past'], broke: ['break', 'past'],
  broken: ['break', 'past'], wrote: ['write', 'past'], written: ['write', 'past'], met: ['meet', 'past'],
  paid: ['pay', 'past'], sent: ['send', 'past'], built: ['build', 'past'], died: ['die', 'past'],
};

/** Words that only look as if they end in -s, -ed or -ing. */
const WHOLE = new Set([
  'nothing', 'something', 'anything', 'everything', 'morning', 'evening', 'during', 'ceiling',
  'always', 'perhaps', 'across', 'unless', 'yes', 'hundred', 'sacred', 'wicked', 'naked',
]);

/** What follows the apostrophe in a contraction, as the word it stands for. */
const CLIPPED = { m: 'is', re: 'is', ll: 'will', ve: 'have' };
/** Before these, 's is "is" rather than a possessive. */
const IS_AFTER = new Set(['it', 'he', 'she', 'that', 'what', 'who', 'where', 'there', 'here', 'how', 'when', 'why']);

const hasVowel = (s) => /[aeiouy]/.test(s);

/**
 * A word of English as a root and the ending it carried:
 * `{ root, ending }`, ending one of '', 's', 'past', 'prog', 'poss'.
 */
export function stem(word) {
  const w = word.toLowerCase();
  if (IRREGULAR[w]) return { root: IRREGULAR[w][0], ending: IRREGULAR[w][1] || '' };
  if (WHOLE.has(w)) return { root: w, ending: '' };
  const cut = (n, ending, add = '') => ({ root: w.slice(0, -n) + add, ending });
  const left = (n) => w.slice(0, -n);
  if (w.endsWith('ies') && w.length > 4) return cut(3, 's', 'y');
  if (w.endsWith('ied') && w.length > 4) return cut(3, 'past', 'y');
  if (w.endsWith('ing') && left(3).length >= 3 && hasVowel(left(3))) return cut(3, 'prog');
  if (w.endsWith('ed') && !w.endsWith('eed') && left(2).length >= 2 && hasVowel(left(2))) return cut(2, 'past');
  if (/(ss|x|z|ch|sh)es$/.test(w)) return cut(2, 's');
  if (w.endsWith('s') && !/(ss|us|is)$/.test(w) && left(1).length >= 3) return cut(1, 's');
  return { root: w, ending: '' };
}

/**
 * What a root is hashed and looked up under, so the forms the stemmer leaves
 * a little apart land together: "make" and "mak(ing)", "run" and "runn(ing)".
 */
function rootKey(root) {
  let k = root;
  if (k.length > 3 && k.endsWith('e')) k = k.slice(0, -1);
  if (k.length > 3 && k.at(-1) === k.at(-2) && !/[aeiou]/.test(k.at(-1))) k = k.slice(0, -1);
  return k;
}

/* ------------------------------------------------------------ the lexicon */

/** Per language: its hand-set words under their root keys, and what is taken. */
const prepared = new Map();

function prepare(lang) {
  let p = prepared.get(lang);
  if (p) return p;
  const byKey = new Map();
  for (const [english, word] of Object.entries(lang.words)) byKey.set(rootKey(english), word);
  // Longest spelling first, so "sht" is one letter and not "sh" and a "t".
  const spellings = Object.keys(lang.letters).sort((a, b) => b.length - a.length);
  p = { byKey, taken: new Set(Object.values(lang.words).filter(Boolean)), spellings };
  prepared.set(lang, p);
  return p;
}

/* -------------------------------------------------------------- generator */

/** A made-up root for an English one: the same every time, in this language's sounds. */
function invent(lang, key, taken) {
  const [fewest, most, lean] = lang.syllables;
  const natural = key.length <= 4 ? 1 : key.length <= 7 ? 2 : key.length <= 10 ? 3 : 4;
  // A hand-set word already sounds like this; the next spelling is tried instead.
  for (let salt = 0; ; salt++) {
    const next = rng(hash(`${lang.id}:${key}${salt ? `:${salt}` : ''}`));
    const sway = pick([0, 0, 0, 0, -1, 1], next);
    const count = Math.max(fewest, Math.min(most, natural + lean + sway));
    let word = '';
    let closed = false;
    for (let s = 0; s < count; s++) {
      let onset;
      if (s === 0) onset = pick(lang.initials, next);
      else if (closed) onset = pick(lang.onsets, next);
      else onset = next() < 0.25 ? pick(lang.clusters, next) : pick(lang.onsets, next);
      const nucleus = pick(lang.nuclei, next);
      let coda;
      if (s === count - 1) coda = pick(lang.finals, next);
      else coda = next() < lang.open ? '' : pick(lang.codas, next);
      closed = coda !== '';
      word += onset + nucleus + coda;
    }
    if (!taken.has(word) || salt > 8) return word;
  }
}

/** A root with its ending put on the language's way. */
function inflect(lang, word, ending) {
  const rule = lang.endings[ending];
  if (!rule || !word) return word;
  if (rule.prefix) return rule.prefix + word;
  return word + rule.suffix[/[aeiou]$/.test(word) ? 1 : 0];
}

/**
 * One English word in the language, in our letters. An empty string is a
 * word the language does not say (Dwarven has no "the").
 */
export function word(english, language) {
  const lang = findLanguage(language);
  if (!lang) throw new Error(`No such language: ${language}`);
  const { byKey, taken } = prepare(lang);
  const w = String(english).toLowerCase();
  // The whole word first: "was" and "their" are set as they stand.
  if (Object.hasOwn(lang.words, w)) return lang.words[w];
  const { root, ending } = stem(w);
  const key = rootKey(root);
  const base = byKey.has(key) ? byKey.get(key) : invent(lang, key, taken);
  return inflect(lang, base, ending);
}

/** A word in our letters, written in the language's script. */
export function write(roman, language) {
  const lang = findLanguage(language);
  if (!lang) throw new Error(`No such language: ${language}`);
  const { spellings } = prepare(lang);
  const text = String(roman).toLowerCase();
  let out = '';
  for (let i = 0; i < text.length;) {
    const hit = spellings.find((sp) => text.startsWith(sp, i));
    if (hit) { out += lang.letters[hit]; i += hit.length; } else { out += text[i]; i += 1; }
  }
  return out;
}

/* ---------------------------------------------------------------- a line */

const WORD = /[A-Za-z]+(?:['’][A-Za-z]+)*/y;
const capital = (s) => /^[A-Z]/.test(s);
const capitalise = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);

/** A line as words and what lies between them. */
function pieces(text) {
  const out = [];
  let i = 0;
  let between = '';
  while (i < text.length) {
    WORD.lastIndex = i;
    const m = WORD.exec(text);
    if (m) {
      if (between) { out.push({ gap: between }); between = ''; }
      out.push({ word: m[0] });
      i += m[0].length;
    } else {
      between += text[i];
      i += 1;
    }
  }
  if (between) out.push({ gap: between });
  return out;
}

/** A contraction as the words it stands for: "don't" -> do, not. */
function unclip(w) {
  const lower = w.toLowerCase().replace(/’/g, "'");
  if (lower === "can't") return ['can', 'not'];
  if (lower === "won't") return ['will', 'not'];
  if (lower.endsWith("n't")) return [lower.slice(0, -3), 'not'];
  const at = lower.lastIndexOf("'");
  if (at < 0) return [lower];
  const head = lower.slice(0, at).replace(/'/g, '');
  const tail = lower.slice(at + 1);
  if (CLIPPED[tail]) return [head, CLIPPED[tail]];
  if (tail === 's') return IS_AFTER.has(head) ? [head, 'is'] : [`${head}'s`];
  return [head];   // 'd and the rest: the word without it
}

/**
 * A line of English as it sounds in `language`.
 *
 * Returns `{ roman, script }`: the line in our letters, to be said aloud, and
 * in the language's own. Punctuation and numbers stand as they are. A word
 * with a capital in the middle of a sentence is taken for a name and left
 * alone, in both; so is one that opens a sentence if the line also has it
 * mid-sentence, and anything listed in `names`.
 */
export function speak(text, language, { names = [] } = {}) {
  const lang = findLanguage(language);
  if (!lang) throw new Error(`No such language: ${language}`);
  const list = pieces(String(text ?? ''));

  // Which words open a sentence, and which names the line itself shows.
  const known = new Set(names.map((n) => String(n).toLowerCase()));
  let opening = true;
  for (const p of list) {
    if (p.gap !== undefined) {
      if (/[.!?\n]/.test(p.gap)) opening = true;
      continue;
    }
    p.opening = opening;
    opening = false;
    const bare = p.word.replace(/['’]s$/i, '');
    if (!p.opening && capital(p.word) && !/^I(?:['’]|$)/.test(p.word)) known.add(bare.toLowerCase());
  }

  let roman = '';
  let script = '';
  let swallow = false;    // the gap after a word that is not said
  let carry = false;      // a capital owed by a word that was not said
  for (const p of list) {
    if (p.gap !== undefined) {
      let gap = p.gap;
      if (swallow) gap = gap.replace(/^[ \t]+/, '');
      swallow = false;
      roman += gap;
      script += gap.replace(/[.,]/g, (c) => lang.stops[c] ?? c);
      continue;
    }
    const bare = p.word.replace(/['’]s$/i, '');
    if (capital(p.word) && known.has(bare.toLowerCase())) {
      // A name: as written, and its possessive in the language's way.
      const owned = bare.length < p.word.length;
      const tailRoman = owned ? inflect(lang, 'x', 'poss').slice(1) : '';
      roman += bare + tailRoman;
      script += bare + write(tailRoman, lang);
      carry = false;
      continue;
    }
    const said = unclip(p.word)
      .map((part) => (part.endsWith("'s") ? inflect(lang, word(part.slice(0, -2), lang), 'poss') : word(part, lang)))
      .filter(Boolean);
    if (!said.length) {
      swallow = true;
      carry = carry || (p.opening && capital(p.word));
      continue;
    }
    const big = carry || (p.opening && capital(p.word));
    carry = false;
    const joined = said.join(' ');
    roman += big ? capitalise(joined) : joined;
    script += said.map((s) => write(s, lang)).join(' ');
  }
  return { roman: roman.trimEnd(), script: script.trimEnd() };
}
