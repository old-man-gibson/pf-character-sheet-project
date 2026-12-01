/**
 * tongues-kin.js -- which languages are near enough to one another that a
 * speaker of one catches some of the other, and how much.
 *
 * `KIN[listener][spoken]` is the share of a line in `spoken`, in words out of
 * a hundred, that someone who has `listener` and not `spoken` makes out. The
 * two directions are set apart and need not agree: the younger language keeps
 * the older one's words and has worn them down, so its speakers hear the old
 * word under their own more readily than the other way about.
 *
 * Nothing reads this unless the campaign says related languages are partly
 * understood (tongues.js, `listen`, a listener with `related`).
 */
export const KIN = Object.freeze({
  // Abyssal is Infernal worn down, and ends its words three ways where Infernal has one.
  abyssal: { infernal: 65 },
  infernal: { abyssal: 55 },
  // Undercommon is Elven underneath, with a third of its words taken from Dwarven.
  undercommon: { elven: 50, dwarven: 25 },
  elven: { undercommon: 40 },
  dwarven: { undercommon: 20 },
  goblin: { orc: 65 },
  orc: { goblin: 60 },
  gnome: { halfling: 60 },
  halfling: { gnome: 55 },
  aklo: { sylvan: 55 },
  sylvan: { aklo: 45 },
  cyclops: { giant: 65 },
  giant: { cyclops: 60 },
  grippli: { boggard: 60 },
  boggard: { grippli: 55 },
  vishkanya: { nagaji: 60 },
  nagaji: { vishkanya: 55 },
});

/** The most of a relative's line anyone makes out, whatever their learning: never all of it. */
export const KIN_MOST = 90;
/** What each rank of Linguistics, and each point of an ability's bonus, adds to a share. */
export const KIN_PER_RANK = 2;
export const KIN_PER_BONUS = 2;
/**
 * Where learning counts, how much of a pair's share someone with none of it starts from:
 * a few words for nothing, and the rest to be worked for.
 */
export const KIN_UNTRAINED = 0.5;
/** Of the words not made out, how many in a hundred are taken for another word, where that may happen. */
export const KIN_MISHEARD = 34;

/** The share of `spoken` that a speaker of `listener` makes out, by id: 0 for strangers. */
export const kinship = (listener, spoken) => KIN[listener]?.[spoken] ?? 0;

/** The languages some other language's speakers partly follow `id` through, or it through them. */
export const kinOf = (id) => [...new Set([
  ...Object.keys(KIN[id] ?? {}),
  ...Object.keys(KIN).filter((other) => KIN[other][id]),
])];
