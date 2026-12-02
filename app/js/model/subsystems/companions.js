/**
 * Familiars, animal companions and eidolons.
 *
 * A companion's numbers come from its master's, so the master's side is
 * gathered first and handed to companions.js, which holds the tables.
 */

import {
  COMPANION_KINDS, COMPANION_LABELS, COMPANION_TARGETS, CONJURED_ARCHETYPES, MINION_PRESETS, abilityIncreaseLevels, armoredSpeeds,
  companionAttackKey, companionEntries, companionFormulas, companionLevel, companionSkillKey, computeCompanion,
  defaultCompanion, emptyCompanionFeat, NO_LEVEL_CAP, keepTypedRows, LEGACY_SPEED_TYPES, legacySpeedRows, minionPreset, seedSkills,
  companionMerges, mergeInput, withTypedNumbers,
} from '../../companions.js';
import { emit } from '../events.js';
import { markUndo } from '../undo.js';
import { ABILITIES, MAX_LEVEL, abilityOf } from '../../rules.js';
import { campaignRules, companionHdLimitText } from '../campaign.js';
import { sheetReader } from '../document.js';
import { classLevelCount } from '../progression.js';
import { forwarded } from '../scope.js';
import { restCompanion } from '../rest.js';
import { evaluateAmount, setPath, skillRanksNamed } from '../util.js';

// A companion: the level, HD, hit points, attack, saves, AC and every skill
// and attack total come from the tables and the master, so only what was
// typed -- scores, ranks, the attacks' names and damage -- is saved.
export const COMPANION_DERIVED = [
  'calc',
  { path: 'skills', keys: ['masterRanks', 'effectiveRanks', 'abilityMod', 'forwarded', 'armorCheck', 'total'] },
  { path: 'attacks', keys: ['damageType', 'primaryResolved', 'toHit', 'damageBonus'] },
];

const abilityKey = abilityOf;

/**
 * The ways the companion worksheets are read, over a `sheetReader`: a cell's
 * text, a tick, a label's column in a row, the value beside a label in a
 * row, and the value under one.
 */
function gridTools(g) {
  const { rows, at, text, find } = g;
  const t = (ri, ci) => text(at(ri, ci));
  const ticked = (v) => v === true || /^(true|yes|y|x)$/i.test(String(v ?? '').trim());
  /** The column a label occupies in one row, at or after `from`. */
  const columnOf = (ri, label, from = 0) => {
    const cells = rows[ri] || [];
    for (let ci = from; ci < cells.length; ci++) if (text(cells[ci]) === label) return ci;
    return -1;
  };
  /** The first value to the right of a label inside one row. */
  const after = (ri, label, from = 0) => {
    const ci = columnOf(ri, label, from);
    const cells = rows[ri] || [];
    for (let k = ci + 1; ci >= 0 && k <= ci + 4 && k < cells.length; k++) {
      if (text(cells[k]) !== '') return cells[k];
    }
    return null;
  };
  /** The cell under a label -- where the tab keeps its ticks and bonuses. */
  const under = (label, dc = 0) => {
    const hit = find(label);
    return hit ? at(hit[0] + 1, hit[1] + dc) : null;
  };
  return { t, ticked, columnOf, after, under };
}

/**
 * Read the workbook's Animal Companion tab into a companion block.
 *
 * Nearly every cell on that tab was a formula against `dataSheet` -- the
 * level, the HD, the BAB, the base saves, the AC line, the skill totals, the
 * Str/Dex ladder, the slots a body type allows. None of them are read here:
 * they are what `computeCompanion` works out, and keeping the frozen answers
 * instead would pin the companion to the level its workbook was exported at
 * and to the sheet's own habit of indexing a level-keyed table by hit dice.
 * What is read is everything the player typed around them -- the name and the
 * creature, where the level comes from, the base scores and the increases
 * chosen, the typed bonuses, the tricks, feats, skill ranks, attacks, items.
 *
 * Labels are found rather than addressed. Half the tab writes its values
 * *under* a heading rather than beside it, so the reads below go a row down
 * as often as a column across -- and "a row down" here means the next row
 * that holds anything, not the next row of the worksheet. By the time this
 * runs the grid has lost its row numbers (`normalise` drops them when it
 * builds `sheetTabs`, and a document saved by an older build never had them
 * to give), so a blank worksheet row is already gone. That suits the tab:
 * every label sits directly above its own value in a fixed block, and the
 * lists below read through a blank row a player left in the middle of one
 * rather than stopping at it.
 */
export function importAnimalCompanion(tab) {
  const b = defaultCompanion('animalCompanion');
  if (!tab) return b;
  const g = sheetReader(tab);
  const { rows, at, text, num, find } = g;
  const { t, ticked, columnOf, after, under } = gridTools(g);

  b.name = text(g.take('Name', 1));
  b.masterClass = text(g.take('Master Class', 1));
  b.masterLevelPenalty = Math.abs(num(g.take('Master Lvl Penalty', 1)));
  b.size = text(g.take('Size', 1)) || b.size;
  b.archetype = text(g.take('Archetype', 1));
  b.bodyType = text(g.take('Body Type', 1));
  b.hpAbility = text(g.take('Ability Score', 1)) || b.hpAbility;
  b.hp.bonus = num(g.take('Bonus HP', 1));

  // Ticking Spheres takes the level from ranks in the skill named beside it
  // instead of from a class's levels.
  const spheres = find('Spheres');
  if (spheres && ticked(at(spheres[0], spheres[1] + 1))) {
    b.levelSource = /ride/i.test(t(spheres[0], spheres[1] + 2)) ? 'ride' : 'handleAnimal';
  }

  // "Type" heads the creature line on the left and every attack block on the
  // right; the creature's is the one in the column the tab's heading sits in.
  const headCol = (find('Animal Companion') || [0, 1])[1];
  for (let ri = 0; ri < rows.length; ri++) {
    if (t(ri, headCol) !== 'Type') continue;
    b.creature = t(ri, headCol + 1);
    break;
  }

  // Special qualities are two merged lines, the second starting back in the
  // label's own column.
  const quality = find('Special Qualities');
  if (quality) {
    b.specialQualities = [t(quality[0], quality[1] + 1), t(quality[0] + 1, quality[1])]
      .filter(Boolean).join('\n');
  }

  // The attack ability is the "Ability" a row above "Total Attack": the tab
  // labels the saves and the AC lines "Ability" too.
  const attack = find('Total Attack');
  if (attack && t(attack[0] - 1, attack[1]) === 'Ability') {
    b.attackAbility = t(attack[0] - 1, attack[1] + 1) || b.attackAbility;
  }

  for (const [key, label] of [['fort', 'Good Fort'], ['ref', 'Good Ref'], ['will', 'Good Will']]) {
    const hit = find(label);
    if (hit) b.goodSaves[key] = ticked(at(hit[0] + 1, hit[1]));
  }
  b.ac.all = num(under('Bonus AC (All)'));
  b.ac.touch = num(under('Bonus AC (Touch)'));
  b.ac.ff = num(under('Natural & other FF'));
  b.cmdOther = num(under('Other Bonus'));
  b.initBonus = num(under('Initiative', 1));

  // Scores: the Base column only. The one beside it is the table's Str/Dex
  // bonus plus the increases, which are worked out again on every load.
  const scores = find('Scores');
  if (scores) {
    for (let ri = scores[0] + 1; ri < rows.length; ri++) {
      const key = abilityKey(t(ri, scores[1]));
      if (!key) break;
      const base = at(ri, scores[1] + 1);
      if (text(base) !== '') b.scores[key].base = num(base);
    }
  }

  const increases = find('Ability Score Increase');
  if (increases) {
    const picks = [];
    for (let ri = increases[0] + 1; ri < rows.length; ri++) {
      const level = at(ri, increases[1]);
      if (text(level) === '' || !Number.isFinite(Number(level))) break;
      picks.push({ level: Number(level), ability: t(ri, increases[1] + 1) });
    }
    if (picks.length) b.abilityIncreases = picks;
  }

  const speed = find('Speed');
  if (speed) {
    const boxes = {};
    for (let ri = speed[0] + 1; ri < rows.length; ri++) {
      const key = t(ri, speed[1]).toLowerCase();
      if (!Object.hasOwn(LEGACY_SPEED_TYPES, key)) break;
      boxes[key] = t(ri, speed[1] + 1);
    }
    b.speeds = legacySpeedRows(boxes);
  }

  // Tricks run down a column of merged rows as far as the Slotless Items
  // block beneath them; the items themselves are a slot, a name and a cost.
  const tricks = find('Tricks');
  const slotless = find('Slotless Items');
  if (tricks) {
    const end = slotless && slotless[1] === tricks[1] ? slotless[0] : rows.length;
    for (let ri = tricks[0] + 1; ri < end; ri++) {
      const name = t(ri, tricks[1]);
      // Which side of the table it came from is not written down anywhere the
      // workbook can be read from, so it stays for the player to fill in.
      if (name) b.tricks.push({ source: '', name, notes: '' });
    }
  }
  if (slotless) {
    const cost = columnOf(slotless[0], 'Cost', slotless[1]);
    for (let ri = slotless[0] + 1; ri < rows.length; ri++) {
      const name = t(ri, slotless[1]);
      if (name) b.slotless.push({ name, cost: cost < 0 ? 0 : num(at(ri, cost)) });
    }
  }
  const items = find('Items');
  if (items) {
    const cost = columnOf(items[0], 'Cost', items[1]);
    for (let ri = items[0] + 1; ri < rows.length; ri++) {
      const slot = t(ri, items[1]);
      if (!slot) break;
      const name = t(ri, items[1] + 1);
      const price = cost < 0 ? 0 : num(at(ri, cost));
      if (name || price) b.items[slot] = { name, cost: price };
    }
  }

  // A feat, and the level on the ladder the table lays out beside it.
  const feat = find('Feat');
  if (feat) {
    for (let ri = feat[0] + 1; ri < rows.length; ri++) {
      const level = at(ri, feat[1] - 1);
      if (text(level) === '' || !Number.isFinite(Number(level))) break;
      const name = t(ri, feat[1]);
      // The level is where the feat came from, not a note about it -- so it
      // goes in the Source column and the note stays the player's own.
      if (name) b.feats.push({ source: `Level ${Number(level)}`, name, notes: '' });
    }
  }

  // Skills: the ranks, the class-skill tick and the racial and misc columns
  // are the player's; the bonus beside them is only their sum.
  const skills = find('Familiar Skills');
  if (skills) {
    const [sr, sc] = skills;
    const col = (label) => columnOf(sr, label, sc);
    const [cls, ranks, race, ability, misc] = ['Class Skill', 'Ranks', 'Race', 'Ability', 'Misc'].map(col);
    const seeded = new Map(seedSkills('animalCompanion').map((s) => [s.name.toLowerCase(), s]));
    const numAt = (ri, ci) => (ci < 0 ? 0 : num(at(ri, ci)));
    const list = [];
    for (let ri = sr + 1; ri < rows.length; ri++) {
      const name = t(ri, sc);
      if (!name) break;
      const seed = seeded.get(name.toLowerCase());
      list.push({
        name,
        spec: '',
        ability: (ability < 0 ? '' : t(ri, ability)) || seed?.ability || 'Int',
        trained: !!seed?.trained,
        classSkill: cls < 0 ? !!seed?.classSkill : numAt(ri, cls) > 0,
        ranks: numAt(ri, ranks),
        misc: numAt(ri, race) + numAt(ri, misc),
      });
    }
    if (list.length) b.skills = list;
  }

  // An attack is three rows: the natural attack and whether it is primary,
  // its qualities, then the damage and crit beside a to-hit already summed.
  const attacks = find('Attacks');
  if (attacks) {
    const [ar, ac] = attacks;
    for (let ri = ar + 1; ri < rows.length; ri++) {
      if (t(ri, ac) !== 'Type') continue;
      const type = t(ri, ac + 1);
      if (!type) continue;
      const role = text(after(ri, 'Primary?', ac));
      const critAt = columnOf(ri + 2, 'Crit', ac);
      b.attacks.push({
        type,
        damage: text(after(ri + 2, 'Damage', ac)),
        crit: critAt < 0 ? '' : `${t(ri + 2, critAt + 1)}${t(ri + 2, critAt + 2)}`.replace(/x/i, '×'),
        primary: /^y/i.test(role) ? true : /^n/i.test(role) ? false : null,
        bonus: 0,
        qualities: t(ri + 1, ac + 1),
      });
    }
  }

  return b;
}

/**
 * Read a Conjuration Companion tab into a conjured companion block.
 *
 * The tab is laid out after the Eidolon worksheet, so it reads the way the
 * Animal Companion one does: labels are found rather than addressed, and the
 * numbers the tab works out for itself -- the level, the Hit Dice, the BAB,
 * the AC line, the saves, the skill totals, the form's own scores -- are not
 * read, because `computeCompanion` works them out again from what was typed.
 * What is read is the player's part: the name, the base form, the archetypes
 * ticked, where the level comes from, the score overrides and increases, the
 * typed bonuses, the talents, feats, skill ranks, attacks and tradition.
 */
export function importConjuredCompanion(tab) {
  const b = defaultCompanion('conjured');
  if (!tab) return b;
  const g = sheetReader(tab);
  const { rows, at, text, num, find, findAll } = g;
  const { t, ticked, columnOf, after, under } = gridTools(g);
  const taken = (label) => text(g.take(label, 1));
  const takenNum = (label) => num(g.take(label, 1));

  b.name = taken('Name');
  b.masterClass = taken('Master Class');
  b.levelSource = b.masterClass ? 'class' : 'casterLevel';
  const override = g.take('Level Override', 1);
  b.levelOverride = text(override) === '' || !Number.isFinite(Number(override)) ? null : Number(override);
  b.masterLevelPenalty = Math.abs(takenNum('Master Lvl Penalty'));
  b.size = taken('Size') || b.size;
  b.alignment = taken('Alignment');
  b.baseForm = taken('Base Form');
  b.hpAbility = taken('Ability Score') || b.hpAbility;
  b.hp.bonus = takenNum('Bonus HP');
  b.attackBonus = takenNum('Misc Attack');
  b.bonusFeats = takenNum('Bonus Feats');
  b.dr = taken('DR');
  b.resistances = taken('Resistances');
  b.immunities = taken('Immunities');

  // The attack ability is the "Ability" a row above "Total Attack"; the
  // saves and the AC lines are labelled "Ability" too.
  const attack = find('Total Attack');
  if (attack && t(attack[0] - 1, attack[1]) === 'Ability') {
    b.attackAbility = t(attack[0] - 1, attack[1] + 1) || b.attackAbility;
  }

  // Special qualities are two merged lines, the second starting back in the
  // label's own column -- when there is a second: an empty worksheet row is
  // gone by now, and the next label down must not be read as one.
  const quality = find('Special Qualities');
  if (quality) {
    const second = t(quality[0] + 1, quality[1]);
    b.specialQualities = [t(quality[0], quality[1] + 1), second === 'Form' ? '' : second]
      .filter(Boolean).join('\n');
  }

  // The archetypes run down a column of labels with a tick beside each.
  const archetypes = find('Archetypes');
  if (archetypes) {
    for (let ri = archetypes[0] + 1; ri < rows.length; ri++) {
      const label = t(ri, archetypes[1]).toLowerCase();
      const arch = CONJURED_ARCHETYPES.find((a) => a.label.toLowerCase() === label);
      if (!arch) break;
      if (ticked(at(ri, archetypes[1] + 1))) b.archetypes[arch.id] = true;
    }
  }

  for (const [key, label] of [['fort', 'Good Fort'], ['ref', 'Good Ref'], ['will', 'Good Will']]) {
    const hit = find(label);
    if (hit) b.goodSaves[key] = ticked(at(hit[0] + 1, hit[1]));
  }
  b.ac.all = takenNum('To AC (All)');
  b.ac.touch = takenNum('To Touch');
  b.ac.ff = takenNum('Natural & other FF') + takenNum('To Armor') + takenNum('To Natural Armor');
  b.cmdOther = num(under('Other Bonus'));
  b.cmbOther = takenNum('CMB Bonus');
  b.initBonus = takenNum('Initiative');

  // Scores: a typed Base pins the score (blank leaves it to the form), and
  // the Misc column is the player's. Everything beside them is worked out.
  const scores = find('Scores');
  if (scores) {
    for (let ri = scores[0] + 1; ri < rows.length; ri++) {
      const key = abilityKey(t(ri, scores[1]));
      if (!key) break;
      const base = at(ri, scores[1] + 1);
      if (text(base) !== '') b.scores[key].base = num(base);
      b.scores[key].misc = num(at(ri, scores[1] + 2));
    }
  }

  const increases = find('Ability Score Increase');
  if (increases) {
    const picks = [];
    for (let ri = increases[0] + 1; ri < rows.length; ri++) {
      const level = at(ri, increases[1]);
      if (text(level) === '' || !Number.isFinite(Number(level))) break;
      picks.push({ level: Number(level), ability: t(ri, increases[1] + 1) });
    }
    if (picks.length) b.abilityIncreases = picks;
  }

  // Speed: a Base row, then rows whose type the player picked from the
  // movement list.
  const speed = find('Speed');
  if (speed) {
    const boxes = {};
    for (let ri = speed[0] + 1; ri <= speed[0] + 4 && ri < rows.length; ri++) {
      const type = t(ri, speed[1]).toLowerCase();
      if (!type) continue;
      const key = type === 'base' || type === 'land' ? 'base' : type;
      if (Object.hasOwn(LEGACY_SPEED_TYPES, key)) boxes[key] = t(ri, speed[1] + 1);
    }
    b.speeds = legacySpeedRows(boxes);
  }

  // Talents: a name with its kind beside it -- (form) and (type) talents
  // shape the companion, the others are the master's that bear on it.
  const talents = find('Talents');
  if (talents) {
    const [tr, tc] = talents;
    const kindCol = columnOf(tr, 'Kind', tc);
    for (let ri = tr + 1; ri < rows.length; ri++) {
      const name = t(ri, tc);
      if (/^(Form \/ Type|HD)$/.test(name)) break;
      if (!name) continue;
      const kind = kindCol < 0 ? '' : t(ri, kindCol).toLowerCase();
      const row = { ...emptyCompanionFeat(), name, source: kind === 'form' || kind === 'type' ? `(${kind})` : '' };
      if (kind === 'other') row.group = 'other';
      b.talents.push(row);
    }
  }

  // Feats sit beside the Hit Die that grants each, then the bonus slots.
  const feat = find('Feat');
  if (feat) {
    for (let ri = feat[0] + 1; ri < rows.length; ri++) {
      const slot = at(ri, feat[1] - 1);
      const bonus = /^bonus$/i.test(text(slot));
      if (!bonus && (text(slot) === '' || !Number.isFinite(Number(slot)))) break;
      const name = t(ri, feat[1]);
      if (name) b.feats.push({ source: bonus ? 'Bonus' : `${Number(slot)} HD`, name, notes: '' });
    }
  }

  // Skills: the ranks, the class-skill tick and the racial column are the
  // player's; a Craft, Perform or Profession carries its variant beside the
  // name. The bonus column is only their sum.
  const skills = find('Conjured Skills') || find('Conjuration Skills');
  if (skills) {
    const [sr, sc] = skills;
    const col = (label) => columnOf(sr, label, sc);
    const cls = col('Class Skill');
    const ranks = col('Ranks');
    const race = col('Race');
    const ability = Math.max(col('Base Ability'), col('Ability'));
    const misc = col('Misc');
    const seeded = new Map(seedSkills('conjured').map((s) => [s.name.toLowerCase(), s]));
    const numAt = (ri, ci) => (ci < 0 ? 0 : num(at(ri, ci)));
    const list = [];
    for (let ri = sr + 1; ri < rows.length; ri++) {
      const name = t(ri, sc);
      if (!name) break;
      const seed = seeded.get(name.toLowerCase());
      list.push({
        name,
        spec: t(ri, sc + 1),
        ability: (ability < 0 ? '' : t(ri, ability)) || seed?.ability || 'Int',
        trained: !!seed?.trained,
        classSkill: cls < 0 ? !!seed?.classSkill : numAt(ri, cls) > 0,
        ranks: numAt(ri, ranks),
        misc: numAt(ri, race) + numAt(ri, misc),
      });
    }
    if (list.length) b.skills = list;
  }

  // An attack is three rows: the natural attack and whether it is primary,
  // its qualities, then the damage and crit beside a to-hit already summed.
  const attacks = find('Attacks');
  if (attacks) {
    const [ar, ac] = attacks;
    for (let ri = ar + 1; ri < rows.length; ri++) {
      if (t(ri, ac) !== 'Type') continue;
      const type = t(ri, ac + 1);
      if (!type) continue;
      const role = text(after(ri, 'Attack Type', ac));
      const critAt = columnOf(ri + 2, 'Crit', ac);
      b.attacks.push({
        type,
        damage: text(after(ri + 2, 'Damage', ac)),
        crit: critAt < 0 ? '' : `${t(ri + 2, critAt + 1)}${t(ri + 2, critAt + 2)}`.replace(/x/i, '×'),
        primary: /^p/i.test(role) ? true : /^s/i.test(role) ? false : null,
        bonus: 0,
        qualities: t(ri + 1, ac + 1),
      });
    }
  }

  // The casting tradition: a name, and each drawback and boon a line.
  b.tradition.name = taken('Tradition');
  const lines = (label) => findAll(label)
    .map(([ri, ci]) => text(g.rightOf(ri, ci, 1))).filter(Boolean);
  b.tradition.drawbacks = lines('Drawback');
  b.tradition.boughtOff = lines('Bought off');
  b.tradition.boons = lines('Boon');

  return b;
}

/**
 * The campaign's animal companion HD limit as `{ value, error }`, worked out
 * on the master's numbers, or null while the rule is off.
 */
export function companionHdLimit(model) {
  if (!campaignRules(model.data).companionHdLimit) return null;
  const r = evaluateAmount(companionHdLimitText(model.data), () => model.scope());
  return { value: Math.max(0, r.value), error: r.error };
}

/**
 * The master's side of a companion's sums: level, BAB, hit points, base
 * saves, skill ranks by name and levels in a class. All of it is read off
 * what the passes above have already worked out.
 */
export function companionMaster(model) {
  const c = model.data;
  const ranksOf = (name, spec = '') => skillRanksNamed(c.skills, name, spec);
  const campaign = campaignRules(c);
  const hdLimit = companionHdLimit(model);
  return {
    level: Number(c.identity?.level) || 0,
    // The campaign's companion rules: progressions past 20th (to its highest
    // level), the Hit Dice limit, BAB equal to Hit Dice, full hit dice, and
    // leadership perks.
    // A campaign that stops characters at 20th sets no cap of its own.
    levelCap: campaign.companionsPast20 ? (campaign.maxLevel > MAX_LEVEL ? campaign.maxLevel : NO_LEVEL_CAP) : 0,
    rules: {
      // A number, or null for no limit. A limit whose formula fails limits nothing.
      hdLimit: hdLimit && !hdLimit.error ? hdLimit.value : null,
      babHD: campaign.companionBabHD,
      fullHD: campaign.companionFullHD,
      perks: campaign.leadershipPerks,
      merge: campaign.mergedCompanions,
    },
    // The magic training's global caster level, or the character's own level
    // for a caster with no sphere block behind it -- the same number the
    // wallet charges material casting against. Temporary caster-level boosts
    // never land in globalCL, which is exactly the sphere's own rule that a
    // companion gains nothing from them.
    casterLevel: Number(model.casterLevel) || 0,
    // The caster level in one sphere, which is what the conjured companion
    // grows with rather than a class's levels: the global one plus that
    // sphere's own row on the Magic Spheres table -- a typed CL bonus, a
    // forwarded one -- and never another sphere's. Null when the master has
    // no magic side at all, so the caller falls back to the plain caster
    // level above. The sphere rows are recomputed before the companions are,
    // so what this reads is current.
    sphereCL: (name) => {
      const rows = model.data.training?.magic?.sphereRows;
      if (!Array.isArray(rows)) return null;
      const row = rows.find((r) => String(r.sphere ?? '').trim() === name);
      return row ? Number(row.cl) || 0 : Number(model.casterLevel) || 0;
    },
    bab: Number(c.attack?.bab) || 0,
    hp: model.hpMax,
    baseSaves: {
      fort: Number(c.saves?.fortitude?.base) || 0,
      ref: Number(c.saves?.reflex?.base) || 0,
      will: Number(c.saves?.will?.base) || 0,
    },
    skillRanks: ranksOf,
    classLevelCount: (name) => model.classLevelCount(name),
  };
}

/**
 * What has been forwarded at one companion, in the shape `computeCompanion`
 * takes it: `{eidolon.str.score += 2}` arriving as `scores.str`.
 *
 * The fixed stats come off COMPANION_TARGETS, which is the same list the
 * scope publishes them under, so a name can never be readable and unaimable.
 * The skills and the natural attacks are this companion's own rows, and are
 * gathered by the key each row answers to -- two rows with the same name
 * collapse to one destination and both take the bonus, which is what "+2 to
 * Craft" means when a creature keeps two Craft rows.
 *
 * Every companion is aimable under its own id -- `eidolon.…` for the first
 * of its kind, `eidolon2.…` and so on after -- and under nothing else.
 */
export function companionBonuses(model, kind, b) {
  const at = (name) => (b.id ? forwarded(model, `${b.id}.${name}`) : 0);
  const out = { saves: {}, scores: {}, skill: {}, attackBy: {}, damageBy: {} };
  for (const [name, , path] of COMPANION_TARGETS) setPath(out, path, at(name));
  if (kind === 'eidolon') out.evoPool = at('evoPool');
  for (const s of b.skills || []) {
    const key = companionSkillKey(s);
    if (key && key !== 'x' && out.skill[key] === undefined) out.skill[key] = at(`skill.${key}`);
  }
  for (const a of b.attacks || []) {
    const key = companionAttackKey(a);
    if (!key || key === 'x' || out.attackBy[key] !== undefined) continue;
    out.attackBy[key] = at(`attack.${key}`);
    out.damageBy[key] = at(`damage.${key}`);
  }
  return out;
}

/**
 * Every companion worked out afresh. `bare` leaves out what has been forwarded
 * at them, for the second recompute pass to read them by (see
 * Character#computePass).
 */
export function recomputeCompanions(model, { bare = false } = {}) {
  const master = companionMaster(model);
  const work = (kind, b, merge = null) => {
    // The boxes written as formulas are worked out first and the sums read
    // the answers; what was typed stays on the block (see companionFormulas).
    const bonuses = bare ? null : companionBonuses(model, kind, b);
    // A minion's progression boxes read its level as its source rows now
    // make it, so the level is worked out between the two sets of boxes.
    const own = kind === 'minion' ? (soFar) => ({
      id: b.id,
      level: companionLevel(kind, withTypedNumbers(b, soFar), master, bonuses?.level).level,
    }) : null;
    const { typed, speeds } = companionFormulas(b, () => model.scope(), own);
    const { calc, skills, attacks } = computeCompanion(kind, withTypedNumbers(b, typed), master, bonuses, merge);
    growAbilityIncreases(kind, b, calc);
    calc.typed = typed;
    calc.speeds = armoredSpeeds(b.speeds, speeds, calc.armor);
    b.calc = calc;
    // The rows came back from the worked-out copy; each keeps its formula
    // boxes as typed.
    b.skills = keepTypedRows('skills', skills, b.skills);
    b.attacks = keepTypedRows('attacks', attacks, b.attacks);
  };
  for (const kind of COMPANION_KINDS) (model.data[kind] || []).forEach((b) => work(kind, b));
  // Merged pairs (a campaign rule): the base is worked out again with what
  // its part came to, and the part says where it went.
  if (campaignRules(model.data).mergedCompanions) {
    for (const pair of companionMerges(model.data)) {
      work(pair.kind, pair.base, mergeInput(pair));
      const k = pair.base.calc;
      pair.part.calc.mergedInto = {
        kind: pair.kind,
        id: pair.base.id,
        name: String(pair.base.name || '').trim() || COMPANION_LABELS[pair.kind],
        // An animal companion's bonus tricks at the level the familiar reads it at.
        ...(pair.partKind === 'animalCompanion' ? { bonusTricks: k.bonusTricks ?? 0 } : null),
      };
    }
  }
  model.minionTotals = minionTotals(model);
}

/**
 * The Hit Dice of every minion, copies counted, against the limit typed on
 * the Minions tab (`minionHdLimit`, a number or a formula): `{ used, limit }`
 * with `limit` as `{ value, error }`, or null where none is set.
 */
function minionTotals(model) {
  const raw = model.data.minionHdLimit;
  const used = (model.data.minion || []).reduce((n, b) => n + (Number(b?.calc?.hdTotal) || 0), 0);
  const blank = raw === undefined || raw === null || String(raw).trim() === '';
  return { used, limit: blank ? null : evaluateAmount(raw, () => model.scope()) };
}

/**
 * Fill a minion's progression boxes from a preset (minionPreset), or empty
 * them. One undo puts back what the boxes held.
 */
export function applyMinionPreset(model, index, preset) {
  const b = (model.data.minion || [])[Math.max(0, Math.floor(Number(index) || 0))];
  const set = b ? minionPreset(b.id, preset) : null;
  if (!set) return model;
  const label = MINION_PRESETS.find(([id]) => id === preset)?.[1] || preset;
  markUndo(model, preset === 'typed' ? 'Cleared the progression' : `Filled the progression: ${label}`);
  b.progression = { ...set.progression };
  if (set.hitDie) b.hitDie = set.hitDie;
  model.recompute();
  emit(model, { type: 'set', path: `minion.${index}.progression`, value: b.progression });
  return model;
}

/**
 * A row in the +1 list for each ability score increase the companion has
 * reached past the ones it started with, so a progression that runs past
 * 20th has somewhere to pick each one. Rows are only ever added.
 */
function growAbilityIncreases(kind, b, calc) {
  if (!Array.isArray(b.abilityIncreases)) return;
  const reached = kind === 'conjured' ? calc.hd : calc.level;
  const have = new Set(b.abilityIncreases.map((x) => Number(x?.level)));
  for (const level of abilityIncreaseLevels(kind, reached)) {
    if (!have.has(level)) b.abilityIncreases.push({ level, ability: '' });
  }
}

/**
 * A row to grow a list by when a write lands past its end, or null.
 *
 * A conjured companion's feats are drawn as slots -- one per odd Hit Die,
 * then the bonus feats -- whether or not a row is stored for each, so that a
 * companion nobody has given a feat to stores none (and is not taken for one
 * in use). Typing into an open slot writes there, and setItem grows the list
 * to reach it with blank rows from here.
 */
export function companionOpenSlot(model, path, index) {
  const m = /^(\w+)\.(\d+)\.(feats|perks)$/.exec(String(path));
  if (!m || !COMPANION_KINDS.includes(m[1])) return null;
  const b = (model.data[m[1]] || [])[Number(m[2])];
  const slots = Number(m[3] === 'perks' ? b?.calc?.perkSlots : b?.calc?.featSlots) || 0;
  if (!b || !(index < slots)) return null;
  return () => emptyCompanionFeat();
}

/**
 * Another companion of this kind -- what the minionmancer's Add button does.
 *
 * The block starts as the kind's default; the id it will answer to in a
 * formula is coined here and never changes afterwards, the way a tracker's
 * is: the kind's own name for the first of a kind, then the kind with a
 * number appended -- eidolon2, eidolon3 -- the lowest not in use. The ids
 * are top-level names in the scope, so they are kept unique across every
 * kind. Neither a rename nor a reordering of the list moves one.
 */
export function addCompanion(model, kind) {
  const list = model.data[kind] || (model.data[kind] = []);
  const taken = new Set(companionEntries(model.data).map(({ b }) => String(b.id)));
  let id = kind;
  for (let n = 2; taken.has(id); n++) id = `${kind}${n}`;
  const block = { ...defaultCompanion(kind), id };
  list.push(block);
  model.recompute();
  return block;
}

/** One kind's block by its place in the list, however the caller counted. */
const blockAt = (model, kind, index) => (model.data[kind] || [])[Math.max(0, Math.floor(Number(index) || 0))];

/** The companion takes damage (temporary points first), heals, or rests. */
export function companionDamage(model, kind, index, amount) {
  const b = blockAt(model, kind, index);
  if (!b) return model;
  let n = Math.max(0, Math.floor(Number(amount) || 0));
  const hp = b.hp || (b.hp = { damage: 0, temp: 0, bonus: 0 });
  const temp = Math.max(0, Number(hp.temp) || 0);
  const fromTemp = Math.min(temp, n);
  hp.temp = temp - fromTemp;
  n -= fromTemp;
  hp.damage = Math.max(0, (Number(hp.damage) || 0) + n);
  return model.recompute();
}

export function companionHeal(model, kind, index, amount) {
  const b = blockAt(model, kind, index);
  if (!b) return model;
  const n = Math.max(0, Math.floor(Number(amount) || 0));
  const hp = b.hp || (b.hp = { damage: 0, temp: 0, bonus: 0 });
  hp.damage = Math.max(0, (Number(hp.damage) || 0) - n);
  return model.recompute();
}

export function companionRest(model, kind, index) {
  const b = blockAt(model, kind, index);
  if (!b) return model;
  // Its own spell points come back with its hit points: a companion recovers
  // its resources when its caster rests, and this is that rest.
  restCompanion(model, b);
  return model.recompute();
}
