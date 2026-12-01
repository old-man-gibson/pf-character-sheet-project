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
 * some twenty-five thousand, commonest first) is hashed with the language's name
 * and the hash picks its syllables, so "sword" is the same Dwarven word in
 * every session and on every machine. The dictionary is made the first time
 * a language is used and read both ways: no two English words share a word,
 * so what was said can be found from what was heard.
 *
 * Six things make the result read as a language and not a cipher:
 *
 *   - The words said most (I, you, not, and, of ...) are set by hand per
 *     language (`words`), since half of any sentence is made of them and they
 *     are what an ear learns to recognise. A handful of flavour words sit
 *     beside them. Everything else is generated.
 *   - Endings are taken off first and put back in the language's own way
 *     (`endings`): "guard", "guards" and "guarded" share a root, there and
 *     back (tongues-english.js).
 *   - A word built on another is built on that one's word: "kindness" is
 *     the language's "kind" with its own -ness, and "unkind" the same with
 *     its un-, so words that are kin in English are heard to be kin there.
 *     Where the piece goes is the language's grammar (GRAMMARS); what it is,
 *     the language's own.
 *   - A sentence is put together the language's way, not English's: its
 *     verb last or first, an adjective after its noun, a mark on who acts,
 *     a small word to close a question. Which of these a language does is
 *     its grammar too, and `hear` takes all of it out again before it reads
 *     the words.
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
import { AFFIXES, ENDINGS, STRONG, analyse, inflect as inflectEnglish, parts, roles, shape } from './tongues-english.js';
import { KINDS, WORDS } from './tongues-words.js';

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

/* -------------------------------------------------------------- grammars */

/**
 * The grammars. There are forty languages and not forty ways to put a
 * sentence together: languages that are kin share one, and each is made on
 * the lines of a language of ours (`like`), from which it takes a handful of
 * habits and no more. A language names its grammar (`grammar`).
 *
 * So far a grammar says how a word is built on another: where each of the
 * AFFIXES of tongues-english.js goes. One goes behind the word unless it is
 * named in
 *
 *   front    before the word
 *   wrap     about it, a piece on either side
 *   within   inside it, after its first vowel
 *   twice    the word said twice over
 *   half     its first syllable said twice
 *   word     a word of the language itself joined on (`un: 'not'`), on the
 *            side the affix would have gone
 *
 * `harmony` gives every affix two forms, and a word takes the one that suits
 * its last vowel. `soften` has an affix on the front change the sound the
 * word began on. `long` makes the affixes two syllables and not one.
 *
 * What the affixes themselves are is each language's own: made from its
 * sounds as its words are (`affixes`), or a parent's with the sounds shifted.
 *
 * A grammar also says how a sentence is put together, where that is not as
 * English does it:
 *
 *   verb         'last' or 'first': where the verb of a clause goes
 *   adjective    'after': an adjective follows its noun
 *   preposition  'after': "in the forest" is "the forest in"
 *   object       'first': what is acted on opens the clause
 *   marks        what a word wears for its part in the clause: `subject` and
 *                `object`; `doer`, the subject only where something is acted
 *                on; `who`, on the verb, for whether I, you or another acts;
 *                `class`, on a noun and its adjectives, for which of the
 *                language's `classes` of things the noun falls in; `soft`,
 *                the first sound of what is acted on made soft
 *   lead         the marks go on the front of a word, not the back
 *   says         small words the language says and English does not: after
 *                the `subject` and the `object`; `question`, to close one;
 *                `seen` or `told` after a verb, for how the speaker knows;
 *                `ago` for what was long ago; `two` after a pair; `down` and
 *                `level`, for whom the speaker takes the listener to be;
 *                `notso` after a verb that is denied; and `doer`, `deed`,
 *                `thing` and `rest`, a row of them closing a sentence, one
 *                to a word
 *
 * All of it comes off again (`ungrammar`): a small word is known for what it
 * is and dropped, a mark is taken off the word, and a word that was moved
 * wears a mark that says how far, so it can be put back. Which word is the
 * verb is guessed (`roles`); a wrong guess moves the wrong word, and it goes
 * back all the same.
 */
export const GRAMMARS = {
  // Dwarven, Giant, Cyclops. "Without" and "full" are words joined on, as -lauss and -fullr were.
  norse: { like: 'Old Norse', front: 'un mis non', word: { less: 'without', ful: 'full' }, marks: 'subject object' },
  // Elven, Undercommon, Dark Folk. Everything goes behind, and bends to the word's vowels.
  finnish: { like: 'Finnish', harmony: true, adjective: 'after', marks: 'object', says: 'question' },
  // Infernal, Abyssal, Strix.
  latin: { like: 'Latin and Greek', front: 'un re dis mis non', verb: 'last', marks: 'subject object' },
  // Orc, Goblin, Gnoll. Everything behind, one after another.
  turkic: { like: 'Turkish and Mongolian', harmony: true, verb: 'last', preposition: 'after', marks: 'object' },
  // Gnome, Halfling. The nearest to English.
  dutch: { like: 'Dutch', front: 'un re dis mis non' },
  // Sylvan, Aklo, Druidic. What goes on the front softens what follows it.
  celtic: { like: 'Welsh and Irish', front: 'un re dis mis non', soften: true, verb: 'first', marks: 'soft' },
  // Treant, Vegepygmy. Long pieces, all behind.
  inuit: { like: 'Inuktitut', long: true, preposition: 'after', marks: 'who' },
  // Aquan. A thing more so is the thing said again.
  hawaiian: {
    like: 'Hawaiian', front: 'un re dis mis non er', twice: 'most', half: 'more',
    verb: 'first', adjective: 'after', says: 'question',
  },
  // Auran. No affixes at all: a word is built by joining another word to it.
  mandarin: {
    like: 'Mandarin',
    front: 'un re dis mis non more most able less',
    word: {
      un: 'not', non: 'no', re: 'again', dis: 'off', mis: 'wrong', more: 'more', most: 'most', able: 'can',
      less: 'without', ness: 'state', ful: 'full', er: 'person', ly: 'way',
    },
    says: 'question',
  },
  // Ignan. Everything on the front.
  swahili: { like: 'Swahili', front: AFFIXES.join(' '), adjective: 'after', marks: 'class', classes: 4, lead: true },
  // Terran. Behind, but for the two that make a noun, as nam- and nu- did.
  sumerian: { like: 'Sumerian', front: 'ness er', verb: 'last', preposition: 'after', marks: 'doer' },
  // Celestial, Sphinx, Necril. What makes a noun or an adjective of a word goes about it.
  semitic: {
    like: "Arabic, Ge'ez and Egyptian", front: 'un re dis mis non', wrap: 'ness er able',
    verb: 'first', adjective: 'after',
  },
  // Draconic. The same bones, and nothing said shortly.
  draconic: {
    like: 'classical Arabic', front: 'un re dis mis non', wrap: 'ness er able ful less', long: true,
    verb: 'first', adjective: 'after', says: 'seen told ago two down level',
  },
  // Tengu, Samsaran.
  japanese: {
    like: 'Japanese and Korean', front: 'un non',
    verb: 'last', preposition: 'after', says: 'subject object question',
  },
  // Nagaji, Vishkanya, Vanaran.
  indic: {
    like: 'Sanskrit and Hindi', front: 'un re dis mis non',
    verb: 'last', preposition: 'after', marks: 'class', classes: 2,
  },
  // Sasquatch, Rougarou, Catfolk, Boggard, Grippli.
  salish: { like: 'Salish', front: 'er', twice: 'most', half: 'more', verb: 'first', marks: 'who' },
  // Aboleth. A stack on the front; only what names the doer or the state trails behind.
  navajo: {
    like: 'Navajo', front: 'un re dis mis non ful less able more most ly',
    verb: 'last', marks: 'who', lead: true, says: 'notso',
  },
  // D'ziriak. Like nothing of ours: a word is opened and the piece put inside, what is acted on
  // comes first, and what each word was doing is said only when the sentence is over.
  hive: { like: 'nothing of ours', within: AFFIXES.join(' '), object: 'first', says: 'doer deed thing rest' },
};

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
 *   endings    plural/-s, past, -ing and possessive: a prefix, a suffix as
 *              [after a consonant, after a vowel], or a piece put `within`
 *              the word, after its first vowel
 *   words      the words set by hand, each its own; an empty one is not said
 *              at all, and so does not come back
 *   grammar    which of the GRAMMARS it follows
 *   rigid      how set in its ways the people who speak it are, 0 to 4 (2 if
 *              not given). A stiff old language (4) keeps every old odd form
 *              of its commonest words, says every mark the grammar asks, and
 *              lets no sound give way to the next; a loose one (0) has worn
 *              the odd forms smooth, drops a mark as often as not, and runs
 *              its sounds together
 *   spread     how far apart its speakers live for how easily they meet, 0
 *              to 3 (1 if not given). Past 1 there is more than one way to
 *              end a word or build one, and a word takes whichever it fell to
 *   loans      what it has other people's words for, each kind of thing (see
 *              DOMAINS) to the language it had them from. A borrowed word is
 *              the lender's, said with the borrower's own sounds
 *   says       small words it says beside its grammar's (see GRAMMARS): `up`
 *              and `down`, for speaking to one's better or one's lesser
 *   affixes    affixes set by hand in place of the ones made for it, each as
 *              it is written in `shaped`
 *   letters    our spelling to the script's, longest match first. A key in
 *              capitals is no sound of ours: a sign only `spelling` writes
 *   spelling   the script's habits, each `[what is said, what is written]`,
 *              taken in order before the letters are: a sound that goes
 *              unwritten, two that share a sign, a sign that is not said. A
 *              word in the script is then not its sounds one by one, as no
 *              real writing is, and it is read back whole from the
 *              dictionary all the same
 *   closers    signs that are not said, one of which closes every word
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
 * Two kinds of script are not written a sign to a sound at all. An `abugida`
 * writes a consonant with its vowel as a mark upon it, and a consonant alone
 * with a mark that takes its vowel away; `hangul` builds one block out of a
 * whole syllable. Each has its own writer, in `prepare`. `rtl` is a script
 * that runs right to left: the text is the same, and whatever shows it turns
 * it round.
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
    grammar: 'norse',
    rigid: 3,
    spread: 1,
    loans: { forest: 'elven', magic: 'elven' },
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
    // As runes were cut: a letter said twice is cut once, an n before a k not at all,
    // and two sounds that run together are bound into one rune.
    spelling: [['(.)\\1', '$1'], ['n(?=k)', '']],
    letters: {
      a: 'ᚨ', b: 'ᛒ', d: 'ᛞ', e: 'ᛖ', f: 'ᚠ', g: 'ᚷ', h: 'ᚺ', i: 'ᛁ', j: 'ᛃ', k: 'ᚲ',
      l: 'ᛚ', m: 'ᛗ', n: 'ᚾ', o: 'ᛟ', p: 'ᛈ', r: 'ᚱ', s: 'ᛊ', t: 'ᛏ', u: 'ᚢ', w: 'ᚹ',
      z: 'ᛉ', th: 'ᚦ', ng: 'ᛜ',
      ai: 'ᛠ', kr: 'ᚫ', gr: 'ᚸ', dr: 'ᛤ', br: 'ᚮ', sk: 'ᚯ', rk: 'ᚰ', rn: 'ᚬ', rd: 'ᛧ', nd: 'ᚭ', zd: 'ᚼ', rg: 'ᚶ',
    },
    latin: { c: 'ᚳ', q: 'ᛢ', v: 'ᚡ', x: 'ᛪ', y: 'ᚤ' },
    stops: { '.': '᛬', ',': '᛫' },
  },

  elven: {
    id: 'elven',
    name: 'Elven',
    aliases: ['elvish'],
    script: 'Georgian',
    grammar: 'finnish',
    rigid: 3,
    spread: 2,
    loans: { craft: 'dwarven' },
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
    // Two vowels that are said as one are written as one, in letters kept for nothing else.
    letters: {
      a: 'ა', b: 'ბ', g: 'გ', d: 'დ', e: 'ე', v: 'ვ', z: 'ზ', i: 'ი', k: 'კ', l: 'ლ',
      m: 'მ', n: 'ნ', o: 'ო', p: 'პ', r: 'რ', s: 'ს', t: 'ტ', u: 'უ', f: 'ფ', h: 'ჰ',
      th: 'თ', sh: 'შ', ch: 'ჩ',
      ae: 'ჱ', ia: 'ჴ', ea: 'ჵ', ie: 'ჷ', ai: 'ჸ', io: 'ჹ',
    },
    latin: { c: 'ც', j: 'ჯ', q: 'ყ', w: 'ჳ', x: 'ხ', y: 'ჲ' },
    stops: {},
  },

  infernal: {
    id: 'infernal',
    name: 'Infernal',
    aliases: [],
    script: 'Glagolitic',
    grammar: 'latin',
    rigid: 3,
    spread: 1,
    loans: { grace: 'celestial' },
    says: 'up down',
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
    // An old book hand. A vowel and the n after it are one sign where no vowel follows,
    // and a word that ends on a consonant is closed with a sign nobody says.
    spelling: [['en(?![aeiou])', 'E'], ['on(?![aeiou])', 'O'], ['([^aeiouEO])$', '$1Y']],
    letters: {
      a: 'ⰰ', b: 'ⰱ', v: 'ⰲ', g: 'ⰳ', d: 'ⰴ', e: 'ⰵ', z: 'ⰸ', i: 'ⰻ', k: 'ⰽ', l: 'ⰾ',
      m: 'ⰿ', n: 'ⱀ', o: 'ⱁ', p: 'ⱂ', r: 'ⱃ', s: 'ⱄ', t: 'ⱅ', u: 'ⱆ', f: 'ⱇ', x: 'ⱈ',
      zh: 'ⰶ', dz: 'ⰷ', ts: 'ⱌ', ch: 'ⱍ', sh: 'ⱎ', sht: 'ⱋ',
      ia: 'ⱑ', E: 'ⱔ', O: 'ⱘ', Y: 'ⱐ',
    },
    latin: { c: 'ⱌ', h: 'ⱍ', j: 'ⰼ', q: 'ⱊ', w: 'ⱉ', y: 'ⱏ' },
    stops: {},
  },

  abyssal: {
    id: 'abyssal',
    name: 'Abyssal',
    aliases: [],
    script: 'Glagolitic',
    grammar: 'latin',
    rigid: 0,
    spread: 3,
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
    // Infernal's spelling where the sound has moved since, and none of its care: no closing sign.
    spelling: [['cht', 'sht'], ['ch', 'sh'], ['on(?![aeiou])', 'O']],
    letters: {
      a: 'ⰰ', b: 'ⰱ', v: 'ⰲ', g: 'ⰳ', d: 'ⰴ', e: 'ⰵ', z: 'ⰸ', i: 'ⰻ', k: 'ⰽ', l: 'ⰾ',
      m: 'ⰿ', n: 'ⱀ', o: 'ⱁ', p: 'ⱂ', r: 'ⱃ', s: 'ⱄ', t: 'ⱅ', u: 'ⱆ', f: 'ⱇ', x: 'ⱈ',
      zh: 'ⰶ', dz: 'ⰷ', ts: 'ⱌ', ch: 'ⱍ', sh: 'ⱎ', sht: 'ⱋ',
      O: 'ⱘ',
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
    grammar: 'finnish',
    rigid: 1,
    spread: 1,
    loans: { trade: 'halfling' },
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
    // Spelled as Elven was said before it went under: the letters stayed when the sounds moved.
    spelling: [['ssh', 'ss'], ['sh', 's'], ['z', 'th'], ['au', 'ae'], ['ua', 'ea'], ['ui', 'ie'], ['oi', 'ai'], ['uo', 'io']],
    letters: {
      a: 'Ⴀ', b: 'Ⴁ', g: 'Ⴂ', d: 'Ⴃ', e: 'Ⴄ', v: 'Ⴅ', z: 'Ⴆ', i: 'Ⴈ', k: 'Ⴉ', l: 'Ⴊ',
      m: 'Ⴋ', n: 'Ⴌ', o: 'Ⴍ', p: 'Ⴎ', r: 'Ⴐ', s: 'Ⴑ', t: 'Ⴒ', u: 'Ⴓ', f: 'Ⴔ', h: 'Ⴠ',
      th: 'Ⴇ', sh: 'Ⴘ', ch: 'Ⴙ',
      ae: 'Ⴡ', ia: 'Ⴤ', ea: 'Ⴥ', ie: 'Ⴧ', ai: 'Ⴭ',
    },
    latin: { c: 'Ⴚ', j: 'Ⴟ', q: 'Ⴗ', w: 'Ⴣ', x: 'Ⴞ', y: 'Ⴢ' },
    stops: {},
  },

  orc: {
    id: 'orc',
    name: 'Orc',
    aliases: ['orcish'],
    script: 'Old Italic',
    grammar: 'turkic',
    rigid: 1,
    spread: 3,
    loans: { law: 'infernal', learning: 'elven' },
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
    // Three letters for one sound, by the vowel that follows: one that says its own u,
    // and stands before o as well; before i the one that is also g; and the plain one
    // otherwise. Nothing is written twice.
    spelling: [['(.)\\1', '$1'], ['ku', 'q'], ['k(?=o)', 'q'], ['k(?=[ie])', 'g']],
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
    script: 'Pictures',
    grammar: 'turkic',
    rigid: 0,
    spread: 2,
    loans: { craft: 'dwarven', learning: 'elven' },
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
    // Goblins do not write. They draw: stars, moons, crowns, pointing hands.
    letters: {
      a: '★', e: '☼', i: '☽', o: '☾', u: '☉', k: '☇', ch: '☈', ts: '☙', t: '☚', p: '☛',
      s: '☞', sh: '☟', kh: '☥', r: '☩', m: '☬', n: '☻', l: '♔', h: '♕', g: '♖', d: '♗',
      b: '♘', z: '♚', th: '♜', f: '♞', v: '♡', x: '♤', q: '♧',
    },
    latin: { c: '♪', j: '♫', w: '⚐', y: '⚑' },
    stops: {},
  },

  halfling: {
    id: 'halfling',
    name: 'Halfling',
    aliases: [],
    script: 'Shavian',
    grammar: 'dutch',
    rigid: 1,
    spread: 1,
    loans: { war: 'dwarven', magic: 'elven' },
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
    grammar: 'dutch',
    rigid: 1,
    spread: 1,
    loans: { war: 'dwarven', law: 'infernal' },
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
    grammar: 'celtic',
    rigid: 2,
    spread: 2,
    loans: { craft: 'dwarven', trade: 'halfling' },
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
    // Its u is written with two letters, and its ti with one.
    spelling: [['u', 'ou']],
    letters: {
      a: 'ⲁ', b: 'ⲃ', g: 'ⲅ', d: 'ⲇ', e: 'ⲉ', z: 'ⲍ', th: 'ⲑ', i: 'ⲓ', k: 'ⲕ', l: 'ⲗ',
      m: 'ⲙ', n: 'ⲛ', o: 'ⲟ', p: 'ⲡ', r: 'ⲣ', s: 'ⲥ', t: 'ⲧ', u: 'ⲩ', f: 'ϥ', sh: 'ϣ',
      h: 'ϩ', w: 'ⲱ', y: 'ⲏ', kh: 'ϧ',
      ti: 'ϯ',
    },
    latin: { c: 'ϭ', j: 'ϫ', q: 'ⲭ', v: 'ⲫ', x: 'ⲝ' },
    stops: {},
  },

  aklo: {
    id: 'aklo',
    name: 'Aklo',
    aliases: [],
    script: 'Gothic',
    grammar: 'celtic',
    rigid: 4,
    spread: 0,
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
    // A vowel caught in the throat and said again is one sign, and so is ug.
    spelling: [["a'a", 'e'], ["u'u", 'i'], ['ug', 'w']],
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
    grammar: 'semitic',
    rigid: 4,
    spread: 0,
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
    // As the tombs have it: inside a word a, e and o go unwritten, and every word is
    // closed by a picture that is not said.
    spelling: [['(?<=[^aeiou])[aeo](?=[^aeiou])', '']],
    closers: '𓀀𓂻𓏛𓈉',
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
    grammar: 'celtic',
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
    grammar: 'japanese',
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
    script: 'Dots',
    grammar: 'hive',
    initials: set('z z tz ts k ch kz tk dz r zr t k z _'),
    onsets: set('z k t ts ch r dz z k'),
    clusters: set('kz tk zr tz kt'),
    nuclei: set('i i i i a u ii'),
    codas: set('k z t r ch'),
    open: 0.35,
    finals: set('k k z z t r ch zz kt rr ts'),
    syllables: [1, 3, 0],
    endings: {
      // More than one is said inside the word, not after it.
      s: { within: 'iz' },
      past: { suffix: ['ik', 'k'] },
      prog: { suffix: ['irr', 'rr'] },
      poss: { suffix: ['it', 't'] },
    },
    words: {
      the: '', a: '', an: '',
      light: 'ziik', dark: 'krizz', hive: 'tzikkar', rune: 'kirriz', friend: 'chitik', hello: 'zirrik',
    },
    // Not written at all, properly: flashed, in patterns of light. These are the patterns.
    letters: {
      a: '⡃', i: '⡇', u: '⡋', k: '⡎', g: '⡒', x: '⡕', ch: '⡘', j: '⡛', t: '⡞', d: '⡣',
      th: '⡦', p: '⡩', b: '⡬', f: '⡰', n: '⡳', m: '⡶', y: '⡺', v: '⢅', r: '⢉', l: '⢌',
      s: '⢏', z: '⢓', sh: '⢖', h: '⢙',
    },
    latin: { c: '⢜', e: '⢡', o: '⢤', q: '⢧', w: '⢪' },
    stops: {},
  },

  treant: {
    id: 'treant',
    name: 'Treant',
    aliases: [],
    script: 'Old Permic',
    grammar: 'inuit',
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
    grammar: 'inuit',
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

  aquan: {
    id: 'aquan',
    name: 'Aquan',
    aliases: [],
    script: 'Sinhala',
    grammar: 'hawaiian',
    // Water: nothing hard in it, and hardly a syllable closed.
    initials: set('l w m n sh l w m _ _'),
    onsets: set('l w m n sh l w'),
    clusters: set('l w m'),
    nuclei: set('u u o o a ua uo oa i e'),
    codas: set('l n m'),
    open: 0.85,
    finals: set('_ _ _ l n m sh'),
    syllables: [2, 4, 1],
    endings: {
      s: { suffix: ['u', 'lu'] },
      past: { suffix: ['om', 'mo'] },
      prog: { suffix: ['ala', 'la'] },
      poss: { suffix: ['ue', 'we'] },
    },
    words: {
      water: 'ualo', sea: 'moalu', wave: 'walua', rain: 'shulo', hello: 'olua',
    },
    abugida: {
      consonants: {
        k: 'ක', g: 'ග', ch: 'ච', j: 'ජ', t: 'ත', d: 'ද', n: 'න', p: 'ප', b: 'බ', m: 'ම',
        y: 'ය', r: 'ර', l: 'ල', w: 'ව', sh: 'ශ', s: 'ස', h: 'හ', f: 'ෆ',
      },
      vowels: { a: ['අ', ''], i: ['ඉ', 'ි'], u: ['උ', 'ු'], e: ['එ', 'ෙ'], o: ['ඔ', 'ො'] },
      virama: '්',
    },
    letters: {},
    latin: { c: 'ඛ', q: 'ඝ', v: 'ඡ', x: 'ඣ', z: 'ථ' },
    stops: {},
  },

  auran: {
    id: 'auran',
    name: 'Auran',
    aliases: [],
    script: 'Ol Chiki',
    grammar: 'mandarin',
    // Air: breath and hiss, said mostly on the way out.
    initials: set('h s f th wh sh h s f _ _'),
    onsets: set('h s f th l r sh'),
    clusters: set('sh th'),
    nuclei: set('a a e e i ee aa ia'),
    codas: set('s f th h l'),
    open: 0.75,
    finals: set('_ _ s f th h l'),
    syllables: [1, 3, 0],
    endings: {
      s: { suffix: ['es', 's'] },
      past: { suffix: ['ah', 'h'] },
      prog: { suffix: ['if', 'f'] },
      poss: { suffix: ['ith', 'th'] },
    },
    words: {
      wind: 'haaleth', sky: 'sifaa', storm: 'thashir', breath: 'haf', hello: 'eesha',
    },
    letters: {
      a: 'ᱟ', e: 'ᱮ', i: 'ᱤ', o: 'ᱳ', u: 'ᱩ', t: 'ᱛ', g: 'ᱜ', ng: 'ᱝ', l: 'ᱞ', k: 'ᱠ',
      j: 'ᱡ', m: 'ᱢ', w: 'ᱣ', s: 'ᱥ', h: 'ᱦ', r: 'ᱨ', d: 'ᱫ', y: 'ᱭ', p: 'ᱯ', n: 'ᱱ',
      b: 'ᱵ', v: 'ᱶ', f: 'ᱷ', c: 'ᱪ', th: 'ᱴ', sh: 'ᱧ',
    },
    latin: { q: 'ᱰ', x: 'ᱬ', z: 'ᱲ' },
    stops: {},
  },

  ignan: {
    id: 'ignan',
    name: 'Ignan',
    aliases: [],
    script: 'Carian',
    grammar: 'swahili',
    // Fire: short, sharp and crackling, every word spat.
    initials: set('k t s ts kr tr sk z ch p k t'),
    onsets: set('k t s ts z ch r p'),
    clusters: set('kr tr sk st'),
    nuclei: set('a a i i e ai ia'),
    codas: set('k t s r ch'),
    open: 0.4,
    finals: set('k t s r ch sk ts x'),
    syllables: [1, 3, 0],
    endings: {
      s: { suffix: ['ik', 'k'] },
      past: { suffix: ['at', 't'] },
      prog: { suffix: ['is', 's'] },
      poss: { suffix: ['ar', 'r'] },
    },
    words: {
      fire: 'kazir', flame: 'tsik', ash: 'sket', burn: 'krat', hello: 'tsaki',
    },
    letters: {
      a: '𐊠', b: '𐊩', d: '𐊢', e: '𐊺', g: '𐋀', i: '𐊹', k: '𐊼', l: '𐊣', m: '𐊪', n: '𐊵',
      o: '𐊫', p: '𐊷', q: '𐊨', r: '𐊥', s: '𐊰', t: '𐊭', u: '𐊲', x: '𐊴', sh: '𐊮', ts: '𐋇',
      ch: '𐊱', z: '𐊸',
    },
    latin: { c: '𐋆', f: '𐊦', h: '𐊾', j: '𐋄', v: '𐋊', w: '𐋉', y: '𐋂' },
    stops: {},
  },

  terran: {
    id: 'terran',
    name: 'Terran',
    aliases: [],
    script: 'Cuneiform',
    grammar: 'sumerian',
    // Earth: slow and heavy, one whole syllable set down after another.
    morae: set('ba bi bu da di du ga gi gu ka ki ku la li lu ma me mi mu na ne ni nu ra ri ru sa si su ta te ti tu za zi zu ha hi hu pa pi sha she shu gu du ru mu ga da ba ku zu'),
    initials: [],
    onsets: [],
    clusters: [],
    nuclei: [],
    codas: set('_'),
    open: 1,
    finals: set('_'),
    syllables: [2, 4, 0],
    endings: {
      s: { suffix: ['ma', 'ma'] },
      past: { suffix: ['du', 'du'] },
      prog: { suffix: ['ka', 'ka'] },
      poss: { suffix: ['nu', 'nu'] },
    },
    words: {
      the: '', a: '', an: '', stone: 'gudu', earth: 'duruma', mountain: 'kuraga', gem: 'zagi',
      hello: 'baduga',
    },
    letters: {
      a: '𒀀', e: '𒂊', i: '𒄿', u: '𒌋', ba: '𒁀', bi: '𒁉', bu: '𒁍', da: '𒁕', di: '𒁲', du: '𒁺',
      ga: '𒂵', gi: '𒄀', gu: '𒄖', ka: '𒅗', ki: '𒆠', ku: '𒆪', la: '𒆷', li: '𒇷', lu: '𒇻', ma: '𒈠',
      me: '𒈨', mi: '𒈪', mu: '𒈬', na: '𒈾', ne: '𒉈', ni: '𒉌', nu: '𒉡', ra: '𒊏', ri: '𒊑', ru: '𒊒',
      sa: '𒊓', si: '𒋛', su: '𒋢', ta: '𒋫', te: '𒋼', ti: '𒋾', tu: '𒌅', za: '𒍝', zi: '𒍣', zu: '𒍪',
      ha: '𒄩', hi: '𒄭', hu: '𒄷', pa: '𒉺', pi: '𒉿', sha: '𒊭', she: '𒊺', shu: '𒋗',
    },
    latin: {
      b: '𒁀', c: '𒁕', d: '𒂵', f: '𒅗', g: '𒆷', h: '𒈠', j: '𒈾', k: '𒊏', l: '𒊓', m: '𒋫',
      n: '𒍝', o: '𒄩', p: '𒉺', q: '𒁉', r: '𒁍', s: '𒁲', t: '𒁺', v: '𒄀', w: '𒆠', x: '𒇷',
      y: '𒈪', z: '𒉌',
    },
    stops: {},
  },

  celestial: {
    id: 'celestial',
    name: 'Celestial',
    aliases: [],
    script: 'Ethiopic',
    grammar: 'semitic',
    rigid: 3,
    spread: 1,
    loans: { vice: 'infernal' },
    says: 'up down',
    // Bright and sonorous. Written a syllable to a sign, a closing consonant with a sign of its own.
    initials: set('l r m n v th s h z sh _ _'),
    onsets: set('l r m n v th s z'),
    clusters: set('l r'),
    nuclei: set('a a e i o u ae io ia'),
    codas: set('l n r m s th'),
    open: 0.6,
    finals: set('l l n r m s th _ _'),
    syllables: [2, 3, 0],
    endings: {
      s: { suffix: ['im', 'm'] },
      past: { suffix: ['eth', 'th'] },
      prog: { suffix: ['iel', 'el'] },
      poss: { suffix: ['ar', 'r'] },
    },
    words: {
      light: 'auriel', heaven: 'shamael', angel: 'seraval', holy: 'halimar', good: 'tovael',
      hello: 'avael',
    },
    letters: {
      la: 'ላ', le: 'ሌ', li: 'ሊ', lo: 'ሎ', lu: 'ሉ', l: 'ል', ra: 'ራ', re: 'ሬ', ri: 'ሪ', ro: 'ሮ',
      ru: 'ሩ', r: 'ር', ma: 'ማ', me: 'ሜ', mi: 'ሚ', mo: 'ሞ', mu: 'ሙ', m: 'ም', na: 'ና', ne: 'ኔ',
      ni: 'ኒ', no: 'ኖ', nu: 'ኑ', n: 'ን', va: 'ቫ', ve: 'ቬ', vi: 'ቪ', vo: 'ቮ', vu: 'ቩ', v: 'ቭ',
      tha: 'ጣ', the: 'ጤ', thi: 'ጢ', tho: 'ጦ', thu: 'ጡ', th: 'ጥ', sa: 'ሳ', se: 'ሴ', si: 'ሲ', so: 'ሶ',
      su: 'ሱ', s: 'ስ', ha: 'ሃ', he: 'ሄ', hi: 'ሂ', ho: 'ሆ', hu: 'ሁ', h: 'ህ', za: 'ዛ', ze: 'ዜ',
      zi: 'ዚ', zo: 'ዞ', zu: 'ዙ', z: 'ዝ', sha: 'ሻ', she: 'ሼ', shi: 'ሺ', sho: 'ሾ', shu: 'ሹ', sh: 'ሽ',
      ka: 'ካ', ke: 'ኬ', ki: 'ኪ', ko: 'ኮ', ku: 'ኩ', k: 'ክ', ta: 'ታ', te: 'ቴ', ti: 'ቲ', to: 'ቶ',
      tu: 'ቱ', t: 'ት', da: 'ዳ', de: 'ዴ', di: 'ዲ', do: 'ዶ', du: 'ዱ', d: 'ድ', ba: 'ባ', be: 'ቤ',
      bi: 'ቢ', bo: 'ቦ', bu: 'ቡ', b: 'ብ', ga: 'ጋ', ge: 'ጌ', gi: 'ጊ', go: 'ጎ', gu: 'ጉ', g: 'ግ',
      fa: 'ፋ', fe: 'ፌ', fi: 'ፊ', fo: 'ፎ', fu: 'ፉ', f: 'ፍ', pa: 'ፓ', pe: 'ፔ', pi: 'ፒ', po: 'ፖ',
      pu: 'ፑ', p: 'ፕ', ya: 'ያ', ye: 'ዬ', yi: 'ዪ', yo: 'ዮ', yu: 'ዩ', y: 'ይ', wa: 'ዋ', we: 'ዌ',
      wi: 'ዊ', wo: 'ዎ', wu: 'ዉ', w: 'ው', qa: 'ቃ', qe: 'ቄ', qi: 'ቂ', qo: 'ቆ', qu: 'ቁ', q: 'ቅ',
      a: 'ኣ', e: 'ኤ', i: 'ኢ', o: 'ኦ', u: 'ኡ',
    },
    latin: { c: 'ቸ', j: 'ጀ', x: 'ኀ' },
    stops: {},
  },

  draconic: {
    id: 'draconic',
    name: 'Draconic',
    aliases: [],
    script: 'Old South Arabian',
    grammar: 'draconic',
    rigid: 4,
    spread: 0,
    // Hard and hissing, with a rasp at the back of the throat.
    initials: set('th x k s v d r z sh kr dr vr th x'),
    onsets: set('th x k s v d r z sh l'),
    clusters: set('kr dr vr thr ss'),
    nuclei: set('a a e i o u ua ei'),
    codas: set('x s th r k l n'),
    open: 0.45,
    finals: set('x x s th r k l n sh ss'),
    syllables: [1, 3, 0],
    endings: {
      s: { suffix: ['i', 'thi'] },
      past: { suffix: ['ax', 'x'] },
      prog: { suffix: ['ir', 'r'] },
      poss: { suffix: ['ul', 'l'] },
    },
    words: {
      the: '', a: '', an: '', dragon: 'darthuax', gold: 'aurux', fire: 'sheku', treasure: 'kethrax',
      wing: 'vulsir', hello: 'axun',
    },
    // Carved, not written: its letters were made for stone. They run right to left.
    rtl: true,
    // Consonants, and little else. Inside a word a, e and o go unwritten; ua and ei are
    // written by the half-vowel in them.
    spelling: [['ua', 'u'], ['ei', 'i'], ['(?<=[^aeiou])[aeo](?=[^aeiou])', '']],
    letters: {
      a: '𐩱', e: '𐩲', i: '𐩺', o: '𐩶', u: '𐩥', b: '𐩨', g: '𐩴', d: '𐩵', h: '𐩠', k: '𐩫',
      l: '𐩡', m: '𐩣', n: '𐩬', q: '𐩤', r: '𐩧', s: '𐩯', sh: '𐩦', t: '𐩩', th: '𐩻', x: '𐩭',
      z: '𐩸', f: '𐩰', v: '𐩹',
    },
    latin: { c: '𐩪', j: '𐩳', p: '𐩮', w: '𐩷', y: '𐩼' },
    stops: {},
  },

  giant: {
    id: 'giant',
    name: 'Giant',
    aliases: [],
    script: 'Younger Runes',
    grammar: 'norse',
    rigid: 1,
    spread: 3,
    loans: { craft: 'dwarven', learning: 'elven' },
    // Few sounds, all of them big. Its runes are cousins of the Dwarven ones, and no two are shared.
    initials: set('g gr th thr k b d h m r st _'),
    onsets: set('g th k b d m r l n'),
    clusters: set('gr thr st dr'),
    nuclei: set('o o u u a a i'),
    codas: set('m r n l g k'),
    open: 0.3,
    finals: set('m r n l g k rg lf nd th mm'),
    syllables: [1, 2, 0],
    endings: {
      s: { suffix: ['ur', 'r'] },
      past: { suffix: ['od', 'd'] },
      prog: { suffix: ['ung', 'ng'] },
      poss: { suffix: ['an', 'n'] },
    },
    words: {
      the: '', a: '', an: '', stone: 'grom', big: 'thrum', small: 'bik', crush: 'krond',
      mountain: 'hulg', hello: 'hodr',
    },
    // Sixteen runes for all of it: one for g and k, one for d and t, one for b and p,
    // nothing cut twice, and no n before a stop.
    spelling: [['(.)\\1', '$1'], ['n(?=[kgdt])', ''], ['g', 'k'], ['d', 't'], ['b', 'p']],
    letters: {
      a: 'ᚪ', b: 'ᛓ', d: 'ᛑ', e: 'ᛂ', g: 'ᚵ', h: 'ᚻ', i: 'ᛇ', k: 'ᚴ', l: 'ᛛ', m: 'ᛘ',
      n: 'ᚿ', o: 'ᚩ', p: 'ᛔ', r: 'ᛦ', s: 'ᛋ', t: 'ᛐ', u: 'ᚣ', th: 'ᚧ', z: 'ᛎ', w: 'ᚥ',
      f: 'ᛥ', ng: 'ᛝ',
    },
    latin: { c: 'ᛍ', j: 'ᛄ', q: 'ᛩ', v: 'ᛕ', x: 'ᛣ', y: 'ᛨ' },
    stops: {},
  },

  cyclops: {
    id: 'cyclops',
    name: 'Cyclops',
    aliases: [],
    script: 'Linear A',
    grammar: 'norse',
    // Giant as it was when it had an empire: the vowels still long, the stops not yet worn soft.
    from: [{
      language: 'giant',
      share: 100,
      shifts: { th: 'th', st: 'st', o: 'au', u: 'ou', i: 'ei', k: 'q', b: 'p' },
    }],
    initials: set('g gr th thr q p d h m r st _'),
    onsets: set('g th q p d m r l n'),
    clusters: set('gr thr st dr'),
    nuclei: set('au au ou ou a a ei'),
    codas: set('m r n l g q'),
    open: 0.3,
    finals: set('m r n l g q s th'),
    syllables: [1, 3, 0],
    endings: {
      s: { suffix: ['oi', 'i'] },
      past: { suffix: ['os', 's'] },
      prog: { suffix: ['on', 'n'] },
      poss: { suffix: ['ou', 'u'] },
    },
    words: {},
    letters: {
      a: '𐘀', e: '𐘁', i: '𐘂', o: '𐘃', u: '𐘄', g: '𐘅', th: '𐘆', q: '𐘇', p: '𐘈', d: '𐘉',
      h: '𐘊', m: '𐘋', r: '𐘌', st: '𐘍', l: '𐘎', n: '𐘏', s: '𐘐', t: '𐘑', au: '𐘒', ou: '𐘓',
      ei: '𐘔', gr: '𐘕', thr: '𐘖', dr: '𐘗', f: '𐘘', ng: '𐘙', k: '𐘚', b: '𐘛', z: '𐘜', w: '𐘝',
    },
    latin: { c: '𐘞', j: '𐘟', v: '𐘠', x: '𐘡', y: '𐘢' },
    stops: {},
  },

  gnoll: {
    id: 'gnoll',
    name: 'Gnoll',
    aliases: [],
    script: 'Lycian',
    grammar: 'turkic',
    rigid: 1,
    spread: 3,
    loans: { craft: 'orc', law: 'infernal' },
    // Yips, snarls and something too like laughing.
    initials: set('y g gn h hr r k n sn y h'),
    onsets: set('y g r k n h'),
    clusters: set('gn hr sn kr'),
    nuclei: set('i i ee a e ie ii'),
    codas: set('k r p n g'),
    open: 0.45,
    finals: set('k k r p n g rr'),
    syllables: [1, 2, 0],
    endings: {
      s: { suffix: ['ik', 'k'] },
      past: { suffix: ['ar', 'r'] },
      prog: { suffix: ['ee', 'hee'] },
      poss: { suffix: ['in', 'n'] },
    },
    words: {
      the: '', a: '', an: '', meat: 'gnarr', pack: 'yeekin', hunt: 'hrek', laugh: 'heehee',
      slave: 'snik', hello: 'yip',
    },
    letters: {
      a: '𐊀', e: '𐊁', b: '𐊂', g: '𐊄', d: '𐊅', i: '𐊆', w: '𐊇', z: '𐊈', th: '𐊉', y: '𐊊',
      k: '𐊋', q: '𐊌', l: '𐊍', m: '𐊎', n: '𐊏', u: '𐊒', p: '𐊓', r: '𐊕', s: '𐊖', t: '𐊗',
      h: '𐊛', x: '𐊜',
    },
    latin: { c: '𐊃', f: '𐊔', j: '𐊐', o: '𐊑', v: '𐊘' },
    stops: {},
  },

  aboleth: {
    id: 'aboleth',
    name: 'Aboleth',
    aliases: [],
    script: 'Orbs',
    grammar: 'navajo',
    rigid: 4,
    spread: 0,
    // Older than speech, and not made for a mouth. Written in rings and discs: whole, halved,
    // quartered, crossed. They are shapes any device can draw, which its first script was not.
    morae: set('bu bo ba boo buu bao gu go ga goo guu gao lu lo la loo luu lao mu mo ma moo muu mao nu no na noo nuu nao phu pho pha phoo phuu phao thu tho tha thoo thuu thao khu kho kha khoo khuu khao glu glo gla gloo gluu glao blu blo bla bloo bluu blao u o a oo uu ao glu blu gloo bloo uu oo'),
    initials: [],
    onsets: [],
    clusters: [],
    nuclei: [],
    codas: set('_'),
    open: 1,
    finals: set('_'),
    syllables: [2, 4, 0],
    endings: {
      s: { suffix: ['mu', 'mu'] },
      past: { suffix: ['gla', 'gla'] },
      prog: { suffix: ['thoo', 'thoo'] },
      poss: { suffix: ['bo', 'bo'] },
    },
    words: {
      the: '', a: '', an: '', mind: 'gloothu', slave: 'bubla', master: 'khoomu', deep: 'thuulo',
      slime: 'glubloo', hello: 'uuglo',
    },
    letters: {
      a: '○', o: '●', u: '◐', oo: '◑', uu: '◒', b: '◓', g: '◔', l: '◕', m: '◖', n: '◗',
      ph: '◌', th: '◍', kh: '◎', p: '◉', t: '◴', k: '◵', h: '◶',
    },
    latin: {
      c: '◷', d: '◠', e: '◡', f: '◚', i: '◛', j: '◘', q: '◙', r: '⊕', s: '⊖', v: '⊗',
      w: '⊘', x: '⊙', y: '⊚', z: '⊛',
    },
    stops: {},
  },

  boggard: {
    id: 'boggard',
    name: 'Boggard',
    aliases: [],
    script: 'Elbasan',
    grammar: 'salish',
    // A croak for every word, from somewhere low in the throat.
    initials: set('g gr b bl gl r k d g b _'),
    onsets: set('g b r k d l m'),
    clusters: set('gr bl gl br'),
    nuclei: set('u u o o a uo'),
    codas: set('b g p k m'),
    open: 0.3,
    finals: set('b b g p k rb rg m p'),
    syllables: [1, 2, 0],
    endings: {
      s: { suffix: ['ub', 'b'] },
      past: { suffix: ['og', 'g'] },
      prog: { suffix: ['up', 'p'] },
      poss: { suffix: ['um', 'm'] },
    },
    words: {
      the: '', a: '', an: '', swamp: 'glub', frog: 'brog', mud: 'blup', eat: 'gub',
      king: 'grorb', hello: 'rrok',
    },
    letters: {
      a: '𐔀', b: '𐔁', c: '𐔂', ch: '𐔃', d: '𐔄', e: '𐔈', f: '𐔉', g: '𐔊', h: '𐔌', i: '𐔍',
      j: '𐔎', k: '𐔏', l: '𐔐', m: '𐔒', n: '𐔓', o: '𐔖', p: '𐔗', q: '𐔘', r: '𐔙', rr: '𐔚',
      s: '𐔛', sh: '𐔜', t: '𐔝', th: '𐔞', u: '𐔟', v: '𐔠', x: '𐔡', y: '𐔢', z: '𐔣',
    },
    latin: { w: '𐔅' },
    stops: {},
  },

  grippli: {
    id: 'grippli',
    name: 'Grippli',
    aliases: [],
    script: 'Vithkuqi',
    grammar: 'salish',
    // Boggard up in the trees: the croak gone to a chirp, every sound lighter by a step.
    from: [{
      language: 'boggard',
      share: 100,
      shifts: { k: 'ch', g: 'k', b: 'p', d: 't', u: 'i', o: 'e' },
    }],
    initials: set('k kr p pl ch r t n k p _'),
    onsets: set('k p r ch t l n'),
    clusters: set('kr pl pr'),
    nuclei: set('i i e e a ie'),
    codas: set('p k t n'),
    open: 0.4,
    finals: set('p p k t n rp rk'),
    syllables: [1, 2, 0],
    endings: {
      s: { suffix: ['it', 't'] },
      past: { suffix: ['ek', 'k'] },
      prog: { suffix: ['iri', 'ri'] },
      poss: { suffix: ['in', 'n'] },
    },
    words: {},
    letters: {
      a: '𐖗', b: '𐖙', c: '𐖚', ch: '𐖛', d: '𐖜', e: '𐖟', f: '𐖠', g: '𐖡', h: '𐖣', i: '𐖥',
      j: '𐖧', k: '𐖨', l: '𐖩', m: '𐖫', n: '𐖬', o: '𐖮', p: '𐖯', q: '𐖰', r: '𐖱', s: '𐖳',
      sh: '𐖴', t: '𐖵', th: '𐖶', u: '𐖷', v: '𐖸', x: '𐖹', y: '𐖻', z: '𐖼',
    },
    latin: { w: '𐖘' },
    stops: {},
  },

  catfolk: {
    id: 'catfolk',
    name: 'Catfolk',
    aliases: [],
    script: 'Osmanya',
    grammar: 'salish',
    // Purrs and trills, and a hiss kept for emphasis.
    initials: set('m mr n ny r s f sh p t m n'),
    onsets: set('m n r s f sh p t ny'),
    clusters: set('mr rr ss'),
    nuclei: set('a a i i e u ao ia'),
    codas: set('r s sh n'),
    open: 0.65,
    finals: set('r r s sh n rr ss _ _ w'),
    syllables: [1, 3, 0],
    endings: {
      s: { suffix: ['i', 'ri'] },
      past: { suffix: ['esh', 'sh'] },
      prog: { suffix: ['ur', 'mur'] },
      poss: { suffix: ['ya', 'nya'] },
    },
    words: {
      cat: 'miar', purr: 'murr', hunt: 'ssifa', friend: 'nyari', home: 'mau',
      hello: 'mrao',
    },
    letters: {
      a: '𐒖', e: '𐒗', i: '𐒘', o: '𐒙', u: '𐒚', b: '𐒁', t: '𐒂', j: '𐒃', x: '𐒄', kh: '𐒅',
      d: '𐒆', r: '𐒇', s: '𐒈', sh: '𐒉', c: '𐒋', g: '𐒌', f: '𐒍', q: '𐒎', k: '𐒏', l: '𐒐',
      m: '𐒑', n: '𐒒', w: '𐒓', h: '𐒔', y: '𐒕', p: '𐒊',
    },
    latin: { v: '𐒛', z: '𐒜' },
    stops: {},
  },

  darkfolk: {
    id: 'darkfolk',
    name: 'Dark Folk',
    aliases: ['darkfolk'],
    script: 'Caucasian Albanian',
    grammar: 'finnish',
    // Whispered, as if someone might be listening.
    initials: set('s sh kh h th n m v s sh _'),
    onsets: set('s sh kh h th n m v l'),
    clusters: set('ss shk thl'),
    nuclei: set('i i u u a e iu'),
    codas: set('s sh th kh n l'),
    open: 0.5,
    finals: set('s sh th kh n l ss th'),
    syllables: [1, 3, 0],
    endings: {
      s: { suffix: ['ith', 'th'] },
      past: { suffix: ['us', 's'] },
      prog: { suffix: ['ish', 'sh'] },
      poss: { suffix: ['in', 'n'] },
    },
    words: {
      the: '', a: '', an: '', dark: 'khuss', light: 'vishan', shadow: 'thulish', hidden: 'sinukh',
      rag: 'mulsh', hello: 'hushin',
    },
    letters: {
      a: '𐔰', b: '𐔱', g: '𐔲', d: '𐔳', e: '𐔴', z: '𐔵', i: '𐔼', sh: '𐔽', l: '𐔾', x: '𐕀',
      k: '𐕄', h: '𐕆', q: '𐕇', o: '𐕒', m: '𐕌', n: '𐕎', f: '𐕔', p: '𐕗', r: '𐕙', s: '𐕚',
      v: '𐕛', t: '𐕜', u: '𐕞', th: '𐔸', kh: '𐕣', y: '𐔺',
    },
    latin: { c: '𐕂', j: '𐕃', w: '𐔹' },
    stops: {},
  },

  sphinx: {
    id: 'sphinx',
    name: 'Sphinx',
    aliases: [],
    script: 'Anatolian',
    grammar: 'semitic',
    // Measured and ancient: a tongue for questions.
    initials: set('kh s r n m t p h q z _'),
    onsets: set('kh s r n m t p h q z'),
    clusters: set('st nk sp'),
    nuclei: set('a a e i o u ae'),
    codas: set('s r n m t kh x'),
    open: 0.5,
    finals: set('s s r n m t kh x th'),
    syllables: [2, 3, 0],
    endings: {
      s: { suffix: ['on', 'n'] },
      past: { suffix: ['es', 's'] },
      prog: { suffix: ['ix', 'x'] },
      poss: { suffix: ['ar', 'r'] },
    },
    words: {
      riddle: 'ainixa', answer: 'theron', wisdom: 'sophar', desert: 'kharun', question: 'quaesh',
      hello: 'hapar',
    },
    letters: {
      a: '𔐀', e: '𔐇', i: '𔐎', o: '𔐕', u: '𔐜', kh: '𔐣', s: '𔐪', r: '𔐱', n: '𔐸', m: '𔐿',
      t: '𔑆', p: '𔑍', h: '𔑔', q: '𔑛', z: '𔑢', x: '𔑩', th: '𔑰', sh: '𔑷', k: '𔑾', l: '𔒅',
      d: '𔒌', b: '𔒓', g: '𔒚', f: '𔒡', w: '𔒨', y: '𔒯',
    },
    latin: { c: '𔒶', j: '𔒽', v: '𔓄' },
    stops: {},
  },

  strix: {
    id: 'strix',
    name: 'Strix',
    aliases: [],
    script: 'Linear B',
    grammar: 'latin',
    // Clipped and shrill, a syllable to a sign.
    morae: set('ka ke ki ko ku pa pe pi po pu ra re ri ro ru sa se si so su ta te ti to tu wa we wi wo za ze zo ki ki ri ri te ke ku ti'),
    initials: [],
    onsets: [],
    clusters: [],
    nuclei: [],
    codas: set('_'),
    open: 1,
    finals: set('_'),
    syllables: [2, 4, 0],
    endings: {
      s: { suffix: ['ki', 'ki'] },
      past: { suffix: ['te', 'te'] },
      prog: { suffix: ['ri', 'ri'] },
      poss: { suffix: ['ku', 'ku'] },
    },
    words: {
      the: '', a: '', an: '', wing: 'kirika', sky: 'tekeri', owl: 'kuwiki', human: 'rakuda',
      hello: 'kirii',
    },
    letters: {
      a: '𐀀', e: '𐀁', i: '𐀂', o: '𐀃', u: '𐀄', da: '𐀅', de: '𐀆', di: '𐀇', do: '𐀈', du: '𐀉',
      ja: '𐀊', je: '𐀋', jo: '𐀍', ju: '𐀎', ka: '𐀏', ke: '𐀐', ki: '𐀑', ko: '𐀒', ku: '𐀓', ma: '𐀔',
      me: '𐀕', mi: '𐀖', mo: '𐀗', mu: '𐀘', na: '𐀙', ne: '𐀚', ni: '𐀛', no: '𐀜', nu: '𐀝', pa: '𐀞',
      pe: '𐀟', pi: '𐀠', po: '𐀡', pu: '𐀢', qa: '𐀣', qe: '𐀤', qi: '𐀥', qo: '𐀦', ra: '𐀨', re: '𐀩',
      ri: '𐀪', ro: '𐀫', ru: '𐀬', sa: '𐀭', se: '𐀮', si: '𐀯', so: '𐀰', su: '𐀱', ta: '𐀲', te: '𐀳',
      ti: '𐀴', to: '𐀵', tu: '𐀶', wa: '𐀷', we: '𐀸', wi: '𐀹', wo: '𐀺', za: '𐀼', ze: '𐀽', zo: '𐀿',
      au: '𐁂', dwe: '𐁃', dwo: '𐁄', nwa: '𐁅', pte: '𐁇', twe: '𐁌', two: '𐁍',
    },
    latin: {
      b: '𐀅', c: '𐀆', d: '𐀇', f: '𐀈', g: '𐀉', h: '𐀊', j: '𐀋', k: '𐀍', l: '𐀔', m: '𐀕',
      n: '𐀖', p: '𐀗', q: '𐀘', r: '𐀙', s: '𐀚', t: '𐀛', v: '𐀜', w: '𐀝', x: '𐀞', y: '𐀟',
      z: '𐀣',
    },
    stops: {},
  },

  samsaran: {
    id: 'samsaran',
    name: 'Samsaran',
    aliases: [],
    script: 'Hangul',
    grammar: 'japanese',
    // Even and unhurried: the speech of people who have had many lives to practise it.
    initials: set('s n m r h j ch d g b k t p _ _'),
    onsets: set('s n m r h j ch d g b k t p'),
    clusters: set('s n m r'),
    nuclei: set('a a o u i e ae eo eu ya yo yu yeo'),
    codas: set('n l m ng k p'),
    open: 0.6,
    finals: set('n n l m ng k p t _ _ _'),
    syllables: [2, 3, 0],
    endings: {
      s: { suffix: ['ol', 'sol'] },
      past: { suffix: ['uk', 'ruk'] },
      prog: { suffix: ['an', 'man'] },
      poss: { suffix: ['um', 'mum'] },
    },
    words: {
      the: '', a: '', an: '', life: 'saran', rebirth: 'yeoram', memory: 'giyul', soul: 'eumra',
      hello: 'hamyeo',
    },
    // Written in blocks, a syllable to a block: each is put together from the
    // sound it opens on, its vowel and the sound it closes on, by their places.
    hangul: {
      initials: { g: 0, n: 2, d: 3, r: 5, l: 5, m: 6, b: 7, s: 9, j: 12, ch: 14, k: 15, t: 16, p: 17, h: 18 },
      vowels: { a: 0, ae: 1, ya: 2, eo: 4, e: 5, yeo: 6, o: 8, yo: 12, u: 13, yu: 17, eu: 18, i: 20 },
      finals: { k: 1, n: 4, t: 7, l: 8, m: 16, p: 17, ng: 21 },
    },
    letters: {},
    latin: {
      a: 'ㅏ', b: 'ㅂ', c: 'ㅊ', d: 'ㄷ', e: 'ㅔ', f: 'ㅍ', g: 'ㄱ', h: 'ㅎ', i: 'ㅣ', j: 'ㅈ',
      k: 'ㅋ', l: 'ㄹ', m: 'ㅁ', n: 'ㄴ', o: 'ㅗ', p: 'ㅃ', q: 'ㄲ', r: 'ㅀ', s: 'ㅅ', t: 'ㅌ',
      u: 'ㅜ', v: 'ㅆ', w: 'ㅘ', x: 'ㅄ', y: 'ㅕ', z: 'ㄸ',
    },
    stops: {},
  },

  nagaji: {
    id: 'nagaji',
    name: 'Nagaji',
    aliases: [],
    script: 'Brahmi',
    grammar: 'indic',
    // Long, level and sibilant.
    initials: set('s sh n k t d r v h s sh'),
    onsets: set('s sh n k t d r v h l'),
    clusters: set('s sh r'),
    nuclei: set('a a a i u e o aa'),
    codas: set('s sh n r k'),
    open: 0.6,
    finals: set('s sh n r k _ _ _ h'),
    syllables: [2, 3, 0],
    endings: {
      s: { suffix: ['asa', 'sa'] },
      past: { suffix: ['ita', 'ta'] },
      prog: { suffix: ['ana', 'na'] },
      poss: { suffix: ['aru', 'ru'] },
    },
    words: {
      the: '', a: '', an: '', snake: 'sarshana', scale: 'kashira', queen: 'nagira', venom: 'vishara',
      hello: 'sahassa',
    },
    abugida: {
      consonants: {
        k: '𑀓', g: '𑀕', ch: '𑀘', j: '𑀚', t: '𑀢', d: '𑀤', n: '𑀦', p: '𑀧', b: '𑀩', m: '𑀫',
        y: '𑀬', r: '𑀭', l: '𑀮', v: '𑀯', s: '𑀲', sh: '𑀰', h: '𑀳',
      },
      vowels: { aa: ['𑀆', '𑀸'], a: ['𑀅', ''], i: ['𑀇', '𑀺'], u: ['𑀉', '𑀼'], e: ['𑀏', '𑁂'], o: ['𑀑', '𑁄'] },
      virama: '𑁆',
    },
    letters: {},
    latin: { c: '𑀔', f: '𑀖', q: '𑀙', w: '𑀛', x: '𑀣', z: '𑀥' },
    stops: {},
  },

  vishkanya: {
    id: 'vishkanya',
    name: 'Vishkanya',
    aliases: [],
    script: 'Bengali',
    grammar: 'indic',
    // Nagaji said softly: the hard stops gone, and the long vowel rounded.
    from: [{
      language: 'nagaji',
      share: 100,
      shifts: { sh: 'sh', aa: 'o', v: 'b', k: 'ch', d: 'j', t: 'd' },
    }],
    initials: set('sh n ch d j r b h sh ch'),
    onsets: set('sh n ch d j r b h l'),
    clusters: set('sh r l'),
    nuclei: set('a a i u e o o'),
    codas: set('sh n r ch'),
    open: 0.6,
    finals: set('sh n r ch _ _ _ h'),
    syllables: [2, 3, 0],
    endings: {
      s: { suffix: ['oni', 'ni'] },
      past: { suffix: ['ila', 'la'] },
      prog: { suffix: ['iche', 'che'] },
      poss: { suffix: ['er', 'r'] },
    },
    words: {},
    abugida: {
      consonants: {
        k: 'ক', g: 'গ', ch: 'চ', j: 'জ', t: 'ত', d: 'দ', n: 'ন', p: 'প', b: 'ব', m: 'ম',
        y: 'য', r: 'র', l: 'ল', s: 'স', sh: 'শ', h: 'হ',
      },
      vowels: { aa: ['আ', 'া'], a: ['অ', ''], i: ['ই', 'ি'], u: ['উ', 'ু'], e: ['এ', 'ে'], o: ['ও', 'ো'] },
      virama: '্',
    },
    letters: {},
    latin: { c: 'খ', f: 'ঘ', q: 'ছ', v: 'ঝ', w: 'থ', x: 'ধ', z: 'ফ' },
    stops: {},
  },

  vanaran: {
    id: 'vanaran',
    name: 'Vanaran',
    aliases: [],
    script: 'Devanagari',
    grammar: 'indic',
    // Quick and bouncing, with a hoot in it.
    initials: set('h k v b m n r ch j d p g h k'),
    onsets: set('h k v b m n r ch j d p g l'),
    clusters: set('k p n'),
    nuclei: set('a a a u u i o e aa'),
    codas: set('n m r k'),
    open: 0.55,
    finals: set('n m r k _ _ _ t'),
    syllables: [2, 3, 0],
    endings: {
      s: { suffix: ['on', 'yon'] },
      past: { suffix: ['uk', 'ku'] },
      prog: { suffix: ['ate', 'te'] },
      poss: { suffix: ['ro', 'ro'] },
    },
    words: {
      the: '', a: '', an: '', tree: 'vanaru', fruit: 'kemba', jump: 'kudan', tail: 'lambu',
      friend: 'mitaru', hello: 'hanuram',
    },
    abugida: {
      consonants: {
        k: 'क', g: 'ग', ch: 'च', j: 'ज', t: 'त', d: 'द', n: 'न', p: 'प', b: 'ब', m: 'म',
        y: 'य', r: 'र', l: 'ल', v: 'व', s: 'स', sh: 'श', h: 'ह',
      },
      vowels: { aa: ['आ', 'ा'], a: ['अ', ''], i: ['इ', 'ि'], u: ['उ', 'ु'], e: ['ए', 'े'], o: ['ओ', 'ो'] },
      virama: '्',
    },
    letters: {},
    latin: { c: 'ख', f: 'घ', q: 'छ', w: 'झ', x: 'थ', z: 'ध' },
    stops: {},
  },

  rougarou: {
    id: 'rougarou',
    name: 'Rougarou',
    aliases: [],
    script: 'Old Hungarian',
    grammar: 'salish',
    // Growled, and drawn out at the end into something near a howl. Written right to left.
    initials: set('r r g gr h w hr l v _'),
    onsets: set('r g h w l v n'),
    clusters: set('gr hr vr'),
    nuclei: set('ou ou u a o aou oo'),
    codas: set('r l n g'),
    open: 0.45,
    finals: set('r r l n g rr'),
    syllables: [1, 3, 0],
    rtl: true,
    endings: {
      s: { suffix: ['ou', 'rou'] },
      past: { suffix: ['ag', 'g'] },
      prog: { suffix: ['un', 'n'] },
      poss: { suffix: ['el', 'l'] },
    },
    words: {
      the: '', a: '', an: '', wolf: 'rougar', moon: 'loun', howl: 'aouu', pack: 'hrogan',
      blood: 'vrag', hello: 'arrou',
    },
    letters: {
      a: '𐳀', b: '𐳂', c: '𐳄', d: '𐳇', e: '𐳉', f: '𐳌', g: '𐳍', h: '𐳏', i: '𐳐', j: '𐳒',
      k: '𐳓', l: '𐳖', m: '𐳘', n: '𐳙', o: '𐳛', p: '𐳠', r: '𐳢', s: '𐳥', sh: '𐳤', t: '𐳦',
      u: '𐳪', v: '𐳮', z: '𐳯', w: '𐳫',
    },
    latin: { q: '𐳔', x: '𐳕', y: '𐳗' },
    stops: {},
  },

  sasquatch: {
    id: 'sasquatch',
    name: 'Sasquatch',
    aliases: [],
    script: 'Tifinagh',
    grammar: 'salish',
    // Hoots, hums and a few low words. Much is said by knocking on things, which this does not write.
    initials: set('h hw m w b g n _'),
    onsets: set('h m w b g n'),
    clusters: set('hw mb'),
    nuclei: set('oo oo u u o a'),
    codas: set('m p g n h'),
    open: 0.5,
    finals: set('m m p g n h mp gh'),
    syllables: [1, 2, 0],
    endings: {
      s: { suffix: ['um', 'm'] },
      past: { suffix: ['up', 'p'] },
      prog: { suffix: ['oo', 'hoo'] },
      poss: { suffix: ['ug', 'g'] },
    },
    words: {
      the: '', a: '', an: '', tree: 'whumba', forest: 'hoomoo', stranger: 'ugnap', food: 'mumu',
      hello: 'whoop',
    },
    letters: {
      a: 'ⴰ', b: 'ⴱ', g: 'ⴳ', d: 'ⴷ', e: 'ⴻ', f: 'ⴼ', k: 'ⴽ', h: 'ⵀ', i: 'ⵉ', j: 'ⵊ',
      l: 'ⵍ', m: 'ⵎ', n: 'ⵏ', u: 'ⵓ', r: 'ⵔ', s: 'ⵙ', t: 'ⵜ', w: 'ⵡ', y: 'ⵢ', z: 'ⵣ',
      q: 'ⵇ', p: 'ⵒ', v: 'ⵠ', o: 'ⵄ', c: 'ⵞ',
    },
    latin: { x: 'ⵅ' },
    stops: {},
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

/** A name as it is compared: its letters alone, so "D'ziriak" is "dziriak" and "Dark Folk" is "Darkfolk". */
const plain = (name) => String(name ?? '').toLowerCase().replace(/[^a-z]/g, '');

/** The language a name means ("Dwarven", "dwarvish", the object itself), or null. */
export function findLanguage(name) {
  if (name && typeof name === 'object') return name;
  const key = plain(name);
  if (!key) return null;
  for (const lang of Object.values(LANGUAGES)) {
    if (lang.id === key || plain(lang.name) === key || lang.aliases.includes(key)) return lang;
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

let kinds = null;
/** What kind of word a root is: the figure tongues-words.js has for it. */
function kindOf(root) {
  if (!kinds) {
    const figures = KINDS.replace(/\s+/g, '');
    kinds = new Map([...english()].map((w, i) => [w, Number(figures[i])]));
  }
  return kinds.get(root);
}

let buildings = null;
/** The words on the list that are built on another: each to `[base, affix]`. */
function builds() {
  if (buildings) return buildings;
  buildings = new Map();
  const known = (w) => english().has(w);
  for (const w of english()) { const a = parts(w, known); if (a) buildings.set(w, [a.base, a.affix]); }
  return buildings;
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
  let rule = endingsOf(lang)[ending];
  if (!rule || !word) return word;
  if (Array.isArray(rule)) rule = rule[hash(`${word}:${ending}`) % rule.length];
  if (rule.echo) return word + (/[^aeiou']*[aeiou]+[^aeiou']*$/.exec(word)?.[0] ?? word);
  if (rule.prefix) return rule.prefix + word;
  if (rule.within) { const at = /^[^aeiou]*[aeiou]+/.exec(word)?.[0].length ?? 0; return word.slice(0, at) + rule.within + word.slice(at); }
  return join(lang, word, rule.suffix[/[aeiou]$/.test(word) ? 1 : 0]);
}

/** Where a grammar puts an affix: 'back' unless it says otherwise. */
function placed(grammar, affix) {
  if (grammar.word?.[affix]) return 'word';
  for (const place of ['wrap', 'within', 'twice', 'half', 'front']) {
    if (grammar[place]?.split(' ').includes(affix)) return place;
  }
  return 'back';
}

/**
 * A piece for an affix, in the language's sounds: an open syllable for the
 * front of a word or the inside of one, a whole one for the back. `other` is
 * the same piece on another vowel, for a grammar whose affixes have two forms.
 */
function shaped(lang, key, salt, open, count) {
  const next = rng(hash(`${lang.id}+${key}${salt ? `:${salt}` : ''}`));
  let piece = '';
  let other = '';
  for (let s = 0; s < count; s++) {
    if (lang.morae) {
      const mora = pick(lang.morae, next);
      piece += mora;
      other += s === count - 1 ? pick(lang.morae.filter((m) => m !== mora), next) : mora;
      continue;
    }
    const onset = pick(open && s === 0 ? lang.initials : lang.onsets, next) || pick(lang.onsets, next);
    const nucleus = pick(lang.nuclei, next);
    const second = pick(lang.nuclei.filter((n) => n !== nucleus), next) ?? nucleus;
    const coda = open || s < count - 1 ? '' : pick(lang.finals, next);
    piece += onset + nucleus + coda;
    other += onset + (s === count - 1 ? second : nucleus) + coda;
  }
  return [piece, other];
}

const affixed = new Map();
/**
 * A language's affixes: each of AFFIXES as `{ place, front, back, word }`,
 * `front` and `back` each a piece in its two forms. Made once, from the
 * language's sounds alone, so they are the same whatever else has been made.
 * A language that comes of another has its parent's, shifted as its words
 * are, where the two share a grammar; and one whose speakers live far apart
 * (`spread`) has rivals beside each, and a word takes whichever it fell to.
 */
function affixes(lang) {
  let made = affixed.get(lang);
  if (made) return made;
  made = new Map();
  affixed.set(lang, made);
  const grammar = GRAMMARS[lang.grammar];
  const from = lang.from?.[0];
  const parent = from && LANGUAGES[from.language].grammar === lang.grammar ? affixes(LANGUAGES[from.language]) : null;
  const keys = Object.keys(from?.shifts ?? {}).sort((a, b) => b.length - a.length);
  const shift = (piece) => (keys.length ? piece.replace(new RegExp(keys.join('|'), 'g'), (m) => from.shifts[m]) : piece);
  // How many ways there are to build a word: more where the speakers live far apart.
  const ways = Math.max(1, temper(lang).spread, Object.values(lang.endings).some(Array.isArray) ? 2 : 1);
  // What is taken: the endings, and each piece as it is made.
  const taken = new Set(Object.values(lang.endings).flat()
    .flatMap((rule) => [rule.prefix && `<${rule.prefix}`, rule.within && `<${rule.within}`, ...(rule.suffix ?? []).map((piece) => `>${piece}`)]).filter(Boolean));
  const count = grammar.long ? 2 : 1;
  const fresh = (affix, side) => {
    for (let salt = 0; ; salt++) {
      const pair = shaped(lang, `${affix}${side}`, salt, side !== '>', count);
      if (!pair.some((piece) => taken.has(side + piece))) return pair;
    }
  };
  for (const affix of AFFIXES) {
    const place = placed(grammar, affix);
    const entry = { place, word: grammar.word?.[affix] };
    const sides = place === 'wrap' ? ['<', '>'] : place === 'back' ? ['>'] : ['<'];
    if (place === 'word') sides[0] = grammar.front?.split(' ').includes(affix) ? '<' : '>';
    for (const side of sides) {
      const set = lang.affixes?.[affix]?.[side === '<' ? 0 : 1];
      const theirs = parent?.get(affix)[side === '<' ? 'front' : 'back'];
      let pairs = [set ? [set, set] : theirs ? theirs[0].map(shift) : fresh(affix, side)];
      if (pairs[0].some((piece) => taken.has(side + piece))) pairs = [fresh(affix, side)];
      for (let n = 1; n < ways; n++) pairs.push(fresh(`${affix}~${n}`, side));
      if (!grammar.harmony) pairs = pairs.map(([piece]) => [piece, piece]);
      for (const pair of pairs) for (const piece of pair) taken.add(side + piece);
      entry[side === '<' ? 'front' : 'back'] = pairs;
    }
    made.set(affix, entry);
  }
  return made;
}

/** A word's first sound made soft, as a thing on the front of it does in some grammars. */
const SOFT = { p: 'b', t: 'd', k: 'g', b: 'v', m: 'v', s: 'z', f: 'v' };
function soften(lang, word) {
  const first = Object.keys(lang.letters).sort((a, b) => b.length - a.length).find((l) => word.startsWith(l));
  const soft = first && SOFT[first];
  return soft && lang.letters[soft] ? soft + word.slice(first.length) : word;
}

/**
 * A word built on another the language's way: (its word for kind, ness) is
 * its word for kindness. `there` is the dictionary so far, for a grammar that
 * builds with words; one it does not have yet is made up for by a piece.
 */
function build(lang, word, affix, there) {
  const grammar = GRAMMARS[lang.grammar];
  const { place, front, back, word: english_ } = affixes(lang).get(affix);
  const start = /^[^aeiou]*[aeiou]+/.exec(word)?.[0] ?? '';
  // Which of its forms: the one the word's spelling falls to, and of that the one for its last vowel.
  const form = (pairs) => {
    const pair = pairs[pairs.length > 1 ? hash(`${word}+${affix}`) % pairs.length : 0];
    return pair[/[eiy][^aeiou]*$/.test(word) ? 1 : 0];
  };
  const before = (piece) => piece + (grammar.soften ? soften(lang, word) : word);
  switch (place) {
    case 'twice': return word + word;
    case 'half': return start + word;
    case 'within': return start + form(front) + word.slice(start.length);
    case 'wrap': return form(front) + word + form(back);
    case 'word': {
      const joined = there.get(english_);
      if (front) return before(joined || form(front));
      return word + (joined || form(back));
    }
    case 'front': return before(form(front));
    default: return join(lang, word, form(back));
  }
}

/* ----------------------------------------------------- marks on a word */

/** The furthest a word may be moved, counted in words: each distance is a mark of its own. */
const HOPS = 9;
/** Whether a mark is one that says how far its word was moved: 'r3' is three to the right. */
const hop = (id) => /^[lr]\d$/.test(id);
const listed_ = (grammar, field) => (grammar[field] ?? '').split(' ').filter(Boolean);

const marked = new Map();
/**
 * The marks a language's grammar puts on words, each to its piece: an open
 * syllable of the language's sounds, made as its affixes are. A grammar that
 * moves words has a mark for each distance one can go, right (`r1` on) or
 * left (`l1` on).
 */
function marksOf(lang) {
  let made = marked.get(lang);
  if (made) return made;
  made = new Map();
  marked.set(lang, made);
  const grammar = GRAMMARS[lang.grammar];
  const wears = listed_(grammar, 'marks');
  const ids = [];
  if (wears.includes('subject') || wears.includes('doer')) ids.push('subject');
  if (wears.includes('object')) ids.push('object');
  if (wears.includes('who')) ids.push('who1', 'who2', 'who3');
  for (let n = 1; n <= (grammar.classes ?? 0); n++) ids.push(`class${n}`);
  for (let n = 1; n <= HOPS; n++) if (grammar.verb === 'last' || grammar.preposition === 'after') ids.push(`r${n}`);
  for (let n = 1; n <= HOPS; n++) if (grammar.verb === 'first' || grammar.adjective === 'after' || grammar.object === 'first') ids.push(`l${n}`);
  const taken = new Set(Object.values(lang.endings).flat().flatMap((rule) => [rule.prefix, rule.within, ...(rule.suffix ?? [])]));
  for (const id of ids) {
    for (let salt = 0; ; salt++) {
      const next = rng(hash(`${lang.id}*${id}${salt ? `:${salt}` : ''}`));
      const piece = lang.morae ? pick(lang.morae, next)
        : (pick(grammar.lead ? lang.initials : lang.onsets, next) || pick(lang.onsets, next)) + pick(lang.nuclei, next);
      if (taken.has(piece)) continue;
      taken.add(piece);
      made.set(id, piece);
      break;
    }
  }
  return made;
}

/** A word with marks on it, the first of them nearest the word. */
function mark(lang, word, ids) {
  const lead = GRAMMARS[lang.grammar].lead;
  let out = word;
  for (const id of ids) {
    if (id === 'soft') out = soften(lang, out);
    else out = lead ? marksOf(lang).get(id) + out : out + marksOf(lang).get(id);
  }
  return out;
}

/**
 * A word with its marks taken off, in our letters or the script's: `{ stem,
 * ids }`, the stem a form the dictionary has. Null when it is no such thing.
 * A mark that says how far a word was moved is always the outermost.
 */
function unmark(lang, token, depth = 2) {
  const { back, script } = prepare(lang);
  const hit = back.get(token);
  if (hit) return hit[0] === null ? null : { stem: token, ids: [] };
  if (!depth) return null;
  const grammar = GRAMMARS[lang.grammar];
  // Written, a script that sets its letters apart sets the mark apart too.
  const apart = lang.spacing?.letter ?? '';
  for (const [id, roman] of marksOf(lang)) {
    // Written, the mark is spelled on its own beside the word, whatever the script's habits.
    for (const piece of new Set([roman, grammar.lead ? script(roman) + apart : apart + script(roman)])) {
      if (token.length <= piece.length || !(grammar.lead ? token.startsWith(piece) : token.endsWith(piece))) continue;
      const inner = unmark(lang, grammar.lead ? token.slice(piece.length) : token.slice(0, -piece.length), depth - 1);
      if (inner && !inner.ids.some(hop)) return { stem: inner.stem, ids: [...inner.ids, id] };
    }
  }
  if (!listed_(grammar, 'marks').includes('soft')) return null;
  // A soft sound made hard again, where that gives a word.
  for (const [hard, soft] of Object.entries(SOFT)) {
    for (const [from, to] of [[soft, hard], [lang.letters[soft]?.toLowerCase(), lang.letters[hard]?.toLowerCase()]]) {
      if (!from || !to || !token.startsWith(from)) continue;
      const stem = to + token.slice(from.length);
      if (back.has(stem) && back.get(stem)[0] !== null) return { stem, ids: ['soft'] };
    }
  }
  return null;
}

/**
 * Words that were moved, put back. Each of `cells` is `{ hop }`, the mark
 * that says how far it went, or none. The one furthest right goes back
 * first, which is the order they were moved in turned round. Null when a
 * mark points off the end: the line was not made here.
 */
function unhop(cells) {
  const out = [...cells];
  for (;;) {
    let at = -1;
    for (let i = out.length - 1; i >= 0; i--) if (out[i].hop && !out[i].home) { at = i; break; }
    if (at < 0) return out;
    const [cell] = out.splice(at, 1);
    const to = at + (cell.hop[0] === 'r' ? -1 : 1) * Number(cell.hop.slice(1));
    if (to < 0 || to > out.length) return null;
    out.splice(to, 0, { ...cell, home: true });
  }
}

/* ------------------------------------------------- what a people is like */

/** How set in its ways a language is, and how far spread: what it gives, or the middle of each. */
const temper = (lang) => ({ rigid: lang.rigid ?? 2, spread: lang.spread ?? 1 });
/** How many of the commonest odd forms (STRONG) a language keeps, by how rigid it is. */
const KEPT = [4, 12, 30, 60, STRONG.length];
/** The small words a language says: its grammar's, and its own. */
const saysOf = (lang) => [...listed_(GRAMMARS[lang.grammar], 'says'), ...listed_(lang, 'says')];

/**
 * Kinds of thing a people may have had no word for until they met someone
 * who did. A language's `loans` names a lender for some of these, and its
 * words for them are then the lender's, reshaped (`adapt`).
 */
const DOMAINS = {
  war: 'war battle army soldier sword shield armor siege spear helmet captain fortress',
  craft: 'forge anvil iron steel hammer mine ore smith metal furnace chisel tongs',
  law: 'law contract oath court judge debt tax prison witness guilty treaty verdict',
  learning: 'book write read letter page ink scroll library scholar school pen study',
  magic: 'magic spell wizard rune enchant potion wand ritual sorcerer arcane curse charm',
  trade: 'coin market price merchant trade bargain profit shop wage loan customer goods',
  forest: 'tree leaf branch deer moss grove bark fern',
  grace: 'mercy love kind forgive pity hope joy friend gentle peace',
  vice: 'sin lie cheat steal betray greed envy murder bribe treason',
};

/** A sound as where in the mouth it is made, how, and whether with the voice. */
const SOUNDS = {
  p: [0, 0, 0], b: [0, 0, 1], f: [0, 1, 0], v: [0, 1, 1], m: [0, 3, 1], w: [0, 4, 1],
  t: [1, 0, 0], d: [1, 0, 1], th: [1, 1, 0], s: [1, 1, 0], z: [1, 1, 1], ts: [1, 2, 0], tz: [1, 2, 0], dz: [1, 2, 1], n: [1, 3, 1], l: [1, 4, 1], r: [1, 4, 1],
  sh: [2, 1, 0], zh: [2, 1, 1], ch: [2, 2, 0], tj: [2, 2, 0], j: [2, 2, 1], dj: [2, 2, 1], y: [2, 4, 1],
  k: [3, 0, 0], g: [3, 0, 1], q: [3, 0, 0], kh: [3, 1, 0], x: [3, 1, 0], h: [3, 1, 0], ng: [3, 3, 1],
};
const VOWELS = { a: ['e', 'o', 'u', 'i'], e: ['i', 'a', 'o', 'u'], i: ['e', 'u', 'a', 'o'], o: ['u', 'a', 'e', 'i'], u: ['o', 'i', 'a', 'e'] };
const UNIT = new RegExp(`${Object.keys(SOUNDS).sort((a, b) => b.length - a.length).join('|')}|[aeiou]|.`, 'g');
const sounded = new Map();

/**
 * A word of one language as another would say it, having borrowed it: each
 * sound the borrower lacks becomes the nearest it has, a pair of vowels it
 * does not say becomes one, and a word that ends as none of its own do gets
 * a vowel to end on. A word that already fits is left as it is.
 */
function adapt(word, borrower) {
  let own = sounded.get(borrower);
  if (!own) {
    const units = [borrower.initials, borrower.onsets, borrower.codas, borrower.finals].flat().join(' ').match(UNIT) ?? [];
    own = {
      consonants: [...new Set(units.filter((u) => SOUNDS[u]))],
      vowels: new Set(borrower.nuclei.join('')),
      pairs: new Set(borrower.nuclei.filter((n) => n.length > 1)),
      open: borrower.finals.filter((f) => !f).length * 2 >= borrower.finals.length,
    };
    sounded.set(borrower, own);
  }
  const near = (unit) => {
    if (own.consonants.includes(unit) || !own.consonants.length) return unit;
    const [place, manner, voice] = SOUNDS[unit];
    let best = own.consonants[0];
    let least = Infinity;
    for (const c of own.consonants) {
      const [p, m, v] = SOUNDS[c];
      const far = Math.abs(p - place) * 3 + Math.abs(m - manner) * 2 + Math.abs(v - voice);
      if (far < least) { least = far; best = c; }
    }
    return best;
  };
  const vowel = (v) => (own.vowels.has(v) ? v : VOWELS[v].find((o) => own.vowels.has(o)) ?? v);
  let out = '';
  for (const run of word.match(/[aeiou]+|[^aeiou]+/g) ?? []) {
    if (/[aeiou]/.test(run)) out += own.pairs.has(run) ? run : vowel(run[0]);
    else out += (run.match(UNIT) ?? []).map((u) => (SOUNDS[u] ? near(u) : u)).join('');
  }
  if (own.open && /[^aeiou]$/.test(out)) out += vowel(/[aeiou](?=[^aeiou]*$)/.exec(out)?.[0] ?? 'a');
  return out;
}

/**
 * A word and what goes on the end of it, joined as the language joins them.
 * A stiff language sets one against the other and changes nothing. Others
 * let an n lean to the lips before b, p or m; a looser one drops a vowel
 * before a vowel; the loosest also harden a sound before a hard one.
 */
function join(lang, word, piece) {
  const { rigid } = temper(lang);
  if (lang.morae || rigid > 3 || !word || !piece) return word + piece;
  let stem = word;
  if (/n$/.test(stem) && /^[bpm]/.test(piece)) stem = `${stem.slice(0, -1)}m`;
  if (rigid < 3 && stem.length > 2 && /[^aeiou][aeiou]$/.test(stem) && /^[aeiou]/.test(piece)) stem = stem.slice(0, -1);
  if (rigid < 2 && /[^aeiou][bdgz]$/.test(stem) && /^(p|t|k|s|sh|ch|f|th|kh)/.test(piece)) stem = stem.slice(0, -1) + { b: 'p', d: 't', g: 'k', z: 's' }[stem.at(-1)];
  return stem + piece;
}

const ended = new Map();
/**
 * A language's endings as they are used. Where its speakers live far apart
 * (`spread`), the plural and the past have a rival or two beside the one the
 * language gives, made of its sounds, and a word takes whichever it fell to.
 */
function endingsOf(lang) {
  let made = ended.get(lang);
  if (made) return made;
  made = { ...lang.endings };
  ended.set(lang, made);
  const rivals = Math.max(0, temper(lang).spread - 1);
  const taken = new Set(Object.values(lang.endings).flat().flatMap((rule) => rule.suffix ?? []));
  for (const ending of ['s', 'past']) {
    const rule = lang.endings[ending];
    if (!rivals || Array.isArray(rule) || !rule.suffix) continue;
    const list = [rule];
    for (let n = 1; n <= rivals; n++) {
      // A language with few sounds may have no room for another; it then goes without.
      for (let salt = 0; salt < 200; salt++) {
        const next = rng(hash(`${lang.id}/${ending}${n}:${salt}`));
        const close = lang.morae ? pick(lang.morae, next) : (pick(lang.finals.filter((f) => f.length === 1), next) ?? pick(lang.onsets, next));
        const vowel = pick(lang.nuclei.filter((v) => v.length === 1), next);
        const suffix = lang.morae ? [close, close] : [vowel + close, pick(lang.onsets, next) + vowel + close];
        if (suffix.some((piece) => taken.has(piece))) continue;
        suffix.forEach((piece) => taken.add(piece));
        list.push({ suffix });
        break;
      }
    }
    made[ending] = list;
  }
  return made;
}

/**
 * The dictionary: `there`, an English root to the language's; `back`, every
 * form of every word, in our letters and in the script's, to the English
 * root and ending it is.
 *
 * Hand-set words go in first and as they stand. Then the list, in order:
 * a word whose spelling, or any form of it, is already something else is
 * spelled again until it is its own. A word built on another (`builds`) is
 * not spelled afresh but built (`build`), the word it is built on going in
 * before it; `grown` is the roots that were. A built word is a root like any
 * other once it is in, so it is found again the way every word is.
 */
function prepare(lang, whole = true) {
  // Three depths: the whole dictionary; its start (`sketch`); and the start of that, the
  // words a language has of itself before any it borrows, which is what it lends from.
  const depth = whole === 'own' ? 0 : whole ? 2 : 1;
  const kept = [owned_, sketched, prepared][depth];
  let p = kept.get(lang);
  if (p) return p;
  if (lang.cipher) throw new Error(`${lang.name} has no words.`);
  // Longest spelling first, so "sht" is one letter and not "sh" and a "t".
  const long = (keys) => Object.keys(keys).sort((a, b) => b.length - a.length).join('|');
  const letter = new RegExp(long(lang.letters) || '(?!)', 'g');
  let glyphs;
  if (lang.abugida) {
    // A consonant with its vowel's mark, or with the mark that says it has none; a
    // vowel with no consonant before it has a letter of its own.
    const { consonants, vowels, virama } = lang.abugida;
    const sound = new RegExp(`(${long(consonants)})(${long(vowels)})?|(${long(vowels)})`, 'g');
    glyphs = (roman) => roman.replace(sound, (m, c, v, lone) => (
      lone ? vowels[lone][0] : consonants[c] + (v ? vowels[v][1] : virama)));
  } else if (lang.hangul) {
    // A block from its three places. A closing consonant is only that if no vowel
    // follows it; otherwise it opens the next block. 11 is the opening with no sound.
    const { initials, vowels, finals } = lang.hangul;
    const block = new RegExp(`(${long(initials)})?(${long(vowels)})(?:(${long(finals)})(?!${long(vowels)}))?`, 'g');
    glyphs = (roman) => roman.replace(block, (m, i, v, f) => String.fromCharCode(
      0xac00 + ((i ? initials[i] : 11) * 21 + vowels[v]) * 28 + (f ? finals[f] : 0)));
  } else if (lang.spacing) {
    glyphs = (roman) => (roman.match(letter) || []).map((m) => lang.letters[m]).join(lang.spacing.letter);
  } else {
    // A script has habits of its own, and what is written is not the sounds one by one.
    const habits = (lang.spelling ?? []).map(([from, to]) => [new RegExp(from, 'g'), to]);
    const closers = lang.closers ? [...lang.closers] : null;
    glyphs = (roman) => {
      let spelt = roman;
      for (const [from, to] of habits) spelt = spelt.replace(from, to);
      const written = spelt.replace(letter, (m) => lang.letters[m]);
      // A sign that is not said closes the word: which, the word's opening settles.
      return closers && /[a-z]/.test(roman) ? written + closers[hash(/^[^aeiou]*[aeiou]*/.exec(roman)[0]) % closers.length] : written;
    };
  }
  // What a written word is looked up under: its letters, large or small alike.
  const script = (roman) => glyphs(roman).toLowerCase();
  const there = new Map();
  const back = new Map();
  // The commonest words keep an odd form of their own in place of an ending: more of them the stiffer the language.
  const odd = new Set(STRONG.slice(0, KEPT[temper(lang).rigid]));
  const lastVowel = new RegExp(`(${[...new Set(lang.nuclei)].sort((a, b) => b.length - a.length).join('|')})([^aeiou]*)$`);
  /** An odd form: the word with its last vowel another, and no ending at all. */
  const strong = (word, key) => {
    // The word is in the key, so that a word spelled again is odd in another way.
    const next = rng(hash(`${lang.id}!${key}!${word}`));
    if (lang.morae) {
      const last = [...lang.morae].sort((a, b) => b.length - a.length).find((m) => word.endsWith(m));
      return last ? word.slice(0, -last.length) + pick(lang.morae.filter((m) => m !== last), next) : null;
    }
    // Its last vowel as the language counts vowels: "yu" is one of Samsaran's.
    const m = lastVowel.exec(word);
    const others = m && [...new Set(lang.nuclei)].filter((n) => n !== m[1]);
    return others?.length ? word.slice(0, m.index) + pick(others, next) + m[2] : null;
  };
  /** A root's word with an ending, the ordinary way or its own. */
  const form = (root, word, e) => {
    const own = word && odd.has(`${root}:${e}`) ? strong(word, `${root}:${e}`) : null;
    // Unless that is already another word, said or written: then it takes its ending like any other.
    const taken = (f) => { const hit = back.get(f); return !!hit && !(hit[0] === root && hit[1] === e); };
    return own && !taken(own) && !taken(script(own)) ? own : inflect(lang, word, e);
  };
  const forms = (word, root) => ['', ...ENDINGS].map((e) => [form(root, word, e), e]);
  // A spelling is free when none of its forms is anything yet, and no two of them are the same.
  // The forms last looked at, each with how it is written: `free` and then `enter` want the same ones.
  let seen = null;
  const formsOf = (word, root) => {
    if (seen?.word !== word || seen.root !== root) seen = { word, root, list: forms(word, root).map(([f, e]) => [f, e, script(f)]) };
    return seen.list;
  };
  const free = (word, root) => {
    const list = formsOf(word, root);
    if (list.some(([f, , written]) => back.has(f) || back.has(written))) return false;
    return new Set(list.map(([f]) => f)).size === list.length && new Set(list.map(([, , written]) => written)).size === list.length;
  };
  const enter = (root, word, all) => {
    there.set(root, word);
    // A word set by hand is not asked whether it is free. Its forms go in one at a
    // time, each made knowing the ones before it, and one that is taken is left out.
    const list = all ? formsOf(word, root) : ['', ...ENDINGS].map((e) => [null, e]);
    for (const [made, e, drawn] of list) {
      const f = made ?? form(root, word, e);
      const written = drawn ?? script(f);
      if (!all && (back.has(f) || back.has(written))) continue;
      back.set(f, [root, e]);
      back.set(written, [root, e]);
    }
  };

  // The languages this one comes of, each with its own dictionary made first.
  const parents = (lang.from || []).map((f) => {
    const keys = Object.keys(f.shifts).sort((a, b) => b.length - a.length);
    const sound = keys.length ? new RegExp(keys.join('|'), 'g') : null;
    return {
      ...f,
      lang: LANGUAGES[f.language],
      there: prepare(LANGUAGES[f.language], whole).there,   // to the same depth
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
  // The roots this language has from another, each to the language it had it from.
  // A lender must have the word of itself: two languages do not lend each other the same thing.
  const lent = new Map();
  if (!lang.morae) {
    for (const [domain, lender] of Object.entries(lang.loans ?? {})) {
      if (LANGUAGES[lender].loans?.[domain]) continue;
      for (const root of DOMAINS[domain].split(' ')) if (!Object.hasOwn(lang.words, root)) lent.set(root, LANGUAGES[lender]);
    }
  }
  /** A spelling for a root: a lender's or a parent's word reshaped, or one made here. */
  const coin = (root, salt) => {
    // A borrowed word: the lender's, as this language's mouths make it.
    const lender = lent.get(root);
    const theirs_ = lender && prepare(lender, 'own').there.get(root);
    if (theirs_) return adapt(theirs_, lang) + (salt ? invent(lang, `${root}+`, salt, 1 + Math.floor(salt / 6)) : '');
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
  // The small words the grammar says: each a spelling nothing else may have, which means nothing in English.
  const particles = new Map();
  for (const id of saysOf(lang)) {
    for (let salt = 0; ; salt++) {
      const word = invent(lang, `~${id}`, salt, lang.morae ? 2 : 1);
      if (back.has(word) || back.has(script(word))) continue;
      back.set(word, [null, id]);
      back.set(script(word), [null, id]);
      particles.set(id, word);
      break;
    }
  }
  // The parents' hand-set words next, so the words said most keep their plain shifted form.
  // The roots whose words were built on another's, each to `[base, affix]`.
  const grown = new Map();
  /** A root that has no word yet is given one. */
  const place = (root, built) => {
    if (there.has(root)) return;
    // A word built on another is that one's word built on the same way, where that is free.
    if (built && !lent.has(root)) {
      place(built[0], builds().get(built[0]));
      const base = there.get(built[0]);
      const plain = base ? build(lang, base, built[1], there) : '';
      // Taken already: the same with a syllable on the end, as a parent's word has.
      for (let salt = 0; plain && salt < 4; salt++) {
        const word = plain + (salt ? invent(lang, `${root}+`, salt, 1) : '');
        if (free(word, root)) { enter(root, word, true); grown.set(root, built); return; }
      }
    }
    for (let salt = 0; ; salt++) {
      const word = coin(root, salt);
      if (!word) { there.set(root, ''); break; }
      if (free(word, root)) { enter(root, word, true); break; }
    }
  };
  // The words said most are never built: they are spelled before anything they could be built on.
  for (const root of [...parents.flatMap((f) => Object.keys(f.lang.words)), ...SMALL]) place(root);
  // Then the words languages lend each other, a language's own before the ones it borrowed:
  // its own are spelled before any dictionary but its own is needed, so a borrower can ask for them.
  const lendable = Object.values(DOMAINS).flatMap((list) => list.split(' ')).filter((root) => english().has(root));
  for (const root of lendable) if (!lent.has(root)) place(root);
  if (depth > 0) for (const root of lendable) place(root);
  if (depth > 1) for (const root of english()) place(root, builds().get(root));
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
    const sign = lang.latin?.[c] ?? lang.letters[c] ?? lang.abugida?.consonants[c] ?? lang.abugida?.vowels[c]?.[0];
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
  p = { there, back, grown, lent, particles, script, draw, own, spellOut, spellBack, form: (root, e) => form(root, there.get(root), e) };
  kept.set(lang, p);
  return p;
}

/**
 * The start of a language's dictionary and no more: the words it sets by hand
 * and the words said most. They go in first, so they are spelled here as they
 * will be in the whole of it, and there are few enough to make at once: this
 * is what tells one language from another without making either. (A language
 * that comes of two may differ in a word or so, where the whole dictionary
 * would have known a parent's word that this does not.)
 */
const sketched = new Map();
const owned_ = new Map();
const sketch = (lang) => prepare(lang, false);

/** Make a language's whole dictionary now, if it is not made: the wait a first line in it would have. */
export function ready(language) {
  const lang = need(language);
  if (!lang.cipher) prepare(lang);
  return true;
}

/**
 * Forget everything that was made: every dictionary, and the affixes, marks
 * and endings worked out for each language. For trying a language another
 * way (its `rigid`, its `spread`, whose words it has): change it, forget, and
 * the next line said in it is said the new way. Nothing else needs this.
 */
export function forget() {
  for (const kept of [prepared, sketched, owned_, affixed, marked, ended, sounded]) kept.clear();
  return true;
}

/** The languages whose whole dictionaries are made, by id. */
export function made() {
  return [...prepared.keys()].map((lang) => lang.id);
}

/** A word nobody listed: a spelling of its own, which is nothing in the dictionary. */
function stranger(lang, w) {
  const { back, script } = prepare(lang);
  for (let salt = 0; ; salt++) {
    const word = invent(lang, `?${w}`, salt);
    // Nor may it look like a word of the dictionary with a mark on it.
    if (!back.has(word) && !back.has(script(word)) && !unmark(lang, word) && !unmark(lang, script(word))) return word;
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
  return prepare(lang).form(a.root, a.ending);
}

/**
 * What a word is built on in the language, as `{ base, affix }` in English:
 * its word for "kindness" is its word for "kind" with its `ness`. Null for a
 * word that stands alone there, which one built in English still may: where
 * the built word was already another's, it has a word of its own instead.
 */
export function built(english_, language) {
  const lang = need(language);
  const a = stem(String(english_).toLowerCase(), lang);
  const made = a && prepare(lang).grown.get(a.root);
  return made ? { base: made[0], affix: made[1] } : null;
}

/**
 * The language a word was borrowed from, by id: Gnome has its word for
 * "sword" from Dwarven. Null for a word that is the language's own.
 */
export function borrowed(english_, language) {
  const lang = need(language);
  const a = stem(String(english_).toLowerCase(), lang);
  return (a && prepare(lang).lent.get(a.root)?.id) ?? null;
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
    own = new Set(Object.values(lang.letters).join('') + Object.values(lang.latin || {}).join('') + (lang.closers ?? ''));
    if (lang.abugida) {
      const { consonants, vowels, virama } = lang.abugida;
      for (const c of Object.values(consonants).join('') + Object.values(vowels).flat().join('') + virama) own.add(c);
    }
    if (lang.hangul) {
      // Every block its sounds can make.
      const { initials, vowels, finals } = lang.hangul;
      for (const i of [11, ...Object.values(initials)]) {
        for (const v of Object.values(vowels)) {
          for (const f of [0, ...Object.values(finals)]) own.add(String.fromCharCode(0xac00 + (i * 21 + v) * 28 + f));
        }
      }
    }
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
 * The 256 syllables a cipher is said in, one to a sign: a consonant, a
 * vowel, and perhaps a consonant to close on. A consonant with a vowel after
 * it always opens a syllable, so a run of them falls apart one way only.
 */
const SYLLABLES = [...'bdfghklmnprstvzy'].flatMap((c) => [...'aiou'].flatMap((v) => ['', 'n', 's', 'r'].map((end) => c + v + end)));

/**
 * A line with no words in it: every letter of the English, spaces and all,
 * becomes one of 256 signs, by a rule that the line's first two signs choose.
 * Those two are drawn afresh each time (`seed` fixes them, for a test), so
 * the same line never looks the same twice, and yet the line itself says how
 * to read it. The gaps are for show: they fall anywhere and mean nothing.
 *
 * Said aloud it is the same thing with a syllable for each sign (`said`), so
 * a line that is heard reads back as one that is written does.
 *
 * This keeps a table's secrets, not a bank's: anyone with this file can read it.
 */
function scramble(lang, text, seed = Math.floor(Math.random() * 65536), said = false) {
  const pool = said ? SYLLABLES : signs(lang);
  const next = rng(hash(`${lang.id}:${seed}`));
  const gap = rng(hash(`${lang.id} ${seed}${said ? ' said' : ''}`));
  let out = pool[seed >> 8] + pool[seed & 255];
  let run = 2;
  for (const byte of new TextEncoder().encode(text)) {
    // A word of it said is a syllable or a few; written, a sign or many.
    if (run >= (said ? 1 : 2) && gap() < (said ? 0.4 : 0.22)) { out += ' '; run = 0; }
    out += pool[byte ^ Math.floor(next() * 256)];
    run += 1;
  }
  return said ? capitalise(out) : out;
}

/** A scrambled line said aloud as the numbers its syllables stand for; null when it is not all syllables. */
function syllables(text) {
  const letters = text.toLowerCase().replace(/[^a-z]/g, '');
  const read = [];
  for (let i = 0; i < letters.length;) {
    let syllable = letters.slice(i, i + 2);
    // A consonant closes this syllable unless a vowel follows it: then it opens the next.
    if ('nsr'.includes(letters[i + 2] ?? '-') && !'aiou'.includes(letters[i + 3] ?? '-')) syllable += letters[i + 2];
    const n = SYLLABLES.indexOf(syllable);
    if (n < 0) return null;
    read.push(n);
    i += syllable.length;
  }
  return read;
}

/** The English a scrambled line was, written or said, or null when it is no such line. */
function unscramble(lang, text) {
  const pool = signs(lang);
  const at = new Map(pool.map((sign, i) => [sign, i]));
  let read = [...text].filter((c) => at.has(c)).map((c) => at.get(c));
  if (!read.length) read = syllables(text) ?? [];
  if (read.length < 2) return null;
  const next = rng(hash(`${lang.id}:${(read[0] << 8) | read[1]}`));
  const bytes = Uint8Array.from(read.slice(2), (n) => n ^ Math.floor(next() * 256));
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { return null; }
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
 * said aloud keeps its names and numbers, which are how it is pronounced, and
 * has a word the dictionary lacks as the English word behind the same mark,
 * so that the line in our letters reads back whole as well.
 *
 * Each sentence is put together the way the language's grammar has it (see
 * GRAMMARS), and then read back: if that does not give what the sentence
 * said word for word gives, it is said word for word instead. `plain` says
 * every sentence that way, in English's order with nothing added.
 */
export function speak(text, language, { names = [], seed, immersion = false, plain = false } = {}) {
  const lang = need(language);
  if (lang.cipher) {
    const line = String(text ?? '');
    // One scrambling for both: what is said is what is written, a syllable to a sign.
    const drawn = seed ?? Math.floor(Math.random() * 65536);
    return { roman: line ? scramble(lang, line, drawn, true) : '', script: line ? scramble(lang, line, drawn) : '', unknown: [] };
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
  // Which words are names, and which wear a capital only for opening a sentence.
  for (const p of list) {
    if (p.gap !== undefined) continue;
    p.name = capital(p.word) && known.has(p.word.replace(/['’]s$/i, '').toLowerCase());
    p.big = p.opening && capital(p.word);
  }

  const unknown = [];
  const between = lang.spacing ? lang.spacing.word : (lang.joiner || ' ');
  const { spellOut, particles, script: lookup, draw } = prepare(lang);
  const apart = lang.spacing?.letter ?? '';
  /** A word with marks on it, written: the word as it is always written, and each mark written beside it. */
  const marked_ = (plain, ids, pen) => {
    let out = pen(ids[0] === 'soft' ? soften(lang, plain) : plain);
    for (const id of ids) {
      if (id !== 'soft') out = grammar.lead ? pen(marksOf(lang).get(id)) + apart + out : out + apart + pen(marksOf(lang).get(id));
    }
    return out;
  };
  const grammar = GRAMMARS[lang.grammar];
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
      // Said aloud it is the English word, behind the same mark: a word the language borrowed.
      if (immersion) return [MARKS.word + part, MARKS.word + spellOut(w) + ownedSign(tail)];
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

  /** Pieces as the line they make, in our letters and the script's. */
  const render = (list_) => {
  let roman = '';
  let script = '';
  let swallow = false;    // the gap after a word that is not said
  let carry = false;      // a capital owed by a word that was not said
  for (const p of list_) {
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
    if (p.says) {
      // One of the grammar's small words.
      roman += particles.get(p.says);
      script += write(particles.get(p.says), lang);
      continue;
    }
    const bare = p.word.replace(/['’]s$/i, '');
    if (p.name) {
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
    let said = unclip(p.word).map(one).filter(([ours]) => ours);
    if (!said.length) {
      swallow = true;
      carry = carry || p.big;
      continue;
    }
    // What the word wears for its part in the sentence.
    if (p.marks?.length) said = said.map(([ours]) => [mark(lang, ours, p.marks), marked_(ours, p.marks, draw)]);
    const big = carry || p.big;
    carry = false;
    const joined = said.map(([ours]) => ours).join(lang.joiner || ' ');
    roman += big ? capitalise(joined) : joined;
    script += said.map(([, theirs]) => theirs).join(between);
  }
  return { roman, script };
  };

  /** A word with marks on it reads back as the same word with the same marks, written or said. */
  const sound = (plain, ids) => {
    const worn = mark(lang, plain, ids);
    const same = (found, stem) => !!found && found.stem === stem && found.ids.join() === ids.join();
    return same(unmark(lang, worn), plain) && same(unmark(lang, marked_(plain, ids, lookup)), lookup(plain));
  };
  /** What a clause asks of the words about it: the small words that say so. */
  const HEARD = /^(say|says|said|tell|tells|told|hear|hears|heard|rumor|rumors|rumour|rumours|story|stories|legend|legends)$/;
  const LONG_AGO = /^(ago|once|ancient|old|long|before|age|ages|century|centuries|year|years)$/;
  const PAIR = /^(two|both|pair)$/;
  const BETTERS = /^(lord|lady|master|mistress|sire|majesty|highness|sir|madam|grace|excellency|king|queen|prince|princess)$/;

  /**
   * A sentence's pieces put the grammar's way: words moved and marked, small
   * words put in. Only words the dictionary has are touched, and only a mark
   * that reads back; a move whose mark does not is not made.
   */
  const stage = (sentence) => {
    const wears = listed_(grammar, 'marks');
    const says = saysOf(lang);
    // Every word a piece of its own: "don't" is two.
    const out = [];
    for (const p of sentence) {
      if (p.gap !== undefined || p.name) { out.push({ ...p }); continue; }
      unclip(p.word).forEach((part, k) => {
        if (k) out.push({ gap: ' ' });
        out.push({ ...p, word: part, big: p.big && k === 0, opening: p.opening && k === 0 });
      });
    }
    const all = out.filter((p) => p.gap === undefined).map((p) => p.word.toLowerCase());
    // A loose language leaves a mark off as the word falls: half the time, or a quarter.
    const lax = [2, 4][temper(lang).rigid] ?? 0;
    const closing = [];     // small words that close the sentence
    let last = -1;          // the last word said, after which they go
    // The runs of words with nothing but a space between them.
    for (let i = 0; i < out.length; i++) {
      if (out[i].gap !== undefined) continue;
      let end = i;
      while (end + 2 < out.length && /^[ \t]+$/.test(out[end + 1].gap ?? 'x') && out[end + 2].gap === undefined) end += 2;
      const runStart = i;
      // The places words are said in, and what is said in each.
      const slots = [];
      for (let k = i; k <= end; k += 2) if (out[k].name || one(out[k].word)[0]) slots.push(k);
      i = end;
      if (!slots.length) continue;
      const cellOf = (k) => {
        const p = out[k];
        const w = p.word.toLowerCase();
        const a = p.name ? null : stem(w.replace(/'s$/, ''), lang);
        return {
          word: p.word, name: p.name, marks: [], after: [],
          token: { word: w, name: p.name, kind: a ? kindOf(a.root) : undefined, ending: a?.ending ?? '' },
          plain: a && !w.includes("'") && unclip(w).length === 1 ? one(w)[0] : null,
        };
      };
      const cells = slots.map(cellOf);
      // What each word is doing is told from the whole run, the words that go unsaid too:
      // a "the" the language drops still says a noun follows it.
      const whole = [];
      for (let k = runStart; k <= end; k += 2) whole.push(k);
      const told = roles(whole.map((k) => (slots.includes(k) ? cells[slots.indexOf(k)].token : cellOf(k).token)));
      const given = slots.map((k) => told[whole.indexOf(k)]);
      const start = [...cells];
      const wear = (c, id) => {
        if (!c.plain || !marksOf(lang).has(id) && id !== 'soft') return false;
        if (lax && !hop(id) && hash(`${c.word}*${id}`) % lax === 0) return false;
        if (!sound(c.plain, [...c.marks, id])) return false;
        c.marks.push(id);
        return true;
      };
      /** A word moved `n` places, if it may wear the mark that says so. */
      const move = (c, n, way) => {
        const at = cells.indexOf(c);
        if (n < 1 || n > HOPS || c.marks.some(hop) || !wear(c, `${way}${n}`)) return;
        cells.splice(at, 1);
        cells.splice(way === 'r' ? at + n : at - n, 0, c);
      };
      // Clause by clause. A joining word parts two, but "and" and "or" only where
      // something is done on both sides: "the women and children" is one thing.
      const acts = (from, to) => given.slice(from, to).some((role) => role === 'verb' || role === 'will');
      const cuts = [];
      given.forEach((role, j) => {
        if (role !== 'and') return;
        let next = j + 1;
        while (next < given.length && given[next] !== 'and') next += 1;
        if (!/^(and|or)$/.test(start[j].token.word) || (acts((cuts.at(-1) ?? -1) + 1, j) && acts(j + 1, next))) cuts.push(j);
      });
      for (let a = 0; a < given.length; a++) {
        if (cuts.includes(a)) continue;
        let b = a;
        while (b < given.length && !cuts.includes(b)) b += 1;
        const part = given.slice(a, b);
        const own = start.slice(a, b);
        const { verb, subject, object } = shape(part);
        const verbCell = verb === null ? null : own[verb];
        const head = (range) => range && own[range[1] - 1];
        // A word that already says who it is (I, me) wears nothing more for it.
        const named = (range) => !!range && part[range[1] - 1] === 'noun';
        const person = !subject ? 3 : /^(i|we)$/.test(own[subject[0]].token.word) ? 1 : own[subject[0]].token.word === 'you' ? 2 : 3;
        const classOf = (c) => 1 + (hash(`${lang.id}#${c.token.word}`) % (grammar.classes || 1));
        // What each word wears.
        if (wears.includes('subject') && named(subject)) wear(head(subject), 'subject');
        if (wears.includes('doer') && named(subject) && object) wear(head(subject), 'subject');
        if (wears.includes('object') && named(object)) wear(head(object), 'object');
        if (wears.includes('soft') && object) wear(own[object[0]], 'soft');
        if (wears.includes('who') && verbCell) wear(verbCell, `who${person}`);
        if (wears.includes('class')) {
          part.forEach((role, k) => {
            if (role !== 'noun' || part[k + 1] === 'noun') return;
            const n = classOf(own[k]);
            wear(own[k], `class${n}`);
            for (let j = k - 1; j >= 0 && part[j] === 'adjective'; j--) wear(own[j], `class${n}`);
          });
        }
        // The small words that follow one.
        if (says.includes('subject') && subject) head(subject).after.push('subject');
        if (says.includes('object') && object) head(object).after.push('object');
        if (verbCell && part[verb] === 'verb') {
          if (says.includes('seen')) verbCell.after.push(all.some((w) => HEARD.test(w)) ? 'told' : 'seen');
          if (says.includes('ago') && verbCell.token.ending === 'past' && all.some((w) => LONG_AGO.test(w))) verbCell.after.push('ago');
          if (says.includes('notso') && part.includes('not')) verbCell.after.push('notso');
        }
        if (says.includes('two')) {
          part.forEach((role, k) => {
            if (role !== 'noun' || own[k].token.ending !== 's') return;
            for (let j = k - 1; j >= 0 && ['the', 'adjective', 'other', 'noun'].includes(part[j]); j--) {
              if (PAIR.test(own[j].token.word)) { own[k].after.push('two'); break; }
            }
          });
        }
        if (says.includes('deed')) {
          own.forEach((c, k) => closing.push(k === verb ? 'deed' : subject && k >= subject[0] && k < subject[1] ? 'doer'
            : object && k >= object[0] && k < object[1] ? 'thing' : 'rest'));
        }
        // The moves, the nearest first: a noun before its adjectives, a preposition past its phrase.
        const phrase = (k) => {
          let e = k + 1;
          while (e < part.length && ['the', 'adjective', 'noun'].includes(part[e])) e += 1;
          // "With sword and shield": the phrase runs on through the "and".
          while (part[e] === 'and' && ['the', 'adjective', 'noun'].includes(part[e + 1]) && part[e - 1] === 'noun') {
            e += 1;
            while (e < part.length && ['the', 'adjective', 'noun'].includes(part[e])) e += 1;
          }
          return e;
        };
        if (grammar.adjective === 'after') {
          part.forEach((role, k) => {
            if (role !== 'noun' || part[k - 1] !== 'adjective') return;
            let first = k - 1;
            while (part[first - 1] === 'adjective') first -= 1;
            move(own[k], k - first, 'l');
          });
        }
        if (grammar.preposition === 'after') part.forEach((role, k) => { if (role === 'in') move(own[k], phrase(k) - k - 1, 'r'); });
        // Then the ones that cross the clause.
        if (grammar.object === 'first' && object) for (let k = object[0]; k < object[1]; k++) move(own[k], object[0], 'l');
        if (grammar.verb === 'last' && verbCell) move(verbCell, a + part.length - 1 - cells.indexOf(verbCell), 'r');
        if (grammar.verb === 'first' && verbCell) move(verbCell, cells.indexOf(verbCell) - a, 'l');
        a = b;
      }
      // The moves must come undone as they will be undone; else none is made.
      const undone = unhop(cells.map((c) => ({ c, hop: c.marks.find(hop) })));
      if (!undone || undone.some((u, k) => u.c !== start[k])) {
        for (const c of start) c.marks = c.marks.filter((id) => !hop(id));
        cells.splice(0, cells.length, ...start);
      }
      cells.forEach((c, k) => {
        Object.assign(out[slots[k]], { word: c.word, name: c.name, marks: c.marks, after: c.after });
      });
      last = slots.at(-1);
    }
    if (last < 0) return out;
    // What closes the sentence: the row that says what each word was doing, whom it is said to, and that it asks.
    if (says.includes('up') && all.some((w) => BETTERS.test(w))) closing.push('up');
    else if (says.includes('down') && all.some((w) => /^(you|your|yours)$/.test(w))) closing.push('down');
    else if (says.includes('level') && all.some((w) => /^(we|us|our|ours)$/.test(w))) closing.push('level');
    if (says.includes('question') && sentence.some((p) => p.gap?.includes('?'))) closing.push('question');
    out[last].after = [...(out[last].after ?? []), ...closing];
    return out.flatMap((p) => (p.after?.length ? [p, ...p.after.flatMap((id) => [{ gap: ' ' }, { says: id }])] : [p]));
  };

  // Sentence by sentence. Each is put the grammar's way only if it then reads back as the plain one does.
  let roman = '';
  let script = '';
  const plainly = plain || !(grammar.verb || grammar.adjective || grammar.preposition || grammar.object || grammar.marks || saysOf(lang).length);
  for (let i = 0; i < list.length;) {
    let end = i;
    while (end < list.length && !(list[end].gap !== undefined && /[.!?\n]/.test(list[end].gap))) end += 1;
    const sentence = list.slice(i, end + 1);
    i = end + 1;
    let made = render(sentence);
    if (!plainly) {
      const staged = render(stage(sentence));
      const same = (a, b) => (a === b) || hear(a, lang).english === hear(b, lang).english;
      if (same(staged.roman, made.roman) && same(staged.script, made.script)) made = staged;
    }
    roman += made.roman;
    script += made.script;
  }
  // A line of taps neither opens nor closes on the stroke that parts its words.
  if (lang.spell) script = script.replace(/^[ /]+|[ /]+$/g, '');
  return { roman: roman.trimEnd(), script: script.trimEnd(), unknown };
}

/**
 * What a word is in a line of a language, in our letters or its own: a run
 * of letters, ours or the script's (not every script's signs count as
 * letters). Where a script sets its letters apart, it is a run of them a
 * space apart.
 */
function wordsOf(lang) {
  const own = alphabet(lang);
  const signsOf = [...own].filter((c) => lang.spacing || !/[\p{L}\p{M}]/u.test(c))
    .map((c) => `\\u{${c.codePointAt(0).toString(16)}}`).join('');
  const run = `[\\p{L}\\p{M}${signsOf}]+`;
  const pattern = new RegExp(`${run}(?:['’-]${run})*`, 'uy');
  if (!lang.spacing) return pattern;
  const sign = `[${signsOf}]+`;
  return new RegExp(`${sign}(?:${lang.spacing.letter}${sign})*|${pattern.source}`, 'uy');
}

/** What a small word or a mark is called in a gloss. */
const GLOSSES = {
  subject: 'SUBJECT', object: 'OBJECT', question: 'QUESTION', seen: 'SEEN', told: 'TOLD', ago: 'LONG-AGO', two: 'PAIR',
  up: 'TO-BETTER', down: 'TO-LESSER', level: 'TO-EQUAL', notso: 'NOT', doer: 'DOER', deed: 'DEED', thing: 'THING', rest: 'OTHER',
  who1: 'I', who2: 'YOU', who3: 'THEY', soft: 'SOFT',
};

/**
 * A line in `language` word for word, in the order it is said: what a
 * learner is shown under a sentence of Japanese. Returns a list, one entry
 * to a word of the line: `{ said, english, marks }`, the word as it stands,
 * the English word it is (null for a small word that is none, or one nobody
 * knows), and what it wears or is, in capitals: SUBJECT, QUESTION, CLASS-2.
 * `gloss(...).map(...)` of "the king a sword gave" reads "king-SUBJECT
 * sword-OBJECT gave", where `hear` would put it back in English's order.
 */
export function gloss(text, language) {
  const source = String(text ?? '');
  const lang = language ? need(language) : detect(source);
  if (!lang) throw new Error('No language given, and the line is not in a script that says which.');
  if (lang.cipher) return [];
  const { back } = prepare(lang);
  const named = (id) => GLOSSES[id] ?? (id.startsWith('class') ? `CLASS-${id.slice(5)}` : null);
  const out = [];
  for (const p of pieces(source, wordsOf(lang))) {
    if (p.gap !== undefined) continue;
    for (const said of lang.joiner ? p.word.split('-') : [p.word]) {
      const lower = said.toLowerCase();
      const hit = back.get(said) ?? back.get(lower);
      if (hit && hit[0] === null) { out.push({ said, english: null, marks: [named(hit[1])] }); continue; }
      const found = hit ? { stem: lower, ids: [] } : unmark(lang, lower);
      const entry = found && back.get(found.stem);
      if (entry) out.push({ said, english: inflectEnglish(entry[0], entry[1]), marks: found.ids.map(named).filter(Boolean) });
      else out.push({ said, english: /^[A-Z]/.test(said) ? said : null, marks: [] });
    }
  }
  return out;
}

/**
 * A line in `language` with its grammar taken out again: the small words
 * gone, the marks off, and every word that was moved back where English
 * has it. What is left is the line as it would have been said word for word,
 * which `hear` then reads. A line that was said that way is left as it is.
 */
function ungrammar(lang, source, pattern) {
  const grammar = GRAMMARS[lang.grammar];
  if (!(grammar.verb || grammar.adjective || grammar.preposition || grammar.object || grammar.marks || saysOf(lang).length)) return source;
  const { back } = prepare(lang);
  const signs = Object.values(MARKS);
  // Every word a piece of its own, where a language grows them together; and
  // the mark that says a word is spelled out goes with the word.
  const list = [];
  for (const p of pieces(source, pattern)) {
    if (p.gap !== undefined) { list.push({ gap: p.gap }); continue; }
    const words = lang.joiner ? p.word.split('-') : [p.word];
    words.forEach((w, k) => { if (k) list.push({ gap: '-' }); list.push({ word: w }); });
  }
  list.forEach((p, k) => {
    const gap = list[k - 1]?.gap;
    if (p.word === undefined || !gap || !signs.includes(gap.at(-1))) return;
    p.before = gap.at(-1);
    list[k - 1].gap = gap.slice(0, -1);
  });
  const soft = (gap) => /^[ \t]*$/.test(gap) || gap === '-' || (!!lang.spacing && gap === lang.spacing.word);
  let opening = true;
  const out = [];
  for (let i = 0; i < list.length; i++) {
    if (list[i].gap !== undefined) {
      if (/[.!?\n]/.test(list[i].gap)) opening = true;
      out.push(list[i]);
      continue;
    }
    let end = i;
    while (end + 2 < list.length && soft(list[end + 1].gap) && list[end + 2].word !== undefined) end += 2;
    // The run, without its small words; each of those takes the gap before it along.
    const run = [];
    for (let k = i; k <= end; k += 2) {
      const p = list[k];
      const gap = k > i ? list[k - 1].gap : null;
      const small = !p.before && back.get(p.word)?.[0] === null;
      if (small) { opening = false; continue; }
      const lower = p.word.toLowerCase();
      const cell = { text: p.word, before: p.before ?? '', hop: null };
      // A word the dictionary lacks may be one it has with marks on. One with a
      // capital is a name, unless it opens a sentence.
      if (!p.before && !back.has(lower) && (!/^[A-Z]/.test(p.word) || opening)) {
        const found = unmark(lang, lower);
        if (found) { cell.text = found.stem; cell.hop = found.ids.find(hop) ?? null; }
      }
      opening = false;
      run.push({ gap: run.length ? gap : null, cell });
    }
    const cells = unhop(run.map((r) => r.cell)) ?? run.map((r) => r.cell);
    run.forEach((r, k) => {
      if (r.gap !== null) out.push({ gap: r.gap });
      out.push({ word: cells[k].before + cells[k].text });
    });
    i = end;
  }
  return out.map((p) => p.gap ?? p.word).join('');
}

/** What stands for a word that could not be found. */
export const LOST = '‹?›';

/**
 * A line in `language`, in its letters or ours, as the English it was.
 *
 * Returns `{ english, unknown }`: the line, and the words that are nothing in
 * the dictionary (each stands as `LOST` in the line). A word in our letters
 * that the dictionary does not have is a name if it has a capital, and stands
 * as written. With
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
  const pattern = wordsOf(lang);

  const plain = ungrammar(lang, source, pattern);

  const find = (token) => {
    const hit = back.get(token);
    if (hit) return hit[0] === null ? '' : inflectEnglish(hit[0], hit[1]);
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
    // In our letters and nothing the dictionary has: a name if it has a capital, and
    // otherwise a word that was never in it, which cannot be given back.
    if ([...token].some((c) => own.has(c)) || !/^[A-Z]/.test(token)) { unknown.push(token); return LOST; }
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
    // In our letters already: a borrowed word, as it was said.
    if (/^[A-Za-z']+$/.test(part)) return kind === 'name' ? capitalise(part) : part.toLowerCase();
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
  for (const p of pieces(plain, pattern)) {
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

/* ------------------------------------------------------------ who is there */

/**
 * Someone at the table, as far as languages go: `{ known, understandsAll,
 * speaksAll }`. `known` is the languages they have, as a sheet lists them: a
 * list of names, or one line of them with commas between ("Common, Dwarven").
 * A name that is no language here is passed over. `understandsAll` is someone
 * who follows whatever is said without having the language (comprehend
 * languages); `speaksAll` is someone who can also say it (tongues,
 * truespeech), and so follows it too.
 */
function having(who = {}) {
  const names = Array.isArray(who.known) ? who.known : String(who.known ?? '').split(/[,;]/);
  return {
    known: new Set(names.map(findLanguage).filter(Boolean)),
    hears: !!(who.understandsAll || who.speaksAll),
    says: !!who.speaksAll,
  };
}

/** Whether `who` follows a line said in `language`. */
export function follows(language, who) {
  const lang = need(language);
  const { known, hears } = having(who);
  return hears || known.has(lang);
}

/** The languages `who` can say a line in: the ones they have, or every one. */
export function voices(who) {
  const { known, says } = having(who);
  return Object.values(LANGUAGES).filter((lang) => says || known.has(lang));
}

/**
 * The language a line in our letters is in, out of `languages`: the one whose
 * dictionary has most of its words, if that is at least half of them and no
 * other has as many. Null otherwise: nothing like any of them, or too short
 * to tell two cousins apart.
 *
 * Making a dictionary takes a moment and there are forty, so they are not
 * all made to find out. Half of any sentence is the words said most, and
 * those can be had for every language at once (`sketch`): the languages that
 * know most of the line's are the only ones whose dictionaries are made, to
 * be sure of it. Only a line with none of those words in it, a shout or a
 * single noun, has every language looked through, and `quick` says not to
 * bother: null then means it could not be told cheaply.
 */
export function guess(text, languages = Object.values(LANGUAGES), { quick = false } = {}) {
  const words = String(text ?? '').toLowerCase().replace(/’/g, "'").match(/[a-z]+(?:'[a-z]+)*/g) || [];
  if (!words.length) return null;
  const all = languages.map(findLanguage).filter((lang) => lang && !lang.cipher);
  /** Of `pool`, the one whose dictionary has most of the line, with the conditions above. */
  const among = (pool) => {
    let best = null;
    let most = 0;
    let tied = false;
    for (const lang of pool) {
      const { back } = prepare(lang);
      const found = words.filter((w) => back.has(w)).length;
      if (found > most) { best = lang; most = found; tied = false; } else if (found === most && found) tied = true;
    }
    return best && !tied && most * 2 >= words.length ? best : null;
  };
  const known = all.map((lang) => [lang, words.filter((w) => sketch(lang).back.has(w)).length]);
  const most = Math.max(0, ...known.map(([, n]) => n));
  if (most) {
    // Cousins share words, so anything within one of the best is still in the running.
    const likely = known.filter(([, n]) => n >= most - 1).map(([lang]) => lang);
    const found = among(likely);
    if (found || likely.length === all.length) return found;
  }
  return quick ? null : among(all);
}

/**
 * A line as `who` hears it. Returns `{ language, understood, english,
 * unknown }`: the language's id, whether they follow it, and if they do, what
 * `hear` makes of it. A line in a script says what it is. One in our letters
 * is looked for among the languages they have (`guess`); when it is none of
 * those, and no language was named, the id is null. Someone who does not follow it gets no English at all: the line is all
 * they have.
 */
export function listen(text, who, language) {
  const source = String(text ?? '');
  // A line in our letters does not say what it is, but it can only be one of
  // the languages they have, and its words say which.
  let lang = language ? need(language) : detect(source) ?? guess(source, [...having(who).known]);
  // A language with no words is not told by its words. A line that is all its syllables, and unscrambles, is one.
  if (!lang && !language) {
    lang = Object.values(LANGUAGES).find((l) => l.cipher && follows(l, who) && /[a-z]/i.test(source) && unscramble(l, source) !== null) ?? null;
  }
  if (!lang) return { language: null, understood: false, english: null, unknown: [] };
  if (!follows(lang, who)) return { language: lang.id, understood: false, english: null, unknown: [] };
  return { language: lang.id, understood: true, ...hear(source, lang) };
}
