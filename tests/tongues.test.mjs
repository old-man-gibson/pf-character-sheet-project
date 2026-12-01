/** Tests for the languages of the game: there and back. Run: node tests/tongues.test.mjs */
import { GRAMMARS, LANGUAGES, LOST, MARKS, alphabet, borrowed, built, detect, forget, gloss, findLanguage, follows, guess, hear, listen, made, ready, voices, speak, stem, word, write } from '../app/js/tongues.js';
import { AFFIXES, ENDINGS, STRONG, analyse, build, inflect, parts, roles, shape } from '../app/js/tongues-english.js';
import { KINDS, WORDS } from '../app/js/tongues-words.js';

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
  // Whole in it, but where the ending goes inside the word (D'ziriak's plural).
  const whole = (form, bare) => (lang.endings.s.within ? form.length > bare.length && form[0] === bare[0] : form.includes(bare));
  check('and takes endings like any other', word('friends', lang) !== word('friend', lang) && whole(word('friends', lang), word('friend', lang)), true);
  check('a word nobody listed still gets one, the same every time', word('xyzzyish', lang), word('xyzzyish', lang));

  const root = word('guard', lang);
  check('forms of a word share its root',
    ['guards', 'guarded', 'guarding'].every((w) => (lang.endings.s.within && w === 'guards' ? word(w, lang).length > root.length : word(w, lang).includes(root))), true);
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
check('longest spelling first', write('shta', 'infernal'), 'ⱋⰰ');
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
// Infernal puts its verb last, with a mark for how far it went.
check("it's", [said("it's here", 'infernal').split(' ').slice(0, 2).join(' '), speak("it's here", 'infernal', { plain: true }).roman], ['ox xir', 'ox es xir']);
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
check('said aloud it comes back too', hear(once.roman, 'protean').english, secret);
check('what is said is syllables in our letters, and nothing of the English', [/^[A-Za-z ]+$/.test(once.roman), /dwarves|gold|Valeros/i.test(once.roman)], [true, false]);
check('said and written are the one scrambling', hear(twice.roman, 'protean').english, hear(twice.script).english);
check('said, its gaps mean nothing either', hear(once.roman.replace(/ /g, ''), 'protean').english, secret);
check('and it is not the same twice', speak(secret, 'protean', { seed: 1 }).roman !== speak(secret, 'protean', { seed: 2 }).roman, true);
check('someone who has it knows it when they hear it', listen(once.roman, { known: 'Protean, Dwarven' }), { language: 'protean', understood: true, english: secret, unknown: [] });
check('someone who has not hears nothing in it', listen(once.roman, { known: 'Dwarven' }).understood, false);
check('a line of another language is not taken for it', listen(speak('They will not sell the gold.', 'dwarven').roman, { known: 'Protean, Dwarven' }).language, 'dwarven');
check('nothing said is nothing', speak('', 'protean'), { roman: '', script: '', unknown: [] });
check('ordinary words said in its name are not it', hear('hello there friend', 'protean'), { english: LOST, unknown: ['hello there friend'] });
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

console.log('English: a word built on another');
{
  const known = (w) => LIST.includes(w);
  const on = (w) => { const a = parts(w, known); return a ? `${a.base}+${a.affix}` : null; };
  check('on the front', ['unkind', 'rebuild', 'dislike', 'misuse', 'nonstop'].map(on),
    ['kind+un', 'build+re', 'like+dis', 'use+mis', 'stop+non']);
  check('on the back', ['kindness', 'hopeful', 'hopeless', 'breakable', 'kindly'].map(on),
    ['kind+ness', 'hope+ful', 'hope+less', 'break+able', 'kind+ly']);
  check('the spelling gives way as English has it', ['happiness', 'beautiful', 'penniless', 'lovable', 'reliable', 'simply', 'fully', 'magically'].map(on),
    ['happy+ness', 'beauty+ful', 'penny+less', 'love+able', 'rely+able', 'simple+ly', 'full+ly', 'magical+ly']);
  check('one on another', [on('unkindness'), on('unkind')], ['unkind+ness', 'kind+un']);
  check('an -er is comparing where there is an -est', [on('kinder'), on('kindest'), on('bigger')], ['kind+more', 'kind+most', 'big+more']);
  check('and the one who does it where there is not', [on('hunter'), on('writer'), on('diver')], ['hunt+er', 'write+er', 'dive+er']);
  check('a word that only looks built is whole', ['number', 'mother', 'corner', 'republic', 'business', 'early', 'forest', 'union', 'under'].map(on),
    [null, null, null, null, null, null, null, null, null]);
  check('only what builds back the same is taken apart', parts('truely', (w) => w === 'true'), null);
  check('built again', [build('happy', 'ness'), build('big', 'most'), build('true', 'ly'), build('do', 'un')], ['happiness', 'biggest', 'truly', 'undo']);
  check('every built word on the list builds back', LIST.filter((w) => { const a = parts(w, known); return a && build(a.base, a.affix) !== w; }), []);
  check('the rarer words that are built are known now', ['unwisely', 'roamer', 'regally', 'burliness'].filter((w) => !stem(w)), []);
}

console.log('grammars: every language has one, and they are few');
check('each language with words names a grammar there is', ALL.filter((l) => !GRAMMARS[l.grammar]).map((l) => l.id), []);
check('and the one without words has none', LANGUAGES.protean.grammar, undefined);
check('well under twenty', new Set(ALL.map((l) => l.grammar)).size, Object.keys(GRAMMARS).length);
check('eighteen of them', Object.keys(GRAMMARS).length, 18);
check('each made on the lines of something', Object.values(GRAMMARS).filter((g) => !g.like), []);
check('kin share one', [['orc', 'goblin', 'gnoll'], ['gnome', 'halfling'], ['sylvan', 'aklo'], ['treant', 'vegepygmy'], ['infernal', 'abyssal'], ['elven', 'undercommon']]
  .filter((kin) => new Set(kin.map((id) => LANGUAGES[id].grammar)).size !== 1), []);
check('the four elements share none', new Set(['aquan', 'auran', 'ignan', 'terran'].map((id) => LANGUAGES[id].grammar)).size, 4);
check('Draconic and D\'ziriak are each alone', ALL.filter((l) => ['draconic', 'hive'].includes(l.grammar)).map((l) => l.id), ['dziriak', 'draconic']);

console.log('a word built on another is built on its word');
{
  const BUILT = LIST.filter((w) => parts(w, (r) => LIST.includes(r)));
  const FAMILY = ['unkind', 'kindness', 'unkindness', 'kinder', 'kindest', 'kindly'];
  for (const lang of ALL) {
    // Where the built word was already something else it has a word of its own; that must stay rare.
    const alone = BUILT.filter((w) => !built(w, lang)).length;
    check(`${lang.name}: nearly every built word is built there too`, alone * 50 < BUILT.length, true);
    check(`${lang.name}: one on another`, [built('unkindness', lang), built('unkind', lang)],
      [{ base: 'unkind', affix: 'ness' }, { base: 'kind', affix: 'un' }]);
    check(`${lang.name}: a word that stands alone is built on nothing`, [built('kind', lang), built('number', lang), built('xyzzy', lang)], [null, null, null]);
    check(`${lang.name}: the family are all different words`, new Set(['kind', ...FAMILY].map((w) => word(w, lang))).size, 7);
    check(`${lang.name}: and all come back`, FAMILY.filter((w) => hear(word(w, lang), lang).english.toLowerCase() !== w
      || hear(write(word(w, lang), lang), lang).english.toLowerCase() !== w), []);
    check(`${lang.name}: with an ending on as well`, ['hunters', 'unkindest', 'rebuilding', 'kindnesses'].filter((w) => hear(word(w, lang), lang).english.toLowerCase() !== w), []);
  }
  const say = (w, id) => word(w, id);
  check('behind the word, in most', say('kindness', 'infernal').startsWith(say('kind', 'infernal')), true);
  check('and on the front where English has it there', say('unkind', 'infernal').endsWith(say('kind', 'infernal')), true);
  check('Elven puts everything behind', FAMILY.filter((w) => !say(w, 'elven').startsWith(say('kind', 'elven'))), []);
  check('Ignan puts everything on the front', FAMILY.filter((w) => !say(w, 'ignan').endsWith(say('kind', 'ignan'))), []);
  check('Auran builds with its own words', [say('unkind', 'auran'), say('hunter', 'auran')],
    [say('not', 'auran') + say('kind', 'auran'), say('hunt', 'auran') + say('person', 'auran')]);
  check('Dwarven has "without" and "full" for words', [say('hopeless', 'dwarven'), say('hopeful', 'dwarven')],
    [say('hope', 'dwarven') + say('without', 'dwarven'), say('hope', 'dwarven') + say('full', 'dwarven')]);
  check('Aquan says a thing twice for the most of it', say('kindest', 'aquan'), say('kind', 'aquan').repeat(2));
  check('Celestial puts a piece on either side', (() => { const [k, n] = [say('kind', 'celestial'), say('kindness', 'celestial')]; return n.indexOf(k) > 0 && n.indexOf(k) + k.length < n.length; })(), true);
  check('D\'ziriak opens the word and puts it inside', (() => { const [h, n] = [say('hunt', 'dziriak'), say('hunter', 'dziriak')]; return !n.includes(h) && n[0] === h[0] && n.at(-1) === h.at(-1); })(), true);
  check('Sylvan softens what follows a thing on the front', (() => {
    const hit = LIST.find((w) => built(w, 'sylvan')?.affix === 'un' && /^[ptk]/.test(say(built(w, 'sylvan').base, 'sylvan')));
    const base = say(built(hit, 'sylvan').base, 'sylvan');
    return say(hit, 'sylvan').endsWith({ p: 'b', t: 'd', k: 'g' }[base[0]] + base.slice(1));
  })(), true);
  // Both have more than one way to build a word; one of Goblin's is one of Orc's with the sounds shifted.
  const tails = (id) => new Set(BUILT.filter((w) => built(w, id)?.affix === 'ness').map((w) => say(w, id).slice(say(built(w, id).base, id).length)));
  check('Goblin\'s affixes are Orc\'s, shifted as its words are', [...tails('orc')].some((tail) => tails('goblin').has(tail.replace(/k|g|t|d|b|z|u|i|o/g, (m) => LANGUAGES.goblin.from[0].shifts[m]))), true);
  check('Abyssal has two of each, and a word takes either', new Set(BUILT.filter((w) => built(w, 'abyssal')?.affix === 'ness')
    .map((w) => say(w, 'abyssal').slice(say(built(w, 'abyssal').base, 'abyssal').length))).size > 1, true);
  check('where Infernal has the one', new Set(['kindness', 'darkness', 'weakness', 'sadness']
    .map((w) => say(w, 'infernal').slice(say(built(w, 'infernal').base, 'infernal').length))).size, 1);
  check('a line with built words in it comes back', hear(speak('Their hunters were unkind, and their kindness was hopeless.', 'draconic').script).english,
    'Their hunters were unkind, and their kindness was hopeless.');
  check('every affix has a place in every grammar', Object.values(GRAMMARS).flatMap((g) => ['front', 'wrap', 'within', 'twice', 'half']
    .flatMap((place) => (g[place] ?? '').split(' ').filter(Boolean))).filter((a) => !AFFIXES.includes(a)), []);
}

console.log('English: what each word of a clause is doing');
{
  const FIGURES = KINDS.replace(/\s+/g, '');
  const kind = new Map(LIST.map((w, i) => [w, Number(FIGURES[i])]));
  check('a figure to every word', FIGURES.length, LIST.length);
  check('verbs, nouns and adjectives', ['guard', 'gold', 'dark', 'open', 'quickly', 'kindness', 'hunter', 'beautiful', 'dwarf'].map((w) => kind.get(w)), [3, 2, 4, 7, 0, 2, 2, 4, 3]);
  const clause = (line) => line.split(' ').map((x) => {
    const name = /^[A-Z]/.test(x) && x !== 'I';
    const a = name ? null : stem(x);
    return { word: x.toLowerCase(), name, kind: a ? kind.get(a.root) : undefined, ending: a?.ending ?? '' };
  });
  const read = (line) => { const given = roles(clause(line)); return { given: given.join(' '), ...shape(given) }; };
  check('the verb between who acts and what is acted on', read('the dwarves guard their gold'),
    { given: 'the noun verb the noun', verb: 2, subject: [0, 2], object: [3, 5] });
  check('a word that is a verb and a noun is a noun after "the"', read('the guards fire arrows').given, 'the noun verb noun');
  check('an adjective before its noun', read('I saw the dark forest'), { given: 'i verb the adjective noun', verb: 1, subject: [0, 1], object: [2, 5] });
  check('a past is a verb whatever went before', read('the old king gave the hunter a sword').verb, 3);
  check('a helping verb and its verb', read('we will not sell gold'), { given: 'i will not verb noun', verb: 3, subject: [0, 1], object: [4, 5] });
  check('an order opens on its verb', read('guard the gate'), { given: 'verb the noun', verb: 0, subject: null, object: [1, 3] });
  check('a name is a noun', read('Valeros opened the heavy door with a key'), { given: 'noun verb the adjective noun in the noun', verb: 1, subject: [0, 1], object: [2, 5] });
  check('nothing after a preposition is acted on', read('the dragon sleeps under the mountain').object, null);
  check('where there is only a helping verb, that is the verb', read('she is kind'), { given: 'i will adjective', verb: 1, subject: [0, 1], object: null });
  check('no verb at all', shape(roles(clause('the old king'))), { verb: null, subject: null, object: null });
  check('what is acted on may be two things', read('the dragons took the women and children'), { given: 'the noun verb the noun and noun', verb: 2, subject: [0, 2], object: [3, 7] });
  check('and so may who acts', read('the king and the queen guard the gate').subject, [0, 5]);
}

console.log('a sentence, the grammar\'s way');
{
  const LINES = `The old king gave the hunter a silver sword. We will not sell gold in the dark forest. Do you know the way? The dwarves guard their gold.
    The hero opened the heavy door with a key. She is kind. I saw the dark forest. They are hunting wolves in the forest. The dragon sleeps under the mountain.
    Give me the sword. Her brother fights well. I want to go home. Don't touch the red stone! The two brothers walked to the old tower, and the guards stopped them.
    Long ago the ancient kings ruled this land. You will pay for this, thief. We heard that the orcs burned the village. Where is the hidden treasure?
    The priest's daughter carried water from the river. A small goblin stole my boots and ran into the cave. It's cold tonight. Run!
    My friends, the enemy is at the gates. I cannot open this lock without the key. The wizard cast a powerful spell on the unhappy hunters.
    The gate was opened by Valeros, and Valeros's sword shone. Twelve xyzzyish wolves ate 3 sheep.`.match(/[^.!?]+[.!?]/g).map((x) => x.trim());
  // Words in no order at all: whatever the rules make of them, they come back.
  const SALAD = Array.from({ length: 40 }, (_, n) => Array.from({ length: 3 + (n % 7) }, (__, k) => {
    const w = LIST[(n * 7919 + k * 104729) % 6000];
    return inflect(w, ['', '', 's', 'past', 'prog'][(n + k) % 5]);
  }).join(' ') + '.?!'[n % 3]);
  const words = (line) => line.replace(/[.?!,]/g, '').split(/[ -]+/).filter(Boolean);
  for (const lang of ALL) {
    const g = GRAMMARS[lang.grammar];
    const lost = [...LINES, ...SALAD].filter((line) => {
      const said = speak(line, lang, { names: ['Valeros'] });
      const plain = speak(line, lang, { names: ['Valeros'], plain: true });
      // Said and written are each held to their own: a script that spells out a word nobody listed reads it back, and a voice cannot.
      return hear(said.roman, lang).english !== hear(plain.roman, lang).english || hear(said.script, lang).english !== hear(plain.script, lang).english;
    });
    check(`${lang.name}: every sentence comes back as it would have said word for word`, lost, []);
    const changed = LINES.filter((line) => speak(line, lang).roman !== speak(line, lang, { plain: true }).roman).length;
    const does = !!(g.verb || g.adjective || g.preposition || g.object || g.marks || g.says);
    check(`${lang.name}: ${does ? 'most sentences are put its own way' : 'it says a sentence as English does'}`,
      does ? (g.verb || g.marks || g.object ? changed * ((lang.rigid ?? 2) < 2 ? 4 : 2) > LINES.length : changed > 0) : changed === 0, true);
    check(`${lang.name}: what is written is still all in its script`, pure([...speak('The old king gave the hunter a silver sword.', lang).script].filter((c) => !` /.${Object.values(lang.stops).join('')}`.includes(c)).join(''), lang), true);
    check(`${lang.name}: and nothing the grammar adds counts as a word nobody knows`, speak('Do you know the way?', lang).unknown, []);
  }
  const say = (line, id, plain = false) => words(speak(line, id, { plain }).roman.toLowerCase());
  const GOLD = 'The dwarves guard their gold.';
  check('Infernal: the verb goes last', [say(GOLD, 'infernal').at(-1).startsWith(word('guard', 'infernal')), say(GOLD, 'infernal', true).at(-1)],
    [true, word('gold', 'infernal')]);
  check('and wears how far it went', say(GOLD, 'infernal').at(-1) !== word('guard', 'infernal'), true);
  check('who acts and what is acted on are marked', say(GOLD, 'infernal').slice(0, 3).map((w, k) => w.startsWith([word('dwarves', 'infernal'), word('their', 'infernal'), word('gold', 'infernal')][k]) && w.length > [word('dwarves', 'infernal'), '', word('gold', 'infernal')][k].length),
    [true, true, true]);
  check('Abyssal marks them only as the word falls', LINES.some((line) => say(line, 'abyssal').length === say(line, 'abyssal', true).length), true);
  check('Sylvan: the verb goes first', say(GOLD, 'sylvan')[0].startsWith(word('guard', 'sylvan')), true);
  check('Elven: an adjective follows its noun', [say('I saw the dark forest.', 'elven').slice(-2)[0].startsWith(word('forest', 'elven')), say('I saw the dark forest.', 'elven').at(-1)],
    [true, word('dark', 'elven')]);
  check('Elven: a question closes on a word that says so', [say('Do you know the way?', 'elven').length - say('Do you know the way?', 'elven', true).length,
    say('You know the way.', 'elven').length - say('You know the way.', 'elven', true).length], [1, 0]);
  check('Orc: a preposition follows its phrase', (() => { const s = say('We walk in the dark forest.', 'orc'); return s.findIndex((w) => w.startsWith(word('in', 'orc'))) > s.findIndex((w) => w.startsWith(word('forest', 'orc'))); })(), true);
  check('Tengu: a small word after who acts and after what is acted on', say(GOLD, 'tengu').length - say(GOLD, 'tengu', true).length, 2);
  check('Dwarven: who acts and what is acted on are marked, and nothing moves', say(GOLD, 'dwarven').map((w, k) => w.startsWith(say(GOLD, 'dwarven', true)[k]) && w.length - say(GOLD, 'dwarven', true)[k].length > 0), [true, false, false, true]);
  check('Halfling: as English has it', speak(GOLD, 'halfling').roman, speak(GOLD, 'halfling', { plain: true }).roman);
  check('Ignan: a noun and its adjective wear the same class', (() => {
    const [noun, adjective] = say('The red stone.', 'ignan').slice(-2);
    const lead = (marked, plain) => marked.slice(0, marked.length - plain.length);
    // The noun went before its adjective, and wears that outside its class.
    return lead(noun, word('stone', 'ignan')).endsWith(lead(adjective, word('red', 'ignan'))) && lead(adjective, word('red', 'ignan')).length > 0;
  })(), true);
  check('Draconic: how it is known follows the verb', [say('The dragon burned the village.', 'draconic').length - say('The dragon burned the village.', 'draconic', true).length,
    say('The dragon burned the village.', 'draconic')[1] === say('They say the dragon burned the village.', 'draconic')[1]], [1, false]);
  check('Draconic: long ago is its own word', say('Long ago the kings ruled this land.', 'draconic').length - say('The kings ruled this land.', 'draconic').length, 3);
  check('Draconic: and so is a pair', say('I saw two dragons.', 'draconic').length - say('I saw three dragons.', 'draconic').length, 1);
  check('D\'ziriak: what is acted on comes first', say(GOLD, 'dziriak')[1].startsWith(word('gold', 'dziriak').slice(0, 2)), true);
  check('D\'ziriak: and a sign for every word closes the sentence', say(GOLD, 'dziriak').length, 2 * say(GOLD, 'dziriak', true).length);
  check('D\'ziriak: more than one is said inside the word', [word('hunts', 'dziriak').startsWith(word('hunt', 'dziriak')), word('hunts', 'dziriak').length > word('hunt', 'dziriak').length], [false, true]);
  check('a name is never marked or moved out of knowing', hear(speak('Valeros guards the old gate, and Merisiel guards Valeros.', 'infernal').roman, 'infernal').english, 'Valeros guards old gate, and Merisiel guards Valeros.');
  check('whole lines, there and back', ['elven', 'tengu', 'draconic', 'dziriak', 'treant', 'vegepygmy', 'aboleth', 'samsaran', 'nagaji'].map((id) => hear(speak('Their hunters will not open the old gate. Do you know the way?', id).script).english),
    Array(9).fill(0).map((_, k) => hear(speak('Their hunters will not open the old gate. Do you know the way?', ['elven', 'tengu', 'draconic', 'dziriak', 'treant', 'vegepygmy', 'aboleth', 'samsaran', 'nagaji'][k], { plain: true }).script).english));
  check('the words that tell one language from another are untouched', ALL.filter((l) => guess(speak('They will not sell the gold and fire.', l).roman)?.id !== l.id).map((l) => l.id), []);
}

console.log('a script has habits: what is written is not the sounds one by one');
{
  const HABITS = ALL.filter((l) => l.spelling || l.closers);
  /** How many signs a word would take at a sign to a sound: its letters, the longest first. */
  const sounds = (roman) => roman.replace(/sht|sh|th|kh|ch|zh|dz|ts|ng|dj|tj/g, '.').replace(/'/g, '').length;
  check('the alphabets that have them', HABITS.map((l) => l.id),
    ['dwarven', 'infernal', 'abyssal', 'undercommon', 'orc', 'sylvan', 'aklo', 'necril', 'draconic', 'giant']);
  for (const lang of [...HABITS, LANGUAGES.elven]) {
    const off = LIST.slice(0, 3000).filter((w) => word(w, lang) && [...write(word(w, lang), lang)].filter((c) => c !== "'").length !== sounds(word(w, lang))).length;
    check(`${lang.name}: many a word has more signs or fewer than sounds`, off > 300, true);
  }
  const signs = (w, id) => [...write(w, id)];
  check('Infernal closes a word that ends on a consonant with a sign nobody says', [signs('xush', 'infernal').length, signs('xusha', 'infernal').length], [4, 4]);
  check('and writes a vowel and its n as one', signs('zenta', 'infernal').length, 4);
  check('Abyssal keeps Infernal\'s letter where the sound moved', write('cha', 'abyssal').toLowerCase(), write('sha', 'infernal'));
  check('Undercommon is spelled as Elven was said', write('zaush', 'undercommon'), 'ႧჁႱ');
  check('Elven writes two vowels said as one with one letter', signs('thaea', 'elven').length, 3);
  check('Dwarven cuts a doubled letter once, and no n before a stop', [write('zuddok', 'dwarven'), write('dunk', 'dwarven')], [write('zudok', 'dwarven'), write('duk', 'dwarven')]);
  check('Orc\'s letter for k before u says the u itself', signs('kuk', 'orc').length, 2);
  check('Aklo writes a vowel caught and said again as one sign', signs("xa'ax", 'aklo').length, 3);
  check('Giant has one rune for g and k', write('gog', 'giant'), write('kok', 'giant'));
  check('Orc has three letters for k', new Set(['ka', 'ko', 'ki'].map((w) => signs(w, 'orc')[0])).size, 3);
  check('Draconic leaves the vowels inside a word unwritten', [signs('shar', 'draconic').length, signs('ashar', 'draconic').length, signs('shara', 'draconic').length], [2, 3, 3]);
  check('Necril too, and closes every word with a picture', [signs('teshhus', 'necril').length, [...LANGUAGES.necril.closers].includes(signs('teshhus', 'necril').at(-1))], [6, true]);
  check('the same word is closed by the same picture whatever its ending', new Set(['hunt', 'hunts', 'hunted', 'hunting'].map((w) => signs(word(w, 'necril'), 'necril').at(-1))).size, 1);
  check('Sylvan writes u with two letters', signs('shush', 'sylvan').length, 4);
  check('every hand-set word comes back from its script, with its endings', ALL.flatMap((l) => [...SET].flatMap((w) => ['', 's', 'past'].map((e) => inflect(w, e))
    .filter((f) => word(f, l) && hear(word(f, l), l).english !== hear(write(word(f, l), l), l).english).map((f) => `${l.id}:${f}`))), []);
  check('a name spelled out is still a sign to a letter', HABITS.filter((l) => hear(speak('I saw Valeros and Merisiel there.', l, { immersion: true, names: ['Valeros', 'Merisiel'] }).script).english
    !== hear(speak('I saw Valeros and Merisiel there.', l, { plain: true, names: ['Valeros', 'Merisiel'] }).roman, l).english).map((l) => l.id), []);
}

console.log('what a people is like: how set in its ways, how far spread, and whose words it has');
{
  const KEEPS = (id) => STRONG.filter((key) => { const [root, ending] = key.split(':'); const bare = word(root, id); const form = word(inflect(root, ending), id);
    return bare && !form.includes(bare.slice(1, -1)); }).length;
  // A few count in every language: "saw" and "left" are words of their own, whatever else they are.
  check('a stiff old language keeps many odd forms and a loose one few', [KEEPS('draconic') > 60, KEEPS('necril') > 60, KEEPS('elven') > KEEPS('sylvan'), KEEPS('sylvan') > KEEPS('goblin'), KEEPS('goblin') < 25, KEEPS('abyssal') < 25],
    [true, true, true, true, true, true]);
  check('an odd form has no ending: the word with another vowel', [word('took', 'necril').includes(word('take', 'necril')), word('took', 'necril').slice(0, 2), word('took', 'necril').at(-1)],
    [false, word('take', 'necril').slice(0, 2), word('take', 'necril').at(-1)]);
  check('and every one comes back, said and written', ALL.flatMap((l) => STRONG.map((key) => inflect(...key.split(':')))
    .filter((f) => word(f, l) && (hear(word(f, l), l).english.toLowerCase() !== f || hear(write(word(f, l), l), l).english.toLowerCase() !== f)).map((f) => `${l.id}:${f}`)), []);
  const ends = (id, ending) => new Set(LIST.slice(0, 4000).filter((w) => !STRONG.includes(`${w}:${ending}`) && word(w, id) && word(inflect(w, ending), id).startsWith(word(w, id).slice(0, -1)))
    .map((w) => word(inflect(w, ending), id).slice(word(w, id).length).slice(-2))).size;
  check('where its speakers live far apart there is more than one past', [ends('orc', 'past') > ends('dwarven', 'past'), ends('giant', 'past') > ends('dwarven', 'past')], [true, true]);
  check('every language has its place on both', ALL.filter((l) => ![0, 1, 2, 3, 4, undefined].includes(l.rigid) || ![0, 1, 2, 3, undefined].includes(l.spread)).map((l) => l.id), []);
  check('the stiffest and the loosest', [LANGUAGES.necril.rigid, LANGUAGES.draconic.rigid, LANGUAGES.draconic.spread, LANGUAGES.goblin.rigid, LANGUAGES.abyssal.rigid, LANGUAGES.abyssal.spread], [4, 4, 0, 0, 0, 3]);
  check('a loose language runs its sounds together where a stiff one does not', LIST.slice(0, 6000).some((w) => word(w, 'goblin').endsWith('n') === false && /[bdgz]$/.test(word(w, 'orc')) && !word(inflect(w, 'past'), 'orc').startsWith(word(w, 'orc'))), true);

  check('a language has other people\'s words for what was not its own', [borrowed('sword', 'gnome'), borrowed('forge', 'elven'), borrowed('tree', 'dwarven'), borrowed('mercy', 'infernal'), borrowed('sin', 'celestial'), borrowed('book', 'goblin')],
    ['dwarven', 'dwarven', 'elven', 'celestial', 'infernal', 'elven']);
  check('and its own for the rest', [borrowed('sword', 'dwarven'), borrowed('garden', 'gnome'), borrowed('gold', 'draconic'), borrowed('xyzzy', 'gnome')], [null, null, null, null]);
  check('Draconic and Necril have nobody\'s', [LANGUAGES.draconic.loans, LANGUAGES.necril.loans], [undefined, undefined]);
  const LENT = ALL.flatMap((l) => LIST.filter((w) => borrowed(w, l)).map((w) => [l, w, LANGUAGES[borrowed(w, l)]]));
  check('there are a good many', LENT.length > 150, true);
  // The same consonants in the same order, give or take the one a mouth could not make: the first sound's place is kept.
  const opens = (w) => /^[aeiou]/.test(w);
  check('a borrowed word is the lender\'s word, said the borrower\'s way', LENT.filter(([l, w, from]) => word(w, l).length < word(w, from).length - 3 || opens(word(w, l)) !== opens(word(w, from))).map(([l, w]) => `${l.id}:${w}`), []);
  check('with no sound the borrower does not have', LENT.filter(([l, w]) => !pure(write(word(w, l), l), l)).map(([l, w]) => `${l.id}:${w}`), []);
  check('one that already fits is taken as it is', LENT.some(([l, w, from]) => word(w, l) === word(w, from)), true);
  check('most do not', LENT.filter(([l, w, from]) => word(w, l) !== word(w, from)).length * 2 > LENT.length, true);
  check('a word built on a borrowed one is built on it', [built('kindness', 'infernal'), word('kindness', 'infernal').includes(word('kind', 'infernal'))], [{ base: 'kind', affix: 'ness' }, true]);
  check('two languages do not lend each other the same thing', ALL.flatMap((l) => Object.entries(l.loans ?? {}).filter(([domain, from]) => LANGUAGES[from].loans?.[domain]).map(([domain]) => `${l.id}:${domain}`)), []);
  check('borrowed words come back', LENT.filter(([l, w]) => hear(word(w, l), l).english.toLowerCase() !== w || hear(write(word(w, l), l), l).english.toLowerCase() !== w).map(([l, w]) => `${l.id}:${w}`), []);
  const said = (line, id) => speak(line, id).roman.split(' ').length - speak(line, id, { plain: true }).roman.split(' ').length;
  check('Infernal and Celestial say whether they speak up or down', [said('I serve you, my lord.', 'infernal') - said('I serve him.', 'infernal'), said('You will kneel.', 'celestial') - said('He will kneel.', 'celestial')], [1, 1]);
  check('and to a better is not as to a lesser', speak('Rise, my lord.', 'infernal').roman.split(' ').at(-1) !== speak('Rise, you.', 'infernal').roman.split(' ').at(-1), true);
}

console.log('a line word for word, in the order it is said');
{
  const read = (line, id, written = false) => gloss(speak(line, id)[written ? 'script' : 'roman'], id).map((g) => [g.english, ...g.marks].filter(Boolean).join('-')).join(' ');
  check('Tengu: the verb last, and a word after who acts and what is acted on', read('The dwarves guard their gold.', 'tengu'), 'dwarves SUBJECT their gold OBJECT guard');
  check('the same from its script', read('The dwarves guard their gold.', 'tengu', true), 'dwarves SUBJECT their gold OBJECT guard');
  check('Infernal: marks on the words themselves', read('The dwarves guard their gold.', 'infernal'), 'dwarves-SUBJECT their gold-OBJECT guard');
  check('Elven: the noun before its adjective, and a question closed', read('Do you know the old way?', 'elven'), 'do you know the way-OBJECT old QUESTION');
  check('Halfling: as English', read('The dwarves guard their gold.', 'halfling'), 'the dwarves guard their gold');
  check('things joined by "and" are acted on together', read('The dragons took the women and children.', 'tengu'), 'dragons SUBJECT women and children OBJECT took');
  check('and act together', read('The king and the queen guard the gate.', 'tengu'), 'king and queen SUBJECT gate OBJECT guard');
  check('and follow a preposition together', read('We fight with sword and shield.', 'tengu'), 'we SUBJECT sword and shield with fight');
  check('but two things done are two clauses', read('We guard the gate and they sell gold.', 'tengu'), 'we SUBJECT gate OBJECT guard and they SUBJECT gold OBJECT sell');
  check('a name stands as it is', read('Valeros guards the gate, and we thank Valeros.', 'halfling').split(' ')[0], 'Valeros');
  check('every word of a line has its entry', ALL.filter((l) => gloss(speak('We will not sell gold.', l).roman, l).length !== speak('We will not sell gold.', l).roman.split(/[ -]+/).length).map((l) => l.id), []);
  check('and nothing is left unknown', ALL.filter((l) => gloss(speak('We will not sell gold.', l).roman, l).some((g) => g.english === null && !g.marks.length)).map((l) => l.id), []);
}

console.log('trying a language another way');
{
  const odd = () => STRONG.filter((key) => !word(inflect(...key.split(':')), 'sylvan').includes(word(key.split(':')[0], 'sylvan').slice(1, -1))).length;
  const was = [word('went', 'sylvan'), speak('The hunters guard the old gate.', 'sylvan').roman];
  const before = odd();
  LANGUAGES.sylvan.rigid = 4;
  check('forgetting what was made', [forget(), made()], [true, []]);
  check('a language made stiffer keeps more odd forms', odd() > before + 20, true);
  check('and still reads back', hear(speak('The hunters went home.', 'sylvan').script).english, 'The hunters went home.');
  LANGUAGES.sylvan.rigid = 2;
  forget();
  check('put back, it is as it was', [word('went', 'sylvan'), speak('The hunters guard the old gate.', 'sylvan').roman], was);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
