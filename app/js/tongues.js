/**
 * tongues.js -- a line of dialogue in a language of the game, and back.
 *
 * A prototype of the engine only: text in, text out, nothing on the page
 * reads it yet. `speak("The dwarves guard their gold.", 'dwarven')` gives the
 * line twice over -- in the language's own letters, and in ours so it can be
 * said aloud at the table -- and `hear` of either gives the English again.
 *
 * Each language is a dictionary, and nobody wrote it. A language is a small
 * sound profile: the consonants a word may start on, the vowels, the ways a
 * syllable may close. Every word of a list of English (tongues-words.js,
 * some twenty thousand, commonest first) is hashed with the language's name
 * and the hash picks its syllables, so "sword" is the same Dwarven word in
 * every session and on every machine. The dictionary is made the first time
 * a language is used and read both ways: no two English words share a word,
 * so what was said can be found from what was heard.
 *
 * Four things make the result read as a language and not a cipher:
 *
 *   - The words said most (I, you, not, and, of ...) are set by hand per
 *     language (`words`), since half of any sentence is made of them and they
 *     are what an ear learns to recognise. A handful of flavour words sit
 *     beside them. Everything else is generated.
 *   - Endings are taken off first and put back in the language's own way
 *     (`endings`): "guard", "guards" and "guarded" share a root, there and
 *     back (tongues-english.js).
 *   - Names are left alone, so a listener catches "... Valeros ..." in a run
 *     of Infernal, as they would.
 *   - A language may not say a word at all (Dwarven has no "the"). Those do
 *     not come back, and the English reads the way a translation does.
 *
 * A word that is not on the list still gets a word, the same every time, but
 * it cannot be found again from the other side; `speak` says which they were.
 *
 * Each language is written in a real Unicode script, so the line is plain
 * text and pastes anywhere: Dwarven in runes, Elven in Georgian letters,
 * Infernal in Glagolitic. A language may also come of others, and share
 * their words: Abyssal is Infernal worn down, and Undercommon is Elven with
 * Dwarven words in it (see `from`, below). Whether a reader's device draws the rarer ones is
 * up to its fonts; the page that shows these should bring a font with it
 * (the Noto families cover all three, under the Open Font License).
 *
 * Nothing here touches the document or the page.
 */
import { ENDINGS, analyse, inflect as inflectEnglish } from './tongues-english.js';
import { WORDS } from './tongues-words.js';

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
 *   words      the words set by hand, each its own; an empty one is not said
 *              at all, and so does not come back
 *   letters    our spelling to the script's, longest match first
 *   stops      punctuation the script has its own marks for
 *
 * A language may come of others (`from`): its word for a thing is then a
 * parent's, with its sounds shifted (`shifts`, each spelling to what it
 * became), so the two are heard to be kin. With several parents, `share` is
 * how much of the vocabulary each gives, out of a hundred; what is left over
 * is the language's own. A `core` parent gives every word it sets by hand --
 * the grammar's words -- and `always` names roots a parent gives regardless.
 * Its own profile spells the rest, and whatever a shift left sounding like
 * another word. An ending may be a list, and a word then takes whichever of
 * them its spelling falls to. `casing: 'mixed'` writes large and small
 * letters as they come.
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
      the: '', a: '', an: '',
      i: 'ak', me: 'akin', you: 'dum', he: 'hur', him: 'hurin', she: 'hir', it: 'ut',
      we: 'mun', us: 'munin', they: 'thun', them: 'thunin',
      my: 'akul', your: 'dumul', his: 'hurul', her: 'hirul', its: 'utul', our: 'munul', their: 'thunul',
      is: 'az', are: 'azan', am: 'azam', be: 'azun', was: 'azud', were: 'azudan', been: 'azund',
      not: 'nuk', no: 'nu', yes: 'hai',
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
      the: 'a', a: '', an: '',
      i: 'ne', me: 'nen', you: 'sa', he: 'elo', him: 'elon', she: 'ela', it: 'eli',
      we: 'nei', us: 'nein', they: 'elai', them: 'elain',
      my: 'neva', your: 'sava', his: 'elova', her: 'elava', its: 'eliva', our: 'neiva', their: 'elaiva',
      is: 'se', are: 'sei', am: 'sen', be: 'sea', was: 'sene', were: 'senei', been: 'senea',
      not: 'vae', no: 'vai', yes: 'sia',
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
      the: '', a: '', an: '',
      i: 'zha', me: 'zhak', you: 'ka', he: 'vor', him: 'vork', she: 'vax', it: 'ox',
      we: 'zhar', us: 'zhark', they: 'vorix', them: 'vorik',
      my: "zha'z", your: "ka'z", his: "vor'z", her: "vax'z", its: "ox'z", our: "zhar'z", their: "vorix'z",
      is: 'es', are: 'esh', am: 'em', be: 'esk', was: "za'es", were: "za'esh", been: "za'esk",
      not: 'nax', no: 'na', yes: 'ix',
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
      zh: 'ⰶ', dz: 'ⰷ', ts: 'ⱌ', ch: 'ⱍ', sh: 'ⱎ', sht: 'ⱋ',
    },
    stops: {},
  },

  abyssal: {
    id: 'abyssal',
    name: 'Abyssal',
    aliases: [],
    script: 'Glagolitic',
    // Infernal's words, worn down: its hisses gone to growls, its vowels darkened.
    from: [{
      language: 'infernal',
      share: 100,
      shifts: { sht: 'cht', sh: 'ch', zh: 'zh', dz: 'dz', ts: 't', ch: 'ch', kv: 'gr', x: 'g', z: 'dz', s: 'z', i: 'u', e: 'o', f: 'p' },
    }],
    initials: set('g gr k kr b br d dz z zh r m n ch t g k d _'),
    onsets: set('g k b d dz z r m n ch t l g r'),
    clusters: set('gr kr br zg cht'),
    nuclei: set('a a a o o u u u ua'),
    codas: set('g z r k l n m ch'),
    open: 0.45,
    finals: set('g g z ch r k l n zh rg cht zk g dz'),
    syllables: [1, 3, 0],
    // Where Infernal has one way to end a word, Abyssal has whichever the word fell into.
    endings: {
      s: [{ suffix: ['ug', 'g'] }, { suffix: ['ak', 'k'] }, { suffix: ['udz', 'dz'] }],
      past: [{ prefix: "dza'" }, { suffix: ['ad', 'd'] }, { prefix: "gra'" }],
      prog: [{ suffix: ['ach', 'ch'] }, { suffix: ['ugg', 'gg'] }],
      poss: { suffix: ["'g", "'g"] },
    },
    // Only where the wearing-down left two words the same.
    words: { on: 'uch', from: 'ogg', were: 'ochad', been: 'ozkad' },
    letters: {
      a: 'ⰰ', b: 'ⰱ', v: 'ⰲ', g: 'ⰳ', d: 'ⰴ', e: 'ⰵ', z: 'ⰸ', i: 'ⰻ', k: 'ⰽ', l: 'ⰾ',
      m: 'ⰿ', n: 'ⱀ', o: 'ⱁ', p: 'ⱂ', r: 'ⱃ', s: 'ⱄ', t: 'ⱅ', u: 'ⱆ', f: 'ⱇ', x: 'ⱈ',
      zh: 'ⰶ', dz: 'ⰷ', ts: 'ⱌ', ch: 'ⱍ', sh: 'ⱎ', sht: 'ⱋ',
    },
    // Infernal's letters, large and small as the hand pleases; every word has a large one.
    casing: 'mixed',
    stops: {},
  },

  undercommon: {
    id: 'undercommon',
    name: 'Undercommon',
    aliases: [],
    script: 'Old Georgian',
    // Elven underneath, hushed and darkened, with Dwarven words taken as they are.
    from: [
      {
        language: 'elven',
        share: 55,
        core: true,
        shifts: { ae: 'au', ea: 'ua', ie: 'ui', ai: 'oi', io: 'uo', th: 'z', f: 'p', ss: 'ssh', s: 'sh' },
      },
      {
        language: 'dwarven',
        share: 30,
        always: ['gold', 'stone', 'mountain', 'ale', 'beard', 'axe', 'hammer', 'hall'],
        shifts: {},
      },
    ],
    initials: set('z sh v r n m k g d t p ch zr vr sk _'),
    onsets: set('z sh v r n m k g d t p ch l r'),
    clusters: set('zr vr sk shk rz'),
    nuclei: set('a a o o u u i e au oi'),
    codas: set('r n sh z l k'),
    open: 0.55,
    finals: set('r n sh z l k th rn sh _ _'),
    syllables: [1, 3, 0],
    endings: {
      s: { suffix: ['ir', 'r'] },
      past: { suffix: ['ut', 't'] },
      prog: { suffix: ['ul', 'l'] },
      poss: { suffix: ['os', 's'] },
    },
    words: {},
    // The old capitals of Elven's letters.
    letters: {
      a: 'Ⴀ', b: 'Ⴁ', g: 'Ⴂ', d: 'Ⴃ', e: 'Ⴄ', v: 'Ⴅ', z: 'Ⴆ', i: 'Ⴈ', k: 'Ⴉ', l: 'Ⴊ',
      m: 'Ⴋ', n: 'Ⴌ', o: 'Ⴍ', p: 'Ⴎ', r: 'Ⴐ', s: 'Ⴑ', t: 'Ⴒ', u: 'Ⴓ', f: 'Ⴔ', h: 'Ⴠ',
      th: 'Ⴇ', sh: 'Ⴘ', ch: 'Ⴙ',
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

let listed = null;
/** The words on the list, in order. */
function english() {
  listed ??= new Set(WORDS.split(/\s+/).filter(Boolean));
  return listed;
}

/**
 * A word of English as a root and the ending it carries: `{ root, ending }`,
 * ending one of '', 's', 'past', 'prog', 'poss'. A word on the list is its
 * own root; null is a word the dictionary does not have.
 */
export function stem(word, language) {
  const w = String(word).toLowerCase();
  const lang = language ? findLanguage(language) : null;
  const known = (r) => (lang ? prepare(lang).there.has(r) : english().has(r));
  if (known(w)) return { root: w, ending: '' };
  return analyse(w, known);
}

/* --------------------------------------------------------- the dictionary */

/** Per language: its dictionary, both ways. */
const prepared = new Map();

/** A made-up root for an English one: the same every time, in this language's sounds. */
function invent(lang, key, salt, only = 0) {
  const [fewest, most, lean] = lang.syllables;
  const natural = key.length <= 5 ? 1 : key.length <= 9 ? 2 : 3;
  const next = rng(hash(`${lang.id}:${key}${salt ? `:${salt}` : ''}`));
  const sway = pick([0, 0, 0, 0, -1, 1], next);
  // A spelling that was taken is tried again a syllable longer, so there is always room.
  const count = only || Math.max(fewest, Math.min(most, natural + lean + sway)) + Math.floor(salt / 4);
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
  return word;
}

/** A root with its ending put on the language's way. */
function inflect(lang, word, ending) {
  let rule = lang.endings[ending];
  if (!rule || !word) return word;
  if (Array.isArray(rule)) rule = rule[hash(`${word}:${ending}`) % rule.length];
  if (rule.prefix) return rule.prefix + word;
  return word + rule.suffix[/[aeiou]$/.test(word) ? 1 : 0];
}

/**
 * The dictionary: `there`, an English root to the language's; `back`, every
 * form of every word, in our letters and in the script's, to the English
 * root and ending it is.
 *
 * Hand-set words go in first and as they stand. Then the list, in order:
 * a word whose spelling, or any form of it, is already something else is
 * spelled again until it is its own.
 */
function prepare(lang) {
  let p = prepared.get(lang);
  if (p) return p;
  // Longest spelling first, so "sht" is one letter and not "sh" and a "t".
  const spellings = Object.keys(lang.letters).sort((a, b) => b.length - a.length);
  const letter = new RegExp(spellings.join('|'), 'g');
  const glyphs = (roman) => roman.replace(letter, (m) => lang.letters[m]);
  // What a written word is looked up under: its letters, large or small alike.
  const script = (roman) => glyphs(roman).toLowerCase();
  const there = new Map();
  const back = new Map();
  const forms = (word) => ['', ...ENDINGS].map((e) => [inflect(lang, word, e), e]);
  const free = (word) => forms(word).every(([f]) => !back.has(f) && !back.has(script(f)));
  const enter = (root, word, all) => {
    there.set(root, word);
    for (const [f, e] of forms(word)) {
      if (!all && (back.has(f) || back.has(script(f)))) continue;
      back.set(f, [root, e]);
      back.set(script(f), [root, e]);
    }
  };

  // The languages this one comes of, each with its own dictionary made first.
  const parents = (lang.from || []).map((f) => {
    const keys = Object.keys(f.shifts).sort((a, b) => b.length - a.length);
    const sound = keys.length ? new RegExp(keys.join('|'), 'g') : null;
    return {
      ...f,
      lang: LANGUAGES[f.language],
      there: prepare(LANGUAGES[f.language]).there,
      shift: (word) => (sound ? word.replace(sound, (m) => f.shifts[m]) : word),
    };
  });
  /** The parent a root's word is taken from; null when the word is this language's own. */
  const parentOf = (root) => {
    const named = parents.find((f) => f.always?.includes(root));
    if (named) return named;
    const core = parents.find((f) => f.core && Object.hasOwn(f.lang.words, root));
    if (core) return core;
    let n = hash(`${lang.id}<${root}`) % 100;
    for (const f of parents) { if (n < f.share) return f; n -= f.share; }
    return null;
  };
  /** A spelling for a root: a parent's word shifted, or one made here. */
  const coin = (root, salt) => {
    const f = parentOf(root);
    const theirs = f?.there.get(root);
    if (theirs === undefined) return invent(lang, root, salt);
    if (!theirs) return '';
    // Taken already: the same word with a syllable of this language's on the end.
    return f.shift(theirs) + (salt ? invent(lang, `${root}+`, salt, 1 + Math.floor(salt / 6)) : '');
  };

  const set = Object.entries(lang.words);
  // Every hand-set word as it stands before any of their forms, so "his" is
  // "his" and not "he" with an ending that happens to spell the same.
  for (const [root, word] of set) {
    if (!word) { there.set(root, ''); continue; }
    there.set(root, word);
    if (!back.has(word)) { back.set(word, [root, '']); back.set(script(word), [root, '']); }
  }
  for (const [root, word] of set) if (word) enter(root, word, false);
  // The parents' hand-set words next, so the words said most keep their plain shifted form.
  const rest = [...parents.flatMap((f) => Object.keys(f.lang.words)), ...english()];
  for (const root of rest) {
    if (there.has(root)) continue;
    for (let salt = 0; ; salt++) {
      const word = coin(root, salt);
      if (!word) { there.set(root, ''); break; }
      if (free(word)) { enter(root, word, true); break; }
    }
  }
  const own = new Set(Object.values(lang.letters).join(''));
  if (lang.casing === 'mixed') for (const c of [...own]) own.add(c.toUpperCase());
  /** A word as it is written: the script's letters, in whatever case the language keeps. */
  const draw = (roman) => {
    const flat = glyphs(roman);
    if (lang.casing !== 'mixed') return flat;
    const next = rng(hash(`${lang.id}^${roman}`));
    const letters = [...flat];
    const big = letters.map((c) => c.toUpperCase() !== c && next() < 0.35);
    // Every word has a large letter, which is what tells it from its parent's writing.
    if (!big.includes(true)) big[letters.findIndex((c) => c.toUpperCase() !== c)] = true;
    return letters.map((c, i) => (big[i] ? c.toUpperCase() : c)).join('');
  };
  p = { there, back, script, draw, own };
  prepared.set(lang, p);
  return p;
}

/** A word nobody listed: a spelling of its own, which is nothing in the dictionary. */
function stranger(lang, w) {
  const { back, script } = prepare(lang);
  for (let salt = 0; ; salt++) {
    const word = invent(lang, `?${w}`, salt);
    if (!back.has(word) && !back.has(script(word))) return word;
  }
}

const need = (language) => {
  const lang = findLanguage(language);
  if (!lang) throw new Error(`No such language: ${language}`);
  return lang;
};

/**
 * One English word in the language, in our letters. An empty string is a
 * word the language does not say (Dwarven has no "the").
 */
export function word(english_, language) {
  const lang = need(language);
  const w = String(english_).toLowerCase();
  const a = stem(w, lang);
  if (!a) return stranger(lang, w);
  return inflect(lang, prepare(lang).there.get(a.root), a.ending);
}

/** A word in our letters, written in the language's script. */
export function write(roman, language) {
  const lang = need(language);
  return prepare(lang).draw(String(roman).toLowerCase());
}

/** The language a line is written in, by its letters; null when they are ours. */
export function detect(text) {
  // The letters of the line that are some language's, and the languages that have them all.
  // Of two that do, the one with fewer letters to choose from: Infernal's small
  // letters are Abyssal's too, but an Abyssal line has large ones in it.
  const all = Object.values(LANGUAGES).map((lang) => [lang, prepare(lang).own]);
  const seen = [...new Set(String(text ?? ''))].filter((ch) => all.some(([, own]) => own.has(ch)));
  if (!seen.length) return null;
  const fit = all.filter(([, own]) => seen.every((ch) => own.has(ch))).sort((a, b) => a[1].size - b[1].size);
  return fit.length ? fit[0][0] : null;
}

/* ---------------------------------------------------------------- a line */

const WORD = /[A-Za-z]+(?:['’][A-Za-z]+)*/y;
const capital = (s) => /^[A-Z]/.test(s);
const capitalise = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);

/** A line as words and what lies between them. */
function pieces(text, pattern) {
  const out = [];
  let i = 0;
  let between = '';
  while (i < text.length) {
    pattern.lastIndex = i;
    const m = pattern.exec(text);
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

/** What follows the apostrophe in a contraction, as the word it stands for. */
const CLIPPED = { m: 'am', re: 'are', ll: 'will', ve: 'have' };
/** Before these, 's is "is" rather than a possessive. */
const IS_AFTER = new Set(['it', 'he', 'she', 'that', 'what', 'who', 'where', 'there', 'here', 'how', 'when', 'why']);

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
 * Returns `{ roman, script, unknown }`: the line in our letters, to be said
 * aloud; in the language's own; and the words the dictionary does not have,
 * which `hear` will not be able to give back. Punctuation and numbers stand
 * as they are. A word with a capital in the middle of a sentence is taken for
 * a name and left alone, in both; so is one that opens a sentence if the line
 * also has it mid-sentence, and anything listed in `names`.
 */
export function speak(text, language, { names = [] } = {}) {
  const lang = need(language);
  const list = pieces(String(text ?? ''), WORD);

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

  const unknown = [];
  const one = (part) => {
    const owned = part.endsWith("'s");
    const w = owned ? part.slice(0, -2) : part;
    if (!stem(w, lang) && !unknown.includes(w)) unknown.push(w);
    return owned ? inflect(lang, word(w, lang), 'poss') : word(w, lang);
  };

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
      // In our letters the ending is set off, or "Valerosul" would be a name of its own.
      roman += bare + (tailRoman && !tailRoman.startsWith("'") ? '-' : '') + tailRoman;
      script += bare + write(tailRoman, lang);
      carry = false;
      continue;
    }
    const said = unclip(p.word).map(one).filter(Boolean);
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
  return { roman: roman.trimEnd(), script: script.trimEnd(), unknown };
}

const HEARD = /[\p{L}\p{M}]+(?:['’-][\p{L}\p{M}]+)*/uy;
/** What stands for a word that could not be found. */
export const LOST = '‹?›';

/**
 * A line in `language`, in its letters or ours, as the English it was.
 *
 * Returns `{ english, unknown }`: the line, and the words that are nothing in
 * the dictionary (each stands as `LOST` in the line). A word in our letters
 * that the dictionary does not have is a name, and stands as written. With
 * no language given, the line's own letters say which it is.
 */
export function hear(text, language) {
  const source = String(text ?? '');
  const lang = language ? need(language) : detect(source);
  if (!lang) throw new Error('No language given, and the line is not in a script that says which.');
  const { back, own, script } = prepare(lang);
  const stops = Object.fromEntries(Object.entries(lang.stops).map(([ours, theirs]) => [theirs, ours]));
  const owned = inflect(lang, 'x', 'poss').slice(1);

  const find = (token) => {
    const hit = back.get(token);
    if (hit) return inflectEnglish(hit[0], hit[1]);
    // A possessive of something already carrying an ending.
    for (const tail of [owned, script(owned)]) {
      if (tail && token.endsWith(tail) && token.length > tail.length) {
        const inner = back.get(token.slice(0, -tail.length));
        if (inner) return `${inflectEnglish(inner[0], inner[1])}'s`;
      }
    }
    return null;
  };

  const unknown = [];
  let out = '';
  for (const p of pieces(source, HEARD)) {
    if (p.gap !== undefined) {
      out += [...p.gap].map((c) => stops[c] ?? c).join('');
      continue;
    }
    const token = p.word.replace(/’/g, "'");
    const found = find(token.toLowerCase());
    if (found !== null) { out += found; continue; }
    // A name, with the language's possessive on it or without.
    const ours = /^[A-Za-z]+/.exec(token)?.[0] ?? '';
    const rest = token.slice(ours.length).replace(/^-/, '');
    if (ours && rest && (rest.toLowerCase() === script(owned) || rest === owned)) {
      out += `${ours}'s`;
    } else if (token.includes('-')) {
      // Two words joined: each is looked for on its own.
      out += token.split('-').map((part) => {
        const part_ = find(part.toLowerCase());
        if (part_ !== null) return part_;
        if (![...part].some((c) => own.has(c))) return part;
        unknown.push(part);
        return LOST;
      }).join('-');
    } else if ([...token].some((c) => own.has(c)) || !ours) {
      unknown.push(p.word);
      out += LOST;
    } else {
      out += token;
    }
  }
  // English's own habits: a capital to open a sentence, and on "I".
  out = out.replace(/(^|[.!?]\s+|\n\s*)(["'“‘(]?)(\p{Ll})/gu, (m, a, q, c) => a + q + c.toUpperCase());
  out = out.replace(/\bi\b/g, 'I');
  return { english: out.trim(), unknown };
}
