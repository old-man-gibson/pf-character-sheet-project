/** Tests for the pseudo-language generator. Run: node tests/tongues.test.mjs */
import { LANGUAGES, findLanguage, speak, stem, word, write } from '../app/js/tongues.js';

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

console.log('stemmer: endings come off');
check('plural', stem('guards'), { root: 'guard', ending: 's' });
check('past', stem('guarded'), { root: 'guard', ending: 'past' });
check('-ing', stem('guarding'), { root: 'guard', ending: 'prog' });
check('-ies', stem('cities'), { root: 'city', ending: 's' });
check('-es after a hiss', stem('boxes'), { root: 'box', ending: 's' });
check('irregular past', stem('went'), { root: 'go', ending: 'past' });
check('irregular plural', stem('dwarves'), { root: 'dwarf', ending: 's' });
check('king is not k-ing', stem('king'), { root: 'king', ending: '' });
check('glass keeps its s', stem('glass'), { root: 'glass', ending: '' });
check('need is not ne-ed', stem('need'), { root: 'need', ending: '' });
check('nothing is whole', stem('nothing'), { root: 'nothing', ending: '' });

for (const lang of ALL) {
  console.log(`${lang.name}: words`);
  check('the same word every time', SAMPLE.map((w) => word(w, lang)), SAMPLE.map((w) => word(w, lang)));
  check('whatever its case', word('SHADOW', lang), word('shadow', lang));
  check('every word comes out as something', SAMPLE.filter((w) => !word(w, lang)), []);
  check('and mostly as different things', new Set(SAMPLE.map((w) => word(w, lang))).size >= SAMPLE.length - 1, true);

  const set = new Set(Object.values(lang.words).filter(Boolean));
  check('a generated word is never a hand-set one', SAMPLE.filter((w) => set.has(word(w, lang))), []);
  check('a hand-set word is said as set', word('not', lang), lang.words.not);
  check('and takes endings like any other', word('friends', lang).startsWith(lang.words.friend), true);
  check('a form of "be" is the set one', [word('are', lang), word('were', lang)], [lang.words.is, lang.words.was]);

  const root = word('guard', lang);
  check('forms of a word share its root',
    ['guards', 'guarded', 'guarding'].every((w) => word(w, lang).includes(root)), true);
  check('and differ from each other',
    new Set(['guard', 'guards', 'guarded', 'guarding'].map((w) => word(w, lang))).size, 4);
  check('make and making meet', word('making', lang).includes(word('make', lang)), true);
  check('run and running meet', word('running', lang).includes(word('run', lang)), true);

  console.log(`${lang.name}: script`);
  const block = BLOCK[lang.script];
  check('every hand-set word is written in the script alone',
    Object.values(lang.words).filter((w) => w && !block.test(write(w, lang))), []);
  check('and every generated one',
    SAMPLE.flatMap((w) => [w, `${w}s`, `${w}ed`, `${w}ing`]).filter((w) => !block.test(write(word(w, lang), lang))), []);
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
check('nothing in, nothing out', speak('', 'dwarven'), { roman: '', script: '' });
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
check("a possessive 's", said("the king's hall", 'dwarven'), 'karnul garn');
check('a curly apostrophe is the same', said('I don’t', 'dwarven'), 'Ak dun nuk');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
