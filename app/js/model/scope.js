/**
 * The flat scope that player-authored formulas read, and the bonuses they
 * forward.
 *
 * Two directions, one file. `scope()` is what a formula may read; the
 * forwarding half is what a formula may *write* -- `{saves.will += 2}` in a
 * class feature's prose -- collected from every prose field on the sheet and
 * added at the destination. See forwardTargets() for what can be aimed at.
 */

import {
  ABILITIES, AC_BONUS_TYPES, DEFENCE_PART_FAMILIES, FORWARD_FAMILIES, FORWARD_LATE,
  FORWARD_STATS, MANEUVER_FIELDS, SAVE_BONUS_TYPES, SHEET_ALIASES, armorParts, gearBonusToken, skillLabel,
  ABP_DEFENCE_CAP, abpPair, abpPairReason, buildColumnsByType, columnTypes, isClassSkill, statMod, withOwnColumns,
  ABILITY_COLUMN_TABLES, AC_PART_TYPES, BONUS_TYPES, abilityColumns, acPartReach, acReachOf, acTypeReachesCmd,
  baseType, bonusColumnName, bonusTypeKey, customDefenceColumns,
} from '../rules.js';
import { deathThreshold, effectiveMythicTier, fmt, mythicPowerUses, surgeDie } from '../rules.js';
import {
  COMPANION_ALIASES, COMPANION_FAMILIES, COMPANION_KINDS, COMPANION_LABELS, COMPANION_TARGETS, companionArmor,
  companionAttackKey, companionBoxValue, companionById, companionHeading, companionInUse, companionNameTest,
  companionScope, companionSkillKey,
} from '../companions.js';
import {
  collectContributions, collectDefinitions, collectUses, hasTokens, nameTarget, plainTokens, renderTokens,
  resolveContributions, resolveDefinitions,
} from '../inline.js';
import {
  NameIndex, SCOPE_INFO, collectReferences, isBlockedKey, parse, resolvePath, tagKey,
} from '../formula.js';
import { zoneAt } from '../tracker-style.js';
import { describeSource, shadowReason } from './reconcile.js';
import { campaignRules, coreAbp, isAntihero, mythicTierGrantOf, occupationFeatInPlay, specialtyInPlay, vmcTakesSlot, vmcClass, VMC_LEVELS } from './campaign.js';
import { sphereTableNames, talentsIn } from './spheres.js';
import { WEAPON_CHANNELS, WEAPON_CHANNEL_LABELS, WEAPON_SHAPES } from './stats/attacks.js';
import { tempHpGrant } from './stats/defenses.js';
import { wealthViewOf } from './stats/wealth.js';
import { ownColumnsOf } from './abilities.js';
import { boundScope, essenceScope, veilScope } from './subsystems/akashic.js';
import { readiedNames } from './subsystems/maneuvers.js';
import { manipulationName } from './subsystems/cardcasting.js';
import { trackerFacts, trackerShown } from './trackers.js';
import { featLevel, featNames, isAhead, rowLevel } from './feats.js';
import { MONSTER_PROSE_FIELDS } from '../monster/block.js';
import { transparencySources } from './transparency.js';
import { castingTraditions, traditionBoons } from './traditions.js';
import {
  classForwardKey, flatNames, isFormulaText, manifesterForwardKey, skillForwardKey, skillRanksNamed, slug,
  inEarlyFamily, speedForwardKey, sphereForwardKey, trackerForwardKey, vancianForwardKey, vancianSlotKey,
} from './util.js';

/**
 * Forwarded destinations that are totalled *before* the prose forwarding to
 * them is read, and so are the reason a recompute ever runs a second pass.
 * Skills are not here: they are worked out after the names are, which is what
 * makes `{skill.bluff += 4}` free.
 */
const FORWARD_EARLY = new Set(FORWARD_STATS.map(([name]) => name));

/**
 * The names a formula reads under each ability (`str.mod`), lower-cased. A
 * bonus type's destination under an ability (`str.profane`) never takes one.
 */
const ABILITY_BRANCH = new Set(['score', 'mod', 'temp', 'tempmod']);

/** The Spheres of Power casting numbers a bonus may be sent to, as `spheres.<suffix>`. */
const SPHERES_TARGETS = [
  ['cl', 'caster level'], ['dc', 'global DC'], ['msb', 'magic skill bonus'], ['msd', 'magic skill defense'],
  ['sp', 'spell points'],
];

/**
 * A typed-bonus block as names, one per column, under the column's own key.
 *
 * The Stats tab keeps saves and AC as a table -- a column per bonus type, a
 * Total beside them -- and until now only the Total had a name. Half the
 * rules a player wants to write are about one column ("your shield bonus",
 * "while you have no dodge bonus to AC"), and the sheet already knows every
 * one of those numbers, so the names are generated from the same tables the
 * columns are drawn from rather than listed out a second time here: add a
 * bonus type to AC_BONUS_TYPES and `ac.<key>` exists.
 *
 * These are the cells as the last recompute resolved them, which is the same
 * footing the totals beside them are on: a bonus cell reading one is reading
 * the pass before it, so write cells in terms of abilities and level, not in
 * terms of each other.
 */
function bonusColumns(resolved, types) {
  const out = {};
  for (const [key] of types) out[key] = Number(resolved?.[key]) || 0;
  return out;
}

/**
 * One defence list as names: `dr.magic`, `resistance.fire`, and a `total`
 * that is the best of them.
 *
 * `total` is what makes `dr` go on being a number as well as a branch, the
 * same trick the saves use (see carriesTotal in formula.js) -- so
 * `{= dr}` answers "10" and `{= dr.magic}` answers what magic gets through.
 */
function partScope(parts, family, best) {
  const out = { total: best };
  for (const p of parts || []) {
    const key = String(p.key || '').slice(family.length + 1);
    if (key && out[key] === undefined) out[key] = Number(p.amount) || 0;
  }
  return out;
}

/**
 * One saving throw: its total, and what the total is made of.
 *
 * The named keys go on after the columns so a bonus type can never take a
 * name the row already owns, and `total` last of all -- it is what makes
 * `saves.will` go on being the number it has always been (see carriesTotal in
 * formula.js) rather than becoming an object the day it grew parts.
 */
function customDefenceScope(c, table, rowKey) {
  const out = {};
  for (const { col, key } of customDefenceColumns(c, table)) {
    if (!key || !/^[a-z]\w*$/.test(key)) continue;
    const v = Number(col.resolved?.[rowKey]) || 0;
    if (key in out) out[key] = Math.max(out[key], v);
    else out[key] = v;
  }
  return out;
}

function saveScope(c, key) {
  const sv = c.saves?.[key] || {};
  return {
    ...customDefenceScope(c, 'saves', key),
    ...bonusColumns(sv.bonusesResolved, SAVE_BONUS_TYPES),
    base: Number(sv.base) || 0,
    ability: statMod(c, sv.stat1, sv.stat2),
    total: Number(sv.total) || 0,
  };
}

/**
 * Which of the sub-systems this character plays with, by the families the
 * Formulas tab files their names under -- the same test that puts a system's
 * tab on the bar: something written on it, or a class marked with it. A
 * system nobody uses still publishes its names, and they still read; the tab
 * only stops listing forty spheres to a Vancian caster.
 */
export function systemsInUse(model) {
  const used = model.systemTabsInUse();
  const tagged = model.taggedSystemTabs();
  const on = (tab) => !!used[tab] || tagged.has(tab);
  return {
    power: on('magic'), might: on('martial'), guile: on('guile'), vancian: on('vancian'),
    psionic: on('psionics'), akashic: on('akashic'), cards: on('cardcasting'), maneuvers: on('maneuvers'),
  };
}

/**
 * One skill: its total, and the two things about it a rule asks after --
 * how many ranks are in it, and whether it is a class skill (1 or 0, so
 * `if(skill.stealth.classSkill, …)` reads the way it is spoken). `total`
 * last, for the reason saveScope gives.
 */
function skillScope(sk) {
  return {
    ranks: Number(sk.totalRanks) || 0,
    classSkill: isClassSkill(sk) ? 1 : 0,
    total: Number(sk.bonus) || 0,
  };
}

/**
 * The flat, read-only view player formulas see. Rebuilt on demand so it can
 * never drift from the model.
 */
export function characterScope(model) {
  const c = model.data;
  // What is worn, split: the armour's own bonus, the shields', and the
  // ability bonus after the armour has capped it -- the three parts of AC
  // that are not typed bonuses and are not the flat 10.
  const worn = armorParts(c);
  // The defence boxes as `resolveDefenceText` left them: the parts each one
  // was written in, every forwarded bonus already on. Read here rather than
  // recomputed, so the number a formula sees is the number the box shows.
  const dc = c.defenses?.calc || {};
  const deathBonus = (Number(c.hp.deathBonusResolved ?? c.hp.deathBonus) || 0)
    + forwarded(model, 'hp.deathBonus');
  // What the names below are *of*, filled in as they are published, for the
  // Formulas tab to file them under a heading each: a skill's own label, a
  // tracker's name, a sphere as it is written, a companion's name and kind --
  // and which sub-systems are in play, so it can leave the rest unlisted.
  // Kept under SCOPE_INFO, where no formula can see it (see formula.js).
  const info = {
    skills: {}, trackers: {}, spheres: {}, companions: {}, systems: systemsInUse(model),
  };
  const s = {
    level: Number(c.identity.level) || 0,
    template: { level: Number(c.identity.level) || 0 },
    bab: Number(c.attack.bab) || 0,
    hp: {
      total: model.hpMax,
      current: Number(c.hp.current ?? c.hp.total) || 0,
      // What the character has, not what was typed in the box: a rule that
      // grants temporary hit points is as much a source of them as the box
      // is, and a formula asking how many there are wants the answer.
      temp: (Number(c.hp.temp) || 0) + tempHpGrant(model).left,
      nonlethal: Number(c.hp.nonlethal) || 0,
      // The threshold and where it sits, so "within 5 of death" can be
      // written down rather than worked out by hand at every level.
      deathBonus,
      death: deathThreshold(Number(c.abilities.con?.workingScore ?? c.abilities.con?.tempScore) || 10, deathBonus, Number(c.identity.mythicTier) || 0),
    },
    mythic: {
      // The tier as effects read it (Mythic Paragon adds 2); the tier reached is `baseTier`.
      tier: effectiveMythicTier(c),
      baseTier: Number(c.identity.mythicTier) || 0,
      // Mythic power a day and the surge die: {mythic.power}, 1d{mythic.surge}.
      power: mythicPowerUses(effectiveMythicTier(c)),
      surge: surgeDie(effectiveMythicTier(c)),
    },
    // The size as it stands, true-size buffs included -- {size} follows an
    // enlarge the moment it is ticked.
    size: model.sizeNow(),
    initiative: Number(c.hp.initiative) || 0,
    // Each save is its total and the row that adds up to it: the base, the
    // ability modifier, and every typed column by name. `saves.will` is still
    // the number it always was -- reading a branch that carries a total gives
    // the total -- so nothing written before this grew parts has to change.
    saves: {
      fortitude: saveScope(c, 'fortitude'),
      reflex: saveScope(c, 'reflex'),
      will: saveScope(c, 'will'),
    },
    // The armour classes, and what the first of them is made of. `ac.armor`
    // and `ac.shield` are the two the rules ask for by name oftenest and the
    // two the sheet could never be asked for; `ac.size` is the Stats tab's
    // Size column, which is a size-typed bonus and not the modifier for being
    // Large -- that one is already in the total and follows `size`.
    //
    // Where a character keeps several of a thing, each one takes the family
    // name and a number from one: ac.shield1, ac.shield2, matching the Shield
    // 1 / Shield 2 the equipment rows are labelled with and the workbook's own
    // ACBonusShield1 / ACBonusShield2. The family name stays the total, so
    // ac.shield1 + ac.shield2 is ac.shield, and a character with one shield
    // need never learn that the numbers exist.
    //
    // `ac.armor` and `ac.shield` are still the numbers they always were (a
    // branch carrying a total reads as the total), and are broken down: the
    // enhancement already inside them, and for the armour worn its weight --
    // `ac.armor.type` is 0 for none, 1 light, 2 medium, 3 heavy, and
    // `ac.armor.light` / `.medium` / `.heavy` are 1 or 0 for an if(…).
    // `ac.maxDex` is the lowest cap of what is worn, 99 when nothing caps it;
    // `ac.acp` the armour check penalty of all of it, as the skills take it.
    ac: {
      ...customDefenceScope(c, 'ac', 'value'),
      ...bonusColumns(c.defenses.acBonusesResolved, AC_BONUS_TYPES),
      ...Object.fromEntries(worn.shields.map((v, i) => [`shield${i + 1}`, v])),
      armor: {
        total: worn.armor,
        enhancement: worn.armorEnhancement,
        type: worn.armorType,
        light: worn.armorType === 1 ? 1 : 0,
        medium: worn.armorType === 2 ? 1 : 0,
        heavy: worn.armorType === 3 ? 1 : 0,
      },
      shield: { total: worn.shield, enhancement: worn.shieldEnhancement },
      maxDex: Number.isFinite(worn.maxDex) ? worn.maxDex : 99,
      acp: worn.acp,
      ability: Math.min(worn.maxDex, statMod(c, c.defenses.acStat1, c.defenses.acStat2)),
      touch: c.defenses.touch,
      flatFooted: c.defenses.flatFooted,
      cmd: c.defenses.cmd,
      total: c.defenses.ac,
    },
    // The defence boxes that hold a list, as the numbers they are made of.
    //
    // Each part answers to what it is written under -- `dr.magic`,
    // `resistance.fire`, `immune.sleep` -- because that is the only name a
    // rule about it would ever use, and because a name a bonus can be
    // forwarded to must be one a formula can read back. The family name
    // (`dr`, `resistance`) is the best of them, which is the answer to "what
    // is your DR" when nobody has said against what.
    //
    // An immunity is a switch rather than a number: 1 where the character
    // has it and nothing at all where it does not, so `if(immune.fire, …)`
    // reads the way it is spoken.
    defenses: {
      sr: Number(dc.sr?.total) || 0,
      dr: Number(dc.drBest) || 0,
      resistance: Number(dc.resistanceBest) || 0,
      weakness: Number(dc.weaknessBest) || 0,
      immunities: (dc.immunities || []).filter((p) => !p.off).length,
    },
    dr: partScope(dc.dr, 'dr', Number(dc.drBest) || 0),
    resistance: partScope(dc.resistance, 'resistance', Number(dc.resistanceBest) || 0),
    weakness: partScope(dc.weakness, 'weakness', Number(dc.weaknessBest) || 0),
    immune: Object.fromEntries((dc.immunities || [])
      .filter((p) => !p.off)
      .map((p) => [p.key.slice('immune.'.length), 1])),
    attack: {
      melee: c.attack.totalMelee,
      ranged: c.attack.totalRanged,
      cmb: c.attack.totalCmb,
    },
    // The wallet: what is on hand, what the next offering costs, what is left after it.
    mana: (() => { const w = wealthViewOf(model); return { current: w.onHand, expected: w.expected.total, after: w.after, perDay: w.manaPerDay }; })(),
    caster: {
      level: model.casterLevel,
      dc: Number(c.training?.magic?.globalDC) || 0,
      msb: Number(c.training?.magic?.msb) || 0,
      msd: Number(c.training?.magic?.msd) || 0,
      sp: Number(c.training?.magic?.totalSP) || 0,
      // What is left to cast with once the day's essence has been condensed.
      spAvailable: Number(c.training?.magic?.availableSP ?? c.training?.magic?.totalSP) || 0,
    },
    practitioner: { dc: Number(c.training?.combat?.practitionerDC) || 0 },
    // The operative: the one ability modifier every skill-sphere DC is built
    // on, and the two pools guile hands out. There is no `dc` here on
    // purpose -- a skill sphere's DC is per sphere, off the ranks in *its*
    // associated skill, so `operative.dc` would be a number that does not
    // exist. `sphere.<name>.dc` below is where those live.
    operative: {
      mod: Number(c.training?.guile?.operativeAbilityMod) || 0,
      leverage: Number(c.training?.guile?.leverage?.pool) || 0,
      plans: Number(c.training?.guile?.plans?.pool) || 0,
      utilityPlans: Number(c.training?.guile?.plans?.utilityPool) || 0,
    },
    // Each skill sphere under its own slugged name -- sphere.body_control.dc,
    // sphere.study.ranks, sphere.bluster.close -- because every guile talent
    // that scales says "per rank in the associated skill" and a sheet that
    // cannot be asked leaves the number to be typed in and go stale.
    sphere: Object.fromEntries((c.training?.guile?.sphereRows || [])
      .filter((r) => r.sphere && r.repeatOf == null)
      .map((r) => [slug(r.sphere), {
        ranks: Number(r.ranks) || 0,
        talents: Number(r.talents) || 0,
        dc: Number(r.dc) || 0,
        close: Number(r.close) || 0,
        medium: Number(r.medium) || 0,
        long: Number(r.long) || 0,
      }])),
    // Movement, under the type each rate is called by: speed.land,
    // speed.fly. "Half your speed", "equal to your land speed" and "10 ft.
    // per point of Dex bonus" are all rules about a number that moves with
    // every feature and buff that touches it, and a sheet that cannot be
    // asked for it leaves them to be typed in and go stale. Read before
    // conditions, exactly as the saves and the armour classes are.
    speed: {},
    // `talents` is what the practitioner table counts; `associated` is the
    // narrower question a class progression's threshold asks, and the two
    // differ by every virtual talent an item grants. `dice` is whichever of
    // the two progressions is live, which is what a weapon reads.
    unarmed: {
      talents: Number(c.training?.combat?.unarmed?.effectiveTalents) || 0,
      associated: Number(c.training?.combat?.unarmed?.assocTalents) || 0,
      dice: c.training?.combat?.unarmed?.dice || '',
      classLevel: Number(c.training?.combat?.unarmed?.native?.classLevel) || 0,
    },
    skill: {},
    // Levels in each class, under its own slugged name -- Legendary
    // Kineticist is class.legendary_kineticist. A rule that scales off one
    // class of a gestalt build has no other way to say so: `level` is the
    // character's, and writing the number in by hand goes stale at the next
    // level-up, which is the whole thing this language exists to stop.
    class: {},
    tracker: {},
    // Essence invested per receptacle, mirroring the workbook's own named
    // ranges (VeilEssenceHands, VeilEssenceShoulder2, VeilEssenceWeapon...).
    // Many veils scale something other than their DC off what is invested
    // in them, so these have to be readable from a formula.
    essence: essenceScope(model),
    // Whether the veil in each receptacle is bound, 1 or 0, under the same
    // names: a veil's chakra bind can switch an effect on or off.
    bound: boundScope(model),
    // And off the veilweaving level, which the Akashic tab works out (see
    // applyVeilweaving): the level, the modifier, and the base DC before essence.
    veilweaving: {
      level: Number(c.akashic?.veilweaving?.level) || 0,
      mod: Number(c.akashic?.veilweaving?.mod) || 0,
      dc: Number(c.akashic?.baseDC) || 0,
    },
    // The day's power points, for the same reason: a psionic power that scales
    // off the pool should be able to say so rather than restate the number.
    pp: {
      pool: Number(c.psionics?.pool) || 0,
      spent: Number(c.psionics?.spentNow ?? c.psionics?.spent) || 0,
      left: Number(c.psionics?.left) || 0,
      bonus: Number(c.psionics?.bonusPoints) || 0,
    },
    // The card caster's deck, for the same reason again: a tracker sized to
    // the opening hand, or a card whose text reads the deck, should be able
    // to say so.
    deck: {
      size: Number(c.cardcasting?.calc?.deckSize) || 0,
      cam: Number(c.cardcasting?.calc?.cam) || 0,
      hand: Number(c.cardcasting?.calc?.openingHand) || 0,
      handMax: Number(c.cardcasting?.calc?.handMax) || 0,
      effects: Number(c.cardcasting?.calc?.effectCards) || 0,
      mana: Number(c.cardcasting?.calc?.manaCards) || 0,
      unique: Number(c.cardcasting?.calc?.uniqueEffects) || 0,
      lifebound: Number(c.cardcasting?.calc?.lifebound) || 0,
      drawbacks: Number(c.cardcasting?.calc?.drawbackValue) || 0,
      feats: (c.cardcasting?.calc?.deckFeats || []).length,
      manipulations: Number(c.cardcasting?.calc?.manipulationsTaken) || 0,
      manipulationsLeft: Number(c.cardcasting?.calc?.manipulationsLeft) || 0,
      // How many times each manipulation was taken, by name:
      // deck.manip.draw_power_enhancement, deck.manip.loaded_hand.
      manip: {},
      // The encounter in play.
      round: Number(c.cardcasting?.table?.round) || 0,
      inHand: Number(c.cardcasting?.table?.calc?.inHand) || 0,
      inDeck: Number(c.cardcasting?.table?.calc?.inDeck) || 0,
      inPlay: Number(c.cardcasting?.table?.calc?.inPlay) || 0,
      inDiscard: Number(c.cardcasting?.table?.calc?.inDiscard) || 0,
      manaInPlay: Number(c.cardcasting?.table?.calc?.manaInPlay) || 0,
      manaUntapped: Number(c.cardcasting?.table?.calc?.manaUntapped) || 0,
    },
  };
  // How many feats carry each bracketed tag: tags.chance, tags.deck. The
  // tags() function reads these and gives 0 for a tag nobody has.
  s.tags = tagCounts(c);
  // Named as the row shows it, and nothing for a row nobody has named (it
  // would be deck.manip.x). Rows that are one manipulation however they are
  // spelled -- "Loaded-Hand" and "Loaded Hand" -- add into one name, the
  // first row's.
  const manipKey = new Map();
  for (const m of c.cardcasting?.manipulations || []) {
    const name = String(m.name ?? '').trim();
    if (!name) continue;
    // A squad member's picks are its own, not the character's.
    if (String(m.calc?.owner ?? m.owner ?? '')) continue;
    const same = manipulationName(name).toLowerCase().replace(/[^a-z]/g, '');
    if (!manipKey.has(same)) manipKey.set(same, slug(name));
    const key = manipKey.get(same);
    s.deck.manip[key] = (s.deck.manip[key] || 0) + (Number(m.count) || 0);
  }

  for (const key of ABILITIES) {
    const a = c.abilities[key];
    s[key] = {
      score: a.score,
      mod: a.mod,
      temp: a.workingScore ?? a.tempScore,
      tempMod: a.totalMod,
    };
  }

  for (const sp of c.identity?.speeds || []) {
    const key = speedForwardKey(sp);
    if (key) s.speed[key.slice('speed.'.length)] = Number(sp.final) || 0;
  }

  // The magic and combat spheres join the skill spheres under `sphere.`:
  // sphere.dark.cl and sphere.dark.dc, sphere.athletics.bab and its dc, each
  // with the talents taken in it. "Per two caster levels in the Dark sphere"
  // is a rule about a number this sheet already works out, and the same
  // names are where a bonus to one of them is sent.
  const sphereOf = (name) => {
    const key = sphereForwardKey(name);
    if (!key) return null;
    const short = key.slice('sphere.'.length);
    info.spheres[short] ??= String(name).trim();
    return (s.sphere[short] ??= {});
  };
  for (const r of c.training?.guile?.sphereRows || []) {
    if (r.sphere) info.spheres[slug(r.sphere)] ??= String(r.sphere).trim();
  }
  for (const r of c.training?.magic?.sphereRows || []) {
    const into = sphereOf(r.sphere);
    if (!into) continue;
    into.cl = Number(r.cl) || 0;
    into.dc = Number(r.dc) || 0;
    into.talents = Number(r.talents) || 0;
  }
  for (const r of c.training?.combat?.sphereRows || []) {
    const into = sphereOf(r.sphere);
    if (!into) continue;
    const talents = Number(r.talents) || 0;
    // A sphere on both tables (one no list gives a kind, trained both ways)
    // counts its talents from both, and its DC is the side it has more on --
    // the magic one on a tie -- rather than whichever was written last.
    const shared = into.dc !== undefined;
    into.bab = Number(r.attack) || 0;
    if (!shared || talents > (into.talents || 0)) into.dc = Number(r.dc) || 0;
    into.talents = (shared ? into.talents || 0 : 0) + talents;
  }

  // Each skill is its total and what the total stands on, the way a save is:
  // `skill.bluff` goes on being the number, and `skill.bluff.ranks` is how
  // many ranks are in it. The ranks are settled before any prose is read (see
  // the skill pass in character.js), which is what lets a bonus ask whether a
  // skill is trained and get this edit's answer rather than the last one's.
  for (const sk of c.skills) {
    const name = slug(sk.spec ? `${sk.name} ${sk.spec}` : sk.name);
    if (s.skill[name] !== undefined) continue;
    s.skill[name] = skillScope(sk);
    info.skills[name] = skillLabel(sk.name, sk.spec);
  }

  // The effective level, which is what every rule written about a class
  // means -- so a class counting as two levels higher reads as two levels
  // higher here too, and the number a formula sees is the number the casting
  // tables saw.
  for (const name of model.classNames()) {
    const key = slug(name);
    if (s.class[key] === undefined) s.class[key] = { level: model.classLevelCount(name) };
  }
  // A veilweaving class's essence, as its row on the Akashic tab works it
  // out: class.vizier.essence. Two rows of one class add.
  for (const row of c.akashic?.classes || []) {
    const name = String(row?.name ?? '').trim();
    if (!name) continue;
    const into = (s.class[slug(name)] ??= {});
    into.essence = (Number(into.essence) || 0) + (Number(row.essenceNum) || 0);
  }

  // The three casting systems' levels, under the names a bonus is sent to
  // them by. `spheres.cl` is `caster.level` again, said the way it is
  // written to; `vancian.cl` and `manifester.level` are the highest of the
  // kind, which is the number a rule about "your caster level" wants.
  const magic = c.training?.magic;
  if (magic) {
    s.spheres = {
      cl: Number(magic.globalCL) || 0, dc: Number(magic.globalDC) || 0,
      msb: Number(magic.msb) || 0, msd: Number(magic.msd) || 0, sp: Number(magic.totalSP) || 0,
    };
  }
  const levelsOf = (rows, keyOf, field, leaf) => {
    const out = {};
    let best = 0;
    for (const r of rows || []) {
      const key = keyOf(r);
      if (!key) continue;
      const short = key.split('.')[1];
      const value = Number(r[field]) || 0;
      if (out[short] === undefined) out[short] = { [leaf]: value };
      best = Math.max(best, value);
    }
    if (out[leaf] === undefined) out[leaf] = best;
    return out;
  };
  if (c.vancian?.classes?.length) {
    s.vancian = levelsOf(c.vancian.classes, vancianForwardKey, 'casterLevel', 'cl');
  }
  if (c.psionics?.classes?.length) {
    s.manifester = levelsOf(c.psionics.classes, manifesterForwardKey, 'manifesterLevel', 'level');
  }
  // Path of War: the initiator level, the initiation modifier, and the DC a
  // maneuver adds its level to.
  const init = c.maneuvers?.calc?.initiator;
  if (init) s.initiator = { level: init.level, mod: init.mod, dc: init.dc };

  // The companions, so a tracker or an ability can read them: familiar.hp,
  // eidolon.hd, animalCompanion.str.mod, eidolon.evoLeft. Each block reads
  // under its own id -- the first of a kind is the kind's bare name, the
  // next are eidolon2, eidolon3 -- and the id is the block's for good:
  // assigned when it is created, kept through a rename, and never moved by
  // reordering the list, exactly as a tracker's is.
  for (const kind of COMPANION_KINDS) {
    for (const block of c[kind] || []) {
      const cs = companionScope(block);
      if (!cs || !block.id || s[block.id] !== undefined) continue;
      s[block.id] = cs;
      // Only one in use earns a heading: every character carries a blank
      // block of each kind, and a list of values ought not to open on the
      // numbers of an eidolon nobody has summoned. Its names still read.
      if (companionInUse(kind, block)) info.companions[block.id] = companionHeading(kind, block);
    }
  }

  // Every tracker publishes its numbers as tracker.<id>.* -- the id is the
  // one shown on the tracker's own row, and it never changes when the tracker
  // is renamed, so a formula pointing at it cannot be broken by a rename.
  for (const t of model.trackers) {
    s.tracker[t.id] = trackerFacts(t);
    info.trackers[t.id] = String(t.name || '').trim() || t.id;
  }

  // Character-wide inline names ({qi.max = …}) become dotted paths in the
  // scope. They never overwrite a built-in value.
  //
  // A name may sit under another name that has a value of its own:
  // {kinetic.fist = …} and {kinetic.fist.maximized = …}. The outer one then
  // becomes a branch carrying a `total`, as `saves.will` does, so both read.
  // Only a branch the names made can take one; a built-in value is never
  // turned into a branch (shadowReason refuses a name hung off one anyway).
  const names = model.inlineNames || {};
  const madeHere = new WeakSet();
  const branch = (value) => {
    const b = value === undefined ? {} : { total: value };
    madeHere.add(b);
    return b;
  };
  for (const [name, value] of Object.entries(names)) {
    const parts = name.split('.');
    if (parts.some(isBlockedKey)) continue;
    let node = s;
    let clash = false;
    for (let i = 0; i < parts.length - 1; i++) {
      const k = parts[i];
      if (node[k] === undefined) node[k] = branch();
      else if (typeof node[k] !== 'object' || node[k] === null) {
        if (!Object.prototype.hasOwnProperty.call(names, parts.slice(0, i + 1).join('.'))) { clash = true; break; }
        node[k] = branch(node[k]);
      }
      node = node[k];
    }
    const leaf = parts[parts.length - 1];
    if (clash) continue;
    if (node[leaf] === undefined) node[leaf] = value;
    else if (madeHere.has(node[leaf]) && !('total' in node[leaf])) node[leaf].total = value;
  }

  addSheetAliases(s, c);
  s[SCOPE_INFO] = info;
  return s;
}

/**
 * The workbook's own names for numbers this sheet already has, published
 * beside them so a formula pasted out of a spreadsheet still works.
 *
 * Last, and only into names nothing has taken: an alias is a courtesy to
 * someone porting a rule, and must never be the reason a value the character
 * really has cannot be read. Anything the alias points at that this character
 * has not got -- essence on a character with no veils -- simply does not
 * appear, which is the same answer the workbook gave.
 */
function addSheetAliases(s, c) {
  const put = (alias, path) => {
    if (s[alias] !== undefined) return;
    const v = resolvePath(s, path);
    if (v !== undefined) s[alias] = v;
  };
  for (const [alias, path] of Object.entries(SHEET_ALIASES)) put(alias, path);

  // The essence invested in each receptacle, under the workbook's own
  // VeilEssenceHands / VeilEssenceShoulder2 -- generated from the slots the
  // character actually has, because that is where the list came from. These
  // are the named ranges veil formulas use more than any other.
  for (const slot of c.akashic?.slots || []) {
    const key = slug(slot.slot);
    if (key === 'x') continue;
    const Name = key.split('_').map((w) => w[0].toUpperCase() + w.slice(1)).join('');
    put(`VeilEssence${Name}`, `essence.${key}`);
    put(`VeilEssence${Name}2`, `essence.${key}2`);
  }

  // Shield rows, the same way. A sheet with extra shields numbers its named
  // ranges from one, and the numbers line up because both count rows: the
  // workbook's ACBonusShield2 and this sheet's ac.shield2 are the same row of
  // the same block. What the two say about a shield the character is not
  // holding differs -- the cell keeps the bonus typed into it, this sheet
  // reports what the row is contributing -- which is the whole of what the
  // active tick is for, and the number an armour class ought to answer with.
  for (let i = 0; i < (c.equipment?.shields || []).length; i++) {
    put(`ACBonusShield${i + 1}`, `ac.shield${i + 1}`);
  }
}

/** Every variable name a formula may legally use -- drives validation + autocomplete. */
export function scopeNames(model) {
  return flatNames(model.scope()).sort();
}

/*
 * The formula scope is the whole character flattened into one object, and a
 * recalculation used to build it at every stage that might read it, formula
 * or not -- ten times per recalculation on an ordinary sheet. A stage hands
 * its fields a scope one of these two ways instead, and a stage with nothing
 * written as a formula builds none.
 */

/**
 * The scope, built the first time a formula asks for it and kept for the
 * rest of the stage (evaluateAmount takes it as it is). Only for a stage
 * that writes nothing the scope reads before its last formula: built later
 * than the stage's start, it must still see what the stage started from.
 */
export function lazyScope(model) {
  let scope = null;
  return () => (scope ??= model.scope());
}

/**
 * The scope now, when any of `raws` is a formula; null when none is. For a
 * stage that writes what the scope reads as it goes (the skills write their
 * totals, the buffs their dials): its formulas see the stage's starting point
 * exactly as before, and a stage with none skips the build.
 */
export function scopeIfFormulas(model, raws) {
  for (const raw of raws) if (isFormulaText(raw)) return model.scope();
  return null;
}

/* -------------------------------------------------------------- *
 * What `target` reads, destination by destination
 *
 * `target` in a bonus resolves to the same branch as the destination's full
 * name: on Will, `target.base` is `saves.will.base`; on Strength,
 * `target.mod` is `str.mod`. Where the destination is a single number rather
 * than a branch (`attack.melee`, `speed.fly`), `target` is that number and
 * its parts are its siblings, so `target.dodge` works for touch AC as it
 * does for AC.
 *
 * All of these are read before any forwarded bonus is applied: the
 * recompute clears the bonuses, totals these, and only then evaluates the
 * prose. So a bonus can read the stat it is added to without reading
 * itself ("double your natural armour" reads the armour before the
 * doubling). Totals with an Other column exclude that column too; see
 * OTHER_COLUMNS.
 *
 * The rest are totalled after the prose is read, from the bonuses it sends.
 * Their own numbers at that moment are the last edit's, with this bonus
 * already in them, and a rule that read one would chase itself a little
 * further on every keystroke -- so they offer only what does not move with
 * their bonuses: a skill its ranks and whether it is a class skill, a weapon
 * the facts written on its row. `late` says which is which.
 * -------------------------------------------------------------- */

/** Destinations whose own branch is settled before the prose: [test, what one is called]. */
const TARGET_BRANCHES = [
  [/^initiative$/, 'initiative'],
  [/^saves\./, 'a saving throw'],
  [/^ac\.cmd$/, 'CMD'],
  [/^ac\./, 'an armour class'],
  [/^attack\./, 'an attack bonus'],
  [/^hp\.total$/, 'maximum hit points'],
  [/^hp\.temp$/, 'temporary hit points'],
  [/^hp\.deathBonus$/, 'the death threshold'],
  [/^(str|dex|con|int|wis|cha)\.(score|temp)$/, 'an ability score'],
  [/^class\./, 'a class level'],
  [/^speed\./, 'a speed'],
  [/^spheres\./, 'a Spheres of Power casting number'],
  [/^essence\.cap$/, 'essence capacity'],
  [/^essence\.pool$/, 'the essence pool'],
  [/^pp\.pool$/, 'the power point pool'],
  [/^operative\./, 'an operative pool'],
  [/^unarmed\.talents$/, 'unarmed strike talents'],
];

/** Destinations totalled after the prose, which offer nothing a bonus may read. */
const TARGET_LATE = [
  [/^skill\.pointsPerLevel$/, 'skill points per level'],
  [/^actions\./, 'an action count'],
  [/^(defenses|dr|resistance|weakness|immune)(\.|$)/, 'a defence'],
  [/^tracker\./, 'a tracker'],
  [/^sphere\./, 'a sphere table value'],
  [/^vancian\./, 'a Vancian caster level'],
  [/^manifester\./, 'a manifester level'],
];

/**
 * The totals that carry an Other column, by the name a formula reads them
 * under, and the key their offset is kept by: `saves.will.total` is
 * `saves.will.total`, `ac.touch` is `defenses.touch`, `attack.cmb` is
 * `attack.totalCmb`.
 *
 * `target` reads these without it. The Other column is measured afresh every
 * time a document is opened -- the saved total, less what the sheet can see,
 * less what bonuses sent there -- and a bonus that read its own total with the
 * column in it would be reading a number the measurement has not finished
 * with: a character that doubled its initiative would reopen with it gone.
 * Hit points are not here, because their saved total never had a bonus in it.
 */
const OTHER_COLUMNS = new Map(FORWARD_STATS.filter(([, , key]) => key)
  .map(([name, , key]) => [key.endsWith('.total') ? `${name}.total` : name, key]));

/** A dotted path walked as it is written, without reading a branch as its total. */
const branchAt = (scope, key) => String(key).split('.')
  .reduce((node, k) => (node && typeof node === 'object' ? node[k] : undefined), scope);

/** The numbers directly on one branch, as flat parts, each less its Other column. */
function numbersOn(node, path, other) {
  if (!node || typeof node !== 'object') return {};
  return Object.fromEntries(Object.entries(node)
    .filter(([, v]) => typeof v === 'number')
    .map(([k, v]) => [k, v - other(`${path}.${k}`)]));
}

/**
 * A destination's own branch: itself where it is one (a save), or the branch
 * it hangs off with its own number as the total (touch AC among the AC
 * columns, a speed among the other speeds). `other` is what a total's Other
 * column holds, which comes off it.
 */
function branchValues(scope, key, other) {
  const own = branchAt(scope, key);
  if (own && typeof own === 'object') return numbersOn(own, key, other);
  const dot = key.lastIndexOf('.');
  const parent = dot > 0 ? key.slice(0, dot) : null;
  const values = parent ? numbersOn(branchAt(scope, parent), parent, other) : {};
  if (typeof own === 'number') values.total = own - other(key);
  return values;
}

/**
 * A weapon's own row, as far as a rule about "a two-handed weapon" or "a +1
 * weapon" needs it. Not its attack or damage: those are totalled from the
 * very bonuses being worked out.
 */
function weaponFacts(w) {
  const hands = String(w?.handedness || '').toLowerCase();
  return {
    enhancement: Number(w?.enhancement) || 0,
    twoHanded: /two/.test(hands) ? 1 : 0,
    light: /light/.test(hands) ? 1 : 0,
  };
}

/**
 * A Vancian caster level or a manifester level, as a destination: `target`
 * is the level from before any bonus to it, which is the class's levels in
 * the Planner or the number its box pins. Counted here rather than read off
 * the block, whose own figure is last pass's and has the bonuses in.
 */
function castingLevelFacts(model, key) {
  const kinds = [
    [model.data.vancian?.classes, vancianForwardKey, 'casterLevelOverride', 'casterLevelBase', 'a Vancian caster level'],
    [model.data.psionics?.classes, manifesterForwardKey, 'manifesterLevelOverride', 'manifesterLevelBase', 'a manifester level'],
  ];
  for (const [blocks, keyOf, pinField, baseField, kind] of kinds) {
    const block = (blocks || []).find((b) => keyOf(b) === key);
    if (!block) continue;
    const pin = block[pinField];
    const pinned = pin !== null && pin !== undefined && String(pin).trim() !== '';
    // A box holding a formula was worked out with the block; its answer does
    // not include a bonus, so last pass's is the level before them.
    const total = pinned && !Number.isFinite(Number(pin)) ? Number(block[baseField]) || 0
      : Math.max(0, Math.min(20, pinned ? Math.floor(Number(pin)) || 0
        : model.classLevelCount(model.blockClassName(block.name, block.slotType))));
    return { kind, late: false, values: { total } };
  }
  return null;
}

/**
 * One spell level's slots, as a destination: `target` is the slots from
 * before any bonus, `target.base` the table's and `target.ability` the
 * casting stat's. Neither moves with a bonus to the slots, so the block's own
 * figures from the last pass are the ones to read.
 */
function spellSlotFacts(model, key) {
  if (!/^vancian\..+\.slots\.\d+$/.test(key)) return null;
  for (const c of model.data.vancian?.classes || []) {
    const s = (c.spells || []).find((x) => vancianSlotKey(c, x.level) === key);
    if (!s) continue;
    const base = Number(s.base) || 0;
    const ability = Number(s.abilityBonus) || 0;
    return { kind: 'spells per day', late: false, values: { total: base + ability, base, ability } };
  }
  return null;
}

/**
 * The initiator level or every maneuver DC, as a destination: `target` is the
 * number from before any bonus to it. Neither moves with its own bonuses, so
 * the last pass's figures are the ones to read.
 */
function initiatorTargetFacts(model, key) {
  if (key !== 'initiator.level' && key !== 'initiator.dc') return null;
  const init = model.data.maneuvers?.calc?.initiator || {};
  return key === 'initiator.level'
    ? { kind: 'the initiator level', late: false, values: { total: Number(init.base) || 0 } }
    : { kind: 'a maneuver save DC', late: false, values: { total: Number(init.dcBase) || 0 } };
}

/**
 * What `target` is for destination key `key`: `{ kind, values, late }`, the
 * shape inline.js reads. `kind` names the destination in words, for error
 * messages.
 */
export function targetFacts(model, key, scope) {
  if (key.startsWith('skill.') && key !== 'skill.pointsPerLevel') {
    const b = branchAt(scope, key) || {};
    return {
      kind: 'a skill',
      late: true,
      values: { ranks: Number(b.ranks) || 0, classSkill: Number(b.classSkill) || 0 },
    };
  }
  const weapon = /^weapon\.(\d+)\./.exec(key);
  if (weapon) {
    return {
      kind: 'a weapon',
      late: true,
      values: weaponFacts(model.data.equipment?.weapons?.[Number(weapon[1])]),
    };
  }
  const companion = companionTargetFacts(model, key);
  if (companion) return companion;
  const casting = castingLevelFacts(model, key) || spellSlotFacts(model, key) || initiatorTargetFacts(model, key);
  if (casting) return casting;
  const branch = TARGET_BRANCHES.find(([test]) => test.test(key));
  if (branch) {
    const other = (path) => (OTHER_COLUMNS.has(path) ? model.offsetOf(OTHER_COLUMNS.get(path)) : 0);
    return { kind: branch[1], late: false, values: branchValues(scope, key, other) };
  }
  const late = TARGET_LATE.find(([test]) => test.test(key));
  return { kind: late ? late[1] : 'this destination', late: true, values: {} };
}

/**
 * A companion's destinations, which settle with the companion -- after the
 * prose, like every other late one. A companion's skill still has ranks a
 * bonus may read, from the row itself and, for a familiar, its master's: the
 * same rule the companion's own total is built on.
 */
function companionTargetFacts(model, key) {
  const [id, part, name] = key.split('.');
  for (const kind of COMPANION_KINDS) {
    const comp = (model.data[kind] || []).find((b) => b?.id === id);
    if (!comp) continue;
    if (part !== 'skill' || !name) return { kind: 'a companion stat', late: true, values: {} };
    const j = (comp.skills || []).findIndex((s) => companionSkillKey(s) === name);
    const sk = comp.skills?.[j] || {};
    const own = j < 0 ? 0 : Math.max(0, companionBoxValue(comp, `skills.${j}.ranks`));
    const master = kind === 'familiar' ? skillRanksNamed(model.data.skills, sk.name, sk.spec) : 0;
    return {
      kind: 'a companion skill',
      late: true,
      values: { ranks: Math.max(own, master), classSkill: sk.classSkill ? 1 : 0 },
    };
  }
  return null;
}

/**
 * Every destination a bonus may be forwarded to on this character, and how
 * to expand the ones that stand for a family.
 *
 * Reading and writing are not the same list, and saying so is half the
 * feature: hundreds of names publish themselves to a formula, but only the
 * totals the sheet rebuilds from their parts each recompute have anywhere
 * to *put* an arriving bonus. `known` is what tells a misspelt destination
 * ("skill.bluf") apart from a real value with nowhere to take a bonus
 * ("caster.level"), because those are two different mistakes with two
 * different fixes.
 */
export function forwardTargets(model) {
  const list = [];
  const expand = new Map();
  // `extra` says what a destination belongs to where its name cannot: `under`
  // is the heading the Formulas tab files it under (a tracker's name, one
  // companion, one sphere as it is written), and `system` which of the three
  // sphere lists a `sphere.<name>` came from -- `sphere.dark.dc` does not say.
  const add = (name, label, extra = null) => {
    list.push({ name, label, ...extra });
    expand.set(name, [name]);
  };

  // A skill by the same slugged name a formula reads it under, so
  // `{= skill.bluff}` and `{skill.bluff += 4}` can never mean two different
  // rows. Duplicated slugs collapse to one destination and land on every
  // row that answers to it, which is what "+2 to Craft" means when the
  // character keeps two Craft rows.
  const skills = [];
  // Two groups of them, for a rule about a kind of skill: every Knowledge
  // skill, and every skill with no ranks in it ("untrained skill checks"),
  // which changes as ranks are bought.
  const knowledge = [];
  const ranked = new Set();
  for (const sk of model.data.skills || []) {
    const name = skillForwardKey(sk);
    if ((Number(sk.totalRanks) || 0) > 0) ranked.add(name);
    if (expand.has(name)) continue;
    add(name, skillLabel(sk.name, sk.spec));
    skills.push(name);
    if (/^knowledge\b/i.test(String(sk.name || '').trim())) knowledge.push(name);
  }
  const skillGroups = [
    ['skill.knowledge', 'Every Knowledge skill', knowledge],
    ['skill.untrained', 'Every skill with no ranks', skills.filter((name) => !ranked.has(name))],
  ];
  for (const [name, label] of FORWARD_STATS) add(name, label);
  for (const [name, label] of FORWARD_LATE) add(name, label);

  // The parts each defence box is written in, as it stands today, so they
  // autocomplete and read back. A part that is *not* on this list is still a
  // destination -- see `defencePartTarget` -- because forwarding one is how a
  // rule grants a resistance the character has not got.
  const dc = model.data.defenses?.calc || {};
  for (const [family, label] of DEFENCE_PART_FAMILIES) {
    for (const p of dc[family === 'immune' ? 'immunities' : family] || []) {
      if (!p.key || expand.has(p.key)) continue;
      add(p.key, `${label}: ${p.bypass || p.energy || p.name || '—'}`);
    }
  }

  // A class's effective level. The destination is the same name the scope
  // publishes it under, so `{= class.legendary_kineticist.level}` and
  // `{class.legendary_kineticist.level += 2}` can never mean two different
  // classes.
  for (const cls of model.classNames()) {
    const name = classForwardKey(cls);
    if (!expand.has(name)) add(name, `${cls} levels`);
  }

  // A tracker's range. The pool itself is play state and nobody's to push
  // around, but how big it is is exactly the kind of thing a class feature
  // says: "your luck pool increases by 1 for every four levels" belongs in
  // the talent that grants it, not typed into the max and left to go stale.
  for (const t of model.trackers || []) {
    for (const edge of ['max', 'min']) {
      const name = trackerForwardKey(t.id, edge);
      if (!expand.has(name)) add(name, `${t.name || t.id} ${edge}`, { under: String(t.name || '').trim() || t.id });
    }
  }

  // Movement, by the same name the scope publishes it under. The family is
  // "every speed you have": a row reading zero is a speed the character has
  // not got, and "+10 ft. to your speeds" must not conjure flight out of an
  // empty Fly row -- the same line a buff's Speed row draws. Naming the row
  // outright still lands, because `{speed.fly += 30}` is how a rule *grants*
  // a fly speed, and it would be a strange sheet that refused to.
  const moves = [];
  let anySpeed = false;
  for (const sp of model.data.identity?.speeds || []) {
    const name = speedForwardKey(sp);
    if (!name || expand.has(name)) continue;
    add(name, `${String(sp.type).trim()} speed`);
    anySpeed = true;
    if ((Number(sp.base) || 0) + (Number(sp.bonusNum) || 0) > 0) moves.push(name);
  }
  if (anySpeed) {
    expand.set('speed', moves);
    list.push({ name: 'speed', label: 'Every speed you have', family: moves });
  }

  // A sphere's numbers, under the names the scope reads them by: a magic
  // sphere's caster level and save DC, a combat sphere's attack bonus and
  // DC, a skill sphere's granted ranks and DC. Each lands beside the typed
  // bonus in the same column of the sphere table and shows there in gold.
  // Read off the names the tables are drawn from rather than the worked-out
  // rows, which do not exist yet on the first pass of a fresh load -- and
  // the destinations are decided once, on that pass.
  //
  // A system the character does not use keeps its destinations, and bonuses
  // to them still apply; they are only marked `unused` so the Formulas tab
  // can leave them out of its list (otherwise a Vancian caster is offered
  // the whole sphere catalogue). See systemsInUse.
  const training = model.data.training || {};
  const using = systemsInUse(model);
  const idle = { magic: !using.power, combat: !using.might, guile: !using.guile };
  // `trained` is a sphere with a talent in it, which the Formulas tab puts in
  // front, as the sphere tables do; a skill sphere is on its list because the
  // operative chose it, so every one is.
  const sphereTargets = (system, names, columns) => {
    const tally = system === 'guile' ? null : training[system]?.tally || {};
    for (const sphere of names) {
      const key = sphereForwardKey(sphere);
      if (!key) continue;
      const under = String(sphere).trim();
      const trained = !tally || talentsIn(tally, sphere) > 0;
      for (const [suffix, what] of columns) {
        const name = `${key}.${suffix}`;
        if (!expand.has(name)) {
          add(name, `${under}: ${what}`, {
            system, under, ...(trained ? { trained } : null), ...(idle[system] ? { unused: true } : null),
          });
        }
      }
    }
  };
  sphereTargets('magic', sphereTableNames(model, 'magic'), [['cl', 'caster level'], ['dc', 'save DC']]);
  sphereTargets('combat', sphereTableNames(model, 'combat'), [['bab', 'attack bonus'], ['dc', 'save DC']]);
  sphereTargets('guile', (training.guile?.spheres || []).map((r) => r.sphere), [['ranks', 'ranks'], ['dc', 'save DC']]);

  // The three casting systems' own levels, each under its own prefix so a
  // bonus says which it means: `spheres.cl` is the Spheres of Power caster
  // level every sphere is built on, `vancian.<class>.cl` one Vancian casting
  // class's, `manifester.<class>.level` one manifesting class's. Each system
  // is offered only where the character has it, so a bonus to a caster level
  // nobody has says so rather than landing in a block that is never read.
  // `vancian.cl` and `manifester.level` are every class of the kind, which is
  // what "+1 caster level" on an item means to a character casting two ways.
  if (training.magic) {
    for (const [suffix, what] of SPHERES_TARGETS) {
      add(`spheres.${suffix}`, `Spheres of Power ${what}`, using.power ? null : { unused: true });
    }
  }
  const levelFamily = (family, rows, keyOf, label) => {
    const members = [];
    for (const r of rows || []) {
      const name = keyOf(r);
      if (!name || expand.has(name)) continue;
      add(name, `${String(r.name || r.slotType).trim()}: ${label}`);
      members.push(name);
    }
    if (!members.length) return;
    expand.set(family, members);
    list.push({ name: family, label: `Every ${label}`, family: members });
  };
  levelFamily('vancian.cl', model.data.vancian?.classes, vancianForwardKey, 'Vancian caster level');
  levelFamily('manifester.level', model.data.psionics?.classes, manifesterForwardKey, 'manifester level');
  // A casting class's spells per day, one spell level at a time, and all of
  // its levels at once: a ring of wizardry is `{vancian.wizard.slots.1 +=
  // target.base}`.
  for (const c of model.data.vancian?.classes || []) {
    const every = vancianSlotKey(c, 0)?.replace(/\.0$/, '');
    if (!every || expand.has(every)) continue;
    const members = [];
    for (const s of c.spells || []) {
      const name = vancianSlotKey(c, s.level);
      if (expand.has(name)) continue;
      add(name, `${String(c.name || c.slotType).trim()}: level ${s.level} spells per day`);
      members.push(name);
    }
    if (!members.length) continue;
    expand.set(every, members);
    list.push({ name: every, label: `${String(c.name || c.slotType).trim()}: spells per day at every level`, family: members });
  }

  // The most essence one veil can hold. A talent or class feature that raises
  // it ("Capacity Increase") adds to the class blocks' cap; see recomputeAkashic.
  // The daily pools beside it each land next to the bonus box the tab already
  // has for them: the essence pool, power points, and the operative's plans
  // and leverage. A system nobody plays with keeps them, unlisted.
  if (model.data.akashic) {
    add('essence.cap', 'Essence capacity', using.akashic ? null : { unused: true });
    add('essence.pool', 'Essence per day', using.akashic ? null : { unused: true });
  }
  if (model.data.psionics) add('pp.pool', 'Power points', using.psionic ? null : { unused: true });
  if (model.data.maneuvers) {
    add('initiator.level', 'Initiator level', using.maneuvers ? null : { unused: true });
    add('initiator.dc', 'Every maneuver save DC', using.maneuvers ? null : { unused: true });
  }
  if (training.guile) {
    const guile = using.guile ? null : { unused: true };
    add('operative.plans', 'Plans', guile);
    add('operative.utilityPlans', 'Utility plans', guile);
    add('operative.leverage', 'Skill leverage uses', guile);
  }
  // Talents counted for unarmed damage, beside the Extra effective talents box.
  if (training.combat?.unarmed) add('unarmed.talents', 'Unarmed strike: effective talents');

  /*
   * The companions, every number of theirs that is rolled or asked for in a
   * fight or a conversation: the six ability scores, the armour classes, CMD
   * and CMB, attack and damage, the saves, initiative, hit points and each
   * skill by name -- `animalCompanion.skill.perception`, `eidolon.attack.bite`.
   *
   * Which is what makes a companion's equipment work at all. A saddle, a
   * barding, an amulet of mighty fists: each is a row on the companion's own
   * Items panel whose effect is prose, and prose forwards. Nothing about the
   * mechanism is new -- it is the same `{… += …}` the character's own gear
   * uses -- it is only that a companion's stats had no names to aim at.
   *
   * Offered for a companion that is *in use*, so a bonus aimed at an eidolon
   * nobody has summoned says so rather than landing in a block that is never
   * read. Naming one is enough to bring the list into being; so is giving it
   * something to wear.
   */
  for (const kind of COMPANION_KINDS) {
    for (const comp of model.data[kind] || []) {
      if (!companionInUse(kind, comp) || !comp.id) continue;
      // Each companion offers its stats under its own id -- the bare kind
      // name for the first of a kind, eidolon2 and so on after -- which is
      // the same name the scope reads them under.
      const kindLabel = COMPANION_LABELS[kind] || kind;
      const own = String(comp.name || '').trim() || kindLabel;
      const prefixes = [[comp.id, comp.id === kind ? own : `${own} (${comp.id})`]];
      // Every destination of one companion is filed under the one heading,
      // the same one its readable numbers go under.
      const mine = { under: companionHeading(kind, comp) };
      for (const [prefix, label] of prefixes) {
        const under = (name) => `${prefix}.${name}`;
        for (const [name, what] of COMPANION_TARGETS) add(under(name), `${label}: ${what}`, mine);
        // Only an eidolon has an evolution pool; it lands beside the bonus
        // evolution points box.
        if (kind === 'eidolon') add(under('evoPool'), `${label}: evolution points`, mine);
        // The character's names for the same numbers land on them as well,
        // unlisted, so a bonus written either way arrives.
        for (const [alias, name] of Object.entries(COMPANION_ALIASES)) expand.set(under(alias), [under(name)]);
        for (const [name, members] of Object.entries(COMPANION_FAMILIES)) {
          const into = members.map(under);
          expand.set(under(name), into);
          list.push({ name: under(name), label: `${label}: all ${name === 'ac' ? 'armour classes' : name}`, family: into, ...mine });
        }
        const compSkills = [];
        for (const sk of comp.skills || []) {
          const key = companionSkillKey(sk);
          if (!key || key === 'x' || expand.has(under(`skill.${key}`))) continue;
          add(under(`skill.${key}`), `${label}: ${skillLabel(sk.name, sk.spec)}`, mine);
          compSkills.push(under(`skill.${key}`));
        }
        expand.set(under('skill'), compSkills);
        list.push({ name: under('skill'), label: `${label}: every skill`, family: compSkills, ...mine });
        for (const a of comp.attacks || []) {
          const key = companionAttackKey(a);
          if (!key || key === 'x' || expand.has(under(`attack.${key}`))) continue;
          add(under(`attack.${key}`), `${label}: ${a.type} attack`, mine);
          add(under(`damage.${key}`), `${label}: ${a.type} damage`, mine);
        }
      }
    }
  }

  expand.set('skill', skills);
  list.push({ name: 'skill', label: 'Every skill', family: skills });
  for (const [name, label, members] of skillGroups) {
    if (expand.has(name)) continue;               // a skill of that very name is itself
    expand.set(name, members);
    list.push({ name, label, family: members });
  }
  for (const [name, members] of Object.entries(FORWARD_FAMILIES)) {
    expand.set(name, members);
    list.push({ name, label: `All ${name === 'ac' ? 'armour classes' : name}`, family: members });
  }
  // An AC bonus by its type: `{ac.natural += 2}` is a natural armor bonus,
  // on the armour classes a natural armor bonus counts for.
  const acPart = new Map();
  for (const type of AC_PART_TYPES) {
    const name = `ac.${type}`;
    const members = acPartReach(type);
    expand.set(name, members);
    acPart.set(name, type);
    list.push({ name, label: `${bonusColumnName(type)} bonus to AC`, family: members });
  }
  // An ability score's bonus by its type, the same way: `{str.profane += 2}`
  // is a profane bonus to the Strength score, and `{str.temp.profane += 2}`
  // one to the working score. Every type that can be a bonus to a score, and
  // the types of the columns the player added (a column of that type takes
  // it in; see typedColumns). Not listed: the score itself is.
  const scoreTypes = new Set([
    ...Object.entries(BONUS_TYPES).filter(([, t]) => t.scores !== false).map(([key]) => key),
    ...ABILITY_COLUMN_TABLES.flatMap((table) => abilityColumns(model.data, table).map((col) => bonusTypeKey(col?.type))),
  ]);
  for (const type of scoreTypes) {
    if (!/^[a-z]\w*$/.test(type) || ABILITY_BRANCH.has(type)) continue;
    for (const ab of ABILITIES) {
      for (const [name, into] of [[`${ab}.${type}`, `${ab}.score`], [`${ab}.temp.${type}`, `${ab}.temp`]]) {
        if (expand.has(name)) continue;
        expand.set(name, [into]);
        acPart.set(name, type);
      }
    }
  }

  // Weapons are matched rather than enumerated. "Melee weapons", "axes" and
  // "the guitar axe" are all the same shape of rule -- a condition on which
  // rows a bonus reaches -- and a character with eight weapons in four
  // groups would otherwise need a hundred and change names listed out.
  const weapons = model.data.equipment?.weapons || [];
  const handles = model.weaponHandles();
  const groups = new Set(weapons.flatMap((w) => (w.groups || []).filter(Boolean).map(slug)));
  const weaponTarget = (name) => {
    let rest = name;
    if (rest.startsWith('weapon.')) rest = rest.slice('weapon.'.length);
    else if (rest !== 'weapon' && !/^damage(\.|$)/.test(rest)) return null;
    if (rest === 'weapon') return null;
    // Longest first, so "damage.crit" is not read as "damage" with a
    // selector called "crit" hanging off the front of nothing.
    const channel = WEAPON_CHANNELS.find((ch) => rest === ch || rest.endsWith(`.${ch}`));
    if (!channel) return null;
    const sel = rest === channel ? '' : rest.slice(0, -(channel.length + 1));
    // A selector that names no group and no weapon on this character is a
    // misspelling and is reported as one. A shape that simply matches
    // nothing today -- "melee weapons" on a character carrying only a bow --
    // is not: the rule is right, and it will apply the moment one is bought.
    // A weapon answers to its handle and to its whole slugged name alike:
    // the handle is what anyone will actually type, but a rule written
    // before the row had one must not stop working.
    const named = (w, i) => handles[i] === sel || slug(w.name) === sel;
    if (sel && !WEAPON_SHAPES.has(sel) && !groups.has(sel)
      && !weapons.some(named)) return null;
    const matches = (w, i) => {
      if (!sel) return true;
      const type = String(w.attackType || '').toLowerCase();
      if (WEAPON_SHAPES.has(sel)) return type.includes(sel);
      return (w.groups || []).some((g) => slug(g) === sel) || named(w, i);
    };
    return weapons.flatMap((w, i) => (matches(w, i) ? [`weapon.${i}.${channel}`] : []));
  };
  for (const [ch, label] of WEAPON_CHANNEL_LABELS) {
    list.push({ name: ch === 'attack' ? `weapon.${ch}` : ch, label: `${label}, every weapon`, under: 'Every weapon' });
  }
  // Each selector under a heading of its own, called what it selects: a shape
  // by the kind of attack, a group as the rows write it, a handle by the
  // weapon's own name.
  const heading = new Map([['melee', 'Melee weapons'], ['ranged', 'Ranged weapons'], ['cmb', 'Combat maneuvers']]);
  for (const w of weapons) {
    for (const g of w.groups || []) if (g && !heading.has(slug(g))) heading.set(slug(g), String(g).trim());
  }
  handles.forEach((h, i) => { if (h && !heading.has(h)) heading.set(h, String(weapons[i]?.name || h).trim()); });
  for (const sel of [...WEAPON_SHAPES, ...groups, ...handles]) {
    if (!sel) continue;
    for (const [ch, label] of WEAPON_CHANNEL_LABELS) {
      list.push({ name: `weapon.${sel}.${ch}`, label: `${label}, ${sel.replace(/_/g, ' ')}`, under: heading.get(sel) || sel });
    }
  }

  // A destination answers to the same spellings a value does: whatever case
  // it is typed in, and the workbook's name for it where there is one. It is
  // one rule -- "the name means the name" -- and it would be a poor sheet
  // that read `Fort` happily and then refused `{Fort += 2}`.
  const folded = new Map([...expand.keys()].map((n) => [n.toLowerCase(), n]));
  for (const [alias, path] of Object.entries(SHEET_ALIASES)) {
    if (expand.has(path)) folded.set(alias.toLowerCase(), path);
  }
  const canonical = (name) => folded.get(String(name).toLowerCase());

  /*
   * A part of a defence box, matched rather than listed.
   *
   * `{resistance.fire += 10}` on a character with no resistances at all is
   * Energy Resistance doing what it says: the rule creates the resistance, it
   * does not fail to find one. The same goes for `{dr.silver += 5}` and
   * `{immune.sleep += 1}` -- an immunity is a switch, so any positive amount
   * turns it on and a negative one suppresses an immunity that was typed in.
   *
   * Which means the misspelling this cannot catch is the energy's own name:
   * `{resistance.frost += 10}` grants resistance to frost, and says so in the
   * box, where it is the sort of mistake a reader spots at once. That is the
   * trade for being able to grant one at all.
   */
  const defencePartTarget = (name) => {
    const dot = String(name).indexOf('.');
    if (dot < 0) return null;
    const family = name.slice(0, dot);
    const part = slug(name.slice(dot + 1));
    if (!DEFENCE_PART_FAMILIES.some(([f]) => f === family) || part === 'x') return null;
    return [`${family}.${part}`];
  };

  // `target` per destination key, computed on first request and cached.
  // Bonuses are evaluated once per recompute, before any is applied; a
  // tooltip rendered afterwards must use the same pre-bonus values, not
  // values that already include the bonus.
  const facts = new Map();
  let names = null;
  return {
    list,
    expand: (name) => expand.get(name) || expand.get(canonical(name))
      || defencePartTarget(name) || weaponTarget(name),
    known: (name) => (names ??= new NameIndex(model.scopeNames())).has(name),
    targetOf: (key, scope) => {
      if (!facts.has(key)) facts.set(key, targetFacts(model, key, scope ?? model.scope()));
      return facts.get(key);
    },
    columnsOf: (key) => typedColumns(model, key),
    absorbs: (key, e) => gearColumnTakes(model, key, e),
    // The type a destination names where the bonus names none: `ac.natural`,
    // `str.profane`. An enhancement bonus sent to the natural armor is the
    // amulet's kind.
    typeOf: (names, written = '') => {
      const part = acPart.get((names || []).map((n) => canonical(n) || n).find((n) => acPart.has(n)));
      if (!part) return '';
      if (!written) return part;
      return part === 'natural' && written === 'enhancement' ? 'enhancedNatural' : '';
    },
    // "All armour classes" is the ones a bonus of this type counts for: a
    // natural armor bonus does not reach touch AC, nor a dodge bonus
    // flat-footed, and a deflection bonus counts for CMD as well (a gear
    // row's "AC, Deflection" is sent this way). An armour class named on its
    // own gets what is sent to it.
    // A sheet saved while every type reached all three is measured that way
    // first (`oldAcReach`, see Character's constructor).
    //
    // A penalty to every armour class reaches CMD whatever its type ("any
    // penalties to a creature's AC also apply to its CMD"), and a companion's
    // armour classes follow the type the same way. Both came later, and a
    // sheet saved before them is measured without them first
    // (`oldAcPenalty`).
    reach: (name, into, type, sign = 1) => {
      const flags = acReachOf(type);
      const typed = (list) => list.filter((key) => !(/(^|\.)ac\.touch$/.test(key) && flags.touch === false)
        && !(/(^|\.)ac\.flatFooted$/.test(key) && flags.flatFooted === false));
      if (canonical(name) !== 'ac') {
        // `<companion>.ac`: its three armour classes.
        const family = /\.ac$/i.test(String(name)) && into.length > 1 && into.every((key) => /\.ac\.\w+$/.test(key));
        return family && !model.oldAcPenalty ? typed(into) : into;
      }
      if (model.oldAcReach) return into;
      const reached = typed(into);
      const toCmd = acTypeReachesCmd(type) || (sign < 0 && !model.oldAcPenalty);
      return toCmd ? [...reached, 'ac.cmd'] : reached;
    },
  };
}

/**
 * Whether an item's bonus goes into the Stats tab's Gear column rather than
 * being forwarded: an enhancement bonus above 0 from a gear or Other row,
 * aimed at the permanent score of an ability that has a build entry.
 */
export function gearColumnTakes(model, key, e) {
  const ability = /^(str|dex|con|int|wis|cha)\.score$/.exec(key);
  return !!ability && !!model.data.statsBuild?.[ability[1]] && /^(gear|other)Bonus:/.test(e.path)
    && e.type === 'enhancement' && !e.temporary && e.value > 0;
}

/** The enhancement bonuses items give an ability score, for its Gear column. */
export function gearItemBonuses(model, key) {
  return (model.contributions?.absorbed?.[`${key}.score`] || []).map((e) => ({
    where: describeSource(e.path, model.data), value: e.value,
  }));
}

/** A save's bonus columns, by the bonus type each one is. */
const SAVE_COLUMN_TYPES = columnTypes(SAVE_BONUS_TYPES);
/** The AC row's columns, by type; `natural` is the armour itself. */
const AC_COLUMN_TYPES = columnTypes(AC_BONUS_TYPES);

/**
 * A destination's own typed columns, as `{type: value}`, for the stacking in
 * resolveContributions: a forwarded bonus of a type the destination already
 * holds counts only for what it adds past it. Saves read their bonus row, the
 * armour classes and CMD the AC row -- each only the columns it takes -- and
 * an ability score its build. Untyped, dodge and circumstance columns are not
 * here, because those stack.
 *
 * A type ABP shares (resistance, deflection, an ability's enhancement) is an
 * `abpPair` rather than a number, so a bonus of it joins the typed half and
 * stacks with ABP up to the cap (typedGain).
 */
export function typedColumns(model, key) {
  const c = model.data;
  const row = (resolved, map, types, filter) => {
    const out = {};
    for (const [type, cols] of Object.entries(map)) {
      const flags = types.find(([k]) => k === cols[cols.length - 1])?.[2];
      if (filter && flags && flags[filter] === false) continue;
      out[type] = cols.length === 2 ? abpPair(resolved?.[cols[0]], resolved?.[cols[1]], ABP_DEFENCE_CAP)
        : Number(resolved?.[cols[0]]) || 0;
    }
    return out;
  };
  const save = /^saves\.(fortitude|reflex|will)$/.exec(key);
  if (save) {
    const base = row(c.saves?.[save[1]]?.bonusesResolved, SAVE_COLUMN_TYPES, SAVE_BONUS_TYPES);
    const own = customDefenceColumns(c, 'saves').map(({ col, key: type }) => ({ type, value: col.resolved?.[save[1]] }));
    return withOwnColumns(base, own);
  }
  const ac = { 'ac.total': null, 'ac.touch': 'touch', 'ac.flatFooted': 'flatFooted', 'ac.cmd': 'cmd' };
  if (key in ac) {
    let out = row(c.defenses?.acBonusesResolved, AC_COLUMN_TYPES, AC_BONUS_TYPES, ac[key]);
    if (key !== 'ac.cmd') {
      const own = customDefenceColumns(c, 'ac').map(({ col, key: type }) => ({ type, value: col.resolved?.value }));
      out = withOwnColumns(out, own);
    }
    // A gear row's "Natural Armor" arrives as `natural` now (bonusTypeKey);
    // `natural_armor` is what it used to arrive as, kept for text written so.
    if ('natural' in out) out.natural_armor = out.natural;
    // The armour and shield worn are bonuses of those types too, on every
    // armour class a touch attack does not ignore, and never on CMD.
    if (key === 'ac.total' || key === 'ac.flatFooted') {
      const worn = armorParts(c);
      out.armor = Number(worn.armor) || 0;
      out.shield = Number(worn.shield) || 0;
    }
    return out;
  }
  // A companion's armour is an armour bonus on the two armour classes it
  // reaches, so a forwarded armour bonus (mage armour) does not stack with it.
  const compAc = /^([A-Za-z]\w*)\.ac\.(total|flatFooted)$/.exec(key);
  const comp = compAc && companionById(c, compAc[1]);
  if (comp) {
    const worn = companionArmor(comp.kind, comp.b)?.ac || 0;
    return worn ? { armor: worn } : null;
  }
  const ability = /^(str|dex|con|int|wis|cha)\.(score|temp)$/.exec(key);
  if (ability) {
    const b = c.statsBuild?.[ability[1]] || {};
    // The two tables by type (buildColumnsByType): the enhancement is ABP's
    // prowess with the gear, and a temporary one joins the same pair. The
    // columns the player added count as their type's column too.
    const cols = buildColumnsByType(b, b.resolved?.gearItems);
    const own = ownColumnsOf(c, ability[1]);
    const temporary = withOwnColumns(cols.temporary, own?.temporary);
    // The working score: an enhancement bonus there is temporary, and joins
    // the same pair. Its other types still stack with the built-in columns
    // as they always did, and settle against an added column of their type.
    if (ability[2] === 'temp') return withOwnColumns({ enhancement: cols.temporary.enhancement }, own?.temporary);
    // The score: a temporary column is `temp.<type>` where the permanent
    // table has its type too, so the two are told apart.
    const out = withOwnColumns(cols.permanent, own?.permanent);
    for (const [type, have] of Object.entries(temporary)) out[type in out ? `temp.${type}` : type] = have;
    return out;
  }
  return null;
}

/** What forwarded bonuses come to at one destination. */
/**
 * What flat-footed takes off a total, of the bonuses forwarded to it: the
 * dodge bonuses that count there (a type an armour class loses flat-footed).
 */
export function forwardedLostFlatFooted(model, name) {
  const counted = model.contributions?.countedAt?.[name];
  let lost = 0;
  for (const e of model.contributions?.by?.[name] || []) {
    if (counted && !counted.has(e)) continue;
    if (acReachOf(e.type).flatFooted === false) lost += Math.max(0, Number(e.value) || 0);
  }
  return lost;
}

export function forwarded(model, name) {
  return Number(model.contributions?.totals?.[name]) || 0;
}

/**
 * The same total, split by when it applies.
 *
 * Only ability scores ask this, and they ask it because the sheet does: a
 * permanent bonus moves the score, a temporary one moves only the working
 * score every derived number is built from, and the Stats tab keeps a table
 * for each. Everywhere else the two are the same number and the split is
 * ignored.
 */
export function forwardedSplit(model, name, pick = null) {
  const counted = model.contributions?.countedAt?.[name];
  const overlaps = model.contributions?.overlapAt?.[name];
  const out = { permanent: 0, temporary: 0, total: 0 };
  for (const e of model.contributions?.by?.[name] || []) {
    if (e.error || !e.value || !picksType(pick, e)) continue;
    if (counted && !counted.has(e)) continue;
    // What a column of the same type already gave is not given twice.
    const value = e.value - (overlaps?.get(e)?.overlap || 0);
    out[e.temporary ? 'temporary' : 'permanent'] += value;
    out.total += value;
  }
  return out;
}

/**
 * Whether a bonus is one `pick` asks for, by its type (with or without
 * `temp.`): `{ type }` the bonuses of that type, `{ notTypes }` the bonuses
 * of none of those. No `pick` is every bonus. A column the player added to
 * an ability table shows the bonuses of its type, and Fwd the rest.
 */
function picksType(pick, e) {
  if (!pick) return true;
  const type = baseType(e.type);
  if (typeof pick.type === 'string') return type === pick.type;
  return !(pick.notTypes || []).includes(type);
}

/**
 * What is arriving at one destination, and from where -- the view a number
 * owes its reader when part of it was decided somewhere else entirely.
 *
 * Returns null when nothing is forwarded there, so a caller can leave the
 * display alone rather than render an empty explanation of nothing.
 * `pick` narrows it by type (picksType).
 */
export function forwardedInto(model, name, only = '', pick = null) {
  const want = only === 'permanent' ? false : only === 'temporary' ? true : null;
  const split = forwardedSplit(model, name, pick);
  const total = want === null ? (pick ? split.total : forwarded(model, name))
    : (want ? split.temporary : split.permanent);
  const counted = model.contributions?.countedAt?.[name];
  const overlaps = model.contributions?.overlapAt?.[name];
  // Superseded bonuses stay on the list. A size bonus that lost to a bigger
  // size bonus has not gone away -- it is the reason the bigger one is not
  // adding to it -- and a reader who cannot see it will write it in again.
  // So does one a column of its type covers, saying how much it covered.
  const from = (model.contributions?.by?.[name] || [])
    .filter((e) => e.value && (want === null || !!e.temporary === want) && picksType(pick, e))
    .map((e) => {
      const o = overlaps?.get(e);
      return {
        where: describeSource(e.path, model.data),
        // The place it was written, as ui/formula-places.js reads it.
        path: e.path,
        value: e.value,
        expr: e.said || e.expr,
        sign: e.sign,
        type: e.type,
        temporary: !!e.temporary,
        counts: !counted || counted.has(e),
        ...(o ? { column: o.column, adds: e.value - o.overlap, ...(o.pair ? { pair: o.pair } : {}) } : {}),
      };
    });
  return from.length ? { total, from } : null;
}

/**
 * Why a forwarded bonus adds less than it says, in words, or '' when it adds
 * all of it: a bigger bonus of its type is already there, or the
 * destination's own column of that type is.
 */
export function stackingNote(x) {
  if (x.column) {
    const adds = x.adds > 0 ? `adds ${x.adds}` : 'adds nothing';
    // An ABP pair names ABP's cap where that is what stopped it, and its typed
    // half where that is.
    const why = abpPairReason(x.value, x.pair, x.type)
      || `the ${x.type} column already gives ${x.pair ? x.pair.typed : x.column}`;
    return `  (${adds}: ${why})`;
  }
  return x.counts ? '' : `  (does not stack with the other ${x.type})`;
}

/**
 * One bonus from forwardedInto as a line of text: "+1 from Level 8: += 1".
 * `to` names the destination, where one line lists several.
 */
export function forwardedLine(x, to = '') {
  return `${fmt(x.value)}${x.type ? ` ${x.type}` : ''}${to ? ` to ${to}` : ''} from ${x.where}`
    + `: ${x.sign < 0 ? '-=' : '+='} ${x.expr}${stackingNote(x)}`;
}

/**
 * Resolve every {name = expr} on the character into `this.inlineNames`,
 * available to trackers, weapon tokens, skill formulas and other inline
 * tokens through the formula scope.
 *
 * `late` is set on the second recompute pass, the first time through it: the
 * bonuses aimed at anything totalled after the early stats are worked out
 * again then (see below).
 */
export function resolveInlineNames(model, { late = false } = {}) {
  const sources = model.proseSources();
  const defs = collectDefinitions(sources);
  const bonuses = collectContributions(sources);
  // Base scope excludes inline names (they are being computed) and skill
  // totals (skills may read names, so names must not read skills — that
  // rules out cycles between the two).
  model.inlineNames = {};
  const base = model.scope();
  // What the sheet works out for itself, captured before `skill` is emptied
  // so that a definition cannot take a skill's name either. A NameIndex
  // rather than a Set, because `{Level = 30}` shadows `level` just as surely
  // as `{level = 30}` does -- the lookup would find the capitalised one first
  // and the sheet would show two different numbers for the same word.
  const builtin = new NameIndex(flatNames(base));
  base.skill = {};

  // A definition may not take a name the sheet already works out. The scope
  // merge has always refused to overwrite one, but refusing quietly is the
  // worst of both worlds: {level = 30} would show 30 where it was written
  // while every formula reading `level` went on getting the real number.
  // Better to say so and publish nothing.
  const shadowed = [];
  for (const d of defs) {
    const reason = shadowReason(d.name, builtin);
    if (reason) shadowed.push({ name: d.name, path: d.path, reason });
  }

  // Where a bonus may be sent. The sheet's own destinations are decided once
  // a recompute, on its first pass, and kept, so what `target` read stays
  // what the tooltips show. The names the character defines are destinations
  // too -- `{infusion.spec += 1}` -- and are worked out with the names below.
  const sheet = model.contributions?.targets?.sheet || model.contributions?.targets || model.forwardTargets();
  const own = ownNameTargets(defs, shadowed, sheet);
  const {
    values, errors, duplicates, bonuses: named, before,
  } = resolveDefinitions(defs, base, { list: bonuses, into: own.find });

  for (const s of shadowed) {
    delete values[s.name];
    errors.push({ name: s.name, path: s.path, error: s.reason, shadow: true });
  }

  model.inlineNames = values;
  model.inlineErrors = errors;
  model.inlineDefinitions = defs;
  model.inlineDuplicates = duplicates;
  model.inlineShadowed = shadowed;

  const targets = withNameTargets(model, sheet, own, before);
  // Kept beside the answers: the view needs to call a destination by its
  // name ("Bluff", not "skill.bluff") and rebuilding the list per tooltip
  // would walk every skill again for every token on the tab.
  model.forwardTargetList = targets.list;

  // Forwarded bonuses are worked out here too. The second recompute pass
  // re-resolves the names (a name may read a save that a bonus has just
  // moved) but keeps the amounts this pass arrived at for every bonus aimed
  // at a stat totalled before the prose: worked out again, one could feed
  // itself, and settle somewhere that depended on where it started.
  //
  // Names first, bonuses second. A bonus may be written in terms of a name
  // the character defines. A bonus sent *to* a name is the one exception: it
  // is worked out with the names, in their dependency order, so a loop
  // through it is reported as a circular definition (resolveDefinitions), and
  // the amounts it came to are listed here as they are (`named`).
  if (!model.contributions) {
    model.contributions = resolveContributions(bonuses, values, model.scope(), targets, null, named);
    // A bonus to an ability score moves what nearly everything else is built
    // on, so those are settled first. Where one landed and another bonus is
    // aimed at an early stat, the second pass works the sheet out with the
    // ability-score bonuses alone, and that other bonus is worked out again
    // against it: `{ac += cha.mod}` reads the Charisma that
    // `{cha.score += 4}` and a headband's enhancement bonus arrive at. The
    // third pass then puts every amount in.
    const full = model.contributions;
    const scores = [];
    let others = false;
    full.entries.forEach((e, i) => {
      const lands = landings(e);
      if (lands.some(abilityScore)) scores.push(i);
      else if (lands.some(totalledEarly)) others = true;
    });
    if (others && !model.oldBonusOrder && scores.some((i) => full.entries[i].value)) {
      model.contributions = {
        ...resolveContributions(scores.map((i) => bonuses[i]), values, model.scope(), targets,
          (c, j) => full.entries[scores[j]]),
        full,
      };
    }
  } else if (late || named.size) {
    // A bonus aimed only at something totalled later -- a skill, a
    // companion, a weapon, a tracker -- is worked out again, against a sheet
    // that now has the early bonuses in it. The first pass read everything
    // before any bonus, so a companion's Hit Dice did not yet follow a
    // `{spheres.cl += 1}`, and `{conjured.cha.score += floor(conjured.hd/2)}`
    // came out short. Nothing it reads can have been moved by it: the late
    // stats are totalled after the prose, and the companions, the one
    // exception, were worked out without their bonuses for this (see
    // Character#computePass). `targets` is the first pass's, so what `target`
    // read stays what the tooltips show.
    //
    // A pass that only reads the names again keeps every amount, except the
    // ones sent to names, which are what the names now came to.
    //
    // Where this pass had the ability-score bonuses alone (`full`, above),
    // only those keep their amounts, and the recompute takes a third pass
    // with everything in (`unsettled`).
    const staged = !!model.contributions.full;
    const prior = model.contributions.full || model.contributions;
    const stands = staged ? abilityScore : totalledEarly;
    const keep = (c, i) => {
      const e = prior.entries[i];
      if (!e || e.path !== c.path || e.raw !== c.raw) return null;
      return !(late || staged) || landings(e).some(stands) ? e : null;
    };
    model.contributions = resolveContributions(bonuses, values, model.scope(), targets, keep, named);
    if (staged) model.contributions.unsettled = true;
  }
  // Every name the prose *reads*, kept beside every name it defines: the
  // parse of each expression is cached by source, so the second pass costs
  // little and orphans() becomes a set lookup rather than another walk.
  model.inlineUses = collectUses(sources);
}

/**
 * The names the character defines, as destinations. `find(target)` is the
 * name a bonus sent to `target` lands on, or null; it ignores case, as every
 * destination does. A name the sheet refuses (shadowReason) is not one, and a
 * sheet destination spelled the same way wins.
 */
function ownNameTargets(defs, shadowed, sheet) {
  const refused = new Set(shadowed.map((s) => s.name));
  const names = new Map();        // name -> where the definition in force is written
  const folded = new Map();
  for (const d of defs) {
    if (refused.has(d.name) || names.has(d.name) || sheet.expand(d.name)) continue;
    names.set(d.name, d.path);
    if (!folded.has(d.name.toLowerCase())) folded.set(d.name.toLowerCase(), d.name);
  }
  const find = (t) => {
    if (!names.size || sheet.expand(t)) return null;
    return names.has(t) ? t : folded.get(String(t).toLowerCase()) ?? null;
  };
  return { names, find };
}

/**
 * The sheet's destinations with the character's own names added: listed for
 * the Formulas tab under where each is defined, expanded, and read as
 * `target` (their value before bonuses, `before`). `sheet` stays on it, for
 * the next pass to start from.
 */
function withNameTargets(model, sheet, own, before) {
  if (!own.names.size) return sheet;
  const listed = [...own.names].map(([name, path]) => ({
    name, label: name, where: describeSource(path, model.data), mine: true,
  }));
  return {
    ...sheet,
    sheet,
    list: [...sheet.list, ...listed],
    expand: (t) => sheet.expand(t) || (own.find(t) ? [own.find(t)] : null),
    targetOf: (key, scope) => (own.names.has(key) ? nameTarget(before[key]) : sheet.targetOf(key, scope)),
  };
}

/**
 * Every prose field that may carry {…} tokens, as {path, text}. Kept in one
 * place so the resolver, the renderer and the audit agree on the set.
 */
export function proseSources(model) {
  const d = model.data;
  const out = [];
  const push = (path, text, scope, opts = null) => {
    if (typeof text === 'string' && hasTokens(text)) out.push({ path, text, scope, ...opts });
  };
  // The feature grid is a twenty-level plan, so it holds rows for levels the
  // character has not reached. Those are marked: a name defined in one is
  // inert until something reads it, but a *bonus* written in one would apply
  // the moment it was typed, and a talent taken at 16 must not be adding to
  // anything at 15.
  const level = Number(d.identity?.level) || 0;
  for (const feature of d.progression?.actionFeatures || []) push(`actionFeature:${feature.id}`,feature.note);
  for (const [cls, g] of Object.entries(d.progression?.classFeatures || {})) {
    for (const [lvl, row] of Object.entries(g.byLevel || {})) {
      const future = Math.floor(Number(lvl)) > level ? { future: true } : null;
      for (const [col, value] of Object.entries(row || {})) {
        // A cell shared by two rule groups holds one entry per group.
        if (value && typeof value === 'object') {
          for (const [key, text] of Object.entries(value)) {
            push(`feature:${cls}:${lvl}:${col}:${key}`, text, null, future);
          }
        } else push(`feature:${cls}:${lvl}:${col}`, value, null, future);
      }
    }
    /*
     * What the class's features do -- the notes under the ladder -- are prose
     * too, and the natural place for a feature's rule: "Rage: {rage.rounds.max
     * = 4 + con.mod + 2 * (level - 1)}". A sheet written by an earlier version
     * kept this text on the Template tab, where it was walked; when it moved
     * under the class, the walk did not follow, so a name defined there
     * displayed its value and reached nothing.
     *
     * A note is one entry per feature, not per level, so the level it waits
     * on is read off the ladder: the first cell that names the feature. Until
     * the character is there, the note is future exactly as that cell is --
     * a name defined in it still reads, a bonus written in it does not apply.
     * A feature that scales is named on the ladder at every step and comes
     * online at the first; the note's own formula does the scaling from
     * `level`. A note the ladder never names is not gated at all.
     *
     * The name goes last in the path, as a maneuver's does, because it is the
     * part that may hold a colon.
     */
    for (const n of g.notes || []) {
      const at = model.classFeatureNoteLevel(cls, n?.name);
      push(`featureNote:${cls}:${n?.name ?? ''}`, n?.text, null, at !== null && at > level ? { future: true } : null);
    }
  }
  // A template feature, its sub-abilities and the cells of their tables:
  // everything a player writes on that tab reads {…} the way prose does. A
  // companion's templates are pushed the same way under its own tag.
  const pushTemplates = (prefix, templates) => (templates || []).forEach((tp, ti) => (tp?.features || []).forEach((f, fi) => {
    const entry = (path, x) => {
      push(path, x.text);
      (x.tables || []).forEach((t, bi) => (t.rows || []).forEach((row, ri) => {
        (row.cells || []).forEach((cell, ci) => push(`${path}:table:${bi}:${ri}:${ci}`, cell));
      }));
    };
    entry(`${prefix}:${ti}:${fi}`, f);
    (f.children || []).forEach((c, ci) => entry(`${prefix}:${ti}:${fi}:${ci}`, c));
  }));
  pushTemplates('template', d.templates);
  // The defence boxes. Each is a sentence a player writes -- "5/magic",
  // "fire 10, cold 5" -- and each of those numbers is a rule: DR that follows
  // half your level, resistance that follows the essence invested in a veil.
  // Written as `{= …}` they stay right, and the box is parsed from what they
  // come to (see stats/defence-lists.js).
  for (const key of ['spellResistance', 'dr', 'resistance', 'weakness', 'immunities']) {
    push(`defenses:${key}`, d.defenses?.[key]);
  }
  (d.notes || []).forEach((n, i) => push(`note:${i}`, n.body));
  // A monster block's prose -- a breath weapon's DC in its special attacks,
  // a racial bonus in its racial modifiers -- read like any note.
  if (d.monster) for (const key of MONSTER_PROSE_FIELDS) push(`monster:${key}`, d.monster[key]);
  // A caster level marked to count toward another is the bonus that says so
  // (see model/transparency.js), read with the rest.
  for (const s of transparencySources(model)) push(s.path, s.text);
  // The Formulas tab's own writing space: the place for a rule that is about
  // nothing in particular. Read exactly like any other prose on the sheet.
  push('formulas', d.formulaNotes);
  push('approvalNotes', d.extras?.approvalNotes);
  (d.backgroundSections || []).forEach((s, i) => push(`background:${i}`, s.text));
  for (const [k, slot] of Object.entries(d.traitSlots || {})) {
    if (k === 'additional') (slot || []).forEach((t, i) => push(`trait:additional:${i}`, t.text));
    else push(`trait:${k}`, slot?.text);
  }
  /*
   * Race traits, on the same footing as the trait slots above.
   *
   * They were the one kind of trait never walked, which was hard to catch from
   * the sheet: the text is drawn with `prose`, so a `{skill.disguise += 2}`
   * written in a race trait *resolved and showed its 2* — it simply never
   * reached the skill. A racial bonus is one of the most ordinary things a
   * player writes ("Oni-Spawn Tieflings gain a +2 racial bonus on Disguise and
   * Intimidate"), and every drawback beside it worked, so the sheet looked
   * like it had taken the bonus and quietly had not.
   *
   * An older document stores a race trait as a bare string rather than
   * `{ name, text }` — the palette already reads both — so both are taken.
   */
  (d.raceTraits || []).forEach((t, i) => {
    push(`raceTrait:${i}`, typeof t === 'string' ? t : t?.text);
  });
  // A tier above the one the character has reached is a plan: its text still
  // resolves and still shows, but a bonus written there has not been earned.
  const mythicTier = Number(d.identity?.mythicTier) || 0;
  // The core ladder (a campaign rule) grants nothing on a tier with no feat,
  // so whatever is written in that slot waits, as a tier not reached does.
  (d.mythic?.abilities || []).forEach((a, i) => {
    const ahead = i + 1 > mythicTier ? { future: true } : null;
    const noFeat = mythicTierGrantOf(d, i + 1, a.feat) ? ahead : { future: true };
    push(`mythic:${i}`, a.name, null, ahead);
    push(`mythic:${i}:effect`, a.effect, null, ahead);
    push(`mythic:${i}:featChoice`, a.featChoice, null, noFeat);
    push(`mythic:${i}:featEffect`, a.featEffect, null, noFeat);
  });
  // Core ABP's legendary gifts, written down once they arrive at 19th.
  push('abp:gifts', d.progressionPicks?.legendaryGifts, null,
    coreAbp(d) && (Number(d.identity?.level) || 0) >= 19 ? null : { future: true });
  /*
   * Every feat's note, in the groups and among the granted ones alike.
   *
   * The note column is prose, so a feat that hands over a pool or a DC can
   * define it where the feat itself is written down -- which is the whole
   * point of putting it beside the feat rather than in a tracker somewhere
   * else. The granted feats have carried this column all along and were never
   * walked; they are now, under the same name.
   */
  // A feat or a granted feat waiting for a level is held back like a
  // Progression row the character has not reached (see rowLevel in feats.js).
  const planned = (at) => (isAhead(at, level) ? { future: true } : null);
  (d.featGroups || []).forEach((group, gi) => {
    (group.entries || []).forEach((f, i) => push(`feat:${gi}:${i}`, f?.note, null,
      group.levelUp === true && vmcTakesSlot(d, featLevel(group, f)) ? { future: true } : planned(featLevel(group, f))));
  });
  // Variant multiclass features (a campaign rule): each from its level.
  if (vmcClass(d)) {
    for (const at of VMC_LEVELS) push(`vmc:${at}`, d.vmc?.features?.[at]?.note, null, planned(at));
  }
  push('grantedFeat:drawback', d.grantedFeats?.drawback?.note);
  // The specialty's feat waits while background skills replace the Specialty.
  push('grantedFeat:specialty', d.grantedFeats?.specialty?.note, null, specialtyInPlay(d) ? null : { future: true });
  // An antihero's feat waits while the bargain does not stand (a campaign rule).
  push('grantedFeat:antihero', d.grantedFeats?.antihero?.note, null, isAntihero(d) ? null : { future: true });
  // An occupation's feat waits while the campaign has no occupations.
  push('grantedFeat:occupation', d.grantedFeats?.occupation?.note, null, occupationFeatInPlay(d) ? null : { future: true });
  (d.grantedFeats?.others || []).forEach((f, i) => push(`grantedFeat:${i}`, f?.note, null, planned(rowLevel(f))));
  // Alternate Training is picked level by level, so a pick for a later one
  // waits -- and every one does with Alternate Training off (a campaign rule).
  const altOff = campaignRules(d).altTraining ? null : { future: true };
  const altAt = (lvl) => altOff || planned(Number(lvl) || null);
  for (const [lvl, text] of Object.entries(d.altTraining?.picks || {})) push(`altTraining:${lvl}`, text, null, altAt(lvl));
  for (const [lvl, text] of Object.entries(d.altTraining?.rowNotes || {})) {
    push(`altTrainingNote:${lvl}`, text, null, altAt(lvl));
  }
  push('altTraining:notes', d.altTraining?.notes, null, altOff);
  // `notes` is the sibling map of one note per slot, not an eighth slot, so it
  // is walked rather than pushed as though it were a name.
  // With mythic off (a campaign rule) a tradition is written down, not in
  // force; its tiers' bonuses already wait, at tier 0.
  const tradition = campaignRules(d).mythic ? null : { future: true };
  for (const [k, v] of Object.entries(d.mythic?.tradition || {})) {
    if (k === 'notes') continue;
    push(`mythicTradition:${k}`, v, null, tradition);
  }
  for (const [k, v] of Object.entries(d.mythic?.tradition?.notes || {})) {
    push(`mythicTraditionNote:${k}`, v, null, tradition);
  }
  (d.crafting?.projects || []).forEach((p, i) => {
    push(`crafting:${i}:resources`, p.resources);
    push(`crafting:${i}:notes`, p.notes);
  });
  (d.equipment?.weapons || []).forEach((w, i) => push(`weapon:${i}`, w.special));
  /*
   * A buff's note reads {…} like any prose, so a buff can carry its rule as
   * a definition -- "{deathgrip.dmg.max = 2 * (1 + essence.shoulder) * …}" --
   * that weapons and trackers then read by name. The definition stands
   * whether the buff is ticked or not: a reference must not break when the
   * buff is off, and a value that should switch with something says so
   * itself, with if(…), exactly as the dials do.
   *
   * A *bonus* in that note is the other way round. Every dial on a buff waits
   * for the tick, and a `{skill.stealth += 4}` written beside them is the
   * same rule in another spelling -- it has no business applying while the
   * buff is off. `future` is exactly that state, and already means "reads and
   * displays, does not apply"; the panel greys the tokens to match.
   */
  (d.buffs || []).forEach((b, i) => push(`buff:${i}`, b.note, null, b?.on ? null : { future: true }));
  // Every cell of a maneuver's own entry is prose -- its range as often as
  // its description, since "Close (25 ft. + 5 ft./2 levels)" is a formula
  // written out longhand. The description keeps the source name it has always
  // had, so a formula named in one still answers to `maneuverNote:…` in the
  // audit; the cells beside it are new and say which they are.
  //
  // A bonus written there waits for the maneuver to be readied, as a buff's
  // waits for its tick; a definition stands either way. Same `future` state.
  (d.maneuvers?.disciplines || []).forEach((disc, di) => {
    const readied = new Set(readiedNames(disc).map((n) => String(n).trim().toLowerCase()));
    for (const [name, entry] of Object.entries(disc.notes || {})) {
      const off = readied.has(String(name).trim().toLowerCase()) ? null : { future: true };
      if (typeof entry === 'string') { push(`maneuverNote:${di}:${name}`, entry, null, off); continue; }
      for (const f of MANEUVER_FIELDS) {
        // The name goes last in both, because it is the part that can hold a
        // colon of its own ("Lesson I: Balance") and split the path.
        push(f.key === 'text' ? `maneuverNote:${di}:${name}` : `maneuver:${di}:${f.key}:${name}`,
          entry?.[f.key], null, off);
      }
    }
  });
  (d.vancian?.prepared || []).forEach((r, i) => push(`spellNote:${i}`, r.note));
  // A session card's own text: its title, the four fact cells and its note.
  // A name defined there is read like any other, and a mistake in one is
  // listed with the rest; a bonus written there does not apply by itself --
  // a card is something the character does, not something always on -- so it
  // reads as future, as a switched-off buff's does.
  (d.session?.cards || []).forEach((card, i) => {
    if (!card || card.kind === 'choice') return;
    for (const field of ['title', 'range', 'targets', 'save', 'duration', 'note']) {
      push(`sessionCard:${i}:${field}`, card[field], null, { future: true });
    }
  });
  // A power's note, as a prepared spell's: the panel draws it as prose.
  (d.psionics?.classes || []).forEach((cls, ci) => (cls.powers || [])
    .forEach((w, wi) => push(`powerNote:${ci}:${wi}`, w.note)));
  // An item's Other columns and the description on its card: a ring that
  // grants a pool can size it where the ring is written down.
  // A typed bonus with a destination is a forwarded bonus the row spelt out
  // in three cells instead of one token -- see gearBonusToken -- and it is
  // read here exactly as one written in prose would be, so the same
  // stacking settles it and the same audit lists it. Not `forwardsOnly`: a
  // token holding a push and nothing else defines no name, and staying on
  // the ordinary list is what gets a misspelt name in the amount reported
  // as one.
  (d.equipment?.gear || []).forEach((g, i) => {
    (g.others || []).forEach((o, j) => push(`gear:${i}:${j}`, o));
    push(`gearNote:${i}`, g.note);
    (g.bonuses || []).forEach((b, j) => push(`gearBonus:${i}:${j}`, gearBonusToken(b)));
  });
  (d.equipment?.other || []).forEach((g, i) => {
    (g.others || []).forEach((o, j) => push(`other:${i}:${j}`, o));
    push(`otherNote:${i}`, g.note);
    (g.bonuses || []).forEach((b, j) => push(`otherBonus:${i}:${j}`, gearBonusToken(b)));
  });
  // Everything a player writes on a training side reads {…}: the talent
  // itself, the note beside it, the talents a tradition or a feat handed
  // over, and the drawbacks -- a locus priced in mana or a pool sized off
  // level is a number the rest of the sheet may as well be able to read.
  for (const [side, t] of Object.entries(d.training || {})) {
    // A blended class's mirror shares its owner's levels, so it is read once,
    // through the owner -- read twice, a bonus in a pooled talent landed twice.
    (t?.classes || []).forEach((cls, ci) => (cls.blendedMirror ? [] : cls.levels || []).forEach((lv, li) => {
      push(`talent:${side}:${ci}:${li}`, lv.talent);
      push(`talent:${side}:${ci}:${li}:notes`, lv.notes);
      // The guile side's rows carry a second slot -- the [utility] talent
      // its expertise tier grants on its own ladder -- and it is prose like
      // any other talent.
      push(`talent:${side}:${ci}:${li}:u`, lv.utilityTalent);
      push(`talent:${side}:${ci}:${li}:u:notes`, lv.utilityNotes);
    }));
    (t?.bonusTalents || []).forEach((b, bi) => {
      const wait = isAhead(rowLevel(b), Number(d.identity?.level) || 0) ? { future: true } : null;
      push(`bonusTalent:${side}:${bi}`, b.talent, null, wait);
      push(`bonusTalent:${side}:${bi}:notes`, b.notes, null, wait);
    });
    (t?.tradition?.entries || []).forEach((e, ei) => push(`tradition:${side}:${ei}`, e.talent));
    (t?.tradition?.drawbacks || []).forEach((x, xi) => push(`drawback:${side}:${xi}`, x));
    (t?.tradition?.boughtOff || []).forEach((x, xi) => push(`boughtOff:${side}:${xi}`, x));
  }
  // An extra casting tradition's drawbacks and boons read the same way,
  // while the campaign allows them.
  for (const { tr, extra } of castingTraditions(d)) {
    if (extra < 0) continue;
    (tr.drawbacks || []).forEach((x, xi) => push(`tradDrawback:${extra}:${xi}`, x));
    (tr.boughtOff || []).forEach((x, xi) => push(`tradBoon:${extra}:${xi}`, x));
  }
  // A customized weapon's talents are prose like any other talent, but only
  // the drawn weapon's: a stowed weapon's talents are not live, so neither is
  // what they say.
  (d.training?.combat?.customizations || []).forEach((block, bi) => {
    (block.sets || []).forEach((set, si) => {
      if (set.spare || si !== (Number(block.active) || 0)) return;
      (set.talents || []).forEach((row, ri) => {
        if (row.granted === false) return;
        push(`weaponTalent:${bi}:${si}:${ri}`, row.talent);
        push(`weaponTalent:${bi}:${si}:${ri}:notes`, row.notes);
      });
    });
  });
  // Veils used to be cells on a raw grid, so their text resolved `{…}` the
  // way every other cell did. Now that they are a modelled field, they have
  // to be listed here or a veil that reads "{= con.mod + 2}" would stop
  // computing the moment its tab was modelled.
  //
  // Each one also gets `essence.self` and `bound.self`, which is what a veil
  // that scales off its own investment or bind wants to say without naming
  // its own slot.
  [...(d.akashic?.slots || []), ...(d.akashic?.kheshig || [])].forEach((holder, hi) => {
    (holder.veils || []).forEach((v, vi) => {
      const local = veilScope(model, v, holder);
      push(`veil:${hi}:${vi}:name`, v.name, local);
      push(`veil:${hi}:${vi}`, v.desc, local);
    });
  });
  // A card's effect is prose -- "Fort DC {= 10 + floor(level/2) + int.mod}"
  // is what a card wants to carry -- and so are the notes beside it, the
  // sideboard's and a deck manipulation's.
  (d.cardcasting?.cards || []).forEach((card, i) => {
    push(`card:${i}`, card.effect);
    push(`card:${i}:notes`, card.notes);
  });
  (d.cardcasting?.sideboard || []).forEach((card, i) => {
    push(`sideboard:${i}`, card.effect);
    push(`sideboard:${i}:notes`, card.notes);
  });
  (d.cardcasting?.manipulations || []).forEach((m, i) => push(`deckManipulation:${i}`, m.note));
  push('cardcasting:notes', d.cardcasting?.notes);
  // The companions' prose: abilities, qualities, evolutions and notes. The
  // first of each kind keeps the keys it has always had -- a reconcile offset
  // or an audit note filed under `eidolon:feat:2` must go on meaning the same
  // row -- and the later companions tag theirs with the block's stable id.
  for (const kind of COMPANION_KINDS) {
    (d[kind] || []).forEach((b, index) => {
      const tag = index === 0 ? kind : `${kind}:${b.id}`;
      for (const key of ['abilities', 'specialAbility', 'specialQualities', 'baseEvolutions',
        'dr', 'resistances', 'immunities', 'notes']) {
        push(`${tag}:${key}`, b[key]);
      }
      (b.evolutions || []).forEach((e, i) => push(`${tag}:evolution:${i}`, e.notes));
      (b.attacks || []).forEach((a, i) => push(`${tag}:attack:${i}`, a.qualities));
      (b.feats || []).forEach((f, i) => push(`${tag}:feat:${i}`, f.notes));
      (b.tricks || []).forEach((t, i) => push(`${tag}:trick:${i}`, t.notes));
      (b.traits || []).forEach((t, i) => push(`${tag}:trait:${i}`, t.notes));
      // A cohort's perks apply from the Hit Dice that grant them; with no
      // cohort picked, or the campaign's rule off, none does.
      const perkSlots = Number(b.calc?.perkSlots) || 0;
      (b.perks || []).forEach((t, i) => push(`${tag}:perk:${i}`, t.notes, null, i < perkSlots ? null : { future: true }));
      pushTemplates(`${tag}:template`, b.templates);
      // The conjured companion's (form) talents: what one changes is prose in
      // its note, and prose forwards -- Armored Companion is
      // `{conjured.ac.flatFooted += 2 as armor}` written where the talent is.
      (b.talents || []).forEach((t, i) => push(`${tag}:talent:${i}`, t.notes));
      // A casting companion's tradition: each drawback and boon is a line of
      // prose, so a boon can forward what it grants. Only while it casts --
      // the tradition is its casting's, and goes quiet with it.
      if (b.calc?.casting) {
        (b.tradition?.drawbacks || []).forEach((x, i) => push(`${tag}:drawback:${i}`, x));
        (b.tradition?.boons || []).forEach((x, i) => push(`${tag}:boon:${i}`, x));
      }
      // What a companion is wearing. The effect is prose like any other, so it
      // reads {…} and forwards a bonus at the companion's own stats -- which is
      // the whole of what "equipment that changes its numbers" needs to be.
      //
      // Taken off, the row is still written down and still shows what it would
      // do, but stops doing it: `future` is exactly the state a talent taken at
      // 16 is in at 15, and it already means "reads and displays, does not
      // apply". One rule, two places it is wanted.
      const off = (it) => (it?.worn === false ? { future: true } : null);
      for (const [slot, it] of Object.entries(b.items || {})) {
        push(`${tag}:item:${slot}`, it?.effect, null, off(it));
      }
      (b.slotless || []).forEach((it, i) => push(`${tag}:slotless:${i}`, it?.effect, null, off(it)));
    });
  }
  for (const [key, block] of [['akashic', d.akashic], ['maneuvers', d.maneuvers],
    ['vancian', d.vancian], ['psionics', d.psionics], ['cardcasting', d.cardcasting],
    ['extras', d.extras], ['crafting', d.crafting]]) {
    (block?.sourceExtras || []).forEach((row, ri) => {
      (row.cells || []).forEach((cell, ci) => push(`${key}Extra:${ri}:${ci}`, cell));
    });
  }
  (d.sheetTabs || []).forEach((tab, ti) => (tab.rows || []).forEach((row, ri) => {
    (row.cells || []).forEach((cell, ci) => push(`tab:${tab.name}:${ri}:${ci}`, cell));
  }));
  // A tracker's note, for forwarded bonuses only.
  //
  // A note may not define a name -- it is evaluated after the trackers it
  // reads, so the name would be a pass behind -- and its reads are already
  // listed one row per token by audit(). But a bonus is not a name, and the
  // note beside a resource is exactly where a rule that scales with it
  // belongs: "+2 Strength while Burn is 3 or more" is a fact about Burn, and
  // writing it anywhere else means writing Burn's name out again.
  for (const t of model.trackers || []) {
    push(`tracker:${t.id}:note`, t.note, model.trackerScope(t), { forwardsOnly: true });
  }
  return out;
}

/**
 * Rendered segments for a prose field (used by the view layer).
 *
 * @param local  scope that exists only where this text was written, such as
 *               `{ essence: { self } }` for a veil's own description.
 */
export function renderProse(model, text, local = null) {
  return renderTokens(text, model.inlineNames || {}, model.scope(), local,
    model.contributions?.targets || null);
}

/**
 * The same text as plain characters, every {…} token replaced by what it
 * comes to -- what the *model* reads when a field is both prose and a value.
 *
 * The defence boxes are the case that wanted it: "DR {= 5 + floor(level/2)}/magic"
 * has to display as a sentence and parse as a reduction, and doing that twice
 * (once for the eye, once for the parser) is how the two come to disagree.
 *
 * A token that failed keeps its source, so a broken formula shows up in the
 * box as the thing that is broken rather than vanishing into a 0. A forwarded
 * bonus contributes nothing: it is a number about somewhere else, and it has
 * no business in the value of the field it was written in.
 */
export function proseText(model, text, local = null) {
  const src = String(text ?? '');
  if (!hasTokens(src)) return src;
  return plainTokens(renderProse(model, src, local));
}

/**
 * The local scope a tracker's own note resolves in.
 *
 * `self` is that tracker's row -- current, max, min, remaining, spent, pct
 * and the label of the zone the value is sitting in -- so a note can say how
 * full its own tracker is without naming it. Character-wide, the same numbers
 * are `tracker.<id>.*`.
 */
/**
 * Every bracketed tag on a feat, a granted feat or a bought-off drawback, and
 * how many of them carry it. Only text inside brackets is a tag: "Lucky Break
 * [Chance]" counts toward chance, "Chance Encounter" toward nothing, and
 * "Card Shark [Chance, Deck]" once toward each.
 */
export function tagCounts(d) {
  const names = featNames(d);
  for (const [key, side] of Object.entries(d?.training || {})) {
    if (key !== 'magic') names.push(...(side?.tradition?.boughtOff || []));
  }
  names.push(...traditionBoons(d));

  const counts = {};
  for (const name of names) {
    const keys = new Set();
    for (const [, inside] of String(name ?? '').matchAll(/\[([^\]]*)\]/g)) {
      for (const tag of inside.split(/[,/;]/)) {
        const key = tagKey(tag);
        if (key) keys.add(key);
      }
    }
    for (const key of keys) counts[key] = (counts[key] || 0) + 1;
  }
  return counts;
}

export function trackerScope(model, t) {
  // Read at the value the row shows, as its badge is: what is left on a
  // draining tracker.
  const zone = zoneAt(trackerShown(t), t?.resolvedZones || []);
  return { self: { ...trackerFacts(t), zone: zone?.label || '' } };
}

/** Does anything forwarded land before the prose that forwards it is read? */
export function forwardsEarly(model) {
  // A class level is early for the same reason an ability score is: the
  // training pass reads it before any prose has been looked at, and the
  // casting tables it feeds are downstream of that. A speed is early because
  // the speeds resolve before the prose too, and because another speed may
  // be written to read it. A skill sphere's ranks are early because they
  // are paid into a skill, and the skills are totalled before the prose.
  // The Spheres caster level is early because the training pass works it out
  // before the prose, and every sphere row is built on it.
  //
  // The sphere tables, the Vancian and manifester levels and the companions
  // are worked out before the prose as well, so a formula can read them (see
  // Character#recomputeReadable) -- and a name reading one that a bonus
  // raises has to see it raised, which takes the second pass.
  const companion = companionNameTest(model.data);
  return absorbsEarly(model) || Object.entries(model.contributions?.totals || {})
    .some(([name, value]) => value && (totalledEarly(name) || companion(name)));
}

/**
 * Does an item's bonus fill a Gear column (gearColumnTakes)? The ability
 * scores are worked out before the prose, so it takes the second pass, as an
 * early forwarded bonus does.
 */
const absorbsEarly = (model) => Object.values(model.contributions?.absorbed || {}).some((list) => list.length);

/**
 * Is this destination totalled before the prose is read? A bonus aimed at one
 * keeps the amount the first pass gave it; see resolveInlineNames.
 */
const totalledEarly = (name) => FORWARD_EARLY.has(name) || inEarlyFamily(name);

/** The six ability scores, as destinations: `cha.score`. */
const ABILITY_SCORES = new Set(ABILITIES.map((a) => `${a}.score`));
const abilityScore = (name) => ABILITY_SCORES.has(name);

/** Every destination a resolved bonus is aimed at, landed or not. */
const landings = (e) => [...e.lands, ...Object.keys(e.failed || {})];

/**
 * What the second recompute pass has to do over again, read off the first
 * pass's bonuses (see Character#computePass). Each step is skipped where it
 * could not change anything, since the pass runs on every keystroke:
 *
 * - `late`: a bonus moved an early stat, so the bonuses aimed later are
 *   worked out again with it moved.
 * - `companions`: and a bonus is aimed at a companion, so the companions are
 *   worked out without theirs for that, and with them after. Aimed at, not
 *   moved: one worth nothing on the first pass may be worth something now.
 * - `names`: and a name is defined from a companion, so the names are worked
 *   out again once it has its bonuses back.
 */
export function secondPass(model) {
  const late = absorbsEarly(model) || Object.entries(model.contributions?.totals || {})
    .some(([name, value]) => value && totalledEarly(name));
  const companionOf = companionNameTest(model.data);
  const companions = late && (model.contributions?.entries || [])
    .some((e) => [...e.lands, ...Object.keys(e.failed || {})].some(companionOf));
  const names = companions && (model.inlineDefinitions || []).some((d) => {
    try {
      return collectReferences(parse(d.expr)).variables.some(companionOf);
    } catch {
      return false;
    }
  });
  return { late, companions, names };
}
