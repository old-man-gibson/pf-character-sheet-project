/**
 * rules.js -- Pathfinder rules tables and the derived-stat definitions.
 *
 * Everything here is data or pure functions, so it is trivially inspectable.
 */

import {
  analyse, evaluateFormula, DIE_STEP, STEP_DIE, stepDice, MAX_ITERATIVE_ATTACKS, iterativeCount,
} from './formula.js';
export {
  DIE_STEP, STEP_DIE, stepDice, MAX_ITERATIVE_ATTACKS, iterativeCount,
};

export const ABILITIES = ['str', 'dex', 'con', 'int', 'wis', 'cha'];

export const ABILITY_LABELS = {
  str: 'Str', dex: 'Dex', con: 'Con', int: 'Int', wis: 'Wis', cha: 'Cha',
};

/** Ability score -> modifier. The single most-used rule in the system. */
export const abilityMod = (score) => Math.floor((Number(score || 0) - 10) / 2);

/* ------------------------------------------------------------------ *
 * Ability score construction (the Stats tab)
 * ------------------------------------------------------------------ */

/** Point-buy cost per score, from dataSheet!K21:L33. */
export const POINT_BUY_COST = {
  7: -4, 8: -2, 9: -1, 10: 0, 11: 1, 12: 2,
  13: 3, 14: 5, 15: 7, 16: 10, 17: 13, 18: 17,
};

/** The planner's span: the top character level anything here counts up to. */
export const MAX_LEVEL = 20;

/** Enhancement bonuses from ABP and gear stack, but only up to this total. */
export const ENHANCEMENT_CAP = 6;

export const ABP_PER_PICK = 2;        // Mental / Physical Prowess
export const ARRAY_PER_PICK = 2;      // optional array slot
export const LEVEL4_PER_PICK = 1;     // the every-fourth-level increase
export const ATTUNEMENT_BONUS = 2;    // attunement is on or off, and worth +2
export const ATTUNEMENT_MIN_LEVEL = 20;

/** Which abilities each ABP prowess track may be assigned to. */
export const PROWESS_TRACKS = {
  mental: ['Int', 'Wis', 'Cha'],
  physical: ['Str', 'Dex', 'Con'],
};

/**
 * Levels at which each kind of choice is made.
 *
 * The two prowess tracks advance on their own schedules, so most rows offer a
 * choice on one side only; there is no slot at all on the other. Likewise the
 * array grants four picks at 8 and three at 12 and 16. Both shapes are
 * identical across all five source sheets.
 */
export const MENTAL_PROWESS_LEVELS = [6, 11, 13, 15, 17, 18, 19, 20];
export const PHYSICAL_PROWESS_LEVELS = [7, 12, 13, 16, 17, 18, 19, 20];
export const ABP_LEVELS = [...new Set([...MENTAL_PROWESS_LEVELS, ...PHYSICAL_PROWESS_LEVELS])]
  .sort((a, b) => a - b);

/**
 * Some prowess gains are not a fresh choice: the level 11 mental increase
 * raises whatever was chosen at 6, and the level 12 physical increase raises
 * the level 7 pick. The later level still grants its own +2 -- it just cannot
 * be pointed at a different ability.
 *
 * Keyed by the follower level, valued by the level it copies.
 */
export const ABP_LINKED_LEVELS = {
  mental: { 11: 6 },
  physical: { 12: 7 },
};

/** The level a pick is actually chosen at (itself, unless it is a follower). */
export function abpSourceLevel(track, level) {
  return ABP_LINKED_LEVELS[track]?.[level] ?? level;
}

/** Levels that copy from `level` on this track. */
export function abpFollowers(track, level) {
  return Object.entries(ABP_LINKED_LEVELS[track] || {})
    .filter(([, src]) => src === level)
    .map(([follower]) => Number(follower));
}

/**
 * Array picks, as the storage slot indices used at each level. The template
 * leaves specific positions empty at 12 and 16, so the indices are preserved
 * rather than compacted -- that keeps the data round-tripping with the sheet.
 */
export const ARRAY_SLOTS = { 8: [0, 1, 2, 3], 12: [0, 1, 3], 16: [0, 2, 3] };
export const ARRAY_LEVELS = Object.keys(ARRAY_SLOTS).map(Number).sort((a, b) => a - b);
export const ARRAY_MAX_SLOTS = Math.max(...Object.values(ARRAY_SLOTS).map((s) => s.length));

/**
 * Only the last column is a fresh choice each time.
 *
 * The array is four columns, and three of them are one decision made at 8th
 * and raised again later: the first column is raised at 12 and again at 16,
 * the second at 12, the third at 16. The fourth is chosen anew all three
 * times. Every later gain is still its own +2 -- it just cannot be pointed at
 * a different ability than the one that column started on.
 *
 * The same shape as `ABP_LINKED_LEVELS` and read the same way: keyed by the
 * column, then by the follower level, valued by the level it copies. All five
 * source sheets store exactly this -- the same ability repeated down a column
 * -- so this is the rule the data was already following, written down.
 */
export const ARRAY_LINKED_LEVELS = {
  0: { 12: 8, 16: 8 },
  1: { 12: 8 },
  2: { 16: 8 },
};

/** The level an array column is actually chosen at. */
export function arraySourceLevel(slot, level) {
  return ARRAY_LINKED_LEVELS[slot]?.[level] ?? level;
}

/** Levels that copy `level`'s choice in this column. */
export function arrayFollowers(slot, level) {
  return Object.entries(ARRAY_LINKED_LEVELS[slot] || {})
    .filter(([, src]) => src === level)
    .map(([follower]) => Number(follower));
}

export const LEVEL4_LEVELS = [4, 8, 12, 16, 20];

/**
 * The permanent parts of a build, in the order the sheet lists them, banded by
 * bonus type.
 *
 * ABP and gear are not two separate bonuses: they are both *enhancement*, which
 * is why they stack with each other and then stop at one shared +6. Presenting
 * them as one banded group with the used total beside them says that on the
 * table rather than only in the note underneath.
 *
 * `sum` names the field of `resolveAbility()` that the group's own total column
 * reads.
 *
 * A column is `[key, short, full, type]`. `type` is the bonus type the column
 * holds (BONUS_TYPES), where it is one: a bonus of that type settles against
 * it (typedColumns in model/scope.js), and the Stats tab does not offer the
 * type again as a column of the player's own (abilityColumnChoices).
 */
export const BUILD_PERMANENT_GROUPS = [
  { cols: [['pointBuy', 'PB', 'Point buy'], ['race', 'Race', 'Race', 'racial']] },
  {
    label: 'Enhancement',
    hint: `ABP and gear stack up to +${ENHANCEMENT_CAP}. Gear above +${ENHANCEMENT_CAP} counts on its own.`,
    cols: [['abp', 'ABP', 'Automatic Bonus Progression', 'enhancement'], ['gear', 'Gear', 'Gear', 'enhancement']],
    sum: 'enhancement',
    cap: ENHANCEMENT_CAP,
  },
  {
    cols: [['attunement', 'Att', 'Attuned'], ['inherent', 'Inh', 'Inherent', 'inherent'], ['array', 'Arr', 'Array'],
      ['level4', 'L/4', 'Level/4'], ['mythic', 'Myth', 'Mythic'], ['age', 'Age', 'Age category'], ['size', 'Size', 'Size', 'size'],
      ['untyped', 'Unt', 'Untyped', 'untyped']],
  },
];

/**
 * Columns the sheet no longer feeds. They stay editable -- a character imported
 * with a value in one must not lose it -- but the table hides an all-zero
 * column until asked, rather than spending width on a dead control.
 */
export const BUILD_OPTIONAL_KEYS = ['inherent'];

/**
 * The temporary parts, which produce the Temp Score. Each column is
 * `[key, short, full, type]`: the Stats tab heads it with the short label and
 * says the full name on hover, as it does every column. `type` as in
 * BUILD_PERMANENT_GROUPS.
 */
export const BUILD_TEMPORARY = [
  ['alchemical', 'Alch', 'Alchemical', 'alchemical'],
  ['circumstance', 'Circ', 'Circumstance', 'circumstance'],
  ['morale', 'Mor', 'Morale', 'morale'],
  ['tempEnhancement', 'Enh', 'Enhancement', 'enhancement'],
  ['tempSize', 'Size', 'Size', 'size'],
];

/** Keys the player edits directly; these columns come from pick selectors. */
export const BUILD_DERIVED_KEYS = ['abp', 'array', 'level4', 'mythic'];

const n = (v) => Number(v) || 0;

/** Point-buy cost of one score. Scores outside the table extrapolate. */
export function pointBuyCost(score, table = POINT_BUY_COST) {
  const s = Math.round(Number(score));
  if (table[s] !== undefined) return table[s];
  const keys = Object.keys(table).map(Number).sort((a, b) => a - b);
  if (!keys.length) return 0;
  const lo = keys[0];
  const hi = keys[keys.length - 1];
  if (s < lo) return table[lo] - (lo - s);
  // Above the table each further point costs the same as the last step did.
  const step = table[hi] - table[hi - 1];
  return table[hi] + (s - hi) * step;
}

/**
 * Fold the Planner picks into per-ability bonuses.
 * Picks above `level` are plans for the future and do not count yet.
 */
export function foldPicks(picks, level) {
  const zero = () => Object.fromEntries(ABILITIES.map((k) => [k, 0]));
  const out = { abp: zero(), array: zero(), level4: zero() };
  if (!picks) return out;
  const bump = (bucket, name, amount) => {
    const k = abilityKey(name);
    if (k in bucket) bucket[k] += amount;
  };

  for (const row of picks.abp || []) {
    if (row.level > level) continue;
    bump(out.abp, row.mental, ABP_PER_PICK);
    bump(out.abp, row.physical, ABP_PER_PICK);
  }
  for (const row of picks.array || []) {
    if (row.level > level) continue;
    for (const slot of row.slots || []) bump(out.array, slot, ARRAY_PER_PICK);
  }
  for (const row of picks.level4 || []) {
    if (row.level > level) continue;
    bump(out.level4, row.ability, LEVEL4_PER_PICK);
  }
  return out;
}

/**
 * Resolve one ability's build into its scores.
 *
 * ABP and gear are both enhancement bonuses: they stack with each other but
 * the combined total is capped at +6. The cap is on the two together: gear
 * above +6 counts in full on its own, and ABP adds nothing to it. Everything
 * else simply adds.
 *
 * `gearItems` is the largest enhancement bonus the Equipment tab's items give
 * (gearItemBonuses in model/scope.js). Gear is the larger of it and the typed
 * Gear column: two enhancement bonuses do not stack.
 *
 * `own` is the columns the player added to the two tables, this ability's
 * cells: `{ permanent: [{ type, value }], temporary: [...] }`, `type` a
 * bonus type's key ('' for none). Each stacks with its own table's columns
 * by type (stackAt): a sacred column and a second sacred column count once,
 * at the larger; an added enhancement column joins ABP and gear. What they
 * add is `own` and `ownTemp` on the answer, there only when there are some.
 */
export function resolveAbility(entry = {}, gearItems = 0, own = null) {
  const abp = n(entry.abp);
  const items = n(gearItems);
  const gear = Math.max(n(entry.gear), items);
  const rawEnhancement = abp + gear;
  // ABP and gear are one enhancement bonus, capped together as the defence
  // pairs are (abpPairTotal).
  const enhancement = abpPairTotal(abp, gear, ENHANCEMENT_CAP);
  // A temporary enhancement bonus is the same bonus again: it adds what it
  // brings past ABP and gear, up to the cap, or counts on its own above it.
  // A penalty typed there still counts in full.
  const tempTyped = n(entry.tempEnhancement);
  const tempEnhancement = tempTyped < 0 ? tempTyped
    : abpPairTotal(abp, Math.max(gear, tempTyped), ENHANCEMENT_CAP) - enhancement;

  // The columns the player added, each against its own table's.
  const columns = buildColumnsByType(entry, items);
  const ownPermanent = own?.permanent?.length ? stackAt(own.permanent, columns.permanent).total : null;
  const ownTemporary = own?.temporary?.length ? stackAt(own.temporary, columns.temporary).total : null;

  const total = n(entry.pointBuy) + n(entry.race) + enhancement + n(entry.attunement)
    + n(entry.inherent) + n(entry.array) + n(entry.level4) + n(entry.mythic)
    + n(entry.age) + n(entry.size) + n(entry.untyped) + n(ownPermanent);

  const temporary = n(entry.alchemical) + n(entry.circumstance) + n(entry.morale)
    + tempEnhancement + n(entry.tempSize) + n(ownTemporary);

  return {
    enhancement,
    rawEnhancement,
    enhancementWasted: Math.max(0, rawEnhancement - enhancement),
    // Only when there is some, so a sheet without item bonuses saves as before.
    ...(items ? { gearItems: items } : {}),
    ...(tempTyped !== tempEnhancement ? { tempEnhancement, tempEnhancementWasted: tempTyped - tempEnhancement } : {}),
    // Only with columns of the player's own, for the same reason.
    ...(ownPermanent !== null ? { own: ownPermanent } : {}),
    ...(ownTemporary !== null ? { ownTemp: ownTemporary } : {}),
    total,
    temporary,
    tempTotal: total + temporary,
  };
}

/**
 * An ability's two tables by the bonus type each column holds (the `type`
 * of BUILD_PERMANENT_GROUPS and BUILD_TEMPORARY), as `{ permanent,
 * temporary }`, each `{type: number}` for stackAt to settle a bonus of that
 * type against. Types that stack with themselves are left out. Enhancement
 * is ABP's pair with the gear, and on the temporary table with the larger of
 * the gear and the temporary enhancement (resolveAbility).
 */
export function buildColumnsByType(entry = {}, gearItems = 0) {
  const gear = Math.max(n(entry.gear), n(gearItems));
  const table = (cols, enhancement) => {
    const out = {};
    for (const [key, , , type] of cols) {
      if (!type || stacksWithItself(type)) continue;
      out[type] = type === 'enhancement' ? enhancement : n(entry[key]);
    }
    return out;
  };
  return {
    permanent: table(BUILD_PERMANENT_GROUPS.flatMap((g) => g.cols), abpPair(entry.abp, gear, ENHANCEMENT_CAP)),
    temporary: table(BUILD_TEMPORARY, abpPair(entry.abp, Math.max(gear, n(entry.tempEnhancement)), ENHANCEMENT_CAP)),
  };
}

/**
 * The same columns with the player's own added (`own` as resolveAbility
 * takes it): each type at the most its table counts of it, for a forwarded
 * bonus to settle against. An added column of an ABP pair's type joins the
 * pair's typed half.
 */
export function withOwnColumns(columns, own = []) {
  const out = { ...columns };
  for (const { type, value } of own || []) {
    const v = n(value);
    if (!type || v <= 0 || stacksWithItself(type)) continue;
    const have = out[type];
    out[type] = isAbpPair(have) ? { ...have, typed: Math.max(have.typed, v) } : Math.max(n(have), v);
  }
  return out;
}

/*
 * Columns of the player's own on the Stats tab's two ability tables (see
 * model/abilities.js): `abilityColumns: { permanent: [...], temporary: [...] }`,
 * each `{ type, str, dex, con, int, wis, cha }`.
 */

/** The two tables a column can be added to. */
export const ABILITY_COLUMN_TABLES = ['permanent', 'temporary'];

/** The columns added to one table, as saved (an empty list when none). */
export function abilityColumns(data, table) {
  const list = data?.abilityColumns?.[table];
  return Array.isArray(list) ? list : [];
}

/** What a column is called: its bonus type's name, or the player's own. */
export function abilityColumnName(col) {
  const type = String(col?.type ?? '').trim();
  if (!type) return 'Untyped';
  return isCustomBonusType(type) ? type : bonusColumnName(bonusTypeKey(type));
}

/**
 * The bonus types a player may add as a column of one of the Stats tab's two
 * ability tables (`table` 'permanent' or 'temporary'): every type that can be
 * a bonus to an ability score (BONUS_TYPES' `scores`), less the ones the
 * table already has a column for and the ones in `taken`, the types of the
 * columns already added. As `[key, name, short]`, in BONUS_TYPES' order.
 */
export function abilityColumnChoices(table, taken = []) {
  const cols = table === 'temporary' ? BUILD_TEMPORARY : BUILD_PERMANENT_GROUPS.flatMap((g) => g.cols);
  const have = new Set([...cols.map(([, , , type]) => type).filter(Boolean), ...taken.map(bonusTypeKey)]);
  return Object.entries(BONUS_TYPES)
    .filter(([key, t]) => t.scores !== false && !have.has(key))
    .map(([key, t]) => [key, t.name, t.short]);
}

/**
 * What ABP and gear did to an ability's temporary enhancement, as one
 * sentence, or '' where it counted in full. `entry` is the build row, its
 * `resolved` filled in.
 */
export function tempEnhancementNote(entry) {
  const r = entry?.resolved;
  if (!r?.tempEnhancementWasted) return '';
  const typed = n(entry.tempEnhancement);
  const gear = Math.max(n(entry.gear), n(r.gearItems));
  if (typed > ENHANCEMENT_CAP) return `Temporary enhancement above +${ENHANCEMENT_CAP} counts on its own. ABP and gear add nothing to it.`;
  if (n(entry.abp) + typed > ENHANCEMENT_CAP) {
    return `Temporary enhancement stacks with ABP up to +${ENHANCEMENT_CAP}. ${r.tempEnhancementWasted} is wasted.`;
  }
  return `Temporary enhancement does not stack with gear's +${gear}. ${r.tempEnhancementWasted} is wasted.`;
}

/**
 * What the +6 cap did to an ability's ABP and gear (`resolveAbility`'s
 * answer), as one sentence, or '' where it did nothing.
 */
export function enhancementCapNote(r) {
  if (!r?.enhancementWasted) return '';
  return r.enhancement > ENHANCEMENT_CAP
    ? `Gear above +${ENHANCEMENT_CAP} counts on its own. ABP adds nothing to it.`
    : `ABP and gear stack up to +${ENHANCEMENT_CAP}. ${r.enhancementWasted} is wasted.`;
}

/* ------------------------------------------------------------------ *
 * Spheres of Power / Might training
 *
 * Everything here reproduces the source workbook's own tables and formulas
 * (dataSheet lookups, Combat/Magic Training columns), verified against the
 * cached values in all five exports.
 * ------------------------------------------------------------------ */

/**
 * The sub-systems a class can be marked with on the Classes table, and the
 * tabs each one lights up. Marking a class says "this character plays with
 * that machinery" before any of its data is typed in: the ⚙ manager badges
 * the tabs and the session view puts them on its bar.
 *
 * The setup guide (model/wizard.js) lists the same rows for a player to pick
 * from, so each also says what the system consists of and where its rules
 * are: `parts` is one sentence, `wiki` a page title on the campaign wiki (see
 * `wikiUrl`) and `store` the product number of the book it comes from on
 * DriveThruRPG (see `storeUrl`). A row with no book has no `store`.
 */
export const GAME_SYSTEMS = [
  {
    id: 'spheres-of-power', label: 'Spheres of Power', tabs: ['magic'],
    parts: 'Casting classes, a casting tradition, caster level, spell points and magic talents.',
    wiki: 'Spheres of Power (system)', store: 300249,
  },
  {
    id: 'spheres-of-might', label: 'Spheres of Might', tabs: ['martial'],
    parts: 'Practitioner classes, a martial tradition and combat talents.',
    wiki: 'Spheres of Might (system)', store: 223758,
  },
  {
    id: 'champion-of-the-spheres', label: 'Champion of the Spheres', tabs: ['martial', 'magic'],
    parts: 'Classes that gain both combat talents and magic talents.',
    wiki: 'Champions of the Spheres (system)', store: 227710,
  },
  {
    id: 'spheres-of-guile', label: 'Spheres of Guile', tabs: ['guile'],
    parts: 'Operative classes, a trade tradition, skill spheres and skill talents.',
    wiki: 'Spheres of Guile (system)', store: 431419,
  },
  {
    id: 'vancian', label: 'Vancian magic', tabs: ['vancian'],
    parts: 'Casting classes, spell slots per day and a spell list.',
    wiki: 'Spells', store: 438184,
  },
  {
    id: 'path-of-war', label: 'Path of War', tabs: ['maneuvers'],
    parts: 'Martial disciplines, maneuvers and stances.',
    wiki: 'Maneuver (system)', store: 135308,
  },
  {
    id: 'psionics', label: 'Psionics', tabs: ['psionics'],
    parts: 'Manifesting classes, power points and powers.',
    wiki: 'Psionic (system)', store: 124281,
  },
  {
    id: 'akashic', label: 'Akashic', tabs: ['akashic'],
    parts: 'Veilweaving classes, essence and veils.',
    wiki: 'Akashic (system)', store: 190611,
  },
  {
    id: 'cardcasting', label: 'Cardcasting', tabs: ['cardcasting'],
    parts: 'A deck of cards for a caster with the Card Casting drawback.',
    wiki: 'Card Casting (system)', store: 408995,
  },
  {
    id: 'animal-companion', label: 'Animal companion', tabs: ['animalCompanion'],
    parts: 'An animal companion with its own statistics, tricks and feats.',
    wiki: 'Animal Companion', store: 438184,
  },
  {
    id: 'familiar', label: 'Familiar', tabs: ['familiar'],
    parts: 'A familiar with its own statistics and abilities.',
    wiki: 'Familiar', store: 438184,
  },
  {
    id: 'eidolon', label: 'Eidolon', tabs: ['eidolon'],
    parts: 'An eidolon with its own statistics and evolutions.',
    wiki: 'Eidolon', store: 438188,
  },
  {
    id: 'conjured-companion', label: 'Conjured companion', tabs: ['conjured'],
    parts: 'A Conjuration sphere companion with its own statistics and talents.',
    wiki: 'Spheres of Power (system)', store: 300249,
  },
  {
    id: 'minions', label: 'Minions', tabs: ['minion'],
    parts: 'Creatures made or commanded, such as raised undead and constructs.',
  },
  {
    id: 'techniques', label: 'Techniques', tabs: ['techniques', 'autoTechnique'],
    parts: 'Techniques built from spheres and talents.',
    wiki: 'Technique',
  },
  {
    id: 'cooking', label: 'Cooking', tabs: ['cooking'],
    parts: 'Dishes whose ingredients grant effects to those who eat them.',
    wiki: 'Iron Chef', store: 223758,
  },
  {
    id: 'crafting', label: 'Item crafting', tabs: ['crafting'],
    parts: 'Crafting speed, crafting cost and a list of projects.',
  },
];

export const CASTING_TYPES = ['Low', 'Mid', 'High'];
export const PRACTITIONER_TYPES = ['Proficient', 'Adept', 'Expert'];

/** Talents gained per class level, by the Talents/Level selector (SpheresLookup). */
export const TALENT_RATES = {
  'High Caster': 1, 'Mid-Caster': 0.75, 'Low Caster': 0.5,
  Expert: 1, Adept: 0.75, Proficient: 0.5,
  Virtuoso: 0.75, Journeyman: 0.5, Trained: 0.25,
};

/**
 * The rates a class on each side may pick from. One table above, because
 * the numbers are shared; three lists here, because a class gains talents
 * the way its own system grants them -- a practitioner is Proficient, Adept
 * or Expert and never a Mid-Caster, whichever other tab it also trains on.
 */
export const TALENT_RATE_OPTIONS = {
  magic: ['High Caster', 'Mid-Caster', 'Low Caster'],
  combat: ['Expert', 'Adept', 'Proficient'],
  guile: ['Virtuoso', 'Journeyman', 'Trained'],
};

/** Progression (caster level / practitioner level) per class level, by type. */
export const TYPE_RATES = {
  High: 1, Mid: 0.75, Low: 0.5,
  Expert: 1, Adept: 0.75, Proficient: 0.5,
};

/** Talents/Level selection implied by a type, and the reverse — several of
 *  the source sheets fill in only one of the two. */
export const TYPE_TO_TALENTS = {
  High: 'High Caster', Mid: 'Mid-Caster', Low: 'Low Caster',
  Expert: 'Expert', Adept: 'Adept', Proficient: 'Proficient',
};
export const TALENTS_TO_TYPE = {
  'High Caster': 'High', 'Mid-Caster': 'Mid', 'Low Caster': 'Low',
  Expert: 'Expert', Adept: 'Adept', Proficient: 'Proficient',
};

export const MAGIC_SPHERES = ['Alteration', 'Blood', 'Conjuration', 'Creation', 'Dark',
  'Death', 'Destruction', 'Divination', 'Enhancement', 'Fallen Fey', 'Fate', 'Illusion',
  'Life', 'Light', 'Mana', 'Mind', 'Nature', 'Protection', 'Telekinesis', 'Time', 'War',
  'Warp', 'Weather', 'Bear', 'Technomancy', 'Veilweaving'];

export const COMBAT_SPHERES = ['Alchemy', 'Athletics', 'Barrage', 'Barroom', 'Beastmastery',
  'Berserker', 'Boxing', 'Brute', 'Dual Wielding', 'Duelist', 'Equipment', 'Fencing',
  'Gladiator', 'Guardian', 'Lancer', 'Open Hand', 'Scoundrel', 'Scout', 'Shield', 'Sniper',
  'Trap', 'Warleader', 'Wrestling', 'Leadership', 'Pilot', 'Tech'];

/** Every sphere either side knows, for the classes that learn from both. */
export const BLENDED_SPHERES = [...COMBAT_SPHERES, ...MAGIC_SPHERES].sort();

// Keyed lower-case: a sphere is the same sphere however it was capitalised.
const SPHERE_SIDES = new Map([
  ...MAGIC_SPHERES.map((s) => [s.toLowerCase(), 'magic']),
  ...COMBAT_SPHERES.map((s) => [s.toLowerCase(), 'combat']),
]);

/**
 * Which side a talent counts for, by its sphere.
 *
 * A blended class spends one pool of talents on either kind, so the sphere is
 * the only thing that says whether a talent is martial or magical. A name
 * neither list knows (homebrew, or a typo) falls back to the side the class
 * itself sits on rather than being dropped.
 */
export function sphereSide(sphere, fallback = null) {
  return SPHERE_SIDES.get(String(sphere || '').trim().toLowerCase()) ?? fallback;
}

/* ------------------------------------------------------------------ *
 * Spheres of Guile -- the third side.
 *
 * The skill spheres read like the other two from a distance and are built
 * differently underneath. There is no practitioner level and no caster
 * level: every number a guile sphere produces -- its save DC, its ranges,
 * how far its talents scale -- is read off the operative's *ranks in that
 * sphere's associated skill*. So the sphere table on the guile tab is not a
 * second copy of Sphere CL / DC; it is the skill-rank block and the DC block
 * fused, because in this system they are the same fact seen twice.
 * ------------------------------------------------------------------ */

export const GUILE_SPHERES = ['Artifice', 'Bluster', 'Body Control', 'Communication',
  'Faction', 'Herbalism', 'Infiltration', 'Investigation', 'Navigation', 'Performance',
  'Spellhacking', 'Study', 'Subterfuge', 'Survivalism', 'Vocation', 'Occultism'];

const GUILE_SPHERE_SET = new Set(GUILE_SPHERES.map((s) => s.toLowerCase()));

/** Whether a name is one of the skill spheres, however it was capitalised. */
export function isGuileSphere(sphere) {
  return GUILE_SPHERE_SET.has(String(sphere || '').trim().toLowerCase());
}

/**
 * What each sphere associates itself with, in the rulebook's own words.
 *
 * Deliberately prose and not a list of skill rows. A sphere names a *family*
 * -- "Craft (baskets, blacksmithing, carpentry, …)", "a single Knowledge or
 * Lore skill" -- and which member of it a character took is a choice they
 * make once and write down. The sheet already keeps every skill the
 * character has, variants and all, so the pick is made from that list and
 * this string is what the row says it has to satisfy.
 *
 * A sphere divided into packages lists them: gaining the sphere grants one
 * package, and the package is what carries the associated skill. Vocation is
 * the odd one out and says so -- it has no base ability, no associated skill
 * and unlocks no leverage; its talents borrow whichever skill they name.
 */
export const GUILE_SPHERE_SKILLS = {
  Artifice: { packages: [
    ['Artwork', 'Artistry (choreography, literature, musical composition, or playwriting) '
      + 'or Craft (books, calligraphy, carpentry, cloth, clothing, glass, jewelry, musical '
      + 'instruments, paintings, pottery, sculptures, stonemasonry, tattoos, or taxidermy)'],
    ['Fabrication', 'Craft (baskets, blacksmithing, carpentry, clockwork, cloth, clothing, '
      + 'glass, leather, locks, mechanical, shoes, or stonemasonry)'],
    ['Gear', 'Craft (alchemy, armor, blacksmithing, bows, clothing, firearms, leather, '
      + 'shoes, traps, or weapons)'],
  ] },
  Bluster: { skill: 'Bluff or Intimidate' },
  'Body Control': { skill: 'Escape Artist' },
  Communication: { skill: 'Diplomacy or Linguistics' },
  Faction: { packages: [
    ['Retainer', 'Knowledge (local), or one other Knowledge or Profession skill that could '
      + 'recall knowledge about members of your faction'],
    ['Supply', 'Appraise'],
  ] },
  Herbalism: { packages: [
    ['Herbal', 'Profession (herbalist)'],
    ['Remedy', 'Heal'],
  ] },
  // Disable Device by default; Skilled Sneak adds Stealth, and the sphere's
  // alternate-start drawback swaps the two round. Both are talents the player
  // writes down, so the pick below is the last word either way.
  Infiltration: { skill: 'Disable Device (Stealth, with Skilled Sneak or an alternate start)' },
  Investigation: { skill: 'Sense Motive' },
  Navigation: { packages: [
    ['Aerial', 'Fly or Profession (pilot)'],
    ['Nautical', 'Profession (sailor) or Swim'],
    ['Urban', 'Acrobatics or Climb'],
    ['Wilderness', 'Climb, Profession (guide), Profession (driver), or Survival'],
  ] },
  Performance: { packages: [
    ['Act', 'Perform (act or comedy)'],
    ['Dance', 'Perform (dance)'],
    ['Instrumental', 'Perform (keyboard, percussion, string, or wind)'],
    ['Lyric', 'Perform (comedy, oratory, or sing)'],
  ] },
  Spellhacking: { skill: 'Use Magic Device' },
  Study: { skill: 'A single Knowledge or Lore skill' },
  Subterfuge: { skill: 'Disguise' },
  // Two packages, one skill between them: Dredge and Harvest both work off
  // Survival, so the package is a choice about what the sphere *does* rather
  // than about where its ranks land.
  Survivalism: { skill: 'Survival', packages: [['Dredge', 'Survival'], ['Harvest', 'Survival']] },
  Vocation: { skill: null },
  Occultism: { skill: 'Knowledge (arcana, nature, religion, or planes)' },
};

/** The packages a sphere is divided into, or [] for one that is not. */
export function guilePackages(sphere) {
  return (GUILE_SPHERE_SKILLS[String(sphere || '').trim()]?.packages || []).map(([name]) => name);
}

/**
 * What a sphere (or one of its packages) asks its associated skill to be.
 * The package's own words where it has them, the sphere's otherwise.
 */
export function guileSkillHint(sphere, pkg = '') {
  const def = GUILE_SPHERE_SKILLS[String(sphere || '').trim()];
  if (!def) return '';
  const named = (def.packages || []).find(([name]) => name === String(pkg || '').trim());
  return named ? named[1] : (def.skill || '');
}

/** Int, Wis or Cha: the one score an operative's talent DCs are read off. */
export const OPERATIVE_ABILITIES = ['Int', 'Wis', 'Cha'];

/**
 * Skill expertise: how fast an operative gains talents, by tier.
 *
 * Two columns rather than one, which is the shape that makes guile guile. A
 * tier grants unrestricted talents ("Any") *and* [utility] talents on a
 * second, faster ladder, and the two are gained in addition to each other --
 * a 1st-level Trained operative has no free pick at all and one utility
 * talent. The three rates already sit in TALENT_RATES because the Any column
 * is exactly 3/4, 1/2 and 1/4 of a talent per level; the utility ladders do
 * not fit that table, so both columns are stated here as the book prints
 * them.
 */
export const EXPERTISE_TIERS = ['Virtuoso', 'Journeyman', 'Trained'];

const EXPERTISE_LADDERS = {
  Virtuoso: { any: (l) => Math.ceil(l * 3 / 4), utility: (l) => Math.floor(l / 2) },
  Journeyman: { any: (l) => Math.floor(l / 2), utility: (l) => Math.ceil(l / 2) },
  Trained: { any: (l) => Math.floor(l / 4), utility: (l) => Math.ceil(l / 2) },
};

/** Talents an expertise tier has granted by `level`, as {any, utility}. */
export function expertiseTalents(tier, level) {
  const ladder = EXPERTISE_LADDERS[String(tier || '').trim()];
  const l = Math.max(0, Math.floor(Number(level) || 0));
  if (!ladder || !l) return { any: 0, utility: 0 };
  return { any: ladder.any(l), utility: ladder.utility(l) };
}

/**
 * The tier that is not one of the book's: both ladders written out as level
 * rules. Blended classes print progressions no tier matches -- a talent a
 * level with a [utility] one every other level is faster than Virtuoso -- and
 * a homebrew operative can be anything, so the rules are the escape hatch
 * rather than a fourth, fifth and sixth hard-coded row.
 */
export const EXPERTISE_CUSTOM = 'Custom';

/** Every value an expertise picker stores, the book's three first. */
export const EXPERTISE_CHOICES = [...EXPERTISE_TIERS, EXPERTISE_CUSTOM];

/**
 * A talent ladder's level rule, read once: `null` when nothing is written,
 * which on a ladder means *no* talents -- unlike a feature's level rule, where
 * a blank means every level. A rule that does not parse also grants nothing,
 * and says why in `error`, because a typo that handed out twenty talents would
 * be read as twenty talents.
 */
export function parseLadderRule(text) {
  const raw = String(text ?? '').trim();
  if (!raw) return { parsed: null, error: null };
  const parsed = parseLevelRule(raw);
  return parsed.kind === 'error'
    ? { parsed: null, error: parsed.error || `"${raw}" is not a level rule` }
    : { parsed, error: null };
}

/**
 * Does a ladder gain a talent at this class level? Asked only on a level the
 * class was actually taken at: `classLevel` is that level's count, `charLevel`
 * the row's character level (a `char:` rule reads it).
 */
export function ladderGrants(rule, classLevel, charLevel) {
  const { parsed } = typeof rule === 'object' && rule !== null && 'parsed' in rule ? rule : parseLadderRule(rule);
  return !!parsed && levelRuleGrants(parsed, classLevel, charLevel);
}

/**
 * The two trade ranks, and what each gets from a trade tradition. A
 * competent operative takes the automatic talents and the tradition's skill
 * sphere; an adroit one also takes the bonus talents listed for it.
 */
export const TRADE_RANKS = ['Competent', 'Adroit'];

/** Every trade tradition grants these outright, whichever one was chosen. */
export const TRADE_CLASS_SKILLS = ['Craft', 'Perception', 'Perform', 'Profession'];
/** And these two more, in a game playing with the background-skills variant. */
export const TRADE_BACKGROUND_SKILLS = ['Artistry', 'Lore'];

/** Uses of skill leverage: one, and another per three Hit Dice. */
export function leveragePool(hitDice) {
  return 1 + Math.floor(Math.max(0, Number(hitDice) || 0) / 3);
}

/**
 * Close, medium and long for a sphere ability, off ranks in the associated
 * skill rather than off a caster level -- 25 ft. + 5 ft. per 2 ranks,
 * 100 ft. + 10 ft. per rank, 400 ft. + 40 ft. per rank.
 */
export function guileRanges(ranks) {
  const r = Math.max(0, Math.floor(Number(ranks) || 0));
  return { close: 25 + 5 * Math.floor(r / 2), medium: 100 + 10 * r, long: 400 + 40 * r };
}

/**
 * Bonus skill ranks per sphere talent (the sheet's "Bonus Ranks (automatic)"
 * block): 5 ranks per talent in the associated sphere, capped at level.
 * `fullLevelRanks: true` rows are set to full level when the character's
 * Alternate Training technique says so (`fullLevelRanks` on the technique's
 * own pack entry -- Light Body's special case, matching the sheet's).
 *
 * Each row names what has to be on the character for it to pay out. A source
 * with no `talent` is the sphere itself -- "Fencing (Base)", satisfied by
 * having the sphere at all -- and one with a `talent` is a package or a named
 * talent inside that sphere, which has to be there by name. Two sources are an
 * either/or: Diplomacy comes from Leadership or from Warleader, Acrobatics from
 * the Leap package or the Run one.
 *
 * Where both are there, their talents add: two martial spheres feeding one
 * skill stack their bonus ranks, under the ordinary rule that a skill holds no
 * more ranks than the character has levels (the cap here, and again on the
 * skill's total). Guile's rule -- overlapping skill spheres do not stack, and
 * pay a competence bonus instead -- is Spheres of Guile's own, and applies
 * only where a guile skill sphere is one of them (subsystems/guile.js).
 *
 * The check is three-valued, because a talent this sheet cannot see is not the
 * same as one the character does not have -- the Alternate Training techniques grant
 * sphere talents by the handful without ever naming which -- so a sphere whose
 * talents are all unnamed leaves the row to the player's own switch. See
 * `sphereSkillRequirement`.
 */
export const RANKS_PER_TALENT = 5;
export const SPHERE_SKILL_RANKS = [
  { key: 'Acrobatics', fullLevelRanks: true, match: { name: 'Acrobatics' },
    from: [{ sphere: 'Athletics', talent: 'Leap', kind: 'package' },
      { sphere: 'Athletics', talent: 'Run', kind: 'package' }] },
  { key: 'Climb', fullLevelRanks: true, match: { name: 'Climb' },
    from: [{ sphere: 'Athletics', talent: 'Climb', kind: 'package' }] },
  { key: 'Fly', fullLevelRanks: true, match: { name: 'Fly' },
    from: [{ sphere: 'Athletics', talent: 'Fly', kind: 'package' }] },
  { key: 'Swim', fullLevelRanks: true, match: { name: 'Swim' },
    from: [{ sphere: 'Athletics', talent: 'Swim', kind: 'package' }] },
  { key: 'Bluff', match: { name: 'Bluff' }, from: [{ sphere: 'Fencing' }] },
  { key: 'Craft (any)', match: { name: 'Craft', spec: null },
    from: [{ sphere: 'Equipment', talent: 'Craftsman', kind: 'talent' }] },
  { key: 'Craft (alchemy)', match: { name: 'Craft', spec: /alchem/i }, from: [{ sphere: 'Alchemy' }] },
  { key: 'Craft (mechanical)', match: { name: 'Craft', spec: /mechan/i }, from: [{ sphere: 'Tech' }] },
  { key: 'Craft (traps)', match: { name: 'Craft', spec: /trap/i }, from: [{ sphere: 'Trap' }] },
  { key: 'Diplomacy', match: { name: 'Diplomacy' },
    from: [{ sphere: 'Leadership' }, { sphere: 'Warleader' }] },
  { key: 'Handle Animal', match: { name: 'Handle Animal' },
    from: [{ sphere: 'Beastmastery', talent: 'Handle Animal', kind: 'package' }] },
  { key: 'Intimidate', match: { name: 'Intimidate' }, from: [{ sphere: 'Gladiator' }] },
  { key: 'Perception', match: { name: 'Perception' },
    from: [{ sphere: 'Scout', talent: 'Great Senses', kind: 'talent' }] },
  { key: 'Ride', match: { name: 'Ride' },
    from: [{ sphere: 'Beastmastery', talent: 'Ride', kind: 'package' }] },
  { key: 'Sense Motive', match: { name: 'Sense Motive' },
    from: [{ sphere: 'Fencing', talent: 'Read Foe', kind: 'talent' }] },
  { key: 'Sleight of Hand', match: { name: 'Sleight of Hand' }, from: [{ sphere: 'Scoundrel' }] },
  { key: 'Stealth', match: { name: 'Stealth' }, from: [{ sphere: 'Scout' }] },
];

/** One source, worded as the table words it: "Athletics (Leap package)". */
export function sphereSourceLabel({ sphere, talent, kind = 'talent' }) {
  return talent ? `${sphere} (${talent} ${kind})` : `${sphere} (Base)`;
}

/**
 * Every source of a row, as one phrase: "Leadership (Base) or Warleader
 * (Base)", and "Athletics (Leap or Run package)" where two of them are the
 * same sphere -- naming the sphere twice reads as two spheres.
 */
export function sphereSkillLabel(def) {
  const bySphere = new Map();
  for (const s of def.from || []) {
    if (!bySphere.has(s.sphere)) bySphere.set(s.sphere, []);
    bySphere.get(s.sphere).push(s);
  }
  return [...bySphere].map(([sphere, list]) => {
    if (list.some((s) => !s.talent)) return `${sphere} (Base)`;
    const kinds = new Set(list.map((s) => s.kind || 'talent'));
    if (kinds.size > 1) return list.map(sphereSourceLabel).join(' or ');
    return `${sphere} (${list.map((s) => s.talent).join(' or ')} ${[...kinds][0]})`;
  }).join(' or ');
}

/**
 * Is this talent the sphere itself rather than something inside it?
 *
 * Sheets write a base sphere as the sphere's own name and the word: "Brute
 * Sphere", "Guardian Sphere (Patrol)", and now and then a bare "(Base)" in the
 * style of the skill-rank table. No talent within a sphere is named that way,
 * which is what makes the reading safe.
 */
export function isBasePick(text) {
  const raw = String(text ?? '').trim();
  const named = raw.replace(/\([^)]*\)/g, ' ').trim();
  return /\bspheres?\b/i.test(named) || /^\(?base\)?$/i.test(raw);
}

/**
 * Does one talent name answer to another? Loosely, because names are typed by
 * hand and come with their choices attached: "Guardian Sphere (Challenge
 * package -4/+2)" carries "Challenge" the same as a bare "Challenge" does, and
 * so does the "(leap)" a technique offers.
 */
export function talentNamed(text, talent) {
  const escaped = String(talent).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`\\b${escaped}\\b`, 'i').test(String(text ?? ''));
}

/**
 * Is a row's requirement met, and how surely?
 *
 * The character's side of it comes in four parts, per sphere:
 *
 *   has(s)      does the character have any talent in the sphere at all
 *   named(s)    the talents in it that are written down by name
 *   choices(s)  sets of names, one of each set certainly taken -- a choice the
 *               rules offer and the player has not written down yet is still a
 *               talent they have, and still one of those options
 *   unnamed(s)  how many talents in the sphere are none of the above
 *
 * and the answer is:
 *
 *   met      the sphere is there and so is the talent, either by name or
 *            because every option of an unmade choice is one this row takes
 *   unknown  the sphere is there and has talents this sheet cannot name, so it
 *            cannot say either way -- the player's switch decides
 *   unmet    the sphere is not there, or every talent in it is accounted for
 *            and the one asked for is not among them
 */
export function sphereSkillRequirement(def, {
  has, named, choices = () => [], unnamed = () => 0,
}) {
  const sources = (def.from || []).filter((s) => has(s.sphere));
  if (!sources.length) return 'unmet';
  // A "(Base)" row wants the sphere and nothing else.
  if (sources.some((s) => !s.talent)) return 'met';
  if (sources.some((s) => (named(s.sphere) || []).some((n) => talentNamed(n, s.talent)))) return 'met';

  // Light Body's first level is "the Athletics sphere, taking (leap) or (run)":
  // whichever the player took, a row that accepts both has it.
  for (const sphere of new Set(sources.map((s) => s.sphere))) {
    const wanted = sources.filter((s) => s.sphere === sphere).map((s) => s.talent);
    for (const options of choices(sphere) || []) {
      if (options.length && options.every((o) => wanted.some((t) => talentNamed(o, t)))) return 'met';
    }
  }

  return sources.some((s) => unnamed(s.sphere) > 0) ? 'unknown' : 'unmet';
}

/** The spheres a row draws its talent count from, however many sources name them. */
export function sphereSkillSpheres(def) {
  return [...new Set((def.from || []).map((s) => s.sphere))];
}

/**
 * Background skills (Pathfinder Unchained): the specialty picker's list, and
 * under the Background Skills campaign rule the skills background ranks may
 * buy. Every other skill is an adventuring skill.
 */
export const BACKGROUND_SKILLS = ['Appraise', 'Artistry', 'Craft', 'Handle Animal',
  'Kn. (engineering)', 'Kn. (geography)', 'Kn. (history)', 'Kn. (nobility)',
  'Linguistics', 'Lore', 'Perform', 'Profession', 'Sleight of Hand'];

/** Whether a skill row is a class skill: ticked, or picked for the occupation (a campaign rule). */
export const isClassSkill = (skill) => !!(skill?.classSkill || skill?.occupationSkill);

/** Whether a skill row is a background skill: by its name, whatever its variant. */
export function isBackgroundSkill(skill) {
  const name = String(skill?.name ?? skill ?? '');
  return BACKGROUND_SKILLS.some((b) => name === b || name.startsWith(b));
}

/* ------------------------------------------------------------------ *
 * Alternate Training Techniques
 *
 * One choice, made at 1st level (or the moment its prerequisite is finally
 * met, if none was taken before), that then advances on its own ladder for
 * the rest of the character's career.
 *
 * The techniques themselves are a server's content, not the engine's: the
 * catalogue, the ladder shape and the cite links live in an extension pack
 * (provides.altTraining) and are registered through setAltTrainingTables in
 * model/subsystems/alt-training.js, where everything that reads them now
 * lives. This section was the five Primordia techniques, hard-coded; see the
 * alt-training-techniques pack for them -- imported rather than shipped,
 * since a technique's text is somebody's rules; `private/extensions/` holds
 * this repo's copy.
 * ------------------------------------------------------------------ */

/* ------------------------------------------------------------------ *
 * Skill variants
 *
 * Most skills are one fixed thing. Artistry, Craft, Lore and Profession are
 * open: the character names each one they have, and the skill reads "Craft
 * (Weapons and Armor)". Perform is open too, but not free -- it is these nine
 * categories and no others.
 * ------------------------------------------------------------------ */

/** Skills whose variant the player writes themselves. */
export const VARIANT_SKILLS = ['Artistry', 'Craft', 'Lore', 'Profession'];

/**
 * The skill list a blank character starts with: the template's rows, with each
 * skill's key ability, whether it is trained-only and whether armour check
 * penalties apply. The open-slot skills (Artistry, Craft, Lore, Perform,
 * Profession) get a couple of rows each; more can be added on the tab.
 *
 * `[name, ability, trained, acp, copies]`
 */
export const STANDARD_SKILLS = [
  ['Acrobatics', 'Dex', false, true],
  ['Appraise', 'Int', false, false],
  ['Artistry', 'Int', false, false, 2],
  ['Autohypnosis', 'Wis', true, false],
  ['Bluff', 'Cha', false, false],
  ['Climb', 'Str', false, true],
  ['Craft', 'Int', false, false, 3],
  ['Diplomacy', 'Cha', false, false],
  ['Disable Device', 'Dex', true, true],
  ['Disguise', 'Cha', false, false],
  ['Escape Artist', 'Dex', false, true],
  ['Fly', 'Dex', false, true],
  ['Handle Animal', 'Cha', true, false],
  ['Heal', 'Wis', false, false],
  ['Intimidate', 'Cha', false, false],
  ['Kn. (arcana)', 'Int', true, false],
  ['Kn. (dungeoneering)', 'Int', true, false],
  ['Kn. (engineering)', 'Int', true, false],
  ['Kn. (geography)', 'Int', true, false],
  ['Kn. (history)', 'Int', true, false],
  ['Kn. (local)', 'Int', true, false],
  ['Kn. (martial)', 'Int', true, false],
  ['Kn. (nature)', 'Int', true, false],
  ['Kn. (nobility)', 'Int', true, false],
  ['Kn. (planes)', 'Int', true, false],
  ['Kn. (psionics)', 'Int', true, false],
  ['Kn. (religion)', 'Int', true, false],
  ['Linguistics', 'Int', true, false],
  ['Lore', 'Int', true, false, 2],
  ['Perception', 'Wis', false, false],
  ['Perform', 'Cha', false, false, 2],
  ['Profession', 'Wis', true, false, 2],
  ['Ride', 'Dex', false, true],
  ['Sense Motive', 'Wis', false, false],
  ['Sleight of Hand', 'Dex', true, true],
  ['Spellcraft', 'Int', true, false],
  ['Stealth', 'Dex', false, true],
  ['Survival', 'Wis', false, false],
  ['Swim', 'Str', false, true],
  ['Use Magic Device', 'Cha', true, false],
].flatMap(([name, ability, trained, acp, copies = 1]) => Array.from({ length: copies }, () => ({
  name, ability, trained, acp,
})));

/** Perform's nine categories, each with the examples it covers. */
export const PERFORM_CATEGORIES = [
  ['Act', 'comedy, drama, pantomime'],
  ['Comedy', 'buffoonery, limericks, joke-telling'],
  ['Dance', 'ballet, waltz, jig'],
  ['Keyboard instruments', 'harpsichord, piano, pipe organ'],
  ['Oratory', 'epic, ode, storytelling'],
  ['Percussion instruments', 'bells, chimes, drums, gong'],
  ['String instruments', 'fiddle, harp, lute, mandolin'],
  ['Wind instruments', 'flute, pan pipes, recorder, trumpet'],
  ['Sing', 'ballad, chant, melody'],
];

const VARIANT_ROOTS = [...VARIANT_SKILLS, 'Perform'];

/**
 * The open-slot skill a name belongs to, if any. Matched on a word boundary,
 * so "Craft (Craftsman)" is a Craft but "Craftsmanship" is its own skill.
 */
export function skillVariantRoot(name) {
  const s = String(name ?? '').trim();
  return VARIANT_ROOTS.find((r) => new RegExp(`^${r}\\b`, 'i').test(s)) ?? null;
}

/** What kind of slot that is: 'text', 'perform', or null for no slot at all. */
export function skillVariantKind(name) {
  const root = skillVariantRoot(name);
  if (!root) return null;
  return root === 'Perform' ? 'perform' : 'text';
}

/** Strip one fully-wrapping pair of parentheses: "(Weapons)" -> "Weapons". */
function unwrapParens(text) {
  if (!text.startsWith('(') || !text.endsWith(')')) return text;
  let depth = 0;
  for (let i = 0; i < text.length; i += 1) {
    if (text[i] === '(') depth += 1;
    else if (text[i] === ')') {
      depth -= 1;
      // A pair that closes early wraps only part of the text, not all of it.
      if (depth === 0 && i < text.length - 1) return text;
    }
  }
  return depth === 0 ? text.slice(1, -1).trim() : text;
}

function stripPrefix(text, prefix) {
  const p = prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // The lookahead keeps "Craftsmanship" whole: a prefix only counts when the
  // word it names actually ends there.
  return text.replace(new RegExp(`^${p}(?![A-Za-z0-9])\\s*[:\\u2013\\u2014-]?\\s*`, 'i'), '').trim();
}

/**
 * Clean a variant a player typed.
 *
 * They write the whole skill as often as they write only the variant --
 * "Craft (Weapons and Armor)", "Craft: Weapons and Armor", "(Weapons and
 * Armor)" -- so the skill's own name and any wrapping parentheses come off and
 * only "Weapons and Armor" is stored. The display puts the rest back.
 */
export function cleanSkillVariant(name, spec) {
  let s = String(spec ?? '').trim();
  const prefixes = [String(name ?? '').trim(), skillVariantRoot(name)].filter(Boolean);
  // A couple of passes, because "(Craft (Weapons))" needs both steps twice.
  for (let pass = 0; pass < 3; pass += 1) {
    const before = s;
    s = unwrapParens(s);
    for (const p of prefixes) s = stripPrefix(s, p);
    if (s === before) break;
  }
  return s;
}

/**
 * The Perform category a stored value names, or null if it names none.
 *
 * The source sheets abbreviate a couple of them -- "String" for "String
 * instruments" -- so a value that unambiguously begins exactly one category
 * resolves to it. Anything vaguer is left as written rather than guessed at.
 */
export function performCategory(spec) {
  const s = String(spec ?? '').trim().toLowerCase();
  if (!s) return null;
  const exact = PERFORM_CATEGORIES.find(([c]) => c.toLowerCase() === s);
  if (exact) return exact[0];
  const begins = PERFORM_CATEGORIES.filter(([c]) => c.toLowerCase().startsWith(`${s} `));
  return begins.length === 1 ? begins[0][0] : null;
}

/** How a skill reads with its variant: "Craft (Weapons and Armor)". */
export function skillLabel(name, spec) {
  const base = String(name ?? '').trim();
  const variant = String(spec ?? '').trim();
  return variant ? `${base} (${variant})` : base;
}

/**
 * The typed bonuses on the Magic Spheres tab's Casting numbers panel, each a
 * number or a formula: field and label.
 */
export const MAGIC_BONUS_BOXES = [
  ['clBonus', 'CL bonus'], ['dcBonus', 'DC bonus'], ['msbBonus', 'MSB bonus'], ['msdBonus', 'MSD bonus'],
  ['bonusSP', 'Bonus SP'],
];

/** The casting tradition table's rows: 1 to 5 drawbacks. More read the fifth. */
export const TRADITION_ROWS = 5;

/** What one boon costs in general drawbacks. */
export const DRAWBACKS_PER_BOON = 2;

/**
 * The casting tradition table: what `drawbacks` general drawbacks grant at
 * `levels` levels in casting classes. Drawbacks not spent on a boon give this
 * many spell points; drawbacks spent on Expanded Essence Pool give this much
 * essence. Each reads its own row, and nothing is multiplied.
 *
 *   1: +1, +1 per 6 levels    2: +1, +1 per 3 levels    3: +1 per odd level
 *   4: +1, +1 per 1.5 levels (2, 3, 5, 6, ...)          5: +1 per level
 */
export function traditionBonus(drawbacks, levels) {
  const row = Math.min(TRADITION_ROWS, Math.max(0, Math.floor(Number(drawbacks) || 0)));
  const L = Math.max(0, Math.floor(Number(levels) || 0));
  switch (row) {
    case 5: return L;
    case 4: return 1 + Math.floor((2 * L) / 3);
    case 3: return Math.ceil(L / 2);
    case 2: return 1 + Math.floor(L / 3);
    case 1: return 1 + Math.floor(L / 6);
    default: return 0;
  }
}

/**
 * The levels of each spell pool.
 *
 * `perLevel` lists, for each character level, the sides that have a class
 * there: a Map (or entries) of side to 'casting' for a casting class, or to
 * 'other' for a class Advanced Magic Training lets count. Each side is one
 * spell pool, as the gestalt rules count them: a side's classes add their
 * levels into its pool, and each pool gets the tradition's spell points and
 * essence at its own levels. Without gestalt every class is on one side.
 * Pools come in side order (tracks, then sides named otherwise); a side with
 * no level in either has none.
 */
export function spellPools(perLevel) {
  const pools = new Map();
  for (const here of perLevel || []) {
    for (const [side, kind] of here instanceof Map ? here : Object.entries(here || {})) {
      if (kind !== 'casting' && kind !== 'other') continue;
      const pool = pools.get(side) || { casting: 0, other: 0 };
      pool[kind] += 1;
      pools.set(side, pool);
    }
  }
  const rank = (side) => (typeof side === 'number' ? 0 : 1);
  return [...pools.keys()]
    .sort((a, b) => rank(a) - rank(b) || (a < b ? -1 : a > b ? 1 : 0))
    .map((side) => pools.get(side));
}

/**
 * Total caster level, added up from the classes present at each character
 * level the way base attack bonus is. `perLevel` lists, for each level, the
 * classes there as `{ key, rate }` (1 for a High-Caster, 3/4 Mid, 1/2 Low).
 * Without gestalt, each class gives its rate times its levels, rounded down,
 * and the classes are added together, as the core rules say. With gestalt
 * the better class counts at each level and the sum is rounded down once,
 * as the gestalt rules use "the higher" caster level. `extra` adds levels to
 * a class (`{ key, rate, levels }`): a rule that makes it count as higher.
 */
export function casterLevelTotal(perLevel, { gestalt = false, extra = [] } = {}) {
  if (gestalt) {
    const sum = (perLevel || []).reduce((t, here) => t + Math.max(0, ...here.map((x) => x.rate)), 0);
    return Math.floor(sum + extra.reduce((t, x) => t + x.rate * x.levels, 0));
  }
  const byClass = new Map();
  const add = (key, rate, levels) => {
    const k = byClass.get(key) || { rate, levels: 0 };
    k.levels += levels;
    byClass.set(key, k);
  };
  for (const here of perLevel || []) for (const x of here) add(x.key, x.rate, 1);
  for (const x of extra) add(x.key, x.rate, x.levels);
  return [...byClass.values()].reduce((t, k) => t + Math.floor(k.rate * k.levels), 0);
}

/**
 * The levels each half of a tradition reads, for one spell pool.
 *
 * `castingLevels` are the pool's levels in casting classes; `otherLevels`
 * the levels in other classes that Advanced Magic Training lets count (0
 * without it). Spell points read both. Expanded Essence Pool reads half the
 * other levels (rounded down, minimum 1), or all of them with the mythic
 * feat (the campaign's ruling).
 */
export function traditionLevels({ castingLevels, otherLevels = 0, mythic = false }) {
  const casting = Math.max(0, Math.floor(Number(castingLevels) || 0));
  const other = Math.max(0, Math.floor(Number(otherLevels) || 0));
  return {
    sp: casting + other,
    essence: casting + (mythic ? other : other > 0 ? Math.max(1, Math.floor(other / 2)) : 0),
  };
}

/**
 * How a tradition's drawbacks are spent.
 *
 * `drawbacks` is the weighted count ("x2" counts two) and `boons` the boons
 * bought, at 2 drawbacks each. Of what is left, `essenceDrawbacks` (clamped to
 * 0-5 and to what is left) go to Expanded Essence Pool and the rest give spell
 * points, up to the fifth row; any more stay uninvested (`unused`).
 * `spLevels` and `essenceLevels` are one spell pool's levels or a list of
 * them, one per pool, and each pool gets its spell points and essence at its
 * own levels.
 */
export function traditionSpend({ drawbacks, boons = 0, essenceDrawbacks = 0, spLevels = 0, essenceLevels = 0 }) {
  const left = Math.max(0, (Number(drawbacks) || 0) - DRAWBACKS_PER_BOON * (Number(boons) || 0));
  const essence = Math.max(0, Math.min(TRADITION_ROWS, left, Math.floor(Number(essenceDrawbacks) || 0)));
  const sp = Math.min(TRADITION_ROWS, left - essence);
  return {
    left,
    essenceDrawbacks: essence,
    spDrawbacks: sp,
    unused: left - essence - sp,
    sp: [].concat(spLevels).reduce((total, levels) => total + traditionBonus(sp, levels), 0),
    essence: [].concat(essenceLevels).reduce((total, levels) => total + traditionBonus(essence, levels), 0),
  };
}

/** "Somatic Casting x2" (or "Somatic Casting 2") counts as two drawbacks. */
export function drawbackWeight(text) {
  const m = String(text || '').trim().match(/(?:[x×]\s*|\s)(\d+)$/i);
  return m ? Math.max(1, parseInt(m[1], 10)) : 1;
}

/** Standard trait categories; characters may add their own on top. */
export const TRAIT_CATEGORIES = ['Campaign', 'Combat', 'Cosmic', 'Equipment', 'Faith',
  'Family', 'Magic', 'Mount', 'Race', 'Regional', 'Religion', 'Social'];

/** The structured trait/drawback slots and how the sheet labels them. */
export const TRAIT_SLOTS = [
  { key: 'trait1', label: 'Trait 1', kind: 'trait', sheet: 'Trait 1' },
  { key: 'trait2', label: 'Trait 2', kind: 'trait', sheet: 'Trait 2' },
  { key: 'trait3', label: 'Trait 3', kind: 'trait', sheet: 'Trait 3' },
  { key: 'drawback1', label: 'Drawback 1', kind: 'drawback', sheet: 'Drawback 1', unlocks: 'trait4' },
  { key: 'trait4', label: 'Trait 4', kind: 'trait', sheet: 'Trait 4', requires: 'drawback1' },
  { key: 'drawback2', label: 'Drawback 2', kind: 'drawback', sheet: 'Drawback 2', unlocks: 'trait5' },
  { key: 'trait5', label: 'Trait 5', kind: 'trait', sheet: 'Trait 5', requires: 'drawback2' },
  { key: 'majorDrawback', label: 'Major Drawback', kind: 'drawback', sheet: 'Maj. DB', unlocks: 'drawbackFeat' },
  { key: 'drawbackFeat', label: 'Drawback Feat', kind: 'feat', sheet: 'DB Feat', requires: 'majorDrawback' },
];

/* ----- mythic ----- */

/** Character level -> mythic tier, from the campaign's Mythic tab table. */
export function tierAtLevel(level) {
  const L = Number(level) || 0;
  if (L >= 15) return Math.min(10, L - 10);   // 15→5 … 20→10
  if (L >= 14) return 4;
  if (L >= 12) return 3;
  if (L >= 10) return 2;
  if (L >= 8) return 1;
  return 0;
}

/**
 * Bonus hit points per tier by path.
 *
 * The first six are Mythic Adventures'; the rest are the campaign's own, read
 * off the workbook's `MythicPathLookup` table the same way `tierAtLevel` was
 * read off its Mythic tab. A path this table has no row for contributes
 * nothing until the player types a number into Bonus HP / tier.
 */
export const MYTHIC_PATH_HP = {
  Champion: 5, Guardian: 5, Marshal: 4, Trickster: 4, Archmage: 3, Hierophant: 3,
  Bound: 3, Genius: 3, Gifted: 4, 'Living Saint': 4, Mystic: 3, Overmind: 3,
  'Reluctant Hero': 4, Spheremaster: 4, Stranger: 4,
};

/**
 * The hit points one level's die gives under the campaign's rule for them:
 * the whole die at 1st level, always; after that the whole die (`max`, the
 * table's), its average rounded up (`average`: half the die and 1), or the
 * roll kept for that level (`rolled`) -- the average until one is kept.
 */
export function hitDieGain(die, level, mode = 'max', roll = null) {
  const hd = Math.max(0, Math.floor(Number(die) || 0));
  if (!hd || mode === 'max' || level <= 1) return hd;
  const average = Math.floor(hd / 2) + 1;
  if (mode !== 'rolled') return average;
  const r = Math.floor(Number(roll));
  return r >= 1 && r <= hd ? r : average;
}

/**
 * The maximum hit points the class table comes to.
 *
 * The workbook worked this out on Character Info and the sheet only kept the
 * answer, which is why hit points were the one number on the page that never
 * moved when the classes under them did. The parts, in the workbook's own
 * order:
 *
 *   - `perLevel`: the hit points each character level gave (see
 *     `hitDieGain`). Gestalt takes the best die among the classes present,
 *     which is what the Planner's "HP/ Level" column held, and the table
 *     takes it at maximum.
 *   - the favoured-class points, whole, not per level.
 *   - the hit-point ability's modifier at every level -- twice over on a
 *     sheet that names a second one.
 *   - Toughness, and any miscellany, per level and flat respectively.
 *   - the mythic path's bonus for each tier reached.
 *
 * Negative levels are deliberately not here: the Energy Drain condition
 * already takes five hit points off the maximum for each one, and a number
 * subtracted in both places is subtracted twice.
 */
export function hitPointBase({
  perLevel = [], level = 0, abilityMod = 0, fcb = 0, toughness = 0, misc = 0,
  mythicTier = 0, mythicHpPerTier = 0,
} = {}) {
  const levels = Math.max(0, Math.floor(Number(level) || 0));
  const dice = perLevel.slice(0, levels).reduce((n, hd) => n + (Number(hd) || 0), 0);
  return dice
    + (Number(fcb) || 0)
    + (Number(abilityMod) || 0) * levels
    + (Number(toughness) || 0) * levels
    + (Number(misc) || 0)
    + (Number(mythicTier) || 0) * (Number(mythicHpPerTier) || 0);
}

/** Mythic ability-score picks: +2 at every even tier, assignable like ABP. */
export const MYTHIC_STAT_TIERS = [2, 4, 6, 8, 10];
export const MYTHIC_STAT_BONUS = 2;

/**
 * The mythic ladder: ten tiers, each granting one thing. Odd tiers grant a
 * mythic feat, even tiers a path power and the +2 ability increase -- which is
 * why the sheet's column reads Feat 1, RP Power 1, Feat 2, RP Power 2 and so
 * on, one row per tier in order.
 */
export const MYTHIC_TIERS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

/** What a tier hands over, as the sheet labels it. */
export function mythicTierGrant(tier) {
  const n = Math.ceil(tier / 2);
  return tier % 2 ? `Feat ${n}` : `RP Power ${n}`;
}

/**
 * The tier an effect reads: the character's tier, plus 2 with Mythic Paragon,
 * which raises the tier for every ability, feat and spell that depends on
 * it. What the character has reached -- the ladder rows, the picks, the
 * feat slots -- still goes by `identity.mythicTier`.
 */
export const effectiveMythicTier = (c) => {
  const tier = Number(c?.identity?.mythicTier) || 0;
  return tier >= 1 && c?.mythic?.paragon ? tier + 2 : tier;
};

/** Mythic power: uses a day at a tier, 0 for a character with no tier. */
export const mythicPowerUses = (tier) => (tier >= 1 ? 3 + 2 * tier : 0);

/** The surge die at a tier: d6, d8 from the 4th, d10 from the 7th, d12 at the 10th. */
export const surgeDie = (tier) => (tier >= 10 ? 12 : tier >= 7 ? 10 : tier >= 4 ? 8 : tier >= 1 ? 6 : 0);

/**
 * Where death is: negative Constitution, or negative twice it for a mythic
 * character (Hard to Kill, from the 1st tier), plus whatever the threshold
 * bonus buys past that.
 */
export const deathThreshold = (conScore, deathBonus = 0, tier = 0) => -(
  (Number(conScore) || 0) * (tier >= 1 ? 2 : 1) + (Number(deathBonus) || 0)
);

/**
 * The base mythic abilities, by name: what every mythic character has at a
 * tier besides its path abilities and the sheet's own feat and power rows.
 * Each is summarised in a sentence or two; `value` says what the tier makes
 * of it where there is a number. MYTHIC_TIER_GRANTS lists which arrive, or
 * improve, at each tier.
 */
export const MYTHIC_BASE_ABILITIES = {
  'Hard to Kill': {
    text: 'Below 0 hit points you stabilise on your own. Death comes at negative twice your Constitution score, not once. Counted into the death threshold.',
  },
  'Mythic Power': {
    text: 'Uses a day: 3 + 2 × tier. The Mythic Power tracker is this pool.',
    value: (t) => `${mythicPowerUses(t)}/day`,
  },
  Surge: {
    text: 'Spend one use right after a d20 roll to add the surge die to it. The die is d6, then d8 at tier 4, d10 at 7 and d12 at 10.',
    value: (t) => `1d${surgeDie(t)}`,
  },
  'Mythic Feat': {
    text: 'A bonus feat, mythic or not, that you qualify for. One at tier 1 and one at every odd tier after it. The Mythic Feats rows below are these.',
  },
  'Amazing Initiative': {
    text: 'A bonus on initiative equal to your tier, counted into Initiative. Also, as a free action on your turn, spend one use for an extra standard action that turn. Not for casting a spell, and once a round at most.',
    value: (t) => `+${t} initiative`,
  },
  'Ability Score': {
    text: '+2 to one ability score at every even tier. Picked on the path abilities rows below or on the Stats tab.',
  },
  Recuperation: {
    text: 'Full hit points after 8 hours of rest. Or spend one use and rest an hour to regain half your full hit points and the day\'s class features. Mythic power and mythic daily abilities do not refresh that way.',
  },
  'Mythic Saving Throws': {
    text: 'A save you pass against a spell or ability from a non-mythic source has no effect on you at all. A failed save against a mythic source works as normal.',
  },
  'Force of Will': {
    text: 'As an immediate action, spend one use to reroll a d20 you just rolled, or to make a non-mythic creature reroll one, after the result is known. The second roll stands.',
  },
  Unstoppable: {
    text: 'Spend one use as a free action to end one condition on you: bleed, blind, confused, cowering, dazed, dazzled, deafened, entangled, exhausted, fascinated, fatigued, frightened, nauseated, panicked, paralyzed, shaken, sickened, staggered or stunned. Usable at the start of your turn even when the condition would stop you acting.',
  },
  Immortal: {
    text: 'Killed, you return to life 24 hours later, not rested. This does not apply to a coup de grace or critical hit from a mythic creature, or from a weapon that bypasses epic damage reduction. At tier 10 only a coup de grace or critical hit with an artifact kills you.',
  },
  'Legendary Hero': {
    text: 'Mythic power comes back one use an hour, on top of refreshing each day.',
  },
};

/** The base abilities each tier brings, or improves, in the order the rules list them. */
export const MYTHIC_TIER_GRANTS = {
  1: ['Hard to Kill', 'Mythic Feat', 'Mythic Power', 'Surge'],
  2: ['Amazing Initiative', 'Ability Score'],
  3: ['Mythic Feat', 'Recuperation'],
  4: ['Ability Score', 'Surge'],
  5: ['Mythic Feat', 'Mythic Saving Throws'],
  6: ['Ability Score'],
  7: ['Force of Will', 'Mythic Feat', 'Surge'],
  8: ['Ability Score', 'Unstoppable'],
  9: ['Immortal', 'Mythic Feat'],
  10: ['Ability Score', 'Legendary Hero', 'Surge'],
};

/** The character level a tier is reached at -- the inverse of tierAtLevel. */
export const MYTHIC_TIER_LEVEL = (() => {
  const out = {};
  for (let level = 1; level <= MAX_LEVEL; level += 1) {
    const t = tierAtLevel(level);
    if (t && out[t] === undefined) out[t] = level;
  }
  return out;
})();

/**
 * The trials the core rules ask to reach `tier` from the one below: half the
 * tier, rounded up (2nd 1, 3rd 2, 4th 2, 5th 3 … 10th 5), carried on past
 * 10th the same way. The 1st tier is gained at ascension and takes none.
 */
export function coreTrialsForTier(tier) {
  const t = Math.floor(Number(tier) || 0);
  return t <= 1 ? 0 : Math.ceil(t / 2);
}

export const MYTHIC_TRADITION_SLOTS = [
  { key: 'drawback1', label: 'Drawback 1', kind: 'drawback', mandatory: true, unlocks: 'boon1' },
  { key: 'drawback2', label: 'Drawback 2', kind: 'drawback', unlocks: 'boon2' },
  { key: 'drawback3', label: 'Drawback 3', kind: 'drawback', unlocks: 'boon3' },
  { key: 'quality', label: 'Quality', kind: 'quality' },
  { key: 'boon1', label: 'Boon 1', kind: 'boon', requires: 'drawback1' },
  { key: 'boon2', label: 'Boon 2', kind: 'boon', requires: 'drawback2' },
  { key: 'boon3', label: 'Boon 3', kind: 'boon', requires: 'drawback3' },
];

/* ------------------------------------------------------------------ *
 * Typed save and AC bonuses
 *
 * The sheet's Stats tab breaks both down by bonus type -- one column per type,
 * a Total beside them -- and that breakdown is the only place a flat save or AC
 * bonus is written. The columns below are those columns, in the sheet's order.
 *
 * `sheet` closes each row: whatever the source total held beyond the parts the
 * export could show. It is an ordinary editable field like the rest, and on a
 * character built here it simply stays 0.
 * ------------------------------------------------------------------ */

/** Saves, from `Stats!C11:Q11`. */
/**
 * Every bonus type the sheet knows, said once: what it is called, its short
 * label (a column header, a gear row's picker), whether it stacks with
 * itself, and -- `ac` -- what it does not reach on the AC row. The save and
 * AC rows, the gear picker, a gear bonus's token and the stacking rule are
 * all read off this.
 *
 * `touch: false` marks the armour-side types a touch attack ignores -- what
 * the sheet's own "AC No Nat" row leaves out -- and `flatFooted: false` marks
 * dodge, which you lose when caught unaware. `cmd: false` marks a type whose
 * *bonus* does not reach Combat Maneuver Defence. The rule names the ones
 * that do, and it is a closed list: "A creature can also add any
 * circumstance, deflection, dodge, insight, luck, morale, profane, and sacred
 * bonuses to AC to its CMD." A *penalty* reaches CMD whatever its type: "Any
 * penalties to a creature's AC also apply to its CMD" -- see cmdBonusTotal.
 *
 * `scores: false` marks a type that is never a bonus to an ability score:
 * the Stats tab does not offer it as a column of the ability tables.
 */
export const BONUS_TYPES = {
  alchemical: { name: 'Alchemical', short: 'Alch' },
  armor: { name: 'Armor', short: 'Arm', scores: false },
  circumstance: { name: 'Circumstance', short: 'Circ', stacks: true },
  competence: { name: 'Competence', short: 'Comp' },
  deflection: { name: 'Deflection', short: 'Defl', scores: false },
  dodge: { name: 'Dodge', short: 'Ddg', stacks: true, scores: false, ac: { flatFooted: false } },
  enhancement: { name: 'Enhancement', short: 'Enh', ac: { touch: false, cmd: false } },
  inherent: { name: 'Inherent', short: 'Inh' },
  insight: { name: 'Insight', short: 'Ins' },
  luck: { name: 'Luck', short: 'Luck' },
  morale: { name: 'Morale', short: 'Mor' },
  natural: { name: 'Natural Armor', short: 'Nat', scores: false, ac: { touch: false, cmd: false } },
  profane: { name: 'Profane', short: 'Prof' },
  racial: { name: 'Racial', short: 'Rac' },
  resistance: { name: 'Resistance', short: 'Res', scores: false },
  sacred: { name: 'Sacred', short: 'Sacr' },
  shield: { name: 'Shield', short: 'Shld', scores: false },
  // Not the modifier for being Large -- that is already in the formula, the
  // other way round, as the special size modifier. This is a size-typed bonus.
  size: { name: 'Size', short: 'Size', ac: { cmd: false } },
  trait: { name: 'Trait', short: 'Trt' },
  untyped: { name: 'Untyped', short: 'Unt', stacks: true, ac: { cmd: false } },
};

/**
 * Which armour classes a bonus of a type reaches, as a bonus sent by a
 * formula: BONUS_TYPES' own flags, and armor and shield bonuses, which a
 * touch attack ignores and CMD never counts. `natural_armor` is the old
 * spelling of `natural`.
 */
const ARMOR_SIDE = { touch: false, cmd: false };
export function acReachOf(type) {
  const key = String(type || '').toLowerCase().replace(/^temp\./, '').replace(/^natural_armor$/, 'natural');
  if (key === 'armor' || key === 'shield' || key === 'enhancednatural') return ARMOR_SIDE;
  return BONUS_TYPES[key]?.ac || {};
}

/**
 * The AC bonus types CMD counts as well. The rule names them, and it is a
 * closed list (see BONUS_TYPES): a bonus of one of these sent to "all armour
 * classes" reaches CMD too, as a ring of protection's does.
 */
const CMD_AC_TYPES = new Set(['circumstance', 'deflection', 'dodge', 'insight', 'luck', 'morale', 'profane', 'sacred']);
export const acTypeReachesCmd = (type) => CMD_AC_TYPES.has(String(type || '').toLowerCase().replace(/^temp./, ''));

/**
 * The AC bonus types a formula can aim at by name: `{ac.natural += 2}` is a
 * natural armor bonus on every armour class that counts one. Untyped is plain
 * `ac`. An enhancement bonus to natural armor (an amulet of natural armor)
 * is `ac.enhancedNatural`, or `{ac.natural += 1 as enhancement}`.
 */
export const AC_PART_TYPES = ['armor', 'shield', 'natural', 'enhancedNatural', 'deflection', 'dodge', 'circumstance',
  'insight', 'luck', 'morale', 'sacred', 'profane', 'size'];

/** The armour classes `ac.<type>` reaches: AC, touch, flat-footed and CMD, less the ones the type does not. */
export function acPartReach(type) {
  const reach = acReachOf(type);
  return [['ac.total', null], ['ac.touch', 'touch'], ['ac.flatFooted', 'flatFooted'], ['ac.cmd', 'cmd']]
    .filter(([, flag]) => !flag || reach[flag] !== false).map(([name]) => name);
}

/**
 * The columns of a save or AC row that are not a bonus type of their own:
 * Automatic Bonus Progression's half of each capped pair (ABP_DEFENCE_GROUPS),
 * and the template's and the imported sheet's remainders.
 */
const ROW_COLUMNS = {
  abpResistance: { name: 'ABP resistance', short: 'ABP' },
  abpDeflection: { name: 'ABP deflection', short: 'ABP' },
  abpNatural: { name: 'ABP natural armor', short: 'ABP', ac: { touch: false, cmd: false } },
  enhancedNatural: { name: 'Enhancement to natural armor', short: 'ENat', ac: { touch: false, cmd: false } },
  template: { name: 'Template', short: 'Tmpl', ac: { cmd: false } },
  sheet: { name: 'Sheet', short: 'Sht', ac: { cmd: false } },
};

/** A row's columns as `[key, label, flags]`, in the order given; flags only on the AC row. */
const bonusRow = (keys, row) => keys.map((key) => {
  const t = BONUS_TYPES[key] || ROW_COLUMNS[key];
  const flags = row === 'ac' ? t.ac : null;
  return flags ? [key, t.short, flags] : [key, t.short];
});

/** What a column is called in full: the hover on its short header, a breakdown line, an audit row. */
export const bonusColumnName = (key) => BONUS_TYPES[key]?.name || ROW_COLUMNS[key]?.name || key;

/**
 * A bonus type's key from its name as a gear row or a pack writes it --
 * "Natural Armor" is `natural` -- or the name slugged, for one the table
 * does not know.
 */
export function bonusTypeKey(name) {
  const s = String(name ?? '').trim();
  if (!s) return '';
  const lower = s.toLowerCase();
  const known = Object.entries(BONUS_TYPES).find(([key, t]) => key === lower || t.name.toLowerCase() === lower);
  return known ? known[0] : lower.replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
}

export const SAVE_BONUS_TYPES = bonusRow([
  'abpResistance', 'resistance', 'template', 'alchemical', 'circumstance', 'competence', 'enhancement',
  'insight', 'luck', 'trait', 'morale', 'profane', 'racial', 'sacred', 'untyped', 'sheet',
], 'save');

/** AC, from `Stats!C16:R16`; what each type reaches is BONUS_TYPES' `ac`. */
export const AC_BONUS_TYPES = bonusRow([
  'abpDeflection', 'deflection', 'abpNatural', 'enhancedNatural', 'natural', 'enhancement', 'dodge',
  'circumstance', 'insight', 'luck', 'morale', 'sacred', 'profane', 'untyped', 'size', 'template', 'sheet',
], 'ac');

/** The two defence tables a player can add bonus type columns to on the Stats tab. */
export const DEFENCE_COLUMN_TABLES = ['saves', 'ac'];

/** Always-shown columns on the Save and AC bonus tables (ABP columns hide when ABP is off). */
export const SAVE_CORE_COLUMNS = ['abpResistance', 'resistance', 'insight', 'luck', 'trait', 'racial'];
export const AC_CORE_COLUMNS = [
  'abpDeflection', 'deflection', 'abpNatural', 'enhancedNatural', 'natural', 'enhancement', 'dodge', 'insight', 'luck',
];

const SAVE_KNOWN_KEYS = new Set(SAVE_BONUS_TYPES.map(([k]) => k));
const AC_KNOWN_KEYS = new Set(AC_BONUS_TYPES.map(([k]) => k));
const SAVE_CORE_SET = new Set([...SAVE_CORE_COLUMNS, 'sheet']);
const AC_CORE_SET = new Set([...AC_CORE_COLUMNS, 'sheet']);

/** The bonus-type columns added to the Save or AC table, as saved (empty list when none). */
export function defenceColumns(data, table) {
  const list = data?.defenceColumns?.[table];
  return Array.isArray(list) ? list : [];
}

/**
 * The built-in column key a defence column names, or '' when it is a custom
 * bonus type. Core/ABP/sheet keys return their key too so callers can avoid
 * duplicating an always-shown column.
 */
export function defenceColumnKey(table, colOrType) {
  const raw = typeof colOrType === 'string' ? colOrType : colOrType?.type;
  const key = bonusTypeKey(raw);
  if (!key) return '';
  const known = table === 'ac' ? AC_KNOWN_KEYS : SAVE_KNOWN_KEYS;
  return known.has(key) ? key : '';
}

/** Whether a built-in column key is always shown (core or reconciling Sheet) and cannot be removed. */
export const isCoreDefenceColumn = (table, key) => (table === 'ac' ? AC_CORE_SET : SAVE_CORE_SET).has(key);

/**
 * Whether a save or AC bonus cell holds something: a number other than 0, or
 * any formula text (even one that currently resolves to 0). Blank and 0 are
 * what an empty or cleared cell holds.
 */
export function holdsBonusValue(v) {
  if (typeof v === 'string') {
    const s = v.trim();
    return s !== '' && Number(s) !== 0;
  }
  if (v === null || v === undefined) return false;
  const n = Number(v);
  return !Number.isNaN(n) && n !== 0;
}

/**
 * The bonus types offered by "+ Bonus type" on the Save or AC table: every
 * built-in bonus type on that table, minus core columns and any already shown.
 * As `[key, name, short]`, in BONUS_TYPES' order.
 */
export function defenceColumnChoices(table, taken = []) {
  const known = table === 'ac' ? AC_KNOWN_KEYS : SAVE_KNOWN_KEYS;
  const core = table === 'ac' ? AC_CORE_SET : SAVE_CORE_SET;
  const have = new Set(taken.map((k) => bonusTypeKey(k)));
  return Object.entries(BONUS_TYPES)
    .filter(([key]) => known.has(key) && !core.has(key) && !have.has(key))
    .map(([key, t]) => [key, t.name, t.short]);
}

/** Custom (non-built-in) columns on a Save or AC table, with their index in `defenceColumns[table]`. */
export function customDefenceColumns(data, table) {
  const out = [];
  defenceColumns(data, table).forEach((col, index) => {
    if (!col || typeof col !== 'object') return;
    if (defenceColumnKey(table, col)) return;
    const name = abilityColumnName(col);
    const key = bonusTypeKey(col.type);
    out.push({ col, index, key, name });
  });
  return out;
}

/**
 * Recipe parts from custom (non-built-in) columns on the Save or AC table.
 * Non-stacking custom types of the same name take only their highest positive
 * bonus; penalties always stack. On CMD, positive custom AC bonuses do not
 * apply (CMD's AC bonus list is closed), while penalties do.
 */
export function customDefenceParts(data, table, rowKey, { cmdOnlyPenalties = false } = {}) {
  const custom = customDefenceColumns(data, table);
  if (!custom.length) return [];
  const entries = custom.map(({ col, index, key, name }) => ({
    index,
    type: key,
    name,
    value: Number(col.resolved?.[rowKey]) || 0,
  }));
  if (cmdOnlyPenalties) {
    return entries
      .filter((e) => e.value < 0)
      .map((e) => recipePart(`${e.name} penalty`, e.value, 'a penalty to AC applies to CMD whatever type it is', `defenceCell:ac:${e.index}:value`));
  }
  const bestByType = new Map();
  for (const e of entries) {
    if (e.value <= 0 || !e.type || stacksWithItself(e.type)) continue;
    const prev = bestByType.get(e.type);
    if (!prev || e.value > prev.value) bestByType.set(e.type, e);
  }
  const out = [];
  for (const e of entries) {
    if (!e.value) continue;
    if (e.value > 0 && e.type && !stacksWithItself(e.type) && bestByType.get(e.type) !== e) continue;
    out.push(recipePart(e.name, e.value, '', `defenceCell:${table}:${e.index}:${rowKey}`));
  }
  return out;
}

/**
 * Automatic Bonus Progression's defence ladder, from the workbook's `dataSheet`
 * ABP column: the resistance, deflection and toughening (natural armour)
 * bonuses a character has at a level. `[level, resistance, deflection, natural]`
 * where each row is the level a step is gained; the value holds until the next.
 */
export const ABP_DEFENCE_LADDER = [
  [3, 1, 0, 0],
  [5, 1, 1, 0],
  [8, 2, 1, 1],
  [10, 3, 2, 1],
  [13, 4, 2, 2],
  [14, 5, 2, 2],
  [16, 5, 3, 3],
  [17, 5, 4, 4],
  [18, 5, 5, 5],
];

/** The three ABP defence bonuses at a level. */
export function abpDefence(level) {
  const l = Number(level) || 0;
  let row = [0, 0, 0, 0];
  for (const step of ABP_DEFENCE_LADDER) {
    if (step[0] <= l) row = step;
  }
  return { abpResistance: row[1], abpDeflection: row[2], abpNatural: row[3] };
}

/*
 * Core ABP (Pathfinder Unchained), where it differs from the table's: the
 * defence ladder and the prowess steps to 18th are the same, but core also
 * attunes armour and weapons, stops prowess at 18th, and hands out
 * legendary gifts at 19th and 20th instead.
 */

/** The levels each prowess track gains a +2 at under core ABP. */
export const CORE_PROWESS_LEVELS = {
  mental: [6, 11, 13, 15, 17, 18],
  physical: [7, 12, 13, 16, 17, 18],
};

/**
 * Armour and weapon attunement, `[level, one, two]`: the enhancement bonus
 * on a single attuned item, and the pair it may be split into across two
 * (null before 8th, where it cannot). Each holds until the next row.
 */
const ABP_ATTUNEMENT_LADDER = [
  [4, 1, null], [8, 1, [1, 1]], [9, 2, [1, 1]], [14, 3, [2, 2]], [15, 4, [3, 3]], [17, 5, [4, 3]],
];

/** Core ABP's attunement at a level: `{ one, two }` (0 and null before 4th). */
export function abpAttunement(level) {
  const l = Number(level) || 0;
  let row = [0, 0, null];
  for (const step of ABP_ATTUNEMENT_LADDER) {
    if (step[0] <= l) row = step;
  }
  return { one: row[1], two: row[2] };
}

/**
 * The bonus each attuned item gets, in the order they were ticked: the whole
 * of it on one item, the split pair across two once the level allows, and
 * nothing for a third (or for a second before 8th).
 */
export function attunedBonuses(level, count) {
  const { one, two } = abpAttunement(level);
  if (count >= 2 && two) return [...two, ...Array(count - 2).fill(0)];
  return Array.from({ length: count }, (_, i) => (i ? 0 : one));
}

/** Core ABP's legendary gifts: how many a level brings. */
export const LEGENDARY_GIFTS = { 19: 3, 20: 5 };

/**
 * ABP and its typed counterpart are one bonus, not two: resistance from the
 * progression and a cloak of resistance are both *resistance*, deflection and
 * a ring of protection both *deflection*, toughening and an amulet of natural
 * armour both *enhancement to natural armour*. Each pair sums to at most the
 * cap -- unless the typed side is past the cap on its own, in which case it
 * simply stands, the way a +6 item would.
 */
export const ABP_DEFENCE_CAP = 5;
export const ABP_DEFENCE_GROUPS = [
  ['abpResistance', 'resistance'],
  ['abpDeflection', 'deflection'],
  ['abpNatural', 'enhancedNatural'],
];

/**
 * The bonus types that stack with themselves: untyped, dodge and
 * circumstance. Every other type counts once, at its best. "as temp" alone
 * is untyped (see parseType in inline.js); "as temp.dodge" is a dodge bonus.
 * The forwarded-bonus resolver reads this, and so do the typed columns a
 * forwarded bonus settles against (columnTypes).
 */
export const STACKING_TYPES = new Set(['', ...Object.keys(BONUS_TYPES).filter((k) => BONUS_TYPES[k].stacks)]);
export const baseType = (type) => String(type || '').toLowerCase().replace(/^temp(\.|$)/, '');
export const stacksWithItself = (type) => STACKING_TYPES.has(baseType(type));

/**
 * The columns of a save or AC row that are not a bonus type of their own:
 * the template's and the imported sheet's remainders, and ABP's enhancement
 * to natural armour, which is the ABP half of its pair.
 */
const NOT_A_BONUS_TYPE = new Set(['template', 'sheet', 'enhancedNatural']);

/**
 * A bonus row's columns by the bonus type each holds, as `{type: [columns]}`:
 * every column that is a type and does not stack (a forwarded bonus of that
 * type counts only for what it adds past the column), an ABP pair as both
 * its columns. Worked out from the row's own list, so a column added there
 * is settled against with no second list to remember.
 */
export function columnTypes(types) {
  const abpOf = new Map(ABP_DEFENCE_GROUPS.map(([abp, typed]) => [typed, abp]));
  const isAbp = new Set(ABP_DEFENCE_GROUPS.map(([abp]) => abp));
  const out = {};
  for (const [key] of types) {
    if (isAbp.has(key) || NOT_A_BONUS_TYPE.has(key) || stacksWithItself(key)) continue;
    out[key] = abpOf.has(key) ? [abpOf.get(key), key] : [key];
  }
  return out;
}

/**
 * Automatic Bonus Progression's bonus and an item's of the same kind, capped
 * together: the pair sums to at most `cap`, unless the item is past the cap
 * on its own, in which case it simply stands. The defence pairs use
 * ABP_DEFENCE_CAP, an ability score's enhancement ENHANCEMENT_CAP.
 */
export function abpPairTotal(abp, typed, cap) {
  const a = Number(abp) || 0;
  const t = Number(typed) || 0;
  return t > cap ? t : Math.min(cap, a + t);
}

/** One ABP-plus-typed defence pair, capped as above. */
export function abpGroupTotal(abp, typed) {
  return abpPairTotal(abp, typed, ABP_DEFENCE_CAP);
}

/**
 * An ABP pair as a destination holds it, for a bonus of its type to settle
 * against (typedColumns): ABP's half, the typed half and their shared cap.
 */
export function abpPair(abp, typed, cap) {
  return { abp: Number(abp) || 0, typed: Number(typed) || 0, cap };
}

export const isAbpPair = (have) => !!have && typeof have === 'object';

/** How much of a type a destination already counts: a number, or an ABP pair's total. */
export function typedThere(have) {
  return isAbpPair(have) ? abpPairTotal(have.abp, Math.max(0, have.typed), have.cap) : Math.max(0, Number(have) || 0);
}

/**
 * What a bonus adds where `have` of its type is already counted: the part
 * past it. Where `have` is an ABP pair, the bonus joins the typed half, so a
 * cloak of resistance or a Resistance spell stacks with ABP up to the cap
 * instead of competing with it. The one rule for forwarded bonuses
 * (stackAt in inline.js) and typed buffs (buff-stacking.js).
 */
export function typedGain(value, have) {
  const v = Number(value) || 0;
  if (v <= 0) return 0;
  if (!isAbpPair(have)) return Math.max(0, v - typedThere(have));
  const typed = Math.max(0, have.typed);
  return abpPairTotal(have.abp, Math.max(typed, v), have.cap) - abpPairTotal(have.abp, typed, have.cap);
}

/**
 * Why an ABP pair took less of a bonus than it gives, as a clause, or ''
 * when the typed half alone already covers it (or `have` is not a pair).
 */
export function abpPairReason(value, have, name) {
  if (!isAbpPair(have)) return '';
  const v = Number(value) || 0;
  if (have.typed >= v) return '';
  if (v > have.cap) return `${name} above +${have.cap} counts on its own, without ABP`;
  if (have.abp + v > have.cap) return `ABP and ${name} stack up to +${have.cap}`;
  return '';
}

/**
 * Stack a list of typed bonuses, `[{ value, type }]`, at one place, as the
 * rulebook has it. Penalties all count, whatever their type. Untyped, dodge
 * and circumstance bonuses all count. Any other type counts once, at its
 * best, and only for what it adds past the place's own column of that type
 * (`columns`, `{type: number or ABP pair}`; see typedGain). A `temp.` type
 * reads the column of its own name first, then the bare type's.
 *
 * Returns the `total`, the entries that `counts`, and `overlaps`: per entry,
 * how much of it a column already covered. The one rule for forwarded
 * bonuses (resolveContributions in inline.js) and the ability score columns
 * a player adds on the Stats tab (resolveAbility).
 */
export function stackAt(list, columns) {
  let total = 0;
  const best = new Map();      // type -> the entry holding the largest bonus
  const counts = new Set();
  const overlaps = new Map();
  for (const e of list) {
    if (e.value < 0 || stacksWithItself(e.type)) { total += e.value; counts.add(e); continue; }
    const held = best.get(e.type);
    // First one wins a tie, so the order a rule was written in decides which
    // of two identical bonuses is shown as the one in force -- arbitrary
    // either way, but stable, and it never changes under a later edit.
    if (!held || e.value > held.value) best.set(e.type, e);
  }
  for (const e of best.values()) {
    // A column that is an ABP pair takes the bonus into its typed half, up to
    // the pair's cap (typedGain); `pair` goes with the overlap for the words.
    const have = columns?.[e.type] ?? columns?.[baseType(e.type)];
    const adds = typedGain(e.value, have);
    const overlap = e.value - adds;
    if (overlap) {
      overlaps.set(e, { overlap, column: typedThere(have), ...(isAbpPair(have) ? { pair: have } : {}) });
    }
    if (adds <= 0) continue;
    total += adds;
    counts.add(e);
  }
  return { total, counts, overlaps };
}

/**
 * Sum a resolved bonus block, optionally only the types a defence keeps. The
 * ABP pairs are summed as pairs, so a typed resistance bonus on top of the
 * progression's stops at the cap rather than stacking past it.
 */
export function bonusTotal(resolved, types, filter = null) {
  const keys = new Set(types.map(([key]) => key));
  const paired = new Map();
  for (const [abp, typed] of ABP_DEFENCE_GROUPS) {
    if (keys.has(abp) && keys.has(typed)) paired.set(typed, abp);
  }
  return types.reduce((t, [key, , flags]) => {
    if (filter && flags && flags[filter] === false) return t;
    if (paired.has(key)) return t;   // counted with its ABP partner below
    const typed = [...paired].find(([, abp]) => abp === key)?.[0];
    if (typed) return t + abpGroupTotal(resolved?.[key], resolved?.[typed]);
    return t + (Number(resolved?.[key]) || 0);
  }, 0);
}

/**
 * What the AC bonus block contributes to Combat Maneuver Defence.
 *
 * Two rules, and the sheet was following neither: CMD takes the eight listed
 * bonus types (deflection, dodge, circumstance, insight, luck, morale, sacred,
 * profane -- and ABP's deflection, which is one of them), and it takes *every*
 * penalty, whatever column it was typed in, because "any penalties to a
 * creature's AC also apply to its CMD".
 *
 * So a column marked `cmd: false` still hands over its negative half. That is
 * the half that matters most in play: a −4 the sheet showed on AC and quietly
 * left off CMD is a maneuver that lands or does not.
 *
 * `miscAC` is added by the caller on the same terms -- it is armour-side, so
 * only a penalty in it carries -- because it is a field of its own rather
 * than a column of this block.
 */
export function cmdBonusTotal(resolved, types = AC_BONUS_TYPES) {
  let total = bonusTotal(resolved, types, 'cmd');
  for (const [key, , flags] of types) {
    if (flags?.cmd !== false) continue;
    total += Math.min(0, Number(resolved?.[key]) || 0);
  }
  return total;
}

/**
 * Flat-footed CMD: the CMD less what a flat-footed creature loses -- its
 * Dexterity bonus and its dodge bonuses (the AC columns flat-footed AC drops),
 * but never a penalty. Uncanny dodge keeps both.
 *
 * Worked out from the finished CMD rather than reconciled on its own, so it
 * carries whatever the CMD carries: the workbook's adjustment, a forwarded
 * bonus. The saved figure was never worked out, and on a blank sheet it
 * stayed at 10 whatever the character's CMD became.
 *
 * `extra` is what a workbook took off beyond that, measured once on load
 * (see reconcile): a dodge bonus it kept inside the CMD's adjustment, where
 * the sheet cannot see it to drop it.
 */
export function flatFootedLoss(c, types = AC_BONUS_TYPES) {
  const d = c.defenses;
  if (d.uncannyDodge) return 0;
  let lost = Math.max(0, Number(c.abilities.dex?.totalMod) || 0);
  for (const [key, , flags] of types) {
    if (flags?.flatFooted === false && flags?.cmd !== false) {
      lost += Math.max(0, Number(d.acBonusesResolved?.[key]) || 0);
    }
  }
  return lost;
}

export function flatFootedCmd(c, extra = 0) {
  return (Number(c.defenses.cmd) || 0) - flatFootedLoss(c) - (Number(extra) || 0);
}

/* ----- gestalt class progressions ----- */

/**
 * Base save progression: good saves give +2 at the class's first level and
 * +1/2 per level; poor saves +1/3 per level. Gestalt characters take the best
 * progression among the classes present at each level.
 *
 * Counted in sixths, so that six poor levels come to exactly 2. Adding 1/3 in
 * floating point made them 1.999..., which floored to 1: a poor save was one
 * short at 6th, 15th and 18th level.
 */
export function gestaltSaveBase(perLevelGood, anyGood) {
  const sixths = perLevelGood.reduce((t, good) => t + (good == null ? 0 : (good ? 3 : 2)), 0);
  return (anyGood ? 2 : 0) + Math.floor(sixths / 6);
}

/**
 * One save's base over `level` levels of a single progression: 2 + half the
 * levels when good, a third when poor -- the same whole-sixths count as
 * gestaltSaveBase, of which it is the one-progression case. A conjured
 * companion's Hit Dice and a pasted monster's read it.
 */
export function saveBase(level, good) {
  const n = Math.max(0, Math.floor(Number(level) || 0));
  return gestaltSaveBase(Array.from({ length: n }, () => !!good), !!good && n >= 1);
}

/* ----- feature-column level rules ----- */

/**
 * A progression feature column may carry a rule saying which levels it grants
 * on, so a Kheshig's veil column lights up at class levels 2/6/10/14/18 and
 * the rows between stay locked, rather than every column offering a slot at
 * every level.
 *
 * A rule is a comma-separated list of terms unioned left to right, which is
 * what lets a generated pattern be extended afterwards -- "2, +4, 3" is the
 * Kheshig schedule plus a one-off veil at 3:
 *
 *   all              every level -- also what no rule at all means
 *   odd | even       odd or even levels
 *   N                that level
 *   A-B              an inclusive range
 *   +N               every Nth level onwards, starting from the term before it
 *   -TERM            subtract a term rather than adding it ("odd, -13")
 *
 * Terms count the CLASS's own levels, because "every 4 levels thereafter" is
 * a statement about the class and not about the character carrying it; the
 * two differ the moment a gestalt track has a gap. A leading "char:" switches
 * the whole rule to character levels.
 *
 * Anything that is not a list of terms goes to the formula evaluator with
 * classLevel / charLevel / level in scope, so the shapes this syntax does not
 * cover stay sayable: "classLevel % 3 == 1".
 */
const BASIS_PREFIX = /^(char|character|class)\s*:\s*/i;
const RANGE_TERM = /^(\d+)\s*(?:to|\.\.|[-–—])\s*(\d+)$/;

function parseRuleTerm(text) {
  const t = text.trim().toLowerCase();
  if (!t) return null;
  if (t === 'all' || t === 'every' || t === '*') return { kind: 'all' };
  if (t === 'odd') return { kind: 'parity', remainder: 1 };
  if (t === 'even') return { kind: 'parity', remainder: 0 };
  if (/^\+\d+$/.test(t)) {
    const step = Number(t.slice(1));
    return step > 0 ? { kind: 'step', step } : null;
  }
  const range = RANGE_TERM.exec(t);
  if (range) {
    const [a, b] = [Number(range[1]), Number(range[2])];
    return { kind: 'range', from: Math.min(a, b), to: Math.max(a, b) };
  }
  if (/^\d+$/.test(t)) return { kind: 'level', level: Number(t) };
  return null;
}

/**
 * Parse rule text into {kind, basis, terms|expr, error}. Never throws: a rule
 * that parses as neither a pattern nor a formula comes back as kind 'error'
 * and grants every level, so a typo locks nothing away.
 */
export function parseLevelRule(source) {
  const raw = String(source ?? '').trim();
  const prefix = BASIS_PREFIX.exec(raw);
  const basis = prefix && /^char/i.test(prefix[1]) ? 'char' : 'class';
  const body = prefix ? raw.slice(prefix[0].length).trim() : raw;
  const base = { source: raw, basis, terms: [], expr: null, error: null };
  if (!body) return { ...base, kind: 'all' };

  const terms = [];
  for (const part of body.split(',').map((s) => s.trim()).filter(Boolean)) {
    const subtract = part.startsWith('-') || part.startsWith('!');
    const term = parseRuleTerm(subtract ? part.slice(1) : part);
    if (!term) { terms.length = 0; break; }
    terms.push({ ...term, subtract });
  }
  if (terms.length) return { ...base, kind: 'pattern', terms };

  const info = analyse(body);
  return info.ok
    ? { ...base, kind: 'formula', expr: body }
    : { ...base, kind: 'error', error: info.error };
}

const asRule = (rule) => (typeof rule === 'string' || rule == null ? parseLevelRule(rule) : rule);

/**
 * Does a rule grant at this row? `classLevel` counts the class's own levels,
 * `charLevel` is the character level the row sits at.
 */
export function levelRuleGrants(rule, classLevel, charLevel) {
  const parsed = asRule(rule);
  if (parsed.kind === 'all' || parsed.kind === 'error') return true;
  const cls = Number(classLevel) || 0;
  const chr = Number(charLevel) || 0;
  const level = parsed.basis === 'char' ? chr : cls;

  if (parsed.kind === 'formula') {
    try {
      const v = evaluateFormula(parsed.expr, { level, classLevel: cls, charLevel: chr });
      return typeof v === 'number' ? v !== 0 : Boolean(v);
    } catch {
      return false;
    }
  }
  // Read to 20th, or to the level asked about where a campaign goes higher.
  return levelRuleLevels(parsed, Math.max(MAX_LEVEL, level)).includes(level);
}

/** The levels a rule grants, within 1..max. */
export function levelRuleLevels(rule, max = MAX_LEVEL) {
  const parsed = asRule(rule);
  const every = () => Array.from({ length: max }, (_, i) => i + 1);
  if (parsed.kind === 'all' || parsed.kind === 'error') return every();
  if (parsed.kind === 'formula') return every().filter((l) => levelRuleGrants(parsed, l, l));

  const out = new Set();
  let anchor = 1;   // where the next "+N" starts counting
  for (const term of parsed.terms) {
    let hit = [];
    switch (term.kind) {
      case 'all': hit = every(); break;
      case 'parity': hit = every().filter((l) => l % 2 === term.remainder); break;
      case 'level': if (term.level >= 1 && term.level <= max) hit = [term.level]; break;
      case 'range': hit = every().filter((l) => l >= term.from && l <= term.to); break;
      case 'step': for (let l = anchor; l <= max; l += term.step) hit.push(l); break;
      default: break;
    }
    for (const l of hit) { if (term.subtract) out.delete(l); else out.add(l); }
    // "thereafter" counts from the end of the term before it, so "5-10, +3"
    // steps on from 10. Subtractions leave the anchor where it was.
    if (hit.length && !term.subtract) anchor = Math.max(...hit);
  }
  return [...out].sort((a, b) => a - b);
}

/**
 * Split "{Infusions, odd, -5, -9, -13}" into its name and its rule.
 *
 * A rule group is normally two fields, but written out it reads as one thing,
 * so typing the braced form into either box fills both. The name runs to the
 * first comma; everything after it is the rule.
 */
export function parseGroupText(text) {
  const raw = String(text ?? '').trim();
  const braced = /^\{(.*)\}$/s.exec(raw);
  if (!braced) return null;
  const body = braced[1];
  const comma = body.indexOf(',');
  return comma === -1
    ? { name: body.trim(), rule: '' }
    : { name: body.slice(0, comma).trim(), rule: body.slice(comma + 1).trim() };
}

/** Condense a level list for display: [1,2,3,7,9] -> "1-3, 7, 9". */
export function summariseLevels(levels) {
  const sorted = [...new Set(levels)].sort((a, b) => a - b);
  const runs = [];
  for (const l of sorted) {
    const last = runs[runs.length - 1];
    if (last && l === last[1] + 1) last[1] = l;
    else runs.push([l, l]);
  }
  return runs.map(([a, b]) => (a === b ? `${a}` : `${a}-${b}`)).join(', ');
}

/* ----- parallel talent tracks (the armiger's customized weapons) ----- */

/**
 * What "+ Customized weapons" starts a track with: the armiger's -- three
 * weapons at 1st and one more at 11th and 19th; one talent each at 1st and
 * one more at 3rd, 7th, 11th, 15th and 19th. Both are editable on the track.
 */
export const DEFAULT_TALENT_TRACKS = {
  sets: { start: 3, gainsAt: '11, 19' },
  talents: { start: 1, gainsAt: '3, 7, 11, 15, 19' },
};

/**
 * A class whose talents arrive on several tracks at once, with one of them
 * live: the armiger's customized weapons.
 *
 * Every other talent source on the sheet is a list that grows -- a ladder, a
 * tradition, the bonus talents -- and they add up. This does not. An armiger
 * customizes three weapons, each of which learns its own talents, and she
 * "may only benefit from the talents granted by one customized weapon at a
 * time". So it is `sets` lists that each grow, and a switch saying which one
 * is being read.
 *
 * Two counting rules describe it, which is how the class table says it in
 * prose and so how a pack writes it:
 *
 *   sets     how many tracks there are          3, another at 11th and 19th
 *   talents  how many talents each one holds    1, another at 3rd and every 4th
 *
 * Each is a starting count plus a level rule naming where the count goes up,
 * so the whole armiger reads `{ sets: {start: 3, gainsAt: '11, 19'},
 * talents: {start: 1, gainsAt: '3, +4'} }` and nothing about weapons is
 * written into the engine.
 */
export function normalizeTalentTracks(spec) {
  if (!spec || typeof spec !== 'object') return null;
  // A rule written as a bare string is its gainsAt; the start comes from the
  // shape being described, since a track nobody counts still has its first.
  const rule = (v, fallback) => {
    const src = typeof v === 'object' && v !== null ? v : { gainsAt: v };
    const start = Math.floor(Number(src.start));
    return {
      start: Number.isFinite(start) ? Math.max(0, start) : fallback,
      gainsAt: String(src.gainsAt ?? '').trim(),
    };
  };
  return {
    name: String(spec.name || '').trim() || 'Customized weapon',
    // What one track *is*, so the panel can call its rows something: a weapon,
    // a companion, a stance.
    unit: String(spec.unit || '').trim() || 'weapon',
    sets: rule(spec.sets, 1),
    talents: rule(spec.talents, 1),
    // Which sphere lists the track may learn from. Martial by default: a
    // customized weapon teaches its wielder to fight with it, and a class
    // whose weapons teach magic says so -- the armiger's does only with the
    // archetype that grants it, which is a fact about that archetype and so
    // lives in its pack rather than in here.
    spheres: TRACK_SPHERE_SIDES.includes(spec.spheres) ? spec.spheres : 'combat',
    text: String(spec.text || ''),
  };
}

/** The sphere lists a track may draw on, and what each is called. */
export const TRACK_SPHERE_SIDES = ['combat', 'magic', 'both'];
export const TRACK_SPHERE_LABELS = {
  combat: 'Martial only', magic: 'Magical only', both: 'Martial and magical',
};
/** The same three in a sentence, where "Martial only spheres" does not read. */
export const TRACK_SPHERE_NOUNS = {
  combat: 'martial', magic: 'magical', both: 'martial and magical',
};

/** The spheres a track may pick from. */
export function trackSpheres(spec) {
  if (spec?.spheres === 'both') return BLENDED_SPHERES;
  if (spec?.spheres === 'magic') return MAGIC_SPHERES;
  return COMBAT_SPHERES;
}

/**
 * What a counting rule has reached by `classLevel`: its start, plus every
 * level named by `gainsAt` at or below it.
 *
 * Zero class levels is zero of everything -- a character who has not taken the
 * class yet has no tracks, not the starting count of them.
 */
export function trackCount(rule, classLevel) {
  const level = Math.max(0, Math.floor(Number(classLevel) || 0));
  if (!level) return 0;
  const start = Math.max(0, Math.floor(Number(rule?.start) || 0));
  // Read the way every talent ladder is read: a rule that does not parse adds
  // nothing, and the panel says why. Read as a class-feature column is, it
  // would grant every level -- 21 talents a weapon at 20th for one typo.
  const { parsed } = parseLadderRule(rule?.gainsAt);
  if (!parsed) return start;
  return start + levelRuleLevels(parsed, Math.max(MAX_LEVEL, level)).filter((l) => l <= level).length;
}

/* ----- unarmed practitioner damage (dataSheet!F80:L101) ----- */

export const UNARMED_SIZE_COLUMNS = ['Small', 'Medium', 'Large', 'Huge', 'Gargantuan', 'Colossal'];
export const UNARMED_SPHERES = ['Boxing', 'Brute', 'Open Hand', 'Wrestling'];

/**
 * What else counts as unarmed talents, from the sheet's own cells: Talented
 * Knuckle is +2, a Brawler's Vest +4, and the Bands of the Asura veil (a
 * belt) adds 4 Open Hand talents for each odd point of essence invested in it
 * (the 1st, 3rd, 5th...; the even points lower its flurry penalty instead).
 * Unorthodox Unarmed Training names two more spheres per time it is taken.
 */
export const TALENTED_KNUCKLE_TALENTS = 2;
export const BRAWLERS_VEST_TALENTS = 4;
export const ASURA_TALENTS_PER_ODD_ESSENCE = 4;
export const ASURA_VEIL = /bands? of the asura/i;
export const UNORTHODOX_FEAT = /unorthodox unarmed training/i;
export const UNORTHODOX_SPHERES_PER_FEAT = 2;

/** Rows are talent counts 0-20; columns follow UNARMED_SIZE_COLUMNS. */
export const UNARMED_TABLE = [
  ['1d2', '1d3', '1d4', '1d6', '1d8', '2d6'],   // 0
  ['1d3', '1d4', '1d6', '1d8', '2d6', '3d6'],   // 1
  ['1d3', '1d4', '1d6', '1d8', '2d6', '3d6'],
  ['1d3', '1d4', '1d6', '1d8', '2d6', '3d6'],
  ['1d4', '1d6', '1d8', '2d6', '3d6', '3d8'],   // 4
  ['1d4', '1d6', '1d8', '2d6', '3d6', '3d8'],
  ['1d4', '1d6', '1d8', '2d6', '3d6', '3d8'],
  ['1d4', '1d6', '1d8', '2d6', '3d6', '3d8'],
  ['1d6', '1d8', '2d6', '3d6', '3d8', '4d8'],   // 8
  ['1d6', '1d8', '2d6', '3d6', '3d8', '4d8'],
  ['1d6', '1d8', '2d6', '3d6', '3d8', '4d8'],
  ['1d6', '1d8', '2d6', '3d6', '3d8', '4d8'],
  ['1d8', '2d6', '3d6', '3d8', '4d8', '6d8'],   // 12
  ['1d8', '2d6', '3d6', '3d8', '4d8', '6d8'],
  ['1d8', '2d6', '3d6', '3d8', '4d8', '6d8'],
  ['1d8', '2d6', '3d6', '3d8', '4d8', '6d8'],
  ['2d6', '2d8', '3d8', '4d8', '6d8', '8d8'],   // 16
  ['2d6', '2d8', '3d8', '4d8', '6d8', '8d8'],
  ['2d6', '2d8', '3d8', '4d8', '6d8', '8d8'],
  ['2d6', '2d8', '3d8', '4d8', '6d8', '8d8'],
  ['2d8', '2d10', '4d8', '6d8', '8d8', '12d8'], // 20+
];

// The die chain (DIE_STEP, STEP_DIE, stepDice) lives in formula.js, where step() walks it; re-exported above.

/**
 * A Medium base die under size increases and then step increases.
 *
 * A size increase walks the damage chart the way a weapon's size change does
 * (`stepDamageDice`): one step up from 1d6 or less, two above it. So a Medium
 * 1d6 is a Large 1d8, which is the monk's own Large column, where "two steps a
 * size" made it 1d10. Size goes first, because it picks the die for the size;
 * the step increases then raise that die one step each along the chain.
 *
 * Returns null for a die the chain does not list.
 */
export function raiseDice(die, { sizeIncreases = 0, stepIncreases = 0 } = {}) {
  let value = String(die ?? '').trim().toLowerCase();
  if (DIE_STEP[value] === undefined) return null;
  const sizes = Math.trunc(Number(sizeIncreases) || 0);
  if (sizes) {
    const [n, d] = value.split('d').map(Number);
    const moved = stepDamageDice(n, d, sizes, 'Medium');
    // The chart bottoms out at a flat 1; a weapon die stays 1d2 at the least.
    if (moved) value = moved[1] > 1 ? `${moved[0]}d${moved[1]}` : STEP_DIE[2];
  }
  // Only when there are steps to take: the chain files 3d8 and 2d10 on one
  // step, so a walk of none would hand 3d8 back as 2d10.
  const steps = Math.trunc(Number(stepIncreases) || 0);
  return steps ? stepDice(value, steps) : value;
}

/**
 * Unarmed damage dice: effective talents pick the Medium-column base die,
 * then size increases and step increases raise it (`raiseDice`), capped at
 * the top of the chain.
 */
export function unarmedDice(talents, { stepIncreases = 0, sizeIncreases = 0 } = {}) {
  const row = UNARMED_TABLE[Math.max(0, Math.min(20, Math.floor(Number(talents) || 0)))];
  const base = row[1]; // Medium
  return raiseDice(base, { sizeIncreases, stepIncreases }) ?? STEP_DIE[4];
}

/* ----- a class's own unarmed progression ----- */

/**
 * How many unarmed-associated talents earn the extra size increase a class
 * progression grants on top of its table. Three, as the classes that carry
 * such a table state it -- and editable per character, because the number is
 * the class's to name and not every class names the same one.
 */
export const UNARMED_NATIVE_THRESHOLD = 3;

/**
 * The monk's ladder, as the seed a new progression starts from.
 *
 * It is here as a worked example rather than as a rule: a class progression
 * is a table the class prints, so the sheet cannot derive one, and starting
 * from six rungs that are already right beats starting from an empty grid.
 * Note that it is not walkable by DIE_STEP -- 2d8 to 2d10 skips 3d6 -- which
 * is exactly why a progression is rungs and not a count of steps.
 */
export const MONK_UNARMED_LADDER = [
  { from: 1, dice: '1d6' }, { from: 4, dice: '1d8' }, { from: 8, dice: '1d10' },
  { from: 12, dice: '2d6' }, { from: 16, dice: '2d8' }, { from: 20, dice: '2d10' },
];

/**
 * The dice a ladder reads at a class level: the highest rung at or below it.
 *
 * Rungs are not required to be in order -- they are typed by hand, and a
 * rung added late belongs where its level puts it, not where it was written.
 * A tie goes to the later rung, so correcting one by typing another under it
 * works the way it looks like it should. Below the lowest rung there is no
 * progression yet, which is a null rather than a guess.
 */
export function ladderRung(ladder, level) {
  const at = Math.floor(Number(level) || 0);
  let best = null;
  for (const rung of ladder || []) {
    const from = Math.floor(Number(rung?.from) || 0);
    const dice = String(rung?.dice ?? '').trim();
    if (!dice || from > at) continue;
    if (!best || from >= best.from) best = { from, dice };
  }
  return best;
}

/** Just the dice of that rung, which is what the progression is after. */
export function ladderDice(ladder, level) {
  return ladderRung(ladder, level)?.dice ?? null;
}

/**
 * Rules the sheet once worked out wrong, or figures it once stored in the
 * wrong form, by name. A document lists the ones it was saved after, so a
 * figure saved the old way is put right once, on load, and never again
 * (model/corrections.js). The monster importer writes the whole list, because
 * what it writes is current.
 *
 * `pack-notes` changes no figure: a document saved before it was shown its
 * packs' text under the empty notes of its feats and its companions'
 * abilities, and takes that text into those notes when it is opened
 * (model/note-fill.js, `fillShownNotes`).
 */
export const RULE_CORRECTIONS = ['attack-size-sign', 'poor-save-thirds', 'monster-crit-range', 'hp-meter-fill', 'load-penalties',
  'nonproficiency-penalty', 'weapon-crit-shift', 'pack-notes', 'bonus-order', 'essence-boon-cell', 'blank-cmd-deflection',
  'typed-ac-reach', 'ac-penalty-cmd', 'blank-hp-other', 'tradition-essence-split'];

/**
 * What a new character's hit points once started at for each level, before it
 * had a class: an amount nothing granted, which stayed in the Other box once
 * the classes were in. A new character starts with none; the figure is kept
 * to recognise the leftover on a sheet begun before (Character's constructor).
 */
export const BLANK_HP_PER_LEVEL = 6;

/** Whether a document, as saved, predates a correction. */
export const savedBefore = (doc, correction) => !(Array.isArray(doc?.corrections) && doc.corrections.includes(correction));

/** Size -> AC/attack modifier and its opposite for CMB/CMD. */
export const SIZE_MODIFIERS = {
  Fine: 8, Diminutive: 4, Tiny: 2, Small: 1, Medium: 0,
  Large: -1, Huge: -2, Gargantuan: -4, Colossal: -8,
};

/* ------------------------------------------------------------------ *
 * Weapon damage dice under a size change: the official progression
 * chart and its walking rules (the Paizo FAQ), applied one size step
 * at a time so multi-step changes read each step's own size and dice.
 * ------------------------------------------------------------------ */

export const DAMAGE_DICE_CHART = [
  [1, 1], [1, 2], [1, 3], [1, 4], [1, 6], [1, 8], [1, 10],
  [2, 6], [2, 8], [3, 6], [3, 8], [4, 6], [4, 8],
  [6, 6], [6, 8], [8, 6], [8, 8], [12, 6], [12, 8], [16, 6],
];
const SIZE_LADDER = ['Fine', 'Diminutive', 'Tiny', 'Small', 'Medium', 'Large', 'Huge', 'Gargantuan', 'Colossal'];
const CHART_1D6 = 4;   // "1d6 or less" -- one step up instead of two
const CHART_1D8 = 5;   // "1d8 or less" -- one step down instead of two
const chartIdx = (n, d) => DAMAGE_DICE_CHART.findIndex(([cn, cd]) => cn === n && cd === d);

/**
 * A dice value's place on the chart, remapping what the chart does not list:
 * Nd4 counts as (N/2)d8 even and ((N+1)/2)d6 odd; Nd12 as 2Nd6; a d6 count
 * not listed falls to the next lowest listed count as d8s (10d6 -> 8d8); a d8
 * count not listed rises to the next highest listed count as d6s (5d8 -> 6d6).
 * Off the chart's ends it clamps; a die the rules never mention returns null
 * and the value is left as written.
 */
function toChart(n, d) {
  const direct = chartIdx(n, d);
  if (direct >= 0) return direct;
  if (d === 4 && n > 1) return n % 2 === 0 ? toChart(n / 2, 8) : toChart((n + 1) / 2, 6);
  if (d === 12) return toChart(2 * n, 6);
  if (d === 6) {
    const counts = DAMAGE_DICE_CHART.filter(([, cd]) => cd === 6).map(([cn]) => cn);
    const lower = [...counts].reverse().find((c) => c <= n);
    return lower === undefined ? null : toChart(lower, 8);
  }
  if (d === 8) {
    const counts = DAMAGE_DICE_CHART.filter(([, cd]) => cd === 8).map(([cn]) => cn);
    const higher = counts.find((c) => c >= n);
    return higher === undefined ? DAMAGE_DICE_CHART.length - 1 : toChart(higher, 6);
  }
  return null;
}

/**
 * One dice value ([count, die]) through `steps` size steps (positive =
 * larger). Each step: up is two chart steps, or one from Small or below or
 * from 1d6 or less; down is two, or one from Medium or below or from 1d8 or
 * less; Nd10 (N >= 2) goes to 2Nd8 up and Nd8 down regardless of size.
 * Returns the new [count, die] ([n, 1] is a flat n), or null when the value
 * is not one the chart can walk (left as written).
 */
export function stepDamageDice(n, d, steps, initialSize = 'Medium') {
  let count = Math.trunc(Number(n) || 0);
  let die = Math.trunc(Number(d) || 0);
  const move = Math.trunc(Number(steps) || 0);
  if (!move || count <= 0) return null;
  let size = SIZE_LADDER.indexOf(initialSize);
  if (size < 0) size = SIZE_LADDER.indexOf('Medium');
  const dir = move > 0 ? 1 : -1;
  for (let k = Math.abs(move); k > 0; k--) {
    if (die === 10 && count >= 2) {
      count = dir > 0 ? 2 * count : count;
      die = 8;
      size += dir;
      continue;
    }
    let idx = toChart(count, die);
    if (idx === null || idx < 0) return null;
    if (dir > 0) idx = Math.min(DAMAGE_DICE_CHART.length - 1, idx + (size <= 3 || idx <= CHART_1D6 ? 1 : 2));
    else idx = Math.max(0, idx - (size <= 4 || idx <= CHART_1D8 ? 1 : 2));
    [count, die] = DAMAGE_DICE_CHART[idx];
    size += dir;
  }
  return [count, die];
}

/**
 * A whole dice map ({die: count}) through a size change. Each component walks
 * the chart on its own (a mixed "1d8+1d6" steps both); one that steps to the
 * chart's flat 1 lands in `flat`; one the chart cannot walk stays as written.
 */
export function stepDiceMap(map, steps, initialSize = 'Medium') {
  const dice = {};
  let flat = 0;
  for (const [dieKey, count] of Object.entries(map || {})) {
    const stepped = stepDamageDice(Number(count), Number(dieKey), steps, initialSize);
    if (!stepped) {
      if (Number(count)) dice[dieKey] = (dice[dieKey] || 0) + Number(count);
      continue;
    }
    const [n2, d2] = stepped;
    if (d2 <= 1) flat += n2;
    else dice[d2] = (dice[d2] || 0) + n2;
  }
  return { dice, flat };
}

export const SIZE_CARRY_MULTIPLIER = {
  Fine: 0.125, Diminutive: 0.25, Tiny: 0.5, Small: 0.75, Medium: 1,
  Large: 2, Huge: 4, Gargantuan: 8, Colossal: 16,
};

/**
 * The heaviest load for Str 0-29; beyond 29 it quadruples every +10. The
 * table's own column: light and medium are a third and two thirds of it,
 * rounded down, which is how the printed table gets 33 / 66 / 100 at Str 10.
 * (Working from the light figure times three lost the last pound: 99.)
 */
const CARRY_HEAVY = [
  0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 115, 130, 150, 175, 200,
  230, 260, 300, 350, 400, 460, 520, 600, 700, 800, 920, 1040, 1200, 1400,
];

/** Heavy-load limit for a score, extended past the printed table. */
export function carryHeavy(score) {
  const s = Math.max(0, Math.floor(Number(score) || 0));
  if (s < CARRY_HEAVY.length) return CARRY_HEAVY[s];
  const quadruplings = Math.floor((s - 20) / 10);
  return CARRY_HEAVY[((s - 20) % 10) + 20] * 4 ** quadruplings;
}

/** Light-load limit for a score. */
export function carryLight(score) {
  return Math.floor(carryHeavy(score) / 3);
}

export function carryTiers(score, { multiplier = 1, antHaul = 1, quadruped = false } = {}) {
  const scale = multiplier * (antHaul || 1) * (quadruped ? 1.5 : 1);
  const heavy = Math.floor(carryHeavy(score) * scale);
  return {
    light: Math.floor(heavy / 3),
    medium: Math.floor((heavy * 2) / 3),
    heavy,
    offGround: heavy * 2,
    pushDrag: heavy * 5,
  };
}

/** Coins to the pound. */
export const COINS_PER_POUND = 50;
export const COIN_KINDS = [['pp', 'Platinum', 10], ['gp', 'Gold', 1], ['sp', 'Silver', 0.1], ['cp', 'Copper', 0.01]];

/**
 * What a load does: the worst Dexterity bonus to AC it allows, its check
 * penalty, and whether it cuts land speed. Armour's own figures and these do
 * not stack -- the worse of each applies (see armorParts). Over the heavy
 * limit a character can only stagger 5 feet a round; the sheet keeps the
 * heavy figures and says so.
 */
export const LOAD_PENALTIES = {
  light: null,
  medium: { maxDex: 3, acp: -3, slow: true, run: 4 },
  heavy: { maxDex: 1, acp: -6, slow: true, run: 3 },
  over: { maxDex: 1, acp: -6, slow: true, run: 3, note: 'Over the heavy load: you can move only 5 feet a round.' },
};

/** Which load `carried` pounds is against the tiers. */
export function loadOf(carried, tiers) {
  const w = Number(carried) || 0;
  if (w <= (tiers?.light ?? 0)) return 'light';
  if (w <= (tiers?.medium ?? 0)) return 'medium';
  if (w <= (tiers?.heavy ?? 0)) return 'heavy';
  return 'over';
}

/** A speed cut by a medium or heavy load: 30 to 20, 20 to 15, a third off rounded up to the square. */
export function reducedSpeed(speed) {
  const s = Number(speed) || 0;
  return s > 0 ? Math.ceil((s * 2) / 3 / 5) * 5 : s;
}

/** How many of an item there are: a quantity left blank is one. */
export const quantityOf = (row) => {
  const q = Number(row?.qty);
  return row?.qty === undefined || row?.qty === null || row?.qty === '' || !Number.isFinite(q) ? 1 : Math.max(0, q);
};

/**
 * What the character is carrying, by where it is.
 *
 * An Other item can be inside a container (`inside` is the container's id),
 * and a container that `holds: 'weightless'` -- a bag of holding -- carries
 * what is inside it for nothing; the bag's own weight still counts. An item
 * `inside: 'stored'` is not on the character at all. Coins weigh one pound
 * per fifty, and `coinsInside` puts them where an item can be, or, as
 * 'untracked', weighs them at nothing for a table that does not count coin.
 * `coinPounds` is what they would weigh on the character either way.
 */
/** Standard magic item body slots, in sheet order. */
export const GEAR_SLOTS = [
  'Head', 'Headband', 'Eyes', 'Shoulders', 'Neck', 'Chest',
  'Body', 'Armor', 'Belt', 'Wrists', 'Hands', 'Ring 1', 'Ring 2', 'Feet',
];

/** Cybertech implantation slots. */
export const CYBERTECH_SLOTS = [
  'Brain', 'Head', 'Eyes', 'Ears', 'Body', 'Arm 1', 'Arm 2', 'Legs',
];

/** Tech sphere augment slots. */
export const AUGMENT_SLOTS = [
  'Brain', 'Eyes', 'Ears', 'Body', 'Arms', 'Legs',
];

/**
 * The four gear tables on Equipment: slotted magic items, cybertech implants,
 * tech sphere augments, and unslotted other items. One table drives prose
 * forwarding, bonus calculation, audit naming, and UI rendering so none drift.
 */
export const GEAR_LISTS = [
  { key: 'gear', list: 'equipment.gear', label: 'Slotted gear', short: 'gear', head: 'gear', noteHead: 'gearNote', bonusHead: 'gearBonus', slots: GEAR_SLOTS },
  { key: 'cybertech', list: 'equipment.cybertech', label: 'Cybertech', short: 'cybertech', head: 'cybertech', noteHead: 'cybertechNote', bonusHead: 'cybertechBonus', slots: CYBERTECH_SLOTS, implantation: true },
  { key: 'augments', list: 'equipment.augments', label: 'Tech augments', short: 'tech augment', head: 'augment', noteHead: 'augmentNote', bonusHead: 'augmentBonus', slots: AUGMENT_SLOTS },
  { key: 'other', list: 'equipment.other', label: 'Other items', short: 'gear', head: 'other', noteHead: 'otherNote', bonusHead: 'otherBonus', qty: true },
];

export function equipmentWeights(e) {
  const rowWeight = (x) => (Number(x?.weight) || 0) * quantityOf(x);
  const sum = (rows) => (rows || []).reduce((t, x) => t + rowWeight(x), 0);
  const other = Array.isArray(e?.other) ? e.other : [];
  const weightless = new Set(other.filter((x) => x?.holds === 'weightless' && x.id).map((x) => x.id));
  let carriedOther = 0;
  let inWeightless = 0;
  let stored = 0;
  for (const x of other) {
    if (x?.inside === 'stored') stored += rowWeight(x);
    else if (weightless.has(x?.inside)) inWeightless += rowWeight(x);
    else carriedOther += rowWeight(x);
  }
  const coins = COIN_KINDS.reduce((t, [k]) => t + Math.max(0, Number(e?.coins?.[k]) || 0), 0);
  const coinPounds = Math.floor(coins / COINS_PER_POUND);
  let coinWeight = coinPounds;
  if (e?.coinsInside === 'untracked') coinWeight = 0;
  else if (e?.coinsInside === 'stored') { stored += coinPounds; coinWeight = 0; }
  else if (weightless.has(e?.coinsInside)) { inWeightless += coinPounds; coinWeight = 0; }
  const parts = {
    gear: sum(e?.gear),
    cybertech: sum(e?.cybertech),
    augments: sum(e?.augments),
    other: carriedOther,
    armor: (Number(e?.armor?.weight) || 0) + sum(e?.shields),
    weapons: sum(e?.weapons),
    coins: coinWeight,
  };
  const total = parts.gear + parts.cybertech + parts.augments + parts.other + parts.armor + parts.weapons + parts.coins;
  return { ...parts, total, inWeightless, stored, coinCount: coins, coinPounds };
}

/** Coins' worth in gold pieces. */
export function coinValue(coins) {
  return COIN_KINDS.reduce((t, [k, , gp]) => t + Math.max(0, Number(coins?.[k]) || 0) * gp, 0);
}

/**
 * Carrying capacity and the load it comes to, from the document alone, so
 * it can be read before anything that depends on it is worked out -- the
 * AC's Dexterity cap and every skill's check penalty.
 *
 * The capacity reads Strength unless `carry.ability` names another score
 * (a class feature that carries by Intelligence), plus `carry.strBonus`, the
 * score bonus for carrying only.
 */
export function carryState(c) {
  const k = c?.carry || {};
  const ability = ABILITIES.includes(k.ability) ? k.ability : 'str';
  const a = c?.abilities?.[ability] || {};
  const score = (Number(a.workingScore ?? a.tempScore ?? a.score) || 0) + (Number(k.strBonus) || 0);
  const tiers = carryTiers(score, {
    multiplier: SIZE_CARRY_MULTIPLIER[c?.identity?.size] ?? 1,
    antHaul: k.antHaul || 1,
    quadruped: !!k.quadruped,
  });
  const weights = equipmentWeights(c?.equipment);
  // The adjustment that reconciles an imported figure is measured on the
  // first pass; until then the saved figure is the carried weight.
  const carried = k.carriedOffset === undefined || k.carriedOffset === null
    ? (Number(k.carried) || weights.total)
    : weights.total + (Number(k.carriedOffset) || 0);
  return { ability, score, ...tiers, carried, load: loadOf(carried, tiers), weights };
}

/** Attack bonuses in an iterative sequence, stepping down by 5 up to four attacks. */
export function iterativeBonuses(bab, total = bab) {
  const count = iterativeCount(bab);
  const top = Number(total) || 0;
  return Array.from({ length: count }, (_, i) => top - 5 * i);
}

/** "+20/+15/+10/+5" from a BAB total, capped at four attacks past +20. */
export function iterativeAttacks(bab, bonus = 0) {
  const b = Math.floor(Number(bab) || 0);
  if (b <= 0) return `${fmt(bonus)}`;
  return iterativeBonuses(b, b + Number(bonus || 0)).map(fmt).join('/');
}

/** Always show an explicit sign -- sheets are read at a glance. */
export function fmt(n) {
  const v = Math.round(Number(n) || 0);
  return v >= 0 ? `+${v}` : `${v}`;
}

/**
 * Skill total from its parts.
 * The +3 class-skill bonus applies only once at least one rank is invested.
 */
export function skillTotal({ ranks = 0, classSkill = false, abilityMod: am = 0, misc = 0, acp = 0 }) {
  return ranks + (classSkill && ranks > 0 ? 3 : 0) + am + misc + acp;
}

/* ------------------------------------------------------------------ *
 * Equipment: armor and shields feed AC, max-Dex caps and armor check
 * penalties, exactly as the workbook's named ranges did.
 * ------------------------------------------------------------------ */

/** The types a gear row's bonus can be, in the picker's order, by name (BONUS_TYPES). */
const GEAR_TYPE_KEYS = ['enhancement', 'armor', 'shield', 'deflection', 'natural', 'dodge', 'resistance',
  'competence', 'insight', 'luck', 'morale', 'sacred', 'profane', 'alchemical', 'circumstance', 'size',
  'inherent', 'racial', 'trait', 'untyped'];

/**
 * What a picker of bonus types stores when "Custom…" is chosen: a type of
 * the player's own to be renamed, which the cell then shows as text.
 */
export const CUSTOM_BONUS_TYPE = 'Custom';

/** Whether a stored bonus type is one the table does not know: a name of the player's own. */
export function isCustomBonusType(type) {
  const key = bonusTypeKey(type);
  return key !== '' && !BONUS_TYPES[key];
}
export const GEAR_BONUS_TYPES = GEAR_TYPE_KEYS.map((k) => BONUS_TYPES[k].name);

/**
 * The same types as a gear row prints them: a column of "Enhancement" is
 * wider than the number beside it three times over, so the picker shows the
 * short form and says the whole word on hover. The stored value is still the
 * full name -- these are labels, not a second vocabulary.
 */
export const GEAR_BONUS_TYPE_SHORT = Object.fromEntries(GEAR_TYPE_KEYS.map((k) => [BONUS_TYPES[k].name, BONUS_TYPES[k].short]));

/**
 * A gear bonus as the forwarded-bonus token it amounts to, or null when it
 * is not one yet.
 *
 * A row's bonus is three cells -- how much, what kind, and where it goes --
 * and once all three are filled it is exactly `{ac.total += 2 as deflection}`
 * written in a class feature: the same resolver reads it, the same stacking
 * settles it against every other deflection bonus aimed at AC, and the same
 * audit lists it. So rather than a second path for "a bonus from an item",
 * the row is turned into that sentence and read as prose is. The amount may
 * be a formula, since that is what the token takes.
 *
 * Untyped is no type at all: two untyped bonuses stack, and saying "as
 * untyped" would make them a type that does not. A brace in the amount would
 * end the token early, so that is refused here and reported where the amount
 * is shown rather than read as a bonus of nothing.
 */
export function gearBonusToken(bonus) {
  if (!bonus || typeof bonus !== 'object') return null;
  const target = String(bonus.target ?? '').trim();
  const raw = bonus.value;
  const expr = raw === null || raw === undefined ? '' : String(raw).trim();
  if (!target || !expr || /[{}]/.test(expr) || /[{}]/.test(target)) return null;
  // The type's own key ("Natural Armor" is natural), so a gear bonus meets a
  // prose bonus and a column of the same type as that type.
  const typeKey = bonusTypeKey(bonus.type);
  const key = typeKey === 'untyped' ? '' : typeKey;
  return `{${target} += ${expr}${key ? ` as ${key}` : ''}}`;
}

export const WEAPON_ATTACK_TYPES = ['Melee', 'Alt Melee', 'Ranged', 'Alt Ranged', 'CMB', 'Alt CMB'];

/** Fighter weapon groups (plus the ones these sheets actually use). */
export const WEAPON_GROUPS = ['Axes', 'Bows', 'Close', 'Crossbows', 'Double', 'Firearms',
  'Flails', 'Hammers', 'Heavy Blades', 'Light Blades', 'Monk', 'Natural', 'Polearms',
  'Siege Engines', 'Spears', 'Thrown', 'Tribal',
  // Not a fighter group: the weapon an akashic veil creates, which the sheets
  // file here and which the [Enhanced] rule makes its wielder proficient with.
  'Veil'];
export const WEAPON_HANDEDNESS = ['Light', 'One-Handed', 'Two-Handed'];
export const WEAPON_FAMILIARITY = ['Simple', 'Martial', 'Exotic'];
/** What a class hands out under "Weapon and Armor Proficiency", as the Overview lists it. */
export const ARMOR_PROFICIENCIES = ['Unarmored', 'Light', 'Medium', 'Heavy'];
export const SHIELD_PROFICIENCIES = ['None', 'Buckler', 'Light', 'Heavy', 'Tower'];
export const WEAPON_CRIT_MULTS = ['x2', 'x3', 'x4'];

/* ------------------------------------------------------------------ *
 * Akashic veilweaving.
 *
 * The workbook's Akashic tab is a slot board: each veil slot holds one
 * veil, or two when Twinveil is ticked, and every shaped veil takes a
 * share of the day's essence. Essence spent on a veil raises its save DC
 * point for point above the veilweaver's base, which is the only sum the
 * sheet actually computed:
 *
 *   veil DC = base DC + essence invested in that veil
 *
 * The caps come from the class block: essence cap is what one veil can
 * hold, bonus cap is the extra a capacity boost allows, total cap is the
 * two added. The pool itself is the sum of the essence sources.
 * ------------------------------------------------------------------ */

/**
 * Veil slots in the order the workbook lays them out.
 *
 * The sheet writes them as "<slot> Veil" headers down two columns, so the
 * importer matches on this list rather than on cell addresses -- a sheet
 * that reorders or omits slots still reads correctly.
 */
export const VEIL_SLOTS = ['Headband', 'Voice', 'Shoulder', 'Body', 'Hands', 'Ring',
  'Feet', 'Storm', 'Head', 'Interface', 'Neck', 'Chest', 'Wrist', 'Belt', 'Blood', 'Black'];

/** The two Kheshig receptacles, which name a slot instead of occupying one. */
export const KHESHIG_VEILS = ['Weapon Veil (Kheshig)', 'Armor Veil (Kheshig)'];

/** Essence sources the sheet totals into the daily pool. */
export const ESSENCE_SOURCES = [
  ['featTraits', 'Essence Feat/Traits'],
  ['boon', 'Essence Boon'],
  ['radiantDawn', 'Radiant Dawn'],
  ['fcb', 'FCB'],
];

/**
 * The Veilweaving sphere's exchange rate: two spell points condense into one
 * temporary essence, which lasts the day and is spent from the caster's own
 * pool -- so the points are gone whether or not the essence gets invested.
 */
export const SP_PER_TEMP_ESSENCE = 2;

/** Temporary essence condensed from spell points: whole points, never negative. */
export function tempEssence(akashic) {
  return Math.max(0, Math.trunc(Number(akashic?.essence?.spTemp) || 0));
}

/** The spell points those condensed essence points cost. */
export function tempEssenceCost(akashic) {
  return tempEssence(akashic) * SP_PER_TEMP_ESSENCE;
}

/**
 * Any veilweaver's essence capacity by Hit Dice: 1, and 1 more at 6th, 12th
 * and 18th. The table ends at 20th.
 */
export function baseEssenceCapacity(level) {
  return 1 + Math.floor(Math.min(20, Math.max(0, Math.trunc(Number(level) || 0))) / 6);
}

/**
 * The most essence the Veilweaving sphere's Essence Conversion can give, by
 * the sphere's caster level: 1, 3, 4, 6, ... 30 at 20th (1.5 per level,
 * rounded down), then 2 more per caster level past 20.
 */
export function maxEssenceConversion(casterLevel) {
  const cl = Math.max(0, Math.trunc(Number(casterLevel) || 0));
  return cl <= 20 ? Math.floor((3 * cl) / 2) : 30 + 2 * (cl - 20);
}

/**
 * Whether the character weaves veils: a named veilweaving class on the
 * Akashic tab, or the Veilweaving sphere.
 */
export function weavesVeils(data) {
  return (Number(data?.training?.magic?.tally?.Veilweaving) || 0) > 0
    || (data?.akashic?.classes || []).some((c) => String(c?.name ?? '').trim());
}

/** A veil's save DC is the veilweaver's base plus the essence invested in it. */
export function veilDC(baseDC, essence) {
  return (Number(baseDC) || 0) + (Number(essence) || 0);
}

/** Essence committed across every shaped veil, including twinned second veils. */
export function essenceInvested(slots = []) {
  return slots.reduce((total, slot) => total
    + (slot.veils || []).reduce((n, v) => n + (Number(v.essence) || 0), 0), 0);
}

/* ------------------------------------------------------------------ *
 * Path of War maneuvers.
 *
 * The Maneuvers tab is a catalogue with tick boxes: each discipline owns
 * a column listing every maneuver and stance it grants, and a 1 beside a
 * row means the character actually knows it. The counts along the top are
 * sums of those ticks, checked against what the class progression allows.
 * ------------------------------------------------------------------ */

/** Maneuver types the sheet's Type column uses. */
export const MANEUVER_TYPES = ['Strike', 'Boost', 'Counter', 'Stance', 'Untyped'];

/** How a maneuver is initiated. */
export const MANEUVER_ACTIONS = ['Full-round', 'Standard', 'Move', 'Swift', 'Immediate', 'Free'];

/** Which save a maneuver calls for, if any. */
export const MANEUVER_SAVES = ['None', 'Fortitude', 'Reflex', 'Will'];

/**
 * The cells a maneuver's own entry is made of.
 *
 * The catalogue ships names only -- the rules text is somebody's copyright,
 * so the pack carries what a maneuver is *called* and nothing about what it
 * does. Which leaves the player to write the parts they actually need at the
 * table, and this is the shape they write them in: the header block off a
 * stat entry, in the order a rulebook prints it.
 *
 * A cell with `options` is picked from a list; the rest are prose, so
 * `Close ({= 25 + 5 * floor(level / 2)} ft.)` keeps up with the level the way
 * every other formula on the sheet does. `text` is the description and is
 * last, because it is the only one that needs the room.
 *
 * `line` groups them the way a stat entry prints: what it is, where it
 * reaches, what it is saved against, and then what it does. Each line still
 * folds to fewer columns in a narrow discipline, so this is the order they
 * fold in rather than a fixed grid.
 */
export const MANEUVER_FIELDS = [
  { key: 'type', label: 'Type', options: MANEUVER_TYPES, line: 1 },
  { key: 'action', label: 'Action', options: MANEUVER_ACTIONS, line: 1 },
  { key: 'range', label: 'Range', hint: 'Personal, Melee attack, 30 ft.', line: 2 },
  { key: 'target', label: 'Target', hint: 'One creature', line: 2 },
  { key: 'duration', label: 'Duration', hint: 'Instantaneous', line: 2 },
  { key: 'save', label: 'Saving throw', options: MANEUVER_SAVES, line: 3 },
  { key: 'dc', label: 'DC', hint: '{= initiator.dc + 1}', line: 3 },
  { key: 'text', label: 'Description', lines: 4, line: 4 },
];

/** Where the campaign's rules text lives. */
export const WIKI_BASE = 'https://metzo.miraheze.org/wiki/';

/**
 * The wiki page for a named rules element.
 *
 * MediaWiki titles use underscores for spaces. The catalogue was typed in
 * Google Sheets, whose autocorrect turned most apostrophes curly -- 93 of the
 * 1,033 maneuver names carry U+2019 rather than a plain quote -- so they are
 * straightened before encoding, or "Seraph’s Wrath" would ask the wiki for
 * `Seraph%E2%80%99s_Wrath` and get nothing.
 */
export function wikiUrl(name) {
  const title = String(name ?? '')
    .replace(/[‘’ʼ]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[‐-―]/g, '-')
    .trim()
    .replace(/\s+/g, '_');
  if (!title) return null;
  // encodeURIComponent leaves the apostrophe alone; the wiki's own links
  // percent-encode it, so match that.
  return WIKI_BASE + encodeURIComponent(title).replace(/'/g, '%27');
}

/** Where the rule books are sold. */
export const STORE_BASE = 'https://www.drivethrurpg.com/en/product/';

/** The store page for a product number, or null without one. */
export function storeUrl(product) {
  const id = Math.floor(Number(product));
  return id > 0 ? `${STORE_BASE}${id}` : null;
}

/* ------------------------------------------------------------------ *
 * Vancian casting.
 *
 * Six casting-class blocks, each a spell level 0-9 table of slots per
 * day, save DC and spells known.
 *
 * A block names its class twice, and the two are not the same thing: the
 * display name is whichever of the character's own classes this is ("Sorcerer
 * (Sage Bloodline)"), while the **slot type** is the row of the shared casting
 * table it draws from ("Sorcerer"). Only the second has to be a name the table
 * knows, which is what lets an archetype keep its own title.
 *
 * Everything numeric below is derived rather than stored. The workbook computed
 * all of it too -- in Google-only formulas that Excel could not represent, so
 * they exported as a frozen cached value and the tab arrived looking like a
 * hand-typed grid. These are those formulas.
 * ------------------------------------------------------------------ */

/** Spell levels 0-9. */
export const SPELL_LEVELS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];

/** Spell save DC: 10 + spell level + the casting stat's modifier. */
export function spellDC(spellLevel, statMod = 0) {
  return 10 + (Number(spellLevel) || 0) + (Number(statMod) || 0);
}

/**
 * How a class gets its spells into its slots.
 *
 * The three differ in one thing that matters to a sheet: whether a slot carries
 * a spell's name. A prepared caster fills each slot in advance, so the slot
 * *is* the spell; a spontaneous caster has a fixed list and spends anonymous
 * slots from a pool; a hybrid picks a fresh list each day and then spends the
 * pool against it. `known` is the count the shared table supplies, which only
 * means anything where there is a list at all -- a prepared caster's spellbook
 * is not slot-derived, and the workbook's newer revision blanked that column
 * for them.
 */
export const PREP_STYLES = [
  { key: 'prepared', label: 'Prepared', slots: 'named', list: 'none', known: false },
  { key: 'spontaneous', label: 'Spontaneous', slots: 'pool', list: 'fixed', known: true },
  { key: 'hybrid', label: 'Hybrid', slots: 'pool', list: 'daily', known: true },
];

export const PREP_STYLE_KEYS = PREP_STYLES.map((s) => s.key);

/** One preparation style by key, defaulting to prepared. */
export function prepStyle(key) {
  const want = String(key || '').trim().toLowerCase();
  return PREP_STYLES.find((s) => s.key === want) || PREP_STYLES[0];
}

/**
 * Where the magic comes from. Descriptive except for the vocabulary it picks:
 * the workbook renamed its own column headers off this cell, and an alchemist
 * brews extracts rather than casting spells.
 */
export const CASTING_SOURCES = [
  { key: 'arcane', label: 'Arcane', one: 'Spell', many: 'Spells' },
  { key: 'divine', label: 'Divine', one: 'Spell', many: 'Spells' },
  { key: 'occult', label: 'Occult', one: 'Spell', many: 'Spells' },
  { key: 'alchemy', label: 'Alchemy', one: 'Extract', many: 'Extracts' },
];

export const CASTING_SOURCE_KEYS = CASTING_SOURCES.map((s) => s.key);

/** What this source calls the thing it makes, singular and plural. */
export function castingNoun(source) {
  const want = String(source || '').trim().toLowerCase();
  return CASTING_SOURCES.find((s) => s.key === want) || CASTING_SOURCES[0];
}

/**
 * Bonus slots from a high casting stat, per spell level.
 *
 * The sheet's own form, kept as written: one extra at a modifier equal to the
 * spell level, and one more for every four beyond it. Zero at level 0 -- a
 * high stat never grants bonus cantrips.
 */
export function bonusSpellSlots(statMod, spellLevel) {
  const level = Number(spellLevel) || 0;
  if (level === 0) return 0;
  return Math.max(Math.ceil(((Number(statMod) || 0) - level + 1) / 4), 0);
}

/**
 * Whether a stat is high enough to cast at a spell level at all.
 *
 * The score, not the modifier: 10 + the spell level, so an 11 reaches 1st and
 * a 19 reaches 9th. The sheet took the better of the block's two stats.
 */
export function castableAt(score, spellLevel) {
  return (Number(score) || 0) - 10 >= (Number(spellLevel) || 0);
}

/* ------------------------------------------------------------------ *
 * Item crafting.
 *
 * The workbook's Item Crafting tab is a small spreadsheet calculator:
 *
 *   speed/day    = 1000 + the speed increases below it        (C2)
 *   base cost    = 50% / 33% / 25% of market value            (F2 -> G2)
 *   compounding  = PRODUCT(1 - reduction/100)                 (F12)
 *   craft cost   = CEILING(value x base x compounding, 1)     (I4)
 *   final sale   = zero profit ? cost : MAX(value x (1 - discount), cost)
 *   days         = CEILING(value / speed per day, 1)
 *
 * Those rules live here; the model owns the live values and the posts.
 * ------------------------------------------------------------------ */

/** Base-cost presets offered by the sheet's own dropdown. */
export const CRAFT_BASE_COSTS = [
  { label: 'Standard (half market)', percent: 50 },
  { label: 'Third cost', percent: 33 },
  { label: 'Quarter cost', percent: 25 },
];

/** Progress per day before any increases -- the constant in the sheet's C2. */
export const CRAFT_BASE_SPEED = 1000;

/** Each toggled crafting bonus on Bryva's sheet is worth x2 (COUNTIF x 2). */
export const CRAFT_SPEED_MULTIPLIER = 2;

/** A bypassed crafting requirement raises the DC by 5 (the standard rule). */
export const CRAFT_DC_PER_BYPASS = 5;

export const CRAFT_SPEED_KINDS = [['flat', '+ / day'], ['multiplier', 'x speed']];
export const CRAFT_CHECK_MODES = [['take10', 'Take 10'], ['take20', 'Take 20'], ['manual', 'Rolled']];

/**
 * What the daily progress is measured against.
 *
 * Crafting time runs off the item's **base price** -- the sheet divided by
 * ItemValue, and Pathfinder measures progress in gp of the item's price, not
 * of what the crafter paid. The crafting-cost basis is offered for tables that
 * house-rule it the other way.
 */
export const CRAFT_TIME_BASES = [['value', 'Base price'], ['cost', 'Crafting cost']];

/**
 * Base cost as a fraction of market value.
 *
 * The sheet's G2 maps its three dropdown entries to exact fractions -- 33%
 * means a true third, not 0.33 -- so a 200,000 item costs 66,667 and not
 * 66,000. Anything else is taken at face value.
 */
export function craftingFraction(percent) {
  const p = Number(percent) || 0;
  if (p === 50) return 1 / 2;
  if (p === 33) return 1 / 3;
  if (p === 25) return 1 / 4;
  return p / 100;
}

/**
 * Progress per day: flat increases add to the base, then the multipliers
 * apply.
 *
 * `stacking` is the campaign's rule for several multipliers. `add` is the
 * game's own for multiplying twice: each multiplier adds one less than it
 * says, so x2 and x2 and x2 make x4 (1 + 1 + 1 + 1) and x2 and x3 make x4.
 * `multiply` takes them as said: three x2 make x8. A multiplier of 0 or
 * less is left out.
 *
 * Rows carry `valueNum`, the resolved number the model wrote for a field a
 * player may have typed as a formula.
 */
export function craftingSpeed(base, increases = [], stacking = 'add') {
  const on = increases.filter((s) => s.enabled !== false);
  const amount = (s) => Number(s.valueNum ?? s.value) || 0;
  const flat = on.filter((s) => s.kind !== 'multiplier').reduce((t, s) => t + amount(s), 0);
  const mults = on.filter((s) => s.kind === 'multiplier').map(amount).filter((m) => m > 0);
  const mult = stacking === 'multiply'
    ? mults.reduce((t, m) => t * m, 1)
    : mults.reduce((t, m) => t + m - 1, 1);
  return Math.max(0, ((Number(base) || 0) + flat) * (mult > 0 ? mult : 1));
}

/**
 * The crafting post as a template: a word in square brackets is filled in
 * from the project. A crafter's own template (`crafting.postTemplate`) takes
 * its place.
 */
export const CRAFT_POST_TEMPLATE = [
  '**Crafting**: [item]',
  '**Crafter**: [crafter]',
  '**Value**: [value] [currency]',
  '**Cost**: [cost] [currency]',
  '**Profit**: [profit]',
  '**DC**: [dc]',
  '**Check**: [check]',
  '**Time to Completion**: [days] ([exact]) days',
  '**Resources used:** [resources]',
  '**Notes/Description**: [notes]',
].join('\n');

/** What a post template can name, with what each stands for. */
export const CRAFT_POST_WORDS = [
  ['item', 'the project\u2019s name'], ['crafter', 'who made it'], ['value', 'base price'], ['cost', 'crafting cost'],
  ['profit', 'profit, or No Profit'], ['sale', 'sale price'], ['dc', 'the DC and what moved it'], ['check', 'the crafting check'],
  ['days', 'days, rounded up'], ['exact', 'days, exact'], ['resources', 'resources used'], ['notes', 'notes'],
  ['currency', 'the currency'], ['buyer', 'the buyer’s character'], ['player', 'the buyer’s player'],
  ['remaining', 'gold or mana remaining'], ['speed', 'progress per day'],
];

/**
 * Fill a post template. A word it does not know is left as written. An empty
 * `[currency]` takes the space before it along. `without` names words whose
 * whole lines are left out: an item kept has no profit or sale to report.
 */
export function fillPost(template, values, without = []) {
  const gone = new Set(without);
  const word = /\[([a-z]+)\]/gi;
  return String(template ?? '').split('\n')
    .filter((line) => ![...line.matchAll(word)].some((m) => gone.has(m[1].toLowerCase())))
    .map((line) => line.replace(/( ?)\[([a-z]+)\]/gi, (all, space, name) => {
      const key = name.toLowerCase();
      if (!Object.hasOwn(values, key)) return all;
      const text = String(values[key] ?? '');
      return key === 'currency' && text === '' ? '' : `${space}${text}`;
    }))
    .join('\n');
}

/* ------------------------------------------------------------------ *
 * Merged cells in a player-written table.
 *
 * A template's tables stay a plain rectangular grid -- one value per cell,
 * nothing about layout stored beside it -- so a merge is written *in* the cell
 * that disappears: `-----` says "I belong to the cell on my left" and `|||||`
 * says "I belong to the cell above me". The spans are worked out from that
 * every time the table is drawn, which means a merge survives adding a row,
 * deleting a column and an export/import without any bookkeeping to go stale.
 *
 * Three or more of the character, so the single "-" the sheets use for "none"
 * (Bryva's spell-school table is full of them) is ordinary content.
 * ------------------------------------------------------------------ */

export const MERGE_LEFT = /^-{3,}$/;
export const MERGE_UP = /^\|{3,}$/;

/**
 * Which cells of a grid are drawn, and how far each one reaches.
 *
 * Returns a same-shaped grid of `{colspan, rowspan}` for the cells that are
 * drawn and `null` for the ones absorbed into a neighbour.
 *
 * A block only grows while it stays rectangular: the row below is taken only
 * if its cell in the block's own column points up and every other cell of it
 * points somewhere inside the block. So an L-shaped run of markers merges as
 * far as it can and leaves the rest showing -- a stray marker renders as the
 * text it is, which is the clearest way to say it did not attach to anything.
 */
export function mergeLayout(grid) {
  const height = grid.length;
  const width = Math.max(0, ...grid.map((r) => r.length));
  const text = (r, c) => {
    const v = grid[r]?.[c];
    return v === null || v === undefined ? '' : String(v).trim();
  };
  // A marker in the first column has nothing to its left, and one in the first
  // row has nothing above: those are cells holding dashes, not merges.
  const left = (r, c) => c > 0 && MERGE_LEFT.test(text(r, c));
  const up = (r, c) => r > 0 && MERGE_UP.test(text(r, c));

  const spans = Array.from({ length: height }, () => new Array(width).fill(null));
  const taken = Array.from({ length: height }, () => new Array(width).fill(false));

  for (let r = 0; r < height; r++) {
    for (let c = 0; c < width; c++) {
      if (taken[r][c]) continue;
      let colspan = 1;
      while (c + colspan < width && !taken[r][c + colspan] && left(r, c + colspan)) colspan += 1;

      const absorbs = (rr) => {
        if (!up(rr, c)) return false;
        for (let i = 0; i < colspan; i += 1) {
          if (taken[rr][c + i]) return false;
          if (i > 0 && !up(rr, c + i) && !left(rr, c + i)) return false;
        }
        return true;
      };
      let rowspan = 1;
      while (r + rowspan < height && absorbs(r + rowspan)) rowspan += 1;

      for (let rr = r; rr < r + rowspan; rr += 1) {
        for (let cc = c; cc < c + colspan; cc += 1) taken[rr][cc] = true;
      }
      spans[r][c] = { colspan, rowspan };
    }
  }
  return spans;
}

/**
 * Parse a damage-ish expression into dice terms plus a flat part.
 *
 * "2d6 + con.mod" → dice {6:2}, flat = con.mod evaluated by `evaluate`.
 * Parenthesised fragments are kept aside as notes ("4d6 (8d6)" keeps "(8d6)").
 */
export function parseDiceExpr(text, evaluate) {
  const notes = [];
  let s = minusSign(text).replace(/\([^)]*\)/g, (m) => { notes.push(m.trim()); return ' '; });
  const formula = typeof evaluate === 'function' && evaluate !== Number;
  // A bare name whose value is dice text -- `[[kinetic.fist.simple crit]]` --
  // is spliced in as those dice before they are read, as the session roller
  // does. Evaluated as a number it came to nothing and said nothing.
  if (formula) s = spliceDiceNames(s, evaluate, { pad: true });
  const dice = {};
  // `d6` is one die, as everywhere else on the sheet. Bounded on both sides so
  // `speed30` or `wand4` is a name and not a die.
  s = s.replace(/([+-]?)\s*(?<![\w.])(\d*)\s*d\s*(\d+)(?![\w.])/gi, (m, sign, n, d) => {
    const k = Number(d);
    dice[k] = (dice[k] || 0) + (sign === '-' ? -1 : 1) * Number(n || 1);
    return ' ';
  });
  // Whatever remains is a plain number or a sandbox formula.
  const rem = s.replace(/\+\s*(?=\+|$)/g, '').replace(/^\s*[+]\s*/, '').trim()
    .replace(/[+\s]+$/, '');
  let flat = 0;
  let error = null;
  if (rem) {
    try {
      // With no formula reader the rest is plain arithmetic signs and digits,
      // spaces and all: `2d6 - 1` is a minus one, not nothing.
      flat = Math.floor(Number(formula ? evaluate(rem) : Number(rem.replace(/\s+/g, ''))) || 0);
    } catch (err) {
      error = err.message;
    }
  }
  return { dice, flat, notes, error };
}

/**
 * A weapon's crit multiplier however it was saved -- 3, "3", "x3", "×3" --
 * as the number it is, never below ×2. The weapon's damage, the Roll20 copy
 * and the Stat Block all read it here.
 */
export function critMultOf(value) {
  const m = String(value ?? '').match(/(\d+)/);
  return Math.max(2, m ? Number(m[1]) : 2);
}

/**
 * A threat as printed -- "19-20/×3", "18–20", "x4" -- as the lowest roll that
 * threatens and the multiplier, `{ from, mult }`: 20 and ×2 where it says
 * neither. The Roll20 copy reads a companion's crit column with it, and the
 * monster reader the crit part of a damage line.
 */
export function readCrit(text) {
  const s = String(text ?? '');
  const range = s.match(/(\d+)\s*[-–]\s*20/);
  return {
    from: range ? Math.min(20, Math.max(2, Number(range[1]))) : 20,
    mult: critMultOf(s.match(/[x×*]\s*(\d+)/i)?.[1]),
  };
}

/** A threat range (its lowest roll) and multiplier as a short line writes them: "19-20/x3", "20/x2". */
export const threatText = (from, mult) => `${from < 20 ? `${from}-20` : '20'}/x${mult}`;

/** A typeset minus (U+2212) or dash read as the minus sign it stands for in dice text. */
export const minusSign = (text) => String(text ?? '').replace(/[\u2212\u2013]/g, '-');

/**
 * Bare names in dice text whose value is itself dice ("2d6 + kinetic.fist.simple")
 * spliced in as those dice. A name that is a number, unknown, a function or a
 * die (`d6`) is left for whatever reads the text next. `pad` puts a space
 * either side, for a reader that splits on them.
 */
export function spliceDiceNames(text, value, { pad = false } = {}) {
  return String(text ?? '').replace(/(?<![\w.])[A-Za-z_][\w.]*(?![\w.(])/g, (name) => {
    if (/^d\d+$/i.test(name)) return name;
    try {
      const v = value(name);
      if (typeof v !== 'string' || !DICE_TEXT.test(v)) return name;
      return pad ? ` ${v.trim()} ` : v.trim();
    } catch {
      return name;
    }
  });
}

/**
 * Which attack mode a weapon row's attack type is rolled and penalised as.
 * The weapon rows, the condition layer and the Roll20 export all read it.
 */
export const ATTACK_TYPE_MODE = {
  Melee: 'melee', 'Alt Melee': 'altMelee', Ranged: 'ranged',
  'Alt Ranged': 'altRanged', CMB: 'cmb', 'Alt CMB': 'altCmb',
};

/**
 * What the conditions and buffs of the moment (`conditionState`) do to a
 * weapon row: the attack and damage they move it by, and its own dice
 * stepped along the damage-by-size table by a size change, from the size the
 * weapon already is. The [[…]] riders keep their dice, as the rules leave
 * them. The weapon cards and the Roll20 copy both start from this.
 *
 * `{ modeKey, atkDelta, dmgDelta, grow, sized: { dice, flat } }`; a row the
 * model has not worked out yet (no `calc`) moves by its attack only.
 */
export function weaponMoves(c, w, cs) {
  const { calc } = w;
  const modeKey = ATTACK_TYPE_MODE[w.attackType];
  const atkDelta = (modeKey && cs?.delta?.[modeKey]) || 0;
  const dmgDelta = (calc && cs?.delta?.damage) || 0;
  const grow = (calc && cs?.sizeSteps) || 0;
  const stepped = grow
    ? stepDiceMap(calc.baseDmgDice || {}, grow, w.sizeNow || c.identity?.size)
    : { dice: calc?.baseDmgDice || {}, flat: 0 };
  // Each size step past Colossal (a campaign rule) adds 1d6 to the dice.
  const past = (calc && Object.keys(calc.baseDmgDice || {}).length && cs?.sizePast) || 0;
  const sized = past ? { ...stepped, dice: addDice(stepped.dice, { 6: past }) } : stepped;
  return { modeKey, atkDelta, dmgDelta, grow: grow + past, sized };
}

/** "4d6", "2d8+3", "d6 + 1d4 - 1": a value that is dice text rather than a number. */
export const DICE_TEXT = /^\s*[+-]?\d*d\d+(?:\s*[+-]\s*(?:\d*d\d+|\d+))*\s*$/i;

/** Merge dice maps ({dieSize: count}). */
export function addDice(a, b) {
  const out = { ...a };
  for (const [d, n] of Object.entries(b || {})) {
    out[d] = (out[d] || 0) + n;
    if (!out[d]) delete out[d];
  }
  return out;
}

/** "12d8+2d6" from a dice map, largest die first. */
export function diceString(dice, flat = 0) {
  const parts = Object.entries(dice || {})
    .filter(([, n]) => n)
    .sort((a, b) => Number(b[0]) - Number(a[0]))
    .map(([d, n]) => `${n < 0 ? '-' : ''}${Math.abs(n)}d${d}`);
  let out = parts.join('+').replace(/\+-/g, '-');
  if (flat) out += out ? fmt(flat) : String(flat);
  return out || (flat ? String(flat) : '0');
}

/** Expected value: each XdY averages X × (Y+1)/2. */
export function diceAverage(dice, flat = 0) {
  const avg = Object.entries(dice || {})
    .reduce((t, [d, n]) => t + n * ((Number(d) + 1) / 2), 0) + (Number(flat) || 0);
  return Math.round(avg * 10) / 10;
}

/**
 * How heavy a piece of armour is, from its Type cell: 0 for none or
 * unarmoured, 1 light, 2 medium, 3 heavy. Read from the word, so the
 * workbook's "Medium" and a typed "heavy armor" both answer.
 */
export const ARMOR_TYPES = ['Light', 'Medium', 'Heavy', 'Unarmored'];

/** To hit with a weapon the character is not proficient with. */
export const NONPROFICIENT_ATTACK = -4;
export function armorCategory(type) {
  const t = String(type ?? '').toLowerCase();
  if (/\bheavy\b/.test(t)) return 3;
  if (/\bmedium\b/.test(t)) return 2;
  if (/\blight\b/.test(t)) return 1;
  return 0;
}

/**
 * Armour for a creature that is not a Medium humanoid: what the armour
 * table's price and weight are multiplied by at each size, for a humanoid
 * (`cost`) and for a non-humanoid such as a horse (`bardingCost`).
 */
export const ARMOR_SIZE_FACTORS = Object.fromEntries([
  ['Fine', 0.5, 1, 0.1], ['Diminutive', 0.5, 1, 0.1], ['Tiny', 0.5, 1, 0.1],
  ['Small', 1, 2, 0.5], ['Medium', 1, 2, 1], ['Large', 2, 4, 2],
  ['Huge', 4, 8, 5], ['Gargantuan', 8, 16, 8], ['Colossal', 16, 32, 12],
].map(([size, cost, bardingCost, weight]) => [size, { cost, bardingCost, weight }]));

/**
 * Active armor + shields, reduced to the numbers the sheet needs.
 *
 * `ac` is the two together, which is all the AC formulas ever wanted. They are
 * also kept apart, because half the rules written about them are about one and
 * not the other -- "your shield bonus to AC", "while wearing no armour" -- and
 * a formula that can only read the sum has to be told the split by hand.
 *
 * `shields` is one number per shield *row*, in the order the rows are kept:
 * what that row is worth while it is being held, and nothing while it is not.
 * So the rows always add up to `shield`, and a row nobody has raised reads
 * zero rather than a bonus the character is not getting.
 */
export function armorParts(c) {
  const armor = c.equipment?.armor?.active ? c.equipment.armor : null;
  // A medium or heavy load caps Dexterity and has a check penalty of its own;
  // the worse of the load's and the armour's applies, never both. `carry.load`
  // is worked out before the AC and skills are (see applyCarry).
  const load = c.carry?.applyLoad === false ? null : LOAD_PENALTIES[c.carry?.load] ?? null;
  const rows = c.equipment?.shields || [];
  // A piece's bonus is what it is made of plus what it is enchanted to: a +1
  // breastplate is a +7 armour bonus, not a +6 with a +1 beside it, so the
  // enhancement goes into the same part and stacks with nothing but itself.
  //
  // Core ABP attunes armour (`c.abpAttune`, see model/campaign.js): an
  // enhancement bonus too, so the piece takes the higher of the two.
  const att = c.abpAttune || null;
  const enhancement = (p, attuned = 0) => Math.max(Number(p?.enhancement) || 0, Number(attuned) || 0);
  const pieceAc = (p, attuned = 0) => (Number(p?.acBonus) || 0) + enhancement(p, attuned);
  const shieldAcs = rows.map((s, i) => (s?.active ? pieceAc(s, att?.shields?.[i]) : 0));
  const shields = rows.filter((s) => s?.active);
  const pieces = armor ? [armor, ...shields] : shields;
  const maxDexes = pieces.map((p) => p.maxDex).filter((v) => v !== null && v !== undefined && v !== '');
  // Attuned clothes are armour with a +0 bonus and the attunement on it.
  const armorAc = armor ? pieceAc(armor, att?.armor) : (Number(att?.clothing) || 0);
  const shieldAc = shieldAcs.reduce((t, n) => t + n, 0);
  const armorMaxDex = maxDexes.length ? Math.min(...maxDexes.map(Number)) : Infinity;
  const armorAcp = pieces.reduce((t, p) => t + (Number(p.acp) || 0), 0);
  return {
    ac: armorAc + shieldAc,
    armor: armorAc,
    shield: shieldAc,
    shields: shieldAcs,
    // The enhancement on its own, which the totals above already include.
    armorEnhancement: armor ? enhancement(armor, att?.armor) : (Number(att?.clothing) || 0),
    shieldEnhancement: rows.reduce((t, s, i) => t + (s?.active ? enhancement(s, att?.shields?.[i]) : 0), 0),
    armorType: armor ? armorCategory(armor.type) : 0,
    maxDex: Math.min(armorMaxDex, load?.maxDex ?? Infinity),
    acp: Math.min(armorAcp, load?.acp ?? 0),
    // The two halves, for saying which one is doing the capping.
    armorMaxDex,
    armorAcp,
    load: load ? c.carry.load : null,
  };
}

/* ------------------------------------------------------------------ *
 * Conditions
 * ------------------------------------------------------------------ */

/**
 * The conditions, with the part of each that is arithmetic.
 *
 * Almost every condition is on or off; only negative levels are counted, so
 * `kind: 'count'` marks the one that is. `mods` are flat penalties to the
 * things the Overview shows, `ability` is a penalty to a score and
 * `abilitySet` a score reduced *to* a value (paralysis takes Dex to 0, which
 * is a −5 modifier and not a −4 penalty). `losesDex` drops the ability bonus
 * to AC and CMD, `speed` multiplies every movement rate, and `notes` carry
 * what no number can say.
 *
 * `group` and `rank` are the two ladders: fear escalates shaken → frightened →
 * panicked and tiredness fatigued → exhausted, and within a ladder the worse
 * condition replaces the lesser rather than stacking with it.
 */
export const CONDITIONS = [
  {
    key: 'blinded',
    label: 'Blinded',
    aliases: ['blind'],
    rule: 'Cannot see: −2 AC, loses its Dexterity bonus to AC, moves at half speed, and takes −4 on Strength- and Dexterity-based skill checks and opposed Perception checks.',
    mods: { ac: -2 },
    losesDex: true,
    speed: 0.5,
    skillsBy: { str: -4, dex: -4 },
    skill: { perception: -4 },
    notes: ['50% miss chance against anything it cannot see', 'cannot run or charge',
      'Perception checks that rely on sight fail outright'],
  },
  {
    key: 'cowering',
    label: 'Cowering',
    aliases: ['cower'],
    rule: 'Frozen with fear: −2 AC and loses its Dexterity bonus to AC.',
    mods: { ac: -2 },
    losesDex: true,
    notes: ['takes no actions'],
  },
  {
    key: 'dazzled',
    label: 'Dazzled',
    rule: 'Overwhelmed by light: −1 on attack rolls and sight-based Perception checks.',
    mods: { attack: -1 },
    skill: { perception: -1 },
    notes: ['the −1 on Perception is for checks that rely on sight'],
  },
  {
    key: 'bleed',
    label: 'Bleed',
    aliases: ['bleeding'],
    kind: 'count',
    rule: 'Takes this much damage at the start of each of its turns. A DC 15 Heal check or any magical healing stops it.',
    notes: ['the session board’s Next turn takes the bleed damage'],
  },
  {
    key: 'fascinated',
    label: 'Fascinated',
    rule: 'Entranced: stands or sits quietly, taking no actions, and takes −4 on skill checks made as reactions, such as Perception.',
    skill: { perception: -4 },
    notes: ['any obvious threat breaks the effect', 'an ally can shake it free as a standard action'],
  },
  {
    key: 'invisible',
    label: 'Invisible',
    rule: 'Unseen: +2 on attack rolls against sighted opponents, which lose their Dexterity bonus to AC against it.',
    mods: { attack: 2 },
    notes: ['the +2 is against opponents that can see', '+20 on Stealth while moving, +40 standing still'],
  },
  {
    key: 'petrified',
    label: 'Petrified',
    aliases: ['petrification', 'stone'],
    group: 'helpless',
    rank: 3,
    rule: 'Turned to stone: unconscious and helpless.',
    abilitySet: { dex: 0 },
    acVsMelee: -4,
    speed: 0,
    notes: ['broken pieces are missing when the creature returns to flesh'],
  },
  {
    key: 'disabled',
    label: 'Disabled',
    rule: 'At exactly 0 hit points: a single move or standard action each round, and a strenuous action deals 1 damage.',
    notes: ['a standard action or anything strenuous takes 1 damage afterwards, unless it heals'],
  },
  {
    key: 'stable',
    label: 'Stable',
    rule: 'Dying but no longer losing hit points: unconscious until healed.',
    notes: ['makes a DC 10 Constitution check each hour to become conscious and disabled'],
  },
  {
    key: 'deafened',
    label: 'Deafened',
    aliases: ['deaf'],
    rule: 'Cannot hear: −4 on initiative, automatic failure on Perception checks based on sound.',
    mods: { initiative: -4 },
    notes: ['20% spell failure on spells with verbal components'],
  },
  {
    key: 'energyDrain',
    label: 'Energy Drain',
    aliases: ['energy drain', 'negative levels'],
    kind: 'count',
    rule: 'Each negative level is a cumulative −1 on ability checks, attack rolls, combat maneuver checks, CMD, saving throws and skill checks, and −5 current and total hit points.',
    mods: {
      attack: -1, saves: -1, skills: -1, abilityChecks: -1, cmd: -1, hp: -5,
    },
    notes: ['−1 effective level for every level-dependent variable, spellcasting included',
      'no prepared spells or slots are lost',
      'dies when negative levels equal or exceed total Hit Dice'],
  },
  {
    key: 'entangled',
    label: 'Entangled',
    rule: 'Ensnared: −2 on attack rolls, −4 Dexterity, and movement at half speed.',
    mods: { attack: -2 },
    ability: { dex: -4 },
    speed: 0.5,
    notes: ['cannot run or charge'],
  },
  {
    key: 'fatigued',
    label: 'Fatigued',
    aliases: ['fatigue'],
    group: 'fatigue',
    rank: 1,
    rule: 'Worn out: −2 Strength and −2 Dexterity, and no running or charging.',
    ability: { str: -2, dex: -2 },
    notes: ['cannot run or charge', 'further fatigue makes it exhausted'],
  },
  {
    key: 'exhausted',
    label: 'Exhausted',
    group: 'fatigue',
    rank: 2,
    rule: 'Spent: −6 Strength, −6 Dexterity, and movement at half speed.',
    ability: { str: -6, dex: -6 },
    speed: 0.5,
    notes: ['cannot run or charge', 'an hour of rest brings it back to fatigued'],
  },
  {
    key: 'shaken',
    label: 'Shaken',
    group: 'fear',
    rank: 1,
    rule: 'Afraid: −2 on attack rolls, saving throws, skill checks and ability checks.',
    mods: {
      attack: -2, saves: -2, skills: -2, abilityChecks: -2,
    },
  },
  {
    key: 'frightened',
    label: 'Frightened',
    group: 'fear',
    rank: 2,
    rule: 'Fleeing: −2 on attack rolls, saving throws, skill checks and ability checks, and it must flee the source.',
    mods: {
      attack: -2, saves: -2, skills: -2, abilityChecks: -2,
    },
    notes: ['must flee from the source of its fear while it can'],
  },
  {
    key: 'panicked',
    label: 'Panicked',
    group: 'fear',
    rank: 3,
    rule: 'Routed: −2 on saving throws, skill checks and ability checks; it drops what it holds and runs.',
    mods: { saves: -2, skills: -2, abilityChecks: -2 },
    notes: ['drops everything held and flees at top speed', 'cowers if it is cornered'],
  },
  {
    key: 'grappled',
    label: 'Grappled',
    aliases: ['grapple'],
    rule: 'Held: −4 Dexterity, −2 on attack rolls and combat maneuvers, and it cannot move.',
    mods: { attack: -2 },
    ability: { dex: -4 },
    speed: 0,
    notes: ['the −2 does not apply to grapple or escape attempts',
      'no actions needing two hands, and casting needs a concentration check'],
  },
  {
    key: 'pinned',
    label: 'Pinned',
    rule: 'Bound tightly: an additional −4 AC, flat-footed, and unable to move.',
    mods: { ac: -4 },
    losesDex: true,
    speed: 0,
    notes: ['only verbal, mental and purely defensive actions'],
  },
  {
    key: 'helpless',
    label: 'Helpless',
    group: 'helpless',
    rank: 1,
    rule: 'Paralyzed, bound, sleeping or unconscious: Dexterity counts as 0, and melee attacks against it gain +4.',
    abilitySet: { dex: 0 },
    acVsMelee: -4,
    notes: ['can be coup de graced'],
  },
  {
    key: 'paralyzed',
    label: 'Paralyzed',
    aliases: ['paralysed'],
    group: 'helpless',
    rank: 3,
    rule: 'Frozen in place: Strength and Dexterity count as 0, and it is helpless.',
    abilitySet: { str: 0, dex: 0 },
    acVsMelee: -4,
    speed: 0,
    notes: ['helpless: melee attacks against it gain +4 and it can be coup de graced',
      'purely mental actions only'],
  },
  {
    key: 'prone',
    label: 'Prone',
    rule: 'On the ground: −4 on melee attack rolls, −4 AC against melee and +4 AC against ranged.',
    mods: { melee: -4 },
    acVsMelee: -4,
    acVsRanged: 4,
    notes: ['no ranged weapons but the crossbow', 'standing up provokes'],
  },
  {
    key: 'sickened',
    label: 'Sickened',
    rule: 'Ill: −2 on attack rolls, weapon damage rolls, saving throws, skill checks and ability checks.',
    mods: {
      attack: -2, damage: -2, saves: -2, skills: -2, abilityChecks: -2,
    },
  },
  {
    key: 'stunned',
    label: 'Stunned',
    rule: 'Reeling: −2 AC and it loses its Dexterity bonus to AC.',
    mods: { ac: -2 },
    losesDex: true,
    notes: ['drops everything held and takes no actions'],
  },
  {
    key: 'flatFooted',
    label: 'Flat-footed',
    rule: 'Caught unaware: loses its Dexterity bonus to AC and CMD, and cannot make attacks of opportunity.',
    losesDex: true,
  },
  {
    key: 'staggered',
    label: 'Staggered',
    rule: 'Barely functioning: a single move or standard action each round, not both.',
    notes: ['may still take free, swift and immediate actions'],
  },
  {
    key: 'nauseated',
    label: 'Nauseated',
    rule: 'Retching: a single move action each round and nothing else.',
    notes: ['no attacks, no spells, no concentration'],
  },
  {
    key: 'dazed',
    label: 'Dazed',
    rule: 'Stupefied: takes no actions, but suffers no penalty to AC.',
  },
  {
    key: 'confused',
    label: 'Confused',
    rule: 'Unable to tell friend from foe: acts randomly each round.',
    notes: ['attacks whoever damaged it most recently, whatever the roll says'],
  },
  {
    key: 'unconscious',
    label: 'Unconscious',
    group: 'helpless',
    rank: 2,
    rule: 'Knocked out and helpless: Dexterity counts as 0 and melee attacks against it gain +4.',
    abilitySet: { dex: 0 },
    acVsMelee: -4,
    speed: 0,
    notes: ['helpless: it can be coup de graced'],
  },
];

/** The conditions the sheets themselves carry; the rest are there to be added. */
export const SHEET_CONDITIONS = ['blinded', 'cowering', 'dazzled', 'deafened',
  'energyDrain', 'entangled', 'exhausted', 'fatigued', 'frightened', 'grappled',
  'helpless', 'panicked', 'paralyzed', 'pinned', 'prone', 'shaken', 'sickened',
  'stunned'];

/**
 * How a condition picker shelves the catalogue: one shelf per kind of trouble,
 * so twenty-odd conditions read as six short columns rather than one long list.
 * (`group` above is the supersession ladder, a different thing.)
 */
export const CONDITION_CATS = ['Fear', 'Worn down', 'Held', 'Addled', 'Senses', 'Footing', 'Hurt'];
const CONDITION_CAT_KEYS = {
  Fear: ['shaken', 'frightened', 'panicked', 'cowering'],
  'Worn down': ['fatigued', 'exhausted', 'sickened', 'nauseated', 'energyDrain'],
  Held: ['grappled', 'pinned', 'entangled', 'helpless', 'paralyzed', 'petrified'],
  Addled: ['dazed', 'staggered', 'stunned', 'confused', 'fascinated', 'unconscious'],
  Senses: ['blinded', 'dazzled', 'deafened', 'invisible'],
  Footing: ['prone', 'flatFooted'],
  Hurt: ['bleed', 'disabled', 'stable'],
};
for (const [cat, keys] of Object.entries(CONDITION_CAT_KEYS)) {
  for (const key of keys) {
    const cond = CONDITIONS.find((x) => x.key === key);
    if (cond) cond.cat = cat;
  }
}

/**
 * The numeric dials a buff can turn, in the order a buff editor shows them.
 * Each key is one the condition totals already sum, so a ticked buff rides the
 * same machinery as a ticked condition -- every "now" number moves with it.
 */
export const BUFF_MOD_KEYS = [
  ['attack', 'Attack'], ['damage', 'Damage'], ['ac', 'AC'],
  ['saves', 'Saves'], ['skills', 'Skills'], ['initiative', 'Init'],
];

/**
 * What a ticked buff gives each turn, each a number or a formula: applied by
 * the session board's Next turn or End turn (`turnAt`).
 */
export const BUFF_TURN_KEYS = [
  ['turnHeal', 'Healing each turn'], ['turnTempHp', 'Temporary hit points each turn'],
];

/**
 * Everything else a buff can point an extra bonus at, beyond the six standing
 * dials. Most are further channels through the condition totals; the special
 * ones are documented where they are applied:
 *  - an ability score rides the totals' ability block, so the raised score
 *    cascades into everything built on its modifier;
 *  - `size` is steps larger (+1 = one size up) and unpacks into the four
 *    numbers a step moves -- attack and AC by the size modifier, CMB and CMD
 *    by the special size modifier -- linear per step, which is exact within
 *    a step of Medium and an approximation past Huge. Reach and damage dice
 *    are the player's to move (the Damage dial, a weapon's dice).
 *  - `dc` and `essence` are shown where DCs and the essence pool are read
 *    (the strip's cards); they do not re-run investment or slot math.
 */
export const BUFF_TARGETS = [
  ['melee', 'Melee attacks'],
  ['ranged', 'Ranged attacks'],
  ['cmb', 'CMB'],
  ['cmd', 'CMD'],
  ['fortitude', 'Fortitude'],
  ['reflex', 'Reflex'],
  ['will', 'Will'],
  ['dc', 'Save DCs'],
  ['abilityChecks', 'Ability checks'],
  ['hp', 'Max hit points'],
  ['speed', 'Speed (ft)'],
  ['str', 'Strength'], ['dex', 'Dexterity'], ['con', 'Constitution'],
  ['int', 'Intelligence'], ['wis', 'Wisdom'], ['cha', 'Charisma'],
  ['essence', 'Essence pool'],
  // Size bonus types, per the rules: within a type only the largest increase
  // counts, but the types stack with each other. True changes the size
  // (attack, AC, CMB, CMD and the damage dice); effective is "treated as
  // larger", which reaches the damage dice alone. The stacking kind is for
  // the odd item that makes size effects stack outright -- wraps of
  // suppressed size -- it sums with everything and carries the full true
  // bundle. The result caps at Colossal whatever the mix, unless the
  // campaign allows sizes past it (see conditionState's `sizePast`).
  ['size', 'True size (+1 = one larger)'],
  ['sizeEffective', 'Effective size (dice only)'],
  ['sizeStacking', 'Size (stacking)'],
];

const CONDITION_INDEX = new Map();
for (const cond of CONDITIONS) {
  for (const name of [cond.key, cond.label, ...(cond.aliases || [])]) {
    CONDITION_INDEX.set(String(name).toLowerCase().replace(/[^a-z0-9]/g, ''), cond);
  }
}

/**
 * The catalogue entry for a name the character stores.
 *
 * The workbooks label these themselves ("Fatigue", "Energy Drain", "Grapple"),
 * and those labels are what the export and the sheet's own named ranges use, so
 * the stored key is left alone and matched loosely instead.
 */
export function conditionInfo(name) {
  return CONDITION_INDEX.get(String(name || '').toLowerCase().replace(/[^a-z0-9]/g, '')) || null;
}

/** How many of a condition are on: negative levels count, the rest are flags. */
export function conditionCount(info, value) {
  if (info?.kind === 'count') return Math.max(0, Math.round(Number(value) || 0));
  return value === true || Number(value) > 0 ? 1 : 0;
}

/**
 * Everything a set of active conditions does, added up.
 *
 * `active` is `[{ info, count }]`. Penalties from different conditions stack,
 * which is the general rule; the two ladders do not, so only the worst member
 * of each group counts and the others are returned as `superseded` for the UI
 * to grey out. Speed takes the harshest multiplier rather than a product --
 * entangled and exhausted together is half speed, not a quarter.
 */
/**
 * Which channels of the condition totals reach each number. A key's move is
 * the sum of its channels, what reaches it through the abilities it is built
 * on (abilityMoves), and -- for the two CMDs -- every AC penalty (see
 * acPenaltyToCmd). conditionState sums by this, and the breakdown names each
 * source's share by it, so the two cannot disagree about what reaches what.
 */
export const CONDITION_CHANNELS = {
  melee: ['attack', 'melee'], altMelee: ['attack', 'melee'],
  ranged: ['attack', 'ranged'], altRanged: ['attack', 'ranged'],
  cmb: ['attack', 'cmb'], altCmb: ['attack', 'cmb'],
  // `ac` is every armour class. A typed buff's bonus that misses one is on
  // the channels of the ones it reaches instead (spreadTypedAc).
  ac: ['ac', 'acOnly'], touch: ['ac', 'touch'], flatFooted: ['ac', 'flatFooted'],
  cmd: ['cmd', 'cmdOnly'], ffCmd: ['cmd'],
  fortitude: ['saves', 'fortitude'], reflex: ['saves', 'reflex'], will: ['saves', 'will'],
  initiative: ['initiative'],
  skills: ['skills'], abilityChecks: ['abilityChecks'], damage: ['damage'], hp: ['hp'],
  // Display-level channels: shown where DCs and the essence pool are read.
  dc: ['dc'], essence: ['essence'],
};

/** The numbers every AC penalty reaches as well: "any penalties to a creature's AC also apply to its CMD". */
export const AC_PENALTY_KEYS = new Set(['cmd', 'ffCmd']);

/**
 * What one condition or buff's AC penalty does to CMD, per count: its AC
 * penalty, unless it says what it does to CMD itself -- one that does has
 * already said, and adding its AC penalty too would count one rule twice
 * (the size rows are the case that matters, where the AC change is the size
 * modifier and CMD carries it the other way round).
 */
export function acPenaltyToCmd(info) {
  if (info?.mods?.cmd !== undefined) return 0;
  const ac = Number(info?.mods?.ac) || 0;
  return ac < 0 ? ac : 0;
}

export function conditionTotals(active) {
  const worst = new Map();
  for (const { info } of active) {
    if (!info?.group) continue;
    const held = worst.get(info.group);
    if (!held || (info.rank || 0) > (held.rank || 0)) worst.set(info.group, info);
  }

  const counted = [];
  const superseded = [];
  for (const entry of active) {
    const beaten = entry.info?.group && worst.get(entry.info.group) !== entry.info;
    (beaten ? superseded : counted).push(entry);
  }

  const mods = {
    attack: 0, melee: 0, ranged: 0, damage: 0, ac: 0, cmb: 0, cmd: 0,
    saves: 0, fortitude: 0, reflex: 0, will: 0, dc: 0,
    skills: 0, abilityChecks: 0, initiative: 0, hp: 0, essence: 0, speedFt: 0,
  };
  const ability = {};
  const abilitySet = {};
  let losesDex = false;
  let speed = 1;
  let acVsMelee = 0;
  let acVsRanged = 0;
  // Skill penalties keyed by the skill's ability (blinded: Str and Dex) and
  // by the skill itself (dazzled: Perception); see skillConditionDelta.
  const skillsBy = {};
  const skillMods = {};
  // What the AC penalties among these come to, kept apart from the net `ac`:
  // blinded's −2 is −2 CMD as well, and a buff that happens to be raising AC
  // at the same time must not cancel it out (see acPenaltyToCmd).
  let acPenalty = 0;

  for (const { info, count } of counted) {
    const n = Math.max(1, count);
    for (const [key, value] of Object.entries(info.mods || {})) {
      mods[key] = (mods[key] || 0) + value * n;
    }
    acPenalty += acPenaltyToCmd(info) * n;
    for (const [key, value] of Object.entries(info.ability || {})) {
      ability[key] = (ability[key] || 0) + value * n;
    }
    for (const [key, value] of Object.entries(info.abilitySet || {})) {
      abilitySet[key] = Math.min(abilitySet[key] ?? Infinity, value);
    }
    for (const [key, value] of Object.entries(info.skillsBy || {})) skillsBy[key] = (skillsBy[key] || 0) + value * n;
    for (const [key, value] of Object.entries(info.skill || {})) skillMods[key] = (skillMods[key] || 0) + value * n;
    if (info.losesDex) losesDex = true;
    if (info.speed !== undefined) speed = Math.min(speed, info.speed);
    acVsMelee += (info.acVsMelee || 0) * n;
    acVsRanged += (info.acVsRanged || 0) * n;
  }

  return {
    mods, ability, abilitySet, losesDex, speed, acVsMelee, acVsRanged, acPenalty,
    skillsBy, skillMods, counted, superseded,
  };
}

/** A skill row's key for a condition's per-skill penalty: "Perception" is `perception`. */
export const skillConditionKey = (name) => String(name ?? '').toLowerCase().replace(/[^a-z]/g, '');

/**
 * What the ticked conditions and buffs do to one skill row's check: its
 * ability's move, the flat skills channel, a penalty on skills of its ability
 * (blinded's −4 on Strength and Dexterity skills), and one on the skill
 * itself (dazzled's −1 on Perception). The dashboard and the d20 copy both
 * read this.
 */
export function skillConditionDelta(cs, s) {
  if (!cs || !s) return 0;
  const primary = (s.abilities || [])[0];
  const ab = abilityKey(primary);
  return statModDelta(cs.deltas || {}, primary, null) + (cs.delta?.skills || 0)
    + (cs.skillsBy?.[ab] || 0) + (cs.skillMods?.[skillConditionKey(s.name)] || 0);
}

/**
 * Derived stats, declared as data.
 *
 * Each entry names the inputs it depends on and how to compute it. `reconcile`
 * marks stats whose full derivation lived in Google-only formulas we cannot
 * see: for those the importer stores an `offset` capturing everything the
 * sheet added (gear, ABP, traits), so the imported value matches the source
 * sheet exactly while still responding correctly to edits.
 */
/* -------------------------------------------------------------- *
 * Stat recipes
 *
 * What initiative, the saves, the armour classes, CMD and the attacks are
 * made of, line by line. Each DERIVED entry below is the sum of its recipe,
 * and the breakdown shown beside the number (model/breakdown.js) lists the
 * same lines with the reconciliation offset and any forwarded bonus after
 * them -- so the number and the account of it cannot drift apart.
 *
 * A line is { label, value, note, key }; `plain` marks the number a sum
 * starts from (Base 10, a save's base) rather than a bonus laid on it, and
 * `key` names what the line stands for -- a bonus column's own key, or
 * 'base', 'ability', 'sizeMod', 'miscAC', 'miscCMD', 'armor', 'shield', 'bab',
 * 'miscAttack', 'initMisc', 'mythicTier' -- for a reader that lays the same
 * lines out its own way (the Stat Block's AC line), and for the breakdown,
 * which turns the key into the field the line comes from (model/breakdown.js
 * `recipePlace`).
 * -------------------------------------------------------------- */

export const recipePart = (label, value, note = '', key = undefined) => ({
  label, value: Number(value) || 0, note, ...(key ? { key } : null),
});
export const recipePlain = (label, value, note = '', key = 'base') => ({
  label, value: Number(value) || 0, note, plain: true, key,
});
export const sumParts = (parts) => parts.reduce((t, p) => t + p.value, 0);

/**
 * The typed bonus columns of a save or the AC, one line each, as bonusTotal
 * sums them. An ABP pair is one line -- the progression's bonus and the typed
 * one of the same kind are capped together, and two lines adding to more than
 * the total would be a worse answer than one that says so. `filter` drops the
 * columns a flag excludes (touch, flatFooted, cmd).
 */
export function bonusParts(resolved, types, filter = null) {
  const keys = new Set(types.map(([key]) => key));
  const pairs = new Map(ABP_DEFENCE_GROUPS.filter(([abp, typed]) => keys.has(abp) && keys.has(typed)));
  const paired = new Set(pairs.values());
  const out = [];
  for (const [key, label, flags] of types) {
    if (filter && flags && flags[filter] === false) continue;
    if (paired.has(key)) continue;                      // shown with its ABP partner
    const typed = pairs.get(key);
    const value = typed
      ? abpGroupTotal(resolved?.[key], resolved?.[typed])
      : Number(resolved?.[key]) || 0;
    if (!value) continue;
    const other = typed ? Number(resolved?.[typed]) || 0 : 0;
    const name = bonusColumnName(key);
    out.push(recipePart(typed && other ? `${name} + typed` : name, value,
      typed && other ? 'capped together: the progression’s bonus and your own do not stack past the cap' : '', key));
  }
  return out;
}

/** The ability slot a defence or an attack reads, as one line, under any cap the armour sets. */
export function abilityPart(c, stat1, stat2, { cap = Infinity, label = 'ability' } = {}) {
  const raw = statMod(c, stat1, stat2);
  const value = Math.min(cap, raw);
  const names = [stat1, stat2].filter(Boolean).join(' + ') || label;
  return recipePart(names, value, value === raw ? '' : `${raw} before the armor’s maximum Dexterity of ${cap}`, 'ability');
}

/** Initiative: the ability the row names -- Dex unless something says otherwise -- and the flat bonus. */
export function initiativeParts(c) {
  // Amazing Initiative: a bonus equal to the mythic tier, from the 2nd; the
  // tier as effects read it, so Mythic Paragon's +2 counts.
  const tier = Number(c.identity?.mythicTier) || 0;
  return [
    abilityPart(c, c.hp.initAbility || 'Dex', c.hp.initAbility2),
    recipePart('misc', Number(c.hp.initMisc) || 0, '', 'initMisc'),
    ...(tier >= 2 ? [recipePlain('Amazing Initiative', effectiveMythicTier(c), 'mythic tier, from the 2nd', 'mythicTier')] : []),
  ];
}

/** A save: its base off the Classes table, its ability, and its typed bonus columns. */
export function saveParts(c, key) {
  const sv = c.saves?.[key] || {};
  return [
    recipePlain('Base', sv.base, 'from the Classes table'),
    abilityPart(c, sv.stat1, sv.stat2),
    ...bonusParts(sv.bonusesResolved, SAVE_BONUS_TYPES),
    ...customDefenceParts(c, 'saves', key),
  ];
}

/**
 * An armour class: `which` is 'ac', 'touch' or 'flatFooted'. Touch drops the
 * armour-side lines and the columns touch attacks ignore; flat-footed drops
 * the ability (uncanny dodge keeps it) and the columns lost while flat-footed.
 */
export function acParts(c, which = 'ac') {
  const d = c.defenses;
  const worn = armorParts(c);
  const filter = which === 'ac' ? null : which;
  const parts = [recipePlain('Base', 10)];
  if (which !== 'flatFooted') {
    parts.push(abilityPart(c, d.acStat1, d.acStat2, { cap: worn.maxDex }));
  } else if (d.uncannyDodge) {
    parts.push({ ...abilityPart(c, d.acStat1, d.acStat2, { cap: worn.maxDex }), note: 'uncanny dodge keeps it while flat-footed' });
  }
  parts.push(recipePart('size', sizeMod(c), '', 'sizeMod'));
  if (which !== 'touch') {
    parts.push(recipePart('misc AC', d.miscAC, '', 'miscAC'));
    parts.push(recipePart('armor', worn.armor, '', 'armor'));
    parts.push(recipePart('shield', worn.shield, '', 'shield'));
  }
  parts.push(...bonusParts(d.acBonusesResolved, AC_BONUS_TYPES, filter));
  parts.push(...customDefenceParts(c, 'ac', 'value'));
  return parts;
}

/**
 * CMD: 10 + BAB + Str + Dex + the special size modifier (the AC one, the
 * other way round), the AC bonuses CMD is allowed, and every AC penalty
 * there is, whatever column it was typed in -- "any penalties to a
 * creature's AC also apply to its CMD" (see cmdBonusTotal).
 */
export function cmdParts(c) {
  const d = c.defenses;
  return [
    recipePlain('Base', 10),
    recipePart('BAB', c.attack.bab, '', 'bab'),
    recipePart('Str', c.abilities.str.totalMod, '', 'ability'),
    recipePart('Dex', c.abilities.dex.totalMod, '', 'ability'),
    recipePart('special size', sizeModifiers(c.identity.size).special, '', 'sizeMod'),
    recipePart('misc CMD', d.miscCMD, '', 'miscCMD'),
    ...bonusParts(d.acBonusesResolved, AC_BONUS_TYPES, 'cmd'),
    ...AC_BONUS_TYPES.filter(([, , flags]) => flags?.cmd === false).map(([key, label]) => recipePart(
      `${label} penalty`, Math.min(0, Number(d.acBonusesResolved?.[key]) || 0),
      'a penalty to AC applies to CMD whatever type it is', key,
    )),
    ...customDefenceParts(c, 'ac', 'value', { cmdOnlyPenalties: true }),
    recipePart('misc AC penalty', Math.min(0, Number(d.miscAC) || 0),
      'a penalty to AC applies to CMD whatever column it was typed in', 'miscAC'),
  ];
}

/**
 * An attack: BAB, the mode's ability, size (melee and ranged take it as AC
 * does, CMB the special size modifier -- see sizeAttackMod), and the flat bonus.
 */
export function attackParts(c, mode) {
  const m = c.attack.modes?.[mode] || {};
  return [
    recipePart('BAB', c.attack.bab, '', 'bab'),
    abilityPart(c, m.stat1, m.stat2),
    recipePart(/cmb/i.test(mode) ? 'special size' : 'size', sizeAttackMod(c, mode), '', 'sizeMod'),
    recipePart('misc', c.attack.miscBonus, '', 'miscAttack'),
  ];
}

export const DERIVED = [
  {
    key: 'initiative',
    label: 'Initiative',
    deps: ['dex.mod'],
    reconcile: true,
    // The ability the row names -- Dex unless something says otherwise, the
    // workbook's own column for it -- plus a second one where a rule adds
    // it, plus the player's own flat bonus. Everything the workbook summed
    // that this cannot see stays in the offset, as it always did.
    parts: initiativeParts,
  },
  {
    key: 'saves.fortitude.total',
    label: 'Fortitude',
    deps: ['con.mod', 'saves.fortitude.base'],
    reconcile: true,
    parts: (c) => saveParts(c, 'fortitude'),
  },
  {
    key: 'saves.reflex.total',
    label: 'Reflex',
    deps: ['dex.mod', 'saves.reflex.base'],
    reconcile: true,
    parts: (c) => saveParts(c, 'reflex'),
  },
  {
    key: 'saves.will.total',
    label: 'Will',
    deps: ['wis.mod', 'saves.will.base'],
    reconcile: true,
    parts: (c) => saveParts(c, 'will'),
  },
  {
    key: 'defenses.ac',
    label: 'AC',
    deps: ['dex.mod', 'equipment.armor'],
    reconcile: true,
    parts: (c) => acParts(c, 'ac'),
  },
  {
    key: 'defenses.touch',
    label: 'Touch AC',
    deps: ['dex.mod'],
    reconcile: true,
    parts: (c) => acParts(c, 'touch'),
  },
  {
    key: 'defenses.flatFooted',
    label: 'Flat-Footed AC',
    deps: ['equipment.armor'],
    reconcile: true,
    parts: (c) => acParts(c, 'flatFooted'),
  },
  {
    key: 'defenses.cmd',
    label: 'CMD',
    deps: ['str.mod', 'dex.mod', 'attack.bab'],
    reconcile: true,
    // Misc AC is armour-side, so only a penalty typed there carries over.
    parts: cmdParts,
  },
  // Melee and ranged take the size modifier as AC does (a Large creature is
  // -1 to hit); CMB takes the special size modifier, which is the same number
  // the other way round. See `sizeAttackMod`.
  {
    key: 'attack.totalMelee',
    label: 'Melee Attack',
    deps: ['attack.bab', 'str.mod'],
    reconcile: true,
    parts: (c) => attackParts(c, 'melee'),
  },
  {
    key: 'attack.totalRanged',
    label: 'Ranged Attack',
    deps: ['attack.bab', 'dex.mod'],
    reconcile: true,
    parts: (c) => attackParts(c, 'ranged'),
  },
  {
    key: 'attack.totalCmb',
    label: 'CMB',
    deps: ['attack.bab', 'str.mod'],
    reconcile: true,
    parts: (c) => attackParts(c, 'cmb'),
  },
];

// Every entry's number is the sum of its recipe.
for (const d of DERIVED) d.compute = (c) => sumParts(d.parts(c));

/* -------------------------------------------------------------- *
 * Forwarded bonuses
 *
 * A `{saves.will += 2}` written in a class feature has to land somewhere, and
 * "somewhere" is not the same as "any name a formula can read". Reading is
 * free -- every total on the sheet publishes itself -- but writing needs a
 * place to put the number that does not disturb what is already there, and
 * only some totals have one.
 *
 * These do: each is a DERIVED stat, computed from its parts every recompute,
 * so a forwarded amount goes on beside the reconciliation offset and neither
 * one is mistaken for the other. Skills have the same property and are added
 * per character (their names come from the character's own list); max hit
 * points are here too, added the way the mythic bonus is, and carry no
 * derived key because the sheet's HP total is typed rather than computed.
 *
 * An ability score is here too, and is the one that pays for itself twice: it
 * is not a total but the thing a dozen totals are built from, so `str.score`
 * cascades through the modifier into attacks, damage, skills, saves, CMD and
 * carrying capacity without any of them being named. It lands beside the
 * Stats tab build rather than in it -- the build columns go on adding up to
 * the number they add up to.
 * -------------------------------------------------------------- */

/** [name a formula writes to, what to call it, the DERIVED key it lands on]. */
export const FORWARD_STATS = [
  ['initiative', 'Initiative', 'initiative'],
  ['saves.fortitude', 'Fortitude', 'saves.fortitude.total'],
  ['saves.reflex', 'Reflex', 'saves.reflex.total'],
  ['saves.will', 'Will', 'saves.will.total'],
  ['ac.total', 'AC', 'defenses.ac'],
  ['ac.touch', 'Touch AC', 'defenses.touch'],
  ['ac.flatFooted', 'Flat-footed AC', 'defenses.flatFooted'],
  ['ac.cmd', 'CMD', 'defenses.cmd'],
  ['attack.melee', 'Melee attack', 'attack.totalMelee'],
  ['attack.ranged', 'Ranged attack', 'attack.totalRanged'],
  ['attack.cmb', 'CMB', 'attack.totalCmb'],
  ['hp.total', 'Max hit points', null],
  ['str.score', 'Strength', null],
  ['dex.score', 'Dexterity', null],
  ['con.score', 'Constitution', null],
  ['int.score', 'Intelligence', null],
  ['wis.score', 'Wisdom', null],
  ['cha.score', 'Charisma', null],
  // The working score, which is what a bonus that lasts a fight moves: the
  // Stats tab keeps a column for each, and everything derived is built from
  // the temporary one. `{str.score += 2 as temp.size}` has always said this,
  // and still does; `{str.temp += 2 as size}` is the same thing said the way
  // the value is named -- which is the way anyone reading `str.temp` off the
  // sheet would go looking to write it.
  ['str.temp', 'Strength (working score)', null],
  ['dex.temp', 'Dexterity (working score)', null],
  ['con.temp', 'Constitution (working score)', null],
  ['int.temp', 'Intelligence (working score)', null],
  ['wis.temp', 'Wisdom (working score)', null],
  ['cha.temp', 'Charisma (working score)', null],
];

/**
 * Destinations that settle *after* the prose has been read, and so are not a
 * reason to recompute twice.
 *
 * Everything in FORWARD_STATS above is totalled before any prose is looked
 * at, which is why a bonus landing on one costs a second pass. These land on
 * boxes the sheet resolves once the bonuses are already in hand -- the
 * defence lists, the death threshold, the temporary hit points -- so a
 * character whose only forwarded bonus is `{dr.magic += 2}` computes exactly
 * once, as it always did.
 *
 * The five defence boxes are the parts they are written in as well: `dr`,
 * `resistance`, `weakness` and `immune` each take a name after the dot
 * (`{resistance.fire += 5}`), matched rather than listed, because the list is
 * whatever the campaign's energies and material weaknesses turn out to be.
 * See `forwardTargets` for the matching.
 */
export const FORWARD_LATE = [
  /*
   * Size, in steps (+1 = one larger), the three ways a buff's size rows
   * take it: `size` is a true size change (Enlarge Person), `size.effective`
   * is "treated as larger" and reaches the damage dice alone, and
   * `size.stacking` sums with everything. A bonus in a buff's note lands
   * only while the buff is on, as its rows do. Late: the size is applied in
   * the condition layer, which reads after the prose.
   */
  ['size', 'Size, true (+1 = one larger)'],
  ['size.effective', 'Size, effective (damage dice only)'],
  ['size.stacking', 'Size, stacking (wraps & such)'],
  ['actions.standard', 'Standard actions per turn'],
  ['actions.move', 'Move actions per turn'],
  ['actions.swift', 'Swift actions per turn'],
  ['actions.immediate', 'Immediate actions'],
  ['actions.aoo', 'Attacks of opportunity per round'],
  ['defenses.sr', 'Spell resistance'],
  ['defenses.dr', 'Damage reduction, every kind'],
  ['defenses.resistance', 'Energy resistance, every kind'],
  ['defenses.weakness', 'Vulnerability, every kind'],
  ['hp.temp', 'Temporary hit points'],
  ['hp.deathBonus', 'Death threshold'],
  /*
   * A skill point per level, which is what a favoured-class bonus, a human's
   * extra point or a trait grants -- and until now the only way to record one
   * was to type it into the box and let it go stale.
   *
   * Late rather than early: `applyBudget` runs long after the prose has been
   * read, so a bonus landing here is in hand on the same pass and costs no
   * second one.
   *
   * camelCase on purpose. A skill's own destination is `skill.` plus `slug()`,
   * which lowercases everything it touches, so a capital letter is a thing no
   * skill name can ever produce -- and this cannot be shadowed by a homebrew
   * skill somebody calls "Points Per Level".
   */
  ['skill.pointsPerLevel', 'Skill points per level'],
];

/** The defence lists whose parts take a name after the dot. */
export const DEFENCE_PART_FAMILIES = [
  ['dr', 'Damage reduction'],
  ['resistance', 'Energy resistance'],
  ['weakness', 'Vulnerability'],
  ['immune', 'Immunity'],
];

/**
 * Destinations that stand for several at once, so "+2 to all saves" is one
 * token rather than three. `ac` is the three armour classes and not CMD --
 * CMD is a defence, but it is not an armour class and does not move with one.
 */
export const FORWARD_FAMILIES = {
  saves: ['saves.fortitude', 'saves.reflex', 'saves.will'],
  ac: ['ac.total', 'ac.touch', 'ac.flatFooted'],
  attack: ['attack.melee', 'attack.ranged', 'attack.cmb'],
};

/** DERIVED key -> the name a formula forwards to, for the recompute loop. */
export const FORWARD_BY_DERIVED = Object.fromEntries(
  FORWARD_STATS.filter(([, , key]) => key).map(([name, , key]) => [key, name]),
);

/* -------------------------------------------------------------- *
 * The workbook's own vocabulary
 *
 * The template declares some 470 defined names -- StrMod, Fort, MythicTier --
 * and every formula anyone has ever written in one of these characters is
 * written in them. A player porting a rule they already had working should be
 * able to paste it in, so the names they typed for years go on meaning what
 * they meant, and each one is published beside this sheet's own name for the
 * same number.
 *
 * Most of the 470 name a configuration cell (which stat a save uses, which
 * class sits in slot 3) and have no equivalent here; those are deliberately
 * absent rather than guessed at. What is below was checked against the five
 * source workbooks -- each alias holds the same number as the path it points
 * at, in every one of them, ACBonusShield excepted and for a reason set out
 * where it stands -- because an alias that is subtly the wrong number is
 * worse than no alias at all: it works, and it lies.
 *
 * Check the same way before adding one. Guessing gets it wrong more often
 * than not: ACStatsTotal is the subtotal of the AC bonus columns and not the
 * AC, MeleeBonus is the misc attack bonus and not the attack, and a named
 * range can be displaced by a row inserted above it.
 *
 * That check is also why `StrMod` is `str.tempMod` and not `str.mod`. The
 * workbook's modifier is the working one, buffs and damage included, which is
 * the number the rest of its sheet is built from; `str.mod` here is the score
 * before any of that. The obvious mapping is the wrong one.
 *
 * Every alias is PascalCase and has no dot in it, which is what tells one
 * apart from a name of this sheet's own -- see `isSheetAlias`.
 */

/** Aliases every character has, whatever is on it. */
export const SHEET_ALIASES = {
  // Abilities. The workbook only ever declared StrScore, but a player typing
  // DexScore by analogy has guessed the convention right and should be met.
  ...Object.fromEntries(ABILITIES.flatMap((a) => {
    const Ab = a[0].toUpperCase() + a.slice(1);
    return [[`${Ab}Mod`, `${a}.tempMod`], [`${Ab}Score`, `${a}.score`]];
  })),
  TempStrength: 'str.temp',

  CharacterHP: 'hp.total',
  MythicTier: 'mythic.tier',

  Fort: 'saves.fortitude',
  Ref: 'saves.reflex',
  Will: 'saves.will',
  ABPFort: 'saves.fortitude.abpResistance',
  ABPRef: 'saves.reflex.abpResistance',
  ABPWill: 'saves.will.abpResistance',

  ABPDef: 'ac.abpDeflection',
  ABPNat: 'ac.abpNatural',
  ACBonusArmor: 'ac.armor',
  // The template's one shield row. A sheet carrying more than one numbers
  // them -- ACBonusShield1, ACBonusShield2, aliased per character beside the
  // veil slots -- and the inserted rows push the unnumbered name down onto
  // the blank one at the bottom, where it reads 0 however many shields are
  // strapped on. So this is the one alias that means what the name says
  // rather than what the cell holds: on the four workbooks with a single
  // shield row the two are the same number, and on the fifth the cell is an
  // artefact of row insertion that no formula would be written against.
  ACBonusShield: 'ac.shield',

  MSBTotal: 'caster.msb',
  MSDTotal: 'caster.msd',
  EssenceCapTotal1: 'essence.cap',
};

/**
 * `Level` and `BAB` are not here, and neither is any other name that differs
 * from this sheet's only by its capitals: reading is case-insensitive, so
 * `Level` already finds `level` and an entry for it would say nothing.
 */
export const isSheetAlias = (name) => /^[A-Z][A-Za-z0-9]*$/.test(String(name));

/* -------------------------------------------------------------- */

export function abilityKey(name) {
  return String(name || '').trim().toLowerCase().slice(0, 3);
}

/** 'Dex', 'dex' and 'Dexterity' are 'dex'; anything that names no ability is null. */
export function abilityOf(name) {
  const k = abilityKey(name);
  return ABILITIES.includes(k) ? k : null;
}

/**
 * The abilities a two-stat slot is keyed to: the first, and the second only
 * when it names a different one -- Int and Int is Int once. Every reader of a
 * slot (statMod, statModDelta, statScore, a psionic class's ability share)
 * goes through this, so none decides that for itself. Names that are no
 * ability are left out.
 */
export function statKeys(stat1, stat2) {
  const one = abilityKey(stat1);
  const two = abilityKey(stat2);
  return [one, two !== one ? two : null].filter((k) => k && ABILITIES.includes(k));
}

/** Modifier for a stat slot, adding a second stat only when it differs. */
export function statMod(c, stat1, stat2) {
  return statKeys(stat1, stat2).reduce((total, k) => total + c.abilities[k].totalMod, 0);
}

/**
 * The same slot arithmetic as `statMod`, over a map of modifier changes.
 *
 * Conditions move ability modifiers, and what that does to a save or an attack
 * depends on which slots it is keyed to -- so the change has to be summed the
 * way the slot itself is, second stat and all.
 */
export function statModDelta(deltas, stat1, stat2) {
  return statKeys(stat1, stat2).reduce((total, k) => total + (deltas[k] || 0), 0);
}

/**
 * Score for a stat slot: the better of the two rather than their sum.
 *
 * The modifiers add because two casting stats each grant their own bonus slots,
 * but a threshold like "10 + spell level to cast at all" is a question about
 * one score, so the sheet took the higher. Zero when neither names an ability.
 */
export function statScore(c, stat1, stat2) {
  const scores = statKeys(stat1, stat2)
    .map((k) => Number(c.abilities[k].workingScore ?? c.abilities[k].tempScore) || 0);
  return scores.length ? Math.max(...scores) : 0;
}

/**
 * What a size does to the numbers built on it: the size modifier, which AC
 * and attack rolls take as it is (Large −1, Small +1), and the special size
 * modifier, which CMB and CMD take the other way round. Every reader of a
 * size goes through this, so none picks the sign for itself.
 */
export function sizeModifiers(size) {
  const m = SIZE_MODIFIERS[size] ?? 0;
  return { ac: m, attack: m, special: -m };
}

export function sizeMod(c) {
  return sizeModifiers(c.identity.size).ac;
}

/**
 * What size does to one attack slot. An attack roll takes the size modifier
 * as AC does, so a Large creature is -1 to hit and a Small one +1; a combat
 * maneuver takes the special size modifier, the same number the other way
 * round. Melee and ranged used to subtract it as CMB does, which put a Large
 * character 2 above an enlarged Medium one.
 */
export function sizeAttackMod(c, mode) {
  const s = sizeModifiers(c.identity.size);
  return /cmb/i.test(String(mode)) ? s.special : s.attack;
}

/** The six attack slots the sheet keeps, and what to call each one. */
export const ATTACK_MODES = ['melee', 'altMelee', 'ranged', 'altRanged', 'cmb', 'altCmb'];
export const ATTACK_MODE_LABELS = {
  melee: 'Melee', altMelee: 'Alt melee', ranged: 'Ranged',
  altRanged: 'Alt ranged', cmb: 'CMB', altCmb: 'Alt CMB',
};

const MODE_TOTAL_KEYS = { melee: 'totalMelee', ranged: 'totalRanged', cmb: 'totalCmb' };
/** Which stored total an alternate is the alternate of. */
export const ALT_ATTACK_OF = { altMelee: 'melee', altRanged: 'ranged', altCmb: 'cmb' };
/**
 * The DERIVED key each real attack mode's total is stored under -- which is
 * also the key its reconciliation offset is filed against, so a screen that
 * wants to show that offset can find it from the mode alone. Alternates are
 * absent on purpose: an alternate has no offset of its own, it carries the
 * one belonging to the attack it is an alternate of.
 */
export const ATTACK_MODE_KEY = Object.fromEntries(
  Object.entries(MODE_TOTAL_KEYS).map(([mode, key]) => [mode, `attack.${key}`]));

/**
 * The one ability an attack mode is read as running on.
 *
 * A mode may name two, and they add together -- but two colours is no colour
 * at all, so anything that has to pick one takes the first that is set: the
 * primary where both are, and whichever is there where only one is, because a
 * mode filled in the second slot alone still runs on exactly that ability.
 * Empty for a mode that names none, and for one that is not a mode.
 */
export function attackModeAbility(c, mode) {
  const slot = c?.attack?.modes?.[mode];
  if (!slot) return '';
  // "Str" and "Strength" alike: the slot holds whatever the select wrote.
  return abilityOf(slot.stat1) || abilityOf(slot.stat2) || '';
}

/**
 * The total for any attack mode, alternates included.
 *
 * The three the sheet stores are read straight off it, because those carry the
 * reconciliation offset that makes the imported figure come out right. An
 * alternate is the same attack with a different ability in the slot -- same
 * BAB, same misc, same size, same offset -- so it is that total with one
 * modifier swapped for the other rather than a second sum that could drift
 * from it. Null for anything that is not a mode.
 */
export function attackModeTotal(c, mode) {
  const direct = MODE_TOTAL_KEYS[mode];
  if (direct) return Number(c?.attack?.[direct]) || 0;
  const base = ALT_ATTACK_OF[mode];
  if (!base || !c?.attack) return null;
  const modes = c.attack.modes || {};
  return (Number(c.attack[MODE_TOTAL_KEYS[base]]) || 0)
    - statMod(c, modes[base]?.stat1, modes[base]?.stat2)
    + statMod(c, modes[mode]?.stat1, modes[mode]?.stat2);
}
