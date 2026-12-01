/** Tests for the languages of the game: there and back. Run: node tests/tongues.test.mjs */
import { LANGUAGES, LOST, detect, findLanguage, hear, speak, stem, word, write } from '../app/js/tongues.js';
import { ENDINGS, analyse, inflect } from '../app/js/tongues-english.js';
import { WORDS } from '../app/js/tongues-words.js';

let pass = 0;
let fail = 0;

function check(label, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (ok) { pass++; } else {
    fail++;
    console.log(`  FAIL ${label}\n       expected ${JSON.stringify(expected)}\n            got ${JSON.stringify(actual)}`);
  }
}

const ALL = Object.values(LANGUAGES);
/** Every root some language sets by hand. */
const SET = new Set(ALL.flatMap((l) => Object.keys(l.words)));
/** The languages that come of no other. */
const FIRST = ALL.filter((l) => !l.from);
const LIST = WORDS.split(/\s+/).filter(Boolean);
/** Words nothing sets by hand, so every one of them is generated. */
const SAMPLE = ('sharp trust tankard arrive burn sell guard bridge river shadow whisper carry promise '
  + 'ancient betray journey silver harvest thunder wander remember strange quiet market castle')
  .split(' ');
/** The block each script's letters live in. */
const BLOCK = { Runic: /^[ᚠ-ᛸ]+$/, Georgian: /^[ა-ჺ]+$/, 'Old Georgian': /^[\u10A0-\u10C5]+$/, Glagolitic: /^[\u2C00-\u2C2Fⰰ-ⱟ']+$/ };

console.log('languages: found by name');
check('by id', findLanguage('dwarven')?.name, 'Dwarven');
check('by name, any case', findLanguage('  ELVEN ')?.id, 'elven');
check('by alias', findLanguage('Dwarvish')?.id, 'dwarven');
check('an unknown one is null', findLanguage('Klingon'), null);
check('nothing is null', findLanguage(''), null);
let threw = false;
try { speak('hello', 'klingon'); } catch { threw = true; }
check('speaking an unknown one throws', threw, true);

console.log('English: endings come off, and go back on');
check('plural', stem('guards'), { root: 'guard', ending: 's' });
check('past', stem('guarded'), { root: 'guard', ending: 'past' });
check('-ing', stem('guarding'), { root: 'guard', ending: 'prog' });
check('-ies', stem('cities'), { root: 'city', ending: 's' });
check('-es after a hiss', stem('boxes'), { root: 'box', ending: 's' });
check('irregular past', stem('went'), { root: 'go', ending: 'past' });
check('irregular plural', stem('dwarves'), { root: 'dwarf', ending: 's' });
check('hoping is hope, not hop', stem('hoping'), { root: 'hope', ending: 'prog' });
check('hopping is hop', stem('hopping'), { root: 'hop', ending: 'prog' });
check('used is use', stem('used'), { root: 'use', ending: 'past' });
check('a listed word is its own root', ['king', 'glass', 'need', 'nothing', 'bed'].map((w) => stem(w).ending), ['', '', '', '', '']);
check('a word nobody listed is null', stem('xyzzyish'), null);
check('case does not matter', stem('GUARDS'), { root: 'guard', ending: 's' });
check('put back', [inflect('city', 's'), inflect('stop', 'past'), inflect('make', 'prog'), inflect('go', 'past'), inflect('king', 'poss')],
  ['cities', 'stopped', 'making', 'went', "king's"]);
check('only an ending that goes back on is taken off', analyse('photos', (w) => w === 'photo'), null);
check('the list is the roots, not their forms', ['guards', 'guarded', 'went', 'hoping'].filter((w) => LIST.includes(w)), []);
check('and has no word twice', new Set(LIST).size, LIST.length);

for (const lang of ALL) {
  console.log(`${lang.name}: words`);
  check('the same word every time', SAMPLE.map((w) => word(w, lang)), SAMPLE.map((w) => word(w, lang)));
  check('whatever its case', word('SHADOW', lang), word('shadow', lang));
  check('every word comes out as something', SAMPLE.filter((w) => !word(w, lang)), []);
  check('and mostly as different things', new Set(SAMPLE.map((w) => word(w, lang))).size >= SAMPLE.length - 1, true);

  const set = Object.values(lang.words).filter(Boolean);
  check('no two hand-set words are the same', set.length, new Set(set).size);
  check('a generated word is never a hand-set one', SAMPLE.filter((w) => set.includes(word(w, lang))), []);
  check('a hand-set word is said as set', Object.entries(lang.words).filter(([w, set_]) => word(w, lang) !== set_), []);
  check('and takes endings like any other', word('friends', lang) !== word('friend', lang) && word('friends', lang).includes(word('friend', lang)), true);
  check('a word nobody listed still gets one, the same every time', word('xyzzyish', lang), word('xyzzyish', lang));

  const root = word('guard', lang);
  check('forms of a word share its root',
    ['guards', 'guarded', 'guarding'].every((w) => word(w, lang).includes(root)), true);
  check('and differ from each other',
    new Set(['guard', 'guards', 'guarded', 'guarding'].map((w) => word(w, lang))).size, 4);
  check('make and making meet', word('making', lang).includes(word('make', lang)), true);
  check('run and running meet', word('running', lang).includes(word('run', lang)), true);

  console.log(`${lang.name}: the dictionary reads both ways`);
  // Every word on the list, bare and with each ending, in our letters and in the script's.
  const lost = [];
  for (const root of LIST) {
    if (SET.has(root)) continue;   // hand-set words, here or in a parent: checked by name below
    for (const ending of ['', 's', 'past', 'prog']) {
      const form = inflect(root, ending);
      const there = word(form, lang);
      if (hear(there, lang).english.toLowerCase() !== form || hear(write(there, lang), lang).english.toLowerCase() !== form) lost.push(form);
    }
  }
  check('every listed word comes back as it went', lost.slice(0, 10), []);
  check('and every hand-set one',
    [...SET].filter((w) => word(w, lang) && hear(word(w, lang), lang).english.toLowerCase() !== w), []);
  check('a hand-set form wins over an ending that spells the same', hear(word('his', lang), lang).english, 'His');

  console.log(`${lang.name}: script`);
  const block = BLOCK[lang.script];
  check('every hand-set word is written in the script alone',
    Object.values(lang.words).filter((w) => w && !block.test(write(w, lang).replace(/'/g, ''))), []);
  check('and every generated one',
    SAMPLE.flatMap((w) => [w, `${w}s`, `${w}ed`, `${w}ing`]).filter((w) => !block.test(write(word(w, lang), lang).replace(/'/g, ''))), []);
}

console.log('languages: each its own');
check('a word differs between them',
  SAMPLE.filter((w) => new Set(FIRST.map((l) => word(w, l))).size < FIRST.length), []);
const length = (lang) => SAMPLE.reduce((n, w) => n + word(w, lang).length, 0);
check('Elven runs longer than Dwarven', length(LANGUAGES.elven) > length(LANGUAGES.dwarven), true);
check('longest spelling first', write('sht', 'infernal'), 'ⱋ');
check('runes', write('thun', 'dwarven'), 'ᚦᚢᚾ');

console.log('a line');
const said = (text, lang, opts) => speak(text, lang, opts).roman;
check('nothing in, nothing out', speak('', 'dwarven'), { roman: '', script: '', unknown: [] });
check('hand-set words, in order', said('they will not', 'dwarven'), 'thun skal nuk');
check('punctuation and numbers stand', said('no, 3 no!', 'elven'), 'vai, 3 vai!');
check('a sentence keeps its capital', said('No. Yes.', 'infernal'), 'Na. Ix.');
check('a word not said takes its space with it', said('of the gold', 'dwarven'), 'ul zarg');
check('and hands its capital on', said('The gold.', 'dwarven'), 'Zarg.');
check('Elven says its article', said('the star', 'elven'), 'a sielan');
check('a prefix ending', said('died', 'infernal').startsWith("za'"), true);
check('the script has no English in it',
  /[A-Za-z]/.test(speak('Where are you going? I do not know.', 'elven').script), false);
check('runes have their own stops', speak('No, no.', 'dwarven').script, 'ᚾᚢ᛫ ᚾᚢ᛬');

console.log('a line: names');
check('a capital mid-sentence is a name', said('I saw Valeros here', 'dwarven').includes(' Valeros '), true);
check('in the script too', speak('I saw Valeros here', 'dwarven').script.includes(' Valeros '), true);
check('"I" is not a name', said('you and I', 'dwarven'), 'dum ok ak');
check('a name opening a sentence, known from later in the line',
  said('Valeros is here. I trust Valeros.', 'elven').startsWith('Valeros se thie.'), true);
check('an opening word is otherwise a word', said('Gold!', 'dwarven'), 'Zarg!');
check('unless it is listed', said('Gold!', 'dwarven', { names: ['gold'] }), 'Gold!');
check("a name's possessive is the language's, set off", said("it is Valeros's", 'dwarven'), 'ut az Valeros-ul');
check('and written on the name', speak("it is Valeros's", 'dwarven').script.endsWith('Valerosᚢᛚ'), true);

console.log('a line: contractions');
check("don't", said("I don't", 'dwarven'), 'Ak dun nuk');
check("can't", said("you can't", 'elven'), 'sa tian vae');
check("it's", said("it's here", 'infernal'), 'ox es xir');
check("I'll", said("I'll", 'dwarven'), 'Ak skal');
check("you're", said("you're", 'dwarven'), 'dum azan');
check("a possessive 's", said("the king's hall", 'dwarven'), 'karnul garn');
check('a curly apostrophe is the same', said('I don’t', 'dwarven'), 'Ak dun nuk');

console.log('a line: back again');
const LINES = [
  ['I saw Valeros here. I do not trust him, but Valeros\'s sword is sharp!', null],
  ['Where are you going? The king\'s hall was burning when we arrived.', 'Where are you going? King\'s hall was burning when we arrived.'],
  ['Hello, friend. Give me 3 tankards of ale; they will not sell it.', null],
  ['She runs, he ran, and they were running from the dragons.', 'She runs, he ran, and they were running from dragons.'],
];
for (const lang of ALL) {
  for (const [line, without] of LINES) {
    // A language that does not say "the" gives the line back without it.
    const expected = word('the', lang) ? line : (without ?? line);
    const there = speak(line, lang);
    check(`${lang.name}, from its script: ${line.slice(0, 24)}`, hear(there.script, lang).english, expected);
    check(`${lang.name}, from our letters: ${line.slice(0, 24)}`, hear(there.roman, lang).english, expected);
  }
}
check('the script says which language it is', ALL.map((l) => detect(speak('gold and fire', l).script)?.id), ALL.map((l) => l.id));
check('our letters do not', detect('zarg ok zund'), null);
check('so a script needs no language named', hear(speak('they will not', 'elven').script).english, 'They will not');
let silent = false;
try { hear('zarg ok zund'); } catch { silent = true; }
check('and our letters do', silent, true);
check('a contraction comes back in full', hear(speak("I don't", 'dwarven').script).english, 'I do not');
check('a word nobody listed is named on the way out', speak('the xyzzyish gold', 'dwarven').unknown, ['xyzzyish']);
check('and is lost on the way back', hear(speak('the xyzzyish gold', 'dwarven').script),
  { english: `${LOST} gold`, unknown: [write(word('xyzzyish', 'dwarven'), 'dwarven')] });
check('a line with every word listed loses nothing', speak('they will not sell it', 'infernal').unknown, []);
check('nothing heard, nothing said', hear('', 'dwarven'), { english: '', unknown: [] });
check('ENDINGS are the four', ENDINGS, ['s', 'past', 'prog', 'poss']);

console.log('families: Abyssal comes of Infernal');
const tail = (child, parent, shift) => SAMPLE.filter((w) => !word(w, child).startsWith(shift(word(w, parent))));
const worn = (w) => w.replace(/sht|sh|zh|dz|ts|ch|kv|x|z|s|i|e|f/g, (m) => LANGUAGES.abyssal.from[0].shifts[m]);
check('every word is Infernal\'s, worn down', tail('abyssal', 'infernal', worn), []);
check('so the two are heard to be kin', [word('enemy', 'infernal'), word('enemy', 'abyssal')], ['oshtix', 'ochtug']);
check('and mostly without anything added', SAMPLE.filter((w) => word(w, 'abyssal') !== worn(word(w, 'infernal'))).length <= 3, true);
check('a word Infernal does not say, Abyssal does not', word('the', 'abyssal'), '');
check('its endings are whichever the word fell into',
  new Set(SAMPLE.map((w) => word(`${w}s`, 'abyssal').slice(word(w, 'abyssal').length))).size > 2, true);
check('the same one every time', word('shadows', 'abyssal'), word('shadows', 'abyssal'));
check('its letters are Infernal\'s, large and small', /[\u2C00-\u2C2F]/.test(write('gladag', 'abyssal')) && /[\u2C30-\u2C5F]/.test(write('gladagug', 'abyssal')), true);
check('every written word has a large one', SAMPLE.filter((w) => !/[\u2C00-\u2C2F]/.test(write(word(w, 'abyssal'), 'abyssal'))), []);
check('which is how a line is told from Infernal', [detect(speak('fire', 'abyssal').script)?.id, detect(speak('fire', 'infernal').script)?.id], ['abyssal', 'infernal']);

console.log('families: Undercommon comes of Elven, with Dwarven in it');
const hushed = (w) => w.replace(/ssh|ae|ea|ie|ai|io|th|ss|f|s/g, (m) => LANGUAGES.undercommon.from[0].shifts[m]);
const origin = (w) => {
  const mine = word(w, 'undercommon');
  if (mine.startsWith(hushed(word(w, 'elven')))) return 'elven';
  if (mine.startsWith(word(w, 'dwarven'))) return 'dwarven';
  return 'own';
};
const origins = LIST.slice(0, 3000).map(origin);
const part = (o) => Math.round((origins.filter((x) => x === o).length / origins.length) * 100);
check('about half its words are Elven\'s', part('elven') > 45 && part('elven') < 65, true);
check('about a third Dwarven\'s', part('dwarven') > 20 && part('dwarven') < 40, true);
check('and some its own', part('own') > 5 && part('own') < 25, true);
check('the grammar\'s words are Elven\'s, hushed', ['is', 'not', 'they'].map((w) => word(w, 'undercommon')), ['she', 'vau', 'eloi']);
check('a Dwarven word is taken as it is', ['gold', 'stone', 'axe'].map((w) => word(w, 'undercommon')), ['zarg', 'dorn', 'bardak']);
check('with Undercommon\'s own ending', word('axes', 'undercommon'), 'bardakir');
check('written in its own letters', BLOCK['Old Georgian'].test(write('zarg', 'undercommon')), true);
check('which say which language it is', detect(speak('gold and fire', 'undercommon').script)?.id, 'undercommon');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
