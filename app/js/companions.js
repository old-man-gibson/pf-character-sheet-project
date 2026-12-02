/**
 * Companions: the familiar, the animal companion, the eidolon and the
 * Conjuration sphere's conjured companion.
 *
 * The workbook kept one worksheet for each of the first three, every number on
 * it a formula against a lookup block on `dataSheet` -- the familiar's
 * Intelligence and natural-armour ladder, the animal companion's and eidolon's
 * HD / BAB / save / skill / feat progressions by class level, the
 * natural-attack catalogue and the body-type item slots. Those tables live
 * here, together with the sums the sheet did on them, so the tabs read the way
 * the rest of the app does: what the player typed is stored, and everything
 * else is worked out. The conjured companion never had a worksheet; its
 * progression comes from the Spheres of Power wiki's Table: Companion instead,
 * and is closed-form -- see the notes on it below.
 *
 * Every function here is pure. `computeCompanion(kind, block, master)` takes
 * the stored block and a small snapshot of the master (level, BAB, hit points,
 * base saves, skill ranks, class levels) and returns the derived numbers; the
 * model writes them onto the block and strips them again on save.
 *
 * Where the sheet's own formulas contradicted the tables they read (indexing
 * the level-keyed progression by HD, adding natural armour into touch AC), the
 * sums here follow the table and the rulebook -- see the notes on each.
 */

import {
  ABILITIES, ABILITY_LABELS, ARMOR_SIZE_FACTORS, STANDARD_SKILLS, TYPE_RATES, abilityMod, abilityOf, armorCategory,
  drawbackWeight, traditionSpend,
  recipePart, recipePlain, reducedSpeed, saveBase, sizeModifiers, skillLabel, skillTotal, sumParts,
} from './rules.js';
import { parse } from './formula.js';
import { swapBase, swapKey, swapLabel, swapLevel, swapsMeet } from './swaps.js';
import {
  evaluateAmount, getPath, isLandSpeed, isPinned, normalizeName, slug, speedRow, speedRows,
} from './model/util.js';

export const COMPANION_KINDS = ['familiar', 'animalCompanion', 'eidolon', 'conjured', 'minion'];

export const COMPANION_LABELS = {
  familiar: 'Familiar',
  animalCompanion: 'Animal Companion',
  eidolon: 'Eidolon',
  conjured: 'Conjured Companion',
  minion: 'Minion',
};

/** What each kind's tab is called: the kind, or its plural where the tab is for many. */
export const COMPANION_TAB_LABELS = { ...COMPANION_LABELS, minion: 'Minions' };

/**
 * Kinds a character has none of until one is added. The other kinds always
 * hold one block, blank until it is filled in.
 */
export const startsEmpty = (kind) => kind === 'minion';

/**
 * One companion, as a heading over the numbers it publishes: its name and
 * what it is, "Pip (Familiar)", or what it is alone when it has no name yet.
 * The second of a kind and after are numbered the way their ids are --
 * "Wisp (Eidolon 2)" is `eidolon2.*` -- so a character who keeps several finds
 * each one under its own heading, and a new one gets its own the moment it
 * exists.
 */
export function companionHeading(kind, block) {
  const nth = /\d+$/.exec(String(block?.id || ''))?.[0];
  const what = `${COMPANION_LABELS[kind] || kind}${nth ? ` ${nth}` : ''}`;
  const name = String(block?.name || '').trim();
  return name ? `${name} (${what})` : what;
}

/**
 * Every companion on a character, each with its kind, kind by kind in
 * COMPANION_KINDS order. Every walk over all of them goes through this.
 */
export const companionEntries = (d) => COMPANION_KINDS
  .flatMap((kind) => (d?.[kind] || []).filter(Boolean).map((b) => ({ kind, b })));

/** A companion by the id a formula reads it under (`conjured`, `eidolon2`), or null. */
export const companionById = (d, id) => companionEntries(d)
  .find(({ b }) => String(b.id ?? '') === String(id)) || null;

/**
 * A test for whether a dotted name starts with one of the character's
 * companions -- `eidolon2.hp`, `Conjured.cha.score` -- ignoring case, as a
 * formula's names do.
 */
export function companionNameTest(d) {
  const ids = new Set(companionEntries(d).map(({ b }) => String(b.id ?? '').toLowerCase()).filter(Boolean));
  return (name) => ids.has(String(name).split('.')[0].toLowerCase());
}

/**
 * The worksheet each kind is imported from. The first three are the
 * template's; the conjured one is a tab built to the same pattern after the
 * fact, so it answers to the sphere's name for the tab as well as the app's.
 */
export const COMPANION_TABS = {
  familiar: 'Familiar',
  animalCompanion: 'Animal Companion',
  eidolon: 'Eidolon',
  conjured: 'Conjuration Companion',
};
const COMPANION_TAB_ALIASES = { conjured: ['Conjured Companion'] };

/**
 * Which of a kind's companions a worksheet tab holds, by its name: 1 for the
 * bare name ("Animal Companion", "Conjuration Companion"), n for a numbered
 * one ("Conjuration Companion 2"), 0 when the tab is not one of the kind's.
 * The number is the block's place in the kind's list, so a workbook can
 * carry a second and third of a kind the way the app keeps them.
 */
export function companionTabNumber(kind, tabName) {
  const names = [COMPANION_TABS[kind], ...(COMPANION_TAB_ALIASES[kind] || [])].filter(Boolean);
  const name = String(tabName ?? '').trim();
  for (const base of names) {
    if (name === base) return 1;
    const m = new RegExp(`^${base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s+(\\d+)$`, 'i').exec(name);
    if (m && Number(m[1]) >= 1) return Number(m[1]);
  }
  return 0;
}

/* ------------------------------------------------------------------ *
 * Progressions, one row per master level (index 0 = level 1).
 * ------------------------------------------------------------------ */

/**
 * Familiar, from `dataSheet!G104:J123`: the natural-armour adjustment and
 * Intelligence a familiar has at its master's level, and what it gains there.
 * A familiar's HD, BAB and base saves are its master's, so the table carries
 * nothing else.
 */
export const FAMILIAR_TABLE = [
  [1, 6, 'Alertness, improved evasion, share spells, empathic link'],
  [1, 6, ''],
  [2, 7, 'Deliver touch spells'],
  [2, 7, ''],
  [3, 8, 'Speak with master'],
  [3, 8, ''],
  [4, 9, 'Speak with animals of its kind'],
  [4, 9, ''],
  [5, 10, ''],
  [5, 10, ''],
  [6, 11, 'Spell resistance'],
  [6, 11, ''],
  [7, 12, 'Scry on familiar'],
  [7, 12, ''],
  [8, 13, ''],
  [8, 13, ''],
  [9, 14, ''],
  [9, 14, ''],
  [10, 15, ''],
  [10, 15, ''],
].map(([naturalArmor, int, special]) => ({ naturalArmor, int, special }));

/**
 * Animal companion, from `dataSheet!A125:L144`: HD, BAB, good and poor base
 * saves, skill ranks, feats, natural armour, the Str/Dex bonus, bonus tricks
 * and the special ability gained, by the master's effective druid level.
 */
export const ANIMAL_COMPANION_TABLE = [
  [2, 1, 3, 0, 2, 1, 0, 0, 1, 'Link, share spells'],
  [3, 2, 3, 1, 3, 2, 0, 0, 1, ''],
  [3, 2, 3, 1, 3, 2, 2, 1, 2, 'Evasion'],
  [4, 3, 4, 1, 4, 2, 2, 1, 2, 'Ability score increase'],
  [5, 3, 4, 1, 5, 3, 2, 1, 2, ''],
  [6, 4, 5, 2, 6, 3, 4, 2, 3, 'Devotion'],
  [6, 4, 5, 2, 6, 3, 4, 2, 3, ''],
  [7, 5, 5, 2, 7, 4, 4, 2, 3, ''],
  [8, 6, 6, 2, 8, 4, 6, 3, 4, 'Ability score increase, Multiattack'],
  [9, 6, 6, 3, 9, 5, 6, 3, 4, ''],
  [9, 6, 6, 3, 9, 5, 6, 3, 4, ''],
  [10, 7, 7, 3, 10, 5, 8, 4, 5, ''],
  [11, 8, 7, 3, 11, 6, 8, 4, 5, ''],
  [12, 9, 8, 4, 12, 6, 8, 4, 5, 'Ability score increase'],
  [12, 9, 8, 4, 12, 6, 10, 5, 6, 'Improved evasion'],
  [13, 9, 8, 4, 13, 7, 10, 5, 6, ''],
  [14, 10, 9, 4, 14, 7, 10, 5, 6, ''],
  [15, 11, 9, 5, 15, 8, 12, 6, 7, ''],
  [15, 11, 9, 5, 15, 8, 12, 6, 7, ''],
  [16, 12, 10, 5, 16, 8, 12, 6, 7, 'Ability score increase'],
].map(([hd, bab, goodSave, poorSave, skills, feats, naturalArmor, strDex, tricks, special]) => ({
  hd, bab, goodSave, poorSave, skills, feats, naturalArmor, strDex, tricks, special,
}));

/**
 * Eidolon, from `dataSheet!A147:L166`: HD, BAB, saves, skill ranks, feats,
 * armour bonus, the Str/Dex bonus, the evolution pool and the attack cap, by
 * summoner level.
 */
export const EIDOLON_TABLE = [
  [1, 1, 2, 0, 4, 1, 0, 0, 1, 3, 'Darkvision, link, share spells'],
  [2, 2, 3, 0, 8, 1, 2, 1, 2, 3, 'Evasion'],
  [3, 3, 3, 1, 12, 2, 2, 1, 3, 3, ''],
  [3, 3, 3, 1, 12, 2, 2, 1, 3, 4, ''],
  [4, 4, 4, 1, 16, 2, 4, 2, 4, 4, 'Ability score increase'],
  [5, 5, 4, 1, 20, 3, 4, 2, 5, 4, 'Devotion'],
  [6, 6, 5, 2, 24, 3, 6, 3, 6, 4, ''],
  [6, 6, 5, 2, 24, 3, 6, 3, 6, 4, ''],
  [7, 7, 5, 2, 28, 4, 6, 3, 7, 5, 'Multiattack'],
  [8, 8, 6, 2, 32, 4, 8, 4, 8, 5, 'Ability score increase'],
  [9, 9, 6, 3, 36, 5, 8, 4, 9, 5, ''],
  [9, 9, 6, 3, 36, 5, 10, 5, 9, 5, ''],
  [10, 10, 7, 3, 40, 5, 10, 5, 10, 5, ''],
  [11, 11, 7, 3, 44, 6, 10, 5, 11, 6, 'Improved evasion'],
  [12, 12, 8, 4, 48, 6, 12, 6, 12, 6, 'Ability score increase'],
  [12, 12, 8, 4, 48, 6, 12, 6, 12, 6, ''],
  [13, 13, 8, 4, 52, 7, 14, 7, 13, 6, ''],
  [14, 14, 9, 4, 56, 7, 14, 7, 14, 6, ''],
  [15, 15, 9, 5, 60, 8, 14, 7, 15, 7, ''],
  [15, 15, 9, 5, 60, 8, 16, 8, 15, 7, ''],
].map(([hd, bab, goodSave, poorSave, skills, feats, naturalArmor, strDex, evoPool, maxAttacks, special]) => ({
  hd, bab, goodSave, poorSave, skills, feats, naturalArmor, strDex, evoPool, maxAttacks, special,
}));

/**
 * The Conjuration sphere companion (Spheres of Power), from the wiki's
 * Table: Companion at `spheresofpower.wikidot.com/conjuration`.
 *
 * Unlike the three worksheet tables, every column is a closed form on the
 * row's Hit Dice, so the progression is written as the forms rather than
 * copied out forty rows long -- a d10 outsider with full BAB:
 *
 *   HD             ceil(3/4 × caster level)
 *   BAB            HD
 *   good save      2 + HD/2      bad save   HD/3
 *   natural armour HD/2          feats      1 at 1 HD, +1 every odd HD
 *   skill points   HD (see the budget note in `computeCompanion`)
 *
 * and the Special column is the features text's own thresholds: evasion at
 * 2 HD, devotion at 5, multiattack at 7, improved evasion at 11, +1 to an
 * ability every 4 HD. The tests pin sampled rows of the generated table
 * against the wiki's printed one.
 */
export const conjuredHD = (cl) => (cl >= 1 ? Math.ceil((cl * 3) / 4) : 0);

/** The HD-driven columns for a companion of `hd` dice, in the rows' shape. */
export const conjuredStats = (hd) => ({
  hd,
  bab: hd,
  goodSave: saveBase(hd, true),
  poorSave: saveBase(hd, false),
  skills: hd,
  feats: hd >= 1 ? Math.ceil(hd / 2) : 0,
  naturalArmor: Math.floor(hd / 2),
});

/** One row of the wiki table: the columns and the Special entry at a caster level. */
function conjuredRow(cl) {
  const hd = conjuredHD(cl);
  const prev = conjuredHD(cl - 1);
  const crossed = (n) => prev < n && hd >= n;
  const gained = [];
  if (crossed(2)) gained.push('Evasion');
  for (let t = 4; t <= hd; t += 4) if (prev < t) gained.push('Ability score increase');
  if (crossed(5)) gained.push('Devotion');
  if (crossed(7)) gained.push('Multiattack');
  if (crossed(11)) gained.push('Improved evasion');
  return { ...conjuredStats(hd), special: gained.join(', ') };
}

/** The wiki table as printed, one row per caster level, 1st to 40th. */
export const CONJURED_TABLE = Array.from({ length: 40 }, (_, i) => conjuredRow(i + 1));

/**
 * The three worksheet tables as closed forms on the level, so a progression
 * can run past its 20th row. Each reproduces every column of rows 1 to 20
 * (the tests pin them), and the Special column past 20th is the ability score
 * increase at every fourth Hit Die, which is where the tables put theirs.
 */
export const animalCompanionHD = (level) => (level >= 1 ? level + 1 - Math.floor((level + 1) / 4) : 0);
export const eidolonHD = (level) => (level >= 1 ? Math.ceil((level * 3) / 4) : 0);

const INCREASE_TEXT = 'Ability score increase';

/** One level's row for a kind: the table's columns and its Special entry. */
export function companionRow(kind, atLevel) {
  const level = Math.max(1, Math.floor(Number(atLevel) || 0));
  if (kind === 'conjured') return conjuredRow(level);
  if (kind === 'familiar') {
    return {
      naturalArmor: Math.ceil(level / 2),
      int: 5 + Math.ceil(level / 2),
      special: FAMILIAR_TABLE[level - 1]?.special ?? '',
    };
  }
  const hdOf = kind === 'eidolon' ? eidolonHD : animalCompanionHD;
  const hd = hdOf(level);
  const table = kind === 'eidolon' ? EIDOLON_TABLE : ANIMAL_COMPANION_TABLE;
  const crossedFourth = Math.floor(hd / 4) > Math.floor(hdOf(level - 1) / 4);
  const special = table[level - 1]?.special ?? (crossedFourth ? INCREASE_TEXT : '');
  const shared = {
    hd,
    goodSave: saveBase(hd, true),
    poorSave: saveBase(hd, false),
    feats: Math.ceil(hd / 2),
    special,
  };
  if (kind === 'eidolon') {
    const step = Math.floor((2 * level + 1) / 5);
    return {
      ...shared, bab: hd, skills: 4 * hd, naturalArmor: 2 * step, strDex: step,
      evoPool: hd, maxAttacks: 3 + Math.floor((level + 1) / 5),
    };
  }
  const third = Math.floor(level / 3);
  return {
    ...shared, bab: Math.floor((hd * 3) / 4), skills: hd, naturalArmor: 2 * third, strDex: third, tricks: 1 + third,
  };
}

/**
 * The levels at which a kind gains +1 to an ability score, up to `upTo`: the
 * table's own to 20th, then every fourth Hit Die. A conjured companion's are
 * Hit Dice, not levels.
 */
export function abilityIncreaseLevels(kind, upTo) {
  const top = Math.floor(Number(upTo) || 0);
  if (kind === 'conjured') return Array.from({ length: Math.max(0, Math.floor(top / 4)) }, (_, i) => 4 * (i + 1));
  if (kind !== 'animalCompanion' && kind !== 'eidolon') return [];
  const out = [];
  for (let level = 1; level <= top; level++) {
    if (splitAbilities(companionRow(kind, level).special).includes(INCREASE_TEXT)) out.push(level);
  }
  return out;
}

/**
 * The base forms a conjured companion is contracted in, as the sphere prints
 * them: the form's own natural armour (on top of the table's bonus), which
 * two saves are good, and the Medium stat line, speeds and starting attacks.
 * The scores and saves are what the sheet reads when the player leaves them
 * on auto; the speeds and attacks are prose for the player to copy, because
 * both are their own typed rows here.
 */
export const CONJURED_BASE_FORMS = [
  ['Avian', 2, { fort: true, ref: true, will: false },
    { str: 12, dex: 16, con: 13, int: 7, wis: 10, cha: 11 },
    'Speed 20 ft., fly 15 ft. (average, on its turn only); bite 1d4, 2 talons 1d4 (airborne)'],
  ['Biped', 2, { fort: true, ref: false, will: true },
    { str: 16, dex: 12, con: 13, int: 7, wis: 10, cha: 11 },
    'Speed 30 ft.; 2 slams 1d4'],
  // The wiki gives the ooze one good save, whatever the features text says
  // about every form having two; the form is kept as printed.
  ['Ooze', 4, { fort: true, ref: false, will: false },
    { str: 16, dex: 8, con: 16, int: 7, wis: 12, cha: 11 },
    'Speed 20 ft.; slam 1d6; cannot be tripped'],
  ['Orb', 2, { fort: false, ref: true, will: true },
    { str: 7, dex: 16, con: 13, int: 10, wis: 12, cha: 11 },
    'Speed 5 ft., hover 30 ft.; bite or slam 1d6; cannot be tripped'],
  ['Quadruped', 2, { fort: true, ref: true, will: false },
    { str: 14, dex: 14, con: 13, int: 7, wis: 10, cha: 11 },
    'Speed 40 ft.; bite 1d6'],
  ['Serpentine', 4, { fort: false, ref: true, will: true },
    { str: 12, dex: 16, con: 13, int: 7, wis: 10, cha: 11 },
    'Speed 20 ft.; bite 1d6, tail slap 1d6'],
  ['Vermin', 2, { fort: true, ref: true, will: false },
    { str: 12, dex: 16, con: 13, int: 7, wis: 10, cha: 11 },
    'Speed 20 ft., climb 20 ft.; bite 1d6; +6 CMD vs. trip'],
].map(([name, natural, goodSaves, scores, line]) => ({ name, natural, goodSaves, scores, line }));

export const conjuredBaseForm = (name) => CONJURED_BASE_FORMS
  .find((f) => f.name.toLowerCase() === String(name || '').trim().toLowerCase()) || null;

/**
 * The companion archetypes, and which of them the sums act on.
 *
 * Most archetypes are rules prose the player applies through the rows they
 * already own -- the warrior clears its own attacks list, the beast writes
 * its own Intelligence -- so most entries here are a label and a reminder.
 * The four that bend the progression itself (familiar, mage, mindless,
 * unwilling) and the two that cheapen the summon (familiar, puppet) are
 * worked out in `computeCompanion`; `sums` marks them so the panel can say
 * which ticks change numbers and which are notes to self.
 */
export const CONJURED_ARCHETYPES = [
  ['aquatic', 'Aquatic', 'Trades 20 ft. of one speed for a 20 ft. swim speed.', false],
  ['beast', 'Beast', 'Animal intellect: Int drops to 2 (auto Int follows), Handle Animal to direct, one more free (form) talent.', true],
  ['distinctKin', 'Distinct Kin', 'Counts as one chosen subtype (angel, demon…) and learns one of its languages.', false],
  ['familiar', 'Familiar', 'Half Hit Dice; the summon costs 2 fewer spell points.', true],
  ['guileful', 'Guileful Companion', 'Uses skill spheres; Trade Expertise free, may trade specials or attacks for more.', false],
  ['mage', 'Mage', 'd6 Hit Dice and poor BAB; casts as a Mid-Caster via Magical Companion.', true],
  ['martial', 'Martial Companion', 'Uses combat spheres as a Proficient practitioner; no evasion, devotion or multiattack.', false],
  ['mindless', 'Mindless', 'No Intelligence, feats or skills; +1 Hit Die at 4th caster level and every 4 after.', true],
  ['puppet', 'Puppet', 'Acts only on your spent actions; the summon costs 1 fewer spell point.', true],
  ['unwilling', 'Unwilling', 'Will saves to control it; +1 Hit Die at 4th caster level and every 4 after.', true],
  ['warrior', 'Warrior', 'Bipeds only: no natural attacks or multiattack, Battle Creature twice instead.', false],
].map(([id, label, note, sums]) => ({ id, label, note, sums }));

/**
 * How a conjured companion's level is found: the caster level, or a class.
 *
 * The caster level is the Conjuration sphere's own -- the global caster
 * level plus whatever that sphere's row on the Magic Spheres table adds, a
 * typed CL bonus or a forwarded one -- and never another sphere's.
 */
export const CONJURED_SPHERE = 'Conjuration';
/**
 * Where a companion's level comes from, one row per source: the kinds that
 * may use it, its label in the Level from picker, what the level's working
 * calls it, and the level it gives. A pinned level wins over every source
 * except a familiar's, which is always its master's. A kind's picker lists
 * its rows in this order, and a companion that names no source takes its
 * kind's first; one that names a source its kind does not offer counts
 * levels in a class, as it always has.
 */
export const LEVEL_SOURCES = [
  {
    id: 'master', kinds: ['familiar'], label: 'The master’s level',
    says: () => 'the master’s level',
    level: (b, m) => wholeLevel(m.level),
  },
  {
    // The conjured companion grows with its caster's caster level *in the
    // Conjuration sphere* -- the global CL plus that sphere's own bonuses,
    // which is the level its talents are cast at. A master with no magic side
    // has no sphere rows, and the plain caster level stands in.
    id: 'casterLevel', kinds: ['conjured'], label: 'Conjuration caster level',
    says: () => 'the Conjuration sphere’s caster level',
    level: (b, m) => {
      const sphere = typeof m.sphereCL === 'function' ? m.sphereCL(CONJURED_SPHERE) : null;
      return wholeLevel(sphere ?? m.casterLevel);
    },
  },
  {
    // A minion's level is whatever its source rows add up to; this first row
    // gives nothing until a class is picked instead.
    id: 'none', kinds: ['minion'], label: 'The rows below',
    says: () => 'no first source',
    level: () => 0,
  },
  {
    id: 'class', kinds: ['animalCompanion', 'eidolon', 'conjured', 'minion'], label: 'Levels in a class',
    says: (b) => (b.masterClass ? `the master’s levels in ${b.masterClass}` : 'no class named'),
    level: (b, m) => (b.masterClass ? wholeLevel(m.classLevelCount(b.masterClass)) : 0),
  },
  {
    // The Spheres beastmastery companion advances by Handle Animal or Ride
    // ranks instead of a class.
    id: 'handleAnimal', kinds: ['animalCompanion'], label: 'Handle Animal ranks',
    says: () => 'the master’s Handle Animal ranks',
    level: (b, m) => wholeLevel(m.skillRanks('Handle Animal')),
  },
  {
    id: 'ride', kinds: ['animalCompanion'], label: 'Ride ranks',
    says: () => 'the master’s Ride ranks',
    level: (b, m) => wholeLevel(m.skillRanks('Ride')),
  },
];

/** A level as a source gives it: a whole number, never below 0. The cap comes after. */
const wholeLevel = (n) => Math.max(0, Math.floor(Number(n) || 0));

/** A kind's choices for its Level from picker, as [id, label] pairs. */
const levelSourceOptions = (kind) => LEVEL_SOURCES.filter((s) => s.kinds.includes(kind)).map((s) => [s.id, s.label]);

/** The source a companion's level comes from (see LEVEL_SOURCES). */
export function levelSourceOf(kind, b) {
  const offered = LEVEL_SOURCES.filter((s) => s.kinds.includes(kind));
  const pick = kind === 'familiar' ? '' : String(b?.levelSource || '');
  if (!pick) return offered[0] || null;
  return offered.find((s) => s.id === pick) || LEVEL_SOURCES.find((s) => s.id === 'class');
}

export const CONJURED_LEVEL_SOURCES = levelSourceOptions('conjured');
export const MINION_LEVEL_SOURCES = levelSourceOptions('minion');

/**
 * The levels at which each kind gets a +1 to one ability score of its choice.
 * The conjured companion's are Hit Dice, not levels -- it gains one every
 * 4 HD possessed, so an archetype that bends its HD moves them too.
 */
export const ABILITY_INCREASE_LEVELS = {
  familiar: [],
  animalCompanion: [4, 9, 14, 20],
  eidolon: [5, 10, 15],
  conjured: [4, 8, 12, 16, 20, 24, 28],
};

/**
 * Natural attacks: the damage type each deals and whether it is primary (full
 * attack bonus) or secondary (-5, or -2 with Multiattack). Started from
 * `dataSheet!A112:C123`, whose last rows are off by one -- Slam, Sting, Talons
 * and Tail Slap follow the Bestiary's natural attacks table instead.
 */
export const NATURAL_ATTACKS = [
  ['Bite', 'B, P, and S', true],
  ['Claw', 'B and S', true],
  ['Gore', 'P', true],
  ['Hoof', 'B', false],
  ['Tentacle', 'B', false],
  ['Wing', 'B', false],
  ['Pincers', 'B', false],
  ['Slam', 'B', true],
  ['Sting', 'P', true],
  ['Talons', 'S', true],
  ['Tail Slap', 'B', false],
  ['Other', 'B, P, or S', false],
].map(([name, damageType, primary]) => ({ name, damageType, primary }));

/**
 * A natural attack by name, singular or plural and in any case: "claws" is
 * the Claw row and "talon" the Talons one. Every reader of the table -- a
 * companion's attack rows, the monster importer -- matches through this.
 */
const attackStem = (name) => String(name || '').trim().toLowerCase().replace(/s$/, '');
export const naturalAttack = (name) => (attackStem(name)
  ? NATURAL_ATTACKS.find((a) => attackStem(a.name) === attackStem(name)) || null
  : null);

/**
 * Body types and the item slots each can use, from `dataSheet!A168:R177`, and
 * whether the shape can grasp (hold a wand, open a door).
 */
export const BODY_TYPES = [
  ['Avian', ['Armor', 'Belt', 'Chest (saddle)', 'Eyes', 'Head', 'Headband', 'Neck', 'Ring 1', 'Ring 2', 'Wrist'], true],
  ['Biped (claws/paws)', ['Armor', 'Belt', 'Chest', 'Eyes', 'Head', 'Headband', 'Neck', 'Ring 1', 'Ring 2', 'Shoulders', 'Wrist'], true],
  ['Biped (hands)', ['Armor', 'Belt', 'Body', 'Chest', 'Eyes', 'Feet', 'Hands', 'Head', 'Headband', 'Neck', 'Ring 1', 'Ring 2', 'Shield', 'Shoulders', 'Wrists'], true],
  ['Piscine', ['Belt', 'Chest (saddle)', 'Eyes'], false],
  ['Quadruped (claws)', ['Armor', 'Belt (saddle)', 'Chest', 'Eyes', 'Head', 'Headband', 'Neck', 'Shoulders', 'Wrist'], false],
  ['Quadruped (hooves)', ['Armor', 'Belt (saddle)', 'Chest', 'Eyes', 'Feet (horseshoes)', 'Head', 'Headband', 'Neck', 'Shoulders'], false],
  ['Quadruped (other)', ['Armor', 'Belt (saddle)', 'Chest', 'Eyes', 'Head', 'Headband', 'Neck', 'Shoulders', 'Wrist'], false],
  ['Quadruped (short legs)', ['Armor', 'Eyes', 'Head', 'Headband', 'Neck', 'Shoulders'], false],
  ['Serpentine', ['Belt', 'Eyes', 'Headband'], false],
  ['Unusual (plant and vermin)', ['Belt', 'Eyes'], false],
].map(([name, slots, canGrasp]) => ({ name, slots, canGrasp }));

export const bodyType = (name) => BODY_TYPES.find((b) => b.name === name) || null;

/**
 * Whether a companion has an Armor slot to wear armour in. The animal
 * companion's body type says; the other kinds have no body types and always do.
 */
export const hasArmorSlot = (kind, b) => kind !== 'animalCompanion'
  || !!bodyType(b?.bodyType)?.slots.includes('Armor');

/** Whether a kind's armour is barding: armour for an animal, priced as for a non-humanoid. */
export const wearsBarding = (kind) => kind === 'animalCompanion' || kind === 'familiar';

/**
 * The armour a companion is wearing -- barding, on a mount -- or null when it
 * wears none. It is the item in the Armor slot, with the character's armour
 * columns added to the slot's row: type, AC bonus, enhancement, max Dex and
 * check penalty. A row taken off, or a body type with no Armor slot, wears
 * nothing. The check penalty is a penalty whichever sign it was typed with.
 */
export function companionArmor(kind, b) {
  const it = b?.items?.Armor;
  if (!it || typeof it !== 'object' || it.worn === false || !hasArmorSlot(kind, b)) return null;
  const cap = it.maxDex === null || it.maxDex === undefined || it.maxDex === '' ? NaN : Number(it.maxDex);
  const category = armorCategory(it.type);
  return {
    name: String(it.name ?? '').trim(),
    ac: Math.trunc(Number(it.acBonus) || 0) + Math.trunc(Number(it.enhancement) || 0),
    maxDex: Number.isFinite(cap) ? cap : null,
    acp: -Math.abs(Math.trunc(Number(it.acp) || 0)),
    category,
    // Medium and heavy armour slow the wearer, and a mount in medium or heavy
    // barding cannot fly. Heavy armour runs at three times speed, not four.
    slows: category >= 2,
    grounds: category >= 2 && wearsBarding(kind),
    run: category === 3 ? 3 : 4,
  };
}

/**
 * What the armour in a companion's Armor slot weighs and costs. The row takes
 * the armour table's figures, which are for a Medium humanoid; these scale
 * them for the companion's size and shape. Barding is priced as for a
 * non-humanoid, and so is an eidolon's or conjured companion's armour once
 * its base form is not a biped.
 */
export function companionArmorPrice(kind, b) {
  const it = b?.items?.Armor || {};
  const size = ARMOR_SIZE_FACTORS[b?.size] ? b.size : 'Medium';
  const f = ARMOR_SIZE_FACTORS[size];
  const form = String(b?.baseForm ?? '').trim();
  const humanoid = !wearsBarding(kind) && (!form || /^biped/i.test(form));
  const costTimes = humanoid ? f.cost : f.bardingCost;
  const round = (n) => Math.round(n * 100) / 100;
  return {
    size, humanoid, costTimes, weightTimes: f.weight,
    cost: round((Number(it.cost) || 0) * costTimes),
    weight: round((Number(it.weight) || 0) * f.weight),
  };
}

/**
 * A companion's movement rows with its armour's cut made: medium or heavy
 * armour slows a land speed (40 ft. to 30, 50 to 35, 60 to 40 -- the same
 * third off, to the square, that a load makes), and medium or heavy barding
 * stops a fly speed. Each cut row keeps what it was before as `uncut`. Swim,
 * climb and burrow rows are left alone.
 */
export function armoredSpeeds(rows, worked, armor) {
  if (!armor?.slows) return worked;
  return worked.map((w, i) => {
    const final = armor.grounds && /^fly\b/i.test(String(rows?.[i]?.type ?? '').trim()) ? 0
      : isLandSpeed(rows?.[i]) ? reducedSpeed(w.final) : w.final;
    return final === w.final ? w : { ...w, final, uncut: w.final };
  });
}

/* ------------------------------------------------------------------ *
 * What the table's abilities actually do -- which the engine does not know.
 * ------------------------------------------------------------------ */

/**
 * Rules text for a named ability, supplied by whatever packs are switched on.
 *
 * The companion tables grant abilities by name and stop there, because the
 * prose behind "Evasion" is a publisher's and this engine ships none of it.
 * `extension-runtime` fills this from the active packs on every refresh, the
 * same way it fills the option catalogues; empty is the normal state for
 * somebody running no packs, and reads as "no text for this one".
 */
let ABILITY_TEXT = new Map();

/** The key an ability is found by: its name, however it was capitalised or typeset. */
export const abilityTextKey = normalizeName;

export function setCompanionAbilityText(list) {
  ABILITY_TEXT = new Map();
  for (const entry of Array.isArray(list) ? list : []) {
    const key = abilityTextKey(entry?.name);
    // The last pack in wins. `activeExtensions` puts them bundled first and
    // local after, so somebody's own pack overrides a bundled one, as it does
    // everywhere else. (First-in-wins had it the other way round.)
    if (key) ABILITY_TEXT.set(key, entry);
  }
}

/** One ability's pack text, or null where no pack describes it. */
export function companionAbilityText(name) {
  return ABILITY_TEXT.get(abilityTextKey(name)) || null;
}

/* ------------------------------------------------------------------ *
 * Archetypes: what replaces the table's abilities.
 * ------------------------------------------------------------------ */

/**
 * The field a kind names its archetypes in. The familiar's has always been a
 * list ("Archetypes"), the animal companion's a single one; both are read as
 * a list. The conjured companion's are ticks and are not read here.
 */
const ARCHETYPE_FIELD = { familiar: 'archetypes', animalCompanion: 'archetype' };

/** The word an archetype's text calls the companion by, which swapKey strips. */
const ARCHETYPE_CLASS_WORD = { familiar: 'familiar', animalCompanion: 'animal companion' };

/** Whether a kind's table abilities can be swapped by an archetype or by hand. */
export const takesArchetypes = (kind) => !!ARCHETYPE_FIELD[kind];

/** The archetype names a companion's field holds, as typed. */
export function archetypeNamesOf(kind, b) {
  const v = b?.[ARCHETYPE_FIELD[kind]];
  if (!ARCHETYPE_FIELD[kind] || typeof v !== 'string') return [];
  return v.split(/[,;\n]/).map((s) => s.trim()).filter(Boolean);
}

/** "Valet", "valet (Familiar)" and "Valet archetype" are one archetype. */
export const archetypeKey = (name) => normalizeName(String(name ?? '')
  .replace(/\s*\((?:familiar|animal companion|companion)\)\s*$/i, '')
  .replace(/\s+archetype$/i, ''));

/**
 * Whether a familiar is a Protector: the tick, or the archetype named in its
 * field. Either way its hit points are its master's from 11th level.
 */
export const namesProtector = (b) => archetypeNamesOf('familiar', b).some((n) => archetypeKey(n) === 'protector');
export const isProtector = (b) => !!b?.protector || namesProtector(b);

/**
 * The familiar and animal companion archetypes the active packs describe,
 * filled by `extension-runtime` the way the ability text is. Empty when no
 * pack carries any, which leaves every companion on its table.
 */
let ARCHETYPES = new Map();

export function setCompanionArchetypes(list) {
  ARCHETYPES = new Map();
  for (const a of Array.isArray(list) ? list : []) {
    const key = archetypeKey(a?.name);
    // The last pack in wins, as with ability text.
    if (key && ARCHETYPE_FIELD[a.kind]) ARCHETYPES.set(`${a.kind}|${key}`, a);
  }
}

/** One archetype as a pack describes it, or null. */
export function companionArchetype(kind, name) {
  return ARCHETYPES.get(`${kind}|${archetypeKey(name)}`) || null;
}

/** Every archetype the packs carry for a kind, by name, for the field's suggestions. */
export function companionArchetypeNames(kind) {
  const names = [...ARCHETYPES.values()].filter((a) => a.kind === kind).map((a) => a.name);
  return [...new Set(names)].sort((a, b) => a.localeCompare(b));
}

/**
 * The table's abilities with the companion's archetypes and the player's own
 * changes made.
 *
 * An archetype the field names is found in the packs, or in the copy a
 * published sheet carries (`citedArchetypes`). Each of its features takes out
 * the abilities it replaces, at every level, or at the one level it names
 * ("the 7th-level evasion"). A feature with the same name as an ability takes
 * that one's place too: the valet's Deliver Touch Spells is the valet's
 * version. The feature then arrives at its own level.
 *
 * Then the player's own changes, for an archetype no pack describes or a
 * ruling at the table. Each is keyed by the name the ability had before them
 * (`abilityTextKey`), whether the table's or an archetype's:
 * `removedAbilities` takes it out, `replacedAbilities` renames it in place,
 * and `addedAbilities` (a list of `{ level, name }`) puts new ones at the end
 * of their level.
 *
 * `table` is every level's Special entry, not only those reached, so a feature
 * can say it replaces one that has not arrived yet.
 *
 * Returns `{ gains, info, applied, missing, clashes, removed, listed }`: the
 * gains in the shape `computeCompanion` makes them, `info[abilityTextKey(shown
 * name)]` saying where a changed one came from, the archetypes found, those
 * not found, each pair of them that changes the same ability, the abilities
 * removed by hand (`{ level, name }`) so they can be put back, and every row
 * but those added by hand (`{ level, name }`, null when nothing changed).
 */
export function swapCompanionAbilities(kind, b, gains, level, table) {
  const names = archetypeNamesOf(kind, b);
  // Read as own entries only: these maps come from a saved file.
  const own = (m) => (m && typeof m === 'object' && !Array.isArray(m) ? Object.entries(m) : []);
  const byHand = new Map(own(b?.replacedAbilities).map(([k, v]) => [k, String(v ?? '').trim()]).filter(([, v]) => v));
  const takenOut = new Set(own(b?.removedAbilities).filter(([, v]) => v === true).map(([k]) => k));
  const added = addedAbilitiesOf(b).filter((a) => a.name && a.level <= level);
  const cited = new Map(own(b?.citedArchetypes));
  if (!ARCHETYPE_FIELD[kind] || (!names.length && !byHand.size && !takenOut.size && !added.length)) {
    return { gains, info: {}, applied: [], missing: [], clashes: [], removed: [], listed: null };
  }

  const word = ARCHETYPE_CLASS_WORD[kind] || '';
  const keyOf = (n) => swapKey(n, word);
  // A swap key back to the table's own name for it, for saying what went.
  const tableNames = new Map();
  for (const row of table || []) {
    for (const n of splitAbilities(row.special)) if (!tableNames.has(keyOf(n))) tableNames.set(keyOf(n), n);
  }
  const labelOf = (k) => tableNames.get(swapBase(k)) || swapLabel(k);

  let rows = gains.flatMap((g) => (g.abilities || [g.text]).map((name) => ({ level: g.level, name })));
  const info = new Map();
  const applied = [];
  const missing = [];
  // Two archetypes that change the same ability cannot be taken together, as
  // with a class's. Both still apply; the clash is said, not settled.
  const touchedBy = [];             // [swap key, archetype name]
  const clashes = [];
  for (const typed of names) {
    const a = companionArchetype(kind, typed) || cited.get(archetypeKey(typed)) || null;
    if (!a || !Array.isArray(a.features)) { missing.push(typed); continue; }
    const aname = String(a.name ?? typed);
    applied.push(aname);
    const mine = a.features.flatMap((f) => [
      ...(Array.isArray(f?.replaces) ? f.replaces : []), ...(Array.isArray(f?.alters) ? f.alters : [])]);
    for (const other of [...new Set(touchedBy.map(([, n]) => n))]) {
      const shared = touchedBy.filter(([k, n]) => n === other && mine.some((m) => swapsMeet(k, m))).map(([k]) => labelOf(k));
      if (shared.length) clashes.push({ archetypes: [other, aname], abilities: [...new Set(shared)] });
    }
    for (const k of mine) touchedBy.push([k, aname]);
    for (const f of a.features) {
      const fname = String(f?.name ?? '').trim();
      if (!fname) continue;
      const own = keyOf(fname);
      const replaces = Array.isArray(f.replaces) ? f.replaces : [];
      const alters = Array.isArray(f.alters) ? f.alters : [];
      const level1 = Math.max(1, Number(f.level) || 1);
      // It takes the place of the first one it replaces at its own level, so
      // the list still reads in the table's order.
      let at = -1;
      const kept = [];
      for (const r of rows) {
        const k = keyOf(r.name);
        const goes = k === own || replaces.some((s) => swapBase(s) === k && (swapLevel(s) === null || swapLevel(s) === r.level));
        if (!goes) kept.push(r);
        else if (at === -1 && r.level === level1) at = kept.length;
      }
      rows = kept;
      if (level1 <= level) rows.splice(at === -1 ? rows.length : at, 0, { level: level1, name: fname });
      info.set(abilityTextKey(fname), {
        archetype: aname,
        text: String(f.text ?? ''),
        source: String(a.source || a.pack || ''),
        replaces: [...new Set(replaces.map(labelOf))],
        changes: [...new Set(alters.map(labelOf))],
      });
    }
  }
  // The player's own: taken out, then renamed, then added. Removal reads the
  // name from before any renaming, so putting one back brings back its
  // replacement too.
  const removed = [];
  rows = rows.filter((r) => {
    if (!takenOut.has(abilityTextKey(r.name))) return true;
    removed.push({ level: r.level, name: r.name });
    return false;
  });
  for (const r of rows) {
    const was = abilityTextKey(r.name);
    const to = byHand.get(was);
    // The name box holds the ability's own name until it is typed over.
    if (!to || abilityTextKey(to) === was) continue;
    info.set(abilityTextKey(to), { was: r.name, wasKey: was });
    r.name = to;
  }
  // The sheet draws the ones added by hand from `addedAbilities` itself, so
  // it is given the rest apart.
  const listed = rows.map((r) => ({ level: r.level, name: r.name }));
  // Each goes to the end of its level when the rows are grouped below.
  for (const a of added) rows.push({ level: a.level, name: a.name });

  // Back into gains, a level at a time, in the order the rows now stand; a
  // level that kept a note keeps it.
  const notes = new Map(gains.filter((g) => g.note).map((g) => [g.level, g.note]));
  const byLevel = new Map();
  for (const r of rows) {
    if (!byLevel.has(r.level)) byLevel.set(r.level, []);
    if (!byLevel.get(r.level).includes(r.name)) byLevel.get(r.level).push(r.name);
  }
  const out = [...byLevel].sort((x, y) => x[0] - y[0]).map(([lv, list]) => ({
    level: lv, text: list.join(', '), abilities: list, ...(notes.has(lv) ? { note: notes.get(lv) } : {}),
  }));
  return { gains: out, info: Object.fromEntries(info), applied, missing, clashes, removed, listed };
}

/**
 * The abilities added to a companion by hand, each with its place in
 * `addedAbilities` (`index`), its level as a whole number from 1, and its own
 * notes. One with no name yet is kept, so the sheet can show it to be named.
 */
export function addedAbilitiesOf(b) {
  return (Array.isArray(b?.addedAbilities) ? b.addedAbilities : [])
    .map((a, index) => (a && typeof a === 'object' && !Array.isArray(a) ? {
      index,
      level: Math.max(1, Math.floor(Number(a.level)) || 1),
      name: String(a.name ?? '').trim(),
      notes: String(a.notes ?? ''),
    } : null))
    .filter(Boolean);
}

/**
 * The abilities one row of the table's Special column names.
 *
 * The cell is a list -- "Link, share spells", "Ability score increase,
 * Multiattack" -- and each of those is a separate rule with separate text, so
 * the row is split before anything goes looking for any of it.
 */
export const splitAbilities = (text) => String(text ?? '')
  .split(',').map((x) => x.trim()).filter(Boolean);

/** How the animal companion's level is found: a class, or a skill's ranks. */
export const COMPANION_LEVEL_SOURCES = levelSourceOptions('animalCompanion');

/* ------------------------------------------------------------------ *
 * Skill lists -- the rows each worksheet came with.
 * ------------------------------------------------------------------ */

const S = (name, ability, trained = false, classSkill = false, spec = '') => ({
  name, spec, ability, trained, classSkill, ranks: 0, misc: 0,
});

/**
 * The familiar's and eidolon's full list: the character's skills
 * (STANDARD_SKILLS), one row each, less Artistry and Lore, which the
 * companion worksheets never carried.
 */
const COMPANION_SKILL_NAMES = [...new Set(STANDARD_SKILLS.map((s) => s.name))]
  .filter((n) => n !== 'Artistry' && n !== 'Lore');
const FULL_SKILLS = (cls) => COMPANION_SKILL_NAMES.map((name) => {
  const s = STANDARD_SKILLS.find((x) => x.name === name);
  return S(name, s.ability, s.trained, cls.has(name));
});

/** The rows each worksheet seeds, with the class skills it ticked. */
export function seedSkills(kind) {
  if (kind === 'animalCompanion') {
    // The worksheet's shorter, animal-shaped list.
    return [
      S('Acrobatics', 'Dex', false, true), S('Climb', 'Str', false, true), S('Escape Artist', 'Dex'),
      S('Fly', 'Dex', false, true), S('Intimidate', 'Cha'), S('Perception', 'Wis', false, true),
      S('Stealth', 'Dex', false, true), S('Survival', 'Wis'), S('Swim', 'Str', false, true),
    ];
  }
  if (kind === 'eidolon') {
    return FULL_SKILLS(new Set(['Bluff', 'Craft', 'Kn. (planes)', 'Perception', 'Sense Motive', 'Stealth']));
  }
  // The conjured companion's class skills, as the sphere lists them.
  if (kind === 'conjured') {
    return FULL_SKILLS(new Set(['Climb', 'Fly', 'Kn. (planes)', 'Stealth', 'Swim']));
  }
  // A minion's class skills depend on what it is, so none is ticked.
  if (kind === 'minion') return FULL_SKILLS(new Set());
  return FULL_SKILLS(new Set(['Acrobatics', 'Climb']));
}

/* ------------------------------------------------------------------ *
 * Empty blocks -- what a character carries before anything is typed.
 * ------------------------------------------------------------------ */

const scores = (base = 10) => Object.fromEntries(ABILITIES.map((k) => [k, { base, evo: 0, misc: 0 }]));

const common = (kind) => ({
  // The name a formula reads this companion by: `eidolon.hp` for the first
  // of a kind, `eidolon2.hp` for the next. Assigned when the block is
  // created and never changed by a rename or a reordering, exactly as a
  // tracker's id is -- a formula pointing at a companion cannot be broken by
  // calling it something else or moving it about.
  id: '',
  name: '',
  size: kind === 'familiar' ? 'Tiny' : 'Medium',
  masterLevelPenalty: 0,
  attackAbility: kind === 'familiar' ? '' : 'Str',
  attackBonus: 0,
  hp: { damage: 0, temp: 0, bonus: 0 },
  ac: { all: 0, touch: 0, ff: 0 },
  cmdOther: 0,
  cmbOther: 0,
  initBonus: 0,
  saves: { fort: { misc: 0 }, ref: { misc: 0 }, will: { misc: 0 } },
  // Movement rows, the character's shape: a type, a base and a bonus.
  speeds: [],
  skills: seedSkills(kind),
  attacks: [],
  feats: [],
  // Equipment. Every kind carries both, because every kind can be given
  // something: the animal companion's body type says which slots it has (the
  // map), and anything with no slot -- a familiar's ioun stone, a bag tied to
  // a saddle -- goes in the list. Each row is a name, a price, whether it is
  // being worn, and what it does, which is prose and so may forward a bonus
  // at any of the companion's own numbers. See COMPANION_TARGETS.
  items: {},
  slotless: [],
  specialQualities: '',
  // What the player has written about one of the table's abilities, keyed by
  // `abilityTextKey`. Theirs rather than a pack's, and theirs wins: a pack is
  // reference and this is the character. Keyed by name and not by level so
  // that an ability granted twice -- "Ability score increase" at 4th and 9th
  // -- is one rule with one description, said once.
  abilityNotes: {},
  notes: '',
});

/** An equipment row as it starts: worn, doing nothing, costing nothing. */
export const emptyCompanionItem = () => ({ name: '', cost: 0, worn: true, effect: '' });

/**
 * A feat or a trick as it starts.
 *
 * Three fields, because a feat is three things: where it came from, what it
 * is, and what it does. `source` is the level that granted it for a feat --
 * which is what the animal companion table hands out, one at a time -- and for
 * a trick is whether it was a bonus off that same table or taught with Handle
 * Animal. It used to have nowhere to go and ended up in the note; see
 * `normalizeCompanion`.
 */
export const emptyCompanionFeat = () => ({ source: '', name: '', notes: '' });

export function defaultFamiliar() {
  return {
    ...common('familiar'),
    creature: '',
    archetypes: '',
    specialAbility: '',
    abilities: '',
    protector: false,
    scores: { ...scores(10), int: { base: null, evo: 0, misc: 0 } },
  };
}

export function defaultAnimalCompanion() {
  return {
    ...common('animalCompanion'),
    levelSource: 'class',
    masterClass: '',
    levelOverride: null,
    creature: '',
    archetype: '',
    bodyType: '',
    hpAbility: 'Con',
    goodSaves: { fort: true, ref: true, will: false },
    scores: scores(10),
    abilityIncreases: ABILITY_INCREASE_LEVELS.animalCompanion.map((level) => ({ level, ability: '' })),
    tricks: [],
  };
}

export function defaultEidolon() {
  return {
    ...common('eidolon'),
    masterClass: '',
    levelOverride: null,
    alignment: '',
    baseForm: '',
    subtype: '',
    hpAbility: 'Con',
    goodSaves: { fort: true, ref: true, will: false },
    scores: scores(10),
    abilityIncreases: ABILITY_INCREASE_LEVELS.eidolon.map((level) => ({ level, ability: '' })),
    bonusEvoPoints: 0,
    evolutions: [],
    baseEvolutions: '',
    dr: '',
    resistances: '',
    immunities: '',
  };
}

export function defaultConjured() {
  return {
    ...common('conjured'),
    levelSource: 'casterLevel',
    masterClass: '',
    levelOverride: null,
    baseForm: '',
    alignment: '',
    // Which companion archetypes it was contracted with, by id off
    // CONJURED_ARCHETYPES -- ticks, because a companion may hold several.
    archetypes: {},
    hpAbility: 'Con',
    goodSaves: { fort: true, ref: true, will: false },
    // Every base is auto: null reads as the chosen base form's score (with
    // the Small adjustment where the companion was made Small), the way the
    // familiar's Intelligence already reads its table. A number pins it.
    scores: Object.fromEntries(ABILITIES.map((k) => [k, { base: null, evo: 0, misc: 0 }])),
    abilityIncreases: ABILITY_INCREASE_LEVELS.conjured.map((level) => ({ level, ability: '' })),
    // The Conjuration talents on this companion: the (form) and (type) talents
    // shaping it, and the others (a row with `group: 'other'`, see
    // isOtherConjurationTalent). They are spent from the master's magic
    // talents, so nothing here budgets them; the list is what this companion
    // is built of.
    talents: [],
    // Feats past the table's one per odd Hit Die, granted by whatever grants
    // them; a number or a formula, like the bonus boxes.
    bonusFeats: 0,
    // Its own casting tradition, once a talent or the mage archetype makes it
    // a caster: a name, and the drawbacks and boons, each a line of prose.
    tradition: emptyCompanionTradition(),
    dr: '',
    resistances: '',
    immunities: '',
  };
}

/** A minion's progression boxes, in the order its panel lists them, with each one's label. */
export const MINION_PROGRESSION = [
  ['hd', 'Hit Dice'],
  ['bab', 'BAB'],
  ['goodSave', 'Good save'],
  ['poorSave', 'Poor save'],
  ['naturalArmor', 'Natural armor'],
  ['strDex', 'Str/Dex bonus'],
  ['skills', 'Skill ranks'],
  ['feats', 'Feats'],
];

/**
 * A minion: a creature made or commanded by something other than the four
 * tables (raised undead, a construct, a tamed animal). Its level comes from
 * its source rows and every progression number is a box of its own, blank
 * for the plain rule (minionRow) or a number or formula on the level.
 */
export function defaultMinion() {
  return {
    ...common('minion'),
    levelSource: 'none',
    masterClass: '',
    levelOverride: null,
    creature: '',
    madeBy: '',
    hpAbility: 'Con',
    hitDie: 8,
    hpPerDie: '',
    // How many of this creature there are, and the damage on each after the
    // first (the first's is `hp.damage`).
    copies: 1,
    copyDamage: [],
    babRate: '',
    goodSaves: { fort: true, ref: false, will: false },
    progression: Object.fromEntries(MINION_PROGRESSION.map(([key]) => [key, ''])),
    scores: scores(10),
    abilityIncreases: [],
    dr: '',
    resistances: '',
    immunities: '',
  };
}

/**
 * A conjured companion's talent rows fall in two groups on its tab: the (form)
 * and (type) talents that shape it, and its other Conjuration talents. One
 * list holds both, so a talent's notes, formulas and go-to place do not depend
 * on its group; `group: 'other'` marks the second, and a row without it (every
 * row saved before the split) is a (form) or (type) talent.
 */
export const isOtherConjurationTalent = (t) => t?.group === 'other';

/**
 * A casting companion's tradition with nothing chosen: natural casting.
 * `boughtOff` lists the drawback feats and `boons` the other boons; each
 * costs two drawbacks, as on the character's tradition.
 */
const emptyCompanionTradition = () => ({ name: '', drawbacks: [], boughtOff: [], boons: [] });

export const defaultCompanion = (kind) => ({
  familiar: defaultFamiliar,
  animalCompanion: defaultAnimalCompanion,
  eidolon: defaultEidolon,
  conjured: defaultConjured,
  minion: defaultMinion,
}[kind]());

/**
 * A stored block brought up to the current shape: a document saved before a
 * field existed gets the default for it, and lists are always lists.
 */
export function normalizeCompanion(kind, block) {
  const base = defaultCompanion(kind);
  const b = block && typeof block === 'object' ? block : {};
  const out = { ...base, ...b };
  // A picture of it, by address, the way the character's own portrait is kept.
  out.image = typeof b.image === 'string' ? b.image : '';
  for (const key of ['hp', 'ac', 'saves', 'goodSaves', 'progression']) {
    if (base[key]) out[key] = { ...base[key], ...(b[key] && typeof b[key] === 'object' ? b[key] : {}) };
  }
  if (kind === 'minion' && !Array.isArray(out.copyDamage)) out.copyDamage = [];
  // The lists a companion has only once something is added to one: more
  // level sources, traits, templates and perks. Rows that are not objects go.
  for (const key of ['levelSources', 'traits', 'templates', 'perks']) {
    if (!(key in out)) continue;
    if (!Array.isArray(out[key])) delete out[key];
    else out[key] = out[key].filter((r) => r && typeof r === 'object' && !Array.isArray(r));
  }
  // Speeds are rows; a block saved with the five speed boxes it used to have
  // is read into them (legacySpeedRows).
  out.speeds = Array.isArray(b.speeds) ? b.speeds.map(speedRow) : legacySpeedRows(b.speed);
  delete out.speed;
  for (const k of ['fort', 'ref', 'will']) out.saves[k] = { misc: 0, ...(out.saves[k] || {}) };
  out.scores = Object.fromEntries(ABILITIES.map((k) => [
    k, { ...base.scores[k], ...(b.scores?.[k] && typeof b.scores[k] === 'object' ? b.scores[k] : {}) },
  ]));
  for (const key of ['skills', 'attacks', 'feats', 'tricks', 'evolutions', 'slotless', 'abilityIncreases', 'talents']) {
    if (Array.isArray(base[key]) && !Array.isArray(out[key])) out[key] = base[key];
  }
  if (!out.items || typeof out.items !== 'object') out.items = {};
  // Guarded by kind: the familiar keeps `archetypes` as the prose field it
  // has always been, and only the conjured companion's is the tick map.
  if (kind === 'conjured' && (!out.archetypes || typeof out.archetypes !== 'object')) out.archetypes = {};
  if (kind === 'conjured') {
    const tr = out.tradition && typeof out.tradition === 'object' ? out.tradition : {};
    out.tradition = {
      ...emptyCompanionTradition(),
      ...tr,
      drawbacks: Array.isArray(tr.drawbacks) ? tr.drawbacks : [],
      boughtOff: Array.isArray(tr.boughtOff) ? tr.boughtOff : [],
      boons: Array.isArray(tr.boons) ? tr.boons : [],
    };
    // Every drawback left after the boons gives spell points, so there is no
    // split to save.
    delete out.tradition.boonSP;
  }
  if (!out.abilityNotes || typeof out.abilityNotes !== 'object') out.abilityNotes = {};
  // Abilities replaced, removed or added by hand. Each is made the first time
  // it is used, so a companion that never was saves nothing.
  for (const key of ['replacedAbilities', 'removedAbilities']) {
    if (key in out && (!out[key] || typeof out[key] !== 'object' || Array.isArray(out[key]))) delete out[key];
  }
  if ('addedAbilities' in out) {
    if (!Array.isArray(out.addedAbilities)) delete out.addedAbilities;
    else out.addedAbilities = out.addedAbilities.filter((a) => a && typeof a === 'object' && !Array.isArray(a));
  }
  // A document saved before equipment could do anything holds a name and a
  // cost; the two new fields default the way a player would expect -- a thing
  // written down is a thing being worn, and it does nothing until it is told
  // to. The slot map is keyed by slot name and is not a list, so both shapes
  // are filled in the same way.
  const item = (it) => ({ ...emptyCompanionItem(), ...(it && typeof it === 'object' ? it : {}) });
  out.items = Object.fromEntries(Object.entries(out.items).map(([slot, it]) => [slot, item(it)]));
  out.slotless = out.slotless.map(item);
  /*
   * Feats and tricks gained their Source column after the fact. Before it the
   * importer had nowhere to put the level a feat arrives at, so it wrote the
   * level into the note -- "Level 5", the whole of the note, and the only
   * shape it ever wrote. That exact shape moves across to where it belongs;
   * anything a player typed does not match it and stays where they put it.
   */
  const sourced = (r) => {
    const row = { ...emptyCompanionFeat(), ...(r && typeof r === 'object' ? r : {}) };
    const note = String(row.notes ?? '').trim();
    if (!String(row.source ?? '').trim() && /^Level \d+$/.test(note)) {
      row.source = note;
      row.notes = '';
    }
    return row;
  };
  out.feats = out.feats.map(sourced);
  if (Array.isArray(out.tricks)) out.tricks = out.tricks.map(sourced);
  return out;
}

/**
 * A kind's stored value brought up to the current shape: a list of blocks.
 *
 * Every document saved before a character could keep more than one companion
 * holds a single block object where the list now goes; it becomes a list of
 * one. Whatever arrives, every block is normalised and every block has an id
 * -- the first takes the kind's own name, which is every spelling that
 * existed before a character could keep more than one, and a block that
 * somehow lost its id is named after its place rather than left unreadable.
 */
export function normalizeCompanionList(kind, value) {
  const list = Array.isArray(value) ? value
    : value && typeof value === 'object' ? [value] : [];
  if (!list.length && !startsEmpty(kind)) list.push(defaultCompanion(kind));
  return list.map((b, i) => {
    const out = normalizeCompanion(kind, b);
    // An id is a name a formula reads, so it has the shape of one: letters,
    // digits and underscores, starting with a letter. Anything else -- a
    // blank, or a value something wrote into the field that was never an
    // id -- is replaced by the block's positional name rather than published
    // to the scope and printed on the tab as it stands.
    if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(String(out.id || ''))) out.id = i === 0 ? kind : `${kind}${i + 1}`;
    return out;
  });
}

/**
 * Every companion's id once, across all four kinds.
 *
 * The id is the name formulas read it by, so two blocks sharing one -- an
 * imported file, a hand edit, two documents' companions pasted together --
 * would answer to the same `eidolon2.*` and the second would be unreachable.
 * The first keeps it; a later one takes the next free name of its own kind,
 * as `addCompanion` would have given it.
 */
export function uniqueCompanionIds(d) {
  const seen = new Set();
  for (const kind of COMPANION_KINDS) {
    for (const b of d[kind] || []) {
      if (!b) continue;
      if (seen.has(String(b.id))) {
        let id = kind;
        for (let n = 2; seen.has(id) || companionEntries(d).some(({ b: x }) => x !== b && x.id === id); n++) {
          id = `${kind}${n}`;
        }
        b.id = id;
      }
      seen.add(String(b.id));
    }
  }
}

/* ------------------------------------------------------------------ *
 * Whether a block holds anything the player put there.
 * ------------------------------------------------------------------ */

export function companionInUse(kind, block) {
  if (!block) return false;
  // A minion exists only because it was added.
  if (startsEmpty(kind)) return true;
  if (String(block.name || '').trim()) return true;
  if (['traits', 'templates', 'perks'].some((key) => (block[key] || []).some((r) => String(r?.name || '').trim()))) return true;
  if ((block.attacks || []).length || (block.feats || []).length) return true;
  if ((block.evolutions || []).length || (block.tricks || []).length) return true;
  // Something it has been given counts too: a companion nobody has named yet
  // but has already been handed a saddle is a companion, and its stats have
  // to be aimable at or the saddle has nowhere to send its bonus.
  if ((block.slotless || []).some((it) => String(it?.name || '').trim() || String(it?.effect || '').trim())) return true;
  if (Object.values(block.items || {}).some((it) => String(it?.name || '').trim() || String(it?.effect || '').trim())) return true;
  if (kind === 'animalCompanion' && (block.masterClass || block.levelOverride !== null)) return true;
  if (kind === 'eidolon' && (block.masterClass || block.levelOverride !== null)) return true;
  // A conjured companion is in use as soon as it has been shaped at all: a
  // base form or an archetype chosen, a talent written down, a level pinned.
  if (kind === 'conjured') {
    if (block.masterClass || block.levelOverride !== null) return true;
    if (String(block.baseForm || '').trim()) return true;
    if ((block.talents || []).some((t) => String(t?.name || '').trim())) return true;
    if (Object.values(block.archetypes || {}).some(Boolean)) return true;
  }
  return false;
}

/** Whether any of a kind's companions is in use -- what lights the tab. */
export const companionsInUse = (kind, list) => (Array.isArray(list) ? list : [list])
  .some((b) => companionInUse(kind, b));

/**
 * The scope prefix one block's numbers live under: its id. That is the bare
 * kind name for the first of its kind (every spelling that predates keeping
 * more than one) and `eidolon2`, `eidolon3` for the rest. What the panel
 * prints beside a field is what a formula reads and what a bonus is aimed
 * at, so all three come from here.
 */
export const companionScopeName = (kind, block) => String(block?.id || kind);

/* ------------------------------------------------------------------ *
 * The sums.
 * ------------------------------------------------------------------ */

const abilityKey = abilityOf;

/** Whether a box was left empty, as against holding a number (0 included). */
const isBlank = (v) => v === '' || v === null || v === undefined;

/**
 * The highest level a kind's progression reaches. The worksheet tables stop
 * at 20 and the conjured table at 40; `master.levelCap` (the campaign's
 * highest level, while its rule lets companions pass 20th) raises both. A
 * minion's numbers are its own boxes, so nothing stops it.
 */
export const NO_LEVEL_CAP = 999;
const TABLE_ROWS = { conjured: 40, minion: NO_LEVEL_CAP };
export const companionLevelCap = (kind, master) => Math.max(TABLE_ROWS[kind] || 20, Math.floor(Number(master?.levelCap) || 0));

/**
 * A companion's level and how it was reached.
 *
 * The sources add up: the Level from row (`master.classLevelCount(name)`
 * counts a class's levels, `master.skillRanks(name)` a skill's ranks), then
 * each row of `levelSources` (a label and a number or formula, worked out
 * before this is called), then whatever was forwarded at `<id>.level`. A
 * typed `levelOverride` stands in for all of them. The total stops at the
 * kind's cap, or at the block's own Highest level when that is lower, and the
 * master level penalty comes off last. Under the campaign's HD limit
 * (`master.rules.hdLimit`, a number) an animal companion's level then drops
 * to the highest one whose Hit Dice fit.
 *
 * Returns `{ parts, sum, raw, cap, capWhy, penalty, hdLimit, hdLimitTook,
 * level }`: `parts` are the sources as `{ label, value }`, `raw` the level
 * before the penalty, `hdLimitTook` the levels the HD limit took off.
 */
export function companionLevel(kind, b, master, forwardedLevel = 0) {
  const parts = [];
  if (kind !== 'familiar' && pinnedLevel(b)) {
    parts.push({ label: 'the level typed in', value: wholeLevel(b.levelOverride) });
  } else {
    const first = levelSourceOf(kind, b);
    if (first.id !== 'none') parts.push({ label: first.says(b), value: wholeLevel(first.level(b, master, kind)) });
    (Array.isArray(b.levelSources) ? b.levelSources : []).forEach((row, i) => {
      if (!row || typeof row !== 'object' || isBlank(row.formula)) return;
      parts.push({
        label: String(row.label ?? '').trim() || `source ${i + 2}`,
        value: Math.floor(Number(row.formula) || 0),
      });
    });
    const fwd = Math.trunc(Number(forwardedLevel) || 0);
    if (fwd) parts.push({ label: 'forwarded', value: fwd, note: ELSEWHERE });
  }
  const sum = parts.reduce((n, x) => n + x.value, 0);
  const tableCap = companionLevelCap(kind, master);
  const own = Math.floor(Number(b.levelMax) || 0);
  const cap = own > 0 ? Math.min(tableCap, own) : tableCap;
  const raw = Math.max(0, Math.min(cap, sum));
  const penalty = Math.abs(Math.floor(Number(b.masterLevelPenalty) || 0));
  // The campaign's HD limit: an animal companion's level stops at the last
  // one whose Hit Dice are within it.
  const limit = kind === 'animalCompanion' ? master?.rules?.hdLimit : null;
  const hdLimit = typeof limit === 'number' && Number.isFinite(limit) ? Math.max(0, Math.floor(limit)) : null;
  const unlimited = Math.max(0, raw - penalty);
  let level = unlimited;
  if (hdLimit !== null) while (level > 0 && animalCompanionHD(level) > hdLimit) level--;
  return {
    parts, sum, raw, cap,
    capWhy: own > 0 && own <= tableCap ? 'the highest level set' : 'the progression stops there',
    penalty,
    hdLimit,
    hdLimitTook: unlimited - level,
    level,
  };
}

/**
 * A minion's progression numbers at a level. Each box of `b.progression` is
 * a number (a formula already worked out) or blank; a blank takes the plain
 * rule: Hit Dice equal to the level, BAB at the picked rate (three quarters
 * unless `babRate` says full or half), the base saves a creature of that
 * many dice has, and nothing for the rest. A blank `skills` or `feats` means
 * no budget is kept.
 */
export function minionRow(b, level) {
  const p = b?.progression && typeof b.progression === 'object' ? b.progression : {};
  const whole = (v, fallback) => (isBlank(v) ? fallback : Math.max(0, Math.floor(Number(v) || 0)));
  const hd = level >= 1 ? whole(p.hd, level) : 0;
  const rate = { full: 1, half: 0.5 }[b?.babRate] ?? 0.75;
  return {
    hd,
    bab: whole(p.bab, Math.floor(hd * rate)),
    goodSave: whole(p.goodSave, saveBase(hd, true)),
    poorSave: whole(p.poorSave, saveBase(hd, false)),
    naturalArmor: whole(p.naturalArmor, 0),
    strDex: whole(p.strDex, 0),
    skills: whole(p.skills, null),
    feats: whole(p.feats, null),
    special: '',
  };
}

/**
 * The progressions a minion's boxes can be filled with, as [id, label].
 * `typed` empties them.
 */
export const MINION_PRESETS = [
  ['animalCompanion', 'Animal companion'],
  ['eidolon', 'Eidolon'],
  ['conjured', 'Conjured companion'],
  ['typed', 'Clear'],
];

/**
 * A preset as `{ hitDie, progression }`: the closed forms companionRow uses,
 * written out as formulas on the minion's own level and Hit Dice (`id` is
 * the name formulas read it by). Null for a preset that is not one.
 */
export function minionPreset(id, preset) {
  const level = `${id}.level`;
  const hd = `${id}.hd`;
  const saves = { goodSave: `2 + floor(${hd} / 2)`, poorSave: `floor(${hd} / 3)`, feats: `ceil(${hd} / 2)` };
  const blank = Object.fromEntries(MINION_PROGRESSION.map(([key]) => [key, '']));
  switch (preset) {
    case 'animalCompanion': return {
      hitDie: 8,
      progression: {
        ...blank, ...saves,
        hd: `${level} + 1 - floor((${level} + 1) / 4)`,
        bab: `floor(${hd} * 3 / 4)`,
        naturalArmor: `2 * floor(${level} / 3)`,
        strDex: `floor(${level} / 3)`,
        skills: hd,
      },
    };
    case 'eidolon': return {
      hitDie: 10,
      progression: {
        ...blank, ...saves,
        hd: `ceil(${level} * 3 / 4)`,
        bab: hd,
        naturalArmor: `2 * floor((2 * ${level} + 1) / 5)`,
        strDex: `floor((2 * ${level} + 1) / 5)`,
        skills: `4 * ${hd}`,
      },
    };
    case 'conjured': return {
      hitDie: 10,
      progression: {
        ...blank, ...saves,
        hd: `ceil(${level} * 3 / 4)`,
        bab: hd,
        naturalArmor: `floor(${hd} / 2)`,
        skills: hd,
      },
    };
    case 'typed': return { hitDie: null, progression: blank };
    default: return null;
  }
}

/** The dice a minion may roll for hit points. */
export const MINION_HIT_DICE = [6, 8, 10, 12];

/** A minion's hit die size: the one picked, else a d8. */
export const minionHitDie = (b) => (MINION_HIT_DICE.includes(Number(b?.hitDie)) ? Number(b.hitDie) : 8);

/** The cohort each kind can be made under the campaign's Leadership perks rule. */
export const COHORT_KINDS = { familiar: 'familiarCohort', animalCompanion: 'awakenedAnimal' };

/** The cohort a companion is, or '' when it is none or the campaign has no such rule. */
export const cohortOf = (kind, b, rules) => (rules?.perks && b?.cohort && b.cohort === COHORT_KINDS[kind] ? b.cohort : '');

/** The kind each kind can merge with, under the campaign's Merged companions rule. */
export const MERGE_KINDS = { familiar: 'animalCompanion', animalCompanion: 'familiar' };

/**
 * The merged pairs on a character as `{ kind, base, partKind, part }`. A
 * block's `mergeWith` names a block of the other kind by id, and the block
 * that names is the base. Each block is in one pair at most: familiars are
 * read first, and a pair that would reuse a block is left out.
 */
export function companionMerges(d) {
  const used = new Set();
  const out = [];
  for (const kind of Object.keys(MERGE_KINDS)) {
    const partKind = MERGE_KINDS[kind];
    for (const base of d?.[kind] || []) {
      const want = String(base?.mergeWith || '');
      const part = want ? (d[partKind] || []).find((x) => String(x?.id) === want) : null;
      if (!part || used.has(base) || used.has(part)) continue;
      used.add(base);
      used.add(part);
      out.push({ kind, base, partKind, part });
    }
  }
  return out;
}

/**
 * What a merged pair's base takes from its part, read off the part as
 * already worked out (computeCompanion's `merge`). A familiar gives its
 * Intelligence, the familiar table's natural armor, half the master's hit
 * points and its abilities. An animal companion gives its level, its ability
 * score picks and its abilities; the base works the table out at that level
 * less its base form's CR.
 */
export function mergeInput({ partKind, part }) {
  const k = part?.calc || {};
  const name = String(part?.name || '').trim() || COMPANION_LABELS[partKind];
  const shared = { from: partKind, id: part?.id, name, gains: k.gains || [] };
  return partKind === 'familiar'
    ? { ...shared, int: k.scores?.int?.base, natural: k.tableNatural, hp: k.hpFromMaster }
    : { ...shared, level: k.level, increases: part?.abilityIncreases || [] };
}

/** The kind a template row carries when it is a simple class template. */
export const SIMPLE_TEMPLATE = 'simple class';

/** A companion's simple class templates. */
export const simpleTemplates = (b) => (Array.isArray(b?.templates) ? b.templates : [])
  .filter((t) => t && typeof t === 'object' && t.type === SIMPLE_TEMPLATE);

/** A level typed into the override field, which wins over every source. */
const pinnedLevel = (b) => isPinned(b.levelOverride);

/**
 * Where the level came from, in words: the first line of the level's working
 * (see `companionBreakdown`), and what the override field's placeholder says
 * it is standing in for.
 */
export function levelSourceLabel(kind, b) {
  if (kind !== 'familiar' && pinnedLevel(b)) return 'the level typed in';
  return levelSourceOf(kind, b).says(b);
}

/**
 * The name a companion's skill row answers to, so `{= eidolon.skill.stealth}`
 * and `{eidolon.skill.stealth += 2}` can never mean two different rows --
 * the same rule the character's own skills follow, one level down.
 */
export const companionSkillKey = (s) => slug(s?.spec ? `${s.name} ${s.spec}` : s?.name);

/** The name a natural attack answers to: `eidolon.attack.bite`. */
export const companionAttackKey = (a) => slug(a?.type);

/**
 * A bonus block filled out, whatever was handed in.
 *
 * `computeCompanion` is pure and is called with three arguments as often as
 * four, so the fourth has to survive being absent, half present, or holding a
 * string where a number was meant.
 */
function bonusesFor(x) {
  const n = (v) => Math.trunc(Number(v) || 0);
  const map = (v) => (v && typeof v === 'object' ? v : {});
  const b = map(x);
  return {
    hp: n(b.hp),
    level: n(b.level),
    attack: n(b.attack),
    damage: n(b.damage),
    init: n(b.init),
    cmd: n(b.cmd),
    cmb: n(b.cmb),
    ac: n(b.ac),
    touch: n(b.touch),
    ff: n(b.ff),
    evoPool: n(b.evoPool),
    saves: map(b.saves),
    scores: map(b.scores),
    skill: map(b.skill),
    attackBy: map(b.attackBy),
    damageBy: map(b.damageBy),
  };
}

/**
 * Everything the sheet worked out for one companion.
 *
 * `master` is `{ level, bab, hp, baseSaves: {fort, ref, will}, skillRanks(name, spec),
 * classLevelCount(name) }`. Returns `{ calc, skills, attacks }`: the block-level
 * numbers (ability totals included, under `calc.scores`) and the two row lists
 * with each row's derived fields added, ready to be written back.
 *
 * `bonuses` is what has been forwarded at this companion from elsewhere on
 * the character -- something it is wearing, a feature of its master's, a buff
 * -- under the same names the scope publishes each stat by. Each one is kept
 * *beside* what was typed rather than folded into it, for the reason the
 * character's own skills keep theirs beside Misc: the column has to go on
 * saying what was written in it, and the row has to go on adding up.
 */
export function computeCompanion(kind, block, master, bonuses = null, merge = null) {
  const b = block;
  const fwd = bonusesFor(bonuses);
  const rules = master?.rules || {};
  const arch = (id) => kind === 'conjured' && !!b.archetypes?.[id];
  const protector = kind === 'familiar' && isProtector(b);
  const leveled = companionLevel(kind, b, master, fwd.level);
  const { penalty, raw, level } = leveled;
  const cohort = cohortOf(kind, b, rules);
  /*
   * The conjured companion's row is worked out rather than looked up, because
   * its archetypes bend the Hit Dice and every column follows the dice: the
   * familiar archetype has half the normal dice, rounded down -- "still 1 HD
   * at 1st, on half hit points", as written -- the mindless and unwilling
   * add a die at 4th caster level and every 4 after, and BAB, saves, natural
   * armour and feats all move with the total. The plain case reproduces
   * CONJURED_TABLE -- which is the wiki's -- exactly.
   *
   * Half the dice, not the dice of half the level: the two part company at
   * some levels (15 dice halve to 7; a 10th-level companion has 8), and the
   * archetype's text leads with the dice. `effLevel` is the caster level
   * those dice correspond to -- the row a plain companion of that many would
   * be on -- and is where the Special column's gains are read from, so a
   * familiar's evasion arrives at its own 2nd die rather than at its
   * master's 2nd level. The extra mindless and unwilling dice are left out of
   * it: they bring no specials.
   */
  const normalHD = kind === 'conjured' ? conjuredHD(level) : 0;
  let ownHD = normalHD;
  let halfHp = false;
  if (arch('familiar')) {
    ownHD = Math.floor(normalHD / 2);
    if (normalHD === 1) { ownHD = 1; halfHp = true; }
  }
  const effLevel = arch('familiar') ? Math.min(level, Math.floor((ownHD * 4) / 3)) : level;
  const bonusHD = (arch('mindless') || arch('unwilling')) && level >= 1 ? Math.floor(level / 4) : 0;
  const row = kind === 'conjured' ? conjuredStats(ownHD + bonusHD)
    : kind === 'minion' ? minionRow(b, level)
      : companionRow(kind, level);
  const hd = kind === 'familiar' ? level : (level >= 1 ? row.hd : 0);
  const form = kind === 'conjured' ? conjuredBaseForm(b.baseForm) : null;
  const size = sizeModifiers(b.size);
  const sizeAC = size.ac;

  // A merged companion (a campaign rule, see mergeInput). An animal companion
  // base takes the familiar's side as worked out on the familiar. A familiar
  // base takes the animal companion table's row at that companion's level
  // less the base form's CR, which counts as at least 1.
  const fromFamiliar = kind === 'animalCompanion' && merge?.from === 'familiar' ? merge : null;
  const fromAnimal = kind === 'familiar' && merge?.from === 'animalCompanion' ? merge : null;
  const mergeCR = fromAnimal ? Math.max(1, Math.floor(Number(b.baseCR) || 0)) : 0;
  const acLevel = fromAnimal ? Math.max(0, (Number(fromAnimal.level) || 0) - mergeCR) : 0;
  const acRow = acLevel >= 1 ? companionRow('animalCompanion', acLevel) : null;

  // Ability scores. Str and Dex carry the table's bonus; the chosen abilities
  // carry the +1s at the increase levels; the eidolon's evolutions add on top.
  const strDex = (kind === 'familiar' || kind === 'conjured' || level < 1 ? 0 : row.strDex) + (acRow ? acRow.strDex : 0);
  const increases = {};
  // The +1s picked on the merged animal companion, at the reduced level.
  for (const inc of acRow ? fromAnimal.increases || [] : []) {
    const k = abilityKey(inc.ability);
    if (k && acLevel >= (Number(inc.level) || Infinity)) increases[k] = (increases[k] || 0) + 1;
  }
  for (const inc of b.abilityIncreases || []) {
    const k = abilityKey(inc.ability);
    // The conjured companion's increases arrive by Hit Dice, everyone else's
    // by level -- so a conjured familiar-archetype's half HD delays them.
    const reached = kind === 'conjured' ? hd : level;
    if (k && reached >= (Number(inc.level) || Infinity)) increases[k] = (increases[k] || 0) + 1;
  }
  const scores = {};
  for (const k of ABILITIES) {
    const s = b.scores?.[k] || {};
    let base = Number(s.base);
    if (kind === 'familiar' && k === 'int' && (s.base === null || s.base === undefined || s.base === '')) {
      base = row.int;
    }
    if (kind === 'conjured' && (s.base === null || s.base === undefined || s.base === '')) {
      // Auto reads the chosen base form's line; the beast archetype's animal
      // intellect pins the auto Intelligence at 2. Choosing Small at creation
      // is +2 Dex, -2 Str on that line -- only the auto bases move with it,
      // since a typed number is the player's own to adjust.
      base = arch('beast') && k === 'int' ? 2 : (form ? form.scores[k] : 10);
      if (b.size === 'Small') base += k === 'dex' ? 2 : k === 'str' ? -2 : 0;
    }
    if (!Number.isFinite(base)) base = 10;
    // An Awakened Animal has the Intelligence a familiar of its Hit Dice
    // would, when that is higher than its own.
    if (k === 'int' && cohort === 'awakenedAnimal' && hd >= 1) base = Math.max(base, companionRow('familiar', hd).int);
    // Merged with a familiar, it has the familiar's Intelligence.
    if (k === 'int' && fromFamiliar && Number.isFinite(Number(fromFamiliar.int))) base = Math.max(base, Number(fromFamiliar.int));
    const lvlUp = (k === 'str' || k === 'dex' ? strDex : 0) + (increases[k] || 0);
    const evo = kind === 'eidolon' ? (Number(s.evo) || 0) : 0;
    // Each simple class template gives +4 to the ability picked on it.
    const template = 4 * simpleTemplates(b).filter((t) => abilityKey(t.abilityBonus) === k).length;
    // The score itself, so everything built on it moves with it: a belt of
    // giant strength reaches the attack, the damage, the CMB, Climb and Swim
    // without any of them having to be named.
    const gear = Math.trunc(Number(fwd.scores[k]) || 0);
    const misc = Number(s.misc) || 0;
    const total = base + evo + lvlUp + template + misc + gear;
    scores[k] = { base, evo, lvlUp, template, misc, gear, total, mod: abilityMod(total) };
  }
  const mod = (k) => scores[k]?.mod || 0;

  // Hit points: half the master's for a familiar (doubled for a Protector at
  // 11th), 8 a die plus Con for the animal companion and the eidolon -- the
  // worksheets' own numbers. The conjured companion rolls d10s (the mage
  // archetype's d6) and takes the full die each, the way the character's own
  // levels are counted; the conjured familiar archetype's 1 HD corner halves
  // the dice-and-Con half, as written, before the typed bonus.
  // Under the campaign's full hit dice rule the eidolon takes its whole d10,
  // as the animal companion (d8) and the conjured companion already do. A
  // minion takes what its HP per die box says, or its whole die under that
  // rule and the average (half the die + 1) without it.
  const conKey = abilityKey(b.hpAbility) || 'con';
  const minionDie = kind === 'minion' ? minionHitDie(b) : 0;
  const perDie = kind === 'conjured' ? (arch('mage') ? 6 : 10)
    : kind === 'eidolon' ? (rules.fullHD ? 10 : 8)
      : kind === 'minion'
        ? (isBlank(b.hpPerDie) ? (rules.fullHD ? minionDie : minionDie / 2 + 1) : Math.max(0, Math.floor(Number(b.hpPerDie) || 0)))
        : 8;
  const ownDice = hd * perDie + mod(conKey) * hd;
  // Merged, the other kind's hit points add: the familiar's half of the
  // master's, or the animal companion's dice at the reduced level.
  const hpMerged = fromFamiliar ? Number(fromFamiliar.hp) || 0
    : acRow ? acRow.hd * 8 + mod(conKey) * acRow.hd : 0;
  const hpMax = (kind === 'familiar'
    ? Math.floor(master.hp / 2) * (protector && master.level >= 11 ? 2 : 1) + (Number(b.hp?.bonus) || 0)
    : (halfHp ? Math.max(1, Math.floor(ownDice / 2)) : ownDice) + (Number(b.hp?.bonus) || 0)) + hpMerged + fwd.hp;
  const damage = Math.max(0, Number(b.hp?.damage) || 0);
  const temp = Math.max(0, Number(b.hp?.temp) || 0);

  // Attack: the master's BAB for a familiar, the table's for the others (the
  // conjured mage archetype's is poor); the ability is Str, or the better of
  // Str and Dex for a familiar left on auto.
  // An animal companion's BAB is its Hit Dice under the campaign's rule.
  const bab = kind === 'familiar' ? master.bab
    : arch('mage') ? Math.floor(hd / 2)
      : kind === 'animalCompanion' && rules.babHD ? hd
        : (level >= 1 ? row.bab : 0);
  const atkKey = abilityKey(b.attackAbility)
    || (kind === 'familiar' ? (scores.str.total >= scores.dex.total ? 'str' : 'dex') : 'str');
  const attackMod = mod(atkKey) + size.attack;
  const multiattack = (b.feats || []).some((f) => /multiattack/i.test(String(f?.name || f || '')));

  // Saves: a familiar uses its master's base saves (never below +2 on this
  // template); the others read good or poor off the table. A conjured
  // companion's two good saves are its base form's -- "dependent on the
  // creature's form" -- so an Orb is good at Reflex and Will whatever the
  // block's own ticks say; they matter only before a form is chosen.
  const good = form ? form.goodSaves : b.goodSaves;
  const saves = {};
  for (const [k, ab] of [['fort', 'con'], ['ref', 'dex'], ['will', 'wis']]) {
    const base = kind === 'familiar'
      ? Math.max(2, Number(master.baseSaves?.[k]) || 0)
      : (level >= 1 ? (good?.[k] ? row.goodSave : row.poorSave) : 0);
    const misc = Number(b.saves?.[k]?.misc) || 0;
    const gear = Math.trunc(Number(fwd.saves[k]) || 0);
    saves[k] = { base, mod: mod(ab), misc, gear, total: base + mod(ab) + misc + gear };
  }

  // Armour class. The table's natural armour counts (the sheet left it to be
  // typed); the three typed bonuses split the way the sheet's did -- to
  // everything, to touch only (dodge, deflection), to flat-footed only
  // (natural, armour). Touch does not carry natural armour, whatever the
  // Animal Companion tab's formula said.
  // The conjured companion's base form has natural armour of its own (+2, or
  // +4 for the ooze and serpentine) under the table's growing bonus.
  // Merged, the other kind's table adds its natural armour.
  const mergeNatural = fromFamiliar ? Number(fromFamiliar.natural) || 0 : acRow ? acRow.naturalArmor : 0;
  const mergeLabel = merge ? COMPANION_LABELS[merge.from].toLowerCase() : '';
  const tableNatural = (level >= 1 ? row.naturalArmor : 0) + (form ? form.natural : 0) + mergeNatural;
  // Combat maneuvers use Strength, but a Tiny or smaller creature uses
  // Dexterity instead, and a feat such as Agile Maneuvers lets any creature:
  // `cmbAbility` picks, blank for the rule.
  const tiny = ['Tiny', 'Diminutive', 'Fine'].includes(b.size);
  const cmbKey = abilityKey(b.cmbAbility) || (tiny ? 'dex' : 'str');
  // What it wears in its Armor slot: the bonus goes on AC and flat-footed,
  // the max Dex caps Dex on AC and touch (not CMD, as on the character), and
  // the check penalty goes on the Str and Dex skills below.
  const armor = companionArmor(kind, b);
  // The armour classes, CMD, CMB, initiative and the attack are each the sum
  // of their recipe (companionRecipe), which the working shown beside each
  // number lists line by line.
  const inputs = {
    scores, bab, sizeAC, tableNatural, formNatural: form ? form.natural : 0, mergeNatural, mergeLabel, armor,
    attackAbility: ABILITY_LABELS[atkKey], attackMod, cmbAbility: ABILITY_LABELS[cmbKey],
    forwarded: { ac: fwd.ac, touch: fwd.touch, ff: fwd.ff, cmd: fwd.cmd, cmb: fwd.cmb, init: fwd.init, attack: fwd.attack },
  };
  const sumOf = (stat) => sumParts(companionRecipe(b, inputs, stat));
  const ac = sumOf('ac');
  const touch = sumOf('touch');
  const flatFooted = sumOf('ff');
  const cmd = sumOf('cmd');
  const ffCmd = sumOf('ffCmd');
  const cmb = sumOf('cmb');
  const initiative = sumOf('init');
  const totalAttack = sumOf('attack');

  // Skills. A familiar's ranks are its own or its master's, whichever is
  // higher; the class-skill +3 applies once there is a rank to apply it to.
  const skills = (b.skills || []).map((s) => {
    const own = Math.max(0, Number(s.ranks) || 0);
    const masterRanks = kind === 'familiar' ? Math.max(0, Number(master.skillRanks(s.name, s.spec)) || 0) : 0;
    const ranks = Math.max(own, masterRanks);
    const ak = abilityKey(s.ability) || 'int';
    const am = mod(ak);
    const forwarded = Math.trunc(Number(fwd.skill[companionSkillKey(s)]) || 0);
    const armorCheck = armor && (ak === 'str' || ak === 'dex') ? armor.acp : 0;
    const total = forwarded
      + skillTotal({ ranks, classSkill: !!s.classSkill, abilityMod: am, misc: Number(s.misc) || 0, acp: armorCheck });
    return { ...s, masterRanks, effectiveRanks: ranks, abilityMod: am, forwarded, armorCheck, total };
  });
  const ranksSpent = skills.reduce((n, s) => n + Math.max(0, Number(s.ranks) || 0), 0);
  // The eidolon's budget is the sheet's cell (HD × (6 + Int)); the animal
  // companion's is the table's column; a familiar has none of its own. The
  // conjured companion's is "2 skill points per level (reduced to 1 for low
  // Intelligence)" -- read here as 2 a die at Intelligence 10 or better and
  // 1 a die under it, which is what makes the wiki table's column (1 a die,
  // every base form starting at Int 7) come out as printed. Mindless gets
  // none at all.
  const ranksAllowed = kind === 'familiar' ? (acRow ? acRow.skills : null)
    : kind === 'eidolon' ? Math.max(0, hd * (6 + mod('int')))
      : kind === 'conjured' ? (arch('mindless') ? 0 : hd * (scores.int.total >= 10 ? 2 : 1))
        : kind === 'minion' ? row.skills
          : (level >= 1 ? row.skills : 0);

  // Natural attacks: primary at full bonus, secondary at -5 (-2 with
  // Multiattack), plus whatever the row adds.
  const attacks = (b.attacks || []).map((a) => {
    const known = naturalAttack(a.type);
    // `primary` is 'primary' / 'secondary' as chosen, or blank for the table's say.
    const chosen = a.primary === true ? 'primary' : a.primary === false ? 'secondary' : String(a.primary || '');
    const primary = chosen === 'primary' ? true : chosen === 'secondary' ? false : (known ? known.primary : true);
    const secondaryPenalty = primary ? 0 : (multiattack ? -2 : -5);
    const key = companionAttackKey(a);
    const toHit = totalAttack + secondaryPenalty + (Number(a.bonus) || 0)
      + Math.trunc(Number(fwd.attackBy[key]) || 0);
    // Damage stays the free text it has always been -- "1d6 plus grab" is as
    // common on these rows as "1d6+7" -- so what a rule adds to it is a
    // number kept beside it rather than written into it. The roll adds it to
    // the flat part; the panel shows it next to the column.
    const damageBonus = (Number(a.dmgBonus) || 0) + fwd.damage
      + Math.trunc(Number(fwd.damageBy[key]) || 0);
    return {
      ...a, damageType: known?.damageType || '', primaryResolved: primary, toHit, damageBonus,
    };
  });

  // What the table grants along the way, up to this level. The conjured
  // familiar archetype reads at its halved level, which is where its own
  // gains actually sit; the extra mindless/unwilling dice bring no specials.
  //
  // Ability score increases are the exception: "+1 for every 4 Hit Dice
  // possessed", and the mindless and unwilling extra dice are dice. Those two
  // already take the increases by their whole Hit Dice (above), so the list
  // says where those dice cross each fourth, rather than where a plain
  // companion's would -- otherwise a 12-die unwilling companion at caster
  // level 12 had three increases and a list naming two.
  const byDice = kind === 'conjured' && bonusHD > 0 && !arch('familiar');
  const INCREASE = INCREASE_TEXT;
  // Every level's Special entry: those reached, and the table's first 20
  // either way, so an archetype can name an ability that has not arrived.
  const reachedRows = kind === 'minion' ? 0 : (kind === 'conjured' ? effLevel : level);
  const table = Array.from({ length: kind === 'minion' ? 0 : Math.max(reachedRows, 20) },
    (_, i) => ({ special: companionRow(kind, i + 1).special }));
  let gains = [];
  for (let i = 0; i < reachedRows; i++) {
    // `abilities` is the cell split into the rules it names, so the panel can
    // open each one on its own text rather than on the whole line.
    let text = table[i].special;
    if (byDice) text = text.split(', ').filter((s) => s !== INCREASE).join(', ');
    if (text) gains.push({ level: i + 1, text, abilities: splitAbilities(text) });
  }
  if (byDice) {
    const diceAt = (cl) => (cl < 1 ? 0 : conjuredHD(cl) + Math.floor(cl / 4));
    for (let cl = 1; cl <= level; cl++) {
      for (let t = 4; t <= diceAt(cl); t += 4) {
        if (diceAt(cl - 1) >= t) continue;
        const at = gains.findIndex((g) => g.level > cl);
        const entry = { level: cl, text: INCREASE, abilities: splitAbilities(INCREASE), note: `at ${t} Hit Dice` };
        const same = gains.find((g) => g.level === cl);
        if (same) {
          same.text = `${same.text}, ${INCREASE}`;
          same.abilities = splitAbilities(same.text);
        } else gains.splice(at < 0 ? gains.length : at, 0, entry);
      }
    }
  }

  // The archetypes named on it, and anything the player replaced by hand.
  const swapped = swapCompanionAbilities(kind, b, gains, level, table);
  gains = swapped.gains;

  const calc = {
    scores,
    rawLevel: raw,
    penalty,
    level,
    hd,
    bab,
    attackAbility: ABILITY_LABELS[atkKey],
    attackMod,
    totalAttack,
    damageBonus: fwd.damage,
    multiattack,
    hpMax,
    hpCurrent: hpMax - damage,
    hpTemp: temp,
    // What the working on each number reads (companionBreakdown): the hit
    // point sum's pieces, where the level came from, and what was forwarded
    // at each stat -- kept on the block beside the totals they went into.
    hpPerDie: kind === 'familiar' ? 0 : perDie,
    hpHalved: halfHp,
    hpFromMaster: kind === 'familiar'
      ? Math.floor(master.hp / 2) * (protector && master.level >= 11 ? 2 : 1) : 0,
    hpAbility: conKey,
    levelFrom: levelSourceLabel(kind, b),
    levelParts: leveled.parts,
    levelSum: leveled.sum,
    levelCap: leveled.cap,
    levelCapWhy: leveled.capWhy,
    // The campaign's HD limit on it, and the levels that took off.
    hdLimit: leveled.hdLimit,
    hdLimitTook: leveled.hdLimitTook,
    babIsHD: kind === 'animalCompanion' && !!rules.babHD,
    // Leadership perks: whether the campaign offers them to this kind, the
    // cohort picked, and its perk slots (one at 2 HD and every 2 HD after).
    perksOffered: !!rules.perks && !!COHORT_KINDS[kind],
    cohort,
    perkSlots: cohort ? Math.floor(hd / 2) : 0,
    // Whether the campaign lets this kind merge with another.
    mergeOffered: !!rules.merge && !!MERGE_KINDS[kind],
    forwarded: {
      hp: fwd.hp, ac: fwd.ac, touch: fwd.touch, ff: fwd.ff, cmd: fwd.cmd, cmb: fwd.cmb, init: fwd.init, attack: fwd.attack,
    },
    sizeAC,
    tableNatural,
    armor,
    armorPrice: hasArmorSlot(kind, b) ? companionArmorPrice(kind, b) : null,
    ac,
    touch,
    flatFooted,
    cmd,
    ffCmd,
    cmb,
    cmbAbility: ABILITY_LABELS[cmbKey],
    initiative,
    ranksSpent,
    ranksAllowed,
    featsAllowed: kind === 'familiar' ? null
      : arch('mindless') ? 0
        : kind === 'minion' ? row.feats : (level >= 1 ? row.feats : 0),
    featsTaken: (b.feats || []).filter((f) => String(f?.name || '').trim()).length,
    gains,
    saves,
  };
  if (ARCHETYPE_FIELD[kind]) {
    calc.abilityInfo = swapped.info;
    calc.archetypes = swapped.applied;
    calc.archetypesMissing = swapped.missing;
    calc.archetypeClashes = swapped.clashes;
    calc.abilitiesRemoved = swapped.removed;
    calc.abilitiesListed = swapped.listed;
  }
  if (kind === 'familiar') {
    calc.tableInt = row.int;
    calc.protectorDoubles = protector && master.level >= 11;
    // A Familiar Cohort gains a feat at 1 HD and every 2 HD after.
    if (cohort === 'familiarCohort') {
      calc.featSlots = hd >= 1 ? Math.ceil(hd / 2) : 0;
      calc.featsAllowed = calc.featSlots;
    }
  }
  if (cohort === 'awakenedAnimal') calc.awakenedInt = hd >= 1 ? companionRow('familiar', hd).int : 0;
  if (merge) {
    // What the merge added, for the working beside each number and the tab.
    calc.merge = { from: merge.from, id: merge.id, name: merge.name };
    calc.hpMerged = hpMerged;
    calc.mergeNatural = mergeNatural;
    calc.mergeLabel = mergeLabel;
    calc.mergeGains = (merge.gains || []).filter((g) => !fromAnimal || g.level <= acLevel);
    if (fromAnimal) {
      // The animal companion's feats, skill ranks and bonus tricks at its
      // level less the base form's CR.
      calc.merge.level = acLevel;
      calc.merge.cr = mergeCR;
      calc.mergeFeats = acRow ? acRow.feats : 0;
      calc.featSlots = (calc.featSlots || 0) + calc.mergeFeats;
      calc.featsAllowed = calc.featSlots;
      calc.bonusTricks = acRow ? acRow.tricks : 0;
    }
  }
  if (kind === 'minion') {
    // One creature's numbers stand for every copy; each copy keeps its own
    // damage (the first in `hp.damage`, the rest in `copyDamage`).
    const copies = Math.max(1, Math.floor(Number(b.copies) || 1));
    const hurt = (i) => Math.max(0, Number(i === 0 ? b.hp?.damage : b.copyDamage?.[i - 1]) || 0);
    calc.copies = copies;
    calc.copyHp = Array.from({ length: copies }, (_, i) => hpMax - hurt(i));
    calc.hitDie = minionDie;
    calc.hdTotal = hd * copies;
    calc.progression = row;
  }
  if (kind === 'animalCompanion') {
    calc.bonusTricks = level >= 1 ? row.tricks : 0;
    calc.tricksTaken = (b.tricks || []).filter((t) => String(t?.name || '').trim()).length;
    const shape = bodyType(b.bodyType);
    calc.slots = shape ? shape.slots : [];
    calc.canGrasp = shape ? shape.canGrasp : null;
  }
  if (kind === 'eidolon') {
    const pool = (level >= 1 ? row.evoPool : 0) - penalty + (Number(b.bonusEvoPoints) || 0) + fwd.evoPool;
    const spent = (b.evolutions || []).reduce((n, e) => n + (Number(e.cost) || 0), 0);
    calc.evoPool = Math.max(0, pool);
    calc.evoSpent = spent;
    calc.evoLeft = calc.evoPool - spent;
    calc.maxAttacks = level >= 1 ? row.maxAttacks : 0;
    calc.maxBonusPerStat = 2 + Math.floor(level / 6) * 2;
    calc.evoBonusOver = ABILITIES.filter((k) => scores[k].evo > calc.maxBonusPerStat).map((k) => ABILITY_LABELS[k]);
  }
  if (kind === 'conjured') {
    // What the summon costs: a spell point, less what the familiar and puppet
    // archetypes shave off, never below free.
    calc.summonCost = Math.max(0, 1 - (arch('familiar') ? 2 : 0) - (arch('puppet') ? 1 : 0));
    calc.hitDie = arch('mage') ? 6 : 10;
    calc.formLine = form ? form.line : '';
    calc.formSaves = form ? form.goodSaves : null;
    calc.formNatural = form ? form.natural : 0;
    const named = (b.talents || []).filter((t) => String(t?.name || '').trim());
    calc.talentsTaken = named.filter((t) => !isOtherConjurationTalent(t)).length;
    calc.otherTalentsTaken = named.filter(isOtherConjurationTalent).length;
    calc.archetypes = CONJURED_ARCHETYPES.filter((a) => arch(a.id)).map((a) => a.label);
    calc.casting = conjuredCasting(b, hd, mod('cha'), arch('mage'));
    // A feat slot for every odd Hit Die -- the table's feat column, which is
    // exactly that -- and then one for each bonus feat granted. The slots are
    // drawn whether or not a row is stored for them (see companionOpenSlot).
    calc.bonusFeats = Math.max(0, Math.floor(Number(b.bonusFeats) || 0));
    calc.featSlots = calc.featsAllowed + calc.bonusFeats;
  }
  return { calc, skills, attacks };
}

/**
 * A conjured companion's own casting, or null when it has none.
 *
 * The Magical Companion (form) talent makes it a natural caster on Charisma,
 * with a spell pool of its Charisma modifier and a caster level of half its
 * Hit Dice. The mage archetype must take that talent, and then counts as a
 * Mid-Caster -- three quarters of its Hit Dice, the rate a Mid-Caster class
 * level is worth, which is how this sheet reads "considered a Mid-Caster"
 * against the talent's half -- with its Hit Dice added to the pool. The talent's Charisma increase is left to the talent's own note,
 * where a forwarded bonus puts it into `cha` before this reads it.
 *
 * Its casting tradition follows the character's rule (traditionSpend): each
 * drawback feat and each boon costs two drawbacks ("x2" counts double), and
 * the drawbacks left give spell points by their row of the tradition table,
 * read at this companion's Hit Dice (its levels in a casting class).
 */
function conjuredCasting(b, hd, chaMod, mage) {
  const talent = (b.talents || []).some((t) => /\bmagical companion\b/i.test(String(t?.name || '')));
  if (!mage && !talent) return null;
  const tr = b.tradition || {};
  const drawbacks = (tr.drawbacks || []).reduce((n, d) => n + drawbackWeight(d), 0);
  const boughtOff = (tr.boughtOff || []).filter((x) => String(x || '').trim()).length;
  const named = (tr.boons || []).filter((x) => String(x || '').trim()).length;
  const spend = traditionSpend({ drawbacks, boons: boughtOff + named, spLevels: hd });
  const base = (mage ? hd : 0) + chaMod;
  return {
    ability: 'Cha',
    mage,
    cl: mage ? Math.floor(hd * TYPE_RATES.Mid) : Math.floor(hd / 2),
    base,
    drawbacks,
    boughtOff,
    boons: named,
    left: spend.left,
    spDrawbacks: spend.spDrawbacks,
    unused: spend.unused,
    traditionSP: spend.sp,
    spellPoints: Math.max(0, base + spend.sp),
  };
}

/**
 * The names a formula can read: `familiar.hp`, `eidolon.str.mod`, ...
 *
 * Every number a companion rolls or is asked for in a fight is here, and
 * every one of them is spelled the way it is forwarded to -- see
 * COMPANION_TARGETS, which is generated from the same shape.
 *
 * `ac` and `attack` are a number *and* a branch: `{= eidolon.ac}` is the
 * armour class it always was, while `eidolon.ac.touch` and
 * `eidolon.attack.bite` reach the parts underneath (the `total` trick the
 * saves use -- see carriesTotal in formula.js). The older flat spellings
 * `touch`, `ff`, `cmd` stay exactly where they were: nothing written before
 * this had to change.
 */
export function companionScope(block) {
  const k = block?.calc;
  if (!k) return null;
  const s = {
    level: k.level, hd: k.hd, bab: k.bab,
    // `hp` reads as the total, as the character's does; `hp.current` and
    // the older `hpCurrent` are what is left.
    hp: { current: k.hpCurrent, total: k.hpMax }, hpCurrent: k.hpCurrent,
    touch: k.touch, ff: k.flatFooted, cmd: k.cmd, ffCmd: k.ffCmd, cmb: k.cmb ?? 0,
    init: k.initiative, initiative: k.initiative,
    fort: k.saves.fort.total, ref: k.saves.ref.total, will: k.saves.will.total,
    ac: {
      touch: k.touch, flatFooted: k.flatFooted, cmd: k.cmd, total: k.ac,
    },
    // One entry per natural attack, under the attack's own name, so a rule
    // about the bite can say so. `total` is the to-hit every attack shares
    // before its primary/secondary penalty.
    attack: { ...Object.fromEntries((block.attacks || [])
      .map((a) => [companionAttackKey(a), Number(a.toHit) || 0])
      .filter(([key]) => key && key !== 'x')), cmb: k.cmb ?? 0, total: k.totalAttack },
    damage: { ...Object.fromEntries((block.attacks || [])
      .map((a) => [companionAttackKey(a), Number(a.damageBonus) || 0])
      .filter(([key]) => key && key !== 'x')), total: k.damageBonus ?? 0 },
    saves: {
      fortitude: k.saves.fort.total,
      reflex: k.saves.ref.total,
      will: k.saves.will.total,
    },
    // Each skill by its slugged name, the way the character's own are:
    // `animalCompanion.skill.perception`.
    skill: Object.fromEntries((block.skills || [])
      .map((sk) => [companionSkillKey(sk), Number(sk.total) || 0])
      .filter(([key]) => key && key !== 'x')),
  };
  for (const a of ABILITIES) {
    const sc = k.scores?.[a];
    s[a] = { score: sc?.total ?? 10, mod: sc?.mod ?? 0 };
  }
  // A simple class template's features scale on its level, the Hit Dice.
  s.template = { level: k.hd };
  if (k.copies !== undefined) s.copies = k.copies;
  if (k.evoPool !== undefined) { s.evoPool = k.evoPool; s.evoLeft = k.evoLeft; }
  // The conjured companion's summon cost, so a tracker can charge it.
  if (k.summonCost !== undefined) s.summonCost = k.summonCost;
  // And, when it casts, its own spell pool and caster level.
  if (k.casting) { s.sp = k.casting.spellPoints; s.cl = k.casting.cl; }
  return s;
}

/**
 * How one of a companion's numbers was arrived at, part by part -- the shape
 * `breakdown()` in model/breakdown.js hands out for the character's own, so
 * the working that opens on the character's AC opens on a companion's too.
 *
 * `stat` is the name the number reads by in the scope, one level down:
 * `hp`, `ac`, `touch`, `ff`, `cmd`, `ffCmd`, `cmb`, `init`, `attack`, `fort`,
 * `ref`, `will`, `level`, or an ability for its score. Every list is written
 * against the sum in `computeCompanion` that produces the number and reads
 * the `calc` it wrote, so the parts add up by construction -- and the test
 * suite checks that they do, on every companion of every fixture, rather
 * than trusting the two to stay in step. Null for a name that is not one.
 */
const ELSEWHERE = 'a bonus from elsewhere on the sheet (see the gold badge)';

/**
 * What a companion's armour classes, CMD, CMB, initiative and attack are made
 * of, line by line: the one recipe computeCompanion sums and the working
 * beside each number lists. `k` is what the numbers are built from -- the
 * block's `calc`, or the same fields while it is being worked out.
 *
 * The three typed AC bonuses split the way the sheet's did: to everything,
 * to touch only (dodge, deflection), to flat-footed only (natural, armour).
 * CMD takes the AC bonuses the character's CMD takes -- everything in the
 * "all" bucket and dodge, but not armour or natural armour -- and every
 * penalty, whichever bucket it is in, because a penalty to AC applies to
 * CMD. Flat-footed, it loses the Dex bonus and the dodge, keeping a Dex
 * penalty, as the character's does.
 */
export function companionRecipe(b, k, stat) {
  const part = recipePart;
  const base = (value, note = '') => recipePlain('Base', value, note);
  const fwd = k.forwarded || {};
  const mod = (a) => k.scores?.[a]?.mod || 0;
  const size = Number(k.sizeAC) || 0;
  const forwarded = (name) => part('forwarded', fwd[name], ELSEWHERE);
  // The table's natural armour and, on a conjured companion, the base form's
  // own under it -- computeCompanion keeps the two summed in `tableNatural`.
  const natural = () => {
    const form = Number(k.formNatural) || 0;
    const merged = Number(k.mergeNatural) || 0;
    return [
      part('natural armor', (Number(k.tableNatural) || 0) - form - merged, 'from the table'),
      part(`${k.mergeLabel || 'merged'} natural armor`, merged, 'merged'),
      part(`${b.baseForm || 'base form'} natural armor`, form, 'the base form’s own'),
    ];
  };
  const special = () => part('special size', -size, 'the size modifier the other way round');
  // The armour worn (companionArmor): its bonus, and its max Dex on the Dex
  // that AC and touch take.
  const armor = k.armor || null;
  const worn = () => part('armor', armor?.ac, armor?.name || '');
  const dex = () => {
    const cap = armor?.maxDex;
    return cap !== null && cap !== undefined && mod('dex') > cap
      ? part('Dex', cap, `max Dex ${cap}${armor.name ? ` (${armor.name})` : ''}`) : part('Dex', mod('dex'));
  };
  switch (stat) {
    case 'ac': return [base(10), dex(), part('size', size), worn(),
      part('bonus AC (all)', b.ac?.all), part('touch only', b.ac?.touch), part('flat-footed only', b.ac?.ff),
      ...natural(), forwarded('ac')];
    case 'touch': return [base(10), dex(), part('size', size),
      part('bonus AC (all)', b.ac?.all), part('touch only', b.ac?.touch), forwarded('touch')];
    case 'ff': return [base(10), part('size', size), worn(), part('bonus AC (all)', b.ac?.all),
      part('flat-footed only', b.ac?.ff), ...natural(), forwarded('ff')];
    case 'cmd': return [base(10), part('BAB', k.bab), part('Str', mod('str')), part('Dex', mod('dex')), special(),
      part('bonus AC (all)', b.ac?.all), part('touch only', b.ac?.touch, 'dodge counts toward CMD'),
      part('flat-footed only', Math.min(0, Number(b.ac?.ff) || 0), 'a penalty to AC applies to CMD; armor does not'),
      part('CMD other', b.cmdOther), forwarded('cmd')];
    case 'ffCmd': return [base(10), part('BAB', k.bab), part('Str', mod('str')),
      part('Dex penalty', Math.min(0, mod('dex')), 'flat-footed loses the bonus, not a penalty'), special(),
      part('bonus AC (all)', b.ac?.all),
      part('touch-only penalty', Math.min(0, Number(b.ac?.touch) || 0), 'flat-footed loses the dodge, not a penalty'),
      part('flat-footed-only penalty', Math.min(0, Number(b.ac?.ff) || 0), 'a penalty to AC applies to CMD'),
      part('CMD other', b.cmdOther), forwarded('cmd')];
    // Combat maneuvers, which the worksheet never worked out at all: BAB, the
    // ability, and the special size modifier, as CMD has it.
    case 'cmb': return [part('BAB', k.bab), part(k.cmbAbility || 'Str', mod(abilityKey(k.cmbAbility) || 'str')), special(),
      part('CMB other', b.cmbOther), forwarded('cmb')];
    case 'init': return [part('Dex', mod('dex')), part('initiative bonus', b.initBonus), forwarded('init')];
    case 'attack': return [part('BAB', k.bab), part(k.attackAbility || 'Str', (Number(k.attackMod) || 0) - size), part('size', size),
      part('attack bonus', b.attackBonus), forwarded('attack')];
    default: return null;
  }
}

export function companionBreakdown(kind, block, stat) {
  const b = withTypedNumbers(block, block?.calc?.typed);
  const k = b?.calc;
  if (!k) return null;
  const part = recipePart;
  // The number a sum starts from, shown without a sign: "Base 10", then
  // "+2" for everything laid on it.
  const plain = recipePlain;
  const base = (value, note = '') => plain('Base', value, note);
  const fwd = k.forwarded || {};
  const mod = (a) => k.scores?.[a]?.mod || 0;
  const elsewhere = ELSEWHERE;
  const forwarded = (name) => part('forwarded', fwd[name], elsewhere);
  const recipe = (label, total) => ({ label, total, parts: companionRecipe(b, k, stat) });
  switch (stat) {
    case 'hp': {
      let parts;
      if (kind === 'familiar') {
        parts = [plain('half the master’s', k.hpFromMaster, k.protectorDoubles ? 'doubled for a Protector from 11th' : '')];
      } else {
        const hd = Number(k.hd) || 0;
        const perDie = Number(k.hpPerDie ?? 8) || 0;
        const whole = k.hitDie && perDie === k.hitDie;
        const con = mod(k.hpAbility || 'con');
        const dice = hd * perDie + con * hd;
        parts = [
          plain(`${hd} HD × ${perDie}`, hd * perDie, whole
            ? `the full d${k.hitDie} each${kind === 'conjured' && k.hitDie === 6 ? ', the mage archetype’s' : ''}` : 'a hit die'),
          part(`${ABILITY_LABELS[k.hpAbility] || 'Con'} × ${hd}`, con * hd),
        ];
        if (k.hpHalved) parts.push(part('halved', Math.max(1, Math.floor(dice / 2)) - dice, 'the familiar archetype’s 1 HD is on half hit points, never under 1'));
      }
      return {
        label: 'Hit points',
        total: k.hpMax,
        parts: [...parts, part('bonus max HP', b.hp?.bonus),
          part(`${k.mergeLabel || 'merged'} hit points`, k.hpMerged, 'merged'), forwarded('hp')],
      };
    }
    case 'ac': return recipe('Armor class', k.ac);
    case 'touch': return recipe('Touch AC', k.touch);
    case 'ff': return recipe('Flat-footed AC', k.flatFooted);
    case 'cmd': return recipe('CMD', k.cmd);
    case 'ffCmd': return recipe('Flat-footed CMD', k.ffCmd);
    case 'cmb': return recipe('CMB', k.cmb);
    case 'init': return recipe('Initiative', k.initiative);
    case 'attack': return recipe('Attack', k.totalAttack);
    case 'fort': case 'ref': case 'will': {
      const sv = k.saves?.[stat] || {};
      const name = { fort: 'Fortitude', ref: 'Reflex', will: 'Will' }[stat];
      const ab = { fort: 'Con', ref: 'Dex', will: 'Wis' }[stat];
      const how = kind === 'familiar' ? 'the master’s, never below +2'
        : (k.formSaves || b.goodSaves)?.[stat]
          ? `good, from the table${k.formSaves ? ` (${b.baseForm} form)` : ''}`
          : `poor, from the table${k.formSaves ? ` (${b.baseForm} form)` : ''}`;
      return {
        label: name,
        total: sv.total,
        parts: [base(sv.base, how), part(ab, sv.mod), part('misc', sv.misc), part('forwarded', sv.gear, elsewhere)],
      };
    }
    case 'level': {
      const penalty = Number(k.penalty) || 0;
      const level = Number(k.level) || 0;
      const sources = Array.isArray(k.levelParts) ? k.levelParts : [];
      const sum = Number(k.levelSum) || 0;
      const raw = Number(k.rawLevel) || 0;
      const parts = sources.map((x, i) => (i === 0 ? plain(x.label, x.value, x.note || '') : part(x.label, x.value, x.note || '')));
      // The cap and the floor each took something off the sum; where one did,
      // the difference is named rather than left to make the sum wrong.
      if (raw < sum) parts.push(part(`capped at ${k.levelCap ?? 20}`, raw - sum, k.levelCapWhy || ''));
      if (raw > sum) parts.push(part('no lower than 0', raw - sum));
      parts.push(part('master level penalty', -penalty));
      const took = Number(k.hdLimitTook) || 0;
      if (level + took > raw - penalty) parts.push(part('no lower than 0', level + took - (raw - penalty)));
      if (took) parts.push(part(`HD limit of ${k.hdLimit}`, -took, 'a campaign rule'));
      return { label: 'Level', total: level, parts };
    }
    default: {
      if (!ABILITIES.includes(stat)) return null;
      const s = k.scores?.[stat] || {};
      const typed = b.scores?.[stat]?.base;
      const auto = kind === 'conjured' && (typed === null || typed === undefined || typed === '');
      return {
        label: `${ABILITY_LABELS[stat]} score`,
        total: s.total,
        parts: [
          base(s.base, auto ? `auto, from the ${b.baseForm || 'default'} line` : ''),
          part('evolutions', s.evo, 'the Ability Increase evolution'),
          part('level', s.lvlUp, 'the table’s Str/Dex bonus and the +1s at the increase levels'),
          part('simple class template', s.template),
          part('misc', s.misc),
          part('forwarded', s.gear, elsewhere),
        ],
      };
    }
  }
}

/**
 * The boxes on a companion that take a formula as readily as a number, each
 * with the name the Formula Audit gives it: the bonus max HP, each score's
 * Evo and Misc, the three AC buckets, CMD and CMB other, initiative, the
 * attack misc, each save's misc, the bonus feats and the bonus evolution
 * points. What was typed is kept as typed; the model works each one out
 * (`calc.typed`) and the sums read the answer through `withTypedNumbers`. A
 * box added here is worked out and audited with nothing else to change (see
 * FORMULA_FIELDS in model/reconcile.js). The list rows' boxes are in
 * COMPANION_ROW_FORMULA_FIELDS.
 */
export const COMPANION_FORMULA_FIELDS = {
  'hp.bonus': 'Bonus max HP',
  ...Object.fromEntries(ABILITIES.flatMap((a) => [
    [`scores.${a}.base`, `${ABILITY_LABELS[a]} base`],
    [`scores.${a}.evo`, `${ABILITY_LABELS[a]} evo`],
    [`scores.${a}.misc`, `${ABILITY_LABELS[a]} misc`],
  ])),
  'ac.all': 'Bonus AC (all)',
  'ac.touch': 'Bonus AC (touch only)',
  'ac.ff': 'Bonus AC (flat-footed only)',
  cmdOther: 'CMD other',
  cmbOther: 'CMB other',
  initBonus: 'Initiative bonus',
  'saves.fort.misc': 'Fortitude misc',
  'saves.ref.misc': 'Reflex misc',
  'saves.will.misc': 'Will misc',
  attackBonus: 'Attack misc',
  bonusFeats: 'Bonus feats',
  bonusEvoPoints: 'Bonus evolution points',
  levelOverride: 'Level override',
  levelMax: 'Highest level',
  masterLevelPenalty: 'Master level penalty',
  baseCR: 'Base form CR',
};

/**
 * The boxes where a blank means "work it out". A formula that fails in one
 * leaves it blank, so the companion keeps the level or score it would have.
 */
const BLANK_IS_AUTO = /^(levelOverride|scores\.\w+\.base)$/;

/**
 * A minion's own formula boxes. The progression boxes may read the minion's
 * level, and all but Hit Dice its Hit Dice, as worked out just before them
 * (see companionFormulas).
 */
export const MINION_FORMULA_FIELDS = {
  copies: 'Copies',
  hpPerDie: 'HP per die',
  ...Object.fromEntries(MINION_PROGRESSION.map(([key, label]) => [`progression.${key}`, label])),
};

/**
 * The boxes on a companion's list rows that take a formula, by list and
 * field, with what the Formula Audit calls each after the row's name. The
 * path of one is `<list>.<row>.<field>`: `skills.4.ranks`, `attacks.0.bonus`.
 */
export const COMPANION_ROW_FORMULA_FIELDS = {
  skills: { ranks: 'ranks', misc: 'misc' },
  attacks: { bonus: 'attack bonus', dmgBonus: 'damage bonus' },
  levelSources: { formula: 'levels' },
};

/** A row's name in the Formula Audit: "Perception", "Bite", "Skill 3". */
const rowName = {
  skills: (s, j) => skillLabel(s?.name, s?.spec) || `Skill ${j + 1}`,
  attacks: (a, j) => String(a?.name || a?.type || '').trim() || `Attack ${j + 1}`,
  levelSources: (r, j) => String(r?.label || '').trim() || `Level source ${j + 2}`,
};

/**
 * Every formula box on a block as `[path, label]`: the fixed boxes, then
 * each list row's.
 */
export function companionFormulaBoxes(b) {
  return [
    ...Object.entries(COMPANION_FORMULA_FIELDS),
    ...(b?.progression ? Object.entries(MINION_FORMULA_FIELDS) : []),
    ...Object.entries(COMPANION_ROW_FORMULA_FIELDS).flatMap(([list, fields]) =>
      (Array.isArray(b?.[list]) ? b[list] : []).flatMap((row, j) => Object.entries(fields)
        .map(([field, what]) => [`${list}.${j}.${field}`, `${rowName[list](row, j)} ${what}`]))),
  ];
}

/**
 * Rows worked out from `withTypedNumbers`' copy, with each formula box put
 * back as the block's own row typed it, so a formula is what is saved.
 */
export function keepTypedRows(list, rows, own) {
  const fields = Object.keys(COMPANION_ROW_FORMULA_FIELDS[list]);
  return rows.map((r, j) => {
    const typed = own?.[j];
    if (!typed) return r;
    const out = { ...r };
    for (const f of fields) if (f in typed) out[f] = typed[f];
    return out;
  });
}

/**
 * What one formula box on a companion came to: the worked-out number for a
 * formula, else the number typed.
 */
export function companionBoxValue(b, path) {
  const r = b?.calc?.typed?.[path];
  return r ? r.value : Number(getPath(b, path)) || 0;
}

/**
 * The five speed boxes a companion used to have, and the movement type each
 * becomes as a row.
 */
export const LEGACY_SPEED_TYPES = {
  base: 'Land', fly: 'Fly', swim: 'Swim', climb: 'Climb', burrow: 'Burrow',
};

/**
 * The old speed boxes -- each text ("30 ft.", "60 ft. (good)") or a formula
 * in feet -- as movement rows. A number is the row's base, with any bracket
 * kept on its type ("Fly (good)"); a formula is its bonus, so it goes on
 * being worked out; and text that is neither is kept whole on the type, so
 * nothing typed is lost, with its first number as the base.
 */
export function legacySpeedRows(speed) {
  if (!speed || typeof speed !== 'object') return [];
  const rows = [];
  for (const [key, type] of Object.entries(LEGACY_SPEED_TYPES)) {
    const raw = String(speed[key] ?? '').trim();
    if (!raw) continue;
    const feet = /^(\d+)\s*(?:ft\.?|feet)?\s*(\([^)]*\))?$/i.exec(raw);
    if (feet) rows.push({ type: feet[2] ? `${type} ${feet[2]}` : type, base: Number(feet[1]), bonus: 0 });
    else if (parses(raw)) rows.push({ type, base: 0, bonus: raw });
    else rows.push({ type: `${type} (${raw})`, base: Number(raw.match(/\d+/)?.[0]) || 0, bonus: 0 });
  }
  return rows;
}

/** A number kept as text -- an older save -- which needs no scope to read. */
export const PLAIN_NUMBER = /^-?\d+(\.\d+)?$/;

/**
 * A block with each formula box as the number it came to. `typed` is
 * `{ path: { value, error } }` for the boxes holding a formula; a box holding
 * a number is already what the sums want. The block itself is not touched,
 * so what was typed is what is saved.
 */
export function withTypedNumbers(b, typed) {
  if (!b || !typed || !Object.keys(typed).length) return b;
  // Each object or list on the way to a box is copied before it is written
  // into, once, so the block's own rows (a skill's) keep what was typed.
  const out = { ...b };
  const copies = new Set([out]);
  for (const [path, r] of Object.entries(typed)) {
    const keys = path.split('.');
    let at = out;
    for (const key of keys.slice(0, -1)) {
      let next = at[key];
      if (!copies.has(next)) {
        next = Array.isArray(next) ? [...next] : { ...(next || {}) };
        copies.add(next);
        at[key] = next;
      }
      at = next;
    }
    at[keys[keys.length - 1]] = r.value;
  }
  return out;
}

/**
 * Work out a companion's formula boxes and its movement rows. `scope` is
 * called only if there is a formula to read it for. Returns
 * `{ typed, speeds }`: typed as withTypedNumbers takes it, speeds one per
 * row as speedRows works them out for the character's (`{ bonus, error,
 * handle, final }`). Each is worked out by evaluateAmount, the one rule
 * every number-or-formula box on the sheet follows.
 */
export function companionFormulas(b, scope, own = null) {
  const typed = {};
  let s = null;
  const sc = () => (s ??= scope());
  const work = (path, reads = sc) => {
    const raw = getPath(b, path);
    if (typeof raw !== 'string' || raw.trim() === '') return;
    typed[path] = PLAIN_NUMBER.test(raw.trim())
      ? { value: Math.floor(Number(raw)), error: null }
      : evaluateAmount(raw, reads());
    if (typed[path].error && BLANK_IS_AUTO.test(path)) typed[path].value = null;
  };
  const boxes = companionFormulaBoxes(b).map(([path]) => path);
  const written = (path) => typeof getPath(b, path) === 'string' && getPath(b, path).trim() !== '';
  const late = own ? boxes.filter((path) => path.startsWith('progression.') && written(path)) : [];
  for (const path of boxes) if (!late.includes(path)) work(path);
  if (late.length) {
    // A minion's progression boxes read its own level, and its Hit Dice once
    // that box is worked out, as they stand now and not as the last
    // recompute left them: `own(typed)` gives the level from the boxes above.
    const { id, level } = own(typed);
    const mine = { ...(sc()[id] || {}), level, hd: level };
    const reads = () => ({ ...sc(), [id]: mine });
    work('progression.hd', reads);
    if (typed['progression.hd'] && !typed['progression.hd'].error) mine.hd = Math.max(0, typed['progression.hd'].value);
    else if (typeof b.progression?.hd === 'number') mine.hd = Math.max(0, Math.floor(b.progression.hd));
    for (const path of late) if (path !== 'progression.hd') work(path, reads);
  }
  const speeds = speedRows(b.speeds, sc);
  return { typed, speeds };
}

/** Whether text reads as a formula at all, as against words. */
function parses(text) {
  try {
    parse(text);
    return true;
  } catch {
    return false;
  }
}

/**
 * Every stat of a companion's a bonus may be forwarded to, under the name it
 * is read by, and what to call it.
 *
 * The list is here rather than in the scope's forwarding half because it is
 * the *same* list the scope above publishes -- one shape, so a name can never
 * be readable and unaimable, or the other way round. The skills and the
 * natural attacks are per companion and are added by the caller from the
 * block's own rows.
 *
 * [name, label, where it lands in the bonus block]
 */
export const COMPANION_TARGETS = [
  ['level', 'Level', 'level'],
  ['hp', 'Hit points', 'hp'],
  ['ac.total', 'Armor class', 'ac'],
  ['ac.touch', 'Touch AC', 'touch'],
  ['ac.flatFooted', 'Flat-footed AC', 'ff'],
  ['cmd', 'CMD', 'cmd'],
  ['cmb', 'CMB', 'cmb'],
  ['attack', 'Attack, every natural attack', 'attack'],
  ['damage', 'Damage, every natural attack', 'damage'],
  ['init', 'Initiative', 'init'],
  ['fort', 'Fortitude', 'saves.fort'],
  ['ref', 'Reflex', 'saves.ref'],
  ['will', 'Will', 'saves.will'],
  ...ABILITIES.map((a) => [`${a}.score`, ABILITY_LABELS[a], `scores.${a}`]),
];

/**
 * The character's own names for a companion's numbers, accepted beside the
 * companion's: `conjured.initiative` is `conjured.init`, `eidolon.saves.will`
 * is `eidolon.will`. A formula may read either and a bonus may be aimed at
 * either; the companion's own name is the one the Formulas tab lists.
 */
export const COMPANION_ALIASES = {
  initiative: 'init',
  'hp.total': 'hp',
  'saves.fortitude': 'fort',
  'saves.reflex': 'ref',
  'saves.will': 'will',
  'attack.cmb': 'cmb',
  'ac.cmd': 'cmd',
};

/** Destinations that stand for several of a companion's at once. */
export const COMPANION_FAMILIES = {
  ac: ['ac.total', 'ac.touch', 'ac.flatFooted'],
  saves: ['fort', 'ref', 'will'],
};
