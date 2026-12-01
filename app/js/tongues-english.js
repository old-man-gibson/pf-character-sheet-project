/**
 * tongues-english.js -- just enough English for tongues.js to take a word's
 * ending off and put it back, and to tell a word built on another.
 *
 * "guarded" is `guard` with a past ending, and `guard` with a past ending is
 * "guarded" again. Both directions live here because the second checks the
 * first: an ending is only taken off a word when putting it back gives the
 * very same word (`analyse`). That is what lets a line translated out of
 * English come back as it was written -- "hoping" is `hope`, not `hop`,
 * because `hop` would come back as "hopping" -- and a word the rules get
 * wrong ("beginning", "photos") is simply kept whole.
 *
 * The same goes for what a word is built with: "kindness" is `kind` with
 * `ness` because `kind` with `ness` is "kindness" again (`parts`, `build`).
 *
 * Nothing is imported: tools/tongues-words.mjs uses this to make the word
 * list that tongues.js then reads.
 */

/** The endings a word may carry, besides none. */
export const ENDINGS = ['s', 'past', 'prog', 'poss'];

/**
 * Forms that are another word's, with the ending they stand for. Where two
 * forms share one (went, gone), the first is what comes back; the other is
 * a word of its own.
 */
const IRREGULAR = {
  has: ['have', 's'], had: ['have', 'past'], does: ['do', 's'], did: ['do', 'past'],
  would: ['will', 'past'], could: ['can', 'past'],
  these: ['this', 's'], those: ['that', 's'],
  men: ['man', 's'], women: ['woman', 's'], children: ['child', 's'], people: ['person', 's'],
  feet: ['foot', 's'], teeth: ['tooth', 's'], dwarves: ['dwarf', 's'], elves: ['elf', 's'],
  wolves: ['wolf', 's'], knives: ['knife', 's'], lives: ['life', 's'], wives: ['wife', 's'],
  thieves: ['thief', 's'], leaves: ['leaf', 's'], halves: ['half', 's'], selves: ['self', 's'],
  went: ['go', 'past'], came: ['come', 'past'], saw: ['see', 'past'],
  said: ['say', 'past'], took: ['take', 'past'], gave: ['give', 'past'],
  got: ['get', 'past'], made: ['make', 'past'], knew: ['know', 'past'],
  thought: ['think', 'past'], told: ['tell', 'past'], found: ['find', 'past'],
  left: ['leave', 'past'], felt: ['feel', 'past'], fell: ['fall', 'past'], ran: ['run', 'past'],
  ate: ['eat', 'past'], drank: ['drink', 'past'], slept: ['sleep', 'past'], fought: ['fight', 'past'],
  spoke: ['speak', 'past'], stood: ['stand', 'past'], held: ['hold', 'past'],
  kept: ['keep', 'past'], heard: ['hear', 'past'], brought: ['bring', 'past'], bought: ['buy', 'past'],
  sold: ['sell', 'past'], lost: ['lose', 'past'], won: ['win', 'past'], broke: ['break', 'past'],
  wrote: ['write', 'past'], met: ['meet', 'past'], paid: ['pay', 'past'], sent: ['send', 'past'],
  built: ['build', 'past'], began: ['begin', 'past'], became: ['become', 'past'], sat: ['sit', 'past'],
  led: ['lead', 'past'], grew: ['grow', 'past'], drew: ['draw', 'past'], threw: ['throw', 'past'],
  flew: ['fly', 'past'], wore: ['wear', 'past'], chose: ['choose', 'past'], rose: ['rise', 'past'],
  drove: ['drive', 'past'], rode: ['ride', 'past'], sang: ['sing', 'past'], swore: ['swear', 'past'],
  stole: ['steal', 'past'], hid: ['hide', 'past'], caught: ['catch', 'past'], taught: ['teach', 'past'],
  sought: ['seek', 'past'], meant: ['mean', 'past'], spent: ['spend', 'past'], understood: ['understand', 'past'],
  forgot: ['forget', 'past'], woke: ['wake', 'past'], struck: ['strike', 'past'], slew: ['slay', 'past'],
};

/** The same table the other way: `go:past` -> went. */
const REGULAR_NOT = {};
for (const [form, [root, ending]] of Object.entries(IRREGULAR)) REGULAR_NOT[`${root}:${ending}`] ??= form;

/** A short word that ends consonant-vowel-consonant doubles its last letter: stop, stopped. */
const doubled = (w) => (/^[^aeiou]*[aeiou][bdgmnprt]$/.test(w) ? w + w.at(-1) : w);
const undoubled = (w) => (w.length > 2 && w.at(-1) === w.at(-2) ? w.slice(0, -1) : null);

/** A root with an ending, as English writes it: (guard, past) -> guarded. */
export function inflect(root, ending) {
  if (!ending) return root;
  const set = REGULAR_NOT[`${root}:${ending}`];
  if (set) return set;
  switch (ending) {
    case 's':
      if (/[^aeiou]y$/.test(root)) return `${root.slice(0, -1)}ies`;
      if (/(s|x|z|ch|sh)$/.test(root) || /[^aeiou]o$/.test(root)) return `${root}es`;
      return `${root}s`;
    case 'past':
      if (root.endsWith('e')) return `${root}d`;
      if (/[^aeiou]y$/.test(root)) return `${root.slice(0, -1)}ied`;
      return `${doubled(root)}ed`;
    case 'prog':
      if (root.endsWith('ie')) return `${root.slice(0, -2)}ying`;
      if (root.length > 2 && /[^aeiouy]e$/.test(root)) return `${root.slice(0, -1)}ing`;
      return `${doubled(root)}ing`;
    case 'poss':
      return `${root}'s`;
    default:
      return root;
  }
}

/** The roots a word might be an ending on, likeliest first. */
function guesses(w) {
  const out = [];
  const add = (root, ending) => { if (root && root.length >= 2) out.push([root, ending]); };
  if (Object.hasOwn(IRREGULAR, w)) out.push(IRREGULAR[w]);
  if (w.endsWith('ies')) add(`${w.slice(0, -3)}y`, 's');
  if (w.endsWith('s')) add(w.slice(0, -1), 's');
  if (w.endsWith('es')) add(w.slice(0, -2), 's');
  if (w.endsWith('ied')) add(`${w.slice(0, -3)}y`, 'past');
  if (w.endsWith('ed')) {
    add(w.slice(0, -1), 'past');
    add(w.slice(0, -2), 'past');
    add(undoubled(w.slice(0, -2)), 'past');
  }
  if (w.endsWith('ying')) add(`${w.slice(0, -4)}ie`, 'prog');
  if (w.endsWith('ing')) {
    add(w.slice(0, -3), 'prog');
    add(`${w.slice(0, -3)}e`, 'prog');
    add(undoubled(w.slice(0, -3)), 'prog');
  }
  return out;
}

/**
 * A word as `{ root, ending }` where `known(root)` and putting the ending
 * back gives the word again; null when it is no known root's form.
 */
export function analyse(word, known) {
  for (const [root, ending] of guesses(word)) {
    if (known(root) && inflect(root, ending) === word) return { root, ending };
  }
  return null;
}

/* --------------------------------------------------------- word-building */

/**
 * What a word may be built with, besides an ending: "unkind" is `kind` with
 * `un`, "kindness" is `kind` with `ness`, and "unkindness" is "unkind" with
 * `ness` in turn. `er` is the one who does a thing (hunter); `more` and
 * `most` are the -er and -est of comparing (kinder, kindest).
 */
export const AFFIXES = ['un', 're', 'dis', 'mis', 'non', 'ness', 'ful', 'less', 'able', 'er', 'more', 'most', 'ly'];
const FRONT = ['un', 're', 'dis', 'mis', 'non'];

/**
 * Words that only look built: "number" is not one who numbs. They are kept
 * whole, as a word the rules get wrong always is. With a stroke and an affix,
 * it is that one reading alone that is wrong: a diver dives, and is not more
 * dive.
 */
const WHOLE = new Set(`
  capable miserable portable probable arable amenable parable mutable habitable disable/able
  better bother brother buffer corner cover dinner ever former inner lesser letter manner master
  matter mother offer quarter refer server summer center banner beer bitter bugger butter charter
  copper flower gutter hammer ladder litter meter mutter peer porter render shoulder shower stagger
  tender tower wander liter chequer badger barber batter beaker bedder bunker canter caper chipper
  clover cooper courser cower crater dimer fester glower goner grouper halter heather hinder hooter
  hover hunger jabber knacker lather ledger leer limber manger muster pager patter pepper pester pier
  ponder primer pucker putter rafter saucer skewer slobber spanner spatter splatter splinter stater
  supper taper tier titter totter twitter wager waver welter whisker wicker wither luster hunker homer
  hyper mister
  business witness wilderness
  discuss display disease disgust dismiss distort distract distribute discourse dispatch dissect
  dissection distend distraction distill dismay dissing discord
  mischief nonplus unless union
  recent record refuse relate release remain remember repair repeat report request reserve
  resolution resolve resort restrict reveal reverse reactor refine reflex reliability repetition
  reside resign restrain retail retire retract revenue revise revision revolt reward rebate rebuff
  recant recitation recite recoup recourse recurrent redeem redress refraction regale regent
  rehearse relent remiss remission repeal repercussion repose republic repulse respite restore
  retort retreat retraction reversion revile reprise
  apply assembly imply reply supply silly ally jelly multiply belly bully dolly filly gully hilly
  tally early chilly frilly woolly smelly comely portly
  number liver temper archer/more bummer diver/more earner/more feller flasher/more flipper/more
  gamer/more liker punker salter slacker/more squinter/more tanner/more tarrier swisher sweller
  weer flier/more rummer opener/more forwarder/more frequenter/more chiller/more diviner/more
  prompter/more idler/more
  honest interest forest modest priest divest earnest molest tempest
`.split(/\s+/).filter(Boolean));

/** A long word that ends consonant-y turns the y to i before most things: happy, happiness. */
const softened = (w) => (w.length > 3 && /[^aeiou]y$/.test(w) ? `${w.slice(0, -1)}i` : w);

/** A word built on another, as English writes it: (kind, ness) -> kindness. */
export function build(base, affix) {
  if (FRONT.includes(affix)) return affix + base;
  switch (affix) {
    case 'ness':
    case 'ful':
    case 'less':
      return softened(base) + affix;
    case 'able':
      if (/[^aeiou]y$/.test(base)) return `${base.slice(0, -1)}iable`;
      if (/[^cg]e$/.test(base) && !/[aeiou]e$/.test(base)) return `${base.slice(0, -1)}able`;
      return `${doubled(base)}able`;
    case 'er':
    case 'more':
    case 'most': {
      const tail = affix === 'most' ? 'est' : 'er';
      if (base.endsWith('e')) return base + tail.slice(1);
      if (/[^aeiou]y$/.test(base)) return `${base.slice(0, -1)}i${tail}`;
      return doubled(base) + tail;
    }
    case 'ly':
      if (base.endsWith('ic')) return `${base}ally`;
      if (base.endsWith('ll')) return `${base}y`;
      if (/[^aeiou]le$/.test(base)) return `${base.slice(0, -1)}y`;
      if (base.endsWith('ue')) return `${base.slice(0, -1)}ly`;
      return `${softened(base)}ly`;
    default:
      return base;
  }
}

/** The words a word might be built on, likeliest first. */
function bases(w) {
  const out = [];
  const add = (base, affix) => { if (base && base.length >= (affix === 're' ? 4 : 3)) out.push([base, affix]); };
  const cut = (tail, affix, ...puts) => {
    if (!w.endsWith(tail)) return;
    const head = w.slice(0, -tail.length);
    add(head, affix);
    for (const put of puts) add(put(head), affix);
  };
  const y = (h) => (h.endsWith('i') ? `${h.slice(0, -1)}y` : null);
  const e = (h) => `${h}e`;
  for (const tail of ['ness', 'ful', 'less']) cut(tail, tail, y);
  cut('able', 'able', y, e, undoubled);
  for (const affix of ['more', 'er']) cut('er', affix, y, e, undoubled);
  cut('est', 'most', y, e, undoubled);
  cut('ly', 'ly', y, (h) => `${h}le`, (h) => `${h}l`, (h) => `${h}ue`, (h) => (h.endsWith('ical') ? h.slice(0, -2) : null));
  for (const front of FRONT) if (w.startsWith(front)) add(w.slice(front.length), front);
  return out;
}

/**
 * A word as `{ base, affix }` where `known(base)` and building it again gives
 * the word; null when it is built on nothing known. An -er is comparing where
 * the -est is a word too (kinder, kindest), and the one who does it otherwise.
 */
export function parts(word, known) {
  if (WHOLE.has(word)) return null;
  for (const [base, affix] of bases(word)) {
    if (WHOLE.has(`${word}/${affix}`) || !known(base) || build(base, affix) !== word) continue;
    if (affix === 'more' && !known(build(base, 'most'))) continue;
    return { base, affix };
  }
  return null;
}
