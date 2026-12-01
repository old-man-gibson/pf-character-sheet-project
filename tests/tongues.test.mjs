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
const LIST = WORDS.split(/\s+/).filter(Boolean);
/** Words nothing sets by hand, so every one of them is generated. */
const SAMPLE = ('sharp trust tankard arrive burn sell guard bridge river shadow whisper carry promise '
  + 'ancient betray journey silver harvest thunder wander remember strange quiet market castle')
  .split(' ');
/** The block each script's letters live in. */
const BLOCK = { Runic: /^[ᚠ-ᛸ]+$/, Georgian: /^[ა-ჺ]+$/, Glagolitic: /^[ⰰ-ⱟ']+$/ };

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
  check('a hand-set word is said as set', word('not', lang), lang.words.not);
  check('and takes endings like any other', word('friends', lang).startsWith(lang.words.friend), true);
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
    if (Object.hasOwn(lang.words, root)) continue;   // hand-set words: checked by name below
    for (const ending of ['', 's', 'past', 'prog']) {
      const form = inflect(root, ending);
      const there = word(form, lang);
      if (hear(there, lang).english.toLowerCase() !== form || hear(write(there, lang), lang).english.toLowerCase() !== form) lost.push(form);
    }
  }
  check('every listed word comes back as it went', lost.slice(0, 10), []);
  check('and every hand-set one',
    Object.entries(lang.words).filter(([w, set_]) => set_ && hear(word(w, lang), lang).english.toLowerCase() !== w).map(([w]) => w), []);
  check('a hand-set form wins over an ending that spells the same', hear(lang.words.his, lang).english, 'His');

  console.log(`${lang.name}: script`);
  const block = BLOCK[lang.script];
  check('every hand-set word is written in the script alone',
    Object.values(lang.words).filter((w) => w && !block.test(write(w, lang).replace(/'/g, ''))), []);
  check('and every generated one',
    SAMPLE.flatMap((w) => [w, `${w}s`, `${w}ed`, `${w}ing`]).filter((w) => !block.test(write(word(w, lang), lang).replace(/'/g, ''))), []);
}

console.log('languages: each its own');
check('a word differs between them',
  SAMPLE.filter((w) => new Set(ALL.map((l) => word(w, l))).size < ALL.length), []);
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
check("a name's possessive is the language's", said("it is Valeros's", 'dwarven'), 'ut az Valerosul');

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
    const expected = lang.words.the ? line : (without ?? line);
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

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
