/** Tests for the languages of the game: there and back. Run: node tests/tongues.test.mjs */
import { LANGUAGES, LOST, MARKS, alphabet, detect, findLanguage, follows, guess, hear, listen, made, ready, voices, speak, stem, word, write } from '../app/js/tongues.js';
import { ENDINGS, analyse, inflect } from '../app/js/tongues-english.js';
import { WORDS } from '../app/js/tongues-words.js';
import { KIN, KIN_MOST, kinship } from '../app/js/tongues-kin.js';

let pass = 0;
let fail = 0;

function check(label, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (ok) { pass++; } else {
    fail++;
    console.log(`  FAIL ${label}\n       expected ${JSON.stringify(expected)}\n            got ${JSON.stringify(actual)}`);
  }
}

/** Every language with words: all but the one that scrambles. */
const ALL = Object.values(LANGUAGES).filter((l) => !l.cipher);
/** Every root some language sets by hand. */
const SET = new Set(ALL.flatMap((l) => Object.keys(l.words)));
/** The languages that come of no other. */
const FIRST = ALL.filter((l) => !l.from);
const LIST = WORDS.split(/\s+/).filter(Boolean);
/** Words nothing sets by hand, so every one of them is generated. */
const SAMPLE = ('sharp trust tankard arrive burn sell guard bridge river shadow whisper carry promise '
  + 'ancient betray journey silver harvest thunder wander remember strange quiet market castle')
  .split(' ');
/** Whether a written word is in the language's own signs and nothing else (bar what joins them). */
const pure = (written, lang) => [...written.replace(/['\- ]/g, '')].every((c) => alphabet(lang).has(c));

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
check('what is said when a roll fails is in it', ['damn', 'hell', 'shit', 'fuck', 'bastard', 'bollocks', 'whoreson', 'knave'].filter((w) => !stem(w)), []);
check('with its forms', [stem('fucking'), stem('bastards')], [{ root: 'fuck', ending: 'prog' }, { root: 'bastard', ending: 's' }]);

for (const lang of ALL) {
  console.log(`${lang.name}: words`);
  check('the same word every time', SAMPLE.map((w) => word(w, lang)), SAMPLE.map((w) => word(w, lang)));
  check('whatever its case', word('SHADOW', lang), word('shadow', lang));
  check('every word comes out as something', SAMPLE.filter((w) => !word(w, lang)), []);
  check('and mostly as different things', new Set(SAMPLE.map((w) => word(w, lang))).size >= SAMPLE.length - 1, true);

  const set = Object.values(lang.words).filter(Boolean);
  check('no two hand-set words are the same', set.length, new Set(set).size);
  check('a generated word is never a hand-set one', SAMPLE.filter((w) => !Object.hasOwn(lang.words, w) && set.includes(word(w, lang))), []);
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
  // The first three in full; the rest one word in nine, which is still two thousand.
  const every = ['dwarven', 'elven', 'infernal'].includes(lang.id) ? 1 : 9;
  for (let n = 0; n < LIST.length; n += every) {
    const root = LIST[n];
    if (SET.has(root) || !word(root, lang)) continue;   // hand-set words, here or in a parent: checked by name below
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
  check('every hand-set word is written in the script alone',
    Object.values(lang.words).filter((w) => w && !pure(write(w, lang), lang)), []);
  check('and every generated one',
    SAMPLE.flatMap((w) => [w, `${w}s`, `${w}ed`, `${w}ing`]).filter((w) => !pure(write(word(w, lang), lang), lang)), []);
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
    if (lang.joiner && /-/.test(line)) continue;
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
check('written in its own letters', /^[\u10A0-\u10C5]+$/.test(write('zarg', 'undercommon')), true);
check('which say which language it is', detect(speak('gold and fire', 'undercommon').script)?.id, 'undercommon');

console.log('the words said most are short');
for (const lang of ALL.filter((l) => !l.from && !Object.hasOwn(l.words, 'not'))) {
  const small = ['not', 'and', 'you', 'they', 'with', 'where'].map((w) => word(w, lang));
  const big = ['remember', 'ancient', 'whisper', 'harvest', 'thunder', 'promise'].map((w) => word(w, lang));
  check(`${lang.name}`, small.join('').length < big.join('').length, true);
}

console.log('families: Goblin, Gnome and Aklo');
const became = (child, w) => {
  const f = LANGUAGES[child].from[0];
  const keys = Object.keys(f.shifts).sort((a, b) => b.length - a.length);
  return word(w, f.language).replace(new RegExp(keys.join('|'), 'g'), (m) => f.shifts[m]);
};
for (const child of ['goblin', 'gnome', 'aklo']) {
  check(`${child}: every word is its parent's, shifted`, SAMPLE.filter((w) => !word(w, child).startsWith(became(child, w))), []);
  check(`${child}: and is not its parent's word`, SAMPLE.filter((w) => word(w, child) === word(w, LANGUAGES[child].from[0].language)).length <= 2, true);
}
check('Goblin is Orc a step up', [word('blood', 'orc'), word('blood', 'goblin')], ['zog', 'suk']);
check('more than one goblin thing is the thing said again', word('bloods', 'goblin'), 'suksuk');
check('Gnome runs longer than Halfling', SAMPLE.map((w) => word(w, 'gnome')).join('').length > SAMPLE.map((w) => word(w, 'halfling')).join('').length * 1.2, true);
check('Aklo is Sylvan gone hard', [word('hello', 'sylvan'), word('hello', 'aklo')], ['aleya', 'aloja']);
check('with no soft sound left in it', SAMPLE.filter((w) => /sh|f|w|y|e|i/.test(word(w, 'aklo'))), []);

console.log('scripts of whole syllables, of pictures, of taps');
check('Tengu is written a syllable to a sign', write('kiruha', 'tengu'), 'キルハ');
check('and a closing n has its own', write('kan', 'tengu'), 'カン');
check('a sound of two signs', write('kyo', 'tengu'), 'キョ');
check('every Tengu word is whole syllables', SAMPLE.filter((w) => /[a-z]/.test(write(word(w, 'tengu'), 'tengu'))), []);
check('Tengu has its own stops', speak('No, no.', 'tengu').script.replace(/[^、。]/g, ''), '、。');
check('which come back as ours', hear(speak('No, no.', 'tengu').script).english, 'No, no.');
check('hieroglyphs are read though each is two units long', hear(speak('death and bone', 'necril').script).english, 'Death and bone');
check('pictures that are not letters are read too', hear(speak('they will not', 'goblin').script).english, 'They will not');
check('taps: a space between letters', write('tok', 'vegepygmy'), '− −−− −•−');
check('and a stroke between words', speak('hunt spore', 'vegepygmy').script.includes(' / '), true);
check('taps are read back', hear(speak('They hunt, and we will not.', 'vegepygmy').script).english, 'They hunt, and we will not.');
check("a name's possessive, in taps", hear(speak("It is Valeros's spore", 'vegepygmy').script).english, "It is Valeros's spore");

console.log('Vegepygmy: nothing is left in our letters');
const tale = '"Run!" said Kyra; the tiefling\'s 12 xyzzyish spores are D\'ziriak\'s (not ours): why?';
const beat = speak(tale, 'vegepygmy');
check('a line is taps and nothing else', /^[•− /]+$/.test(beat.script), true);
check('and comes back with its names, numbers and stops', hear(beat.script).english,
  '"Run!" said Kyra; tiefling\'s 12 xyzzyish spores are D\'ziriak\'s (not ours): why?');
check('so no word is lost, listed or not', beat.unknown, []);
check('a name is spelled behind a mark', speak('I saw Kyra', 'vegepygmy').script.endsWith('•−•− −•− −•−− •−• •−'), true);
check('a word nobody listed behind another', speak('xyzzyish', 'vegepygmy').script.startsWith('••−− −••− '), true);
check('neither mark is a letter', ['•−•−', '••−−'].filter((m) => Object.values(LANGUAGES.vegepygmy.letters).includes(m)), []);
check('a number has its own taps', speak('3', 'vegepygmy').script, '•••−−');
check('a line does not open or close on a stroke', /^[ /]|[ /]$/.test(speak('The spore.', 'vegepygmy').script), false);
check('what it sounds like still has the name in it', beat.roman.includes('Kyra'), true);
check('Treant, written in letters, keeps a name as it is', speak('I saw Kyra', 'treant').script.includes('Kyra'), true);

console.log('immersion: nothing left in our letters, in any language');
const deep = "I saw Kyra and Valeros's 12 xyzzyish swords. We saw D'ziriak sell 305!";
for (const lang of ALL.filter((l) => !l.spell)) {
  const there = speak(deep, lang, { immersion: true });
  const got = hear(there.script).english;
  check(`${lang.name}: no letter or number of ours is written`, /[A-Za-z0-9]/.test(there.script), false);
  check(`${lang.name}: and every name, number and unlisted word comes back`,
    ['Kyra', "Valeros's", '12', 'xyzzyish', "D'ziriak", '305'].filter((w) => !got.includes(w)), []);
  check(`${lang.name}: so nothing is unknown`, [there.unknown, hear(there.script).unknown], [[], []]);
  check(`${lang.name}: and the rest is as it is without`, got, hear(speak(deep, lang).script).english.replace(LOST, 'xyzzyish'));
  check(`${lang.name}: the line still says which language it is`, detect(there.script)?.id, lang.id);
  const abc = [...'abcdefghijklmnopqrstuvwxyz'].map((c) => lang.latin?.[c] ?? lang.letters[c] ?? lang.abugida?.consonants[c] ?? lang.abugida?.vowels[c]?.[0]);
  check(`${lang.name}: each letter of ours has a sign of its own`, [abc.includes(undefined), new Set(abc).size], [false, 26]);
  check(`${lang.name}: what is said aloud keeps its names and numbers`, ['Kyra', 'Valeros', '12', '305'].filter((w) => !there.roman.includes(w)), []);
  check(`${lang.name}: and reads back whole as well`, hear(there.roman, lang).english, got);
}
check('a name is spelled letter for letter', speak('I saw Kyra', 'dwarven', { immersion: true }).script.endsWith(`${MARKS.name}ᚲᚤᚱᚨ`), true);
check('without it a name stands as written', speak('I saw Kyra', 'dwarven').script.endsWith(' Kyra'), true);
check('a word with an apostrophe that opens a sentence', hear(speak("D'ziriak is here.", 'elven', { immersion: true }).script).english, "D'ziriak is here.");
check('a name alone on a line', hear(speak('Kyra!', 'elven', { immersion: true, names: ['Kyra'] }).script).english, 'Kyra!');
check('Protean and Vegepygmy were immersed already', ['protean', 'vegepygmy'].map((id) => /[A-Za-z0-9]/.test(speak(deep, id, { immersion: true }).script)), [false, false]);

console.log('Treant and Vegepygmy grow a thought together');
for (const id of ['treant', 'vegepygmy']) {
  const there = speak('They will not sell it, and we guard gold.', id);
  check(`${id}: no word stands alone`, / /.test(there.roman.replace(/, /g, '')), false);
  check(`${id}: joined with the same mark`, there.roman.split('-').length, 8);
  check(`${id}: and comes apart again`, hear(there.roman, id).english, 'They will not sell it, and we guard gold.');
  check(`${id}: from its script too`, hear(there.script).english, 'They will not sell it, and we guard gold.');
  check(`${id}: an ending goes on the front`, word('guards', id).endsWith(word('guard', id)) && word('guards', id) !== word('guard', id), true);
  check(`${id}: a name inside`, hear(speak("I saw Valeros's gold", id).roman, id).english, "I saw Valeros's gold");
}
check('a joined English word comes back as two', hear(speak('a well-known tree', 'treant').script).english, 'Well known tree');

console.log('Protean: scrambled afresh, and read all the same');
const secret = "The dwarves guard their gold; I don't trust Valeros. 3 axes!";
const once = speak(secret, 'protean');
const twice = speak(secret, 'protean', { seed: (alphabet('protean').size, 77) });
check('it comes back exactly, names and all', hear(once.script).english, secret);
check('from another scrambling too', hear(twice.script, 'protean').english, secret);
check('the same line is not the same twice', speak(secret, 'protean', { seed: 1 }).script !== speak(secret, 'protean', { seed: 2 }).script, true);
check('but a seed fixes it', speak(secret, 'protean', { seed: 9 }).script, speak(secret, 'protean', { seed: 9 }).script);
check('nothing of the English shows', /[A-Za-z0-9]/.test(once.script), false);
check('not even the length of a word', once.script.split(' ').map((w) => [...w].length).join() !== secret.split(' ').map((w) => w.length).join(), true);
check('it is written in 256 signs', alphabet('protean').size, 256);
check('which say which language it is', detect(once.script)?.id, 'protean');
check('its gaps mean nothing', hear(once.script.replace(/ /g, '')).english, secret);
check('what it sounds like is not it', hear(once.roman, 'protean'), { english: LOST, unknown: [once.roman] });
check('letters beyond ours survive', hear(speak('naïve café ☕', 'protean').script).english, 'naïve café ☕');
check('nothing in, nothing out', [speak('', 'protean').script, hear('', 'protean').english], ['', '']);
let wordless = false;
try { word('gold', 'protean'); } catch { wordless = true; }
check('it has no words to ask for', wordless, true);

console.log('the rest: forty in all');
check('forty languages', Object.keys(LANGUAGES).length, 40);
for (const child of ['cyclops', 'grippli', 'vishkanya']) {
  check(`${child}: every word is its parent's, shifted`, SAMPLE.filter((w) => !word(w, child).startsWith(became(child, w))), []);
}
check('the four elemental tongues share nothing', ['aquan', 'auran', 'ignan', 'terran'].some((id) => LANGUAGES[id].from), false);
check('and sound nothing alike', new Set(['aquan', 'auran', 'ignan', 'terran'].map((id) => word('water', id))).size, 4);
check('Giant runes are not Dwarven runes', [...alphabet('giant')].filter((c) => alphabet('dwarven').has(c)), []);

console.log('scripts that are not a sign to a sound');
check('a block is built of its sounds', write('han', 'samsaran'), '한');
check('a closing sound opens the next block if a vowel follows', write('hana', 'samsaran'), '하나');
check('a block with no opening sound', write('an', 'samsaran'), '안');
check('every Samsaran word is whole blocks', SAMPLE.flatMap((w) => [w, `${w}s`, `${w}ed`, `${w}ing`]).filter((w) => !/^[가-힣]+$/.test(write(word(w, 'samsaran'), 'samsaran'))), []);
check('a consonant carries its vowel as a mark', write('ki', 'vanaran'), 'कि');
check('its own vowel is not written', write('ka', 'vanaran'), 'क');
check('a consonant alone is marked as alone', write('k', 'vanaran'), 'क्');
check('a vowel alone has its own letter', write('i', 'vanaran'), 'इ');
check('a closing consonant has its own sign in Celestial', [...write('lal', 'celestial')].length, 2);
check('Terran is whole syllables', [...write('gudu', 'terran')].length, 2);
check('Rougarou runs right to left, and is the same text', [LANGUAGES.rougarou.rtl, hear(speak('The wolf will howl.', 'rougarou').script).english], [true, 'Wolf will howl.']);

console.log('who is there: a line is only English to someone who follows it');
const overheard = speak('They will not sell the gold.', 'infernal').script;
const dwarf = { known: ['Common', 'Dwarven', 'Undercommon'] };
check('a language they have', follows('dwarven', dwarf), true);
check('one they do not', follows('infernal', dwarf), false);
check('a name that is no language here is passed over', follows('dwarven', { known: ['Common', 'Klingon', 'Dwarven'] }), true);
check('names as a sheet writes them', ['d\'ziriak', 'DARK FOLK', ' Dwarvish '].map((n) => findLanguage(n)?.id), ['dziriak', 'darkfolk', 'dwarven']);
check('or all on one line', follows('elven', { known: 'Common, Elven; Sylvan' }), true);
check('someone with nothing follows nothing', [follows('dwarven'), follows('dwarven', {})], [false, false]);
check('a line they do not follow gives no English', listen(overheard, dwarf),
  { language: 'infernal', understood: false, english: null, unknown: [] });
check('one they do, does', listen(overheard, { known: ['Infernal'] }),
  { language: 'infernal', understood: true, english: 'They will not sell gold.', unknown: [] });
check('comprehend languages: follows everything', listen(overheard, { known: [], understandsAll: true }).english, 'They will not sell gold.');
check('but says only what they have', voices({ known: ['Dwarven'], understandsAll: true }).map((l) => l.id), ['dwarven']);
check('tongues and truespeech: says everything', voices({ speaksAll: true }).length, 40);
check('and so follows everything', listen(overheard, { speaksAll: true }).understood, true);
check('every language, with either', Object.values(LANGUAGES).filter((l) => !follows(l, { understandsAll: true }) || !follows(l, { speaksAll: true })), []);
check('Protean too', listen(speak('a secret', 'protean').script, { understandsAll: true }).english, 'a secret');
check('what they can say is what they have', voices(dwarf).map((l) => l.id), ['dwarven', 'undercommon']);
check('a line in our letters is found among the languages they have', listen('zarg ok zund', dwarf).english, 'Gold and fire');
check('and is nothing to someone who has none of them', listen('zarg ok zund', { known: ['Elven', 'Infernal'] }), { language: null, understood: false, english: null, unknown: [] });

console.log('a line in our letters says what it is by its words');
const plainly = (line, id) => speak(line, id).roman;
check('a sentence finds its language', ['dwarven', 'elven', 'infernal', 'orc'].map((id) => guess(plainly('They will not sell the gold to us.', id), ['dwarven', 'elven', 'infernal', 'orc'])?.id), ['dwarven', 'elven', 'infernal', 'orc']);
check('names in it do not hide it', guess(plainly('I saw Kyra and Valeros with the king.', 'elven'), ['dwarven', 'elven'])?.id, 'elven');
check('English is none of them', guess('They will not sell the gold to us.', ['dwarven', 'elven', 'infernal']), null);
check('nor is nothing', [guess('', ['dwarven']), guess('12!', ['dwarven'])], [null, null]);
check('a word two cousins share is not told apart', guess(word('gold', 'dwarven'), ['dwarven', 'undercommon']), null);
check('but a line of theirs is', guess(plainly('They will not sell the gold to us.', 'undercommon'), ['dwarven', 'undercommon', 'elven'])?.id, 'undercommon');
check('Protean has no words to find', guess(plainly('gold and fire', 'dwarven'), ['protean']), null);
check('with immersion, a word the dictionary lacks is said as it is, behind the mark', speak('the xyzzyish gold', 'dwarven', { immersion: true }).roman, `${MARKS.word}xyzzyish zarg`);
check('and comes back', hear(speak('The xyzzyish gold and 3 tieflings.', 'dwarven', { immersion: true }).roman, 'dwarven').english, 'Xyzzyish gold and 3 tieflings.');
check('without it, such a word in our letters is lost and not passed off as a name', hear(speak('gold and xyzzyish fire', 'dwarven').roman, 'dwarven'),
  { english: `Gold and ${LOST} fire`, unknown: [word('xyzzyish', 'dwarven')] });
check('while a name stands', hear('zarg ok Kyra', 'dwarven').english, 'Gold and Kyra');
check('and is then followed or not like any other', [listen('zarg ok zund', dwarf, 'dwarven').english, listen('zarg ok zund', { known: ['Elven'] }, 'dwarven').understood], ['Gold and fire', false]);

console.log('the sheet: who a character is to the languages');
{
  const { blankDocument } = await import('../app/js/convert.js');
  const { Character } = await import('../app/js/model.js');
  const { speaker, tonguesBox, TONGUES } = await import('../app/js/ui/tongues-box.js');
  const c = new Character(blankDocument('tongues-test'));
  check('a new character speaks nothing yet', speaker(c), { known: [], understandsAll: false, speaksAll: false });
  c.set('identity.nativeLanguages', 'Common, Dwarven');
  c.set('identity.languages', ['Elven', ' ', 'Dark Folk']);
  check('native languages and learned ones, blanks left out', speaker(c).known, ['Common', 'Dwarven', 'Elven', 'Dark Folk']);
  check('which is what it can say a line in', voices(speaker(c)).map((l) => l.id), ['dwarven', 'elven', 'darkfolk']);
  check('and what it follows', [follows('elven', speaker(c)), follows('infernal', speaker(c))], [true, false]);
  c.set('identity.tongues', 'understand');
  check('comprehend languages: follows any, says its own', [follows('infernal', speaker(c)), voices(speaker(c)).length], [true, 3]);
  c.set('identity.tongues', 'speak');
  check('tongues: says any', [follows('infernal', speaker(c)), voices(speaker(c)).length], [true, 40]);
  check('the panel offers exactly those two', TONGUES.map(([v]) => v), ['understand', 'speak']);
  check('the panel draws a button, and none of the engine', [/<button data-view data-tongues-open/.test(tonguesBox(c)), /textarea|select/.test(tonguesBox(c))], [true, false]);

  console.log('the sheet: a font for every script that wants one');
  const { FONTS, fontFiles, fontFor } = await import('../app/js/ui/tongues-box.js');
  const { existsSync, readdirSync } = await import('node:fs');
  const folder = new URL('../app/vendor/noto/', import.meta.url);
  const scripts = [...new Set(Object.values(LANGUAGES).map((l) => l.script))];
  check('every script says which fonts it wants, if any', scripts.filter((sc) => !Array.isArray(FONTS[sc])), []);
  check('and no script is named that no language is written in', Object.keys(FONTS).filter((sc) => !scripts.includes(sc)), []);
  const files = [...new Set(Object.values(FONTS).flat())];
  check('every font named is in the folder', files.filter((f) => !existsSync(new URL(`${f}.woff2`, folder))), []);
  check('and the folder holds no font nothing names', readdirSync(folder).filter((f) => f.endsWith('.woff2') && !files.includes(f.slice(0, -6))), []);
  check('with its licence', existsSync(new URL('OFL.txt', folder)), true);
  check('opening the dialog wants the fonts of the languages the character has', fontFiles(voices({ known: speaker(c).known })), ['runic', 'georgian', 'caucasian-albanian']);
  check('and no more of them for a character who can say anything', fontFiles(voices({ known: ['Dwarven'] })), ['runic']);
  check('two languages in one script want its font once', fontFiles(voices({ known: ['Dwarven', 'Giant', 'Tengu'] })), ['runic']);
  check('where there is no page there is nothing to load', await fontFor(undefined, LANGUAGES.dwarven), '');
  check('a script every device draws asks for nothing', await fontFor({ fonts: {} }, LANGUAGES.tengu), '');
  c.set('identity.tongues', '');
  check('set back to nothing', speaker(c).speaksAll, false);
}

console.log('telling a spoken line without making every dictionary');
{
  const { execFileSync } = await import('node:child_process');
  const fresh = (code) => JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e',
    `import * as T from ${JSON.stringify(new URL('../app/js/tongues.js', import.meta.url).href)}; const out = await (async () => { ${code} })(); console.log(JSON.stringify(out));`], { encoding: 'utf8' }));
  const told = fresh(`
    const line = T.speak('They will not sell the gold to us, and I saw Kyra with the king.', 'draconic').roman;
    const before = T.made();
    const t = Date.now();
    const found = T.guess(line, undefined, { quick: true });
    return { before, found: found && found.id, after: T.made(), ms: Date.now() - t };`);
  check('saying the line made one dictionary', told.before, ['draconic']);
  check('and out of forty its language was told', told.found, 'draconic');
  check('by making no other', told.after, ['draconic']);
  const cousins = fresh(`
    const line = T.speak('They will not sell the gold to us.', 'abyssal').roman;
    const found = T.guess(line, undefined, { quick: true });
    return { found: found && found.id, made: T.made().sort() };`);
  check('a cousin is told from its parent', cousins.found, 'abyssal');
  check('by making only theirs', cousins.made, ['abyssal', 'infernal']);
  const shout = fresh(`
    const line = T.speak('Gold!', 'orc').roman;
    return { quick: T.guess(line, undefined, { quick: true }), slow: (T.guess(line) || {}).id || null, made: T.made().length };`);
  check('a line with none of the common words is not told cheaply', shout.quick, null);
  check('and has every language looked through when asked', [shout.slow, shout.made > 30], ['orc', true]);
  const warmed = fresh(`const before = T.made(); T.ready('elven'); T.ready('protean'); return { before, after: T.made() };`);
  check('a dictionary can be made ahead of its first line', warmed, { before: [], after: ['elven'] });
}
const everyLine = ALL.map((l) => [l.id, guess(speak('They will not sell the gold to us, and I saw Kyra with the king.', l).roman)?.id]);
check('every language is told from all the rest by a spoken line', everyLine.filter(([id, got]) => id !== got), []);
check('ready and made agree', [ready('dwarven'), made().includes('dwarven')], [true, true]);

console.log('every script says which language it is');
const EVERY = Object.values(LANGUAGES);
check('all of them', EVERY.map((l) => detect(speak('They will not sell gold and fire.', l).script)?.id), EVERY.map((l) => l.id));
check('no two share a sign, but Infernal and Abyssal',
  EVERY.flatMap((a, i) => EVERY.slice(i + 1).filter((b) => [...alphabet(a)].some((c) => alphabet(b).has(c))).map((b) => `${a.id}/${b.id}`)),
  ['infernal/abyssal']);

console.log('\nrelated languages: partly understood, where a campaign has it');
{
  const line = 'The dwarves guard their gold under the mountain, and we will not sell it to strangers who betray our trust.';
  const long = `${line} ${SAMPLE.join(' ')}. ${LIST.slice(200, 500).join(' ')}.`;
  const words = (text) => text.match(/‹\?›|[^\s.,]+/g);
  check('every pair names two languages with words', Object.entries(KIN).flatMap(([a, to]) => [a, ...Object.keys(to)])
    .filter((id) => !LANGUAGES[id] || LANGUAGES[id].cipher), []);
  check('every share is some and not all', Object.values(KIN).flatMap((to) => Object.values(to)).filter((n) => !(n > 0 && n < KIN_MOST)), []);
  check('every language that comes of another is near it, both ways',
    ALL.filter((l) => l.from).flatMap((l) => l.from.flatMap((f) => [[l.id, f.language], [f.language, l.id]]))
      .filter(([a, b]) => !kinship(a, b)).map((p) => p.join('<')), []);
  check('strangers share nothing', kinship('dwarven', 'elven'), 0);
  for (const [listener, to] of Object.entries(KIN)) {
    for (const spoken of Object.keys(to)) {
      const pair = `${spoken} to ${listener}`;
      const said = speak(long, spoken);
      const full = hear(said.script, spoken).english;
      const who = { known: [LANGUAGES[listener].name] };
      check(`${pair}: nothing without the rule`, listen(said.script, who), { language: spoken, understood: false, english: null, unknown: [] });
      const got = listen(said.script, { ...who, related: { gaps: true } });
      check(`${pair}: partly, through theirs`, [got.understood, got.partly, got.through, got.language], [false, true, listener, spoken]);
      const [theirs, whole] = [words(got.english), words(full)];
      check(`${pair}: a word for a word`, theirs.length, whole.length);
      const wrong = theirs.filter((w, i) => w !== LOST && w.toLowerCase() !== whole[i].toLowerCase());
      check(`${pair}: what comes through is what was said`, wrong, []);
      const gaps = theirs.filter((w) => w === LOST).length;
      check(`${pair}: and the gaps are counted`, got.missed, gaps);
      const share = 100 - (gaps * 100) / theirs.length;
      check(`${pair}: about its share (${Math.round(share)} of ${to[spoken]})`, Math.abs(share - to[spoken]) < 12, true);
      check(`${pair}: the same every time`, listen(said.script, { ...who, related: { gaps: true } }).english, got.english);
      check(`${pair}: spoken or written`, listen(said.roman, { ...who, related: { gaps: true } }, spoken).english, got.english);
      // Learning adds words and takes none away.
      const better = words(listen(said.script, { ...who, related: { gaps: true, bonus: 20 } }).english);
      check(`${pair}: learning only adds`, theirs.filter((w, i) => w !== LOST && better[i] === LOST), []);
      check(`${pair}: and does add`, better.filter((w) => w === LOST).length < gaps, true);
      const most = words(listen(said.script, { ...who, related: { gaps: true, bonus: 500 } }).english);
      check(`${pair}: never all of it`, most.includes(LOST), true);
      // Where learning counts, half the share for none of it, and ten ranks' worth brings most of it back.
      const lost = (r) => words(listen(said.script, { ...who, related: { gaps: true, ...r } }).english).map((w) => w === LOST);
      const [half, ten] = [lost({ start: 0.5 }), lost({ start: 0.5, bonus: 20 })];
      const halfShare = 100 - (half.filter(Boolean).length * 100) / half.length;
      check(`${pair}: untrained, about half of it (${Math.round(halfShare)} of ${to[spoken] / 2})`, Math.abs(halfShare - to[spoken] / 2) < 10, true);
      check(`${pair}: untrained hears nothing the whole share does not`, half.filter((gone, i) => !gone && theirs[i] === LOST), []);
      check(`${pair}: and ten ranks add to it`, [ten.filter((gone, i) => gone && !half[i]), ten.filter(Boolean).length < half.filter(Boolean).length], [[], true]);
      // Without gaps the word stands as heard; misheard ones are words, and unmarked.
      const heard = listen(said.script, { ...who, related: {} });
      check(`${pair}: no gaps, the same words missed`, [heard.english.includes(LOST), heard.missed], [false, gaps]);
      const mis = listen(said.script, { ...who, related: { gaps: true, wrong: true } });
      const misheard = words(mis.english);
      check(`${pair}: misheard, a word for a word`, misheard.length, whole.length);
      check(`${pair}: only missed words are misheard`, theirs.filter((w, i) => w !== LOST && misheard[i] !== w), []);
      const swapped = theirs.filter((w, i) => w === LOST && misheard[i] !== LOST).length;
      check(`${pair}: about a third of them`, swapped > gaps * 0.2 && swapped < gaps * 0.5, true);
      check(`${pair}: and not counted as missed`, mis.missed, gaps - swapped);
      check(`${pair}: for the wrong word`, theirs.filter((w, i) => w === LOST && misheard[i].toLowerCase() === whole[i].toLowerCase()), []);
      // Someone who has the language is not touched by any of it.
      check(`${pair}: a speaker still has every word`, listen(said.script, { known: [LANGUAGES[spoken].name, LANGUAGES[listener].name], related: { gaps: true, wrong: true } }).english, full);
    }
  }
  const under = speak(line, 'undercommon');
  check('a dwarf in Undercommon hears the Dwarven', listen(under.script, { known: ['Dwarven'], related: { gaps: true, bonus: 10 } }).english,
    '‹?› dwarves guard ‹?› gold ‹?› ‹?› mountain, ‹?› ‹?› ‹?› not sell ‹?› ‹?› ‹?› ‹?› betray ‹?› ‹?›.');
  const both = words(listen(under.script, { known: ['Dwarven', 'Elven'], related: { gaps: true } }).english);
  const [dwarf, elf] = ['Dwarven', 'Elven'].map((l) => words(listen(under.script, { known: [l], related: { gaps: true } }).english));
  check('two relatives: what either makes out', both.map((w) => w === LOST), dwarf.map((w, i) => w === LOST && elf[i] === LOST));
  check('read by the nearer', listen(under.script, { known: ['Dwarven', 'Elven'], related: { gaps: true } }).through, 'elven');
  check('a stranger still gets nothing', listen(under.script, { known: ['Orc'], related: { gaps: true } }),
    { language: 'undercommon', understood: false, english: null, unknown: [] });
  check('names come through', listen(speak('Then Valeros will betray Merisiel.', 'abyssal').script, { known: ['Infernal'], related: { gaps: true } }).english
    .match(/Valeros|Merisiel/g), ['Valeros', 'Merisiel']);
  check('a spoken line in a relative is told for what it is', listen(speak(line, 'abyssal').roman, { known: ['Infernal'], related: { gaps: true } }).language, 'abyssal');
  check('and not without the rule', listen(speak(line, 'abyssal').roman, { known: ['Infernal'] }).understood, false);
  check('comprehend languages has every word, rule or no', listen(under.script, { known: ['Dwarven'], understandsAll: true, related: { gaps: true } }).english,
    hear(under.script).english);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
