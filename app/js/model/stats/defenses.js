/**
 * What it takes to hurt the character: AC's typed bonuses, hit points, the
 * conditions that modify both, and the meters that display them.
 *
 * As with the saves, the AC/touch/flat-footed/CMD totals are formulas in
 * rules.js; the AC bonus cells resolve here. `conditionState` is the larger
 * half -- conditions do not simply add, they suppress each other, change size,
 * and reach attack, AC, CMB and CMD by different amounts.
 */

import {
  ABILITIES, AC_BONUS_TYPES, AC_PENALTY_KEYS, BUFF_MOD_KEYS, CONDITIONS, CONDITION_CHANNELS, DEFENCE_COLUMN_TABLES,
  SIZE_MODIFIERS, abilityColumnName, abilityMod, abpDefence, armorParts, bonusColumnName, conditionCount,
  conditionInfo, conditionTotals, defenceColumnKey, defenceColumns, isCoreDefenceColumn, statMod, statModDelta,
} from '../../rules.js';
import { deathThreshold, effectiveMythicTier } from '../../rules.js';
import { MYTHIC_POWER_ID, stepTracker, trackerDrains, trackerShown } from '../trackers.js';
import { evaluateFormula } from '../../formula.js';
import {
  METERS, dyingFraction, isDefaultMeterStyle, meterDefaultStyle, normalizeStyle, resolveZones,
} from '../../tracker-style.js';
import { emit } from '../events.js';
import { forwarded, lazyScope, proseText, scopeIfFormulas } from '../scope.js';
import {
  applyForwarded, applyImmunities, formatDr, formatEnergy, formatImmunities,
  formatSpellResistance, parseDr, parseEnergy, parseImmunities, parseSpellResistance, unslug,
} from './defence-lists.js';
import { mythicHpPerTier } from '../progression.js';
import { abpAttuneOf, campaignRules } from '../campaign.js';
import { trackerFacts } from '../trackers.js';
import { resolveSaveBonuses } from './saves.js';
import { evaluateAmount, resolveBonusBlock, resolveNumberField } from '../util.js';
import { markUndo } from '../undo.js';
import { settleTypedBuffs, spreadTypedAc, stackingSummary } from './buff-stacking.js';

/**
 * Resolve the typed save and AC bonuses before anything reads them.
 *
 * A cell is a plain number or a formula in the tracker sandbox, which is what
 * lets a conditional bonus be written as the rule it actually is -- Force
 * Redirection's `min(str.mod - dex.mod, 3 + floor(bab / 2))` rather than a
 * number that silently goes stale the next time BAB moves. Resolved values
 * land beside the source so the compute stays a plain sum, and a bad formula
 * contributes nothing rather than breaking the sheet.
 *
 * The saves and the AC resolve the same way but live in different files, so
 * the one scope and the one ABP reading are taken here and handed to both.
 */
const SAVE_KEYS = ['fortitude', 'reflex', 'will'];

export function resolveDefenceBonuses(model) {
  // Ability modifiers and BAB are current by now; skills are not, and are
  // deliberately out of reach here -- a skill's own bonus can read AC. Built
  // only when a cell holds a formula (each block written feeds the next).
  const d = model.data;
  const customCells = [
    ...defenceColumns(d, 'saves').flatMap((col) => SAVE_KEYS.map((k) => col?.[k])),
    ...defenceColumns(d, 'ac').map((col) => col?.value),
  ];
  const scope = scopeIfFormulas(model, [
    ...SAVE_KEYS.flatMap((k) => Object.values(d.saves?.[k]?.bonuses || {})),
    ...Object.values(d.defenses?.acBonuses || {}),
    ...customCells,
  ]);
  // The three ABP defence bonuses follow the character's level along the
  // progression's own ladder; they are read, not typed. A monster is outside
  // the progression -- its natural armour and saves are its own -- unless the
  // GM has said otherwise on its block, which is what `monster.abp` is for.
  // A campaign without ABP (a campaign rule) gives none to anyone.
  const monster = model.data.monster;
  const abp = (monster && !monster.abp) || !campaignRules(model.data).abp
    ? { abpResistance: 0, abpDeflection: 0, abpNatural: 0 }
    : abpDefence(model.data.identity?.level);
  resolveDefenceColumns(model, scope);
  resolveSaveBonuses(model, scope, abp);
  resolveAcBonuses(model, scope, abp);
  // Core ABP's armour and weapon attunement, read by the armour's parts and
  // the weapons' attack and damage; nothing under any other rule.
  const attune = monster ? null : abpAttuneOf(model.data);
  if (attune) model.data.abpAttune = attune;
  else delete model.data.abpAttune;
}

/**
 * Resolve player-added columns on the Save and AC tables.
 * If a custom column was renamed to a built-in bonus key, move any values it
 * held onto the built-in row so each standard bonus type has one source of truth.
 */
function resolveDefenceColumns(model, scope) {
  const c = model.data;
  const all = c.defenceColumns;
  if (!all || typeof all !== 'object') return;
  for (const table of DEFENCE_COLUMN_TABLES) {
    const list = defenceColumns(c, table);
    const seen = new Set();
    const cleaned = [];
    for (const col of list) {
      if (!col || typeof col !== 'object') continue;
      const key = defenceColumnKey(table, col);
      if (key) {
        // Move any cells typed while the column was "Custom" onto the built-in block.
        if (table === 'saves') {
          for (const sk of SAVE_KEYS) {
            if (col[sk] !== undefined && col[sk] !== '' && col[sk] !== 0) {
              const bonuses = c.saves?.[sk]?.bonuses;
              if (bonuses && (!bonuses[key] || bonuses[key] === 0)) bonuses[key] = col[sk];
            }
            delete col[sk];
          }
        } else {
          if (col.value !== undefined && col.value !== '' && col.value !== 0) {
            const bonuses = c.defenses?.acBonuses;
            if (bonuses && (!bonuses[key] || bonuses[key] === 0)) bonuses[key] = col.value;
          }
          delete col.value;
        }
        delete col.resolved;
        delete col.errors;
        if (isCoreDefenceColumn(table, key) || seen.has(key)) continue;
        seen.add(key);
        cleaned.push(col);
        continue;
      }
      col.resolved = {};
      delete col.errors;
      const rows = table === 'saves' ? SAVE_KEYS : ['value'];
      for (const rk of rows) {
        const { value, error } = evaluateAmount(col[rk], scope);
        col.resolved[rk] = value;
        if (error) (col.errors ||= {})[rk] = error;
      }
      cleaned.push(col);
    }
    if (cleaned.length) all[table] = cleaned;
    else delete all[table];
  }
  if (!Object.keys(all).length) delete c.defenceColumns;
}

/** Add a bonus-type column to the Save or AC bonus table. */
export function addDefenceColumn(model, table, type = '') {
  if (!DEFENCE_COLUMN_TABLES.includes(table)) return null;
  const trimmed = String(type ?? '').trim();
  const key = defenceColumnKey(table, trimmed);
  if (key && isCoreDefenceColumn(table, key)) return null;
  const existing = defenceColumns(model.data, table);
  if (key && existing.some((col) => defenceColumnKey(table, col) === key)) return null;
  const col = { type: trimmed };
  const label = key ? bonusColumnName(key) : abilityColumnName(col);
  markUndo(model, `Added ${label} column`);
  const all = model.data.defenceColumns || (model.data.defenceColumns = {});
  (Array.isArray(all[table]) ? all[table] : (all[table] = [])).push(col);
  model.recompute();
  return col;
}

/** Remove an added bonus-type column from the Save or AC table and clear its cells. */
export function removeDefenceColumn(model, table, { key = '', index = -1 } = {}) {
  if (!DEFENCE_COLUMN_TABLES.includes(table)) return model;
  if (key) {
    if (isCoreDefenceColumn(table, key)) return model;
    markUndo(model, `Removed ${bonusColumnName(key)} column`);
    const list = defenceColumns(model.data, table);
    if (list.length) {
      model.data.defenceColumns[table] = list.filter((col) => defenceColumnKey(table, col) !== key);
    }
    if (table === 'saves') {
      for (const sk of SAVE_KEYS) {
        if (model.data.saves?.[sk]?.bonuses && key in model.data.saves[sk].bonuses) {
          model.data.saves[sk].bonuses[key] = 0;
        }
      }
    } else if (model.data.defenses?.acBonuses && key in model.data.defenses.acBonuses) {
      model.data.defenses.acBonuses[key] = 0;
    }
    model.recompute();
    return model;
  }
  const list = defenceColumns(model.data, table);
  if (!list[index]) return model;
  markUndo(model, `Removed ${abilityColumnName(list[index])} column`);
  list.splice(index, 1);
  model.recompute();
  return model;
}

/** The AC's typed bonuses, ABP deflection and natural armour included. */
export function resolveAcBonuses(model, scope, abp) {
  const d = model.data.defenses;
  if (!d) return;
  if (d.acBonuses) {
    d.acBonuses.abpDeflection = abp.abpDeflection;
    d.acBonuses.abpNatural = abp.abpNatural;
  }
  d.acBonusErrors = {};
  d.acBonusesResolved = resolveBonusBlock(
    scope, d.acBonuses, AC_BONUS_TYPES, d.acBonusErrors,
  );
}

/**
 * The defence boxes that hold a sentence: spell resistance, damage reduction,
 * energy resistance, vulnerability, the immunities -- and the death
 * threshold, which is a number written the same way.
 *
 * Two things happen to each. Its {…} tokens are resolved, so "DR {= 5 +
 * floor(level/2)}/magic" is a rule rather than a number that goes stale; and
 * what it comes to is parsed into the parts it is made of, so a bonus
 * forwarded at `dr.magic` or `resistance.fire` has somewhere to land. See
 * stats/defence-lists.js for the parsing itself.
 *
 * Runs *after* the prose has been read, which is what tells it apart from
 * `resolveDefenceBonuses` above: these boxes are both a source of forwarded
 * bonuses and a destination for them, and a destination has to be worked out
 * once the bonuses are known.
 */
export function resolveDefenceText(model) {
  const c = model.data;
  const d = c.defenses;

  // The death threshold takes a formula, like the skills' Misc does: "Death's
  // Door" is a rule about Constitution, not a 3 typed in once and forgotten.
  const hp = c.hp;
  if (hp) {
    const raw = hp.deathBonus;
    const { value, error } = resolveNumberField(lazyScope(model), raw);
    hp.deathBonusResolved = value;
    hp.deathBonusError = error;
  }

  if (!d) return;
  const totals = model.contributions?.totals || {};
  const at = (key) => Number(totals[key]) || 0;
  // Every part anything was aimed at, whether the box holds it or not -- the
  // list a granted resistance comes off.
  const aimedAt = (family) => Object.keys(totals)
    .filter((k) => k.startsWith(`${family}.`) && Number(totals[k]));
  const plain = (text) => proseText(model, text);

  const sr = parseSpellResistance(plain(d.spellResistance));
  const srBonus = at('defenses.sr');
  const drParts = applyForwarded(parseDr(plain(d.dr)), 'dr',
    at('defenses.dr'), at, aimedAt('dr'), (n) => (n === 'none' ? '—' : unslug(n)));
  const resParts = applyForwarded(parseEnergy(plain(d.resistance), 'resistance'), 'resistance',
    at('defenses.resistance'), at, aimedAt('resistance'), unslug);
  const weakParts = applyForwarded(parseEnergy(plain(d.weakness), 'weakness'), 'weakness',
    at('defenses.weakness'), at, aimedAt('weakness'), unslug);
  const immune = applyImmunities(parseImmunities(plain(d.immunities)), at, aimedAt('immune'));

  // The best of each, for the one-word answer a formula asking `dr` wants.
  const best = (parts) => parts.reduce((n, p) => Math.max(n, Number(p.amount) || 0), 0);

  d.calc = {
    sr: {
      base: sr.amount,
      bonus: srBonus,
      total: sr.amount + srBonus,
      has: sr.has || srBonus > 0,
      text: formatSpellResistance(sr, sr.amount + srBonus),
    },
    dr: drParts,
    resistance: resParts,
    weakness: weakParts,
    immunities: immune,
    drText: formatDr(drParts),
    resistanceText: formatEnergy(resParts),
    weaknessText: formatEnergy(weakParts),
    immunitiesText: formatImmunities(immune.filter((p) => !p.off)),
    drBest: best(drParts),
    resistanceBest: best(resParts),
    weaknessBest: best(weakParts),
  };
}

/**
 * The size the character is at right now: the base plus the largest ticked
 * true-size change, capped to the ladder. This is what a formula's `size`
 * reads. Stacking and effective rows do not move it -- they change what the
 * character counts as, not what it is (the wraps' own distinction).
 */
export function sizeNow(model) {
  const ladder = Object.keys(SIZE_MODIFIERS);
  let idx = ladder.indexOf(model.data.identity?.size);
  if (idx < 0) idx = ladder.indexOf('Medium');
  let up = 0;
  let down = 0;
  const take = (v) => {
    if (v > 0) up = Math.max(up, v);
    else down = Math.min(down, v);
  };
  for (const b of model.data.buffs || []) {
    if (!b?.on) continue;
    for (const row of b.bonuses || []) {
      if (row?.target !== 'size') continue;
      take(Number(row.valueNum ?? row.value) || 0);
    }
  }
  // A bonus sent to `size` from a formula is one more true size change.
  take(Math.trunc(forwarded(model, 'size')) || 0);
  const at = Math.max(0, idx + up + down);
  // Past Colossal, where a campaign allows it, the steps beyond are named.
  if (at > ladder.length - 1 && campaignRules(model.data).pastColossal) return `Colossal+${at - (ladder.length - 1)}`;
  return ladder[Math.min(ladder.length - 1, at)];
}

/**
 * The ability slots each headline number is built on, whose movement reaches
 * it. The one list: `abilityMoves` sums by it, and the breakdown names its
 * "through Dex" line by it, so the label cannot say Dex while the sum read
 * Wisdom.
 */
export function abilitySlots(c) {
  const mode = (key) => c.attack.modes?.[key] || {};
  const atk = (key) => [mode(key).stat1, mode(key).stat2];
  const sv = (key) => [c.saves[key]?.stat1, c.saves[key]?.stat2];
  const ac = [c.defenses.acStat1, c.defenses.acStat2];
  return {
    melee: atk('melee'), altMelee: atk('altMelee'), ranged: atk('ranged'), altRanged: atk('altRanged'),
    cmb: atk('cmb'), altCmb: atk('altCmb'),
    ac, touch: ac, flatFooted: c.defenses.uncannyDodge ? ac : [],
    // CMD adds both; flat-footed keeps the Strength and any Dexterity penalty.
    cmd: ['Str', 'Dex'], ffCmd: ['Str', 'Dex'],
    fortitude: sv('fortitude'), reflex: sv('reflex'), will: sv('will'),
    // Initiative follows whatever ability its row names, Dex by default.
    initiative: [c.hp.initAbility || 'Dex', c.hp.initAbility2],
    hp: [],
  };
}

/**
 * What a set of counted conditions and buffs does to the numbers *through the
 * ability scores*: the modifier each ability is left with, and the share of
 * each headline number that follows from that -- a save's slot, an attack's,
 * the AC's (capped by the armour either way, and dropped outright by a
 * condition that takes the Dexterity bonus: a penalty is not a bonus, so a
 * negative modifier stays), CMD's Dexterity, initiative's.
 *
 * Kept apart from the direct channels, and taking the totals rather than
 * reading them off the model, for one reason: the working. `breakdown()` runs
 * this over the sources one at a time to say whose Dexterity bonus moved the
 * AC and by how much, and it has to be the same arithmetic `conditionState`
 * adds into the deltas below, or the shares would not add up to the move.
 *
 * `scores` are the ability scores as the conditions leave them, against the
 * temporary score every derived stat is already built from; `deltas` the
 * change to each modifier; `byKey` the ability-borne share of every key in
 * `delta`, zero for the ones no ability reaches.
 */
export function abilityMoves(c, totals) {
  const deltas = {};
  const scores = {};
  for (const key of ABILITIES) {
    const a = c.abilities[key];
    const base = Number(a?.workingScore ?? a?.tempScore) || 0;
    let score = base + (totals.ability[key] || 0);
    if (totals.abilitySet[key] !== undefined) score = Math.min(score, totals.abilitySet[key]);
    score = Math.max(0, score);
    scores[key] = score;
    // Against the score's own modifier, not `totalMod`: ability damage is a
    // penalty on the modifier that conditions do not move, and measuring
    // from it would read the damage as a condition and give it back.
    deltas[key] = abilityMod(score) - abilityMod(base);
  }
  const slot = (stat1, stat2) => statModDelta(deltas, stat1, stat2);

  const armor = armorParts(c);
  const acAbility = Math.min(armor.maxDex, statMod(c, c.defenses.acStat1, c.defenses.acStat2));
  const acAbilityAfter = Math.min(armor.maxDex,
    statMod(c, c.defenses.acStat1, c.defenses.acStat2) + slot(c.defenses.acStat1, c.defenses.acStat2));
  const acAbilityDelta = (totals.losesDex ? Math.min(0, acAbilityAfter) : acAbilityAfter) - acAbility;

  const dexMod = Number(c.abilities.dex?.totalMod) || 0;
  const dexAfter = dexMod + (deltas.dex || 0);
  const cmdDexDelta = (totals.losesDex ? Math.min(0, dexAfter) : dexAfter) - dexMod;
  // CMD adds Strength as well as Dexterity, so Bull's Strength moves it as
  // it moves CMB, and fatigued takes one from each. Flat-footed CMD has no
  // Dexterity bonus to lose, only a penalty to gain.
  const strDelta = deltas.str || 0;
  const ffCmdDexDelta = Math.min(0, dexAfter) - Math.min(0, dexMod);

  const slots = abilitySlots(c);
  const atk = (key) => slot(...slots[key]);
  const sv = (key) => slot(...slots[key]);
  return {
    deltas,
    scores,
    byKey: {
      melee: atk('melee'), altMelee: atk('altMelee'), ranged: atk('ranged'), altRanged: atk('altRanged'),
      cmb: atk('cmb'), altCmb: atk('altCmb'),
      ac: acAbilityDelta, touch: acAbilityDelta, flatFooted: c.defenses.uncannyDodge ? acAbilityDelta : 0,
      cmd: strDelta + cmdDexDelta, ffCmd: strDelta + ffCmdDexDelta,
      fortitude: sv('fortitude'), reflex: sv('reflex'), will: sv('will'),
      initiative: slot(...slots.initiative),
      hp: 0,
    },
  };
}

/**
 * What the ticked conditions are doing to the character, right now.
 *
 * These are deliberately a layer *over* the sheet's own totals rather than
 * part of them. Every derived number here is reconciled against the source
 * workbook, and a condition is a thing that happens during a fight, not part
 * of the build -- so folding a penalty into AC would silently move the
 * imported number and quietly change what the reconciliation offset means.
 * The panels show the base value and this beside it.
 *
 * Ability penalties are applied to the score and the modifier taken again,
 * rather than halved by hand: a −2 to a score is −1 to the modifier, but
 * Dexterity *set to* 0 by paralysis is −5, whatever it was before.
 */
export function conditionState(model) {
  const c = model.data;
  const active = [];
  for (const [name, value] of Object.entries(c.conditions || {})) {
    const info = conditionInfo(name);
    const count = conditionCount(info, value);
    if (count > 0) active.push({ name, info: info || { key: name, label: name }, count });
  }
  // Ticked buffs ride the same totals as conditions: their resolved dials
  // (recomputeBuffs) are mods, so every "now" figure moves without a second
  // pipeline. They have no ladder group, so nothing supersedes them.
  const buffsOn = [];
  // Size rows come in types: within true and effective, only the largest
  // increase (and the deepest reduction) counts, and the two stack with
  // each other; the stacking kind (wraps of suppressed size and its ilk)
  // sums outright and rides the true bundle.
  const sizeRows = { size: { up: 0, down: 0 }, sizeEffective: { up: 0, down: 0 }, stacking: 0 };
  // Each ticked buff's numbers, gathered first and settled by bonus type
  // (buff-stacking.js) before any of them moves a figure.
  const buffRows = [];
  for (const [index, b] of (c.buffs || []).entries()) {
    if (!b?.on) continue;
    const bmods = {};
    const bability = {};
    const add = (key, v) => { bmods[key] = (bmods[key] || 0) + v; };
    for (const [key] of BUFF_MOD_KEYS) {
      const v = Number(b[`${key}Num`]) || 0;
      if (v) add(key, v);
    }
    // The extra bonuses. An ability score rides the totals' ability block so
    // its modifier cascades; the size types are gathered across every buff
    // and applied once below; `speed` is flat feet, kept apart from the
    // multiplier conditions use; the rest are plain channels.
    for (const row of b.bonuses || []) {
      const v = Number(row?.valueNum) || 0;
      if (!v) continue;
      const t = row.target;
      if (ABILITIES.includes(t)) bability[t] = (bability[t] || 0) + v;
      else if (t === 'size' || t === 'sizeEffective') {
        const slot = sizeRows[t];
        if (v > 0) slot.up = Math.max(slot.up, v);
        else slot.down = Math.min(slot.down, v);
      } else if (t === 'sizeStacking') sizeRows.stacking += v;
      else if (t === 'speed') add('speedFt', v);
      else if (t) add(t, v);
    }
    const label = String(b.name || '').trim() || 'Buff';
    buffRows.push({ index, label, type: b.type, mods: bmods, ability: bability, lost: [] });
  }
  settleTypedBuffs(model, buffRows);
  const buffStacking = {};
  for (const r of buffRows) {
    const lines = stackingSummary(r, r.type);
    if (lines.length) buffStacking[r.index] = lines;
  }
  spreadTypedAc(model, buffRows);
  for (const r of buffRows) {
    buffsOn.push({
      name: r.label,
      info: { key: `buff:${r.label}`, label: r.label, mods: r.mods, ability: r.ability, buffIndex: r.index },
      count: 1,
    });
  }
  // Flowing Power (mythic tradition): the chosen increase on every ability
  // score, riding the totals as a buff that is on while the increase is set.
  const flow = flowingIncrease(c);
  if (flow > 0) {
    const ability = Object.fromEntries(ABILITIES.map((k) => [k, flow]));
    buffsOn.push({ name: 'Flowing Power', info: { key: 'buff:Flowing Power', label: `Flowing Power +${flow}`, mods: {}, ability }, count: 1 });
  }
  const buffCount = buffsOn.length;

  /*
   * Apply the size change once, capped to the ladder: nothing grows past
   * Colossal or shrinks past Fine, effective steps landing after true
   * ones -- and every consequence runs off the capped steps, modifiers and
   * dice alike, so a +500 written on a row still reads as Colossal.
   * A campaign that allows sizes past Colossal (a campaign rule) counts the
   * steps beyond it as `sizePast`: they move no modifier further, and each
   * adds 1d6 to a weapon's damage (see weaponMoves).
   *
   * True steps change the size itself: −1 attack and AC per step larger
   * (the size modifier) and +1 CMB and CMD (the special size modifier).
   * The attack channel reaches CMB too -- rightly, for penalties like
   * shaken -- so CMB takes 2v: v to cancel the size modifier that does not
   * apply to maneuvers, and v for the special one that does. Effective
   * steps are "treated as larger", which reaches the damage dice alone --
   * so both kinds feed `sizeSteps`, the walk the weapon dice take.
   */
  // Size sent from a formula ({size += 1} in Enlarge Person's note) joins the
  // rows above as one more of its kind: the largest increase of a type wins,
  // and stacking sums.
  for (const [key, slot] of [['size', 'size'], ['size.effective', 'sizeEffective']]) {
    const v = Math.trunc(forwarded(model, key)) || 0;
    if (v > 0) sizeRows[slot].up = Math.max(sizeRows[slot].up, v);
    else if (v < 0) sizeRows[slot].down = Math.min(sizeRows[slot].down, v);
  }
  sizeRows.stacking += Math.trunc(forwarded(model, 'size.stacking')) || 0;
  const ladder = Object.keys(SIZE_MODIFIERS);
  let baseIdx = ladder.indexOf(c.identity?.size);
  if (baseIdx < 0) baseIdx = ladder.indexOf('Medium');
  const clampSteps = (from, want) => Math.max(-from, Math.min(ladder.length - 1 - from, want));
  const trueSteps = clampSteps(baseIdx, sizeRows.size.up + sizeRows.size.down + sizeRows.stacking);
  const effSteps = clampSteps(baseIdx + trueSteps, sizeRows.sizeEffective.up + sizeRows.sizeEffective.down);
  const sizeSteps = trueSteps + effSteps;
  const colossal = ladder.length - 1;
  const sizePast = campaignRules(c).pastColossal
    ? Math.max(0, baseIdx + sizeRows.size.up + sizeRows.size.down + sizeRows.stacking
      + sizeRows.sizeEffective.up + sizeRows.sizeEffective.down - colossal)
    : 0;
  if (trueSteps) {
    // The move is the size modifier's own change, not one a step: the table
    // doubles past Small and Large (Tiny +2, Diminutive +4; Huge −2), which is
    // what Size Change means by "doubled when moving to or from Diminutive".
    const move = (SIZE_MODIFIERS[ladder[baseIdx + trueSteps]] ?? 0) - (SIZE_MODIFIERS[ladder[baseIdx]] ?? 0);
    buffsOn.push({
      name: 'Size',
      info: {
        key: 'buff:size',
        label: `${trueSteps > 0 ? `${trueSteps} size larger` : `${-trueSteps} size smaller`}`,
        mods: {
          attack: move, ac: move, cmb: -2 * move, cmd: -move,
        },
      },
      count: 1,
    });
  }
  const totals = conditionTotals([...active, ...buffsOn]);
  const { mods } = totals;
  const through = abilityMoves(c, totals);
  const { deltas, scores } = through;
  const via = through.byKey;

  // Each number's move: its channels (CONDITION_CHANNELS), what reaches it
  // through the abilities it is built on, and for the two CMDs every AC
  // penalty among the ticked conditions and buffs, on top of whatever they
  // say about CMD outright -- so blinded is −2 to both, and a flat-footed
  // character's lost Dexterity comes off both. Flat-footed CMD has no
  // Dexterity bonus in it to lose, so its share through the abilities is its
  // Strength and any Dexterity penalty.
  const delta = Object.fromEntries(Object.entries(CONDITION_CHANNELS).map(([key, chans]) => [key,
    chans.reduce((t, ch) => t + (mods[ch] || 0), 0) + (via[key] || 0)
      + (AC_PENALTY_KEYS.has(key) ? totals.acPenalty : 0)]));

  const base = {
    melee: c.attack.totalMelee,
    altMelee: c.attack.totalMelee,
    ranged: c.attack.totalRanged,
    altRanged: c.attack.totalRanged,
    cmb: c.attack.totalCmb,
    altCmb: c.attack.totalCmb,
    ac: c.defenses.ac,
    touch: c.defenses.touch,
    flatFooted: c.defenses.flatFooted,
    cmd: c.defenses.cmd,
    ffCmd: c.defenses.ffCmd,
    fortitude: c.saves.fortitude.total,
    reflex: c.saves.reflex.total,
    will: c.saves.will.total,
    initiative: c.hp.initiative,
    hp: model.hpMax,
  };
  const adjusted = {};
  for (const [key, value] of Object.entries(base)) adjusted[key] = value + (delta[key] || 0);
  adjusted.hp = Math.max(0, adjusted.hp);

  // Speed halves rather than scales: a 35 ft. move at half speed is 15 ft.,
  // not 17.5, so it rounds down to the 5-foot square it is measured in.
  // A flat bonus (longstrider, a buff's Speed row) is an enhancement to the
  // base speed, so it goes on before a condition halves the total.
  const speeds = (c.identity.speeds || []).map((sp) => {
    const final = Number(sp.final) || 0;
    // A flat bonus quickens the speeds the character has; it does not
    // conjure a fly speed out of an empty row.
    const bonus = final > 0 ? (mods.speedFt || 0) : 0;
    return {
      type: sp.type,
      final,
      adjusted: Math.floor(((final + bonus) * totals.speed) / 5) * 5,
    };
  });

  const notes = [];
  for (const { info } of totals.counted) {
    for (const note of info.notes || []) if (!notes.includes(note)) notes.push(note);
  }

  return {
    active, buffsOn: buffCount, buffStacking, sizeSteps, sizePast, ...totals, deltas, scores, delta, base, adjusted, speeds, notes,
    // What moved the numbers, for the tooltips: named honestly, so a lone
    // buff never reads as "conditions".
    sources: active.length && buffCount ? 'conditions and buffs'
      : buffCount ? 'buffs' : 'conditions',
    changed: Object.entries(delta).filter(([, v]) => v !== 0).length > 0
      || Object.values(totals.skillsBy).some(Boolean) || Object.values(totals.skillMods).some(Boolean)
      || totals.speed !== 1 || !!mods.speedFt || !!sizeSteps || !!sizePast
      || !!totals.acVsMelee || !!totals.acVsRanged,
  };
}

/** The conditions a character could add: the standard list, minus what it has. */
export function availableConditions(model) {
  const held = new Set(Object.keys(model.data.conditions || {})
    .map((name) => conditionInfo(name)?.key)
    .filter(Boolean));
  return CONDITIONS.filter((cond) => !held.has(cond.key));
}

/**
 * Bonus hit points from mythic tiers (bonus HP/tier × tier).
 *
 * A component of `hp.base` rather than something added on top of it, since
 * the class table started working the whole maximum out; it stays a getter of
 * its own because the hit-points panel names it separately, and because a
 * sheet whose total is pinned still wants to say what the tiers were worth.
 */
export function mythicHp(model) {
  return (Number(model.data.identity?.mythicTier) || 0) * mythicHpPerTier(model.data);
}

/**
 * The maximum: the total the class table came to (or the one pinned over it),
 * and whatever a feature forwards here with `{hp.total += ...}`.
 *
 * One getter rather than the same sum written out at every place that needs
 * it -- the table, the companions' master block, the deck's lifebound cards,
 * the formula scope -- because they must never disagree about how many hit
 * points the character has.
 */
export function hpMax(model) {
  // Flowing Power's strain comes off the maximum: damage no healing but a
  // night's rest can touch is a maximum that is lower until then.
  return (Number(model.data.hp?.total) || 0) + forwarded(model, 'hp.total') - (Number(model.data.hp?.strain) || 0);
}

/* ---------------- Flowing Power (mythic tradition) ---------------- */

/**
 * The ability increase Flowing Power is set to: up to the tier as effects
 * read it (Mythic Paragon counts), and nothing without the tradition ability.
 */
export function flowingIncrease(c) {
  if (!c?.mythic?.flowingPower) return 0;
  const want = Math.floor(Number(c.mythic.flowing?.increase) || 0);
  return Math.max(0, Math.min(effectiveMythicTier(c), want));
}

/**
 * End a round of Flowing Power. A free round, bought below, costs nothing;
 * otherwise the square of the increase comes off real hit points -- never
 * temporary ones -- and off the maximum as strain, which only a New day
 * rest heals (see rest.js). Returns what happened, for the toast.
 */
export function flowingRound(model) {
  const c = model.data;
  const n = flowingIncrease(c);
  if (!n) return { taken: 0, free: false, increase: 0, freeLeft: 0 };
  const f = c.mythic.flowing || (c.mythic.flowing = { increase: 0, freeLeft: 0 });
  if ((Number(f.freeLeft) || 0) > 0) {
    f.freeLeft = Number(f.freeLeft) - 1;
    model.recompute();
    emit(model, { type: 'quick-action', action: 'flowing', amount: 0 });
    return { taken: 0, free: true, increase: n, freeLeft: f.freeLeft };
  }
  const damage = n * n;
  const hp = c.hp;
  const before = model.hpState.baseCurrent;
  hp.strain = (Number(hp.strain) || 0) + damage;
  hp.current = before - damage;
  model.recompute();
  emit(model, { type: 'quick-action', action: 'flowing', amount: damage });
  return { taken: damage, free: false, increase: n, freeLeft: 0 };
}

/**
 * Spend one use of mythic power for the day's free rounds: half the tier,
 * rounded down, at least one. Nothing happens without a use to spend.
 */
export function flowingFree(model) {
  const c = model.data;
  if (!c?.mythic?.flowingPower) return { rounds: 0, spent: false };
  // The pool drains: what is left is what the row shows, and a use is a step up it.
  const pool = (model.trackers || []).find((t) => t.id === MYTHIC_POWER_ID);
  if (!pool || trackerShown(pool) < 1) return { rounds: 0, spent: false };
  stepTracker(model, MYTHIC_POWER_ID, trackerDrains(pool) ? 1 : -1);
  const rounds = Math.max(1, Math.floor(effectiveMythicTier(c) / 2));
  const f = c.mythic.flowing || (c.mythic.flowing = { increase: 0, freeLeft: 0 });
  f.freeLeft = rounds;
  model.recompute();
  emit(model, { type: 'quick-action', action: 'flowing-free', amount: rounds });
  return { rounds, spent: true };
}

/**
 * Temporary hit points a rule grants, and how much of that pool is gone.
 *
 * Kept apart from the box the player types in, for the reason every forwarded
 * bonus is kept apart from the column beside it: the box has to go on saying
 * what was written in it. A grant that shrinks takes its spending with it, so
 * a buff switched off cannot leave a debt behind.
 */
export function tempHpGrant(model) {
  const hp = model.data.hp || {};
  const granted = Math.max(0, forwarded(model, 'hp.temp'));
  const spent = Math.max(0, Math.min(granted, Number(hp.tempSpent) || 0));
  return { granted, spent, left: granted - spent };
}

/**
 * Hit points as they stand now.
 *
 * `current` and `max` are what the character has at this moment: a negative
 * level takes 5 from both ("-5 current and total hit points"), and a buff that
 * raises the maximum raises what is left with it, as a higher Constitution
 * does. The stored figure is the undrained one -- `baseCurrent`, against
 * `baseMax` -- so damage and healing move it, and the 5 come back with the
 * level. Being out, dying and dead read the figure as it stands now.
 *
 * Current/temporary/nonlethal hit points: the source sheets only record a
 * maximum, so play state is initialised to full the first time it is needed
 * and then tracked here.
 */
export function hpState(model) {
  const hp = model.data.hp;
  const baseMax = model.hpMax;
  if (hp.current === undefined || hp.current === null) hp.current = baseMax;
  if (hp.temp === undefined || hp.temp === null) hp.temp = 0;
  if (hp.nonlethal === undefined || hp.nonlethal === null) hp.nonlethal = 0;
  const baseCurrent = Number(hp.current) || 0;
  const shift = Number(conditionState(model).delta.hp) || 0;
  const max = Math.max(0, baseMax + shift);
  const current = baseCurrent + shift;
  const typedTemp = Number(hp.temp) || 0;
  const grant = tempHpGrant(model);
  const temp = typedTemp + grant.left;
  const nonlethal = Number(hp.nonlethal) || 0;
  // Pathfinder: you fall unconscious at 0 and die at negative Con. Anything
  // that buys more room before that -- Death's Door, a mythic tier, a GM's
  // ruling -- is a bonus on the threshold rather than a different rule, so
  // it stays tied to Con and moves when Con does. The threshold takes a
  // formula and a forwarded bonus alike, so the rule that moves it can be
  // written where the rule is.
  const conScore = model.data.abilities.con?.workingScore ?? model.data.abilities.con?.tempScore ?? 10;
  const deathBonus = (Number(hp.deathBonusResolved ?? hp.deathBonus) || 0)
    + forwarded(model, 'hp.deathBonus');
  // Hard to Kill: a mythic character dies at negative twice its Constitution.
  const tier = Number(model.data.identity?.mythicTier) || 0;
  const deathAt = deathThreshold(conScore, deathBonus, tier);
  return {
    hardToKill: tier >= 1,
    max,
    current,
    baseMax,
    baseCurrent,
    shift,
    temp,
    typedTemp,
    tempGranted: grant.granted,
    tempGrantLeft: grant.left,
    nonlethal,
    effective: current + temp,
    conScore,
    deathBonus,
    deathAt,
    dyingFraction: dyingFraction(current, deathAt),
    unconscious: current <= 0 || nonlethal >= current,
    dying: current < 0,
    dead: current <= deathAt,
  };
}

/**
 * Spend temporary hit points: the box the player typed first, then whatever
 * a rule granted. The typed box goes first because it is the one on screen,
 * and a character with nothing forwarded spends exactly as it always did.
 * Returns how many were actually there to spend.
 */
function spendTemp(model, want) {
  const hp = model.data.hp;
  const state = model.hpState;
  const n = Math.max(0, want);
  const fromTyped = Math.min(Math.max(0, state.typedTemp), n);
  hp.temp = state.typedTemp - fromTyped;
  const fromGrant = Math.min(state.tempGrantLeft, n - fromTyped);
  if (fromGrant > 0) hp.tempSpent = (Number(hp.tempSpent) || 0) + fromGrant;
  return fromTyped + fromGrant;
}

/** Apply damage, spending temporary hit points first. */
// The HP panel's buttons. The same damage and healing as the session's
// quick actions (applyDamage, applyNonlethal, applyHealing), returning the
// model rather than what happened.
export function takeDamage(model, amount, { nonlethal = false } = {}) {
  if (nonlethal) applyNonlethal(model, amount);
  else applyDamage(model, amount);
  return model;
}

export function healDamage(model, amount) {
  applyHealing(model, amount);
  return model;
}

/**
 * Take damage the way the table calls it out: temporary hit points absorb
 * first, the rest comes off current. No floor -- below zero is the dying
 * machinery's business, and it already watches `current`.
 * Returns what actually happened, for the toast that reports it.
 */
export function applyDamage(model, amount) {
  const n = Math.max(0, Math.floor(Number(amount) || 0));
  if (!n) return { taken: 0, fromTemp: 0 };
  const hp = model.data.hp;
  // Read through hpState, which writes the default a fresh sheet lacks
  // (current is the maximum), so the first damage is not taken from 0.
  const before = model.hpState.baseCurrent;
  const fromTemp = spendTemp(model, n);
  hp.current = before - (n - fromTemp);
  model.recompute();
  emit(model, { type: 'quick-action', action: 'damage', amount: n });
  return { taken: n, fromTemp };
}

/**
 * Nonlethal damage: it does not touch current hit points at all, it piles up
 * against them, and a character is out when it catches up.
 *
 * A separate action from `applyDamage` rather than a flag on it, because at
 * the table they are two different buttons pressed for two different reasons
 * -- and because temporary hit points absorb one and not the other.
 */
export function applyNonlethal(model, amount) {
  const n = Math.max(0, Math.floor(Number(amount) || 0));
  if (!n) return { taken: 0 };
  const hp = model.data.hp;
  hp.nonlethal = Math.max(0, (Number(hp.nonlethal) || 0) + n);
  model.recompute();
  emit(model, { type: 'quick-action', action: 'nonlethal', amount: n });
  return { taken: n };
}

/**
 * Grant temporary hit points, as the rules grant them.
 *
 * They do not stack: "when temporary hit points come from two sources, only
 * the highest applies" -- so a second casting of false life over a first is
 * not eleven points, it is whichever of the two was better. That is the whole
 * reason this is a button rather than a box you add to by hand, and it is
 * measured against what the character actually has, rules-granted pool
 * included, rather than against the box alone.
 *
 * Returns what happened, so the toast can say "kept the 8 you had" rather
 * than reporting a grant that did nothing.
 *
 * A campaign may let different sources stack (`tempHpStack`). Then a grant
 * is measured against what its own `source` last gave, as far as that many
 * are left, and only the difference is added: a source never stacks with
 * itself. `had` is that last amount where the caller keeps it (a buff does);
 * otherwise it is kept here by source, in `hp.tempBy`, and only under the rule.
 */
export function grantTempHp(model, amount, { source = 'own', had } = {}) {
  const n = Math.max(0, Math.floor(Number(amount) || 0));
  const state = model.hpState;
  if (campaignRules(model.data).tempHpStack) {
    const hp = model.data.hp;
    // Nothing left means every earlier grant is gone.
    if (state.temp <= 0) delete hp.tempBy;
    const last = had === undefined ? hp.tempBy?.[source] : had;
    const own = Math.min(Math.max(0, Number(last) || 0), Math.max(0, state.temp));
    if (had === undefined && n > 0) hp.tempBy = { ...hp.tempBy, [source]: Math.max(n, own) };
    const added = Math.max(0, n - own);
    if (added) {
      hp.temp = state.typedTemp + added;
      model.recompute();
    }
    emit(model, { type: 'quick-action', action: 'temp', amount: added });
    return { granted: added, kept: added ? 0 : state.temp, now: state.temp + added };
  }
  if (n <= state.temp) {
    emit(model, { type: 'quick-action', action: 'temp', amount: 0 });
    return { granted: 0, kept: state.temp, now: state.temp };
  }
  // The box holds the player's own, and the difference between the two is
  // what a rule is already granting; setting the box to the shortfall would
  // be arithmetic nobody asked for. The box takes the whole figure, and the
  // granted pool goes on being counted beside it -- which is the same answer,
  // because the two do not stack either way.
  model.data.hp.temp = n - Math.max(0, state.tempGrantLeft);
  model.recompute();
  emit(model, { type: 'quick-action', action: 'temp', amount: n });
  return { granted: n, kept: 0, now: n };
}

/**
 * Heal: current climbs to the maximum, and the same points erase nonlethal
 * (healing removes nonlethal damage point for point alongside lethal).
 */
export function applyHealing(model, amount) {
  const n = Math.max(0, Math.floor(Number(amount) || 0));
  if (!n) return { healed: 0 };
  const hp = model.data.hp;
  const max = model.hpState.baseMax;
  const before = Number(hp.current) || 0;
  hp.current = Math.min(max, before + n);
  hp.nonlethal = Math.max(0, (Number(hp.nonlethal) || 0) - n);
  model.recompute();
  emit(model, { type: 'quick-action', action: 'heal', amount: n });
  return { healed: hp.current - before };
}

/**
 * The style a meter is painted with, defaults filled in.
 *
 * A meter that has never been styled reads as the bar every character
 * starts with; anything the player set is layered over that.
 */
export function meterStyle(model, key) {
  const saved = model.data.meterStyles?.[key];
  return normalizeStyle({ ...meterDefaultStyle(key), ...(saved || {}) });
}

/**
 * Restyle a meter. A style that is back to the default is deleted rather
 * than stored, so a sheet nobody has restyled saves nothing at all.
 */
export function setMeterStyle(model, key, style) {
  if (!METERS.some(([k]) => k === key)) return model;
  const store = model.data.meterStyles || (model.data.meterStyles = {});
  if (isDefaultMeterStyle(style, key)) delete store[key];
  else store[key] = normalizeStyle({ ...meterDefaultStyle(key), ...(style || {}) });
  model.recompute();
  return model;
}

/**
 * What a meter shows: its track, where the fill reaches, and the layers
 * over it.
 *
 * `layers` are value ranges rather than pixels so they survive a change of
 * shape -- `over` is capacity that was borrowed rather than granted, `mark`
 * is a stretch that is filled but spoken for. `alert` runs 0..1 and drives
 * how red and how loud the meter goes; `alertFill` says the fill itself is
 * the thing that has gone wrong, not the room left in the track.
 */
export function meterSpec(model, key) {
  // A meter's zones read `self` the way a tracker's do: its own min, max
  // and current, so a band can be written without naming the pool.
  const zones = (spec) => {
    const style = model.meterStyle(key);
    const scope = { ...model.scope(), self: trackerFacts(spec) };
    return {
      ...spec,
      id: key,
      meter: true,
      style,
      resolvedZones: resolveZones(style.zones, (src) => evaluateFormula(src, scope)),
    };
  };

  if (key === 'hp') {
    const hp = model.hpState;
    // Temporary hit points are extra track rather than a fuller one: they
    // sit past the maximum, so the bar can read over full without lying
    // about what the character's maximum is.
    const max = hp.max + Math.max(0, hp.temp);
    const filled = Math.max(0, hp.current) + Math.max(0, hp.temp);
    const layers = [];
    if (hp.temp > 0) {
      layers.push({
        kind: 'over', from: hp.max, to: max, label: `${hp.temp} temporary`,
      });
    }
    if (hp.nonlethal > 0) {
      // Nonlethal eats down from the top of what is left: when the marked
      // stretch reaches the bottom of the fill, the character is out.
      layers.push({
        kind: 'mark',
        from: Math.max(0, filled - hp.nonlethal),
        to: filled,
        label: `${hp.nonlethal} nonlethal`,
      });
    }
    // What has been lost, like every meter's `current`: the style's default
    // drains it, so the bar shows what is left standing, and Fill turns it
    // into the damage taken. (Handing over what was left, as this did, made
    // the bar drain under a style that said Fill.)
    return zones({
      name: 'Hit points',
      min: 0,
      max,
      current: max - filled,
      layers,
      alert: hp.dyingFraction,
      alertFill: false,
      zoneExample: 'hp.total * 0.25',
    });
  }

  if (key === 'essence') {
    const k = model.data.akashic?.calc || {};
    const pool = Number(k.pool) || 0;
    const temp = Number(k.temp) || 0;
    const total = Number(k.total ?? pool) || 0;
    const used = Number(k.used) || 0;
    const layers = temp > 0
      ? [{ kind: 'over', from: pool, to: total, label: `${temp} temporary, from spell points` }]
      : [];
    return zones({
      name: 'Essence',
      min: 0,
      max: total,
      current: used,
      layers,
      // Over-investment is the fill's own problem: there is nothing left in
      // the track to colour, so the essence already spent goes red.
      alert: (k.free ?? 0) < 0 ? 1 : 0,
      alertFill: true,
      zoneExample: 'essence.total * 0.5',
    });
  }

  if (key === 'pp') {
    // The power point pool drains rather than fills -- what matters is what
    // is left -- so the stored value is what has been spent and the default
    // style reads the other way round.
    const p = model.data.psionics || {};
    const pool = Number(p.pool) || 0;
    const left = Math.max(0, Math.min(pool, Number(p.left) || 0));
    return zones({
      name: 'Power points',
      min: 0,
      max: pool,
      current: pool - left,
      layers: [],
      alert: 0,
      alertFill: false,
      zoneExample: 'pp.pool * 0.5',
    });
  }
  return null;
}
