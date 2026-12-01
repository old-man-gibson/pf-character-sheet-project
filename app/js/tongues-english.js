/**
 * tongues-english.js -- just enough English for tongues.js to take a word's
 * ending off and put it back.
 *
 * "guarded" is `guard` with a past ending, and `guard` with a past ending is
 * "guarded" again. Both directions live here because the second checks the
 * first: an ending is only taken off a word when putting it back gives the
 * very same word (`analyse`). That is what lets a line translated out of
 * English come back as it was written -- "hoping" is `hope`, not `hop`,
 * because `hop` would come back as "hopping" -- and a word the rules get
 * wrong ("beginning", "photos") is simply kept whole.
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
  if (IRREGULAR[w]) out.push(IRREGULAR[w]);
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
