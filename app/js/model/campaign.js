/**
 * model/campaign.js -- the rules a character is played under.
 *
 * The sheet was built for one table, and that table's rules are built into
 * its arithmetic: a 30-point buy, hero points, mythic tiers that come with
 * level, Automatic Bonus Progression, a level typed in by hand. A `campaign`
 * block on the document lets a character be played under other rules, one
 * switch at a time.
 *
 * The block is sparse. A switch nobody has touched is not written, and reads
 * as the table's rule -- so every document saved before this existed, and
 * every new one, opens under the table's rules with every number where it
 * was. That matters more than tidiness: totals are re-measured on load as the
 * saved figure less what the sheet works out (reconcile.js), so a default
 * that differed from what the sheet used to do would be folded silently into
 * the hidden adjustments on the first load, and turning the rule back on
 * later would count it twice. Flipping a switch while playing is fine: the
 * figure saved after it already agrees with it.
 *
 * Progress is the character's, not the campaign's: the XP and milestones
 * earned (`identity.xp`, `identity.milestones`), the mythic trials completed
 * (`mythic.trials`) and the tier they have been taken to (`mythic.trialTier`)
 * live with the rest of the character. The rules say what they are measured
 * against.
 */
import {
  CORE_PROWESS_LEVELS, MAX_LEVEL, MYTHIC_TIER_LEVEL, attunedBonuses, coreTrialsForTier, isBackgroundSkill, mythicTierGrant,
  tierAtLevel,
} from '../rules.js';
import { skillKey } from './util.js';

/** The table's rules: what a switch reads as until a player sets it. */
export const CAMPAIGN_DEFAULTS = Object.freeze({
  /** Points to spend on ability scores. */
  pointBuy: 30,
  /** Hero points are tracked: the Details panel's counter, and a pool on Trackers. */
  heroPoints: true,
  /**
   * A character may choose to be an antihero: no hero points, and a bonus
   * feat in their place. The choice is the character's (`identity.antihero`);
   * this says whether the campaign offers it.
   */
  antiheroes: false,
  /** Mythic is in play: tiers, mythic hit points, the mythic panels. */
  mythic: true,
  /**
   * Where the mythic tier comes from: `level`, a ladder of the level each
   * tier is reached at (the table's unless `mythicLevels` says otherwise);
   * `trials`, a count of trials completed against so many a tier; or
   * `awarded`, a tier the GM hands out, typed on Feats & Mythic.
   */
  mythicTier: 'level',
  /**
   * Trials a tier takes, unless `mythicTrialSteps` names one tier's own. None
   * (null) is the core rules' table (`coreTrialsForTier`). A rate saved before
   * that table became the default, 1 included, was typed by someone and stays.
   */
  mythicTrialRate: null,
  /**
   * Gestalt: each level takes the best of the classes present on it, on two
   * or more Planner tracks. Off, one class a level -- the Planner's first
   * track -- and each class its own saves and base attack bonus.
   */
  gestalt: true,
  /**
   * Hit points after 1st level: the whole die (`max`), its average rounded up
   * (`average`), or the roll kept for each level (`rolled`, in `hp.rolls`).
   */
  hitPoints: 'max',
  /** Automatic Bonus Progression replaces the big six magic items. */
  abp: true,
  /**
   * Which ABP: `table` (the defences and prowess to 20th) or `core`
   * (Pathfinder Unchained: prowess to 18th, armour and weapon attunement,
   * legendary gifts at 19th and 20th).
   */
  abpLadder: 'table',
  /**
   * How several crafting speed multipliers combine: `add` (each one past
   * the first adds one less than it says: three x2 make x4) or `multiply` (three x2 make x8).
   */
  craftSpeed: 'add',
  /** The optional array: +2 ability picks at 8th, 12th and 16th, on the Stats tab. */
  optionalArray: true,
  /**
   * What a mythic tier hands over besides its path ability: `table` (a
   * mythic feat on odd tiers, a path power and +2 to an ability on even
   * ones) or `core` (the feat on odd tiers, the +2 alone on even ones).
   */
  mythicLadder: 'table',
  /**
   * The tiers a mythic feat comes at: `odd` ones, `even` ones, or `every`
   * so many tiers (`mythicFeatEvery`: 1 is every tier, 3 is tiers 3, 6, 9).
   */
  mythicFeats: 'odd',
  /** Tiers from one mythic feat to the next, under `every`. */
  mythicFeatEvery: 1,
  /** Alternate Training techniques are offered: their tab, and what they grant. */
  altTraining: true,
  /**
   * Temporary hit points from different sources add together. Off, the core
   * rule: only the highest applies. One source never stacks with itself.
   */
  tempHpStack: false,
  /**
   * Size may grow past Colossal: the steps beyond are counted rather than
   * lost. Colossal's modifiers are the last the rules give, so they hold;
   * each step past adds 1d6 to a weapon's damage.
   */
  pastColossal: false,
  /**
   * Companion progressions run past 20th level, to the campaign's highest
   * level. Off, each stops at its table's last row.
   */
  companionsPast20: false,
  /**
   * An animal companion's Hit Dice stop at a limit: `companionHdLimitIs`, a
   * number or a formula on the master's numbers (see companionHdLimitText).
   */
  companionHdLimit: false,
  /** An animal companion's base attack bonus equals its Hit Dice. */
  companionBabHD: false,
  /** Companions and minions take the whole hit die at every Hit Die. */
  companionFullHD: false,
  /** Familiars and animal companions can be cohorts with leadership perks. */
  leadershipPerks: false,
  /** A familiar and an animal companion can be merged into one creature. */
  mergedCompanions: false,
  /**
   * How a character gains levels: `typed` (the level is typed in, as it
   * always was), `xp` (experience points against a table), or `milestones`
   * (a count of milestones against so many a level).
   */
  advancement: 'typed',
  /** The XP table: `slow`, `medium` or `fast`, unless `xpSteps` names a level's own. */
  xpTrack: 'medium',
  /** Milestones a level takes, unless `milestoneSteps` names one level's own. */
  milestoneRate: 1,
  /**
   * The lowest level a character plays at: the level box goes no lower, and
   * a new character starts here when every character shares the rules. The
   * table's characters start at 3rd. Any level from 1 up to the highest.
   */
  minLevel: 3,
  /**
   * The highest level a character reaches: Level up stops there, and the
   * ladders end there. Past 20th the Planner grows rows and class
   * progressions carry on; tables that stop at 20th hold their last row.
   * Any level from 1 up; there is no ceiling.
   */
  maxLevel: MAX_LEVEL,
  /** The highest mythic tier: the ladders, trials and Tier up stop there. */
  maxTier: 10,
  /**
   * What the campaign's money is called: the Wealth wallet and crafting's
   * unit. The coin purse keeps its platinum, gold, silver and copper, and
   * a currency named for one of them counts the purse as on hand.
   */
  currency: 'Mana',
  /**
   * What a character's background gives it: `specialty`, the table's
   * Specialty (a name, a feat, two perks and three specialty skills at full
   * ranks), or `background`, the Background Skills system: the skills split
   * into adventuring and background ones, and ranks each level that only
   * background skills may take. The two are one or the other.
   */
  skillSystem: 'specialty',
  /** Background ranks a level, under background skills. */
  backgroundRanks: 2,
  /**
   * How background ranks are taken: `allocated`, one background skill at
   * full ranks for each rank a level, picked on the Skills tab; or
   * `floating`, a pool of ranks spent by hand on background skills.
   */
  backgroundUse: 'allocated',
  /** Age categories change ability scores (identity.ageCategory). */
  agingEffects: false,
  /** Variant multiclassing: a secondary class picked on Progression (`d.vmc`). */
  vmc: false,
  /**
   * Archetype packages: a class may give up one of its packages for another
   * on Progression (packages.js). Off, the swaps already made stay on their
   * classes, and the pill on the class row still removes them.
   */
  archetypePackages: false,
  /**
   * Occupations: what the character did before adventuring, picked on Skills
   * (`d.occupation`). Its picked skills are class skills, +1 competence on
   * one that already was, and some come with a bonus feat.
   */
  occupations: false,
  /**
   * A casting tradition for each casting class, as the gestalt rules allow
   * with the GM's permission: the Magic Spheres tab can add one per class,
   * and each gives spell points to its own class's pool.
   */
  traditionPerClass: false,
  /**
   * Traits a character picks without a drawback, and how many drawbacks buy
   * one more each. The sheet has five trait slots and two drawback slots; a
   * trait past them goes in an Additional row.
   */
  traits: 3,
  drawbackTraits: 2,
  /**
   * A lowest mythic tier by level: one tier for every so many levels, where
   * the tier comes from trials or the GM. 0 is no lowest tier.
   */
  mythicFloorLevels: 0,
  /**
   * Related languages are partly understood: a character who has a language
   * near the one spoken, and not that one, makes out some of its words in
   * the Languages panel's dialog (tongues.js, `listen`). Off, a language a
   * character has not got gives them nothing, as it always did.
   */
  relatedTongues: false,
  /**
   * What raises how much of a related language a character makes out:
   * `none`, their ranks in `linguistics`, the bonus of an `ability`
   * (`relatedAbility`), or `both`.
   */
  relatedBy: 'none',
  /** The ability whose bonus counts, under `ability` or `both`. */
  relatedAbility: 'int',
  /** A word not made out is a gap in the line; off, it stands as it was heard. */
  relatedGaps: true,
  /** Some of the words not made out are taken for another word, and nothing says which. */
  relatedMisheard: false,
});

/** The levels a variant multiclass grants a secondary class feature at, in place of a feat. */
export const VMC_LEVELS = Object.freeze([3, 7, 11, 15, 19]);

/** The age categories, youngest first. */
export const AGE_CATEGORIES = Object.freeze(['Adult', 'Middle-Aged', 'Old', 'Venerable']);

export const SKILL_SYSTEMS = Object.freeze(['specialty', 'background']);
export const BACKGROUND_USES = Object.freeze(['allocated', 'floating']);

/** The values a select offers for `mythicTier`. */
export const MYTHIC_TIER_SOURCES = Object.freeze(['level', 'trials', 'awarded']);
export const ADVANCEMENT_MODES = Object.freeze(['typed', 'xp', 'milestones']);
export const HIT_POINT_MODES = Object.freeze(['max', 'average', 'rolled']);
/** How crafting speed multipliers combine. */
export const CRAFT_SPEED_MODES = Object.freeze(['add', 'multiply']);
/** The two ladders ABP and the mythic tiers may follow. */
export const LADDERS = Object.freeze(['table', 'core']);
/** The values a select offers for `mythicFeats`. */
export const MYTHIC_FEAT_TIERS = Object.freeze(['odd', 'even', 'every']);
/** What may raise how much of a related language is made out, and the abilities that may. */
export const RELATED_BY = Object.freeze(['none', 'linguistics', 'ability', 'both']);
export const RELATED_ABILITIES = Object.freeze(['int', 'wis', 'cha']);

/**
 * The experience a level takes in all, from the core rules' three tables:
 * `XP_TRACKS.medium[9]` is the XP a character has on reaching 9th level.
 */
export const XP_TRACKS = Object.freeze({
  slow: Object.freeze([0, 0, 3000, 7500, 14000, 23000, 35000, 53000, 77000, 115000, 160000,
    235000, 330000, 475000, 665000, 955000, 1350000, 1900000, 2700000, 3850000, 5350000]),
  medium: Object.freeze([0, 0, 2000, 5000, 9000, 15000, 23000, 35000, 51000, 75000, 105000,
    155000, 220000, 315000, 445000, 635000, 890000, 1300000, 1800000, 2550000, 3600000]),
  fast: Object.freeze([0, 0, 1300, 3300, 6000, 10000, 15000, 23000, 34000, 50000, 71000,
    105000, 145000, 210000, 295000, 425000, 600000, 850000, 1200000, 1700000, 2400000]),
});

/** The table's highest mythic tier, and the core rules'. */
export const MAX_TIER = CAMPAIGN_DEFAULTS.maxTier;

/** How high a campaign may set the highest tier. Levels have no ceiling. */
export const TIER_CEILING = 20;

/** A count read from a field: a whole number 0 or more, or `fallback`. */
const count = (v, fallback) => {
  if (v === undefined || v === null || v === '') return fallback;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : fallback;
};

/** A sparse per-step map (`{ 9: 51000 }`) as numbers, wrong kinds dropped. */
const steps = (map) => {
  const out = {};
  if (!map || typeof map !== 'object') return out;
  for (const [k, v] of Object.entries(map)) {
    const n = count(v, null);
    if (n !== null && Number.isInteger(Number(k))) out[Number(k)] = n;
  }
  return out;
};

/**
 * The rules this document is played under: its own choices over the table's.
 * A value of the wrong kind reads as the default rather than as whatever it
 * happens to coerce to.
 */
export function campaignRules(d) {
  const c = d?.campaign && typeof d.campaign === 'object' ? d.campaign : {};
  const bool = (k) => (typeof c[k] === 'boolean' ? c[k] : CAMPAIGN_DEFAULTS[k]);
  const words = (v) => (typeof v === 'string' ? v.trim() : '');
  // A lowest or highest level, or a highest tier: at least 1, at most the ceiling.
  const most = (k, ceiling = Infinity) => {
    const n = count(c[k], null);
    return n === null || n < 1 ? CAMPAIGN_DEFAULTS[k] : Math.min(ceiling, n);
  };
  const buy = Number(c.pointBuy);
  return {
    pointBuy: c.pointBuy !== undefined && c.pointBuy !== null && c.pointBuy !== '' && Number.isFinite(buy) && buy >= 0
      ? buy : (Number.isFinite(Number(d?.pointBuyBudget)) ? Number(d.pointBuyBudget) : CAMPAIGN_DEFAULTS.pointBuy),
    heroPoints: bool('heroPoints'),
    antiheroes: bool('antiheroes'),
    mythic: bool('mythic'),
    mythicTier: MYTHIC_TIER_SOURCES.includes(c.mythicTier) ? c.mythicTier : CAMPAIGN_DEFAULTS.mythicTier,
    mythicTrialRate: count(c.mythicTrialRate, CAMPAIGN_DEFAULTS.mythicTrialRate),
    gestalt: bool('gestalt'),
    hitPoints: HIT_POINT_MODES.includes(c.hitPoints) ? c.hitPoints : CAMPAIGN_DEFAULTS.hitPoints,
    abp: bool('abp'),
    abpLadder: LADDERS.includes(c.abpLadder) ? c.abpLadder : CAMPAIGN_DEFAULTS.abpLadder,
    craftSpeed: CRAFT_SPEED_MODES.includes(c.craftSpeed) ? c.craftSpeed : CAMPAIGN_DEFAULTS.craftSpeed,
    optionalArray: bool('optionalArray'),
    mythicLadder: LADDERS.includes(c.mythicLadder) ? c.mythicLadder : CAMPAIGN_DEFAULTS.mythicLadder,
    mythicFeats: MYTHIC_FEAT_TIERS.includes(c.mythicFeats) ? c.mythicFeats : CAMPAIGN_DEFAULTS.mythicFeats,
    mythicFeatEvery: Math.max(1, count(c.mythicFeatEvery, CAMPAIGN_DEFAULTS.mythicFeatEvery)),
    altTraining: bool('altTraining'),
    tempHpStack: bool('tempHpStack'),
    pastColossal: bool('pastColossal'),
    companionsPast20: bool('companionsPast20'),
    companionHdLimit: bool('companionHdLimit'),
    companionBabHD: bool('companionBabHD'),
    companionFullHD: bool('companionFullHD'),
    leadershipPerks: bool('leadershipPerks'),
    mergedCompanions: bool('mergedCompanions'),
    advancement: ADVANCEMENT_MODES.includes(c.advancement) ? c.advancement : CAMPAIGN_DEFAULTS.advancement,
    xpTrack: Object.hasOwn(XP_TRACKS, c.xpTrack) ? c.xpTrack : CAMPAIGN_DEFAULTS.xpTrack,
    milestoneRate: count(c.milestoneRate, CAMPAIGN_DEFAULTS.milestoneRate),
    // No higher than the highest: a lowest above it reads as the highest.
    minLevel: Math.min(most('minLevel'), most('maxLevel')),
    maxLevel: most('maxLevel'),
    maxTier: most('maxTier', TIER_CEILING),
    // The wallet's own name, which no control ever set, still counts under a
    // blank: a sheet that came in calling it something else keeps that.
    currency: words(c.currency) || words(d?.wealth?.currency) || CAMPAIGN_DEFAULTS.currency,
    skillSystem: SKILL_SYSTEMS.includes(c.skillSystem) ? c.skillSystem : CAMPAIGN_DEFAULTS.skillSystem,
    backgroundRanks: count(c.backgroundRanks, CAMPAIGN_DEFAULTS.backgroundRanks),
    backgroundUse: BACKGROUND_USES.includes(c.backgroundUse) ? c.backgroundUse : CAMPAIGN_DEFAULTS.backgroundUse,
    agingEffects: bool('agingEffects'),
    vmc: bool('vmc'),
    archetypePackages: bool('archetypePackages'),
    occupations: bool('occupations'),
    traditionPerClass: bool('traditionPerClass'),
    traits: Math.min(TRAIT_KEYS.length, count(c.traits, CAMPAIGN_DEFAULTS.traits)),
    drawbackTraits: Math.min(DRAWBACK_KEYS.length, count(c.drawbackTraits, CAMPAIGN_DEFAULTS.drawbackTraits)),
    mythicFloorLevels: count(c.mythicFloorLevels, CAMPAIGN_DEFAULTS.mythicFloorLevels),
    relatedTongues: bool('relatedTongues'),
    relatedBy: RELATED_BY.includes(c.relatedBy) ? c.relatedBy : CAMPAIGN_DEFAULTS.relatedBy,
    relatedAbility: RELATED_ABILITIES.includes(c.relatedAbility) ? c.relatedAbility : CAMPAIGN_DEFAULTS.relatedAbility,
    relatedGaps: bool('relatedGaps'),
    relatedMisheard: bool('relatedMisheard'),
  };
}

/** What the campaign is called, shown on its house rules. Not a rule; '' when it has no name. */
export const campaignName = (d) => (typeof d?.campaign?.name === 'string' ? d.campaign.name.trim() : '');

/** The animal companion HD limit a campaign has until it sets its own. */
export const COMPANION_HD_LIMIT = 'level + 1';

/**
 * The animal companion HD limit as typed, a number or a formula: the
 * campaign's `companionHdLimitIs`, or the master's level + 1 while that is
 * blank. Not in CAMPAIGN_DEFAULTS, so a campaign that never set one saves none.
 */
export function companionHdLimitText(d) {
  const v = d?.campaign?.companionHdLimitIs;
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  return typeof v === 'string' && v.trim() ? v.trim() : COMPANION_HD_LIMIT;
}

/** The secondary class, while the rule is on and one is picked; else ''. */
export function vmcClass(d) {
  if (!campaignRules(d).vmc) return '';
  return String(d?.vmc?.class ?? '').trim();
}

/** Whether a Level Up feat slot at `level` is taken by a variant multiclass feature. */
export function vmcTakesSlot(d, level) {
  return !!vmcClass(d) && VMC_LEVELS.includes(Number(level));
}

/**
 * Ability changes from the character's age category, or null when there are
 * none (rule off, Adult, or no category). Cumulative: Middle-Aged -1/+1, Old
 * -3/+2, Venerable -6/+3 (Str, Dex, Con / Int, Wis, Cha).
 */
export function ageAbilityMods(d) {
  if (!campaignRules(d).agingEffects) return null;
  const step = AGE_CATEGORIES.indexOf(String(d?.identity?.ageCategory ?? ''));
  if (step < 1) return null;
  const physical = -(step * (step + 1)) / 2;
  return { str: physical, dex: physical, con: physical, int: step, wis: step, cha: step };
}

/**
 * Whether the Specialty is in play: its name, feat, perks and specialty
 * skills. Background skills replace all of it (a campaign rule); what was
 * written there is kept for if the rule comes back.
 */
export function specialtyInPlay(d) {
  return campaignRules(d).skillSystem === 'specialty';
}

/**
 * The background skills that take their ranks for free: under background
 * skills with the ranks allocated, the skills picked on the Skills tab
 * (`d.backgroundSkills`, a skill key by slot, `{ 0: 'Craft|Weapons' }`), one
 * for each background rank a level -- each at full ranks, which is that rank
 * every level. A slot past the count, or a skill that is not a background
 * skill, gives nothing.
 */
export function freeBackgroundSkills(d) {
  const rules = campaignRules(d);
  if (rules.skillSystem !== 'background' || rules.backgroundUse !== 'allocated') return new Set();
  const byKey = new Map((d?.skills || []).map((s) => [skillKey(s), s]));
  const map = d?.backgroundSkills && typeof d.backgroundSkills === 'object' ? d.backgroundSkills : {};
  const picks = Array.from({ length: rules.backgroundRanks }, (_, i) => map[i])
    .filter((k) => byKey.has(k) && isBackgroundSkill(byKey.get(k)));
  return new Set(picks);
}

/**
 * Whether this character took the antihero's bargain: hero points given up
 * for a bonus feat. Only where the campaign tracks hero points and offers the
 * bargain -- with either off, the choice is kept and means nothing.
 */
export function isAntihero(d) {
  const rules = campaignRules(d);
  return rules.heroPoints && rules.antiheroes && d?.identity?.antihero === true;
}

/** Skills an occupation picks when it does not say how many. */
export const OCCUPATION_PICKS = 2;

/** A skill name as an occupation's list and a skill row both spell it: base and variant. */
function skillParts(label) {
  const m = /^([^(]*?)\s*(?:\(([^)]*)\))?\s*$/.exec(String(label ?? '').toLowerCase().trim()) || [];
  return {
    base: String(m[1] ?? '').trim().replace(/^knowledge$/, 'kn.'),
    variant: String(m[2] ?? '').trim().replace(/^the\s+/, ''),
  };
}

/**
 * Whether a skill row is one an occupation offers. "Profession" offers every
 * Profession row and "Knowledge (any)" every Knowledge; "Profession (sailor)"
 * offers that row and a Profession row not named yet.
 */
export function occupationOffers(offer, skill) {
  const want = skillParts(offer);
  const variant = String(skill?.spec ?? '').trim();
  const have = skillParts(variant ? `${skill?.name} (${variant})` : skill?.name);
  if (!want.base || want.base !== have.base) return false;
  return !want.variant || want.variant === 'any' || !have.variant || want.variant === have.variant;
}

/**
 * The character's occupation while the campaign uses them, else null:
 * its name, how many skills it picks, the skills and feats it offers (empty
 * lists offer any), and the picked skill rows' keys. A pick past the count,
 * or of a skill the occupation does not offer, gives nothing.
 */
export function occupationOf(d) {
  if (!campaignRules(d).occupations) return null;
  const o = d?.occupation && typeof d.occupation === 'object' ? d.occupation : {};
  const list = (v) => (Array.isArray(v) ? v.map((x) => String(x ?? '').trim()).filter(Boolean) : []);
  const name = String(o.name ?? '').trim();
  const offers = list(o.offers);
  const picks = Math.min(12, count(o.picks, OCCUPATION_PICKS));
  const rows = new Map((d?.skills || []).map((s) => [skillKey(s), s]));
  const map = o.skills && typeof o.skills === 'object' ? o.skills : {};
  const skills = new Set(Array.from({ length: picks }, (_, i) => map[i])
    .filter((k) => rows.has(k) && (!offers.length || offers.some((x) => occupationOffers(x, rows.get(k))))));
  return {
    name, picks, offers, skills, listed: o.listed === true,
    feats: list(o.feats), money: String(o.money ?? '').trim(), alignment: String(o.alignment ?? '').trim(),
  };
}

/** The picked occupation skills' keys: empty with the rule off. */
export const occupationSkills = (d) => occupationOf(d)?.skills ?? new Set();

/**
 * Whether the occupation's bonus feat is in play: an occupation is named,
 * and it is not one from a pack that grants no feat.
 */
export function occupationFeatInPlay(d) {
  const o = occupationOf(d);
  return !!o && !!o.name && !(o.listed && !o.feats.length);
}

/** Whether this character has hero points to spend. */
export function heroPointsInPlay(d) {
  return campaignRules(d).heroPoints && !isAntihero(d);
}

/** What the money is called, as a heading says it ("Mana", "Gold"). */
export function currencyName(d) {
  return campaignRules(d).currency;
}

/* ---------------- one set of rules for the party ---------------- */

/** The per-step maps a rule may carry, kept with the switches in a rules file. */
const STEP_MAPS = ['mythicLevels', 'mythicTrialSteps', 'xpSteps', 'milestoneSteps'];

/**
 * The campaign rules as a file a GM can hand round, to be loaded into each
 * character of the party. Each character keeps its own copy (a published
 * sheet opens without anything else to read them from).
 */
export function campaignPreset(d) {
  const own = d?.campaign && typeof d.campaign === 'object' ? d.campaign : {};
  const keys = [...Object.keys(CAMPAIGN_DEFAULTS), ...STEP_MAPS, 'name', 'companionHdLimitIs'];
  return {
    kind: 'campaign-rules',
    campaign: JSON.parse(JSON.stringify(Object.fromEntries(keys.filter((k) => own[k] !== undefined).map((k) => [k, own[k]])))),
  };
}

/**
 * The campaign rules a file holds, or null: a rules file's, or a whole
 * character's -- the rules that character is played under, the table's where
 * it has none. Only the rules are taken; anything else in the file is not.
 */
export function presetCampaign(doc) {
  if (!doc || typeof doc !== 'object') return null;
  if (doc.kind === 'campaign-rules') return campaignPreset({ campaign: doc.campaign }).campaign;
  if (doc.identity && typeof doc.identity === 'object') return campaignPreset(doc).campaign;
  return null;
}

/** Two campaign blocks the same rules: the switches and ladders, in any key order. */
export function sameCampaign(a, b) {
  const canon = (v) => JSON.stringify(v, (k, x) => (x && typeof x === 'object' && !Array.isArray(x)
    ? Object.fromEntries(Object.keys(x).sort().map((key) => [key, x[key]])) : x));
  return canon(campaignPreset({ campaign: a }).campaign) === canon(campaignPreset({ campaign: b }).campaign);
}

/**
 * Whether this character follows the rules every character shares (see
 * shared-rules.js): they are on, and it is not set to its own. `shared` is
 * what the browser holds, `{ on, rules }`, or null.
 */
export function followsShared(d, shared) {
  return !!shared?.on && d?.campaignOwn !== true;
}

/* ---------------- traits ---------------- */

const TRAIT_KEYS = ['trait1', 'trait2', 'trait3', 'trait4', 'trait5'];
const DRAWBACK_KEYS = ['drawback1', 'drawback2'];

/**
 * The trait and drawback slots in the order the Traits panel lists them, with
 * what the rules make of each: the first so many traits are picked freely
 * (`standard`), each of the next needs a drawback (`requires`), and a trait
 * slot past those is `closed`. A drawback that buys a trait is listed right
 * before it (`unlocks`); one that buys nothing comes after.
 */
export function traitPlan(d) {
  const { traits, drawbackTraits } = campaignRules(d);
  const label = (key) => `${/^trait/.test(key) ? 'Trait' : 'Drawback'} ${key.slice(-1)}`;
  const plan = [];
  const bought = [];
  TRAIT_KEYS.forEach((key, i) => {
    const slot = { key, kind: 'trait', label: label(key) };
    if (i < traits) plan.push({ ...slot, standard: true });
    else if (i - traits < drawbackTraits) {
      const drawback = DRAWBACK_KEYS[i - traits];
      bought.push(drawback);
      plan.push({ key: drawback, kind: 'drawback', label: label(drawback), unlocks: key });
      plan.push({ ...slot, requires: drawback });
    }
  });
  for (const key of DRAWBACK_KEYS) if (!bought.includes(key)) plan.push({ key, kind: 'drawback', label: label(key), spare: true });
  TRAIT_KEYS.slice(traits + drawbackTraits).forEach((key) => plan.push({ key, kind: 'trait', label: label(key), closed: true }));
  plan.push({ key: 'majorDrawback', kind: 'drawback', label: 'Major Drawback' });
  return plan;
}

/** What each switch is called, for a list of the rules that differ from the table's. */
export const RULE_TITLES = Object.freeze({
  pointBuy: 'Point buy',
  advancement: 'Levels',
  xpTrack: 'XP table',
  milestoneRate: 'Milestones a level',
  minLevel: 'Lowest level',
  maxLevel: 'Highest level',
  gestalt: 'Gestalt',
  hitPoints: 'Hit points',
  heroPoints: 'Hero points',
  antiheroes: 'Antiheroes',
  mythic: 'Mythic',
  mythicTier: 'Mythic tier',
  mythicTrialRate: 'Trials a tier',
  maxTier: 'Highest mythic tier',
  mythicLadder: 'What a tier grants',
  mythicFeats: 'Mythic feats',
  mythicFeatEvery: 'Tiers per mythic feat',
  abp: 'Automatic Bonus Progression',
  abpLadder: 'Which ABP',
  craftSpeed: 'Crafting speed',
  optionalArray: 'Optional array',
  altTraining: 'Alternate Training',
  tempHpStack: 'Temporary hit points',
  pastColossal: 'Past Colossal',
  companionsPast20: 'Companion levels past 20',
  companionHdLimit: 'Animal companion HD limit',
  companionBabHD: 'Animal companion BAB',
  companionFullHD: 'Companion hit points',
  leadershipPerks: 'Leadership perks',
  mergedCompanions: 'Merged companions',
  currency: 'Currency',
  skillSystem: 'Background',
  backgroundRanks: 'Background ranks',
  backgroundUse: 'Background rank use',
  agingEffects: 'Age effects',
  vmc: 'Variant multiclassing',
  archetypePackages: 'Archetype packages',
  occupations: 'Occupations',
  traditionPerClass: 'Tradition per class',
  traits: 'Traits',
  drawbackTraits: 'Traits from drawbacks',
  mythicFloorLevels: 'Lowest mythic tier',
  relatedTongues: 'Related Language Intelligibility',
  relatedBy: 'Intelligibility modified by',
  relatedAbility: 'Intelligibility ability',
  relatedGaps: 'Gaps possible',
  relatedMisheard: 'Misunderstandings possible',
});

/** The rules a campaign block changes from the table's, by name. */
export function changedRuleTitles(rules) {
  return campaignChanges({ campaign: rules }).map((k) => RULE_TITLES[k] || k);
}

/* ---------------- core ABP and the core mythic ladder ---------------- */

/** Whether ABP is in play under the core ladder. */
export function coreAbp(d) {
  const rules = campaignRules(d);
  return rules.abp && rules.abpLadder === 'core';
}

/**
 * Core ABP's armour and weapon attunement, as each item's enhancement bonus,
 * or null under any other rule. Armour: the worn armour and the shields in
 * use that are ticked as attuned, in that order -- none ticked, the worn
 * armour, or the clothes where there is none (clothing counts as armour with
 * a +0 bonus). Weapons: those ticked, in row order. Two ticked split the
 * bonus once the level allows; a third gets nothing.
 */
export function abpAttuneOf(d) {
  if (!coreAbp(d)) return null;
  const level = Number(d?.identity?.level) || 0;
  const e = d?.equipment || {};
  const armor = e.armor?.active ? e.armor : null;
  const shields = Array.isArray(e.shields) ? e.shields : [];
  const weapons = Array.isArray(e.weapons) ? e.weapons : [];
  const out = { armor: 0, clothing: 0, shields: shields.map(() => 0), weapons: weapons.map(() => 0) };

  const ticked = [...(armor?.attuned ? ['armor'] : []),
    ...shields.flatMap((s, i) => (s?.active && s.attuned ? [i] : []))];
  const pieces = ticked.length ? ticked : ['armor'];
  attunedBonuses(level, pieces.length).forEach((bonus, k) => {
    if (pieces[k] !== 'armor') out.shields[pieces[k]] = bonus;
    else if (armor) out.armor = bonus;
    else out.clothing = bonus;
  });
  const arms = weapons.flatMap((w, i) => (w?.attuned ? [i] : []));
  attunedBonuses(level, arms.length).forEach((bonus, k) => { out.weapons[arms[k]] = bonus; });
  return out;
}

/** The prowess picks that count: all of them, or under core ABP those of its levels alone. */
export function prowessPicks(d) {
  const picks = d?.progressionPicks;
  if (!picks || !coreAbp(d)) return picks;
  return {
    ...picks,
    abp: (picks.abp || []).map((row) => ({
      ...row,
      mental: CORE_PROWESS_LEVELS.mental.includes(row.level) ? row.mental : null,
      physical: CORE_PROWESS_LEVELS.physical.includes(row.level) ? row.physical : null,
    })),
  };
}

/** Whether a mythic feat comes at `tier` under these rules. */
export function mythicFeatAt(d, tier) {
  const rules = campaignRules(d);
  if (tier < 1) return false;
  if (rules.mythicFeats === 'every') return tier % rules.mythicFeatEvery === 0;
  return rules.mythicFeats === 'even' ? tier % 2 === 0 : tier % 2 === 1;
}

/** The tiers a mythic feat comes at, to the campaign's highest. */
export function mythicFeatTiers(d) {
  return Array.from({ length: campaignRules(d).maxTier }, (_, i) => i + 1).filter((t) => mythicFeatAt(d, t));
}

/** The tiers a mythic feat comes at, in words: "odd tiers", "every 3rd tier". */
export function mythicFeatWhen(d) {
  const { mythicFeats, mythicFeatEvery: n } = campaignRules(d);
  if (mythicFeats !== 'every') return `${mythicFeats} tiers`;
  if (n === 1) return 'every tier';
  const tens = n % 100;
  const nth = tens > 10 && tens < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th';
  return `every ${n}${nth} tier`;
}

/**
 * What a mythic tier hands over beside its path ability, as the Mythic Feats
 * table labels it: a feat on a feat tier; on any other an RP power, or under
 * the core ladder nothing (null). On the table's own odd tiers the sheet's
 * label is kept where it has one.
 */
export function mythicTierGrantOf(d, tier, label = '') {
  const rules = campaignRules(d);
  const core = rules.mythicLadder === 'core';
  if (rules.mythicFeats === 'odd') {
    if (core) return tier % 2 ? `Mythic feat ${Math.ceil(tier / 2)}` : null;
    return label || mythicTierGrant(tier);
  }
  const feat = mythicFeatAt(d, tier);
  // The feat or power's number: how many like it have come by this tier.
  let n = 0;
  for (let t = 1; t <= tier; t++) if (mythicFeatAt(d, t) === feat) n += 1;
  if (feat) return `${core ? 'Mythic feat' : 'Feat'} ${n}`;
  return core ? null : `RP Power ${n}`;
}

/* ---------------- room for every level and tier ---------------- */

/*
 * The Planner has a row per level and the mythic ladder one per tier: twenty
 * and ten, the table's. Where the campaign goes higher they grow to its
 * highest, so a level past 20th has a row to name its class on; lowered
 * again, the extra rows go only while nothing is written in them. Rows the
 * table always had are never taken away -- a campaign that stops at 6th
 * keeps the rest of its plan.
 */

/** Give the Planner a row for every level up to the campaign's highest. */
export function fitPlannerRows(d) {
  const rows = d?.progression?.levels;
  if (!Array.isArray(rows)) return;
  const want = Math.max(MAX_LEVEL, campaignRules(d).maxLevel);
  while (rows.length < want) rows.push({ level: rows.length + 1, classes: [] });
  const blank = (r) => !(r?.classes || []).some((n) => String(n ?? '').trim());
  while (rows.length > want && blank(rows[rows.length - 1])) rows.pop();
}

const MYTHIC_ROW_KEYS = ['name', 'path', 'featChoice', 'effect', 'featEffect'];

/** Give the mythic ladder a row for every tier up to the campaign's highest. */
export function fitMythicRows(d) {
  const rows = d?.mythic?.abilities;
  if (!Array.isArray(rows)) return;
  const want = Math.max(MAX_TIER, campaignRules(d).maxTier);
  while (rows.length < want) rows.push(Object.fromEntries(MYTHIC_ROW_KEYS.map((k) => [k, ''])));
  const blank = (a) => !MYTHIC_ROW_KEYS.some((k) => String(a?.[k] ?? '').trim());
  while (rows.length > want && blank(rows[rows.length - 1])) rows.pop();
}

/** The tiers that raise an ability score: every even one, to the campaign's highest. */
export function mythicStatTiers(d) {
  const top = campaignRules(d).maxTier;
  return Array.from({ length: Math.floor(top / 2) }, (_, i) => (i + 1) * 2);
}

/* ---------------- the ladders ---------------- */

/*
 * Each ladder runs to the campaign's highest level or tier. Past the table's
 * own end (20th level, 10th tier) a step has no figure of the table's -- an
 * XP total or a tier's level is the campaign's to give -- while a rate
 * carries on as it is.
 */

/** The level each tier is reached at, `[, t1, t2, …]`: the table's, with the campaign's own. */
export function mythicLevels(d) {
  const own = steps(d?.campaign?.mythicLevels);
  return Array.from({ length: campaignRules(d).maxTier + 1 }, (_, t) => (t ? own[t] ?? MYTHIC_TIER_LEVEL[t] ?? null : null));
}

/**
 * The trials each tier takes from the one before, `[, t1, …]`: a tier's own,
 * else the campaign's rate, else the core rules' table.
 */
export function mythicTrialSteps(d) {
  const { mythicTrialRate: rate, maxTier } = campaignRules(d);
  const own = steps(d?.campaign?.mythicTrialSteps);
  return Array.from({ length: maxTier + 1 }, (_, t) => (t ? own[t] ?? rate ?? coreTrialsForTier(t) : null));
}

/** The XP each level takes in all, `[, l1, …]`: the chosen table, with the campaign's own. */
export function xpThresholds(d) {
  const { xpTrack, maxLevel } = campaignRules(d);
  const table = XP_TRACKS[xpTrack];
  const own = steps(d?.campaign?.xpSteps);
  return Array.from({ length: maxLevel + 1 }, (_, l) => (l ? own[l] ?? table[l] ?? null : null));
}

/** The milestones each level takes from the one before, `[, , l2, …]`. */
export function milestoneSteps(d) {
  const { milestoneRate: rate, maxLevel } = campaignRules(d);
  const own = steps(d?.campaign?.milestoneSteps);
  return Array.from({ length: maxLevel + 1 }, (_, l) => (l >= 2 ? own[l] ?? rate : null));
}

/** The tier a ladder of levels gives at `level`: every tier in turn whose level is reached. */
function tierOnLadder(ladder, level) {
  let tier = 0;
  while (tier < ladder.length - 1 && ladder[tier + 1] !== null && ladder[tier + 1] <= level) tier += 1;
  return tier;
}

/**
 * The tier `trials` completed buy, with the trials each tier takes. No trials
 * buy no tier, not even one that takes none (the core 1st, gained at
 * ascension): that one waits for Tier up.
 */
function tierFromTrials(perTier, trials) {
  let tier = 0;
  let spent = 0;
  if (!trials) return 0;
  while (tier < perTier.length - 1 && trials >= spent + perTier[tier + 1]) {
    spent += perTier[tier + 1];
    tier += 1;
  }
  return tier;
}

/**
 * The tier the trials have been taken to. Trials only offer a tier, as XP
 * only offers a level: **Tier up** takes it, and that is what is kept. Until
 * the first press is stored, it is what the trials already buy.
 */
function trialTierNow(d) {
  return Math.max(mythicTierFloor(d), Math.min(campaignRules(d).maxTier,
    count(d?.mythic?.trialTier, null) ?? tierFromTrials(mythicTrialSteps(d), count(d?.mythic?.trials, 0))));
}

/**
 * The lowest tier the campaign gives at the character's level: one tier for
 * every so many levels, where the tier comes from trials or the GM. A ladder
 * of levels is its own floor, so it has none.
 */
export function mythicTierFloor(d) {
  const rules = campaignRules(d);
  if (!rules.mythic || !rules.mythicFloorLevels || rules.mythicTier === 'level') return 0;
  return Math.min(rules.maxTier, Math.floor((Number(d?.identity?.level) || 0) / rules.mythicFloorLevels));
}

/**
 * Keep the tier the trials have reached while the tier comes from trials,
 * and only then. Written the first time a pass sees trials in force -- a
 * sheet just switched to them, or one saved under them before the tier was
 * kept -- at what the count already buys, so nothing moves; after that only
 * Tier up raises it. Under any other rule it goes, so switching back to
 * trials starts from the count again, and a sheet that never used trials
 * carries nothing.
 *
 * Under trials there is one tier, not a reached tier with a typed one over
 * it: the Tier box writes this figure, so a tier typed there (to go back
 * one, say) is where Tier up carries on from. A tier typed under another
 * rule (`tierOverride`) is where the trials start, and is left in the
 * document for that rule to come back to.
 */
/**
 * Whether an edit is the Tier box being emptied while the tier comes from
 * trials. The box holds the one tier there is, so emptied it keeps the tier
 * it had: a blank is no tier to go to, and working it out from the count
 * again would hand over every tier the trials could buy.
 */
export function emptiesTrialTier(d, path, value) {
  return path === 'mythic.trialTier' && campaignRules(d).mythicTier === 'trials'
    && count(value, null) === null && count(d?.mythic?.trialTier, null) !== null;
}

export function settleTrialTier(d) {
  const m = d.mythic || (d.mythic = {});
  if (campaignRules(d).mythicTier !== 'trials') delete m.trialTier;
  else if (count(m.trialTier, null) === null) m.trialTier = count(m.tierOverride, null) ?? trialTierNow(d);
}

/**
 * A sheet saved while a tier typed over the trials was the tier shown: that
 * tier becomes the tier reached, once, on load. Tier up raised the reached
 * tier underneath it, where nobody saw it move. The saved tier tells the two
 * apart: from here on it is the reached tier, never the typed one.
 */
export function adoptTypedTrialTier(d) {
  const m = d?.mythic;
  if (!m || campaignRules(d).mythicTier !== 'trials') return;
  const typed = count(m.tierOverride, null);
  if (typed === null || count(m.trialTier, null) === null) return;
  if (count(d.identity?.mythicTier, 0) === typed) m.trialTier = typed;
}

/**
 * The tier these rules give before anyone types one: the ladder's at the
 * character's level, or the one the trials have been taken to when the tier
 * comes from trials; nothing when it is awarded or mythic is off.
 */
export function mythicComputedTier(d) {
  const rules = campaignRules(d);
  if (!rules.mythic) return 0;
  if (rules.mythicTier === 'trials') return trialTierNow(d);
  if (rules.mythicTier !== 'level') return mythicTierFloor(d);
  // The table's own ladder goes on through the rules' function, so a sheet
  // that has not changed it works out exactly as it always did.
  if (!Object.keys(steps(d?.campaign?.mythicLevels)).length) return Math.min(rules.maxTier, tierAtLevel(d?.identity?.level));
  return tierOnLadder(mythicLevels(d), Number(d?.identity?.level) || 0);
}

/**
 * The mythic tier as it stands: 0 with mythic off; otherwise the tier typed on
 * Feats & Mythic (an override, or the GM's award), or what the rules give.
 * Under trials the tier reached is the one figure, typed or pressed. Every
 * reader of the tier goes through this, so the tier the numbers use, the
 * tracker's and the one seeded on load cannot disagree.
 */
export function mythicTierOf(d) {
  const rules = campaignRules(d);
  if (!rules.mythic) return 0;
  if (rules.mythicTier === 'trials') return mythicComputedTier(d);
  return Math.max(mythicTierFloor(d), d?.mythic?.tierOverride ?? mythicComputedTier(d));
}

/**
 * What a tier is reached at, for the mythic tables' second column: a level,
 * so many trials in all, or nothing when the GM awards it.
 */
export function mythicTierReached(d, tier) {
  const rules = campaignRules(d);
  if (rules.mythicTier === 'level') {
    const level = mythicLevels(d)[tier];
    return { head: 'Level', value: level ?? '', title: level ? `Tier ${tier} at level ${level}` : '' };
  }
  if (rules.mythicTier === 'trials') {
    const per = mythicTrialSteps(d);
    const total = per.slice(1, tier + 1).reduce((a, b) => a + b, 0);
    // A tier that takes no trials (the core 1st) is blank, not a 0.
    if (!total) return { head: 'Trials', value: '', title: tier === 1 ? 'Tier 1 at ascension, with no trials' : `Tier ${tier} with no trials` };
    return { head: 'Trials', value: total, title: `Tier ${tier} after ${total} trial${total === 1 ? '' : 's'} in total (${per[tier]} for this tier)` };
  }
  return { head: 'Level', value: '', title: 'Awarded by the GM' };
}

/* ---------------- progress ---------------- */

/**
 * Where the character stands on the way to the next level, or null when the
 * level is typed in. `have` and `need` are measured the way the rules count:
 * XP in all, or milestones since the last level. `ready` is true once the
 * next level is earned -- the sheet offers it, and levelling is a press.
 */
export function levelProgress(d) {
  const rules = campaignRules(d);
  if (rules.advancement === 'typed') return null;
  const level = Number(d?.identity?.level) || 0;
  const next = level < rules.maxLevel ? level + 1 : null;
  if (rules.advancement === 'xp') {
    const table = xpThresholds(d);
    const have = count(d?.identity?.xp, 0);
    const need = next ? table[next] ?? null : null;
    // `unset`: a level past the table's end with no figure of the campaign's.
    return {
      mode: 'xp', level, next, have, need, short: need === null ? 0 : Math.max(0, need - have),
      ready: need !== null && have >= need, from: table[level] ?? 0, unset: next !== null && need === null,
    };
  }
  const per = milestoneSteps(d);
  const have = count(d?.identity?.milestones, 0);
  const need = next ? per[next] : null;
  return { mode: 'milestones', level, next, have, need, short: need === null ? 0 : Math.max(0, need - have), ready: need !== null && have >= need, from: 0 };
}

/**
 * Trials done, and what the next tier takes, when the tier comes from
 * trials; else null. Trials are counted in all and never spent: `toward` is
 * how many count toward the next tier past those the tiers taken so far
 * used. `ready` is true once the next tier is earned -- the sheet offers it,
 * and taking it is a press, as a level is.
 */
export function trialProgress(d) {
  const rules = campaignRules(d);
  if (!rules.mythic || rules.mythicTier !== 'trials') return null;
  const per = mythicTrialSteps(d);
  const have = count(d?.mythic?.trials, 0);
  const tier = trialTierNow(d);
  const spent = per.slice(1, tier + 1).reduce((a, b) => a + b, 0);
  const next = tier < rules.maxTier ? tier + 1 : null;
  const need = next ? per[next] : null;
  return {
    tier, next, have, toward: Math.max(0, have - spent), need,
    short: next ? Math.max(0, spent + need - have) : 0, ready: next !== null && have >= spent + need,
  };
}

/** Take the next mythic tier the trials have earned: a play action, logged and undoable. */
export function tierUp(model) {
  const p = trialProgress(model.data);
  if (!p?.ready) return false;
  model.play(`Reached mythic tier ${p.next}`, () => model.set('mythic.trialTier', p.next));
  return true;
}

/**
 * Take the next level the rules say has been earned: the level goes up one,
 * and milestones spent on it come off the count. A play action, so it is
 * undone like one and goes in the log.
 */
export function levelUp(model) {
  const p = levelProgress(model.data);
  if (!p?.ready) return false;
  model.play(`Leveled up to ${p.next}`, () => {
    if (p.mode === 'milestones') model.data.identity.milestones = p.have - p.need;
    model.set('identity.level', p.next);
  });
  return true;
}

/** Add experience points at the table: a play action, logged and undoable. */
export function awardXp(model, amount) {
  const n = Math.trunc(Number(amount));
  if (!Number.isFinite(n) || !n) return false;
  model.play(`${n > 0 ? '+' : '−'}${Math.abs(n).toLocaleString('en-US')} XP`, () => {
    model.set('identity.xp', Math.max(0, count(model.data.identity?.xp, 0) + n));
  });
  return true;
}

/* ---------------- what has changed ---------------- */

/** The per-step maps a rule carries, by the rule they belong to. */
const OWN_STEPS = { mythicTier: ['mythicLevels', 'mythicTrialSteps'], advancement: ['xpSteps', 'milestoneSteps'] };

/**
 * The switches that differ from the table's rules, by name. A ladder edited
 * step by step counts as a change to the rule it belongs to.
 */
export function campaignChanges(d) {
  const now = campaignRules(d);
  const changed = new Set(Object.keys(CAMPAIGN_DEFAULTS).filter((k) => now[k] !== CAMPAIGN_DEFAULTS[k]));
  for (const [rule, maps] of Object.entries(OWN_STEPS)) {
    if (maps.some((m) => Object.keys(steps(d?.campaign?.[m])).length)) changed.add(rule);
  }
  return [...changed];
}
