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
 *
 * And a few are stranger. `morae` is a list of whole syllables a word is made
 * of, where a script has a sign for each. An ending may be `echo`: the end of
 * the word said again. `joiner` grows the words of a thought together, and
 * `spacing` sets a script's letters apart and its words further; such a script
 * may also `spell` what it has no word for, so that nothing in a line is left
 * in our letters. A language with a `cipher` has no words at all (see
 * `scramble`).
 *
 * `latin` gives a sign to each letter of ours the language has no sound for,
 * so that a name can be spelled in its script, letter for letter, and read
 * back (see `immersion`, on `speak`). Tengu, whose signs are syllables, gives
 * one to all twenty-six.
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
    latin: { c: 'ᚳ', q: 'ᛢ', v: 'ᚡ', x: 'ᛪ', y: 'ᚤ' },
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
    latin: { c: 'ც', j: 'ჯ', q: 'ყ', w: 'ჳ', x: 'ხ', y: 'ჲ' },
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
    latin: { c: 'ⱌ', h: 'ⱍ', j: 'ⰼ', q: 'ⱊ', w: 'ⱉ', y: 'ⱏ' },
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
    latin: { c: 'ⱌ', h: 'ⱍ', j: 'ⰼ', q: 'ⱊ', w: 'ⱉ', y: 'ⱏ' },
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
    latin: { c: 'Ⴚ', j: 'Ⴟ', q: 'Ⴗ', w: 'Ⴣ', x: 'Ⴞ', y: 'Ⴢ' },
    stops: {},
  },

  orc: {
    id: 'orc',
    name: 'Orc',
    aliases: ['orcish'],
    script: 'Old Italic',
    initials: set('g gr k kr z zg r m n b d sh t g k z ur _'),
    onsets: set('g k z r m n b d sh t g z'),
    clusters: set('gr kr zg br dr'),
    nuclei: set('a a u u u o o i'),
    codas: set('g k z r m n sh'),
    open: 0.3,
    finals: set('g g k z sh r m rg zg kh th g k'),
    syllables: [1, 3, 0],
    endings: {
      s: { suffix: ['uz', 'z'] },
      past: { suffix: ['ag', 'g'] },
      prog: { suffix: ['ush', 'sh'] },
      poss: { suffix: ['ob', 'b'] },
    },
    words: {
      the: '', a: '', an: '',
      war: 'gruk', blood: 'zog', kill: 'grash', chief: 'urzag', enemy: 'skarg',
      friend: 'broz', strong: 'grum', death: 'mog', fire: 'ghaz', hello: 'hrak',
    },
    letters: {
      a: '𐌀', b: '𐌁', g: '𐌂', d: '𐌃', e: '𐌄', v: '𐌅', z: '𐌆', h: '𐌇', th: '𐌈', i: '𐌉',
      k: '𐌊', l: '𐌋', m: '𐌌', n: '𐌍', o: '𐌏', p: '𐌐', sh: '𐌑', q: '𐌒', r: '𐌓', s: '𐌔',
      t: '𐌕', u: '𐌖', x: '𐌗', kh: '𐌙', f: '𐌚',
    },
    latin: { c: '𐌙', j: '𐌈', w: '𐌘', y: '𐌎' },
    stops: {},
  },

  goblin: {
    id: 'goblin',
    name: 'Goblin',
    aliases: [],
    script: 'Phaistos',
    // Orc said higher and faster: every vowel a step up, every stop a step sharper.
    from: [{
      language: 'orc',
      share: 100,
      shifts: { sh: 'sh', kh: 'kh', th: 'th', k: 'ch', g: 'k', t: 'ts', d: 't', b: 'p', z: 's', u: 'i', i: 'e', o: 'u' },
    }],
    initials: set('k ch ts p s sh n m r t k ch _'),
    onsets: set('k ch ts p s n m r t'),
    clusters: set('kr pr sk'),
    nuclei: set('i i i e e a u'),
    codas: set('k s n r ch'),
    open: 0.5,
    finals: set('k k s ch n r ts sh _'),
    syllables: [1, 2, 0],
    // More than one of a thing is the thing said again.
    endings: {
      s: { echo: true },
      past: { suffix: ['its', 'ts'] },
      prog: { suffix: ['ichi', 'chi'] },
      poss: { suffix: ['ek', 'k'] },
    },
    words: {},
    // Goblins do not write. They draw.
    letters: {
      a: '𐇐', e: '𐇑', i: '𐇒', o: '𐇓', u: '𐇔', k: '𐇕', ch: '𐇖', ts: '𐇗', t: '𐇘', p: '𐇙',
      s: '𐇚', sh: '𐇛', kh: '𐇜', r: '𐇝', m: '𐇞', n: '𐇟', l: '𐇠', h: '𐇡', g: '𐇢', d: '𐇣',
      b: '𐇤', z: '𐇥', th: '𐇦', f: '𐇧', v: '𐇨', x: '𐇩', q: '𐇪',
    },
    latin: { c: '𐇫', j: '𐇬', w: '𐇭', y: '𐇮' },
    stops: {},
  },

  halfling: {
    id: 'halfling',
    name: 'Halfling',
    aliases: [],
    script: 'Shavian',
    initials: set('p b t d m n l w h f s th k p b t m h _'),
    onsets: set('p b t d m n l w f s k b m l'),
    clusters: set('bl pl mb nd'),
    nuclei: set('a a e i i o o u'),
    codas: set('n m l s p'),
    open: 0.65,
    finals: set('_ _ n n m l s p k y'),
    syllables: [1, 2, 0],
    endings: {
      s: { suffix: ['en', 'n'] },
      past: { suffix: ['it', 't'] },
      prog: { suffix: ['um', 'm'] },
      poss: { suffix: ['es', 's'] },
    },
    words: {
      home: 'bimbel', food: 'nosh', friend: 'tomkin', hello: 'hullo', pie: 'pasty', pipe: 'puffa', garden: 'plek',
    },
    letters: {
      p: '𐑐', t: '𐑑', k: '𐑒', f: '𐑓', th: '𐑔', s: '𐑕', sh: '𐑖', ch: '𐑗', y: '𐑘', ng: '𐑙',
      b: '𐑚', d: '𐑛', g: '𐑜', v: '𐑝', z: '𐑟', zh: '𐑠', j: '𐑡', w: '𐑢', h: '𐑣', l: '𐑤',
      m: '𐑥', i: '𐑦', e: '𐑧', a: '𐑨', o: '𐑪', u: '𐑫', r: '𐑮', n: '𐑯',
    },
    latin: { c: '𐑗', q: '𐑞', x: '𐑖' },
    stops: {},
  },

  gnome: {
    id: 'gnome',
    name: 'Gnome',
    aliases: ['gnomish'],
    script: 'Deseret',
    // Halfling with every vowel given a run-up, and endings that take their time.
    from: [{
      language: 'halfling',
      share: 100,
      shifts: { a: 'ia', o: 'io', u: 'iu', e: 'ei', th: 'tz', w: 'v', h: 'j' },
    }],
    initials: set('p b t d m n l v j f s z k g _'),
    onsets: set('p b t d m n l v f s z k'),
    clusters: set('bl pl nk zz'),
    nuclei: set('ia io iu ei i i a o'),
    codas: set('n m l s p k'),
    open: 0.6,
    finals: set('_ _ n m l s p k nk'),
    syllables: [2, 4, 1],
    endings: {
      s: { suffix: ['ink', 'nk'] },
      past: { suffix: ['ippa', 'ppa'] },
      prog: { suffix: ['izzle', 'zzle'] },
      poss: { suffix: ['ikin', 'kin'] },
    },
    words: {},
    letters: {
      a: '𐐰', e: '𐐯', i: '𐐮', o: '𐐲', u: '𐐳', p: '𐐹', b: '𐐺', t: '𐐻', d: '𐐼', k: '𐐿',
      g: '𐑀', f: '𐑁', v: '𐑂', th: '𐑃', s: '𐑅', z: '𐑆', sh: '𐑇', zh: '𐑈', r: '𐑉', l: '𐑊',
      m: '𐑋', n: '𐑌', ng: '𐑍', h: '𐐸', w: '𐐶', y: '𐐷', ch: '𐐽', j: '𐐾',
    },
    latin: { c: '𐐽', q: '𐑍', x: '𐑇' },
    stops: {},
  },

  sylvan: {
    id: 'sylvan',
    name: 'Sylvan',
    aliases: [],
    script: 'Coptic',
    initials: set('l n m s sh f w y r th h t l s f _ _ _'),
    onsets: set('l n m s sh f w y r th t l n'),
    clusters: set('ly ny sy lw'),
    nuclei: set('a a e e i i o u ia ie'),
    codas: set('l n r s sh'),
    open: 0.8,
    finals: set('_ _ _ l n r s sh th'),
    syllables: [1, 3, 1],
    endings: {
      s: { suffix: ['i', 'li'] },
      past: { suffix: ['esh', 'sh'] },
      prog: { suffix: ['ora', 'ra'] },
      poss: { suffix: ['ey', 'y'] },
    },
    words: {
      tree: 'eloth', forest: 'silfeya', moon: 'luneya', dream: 'ashiel', dance: 'riyal',
      friend: 'feyli', flower: 'melis', hello: 'aleya',
    },
    letters: {
      a: 'ⲁ', b: 'ⲃ', g: 'ⲅ', d: 'ⲇ', e: 'ⲉ', z: 'ⲍ', th: 'ⲑ', i: 'ⲓ', k: 'ⲕ', l: 'ⲗ',
      m: 'ⲙ', n: 'ⲛ', o: 'ⲟ', p: 'ⲡ', r: 'ⲣ', s: 'ⲥ', t: 'ⲧ', u: 'ⲩ', f: 'ϥ', sh: 'ϣ',
      h: 'ϩ', w: 'ⲱ', y: 'ⲏ', kh: 'ϧ',
    },
    latin: { c: 'ϭ', j: 'ϫ', q: 'ⲭ', v: 'ⲫ', x: 'ⲝ' },
    stops: {},
  },

  aklo: {
    id: 'aklo',
    name: 'Aklo',
    aliases: [],
    script: 'Gothic',
    // Sylvan from the far side: soft sounds gone hard, bright vowels gone under.
    from: [{
      language: 'sylvan',
      share: 100,
      shifts: { ia: "a'a", ie: "u'u", sh: 'x', th: 'q', s: 'z', f: 'k', w: 'g', y: 'j', e: 'o', i: 'u', o: 'aq', u: 'ug' },
    }],
    initials: set('x q z k g j r n m l t x q _'),
    onsets: set('x q z k g j r n m l t'),
    clusters: set('xl qr zg'),
    nuclei: set('a a o u u ug aq'),
    codas: set('x q z r n l'),
    open: 0.5,
    finals: set('x q z r n l th _'),
    syllables: [1, 3, 0],
    endings: {
      s: { suffix: ['ax', 'x'] },
      past: { suffix: ['uq', 'q'] },
      prog: { suffix: ['og', 'g'] },
      poss: { suffix: ["'th", "'th"] },
    },
    words: {},
    letters: {
      a: '𐌰', b: '𐌱', g: '𐌲', d: '𐌳', e: '𐌴', q: '𐌵', z: '𐌶', h: '𐌷', th: '𐌸', i: '𐌹',
      k: '𐌺', l: '𐌻', m: '𐌼', n: '𐌽', j: '𐌾', u: '𐌿', p: '𐍀', r: '𐍂', s: '𐍃', t: '𐍄',
      w: '𐍅', f: '𐍆', x: '𐍇', o: '𐍉',
    },
    latin: { c: '𐍈', v: '𐍁', y: '𐍊' },
    stops: {},
  },

  necril: {
    id: 'necril',
    name: 'Necril',
    aliases: [],
    script: 'Hieroglyphs',
    initials: set('kh sh h n m r t s k q dj tj n s kh _'),
    onsets: set('kh sh h n m r t s k q dj n t'),
    clusters: set('nkh skh'),
    nuclei: set('a a e e u u o i'),
    codas: set('kh sh n m r t s k'),
    open: 0.4,
    finals: set('kh sh n m r t t s k f q u'),
    syllables: [1, 3, 0],
    endings: {
      s: { suffix: ['u', 'tu'] },
      past: { suffix: ['en', 'n'] },
      prog: { suffix: ['et', 't'] },
      poss: { suffix: ['ef', 'f'] },
    },
    words: {
      the: '', a: '', an: '',
      death: 'mekhet', dead: 'nekh', bone: 'seqet', soul: 'shenu', tomb: 'khemet',
      king: 'neshu', life: 'unkh', hello: 'hetem',
    },
    letters: {
      a: '𓄿', i: '𓇋', e: '𓇌', u: '𓅱', o: '𓍯', b: '𓃀', p: '𓊪', f: '𓆑', m: '𓅓', n: '𓈖',
      r: '𓂋', h: '𓉔', kh: '𓐍', z: '𓊃', s: '𓋴', sh: '𓈙', q: '𓈎', k: '𓎡', g: '𓎼', t: '𓏏',
      tj: '𓍿', d: '𓂧', dj: '𓆓', l: '𓃭', w: '𓏲',
    },
    latin: { c: '𓍿', j: '𓆓', v: '𓄡', x: '𓐍', y: '𓏭' },
    stops: {},
  },

  druidic: {
    id: 'druidic',
    name: 'Druidic',
    aliases: [],
    script: 'Ogham',
    initials: set('b l f s n h d t k m g r d k g _ _'),
    onsets: set('b l f s n d t k m g r l n r'),
    clusters: set('dr gr br ld nd'),
    nuclei: set('a a e i o u u ea oi ui ia ae'),
    codas: set('n r l s th'),
    open: 0.55,
    finals: set('n r l s d g th n r _ _'),
    syllables: [1, 3, 0],
    endings: {
      s: { suffix: ['an', 'n'] },
      past: { suffix: ['as', 's'] },
      prog: { suffix: ['ag', 'g'] },
      poss: { suffix: ['i', 'ni'] },
    },
    words: {
      the: '', a: '', an: '',
      tree: 'duran', oak: 'derog', moon: 'gealan', stone: 'karrag', circle: 'kruth',
      nature: 'nemed', beast: 'milan', hello: 'fala',
    },
    letters: {
      b: 'ᚁ', l: 'ᚂ', f: 'ᚃ', s: 'ᚄ', n: 'ᚅ', h: 'ᚆ', d: 'ᚇ', t: 'ᚈ', k: 'ᚉ', q: 'ᚊ',
      m: 'ᚋ', g: 'ᚌ', ng: 'ᚍ', z: 'ᚎ', r: 'ᚏ', a: 'ᚐ', o: 'ᚑ', u: 'ᚒ', e: 'ᚓ', i: 'ᚔ',
      ea: 'ᚕ', oi: 'ᚖ', ui: 'ᚗ', ia: 'ᚘ', ae: 'ᚙ', p: 'ᚚ',
    },
    latin: { c: 'ᚍ', j: 'ᚘ', v: 'ᚗ', w: 'ᚖ', x: 'ᚙ', y: 'ᚕ' },
    stops: {},
  },

  tengu: {
    id: 'tengu',
    name: 'Tengu',
    aliases: [],
    script: 'Katakana',
    // Whole syllables, not letters: every word is a run of these, sometimes closed with an n.
    morae: set('a i u e o ka ki ku ke ko sa su se so ta te to na ni nu ne no ha hi he ho ma mi mu me mo ra ri ru re ro ga gi gu ge go za zu ze zo da de do ba bi bu be bo pa pi pu pe po shi chi tsu fu ji ya yu yo wa kya kyu kyo sha shu sho cha chu cho ja ju jo rya ryu ryo ka ki ku ko ta to na no ma mo ra ri ru sa so ha ya yo wa'),
    initials: [], onsets: [], clusters: [], nuclei: [],
    codas: set('n'),
    open: 0.85,
    finals: set('_ _ _ _ _ n'),
    syllables: [3, 5, 1],
    endings: {
      s: { suffix: ['ri', 'ri'] },
      past: { suffix: ['ke', 'ke'] },
      prog: { suffix: ['mu', 'mu'] },
      poss: { suffix: ['zo', 'zo'] },
    },
    words: {
      the: '', a: '', an: '',
      sword: 'kiruha', wind: 'kazemu', mountain: 'yamoro', crow: 'karaku', sky: 'soraki',
      honor: 'homaru', friend: 'tomoke', hello: 'yoroku',
    },
    letters: {
      a: 'ア', i: 'イ', u: 'ウ', e: 'エ', o: 'オ', ka: 'カ', ki: 'キ', ku: 'ク',
      ke: 'ケ', ko: 'コ', sa: 'サ', su: 'ス', se: 'セ', so: 'ソ', ta: 'タ', te: 'テ',
      to: 'ト', na: 'ナ', ni: 'ニ', nu: 'ヌ', ne: 'ネ', no: 'ノ', ha: 'ハ', hi: 'ヒ',
      he: 'ヘ', ho: 'ホ', ma: 'マ', mi: 'ミ', mu: 'ム', me: 'メ', mo: 'モ', ra: 'ラ',
      ri: 'リ', ru: 'ル', re: 'レ', ro: 'ロ', ga: 'ガ', gi: 'ギ', gu: 'グ', ge: 'ゲ',
      go: 'ゴ', za: 'ザ', zu: 'ズ', ze: 'ゼ', zo: 'ゾ', da: 'ダ', de: 'デ', do: 'ド',
      ba: 'バ', bi: 'ビ', bu: 'ブ', be: 'ベ', bo: 'ボ', pa: 'パ', pi: 'ピ', pu: 'プ',
      pe: 'ペ', po: 'ポ', shi: 'シ', chi: 'チ', tsu: 'ツ', fu: 'フ', ji: 'ジ', ya: 'ヤ',
      yu: 'ユ', yo: 'ヨ', wa: 'ワ', n: 'ン', kya: 'キャ', kyu: 'キュ', kyo: 'キョ', sha: 'シャ',
      shu: 'シュ', sho: 'ショ', cha: 'チャ', chu: 'チュ', cho: 'チョ', ja: 'ジャ', ju: 'ジュ', jo: 'ジョ',
      rya: 'リャ', ryu: 'リュ', ryo: 'リョ',
    },
    latin: {
      a: 'ア', b: 'ブ', c: 'チ', d: 'ド', e: 'エ', f: 'ヘ', g: 'グ', h: 'フ', i: 'イ', j: 'ジ',
      k: 'ク', l: 'レ', m: 'ム', n: 'ン', o: 'オ', p: 'プ', q: 'ケ', r: 'ル', s: 'ス', t: 'ト',
      u: 'ウ', v: 'ビ', w: 'ワ', x: 'キ', y: 'ユ', z: 'ズ',
    },
    stops: { '.': '。', ',': '、' },
  },

  dziriak: {
    id: 'dziriak',
    name: "D'ziriak",
    aliases: ['dziriak'],
    script: 'Old Persian',
    initials: set('z z tz ts k ch kz tk dz r zr t k z _'),
    onsets: set('z k t ts ch r dz z k'),
    clusters: set('kz tk zr tz kt'),
    nuclei: set('i i i i a u ii'),
    codas: set('k z t r ch'),
    open: 0.35,
    finals: set('k k z z t r ch zz kt rr ts'),
    syllables: [1, 3, 0],
    endings: {
      s: { suffix: ['iz', 'z'] },
      past: { suffix: ['ik', 'k'] },
      prog: { suffix: ['irr', 'rr'] },
      poss: { suffix: ['it', 't'] },
    },
    words: {
      the: '', a: '', an: '',
      light: 'ziik', dark: 'krizz', hive: 'tzikkar', rune: 'kirriz', friend: 'chitik', hello: 'zirrik',
    },
    letters: {
      a: '𐎠', i: '𐎡', u: '𐎢', k: '𐎣', g: '𐎥', x: '𐎧', ch: '𐎨', j: '𐎩', t: '𐎫', d: '𐎭',
      th: '𐎰', p: '𐎱', b: '𐎲', f: '𐎳', n: '𐎴', m: '𐎶', y: '𐎹', v: '𐎺', r: '𐎼', l: '𐎾',
      s: '𐎿', z: '𐏀', sh: '𐏁', h: '𐏃',
    },
    latin: { c: '𐎨', e: '𐎮', o: '𐎯', q: '𐎤', w: '𐎻' },
    stops: {},
  },

  treant: {
    id: 'treant',
    name: 'Treant',
    aliases: [],
    script: 'Old Permic',
    initials: set('b d r l m n h br dr gr w l m b _'),
    onsets: set('b d r l m n w l r m'),
    clusters: set('mb nd rd ld'),
    nuclei: set('oo oo aa u o a uu oa au'),
    codas: set('m n r l'),
    open: 0.6,
    finals: set('m m n r l mb nd rn _ _'),
    syllables: [2, 5, 1],
    // Nothing is said alone: the words of a thought are grown together.
    joiner: '-',
    endings: {
      s: { prefix: 'mo' },
      past: { prefix: 'bara' },
      prog: { prefix: 'loo' },
      poss: { suffix: ['um', 'm'] },
    },
    words: {
      the: '', a: '', an: '',
      tree: 'booram', root: 'drooma', forest: 'laloorand', slow: 'oomar', fire: 'braagh', hello: 'laaloom',
    },
    letters: {
      a: '𐍐', b: '𐍑', g: '𐍒', d: '𐍓', e: '𐍔', zh: '𐍕', z: '𐍗', i: '𐍙', k: '𐍚', l: '𐍛',
      m: '𐍜', n: '𐍝', o: '𐍩', p: '𐍟', r: '𐍠', s: '𐍡', t: '𐍢', u: '𐍣', ch: '𐍤', sh: '𐍥',
      f: '𐍫', h: '𐍬', w: '𐍞',
    },
    latin: { c: '𐍤', j: '𐍖', q: '𐍭', v: '𐍮', x: '𐍦', y: '𐍧' },
    stops: {},
  },

  vegepygmy: {
    id: 'vegepygmy',
    name: 'Vegepygmy',
    aliases: [],
    script: 'Taps',
    initials: set('t t k k d p b tk t k'),
    onsets: set('t k d p b t k'),
    clusters: set('tk kt'),
    nuclei: set('a a o o u i'),
    codas: set('k t p m'),
    open: 0.4,
    finals: set('k k t p m m _'),
    syllables: [1, 3, 0],
    // Treant's way of putting a thought together, beaten out on whatever is to hand.
    joiner: '-',
    endings: {
      s: { prefix: 'ta' },
      past: { prefix: 'ko' },
      prog: { prefix: 'pa' },
      poss: { suffix: ['ok', 'k'] },
    },
    words: {
      the: '', a: '', an: '',
      spore: 'pokpok', hunt: 'katak', hello: 'tokka',
    },
    // Each letter a run of short and long taps, a space between letters and a stroke between words.
    letters: {
      a: '•−', b: '−•••', c: '−•−•', d: '−••', e: '•', f: '••−•',
      g: '−−•', h: '••••', i: '••', j: '•−−−', k: '−•−', l: '•−••',
      m: '−−', n: '−•', o: '−−−', p: '•−−•', q: '−−•−', r: '•−•',
      s: '•••', t: '−', u: '••−', v: '•••−', w: '•−−', x: '−••−',
      y: '−•−−', z: '−−••',
    },
    spacing: { letter: ' ', word: ' / ' },
    // Nothing is left in our letters. A name or a word the dictionary lacks is
    // tapped out letter by letter behind a mark that says so, and numbers and
    // stops have taps of their own.
    spell: {
      name: '•−•−',
      word: '••−−',
      digits: ['−−−−−', '•−−−−', '••−−−', '•••−−', '••••−', '•••••', '−••••', '−−•••', '−−−••', '−−−−•'],
      marks: { "'": '•−−−−•' },
    },
    stops: { '.': '•−•−•−', ',': '−−••−−', '?': '••−−••', '!': '−•−•−−', ';': '−•−•−•', ':': '−−−•••',
      '"': '•−••−•', '(': '−•−−•', ')': '−•−−•−' },
  },

  protean: {
    id: 'protean',
    name: 'Protean',
    aliases: [],
    script: 'Symbols',
    // No words at all: a line is scrambled afresh each time it is said, and
    // carries what is needed to unscramble it. `cipher` is the 256 signs it is
    // written in, as [first code point, how many].
    cipher: [[0x4DC0, 64], [0x1D306, 81], [0x1F700, 111]],
    initials: set('x z v sh zh k r t ts b g m n s d l f p h w y _ _'),
    onsets: set('x z v sh k r t b g m n s d l f p h w y'),
    clusters: set('vr zr kr shk xt st zg bl mb'),
    nuclei: set('a e i o u ia ae ou ei uo'),
    codas: set('x z sh r k s l n m'),
    open: 0.5,
    finals: set('x z sh r k s l n m _ _'),
    syllables: [1, 4, 0],
    endings: {},
    words: {},
    letters: {},
    stops: {},
  },
};

/**
 * The words said most. A language that does not set one by hand still keeps
 * it to a syllable, as the words said most are in any language.
 */
const SMALL = set('the a an i me you he him she it we us they them my your his her its our their '
  + 'is are am be was were been not no yes and or but of to in on at with for from by this that '
  + 'what who where when why how will have do can all if there here');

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
    let onset = '';
    let nucleus;
    if (lang.morae) nucleus = pick(lang.morae, next);
    else {
      if (s === 0) onset = pick(lang.initials, next);
      else if (closed) onset = pick(lang.onsets, next);
      else onset = next() < 0.25 ? pick(lang.clusters, next) : pick(lang.onsets, next);
      nucleus = pick(lang.nuclei, next);
    }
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
  if (rule.echo) return word + (/[^aeiou']*[aeiou]+[^aeiou']*$/.exec(word)?.[0] ?? word);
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
  if (lang.cipher) throw new Error(`${lang.name} has no words.`);
  // Longest spelling first, so "sht" is one letter and not "sh" and a "t".
  const spellings = Object.keys(lang.letters).sort((a, b) => b.length - a.length);
  const letter = new RegExp(spellings.join('|'), 'g');
  const glyphs = lang.spacing
    ? (roman) => (roman.match(letter) || []).map((m) => lang.letters[m]).join(lang.spacing.letter)
    : (roman) => roman.replace(letter, (m) => lang.letters[m]);
  // What a written word is looked up under: its letters, large or small alike.
  const script = (roman) => glyphs(roman).toLowerCase();
  const there = new Map();
  const back = new Map();
  const forms = (word) => ['', ...ENDINGS].map((e) => [inflect(lang, word, e), e]);
  // A spelling is free when none of its forms is anything yet, and no two of them are the same.
  const free = (word) => {
    const ours = forms(word).map(([f]) => f);
    const theirs = ours.map(script);
    return [...ours, ...theirs].every((f) => !back.has(f))
      && new Set(ours).size === ours.length && new Set(theirs).size === theirs.length;
  };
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
    if (theirs === undefined) {
      // One of the words said most: a syllable, or two where a syllable is a single sign.
      const short = SMALL.includes(root) ? (lang.morae ? 2 : 1) + Math.floor(salt / 8) : 0;
      return invent(lang, root, salt, short);
    }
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
  const rest = [...parents.flatMap((f) => Object.keys(f.lang.words)), ...SMALL, ...english()];
  for (const root of rest) {
    if (there.has(root)) continue;
    for (let salt = 0; ; salt++) {
      const word = coin(root, salt);
      if (!word) { there.set(root, ''); break; }
      if (free(word)) { enter(root, word, true); break; }
    }
  }
  const own = alphabet(lang);
  /** Written signs in whatever case the language keeps; `key` settles which, the same every time. */
  const dress = (flat, key) => {
    if (lang.casing !== 'mixed') return flat;
    const next = rng(hash(`${lang.id}^${key}`));
    const letters = [...flat];
    const big = letters.map((c) => c.toUpperCase() !== c && next() < 0.35);
    // Every word has a large letter, which is what tells it from its parent's writing.
    if (!big.includes(true)) big[letters.findIndex((c) => c.toUpperCase() !== c)] = true;
    return letters.map((c, i) => (big[i] ? c.toUpperCase() : c)).join('');
  };
  /** A word as it is written: the script's letters, in whatever case the language keeps. */
  const draw = (roman) => dress(glyphs(roman), roman);
  // Our alphabet in the script, a sign to a letter: the language's own where it has the
  // sound, `latin` where it does not. A name is spelled with these, and read back by them.
  const abc = new Map();
  for (const c of 'abcdefghijklmnopqrstuvwxyz') {
    const sign = lang.latin?.[c] ?? lang.letters[c];
    if (sign) abc.set(c, sign);
  }
  const cba = new Map([...abc].map(([ours, sign]) => [sign.toLowerCase(), ours]));
  /** Text of ours spelled in the script, an apostrophe standing as it is. */
  const spellOut = (text) => dress([...text.toLowerCase()].map((c) => (c === "'" ? c : abc.get(c) ?? '')).join(''), `=${text}`);
  /** And back; null when a sign is none of them. */
  const spellBack = (signs) => {
    let out = '';
    for (const c of signs.toLowerCase()) {
      if (c === "'") out += c; else if (cba.has(c)) out += cba.get(c); else return null;
    }
    return out;
  };
  p = { there, back, script, draw, own, spellOut, spellBack };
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

const alphabets = new Map();
/** The signs a language is written in: what tells its writing from another's, and from ours. */
export function alphabet(language) {
  const lang = need(language);
  let own = alphabets.get(lang);
  if (own) return own;
  if (lang.cipher) own = new Set(signs(lang));
  else {
    own = new Set(Object.values(lang.letters).join('') + Object.values(lang.latin || {}).join(''));
    if (lang.casing === 'mixed') for (const c of [...own]) own.add(c.toUpperCase());
  }
  alphabets.set(lang, own);
  return own;
}

/** The language a line is written in, by its letters; null when they are ours. */
export function detect(text) {
  // The letters of the line that are some language's, and the languages that have them all.
  // Of two that do, the one with fewer letters to choose from: Infernal's small
  // letters are Abyssal's too, but an Abyssal line has large ones in it.
  const all = Object.values(LANGUAGES).map((lang) => [lang, alphabet(lang)]);
  const seen = [...new Set(String(text ?? ''))].filter((ch) => all.some(([, own]) => own.has(ch)));
  if (!seen.length) return null;
  const fit = all.filter(([, own]) => seen.every((ch) => own.has(ch))).sort((a, b) => a[1].size - b[1].size);
  return fit.length ? fit[0][0] : null;
}

/* ------------------------------------------------------------- scrambling */

/** The signs a cipher is written in, in order. */
function signs(lang) {
  return lang.cipher.flatMap(([first, count]) => Array.from({ length: count }, (_, i) => String.fromCodePoint(first + i)));
}

/**
 * A line with no words in it: every letter of the English, spaces and all,
 * becomes one of 256 signs, by a rule that the line's first two signs choose.
 * Those two are drawn afresh each time (`seed` fixes them, for a test), so
 * the same line never looks the same twice, and yet the line itself says how
 * to read it. The gaps are for show: they fall anywhere and mean nothing.
 *
 * This keeps a table's secrets, not a bank's: anyone with this file can read it.
 */
function scramble(lang, text, seed = Math.floor(Math.random() * 65536)) {
  const pool = signs(lang);
  const next = rng(hash(`${lang.id}:${seed}`));
  const gap = rng(hash(`${lang.id} ${seed}`));
  let out = pool[seed >> 8] + pool[seed & 255];
  let run = 2;
  for (const byte of new TextEncoder().encode(text)) {
    if (run >= 2 && gap() < 0.22) { out += ' '; run = 0; }
    out += pool[byte ^ Math.floor(next() * 256)];
    run += 1;
  }
  return out;
}

/** The English a scrambled line was, or null when it is no such line. */
function unscramble(lang, text) {
  const pool = signs(lang);
  const at = new Map(pool.map((sign, i) => [sign, i]));
  const read = [...text].filter((c) => at.has(c)).map((c) => at.get(c));
  if (read.length < 2) return null;
  const next = rng(hash(`${lang.id}:${(read[0] << 8) | read[1]}`));
  const bytes = Uint8Array.from(read.slice(2), (n) => n ^ Math.floor(next() * 256));
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { return null; }
}

/** A sound for each word of a line, meaning nothing: what a scrambled line is like to hear. */
function babble(lang, text) {
  return text.replace(/[A-Za-z]+(?:['’][A-Za-z]+)*/g, () => invent(lang, String(Math.random()), 0));
}

/* ---------------------------------------------------------------- a line */

const WORD = /[A-Za-z]+(?:['’][A-Za-z]+)*/y;
/** The marks that say a written word is spelled out, not a word of the language. */
export const MARKS = { name: '\u00b0', word: '\u00b7', number: '~' };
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
  if (tail === 'd') return [head];   // "I'd": the word without it
  return [lower];   // no contraction at all: a word with an apostrophe in it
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
 *
 * With `immersion`, nothing in the written line is left in our letters. A
 * name is spelled in the script behind a small mark (`MARKS.name`), a word the
 * dictionary lacks behind another, and a number behind a third as the letters
 * a to j. `hear` reads all three back, so with it no word is unknown. What is
 * said aloud keeps its names: they are how it is pronounced.
 */
export function speak(text, language, { names = [], seed, immersion = false } = {}) {
  const lang = need(language);
  if (lang.cipher) {
    const line = String(text ?? '');
    return { roman: babble(lang, line), script: line ? scramble(lang, line, seed) : '', unknown: [] };
  }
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
  const between = lang.spacing ? lang.spacing.word : (lang.joiner || ' ');
  const { spellOut } = prepare(lang);
  /** A possessive ending on something spelled out: set off, so the two can be told apart. */
  const ownedSign = (tail) => (tail ? (tail.startsWith("'") ? '' : "'") + write(tail, lang) : '');
  /** A word, or a name, spelled out sign by sign behind the mark that says it is. */
  const spelled = (mark, text) => [mark, ...[...text.toLowerCase()]
    .map((c) => lang.letters[c] ?? lang.spell.digits[c] ?? lang.spell.marks[c]).filter(Boolean)].join(lang.spacing.letter);
  /** One word as `[in our letters, in the script's]`. */
  const one = (part) => {
    const owned = part.endsWith("'s");
    const w = owned ? part.slice(0, -2) : part;
    const tail = owned ? inflect(lang, 'x', 'poss').slice(1) : '';
    if (!stem(w, lang)) {
      // Not in the dictionary. Where the script can spell it, it comes back all the same.
      if (lang.spell) return [word(w, lang) + tail, spelled(lang.spell.word, w) + (tail ? between + write(tail, lang) : '')];
      if (immersion) return [word(w, lang) + tail, MARKS.word + spellOut(w) + ownedSign(tail)];
      if (!unknown.includes(w)) unknown.push(w);
    }
    const said = owned ? inflect(lang, word(w, lang), 'poss') : word(w, lang);
    return [said, write(said, lang)];
  };
  /** What stands between words, where a script taps its numbers and stops too. */
  const tapped = (gap) => {
    if (!gap) return '';
    const signs = [];
    // A hyphen joins, as the language's own joiner does; curled quotes are quotes.
    for (const m of gap.replace(/-/g, ' ').replace(/[\u201c\u201d]/g, '"').matchAll(/\d+|\S/g)) {
      if (/\d/.test(m[0])) signs.push([...m[0]].map((d) => lang.spell.digits[d]).join(lang.spacing.letter));
      else signs.push(lang.stops[m[0]] ?? m[0]);
    }
    return between + signs.map((sign) => sign + between).join('');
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
      // Words with nothing but a space between them are grown together, where a language does that.
      const grown = lang.joiner && /^[ \t-]+$/.test(gap) && roman !== '';
      roman += grown ? lang.joiner : gap;
      let written = grown ? lang.joiner : gap.replace(/[.,]/g, (c) => lang.stops[c] ?? c);
      if (lang.spell) written = tapped(gap);
      else if (immersion) written = written.replace(/\d+/g, (n) => MARKS.number + spellOut([...n].map((d) => 'abcdefghij'[d]).join('')));
      else if (lang.spacing) written = grown ? lang.spacing.word : written.replace(/[ \t]+/g, lang.spacing.word);
      script += written;
      continue;
    }
    const bare = p.word.replace(/['’]s$/i, '');
    if (capital(p.word) && known.has(bare.toLowerCase())) {
      // A name: as written, and its possessive in the language's way.
      const owned = bare.length < p.word.length;
      const tailRoman = owned ? inflect(lang, 'x', 'poss').slice(1) : '';
      // In our letters the ending is set off, or "Valerosul" would be a name of its own.
      const off = !tailRoman || tailRoman.startsWith("'") ? '' : (lang.joiner ? "'" : '-');
      roman += bare + off + tailRoman;
      if (lang.spell) script += spelled(lang.spell.name, bare) + (tailRoman ? between + write(tailRoman, lang) : '');
      else if (immersion) script += MARKS.name + spellOut(bare.replace(/’/g, "'")) + ownedSign(tailRoman);
      else script += bare + (tailRoman && lang.spacing ? ' ' : '') + write(tailRoman, lang);
      carry = false;
      continue;
    }
    const said = unclip(p.word).map(one).filter(([ours]) => ours);
    if (!said.length) {
      swallow = true;
      carry = carry || (p.opening && capital(p.word));
      continue;
    }
    const big = carry || (p.opening && capital(p.word));
    carry = false;
    const joined = said.map(([ours]) => ours).join(lang.joiner || ' ');
    roman += big ? capitalise(joined) : joined;
    script += said.map(([, theirs]) => theirs).join(between);
  }
  // A line of taps neither opens nor closes on the stroke that parts its words.
  if (lang.spell) script = script.replace(/^[ /]+|[ /]+$/g, '');
  return { roman: roman.trimEnd(), script: script.trimEnd(), unknown };
}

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
  if (lang.cipher) {
    if (!source.trim()) return { english: '', unknown: [] };
    const plain = unscramble(lang, source);
    return plain === null ? { english: LOST, unknown: [source.trim()] } : { english: plain, unknown: [] };
  }
  const { back, own, script, spellBack } = prepare(lang);
  const stops = Object.fromEntries(Object.entries(lang.stops).map(([ours, theirs]) => [theirs, ours]));
  const owned = inflect(lang, 'x', 'poss').slice(1);
  // A word is a run of letters, ours or the script's (not every script's signs count as
  // letters). Where a script sets its letters apart, it is a run of them a space apart.
  const signsOf = [...own].map((c) => `\\u{${c.codePointAt(0).toString(16)}}`).join('');
  const run = `[\\p{L}\\p{M}${signsOf}]+`;
  let pattern = new RegExp(`${run}(?:['’-]${run})*`, 'uy');
  if (lang.spacing) {
    const sign = `[${signsOf}]+`;
    pattern = new RegExp(`${sign}(?:${lang.spacing.letter}${sign})*|${pattern.source}`, 'uy');
  }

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
  const bare = (tail) => tail.replace(/^['-]/, '');
  /** A name with the language's possessive on it, as English has it; null when it is not one. */
  const ofName = (token) => {
    const ours = /^[A-Za-z]+/.exec(token)?.[0] ?? '';
    const rest = bare(token.slice(ours.length));
    if (!ours || !rest || !capital(ours)) return null;
    return rest.toLowerCase() === bare(script(owned)) || rest === bare(owned) ? `${ours}'s` : null;
  };
  /** One word, or one part of words joined: found, a name, or lost. */
  const one = (token) => {
    const found = find(token.toLowerCase()) ?? ofName(token);
    if (found !== null) return found;
    if ([...token].some((c) => own.has(c)) || !/^[A-Za-z]/.test(token)) { unknown.push(token); return LOST; }
    return token;
  };

  // Where a script spells what it has no word for: its signs back to our letters, numbers and stops.
  const spell = lang.spell && {
    letter: new Map(Object.entries(lang.letters).map(([ours, theirs]) => [theirs, ours])),
    digit: new Map(lang.spell.digits.map((sign, n) => [sign, String(n)])),
    mark: new Map(Object.entries(lang.spell.marks).map(([ours, theirs]) => [theirs, ours])),
    stop: new Map(Object.entries(lang.stops).map(([ours, theirs]) => [theirs, ours])),
  };
  /** A spelled token as what it spells: a stop, a number, a name or a word; null when it is none. */
  const unspell = (token) => {
    const signs = token.split(lang.spacing.letter);
    if (signs.length === 1 && spell.stop.has(token)) return { stop: spell.stop.get(token) };
    if (signs.every((sign) => spell.digit.has(sign))) return { text: signs.map((sign) => spell.digit.get(sign)).join('') };
    const [mark, ...rest] = signs;
    if (mark !== lang.spell.name && mark !== lang.spell.word) return null;
    const text = rest.map((sign) => spell.letter.get(sign) ?? spell.digit.get(sign) ?? spell.mark.get(sign) ?? '').join('');
    return { text: mark === lang.spell.name ? capitalise(text) : text, name: true };
  };

  /** What stands behind one of the MARKS: a name, a word or a number, spelled out. */
  const marked = (part, kind) => {
    const segs = part.split("'");
    const mine = segs.length > 1 && segs.at(-1).toLowerCase() === bare(script(owned));
    let text = spellBack(mine ? segs.slice(0, -1).join("'") : part);
    if (text === null) { unknown.push(part); return LOST; }
    if (kind === 'number') text = [...text].map((c) => 'abcdefghij'.indexOf(c)).join('');
    if (kind === 'name') text = capitalise(text);
    return text + (mine ? "'s" : '');
  };

  let out = '';
  let name = false;    // the last thing heard was a name, as written
  let glue = false;    // the last thing heard opens something, and takes no space after it
  let mark = null;     // the next thing heard is spelled out: which of the MARKS said so
  for (const p of pieces(source, pattern)) {
    if (p.gap !== undefined) {
      let raw = p.gap;
      mark = lang.spell ? null : Object.keys(MARKS).find((kind) => raw.endsWith(MARKS[kind])) ?? null;
      if (mark) raw = raw.slice(0, -MARKS[mark].length);
      // A join left standing where a mark parted two words.
      if (lang.joiner && !lang.spacing) raw = raw.replace(/-/g, ' ');
      let gap = lang.spell ? raw : [...raw].map((c) => stops[c] ?? c).join('');
      if (lang.spacing) gap = gap.replace(/ ?\/ ?/g, ' ');
      out += glue ? gap.replace(/^ +/, '') : gap;
      glue = false;
      continue;
    }
    const token = p.word.replace(/’/g, "'");
    if (mark) {
      // Spelled out, and perhaps joined to words that are not.
      const [first, ...others] = token.split('-');
      out += [marked(first, mark), ...others.map(one)].join(lang.joiner ? ' ' : '-');
      mark = null;
      name = false;
      continue;
    }
    // A name's possessive, where the script sets it apart from the name.
    if (lang.spacing && name && token === script(owned)) { out = `${out.trimEnd()}'s`; name = false; continue; }
    const whole = find(token.toLowerCase()) ?? ofName(token);
    if (whole !== null) { out += whole; name = false; continue; }
    const spelt = spell && [...token].every((c) => own.has(c) || c === lang.spacing.letter) ? unspell(token) : null;
    if (spelt) {
      // A stop closes up to the word before it, as ours do.
      // and what opens a quotation or a bracket closes up to the word after it.
      const opens = spelt.stop === '(' || (spelt.stop === '"' && (out.match(/"/g) || []).length % 2 === 0);
      if (opens) { out += spelt.stop; glue = true; } else if (spelt.stop) out = out.trimEnd() + spelt.stop;
      else out += spelt.text;
      name = !!spelt.name;
      continue;
    }
    const named = /^[A-Za-z]+$/.test(token);
    if (!named && token.includes('-')) {
      // Words joined: each is looked for on its own.
      const parts = token.split('-').map(one);
      out += parts.join(lang.joiner ? ' ' : '-');
      name = false;
      continue;
    }
    out += one(token);
    name = named;
  }
  // English's own habits: a capital to open a sentence, and on "I".
  out = out.replace(/(^|[.!?]\s+|\n\s*)(["'“‘(]?)(\p{Ll})/gu, (m, a, q, c) => a + q + c.toUpperCase());
  out = out.replace(/\bi\b/g, 'I');
  return { english: out.trim(), unknown };
}
