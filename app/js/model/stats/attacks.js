/**
 * Attacks: the six attack modes, the weapon rows, and unarmed damage.
 *
 * BAB and the melee/ranged/CMB totals are formulas in rules.js; the iteratives
 * come from rules.js too. What is here is the per-weapon work -- substituting
 * names into dice expressions, adding the forwarded bonuses, and working out
 * criticals -- plus the carried weight and value the same pass sums.
 */

import {
  ALT_ATTACK_OF, ASURA_TALENTS_PER_ODD_ESSENCE, ASURA_VEIL, ATTACK_TYPE_MODE, BRAWLERS_VEST_TALENTS,
  GEAR_LISTS, TALENTED_KNUCKLE_TALENTS, UNARMED_NATIVE_THRESHOLD, UNARMED_SPHERES, UNORTHODOX_FEAT,
  UNORTHODOX_SPHERES_PER_FEAT,
  addDice, diceAverage, diceString, fmt, ladderRung, parseDiceExpr, sizeAttackMod, statMod,
  raiseDice, unarmedDice, SIZE_MODIFIERS, stepDiceMap, critMultOf, coinValue, equipmentWeights, quantityOf,
  NONPROFICIENT_ATTACK,
} from '../../rules.js';
import { evaluateFormula } from '../../formula.js';
import { parseQuery } from '../../inline.js';
import { weaponProficient } from '../document.js';
import { emit } from '../events.js';
import { markUndo } from '../undo.js';
import { forwarded } from '../scope.js';
import { sphereTally, talentsIn } from '../spheres.js';
import { evaluateAmount, slug } from '../util.js';

/**
 * The four numbers a forwarded bonus can reach on a weapon, longest name
 * first so "damage.crit" is never read as "damage" with something else in
 * front of it. They mirror the [[...]] token keywords exactly, because they
 * are the same four rules written a different way.
 */
export const WEAPON_CHANNEL_LABELS = [
  ['damage.mult', 'Damage, multiplied on a crit'],
  ['damage.crit', 'Damage on a crit only'],
  ['damage', 'Damage'],
  ['attack', 'Attack'],
];

export const WEAPON_CHANNELS = WEAPON_CHANNEL_LABELS.map(([ch]) => ch);

/** Selectors that pick weapons by how they are used rather than by name. */
export const WEAPON_SHAPES = new Set(['melee', 'ranged', 'cmb']);

/**
 * The short name a formula calls a weapon by, worked out from its own.
 *
 * A weapon's name is written for the table, not for a formula: "Chef's Knife
 * (Bastard Sword) & Cutting Board" is the joke, the statistics and the off-hand
 * all in one string, and slugging the lot gives a handle nobody will type
 * twice. So it is cut at the first bracket, ampersand or comma -- which is
 * where a weapon's name usually stops and its bookkeeping begins -- and the
 * apostrophes go, because `chef_s` is not what anyone means by Chef's.
 *
 * It is only the default. The row has a field for it, and what a player writes
 * there wins.
 */
export function weaponHandle(name) {
  const strip = (v) => String(v ?? '').replace(/['’]/g, '');
  const head = strip(name).split(/[(&,\/[]/)[0].trim();
  const from = head || strip(name).trim();
  return from ? slug(from) : 'weapon';
}

/**
 * The short name each weapon answers to in a formula, in row order.
 *
 * The Formula name field on the row if there is one, the name cut down if
 * there is not, and a number on the end where two would otherwise collide --
 * two Craft rows can share a skill name harmlessly, but two weapons sharing
 * a handle would send one weapon's bonus to both.
 */
export function weaponHandles(model) {
  const seen = new Set();
  return (model.data.equipment?.weapons || []).map((w) => {
    const typed = String(w?.id ?? '').trim();
    let id = typed ? slug(typed) : weaponHandle(w?.name);
    if (seen.has(id)) {
      let n = 2;
      while (seen.has(`${id}${n}`)) n += 1;
      id = `${id}${n}`;
    }
    seen.add(id);
    return id;
  });
}

/**
 * Weapons and load. Each weapon's attack is its base mode total plus
 * enhancement and misc; damage is dice + floor(ability × mult) + misc +
 * enhancement. A per-weapon offset reconciles against the workbook's cached
 * attack roll, so imports match and edits still move the number.
 */
export function recomputeEquipment(model) {
  const c = model.data;
  const e = c.equipment;
  if (!e) return;
  const handles = model.weaponHandles();

  const modeBase = (type) => {
    const key = ATTACK_TYPE_MODE[type];
    if (!key) return null;
    const m = c.attack.modes[key];
    // The same sum the Overview's own melee/ranged/CMB totals are built from,
    // forwarded bonuses included: `{attack.melee += 2}` has to mean the same
    // thing on a weapon row as it does in the Attack panel, or the two
    // numbers for one attack disagree.
    return (Number(c.attack.bab) || 0)
      + statMod(c, m?.stat1, m?.stat2)
      + sizeAttackMod(c, key)
      + (Number(c.attack.miscBonus) || 0)
      + forwarded(model, `attack.${ALT_ATTACK_OF[key] || key}`);
  };

  const unarmedDiceNow = c.training?.combat?.unarmed?.dice;
  const scope = model.scope();
  const evalFormula = (src) => evaluateFormula(src, scope);
  const prof = c.identity?.proficiencies;

  /**
   * Put the value of every {name} and {= …} into the text, before anything
   * tries to read it as dice or as a formula.
   *
   * A weapon's fields are not formulas, they are dice expressions with
   * formulas in them -- "2d6 + con.mod", "[[4d8 crit]]" -- so a name in one
   * cannot simply be evaluated: it has to be *substituted*, because the
   * name may hold dice text rather than a number. {kinetic.fist} is "4d8"
   * and has to reach the dice reader as those characters; {deathgrip.dmg}
   * is 13 and has to reach the formula reader as that number. Splicing the
   * value in as text is the one treatment that serves both.
   *
   * Braces are prose syntax, and the sandbox has never known what to do
   * with them: without this, every one of these reported the tokeniser's
   * "Unexpected character" and quietly contributed nothing.
   */
  const spliceNames = (text) => {
    const src = String(text ?? '');
    if (!src.includes('{')) return { text: src, parts: [src], error: null, queries: [] };
    let error = null;
    const queries = [];
    // A question cannot be spliced away like a name, because the number it
    // stands for has not been chosen. It leaves a marker instead, and the two
    // readings below are taken from the marked text: `text`, with the first
    // answer put in, which is what the sheet works out and prints; and
    // `parts`, which keeps the question where it stood so the arithmetic
    // *around* it survives -- `{?…}*2` is a doubled answer, and dropping the
    // ×2 from the roll while keeping it in the total is the one outcome worse
    // than not supporting it at all.
    const out = src.replace(/\{([^{}]*)\}/g, (whole, inner) => {
      const q = parseQuery(inner);
      if (q) {
        const answers = (q.free ? [{ label: q.label, expr: q.expr }] : q.options).map((o) => {
          try {
            const v = evaluateFormula(o.expr, scope);
            return { ...o, text: typeof v === 'number' ? String(v) : String(v ?? '') };
          } catch (err) {
            error = error || err.message;
            return { ...o, text: '0', error: err.message };
          }
        });
        queries.push({ ...q, answers });
        // The marker is NUL, written as an escape so the source stays plain
        // text: it has to be something a player cannot type, and a marker
        // made of spaces and digits would be found again in "x * 2".
        return `\u0000${queries.length - 1}\u0000`;
      }
      const expr = inner.trim().replace(/^=\s*/, '').trim();
      if (!expr) return whole;
      try {
        const v = evaluateFormula(expr, scope);
        return typeof v === 'number' ? String(v) : String(v ?? '');
      } catch (err) {
        // Just the reason: every caller already shows the text it came from,
        // and "Unknown value X" names the culprit itself.
        error = error || err.message;
        return '';
      }
    });
    if (!queries.length) return { text: out, parts: [out], error, queries };

    const answerOf = (i) => queries[i].answers[0]?.text ?? '0';
    const marks = /\u0000(\d+)\u0000/g;
    const parts = [];
    let last = 0;
    for (const m of out.matchAll(marks)) {
      if (m.index > last) parts.push(out.slice(last, m.index));
      parts.push(queries[Number(m[1])]);
      last = m.index + m[0].length;
    }
    if (last < out.length) parts.push(out.slice(last));
    return { text: out.replace(marks, (m, i) => answerOf(Number(i))), parts, error, queries };
  };

  /**
   * Where a question cannot go, said out loud.
   *
   * A question survives to the roll by keeping the whole expression it was
   * written in, and only the {{…}} and [[…]] properties are carried that
   * way -- the plain columns are read as one number each, which is exactly
   * what a question is not. The Dice field could not take one regardless: a
   * critical multiplies those dice rather than adding them.
   *
   * Saying so beats splicing the first answer in and letting the rest of the
   * question go missing in silence, which is what a column would otherwise do.
   */
  const NO_QUESTION_HERE = 'A question can only be asked in a {{…}} or [[…]] property, '
    + 'which is the one place a roll knows how to carry one.';

  for (const [wi, w] of e.weapons.entries()) {
    // What a formula calls this weapon. Resolved rather than stored so the
    // field on the row keeps whatever the player typed into it, caret and
    // all, while the name a rule has to use is settled here.
    w.handle = handles[wi];
    // Read against the row's own Proficient field, the [Enhanced] veil rule
    // and the Overview's proficiencies. A `false` is -4 to hit, unless the
    // row says the -4 is already written in (`nonproficiencyPenalty: false`,
    // which a row flagged before the sheet applied it starts with; see the
    // `nonproficiency-penalty` correction).
    const pr = weaponProficient(prof, w);
    w.proficient = pr.state;
    w.proficiencyWhy = pr.why;
    w.proficiencySource = pr.source;
    w.nonproficiency = pr.state === false && w.nonproficiencyPenalty !== false ? NONPROFICIENT_ATTACK : 0;
    // The Dice field may reference an inline name or hold a formula:
    //   "12d8"                 literal
    //   "{kinetic.fist}"       a {name = …} defined in prose (may be dice text
    //                          like "4d6", or a number = count of d6)
    //   "{= …}" / "[[…]]"      an inline expression, same rules
    w.diceError = null;
    let diceText = w.dice ?? '';
    const ref = String(diceText).trim().match(/^(?:\{\{|\[\[|\{)\s*=?\s*(.+?)\s*(?:\}\}|\]\]|\})$/);
    if (ref && parseQuery(ref[1])) {
      w.diceError = NO_QUESTION_HERE;
      diceText = '';
    } else if (ref) {
      try {
        const v = evaluateFormula(ref[1], scope);
        // A whole field that is one name: a number means that many d6, the
        // kineticist blast rule. Only here -- a name spliced into the middle
        // of an expression is worth the number it says.
        diceText = typeof v === 'number' ? `${Math.floor(v)}d6` : String(v ?? '');
      } catch (err) {
        w.diceError = err.message;
        diceText = '';
      }
    } else {
      const named = spliceNames(diceText);
      diceText = named.text;
      w.diceError = named.error || (named.queries.length ? NO_QUESTION_HERE : null);
    }
    // The Dice cell is the weapon's Medium damage, as the rulebook lists it;
    // the weapon's Size (blank: made for its wielder, so the character's own
    // size) steps it along the damage-by-size table -- a Huge bastard sword
    // written 1d10 rolls 3d8. A weapon read off a stat block already carries
    // the dice printed for its size, and unarmed dice come from their own
    // table, so neither is stepped. Only a plain dice expression is.
    w.sizeSteps = 0;
    if (!(w.useUnarmedDice && unarmedDiceNow) && w.asWritten === undefined && diceText) {
      const ladder = Object.keys(SIZE_MODIFIERS);
      const own = ladder.includes(w.size) ? w.size : (ladder.includes(c.identity?.size) ? c.identity.size : 'Medium');
      const steps = ladder.indexOf(own) - ladder.indexOf('Medium');
      const parsed = steps ? parseDiceExpr(diceText, null) : null;
      if (parsed && !parsed.error && !parsed.notes?.length && Object.keys(parsed.dice || {}).length) {
        const stepped = stepDiceMap(parsed.dice, steps, 'Medium');
        diceText = diceString(stepped.dice, (parsed.flat || 0) + (stepped.flat || 0));
        w.sizeSteps = steps;
      }
      // The size the weapon is, which a size buff steps on from.
      w.sizeNow = own;
    } else {
      w.sizeNow = null;
    }
    w.diceResolved = w.useUnarmedDice && unarmedDiceNow ? unarmedDiceNow : diceText;
    const base = modeBase(w.attackType);
    // Its own enhancement, or core ABP's weapon attunement where that is
    // higher (enhancement bonuses do not stack).
    w.enhancementNow = Math.max(Number(w.enhancement) || 0, Number(c.abpAttune?.weapons?.[wi]) || 0);
    const attack = (base ?? (Number(w.baseOverride) || 0))
      + w.enhancementNow + (Number(w.miscAttack) || 0) + w.nonproficiency;
    if (w.attackOffset === undefined) {
      w.attackOffset = w.sheetAttack != null ? (Number(w.sheetAttack) || 0) - attack : 0;
    }
    w.forwardedAttack = forwarded(model, `weapon.${wi}.attack`);
    w.attackTotal = attack + w.attackOffset + w.forwardedAttack;

    const abilityPart = w.damageAbility
      ? Math.floor(statMod(c, w.damageAbility, null) * (Number(w.abilityMult) || 1))
      : 0;
    // Misc damage is flat damage that behaves like the weapon's own -- it
    // multiplies on a crit -- and it is often a rule rather than a number
    // ("Int mod + invested essence x2"), so it resolves in the sandbox like
    // every other value a player may write. It used to take a plain number
    // and read a formula as 0, silently.
    const misc = spliceNames(w.miscDamage);
    w.miscDamageNum = 0;
    w.miscDamageError = misc.error || (misc.queries.length ? NO_QUESTION_HERE : null);
    if (String(misc.text).trim()) {
      try {
        w.miscDamageNum = Math.floor(Number(evalFormula(misc.text)) || 0);
      } catch (err) {
        w.miscDamageError = w.miscDamageError || err.message;
      }
    }
    const bonus = abilityPart + w.miscDamageNum + w.enhancementNow;
    w.damageBonus = bonus;
    w.damageTotal = `${w.diceResolved || '—'}${bonus ? fmt(bonus) : ''}`;

    // Inline bonuses written into the special-properties text:
    //   {{…}} adds to hit, [[…]] adds damage — dice, a sandbox formula, a
    //   {name} defined in prose, or a mix ("2d6 + con.mod").
    //
    // Two keywords say when the damage happens and whether it multiplies,
    // which between them cover every rule an ability is written with:
    //
    //   [[6]]        every hit, and added once more on a crit -- the usual
    //                rider (flaming, sneak attack), which the rules do not
    //                multiply
    //   [[6 Crit]]   only on a confirmed crit, and multiplied
    //   [[6 Mult]]   every hit, and multiplied on a crit -- damage that
    //                behaves like the weapon's own, with no "not multiplied"
    //                caveat on it (Deathgrip Gauntlets)
    //
    //   {{4}}        attack and confirmation rolls
    //   {{4 Crit}}   confirmation rolls only
    //
    // Mult means nothing on an attack token: attack rolls are not multiplied.
    //
    // A token may also hold a question -- `[[{?Blood | none, 0 | 1 HP, 2} Mult]]`
    // -- which the sheet reads as its first answer and the copied roll asks at
    // the table. One trap, and it is worth knowing before it bites: leave a
    // space inside the attack braces, `{{ {?…} }}`, because `{{{?…}}}` ends at
    // the first `}}` and the question loses its own closing brace. The damage
    // brackets have no such quarrel with it.
    const special = String(w.special ?? '');
    const parseTokens = (re, damage) => [...special.matchAll(re)].map((m) => {
      const raw = m[1].trim();
      // Names and questions resolve first, so the two keywords are then read
      // off dice and numbers alone. A question labelled "Multiply your blood"
      // is prose; reading Mult out of it would quietly change what the token
      // does on a critical, and the player would have no way to see why.
      const named = spliceNames(raw);
      const crit = /\bcrit\b/i.test(named.text);
      const mult = damage && !crit && /\bmult(iplied)?\b/i.test(named.text);
      const strip = (s) => s.replace(/\b(?:crit|mult(?:iplied)?)\.?\b/gi, ' ');
      const p = parseDiceExpr(strip(named.text), evalFormula);
      // A token holding a question keeps its whole expression, question and
      // all. The number below is what that expression comes to when the first
      // answer is taken -- right for the sheet, and wrong for the roll the
      // moment a different answer is picked -- so the roll subtracts it back
      // out and puts the expression in its place. Without this the arithmetic
      // *around* a question was lost: `{?…}*2` doubled the sheet's total and
      // handed the table an undoubled question.
      const term = named.queries.length
        ? named.parts.map((seg) => (typeof seg === 'string' ? strip(seg) : seg))
        : null;
      // The token still reads as what the player wrote; only the fault, if
      // there is one, comes from the name that would not resolve.
      return {
        text: raw, crit, mult, queries: named.queries, term, ...p, error: named.error || p.error,
      };
    });
    const atkTokens = parseTokens(/\{\{(.+?)\}\}/gs, false);
    const dmgTokens = parseTokens(/\[\[(.+?)\]\]/gs, true);

    const baseDice = parseDiceExpr(w.diceResolved, null);
    // A pool's questions travel with its dice and its flat part, because the
    // roll builder has to put all three into one formula and multiply the
    // right ones on a critical.
    const tok = (list) => list.reduce(
      (acc, t) => {
        const counts = !t.error;
        const termed = counts && t.term;
        return {
          dice: addDice(acc.dice, t.dice),
          flat: acc.flat + (counts ? t.flat : 0),
          // What the terms already stand for. It is inside `dice` and `flat`
          // above, because the sheet's own totals want the first answer put in
          // -- and it comes back out again in the roll, where the answer is
          // not settled and the expression goes instead.
          termDice: termed ? addDice(acc.termDice, t.dice) : acc.termDice,
          termFlat: acc.termFlat + (termed ? t.flat : 0),
          terms: termed ? [...acc.terms, t.term] : acc.terms,
          queries: counts ? [...acc.queries, ...(t.queries || [])] : acc.queries,
        };
      },
      { dice: {}, flat: 0, termDice: {}, termFlat: 0, terms: [], queries: [] },
    );
    // Forwarded damage joins the token pools rather than sitting beside
    // them: a bonus written as a rule elsewhere on the sheet is the same
    // kind of thing as one written in this weapon's own properties, and the
    // crit line has to add both up the same way.
    const fwdDmg = (ch) => forwarded(model, `weapon.${wi}.${ch}`);
    const atk = tok(atkTokens.filter((t) => !t.crit));
    const dmg = tok(dmgTokens.filter((t) => !t.crit && !t.mult));
    dmg.flat += fwdDmg('damage');
    // Damage on every hit that multiplies with the weapon: it joins the
    // normal total like a rider, and the crit multiplier takes it with the
    // base rather than adding it once afterwards.
    const multDmg = tok(dmgTokens.filter((t) => t.mult));
    multDmg.flat += fwdDmg('damage.mult');
    const critAtk = tok(atkTokens.filter((t) => t.crit));
    const critDmg = tok(dmgTokens.filter((t) => t.crit));
    critDmg.flat += fwdDmg('damage.crit');
    // The weapon's own Bonus Crit Damage column joins the crit-only pool,
    // and reads names the same way the tokens do.
    const bcdNamed = spliceNames(w.bonusCritDamage);
    const bcdParsed = parseDiceExpr(bcdNamed.text, evalFormula);
    const bcd = {
      ...bcdParsed,
      error: bcdNamed.error
        || (bcdNamed.queries.length ? NO_QUESTION_HERE : null)
        || bcdParsed.error,
    };
    const critExtra = {
      dice: addDice(critDmg.dice, bcd.error ? {} : bcd.dice),
      flat: critDmg.flat + (bcd.error ? 0 : bcd.flat),
    };

    w.calc = {
      baseAtk: w.attackTotal,
      baseDmgDice: baseDice.dice,
      baseDmgFlat: baseDice.flat + bonus,
      baseAvg: diceAverage(baseDice.dice, baseDice.flat + bonus),
      notes: baseDice.notes,
      atkTokens,
      dmgTokens,
      tokAtk: atk,
      tokDmg: dmg,
      totalAtk: w.attackTotal + atk.flat,
      totalAtkStr: Object.keys(atk.dice).length
        ? `${fmt(w.attackTotal + atk.flat)}+${diceString(atk.dice)}`
        : fmt(w.attackTotal + atk.flat),
      tokMultDmg: multDmg,
      totalDmgDice: addDice(addDice(baseDice.dice, dmg.dice), multDmg.dice),
      totalDmgFlat: baseDice.flat + bonus + dmg.flat + multDmg.flat,
      // The two plain columns report here as well. Only the Dice field had a
      // place of its own to complain in, so a bad formula in Misc dmg or
      // Bonus crit damage used to contribute nothing and say nothing -- and a
      // question refused there would have done the same.
      errors: [
        ...[...atkTokens, ...dmgTokens].filter((t) => t.error).map((t) => `${t.text}: ${t.error}`),
        ...(w.miscDamageError ? [`Misc dmg: ${w.miscDamageError}`] : []),
        ...(bcd.error ? [`Bonus crit damage: ${bcd.error}`] : []),
      ],
    };
    w.calc.totalDmgStr = diceString(w.calc.totalDmgDice, w.calc.totalDmgFlat)
      + (baseDice.notes.length ? ` ${baseDice.notes.join(' ')}` : '');
    w.calc.totalAvg = diceAverage(w.calc.totalDmgDice, w.calc.totalDmgFlat);
    // A weapon whose only extra damage was forwarded here still has parts
    // worth showing, so the breakdown opens for it too.
    w.forwardedDamage = { plain: fwdDmg('damage'), mult: fwdDmg('damage.mult'), crit: fwdDmg('damage.crit') };
    const anyForwarded = Object.values(w.forwardedDamage).some(Boolean) || !!w.forwardedAttack;
    w.calc.hasTokens = atkTokens.length > 0 || dmgTokens.length > 0 || anyForwarded;

    // Criticals. What multiplies and what does not:
    //   - base weapon damage, ability, enhancement and misc: multiplied;
    //   - [[… Mult]] tokens: multiplied, with the base;
    //   - untagged [[…]] tokens: added once, unmultiplied (damage riders);
    //   - [[… Crit]] tokens: crit-only damage, multiplied;
    //   - the Bonus Crit Damage column: crit-only, unmultiplied (burst dice);
    //   - {{… Crit}}: applies to confirmation rolls only.
    const critMultNum = critMultOf(w.critMult);
    const critTagged = critDmg;
    const hasCritTagged = Object.keys(critTagged.dice).length > 0 || critTagged.flat !== 0;
    const hasBcd = !bcd.error && (Object.keys(bcd.dice).length > 0 || bcd.flat !== 0);
    w.calc.critMultNum = critMultNum;
    w.calc.critAtk = critAtk;
    w.calc.critTagged = critTagged;
    w.calc.critExtra = critExtra;
    w.calc.hasCritTokens = atkTokens.some((t) => t.crit) || dmgTokens.some((t) => t.crit)
      || !!w.forwardedDamage.crit;
    w.calc.confirmTotal = w.calc.totalAtk + critAtk.flat;
    w.calc.confirmStr = Object.keys(critAtk.dice).length
      ? `${fmt(w.calc.confirmTotal)}+${diceString(critAtk.dice)}`
      : fmt(w.calc.confirmTotal);
    // Everything that multiplies is gathered first and multiplied once, so
    // the printed string can be read straight down: (base + mult)×N + …
    const multBase = {
      dice: addDice(baseDice.dice, multDmg.dice),
      flat: baseDice.flat + bonus + multDmg.flat,
    };
    w.calc.critAvg = Math.round((
      diceAverage(multBase.dice, multBase.flat) * critMultNum
      + diceAverage(dmg.dice, dmg.flat)
      + diceAverage(critTagged.dice, critTagged.flat) * critMultNum
      + (hasBcd ? diceAverage(bcd.dice, bcd.flat) : 0)
    ) * 10) / 10;
    // Every term, in the order they are worked out, so the string adds up to
    // the average printed beside it. A bare "×2" could not: the multiplier
    // takes the base and nothing else, so a weapon showing "dmg 10 · crit ×2"
    // with an average of 15 gave a reader no way of reaching 15 from what
    // the row said, and read as though the rider had been dropped.
    const hasRiders = Object.keys(dmg.dice).length > 0 || dmg.flat !== 0;
    // Only a term of more than one part needs bracketing to keep × from
    // looking as though it binds to the last bit of it.
    const critTerm = (t) => (/[+-]/.test(String(t).slice(1)) ? `(${t})` : t);
    w.calc.critStr = [
      `${critTerm(diceString(multBase.dice, multBase.flat))}×${critMultNum}`,
      hasRiders ? `+${diceString(dmg.dice, dmg.flat).replace(/^\+/, '')}` : '',
      hasCritTagged ? `+${critTerm(diceString(critTagged.dice, critTagged.flat).replace(/^\+/, ''))}×${critMultNum}` : '',
      hasBcd ? `+${diceString(bcd.dice, bcd.flat).replace(/^\+/, '')}` : '',
    ].filter(Boolean).join('');
  }

  // What each gear bonus comes to, keyed the way its prose source is
  // (`gearBonus:3:0`), on the model rather than the row: it is worked out,
  // not written, and a saved document has no business carrying it.
  //
  // A bonus that is aimed somewhere has already been read as a forwarded
  // bonus (see proseSources), so its amount and any complaint about it are
  // taken from there -- the number shown in the row has to be the number
  // that arrived, or the row lies. One aimed nowhere is worked out here so
  // the row can still show what a formula in it comes to.
  const calc = new Map();
  const byPath = new Map((model.contributions?.entries || []).map((en) => [en.path, en]));
  const bonusErrors = new Map();
  for (const er of model.contributions?.errors || []) {
    if (er.path && !bonusErrors.has(er.path)) bonusErrors.set(er.path, er.error);
  }
  for (const { key, bonusHead } of GEAR_LISTS) {
    (e[key] || []).forEach((g, i) => (g?.bonuses || []).forEach((b, bi) => {
      const path = `${bonusHead}:${i}:${bi}`;
      const raw = b?.value;
      const expr = raw === null || raw === undefined ? '' : String(raw).trim();
      if (!expr) return;
      const entry = byPath.get(path);
      if (entry) {
        calc.set(path, { value: entry.value, error: entry.error || bonusErrors.get(path) || null });
        return;
      }
      if (/[{}]/.test(expr)) {
        calc.set(path, { value: null, error: 'Braces do not belong in an amount: write the formula bare.' });
        return;
      }
      if (/^-?\d+(\.\d+)?$/.test(expr)) {
        calc.set(path, { value: Number(expr), error: null });
        return;
      }
      try {
        calc.set(path, { value: Math.floor(Number(evalFormula(expr)) || 0), error: null });
      } catch (err) {
        calc.set(path, { value: null, error: err.message });
      }
    }));
  }
  model.gearBonusCalc = calc;

  // Cybertech implantation values (number or formula), totalled against the
  // lower of Constitution and Intelligence. Kept on the model rather than the
  // document, as gearBonusCalc is.
  const impCalc = new Map();
  let impTotal = 0;
  (e.cybertech || []).forEach((g, i) => {
    const raw = g?.implantation;
    if (raw === null || raw === undefined || raw === '') return;
    const res = evaluateAmount(raw, scope);
    impCalc.set(i, res);
    impTotal += res.value;
  });
  model.implantationCalc = impCalc;
  const conScore = Number(c.abilities?.con?.workingScore ?? c.abilities?.con?.tempScore ?? c.abilities?.con?.score) || 0;
  const intScore = Number(c.abilities?.int?.workingScore ?? c.abilities?.int?.tempScore ?? c.abilities?.int?.score) || 0;
  model.cybertechImplantation = {
    total: impTotal,
    limit: Math.min(conScore, intScore),
    con: conScore,
    int: intScore,
  };

  // A container is pointed at by id, so one is given the first time a row is
  // made a container; the id stays when the row is renamed or moved.
  for (const x of e.other || []) {
    if (x && x.holds && !x.id) x.id = `box-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  }

  // Carried weight: every section's weights (times a row's quantity, less
  // what a bag of holding or a store holds), coins, and a manual adjustment
  // that reconciles the imported figure. See equipmentWeights.
  const weights = equipmentWeights(e);
  const computed = weights.total;
  if (c.carry.carriedOffset === undefined) {
    c.carry.carriedOffset = (Number(c.carry.carried) || 0) - computed;
  }
  e.totalWeight = computed;
  e.weights = weights;
  c.carry.carried = computed + (Number(c.carry.carriedOffset) || 0);
  const sum = (arr, key) => (arr || []).reduce((t, x) => t + (Number(x?.[key]) || 0) * quantityOf(x), 0);
  e.totalValue = sum(e.gear, 'cost') + sum(e.cybertech, 'cost') + sum(e.augments, 'cost') + sum(e.other, 'cost')
    + (Number(e.armor?.cost) || 0) + sum(e.shields, 'cost') + sum(e.weapons, 'price');
  e.coinValue = coinValue(e.coins);
}

/* ------------------------------------------------------------------ *
 * Gear columns.
 *
 * The workbook's Equipment sheet gave every item three typed bonuses and
 * four freeform columns, and that is what the import carries. Three was
 * never a rule -- it is how wide the spreadsheet happened to be -- so the
 * count is the table's to set: a ring with four properties needs a fourth
 * pair, and a character who never writes in the Other columns should not
 * scroll past four empty ones.
 *
 * How many there are is not stored anywhere. It is the longest row in the
 * list, which makes the data its own answer: no count to keep in step with
 * the rows, nothing to migrate, and a document saved by an older build
 * reports exactly the columns it has.
 * ------------------------------------------------------------------ */

/** An empty cell of each kind, so adding a column adds the right shape. */
const GEAR_COLUMN_BLANK = { bonuses: () => ({ value: null, type: null, target: null }), others: () => null };

/** The floor: a table with no columns at all has nothing to fill in. */
const GEAR_COLUMN_MIN = { bonuses: 1, others: 1 };

/**
 * How many columns of `kind` the list shows -- the longest row in it, never
 * fewer than one. An empty list still offers the workbook's own three and
 * four, because that is the shape the next item added will have.
 */
export function gearColumnCount(rows, kind) {
  const lengths = (rows || []).map((g) => (Array.isArray(g?.[kind]) ? g[kind].length : 0));
  if (!lengths.length) return kind === 'bonuses' ? 3 : 4;
  return Math.max(GEAR_COLUMN_MIN[kind], ...lengths);
}

/** Does any row have something written in the last column of `kind`? */
export function gearColumnInUse(rows, kind) {
  const at = gearColumnCount(rows, kind) - 1;
  return (rows || []).some((g) => {
    const cell = g?.[kind]?.[at];
    if (cell === null || cell === undefined || cell === '') return false;
    // A bonus is three boxes; any one written on is the column being used.
    if (kind === 'bonuses') {
      return (cell.value != null && cell.value !== '') || !!cell.type
        || !!String(cell.target ?? '').trim();
    }
    return true;
  });
}

/**
 * Add or drop a column across every row of a gear list at once.
 *
 * Every row keeps the same shape, because they are columns of one table and
 * a row that was short would read as a row with a blank in it. `delta` is +1
 * or -1; dropping the last column is refused when it would leave the list
 * with none.
 */
export function setGearColumns(model, list, kind, delta) {
  const rows = model.list(list);
  if (!rows || !GEAR_COLUMN_BLANK[kind]) return model;
  const now = gearColumnCount(rows, kind);
  const want = Math.max(GEAR_COLUMN_MIN[kind], now + (delta > 0 ? 1 : -1));
  if (want === now) return model;
  // Narrowing takes the last cell off every row, whatever is written in it.
  if (want < now) markUndo(model, `Removed ${kind === 'bonuses' ? 'a bonus' : 'an Other'} column`);
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    if (!Array.isArray(row[kind])) row[kind] = [];
    while (row[kind].length < want) row[kind].push(GEAR_COLUMN_BLANK[kind]());
    row[kind].length = want;
  }
  model.recompute();
  emit(model, {
    type: 'set', path: `${list}:columns:${kind}`, value: want,
  });
  return model;
}

/** The sheet's unarmed practitioner damage, from V65's exact algorithm. */
export function recomputeUnarmed(model) {
  const t = model.data.training?.combat;
  if (!t?.unarmed) return;
  const u = t.unarmed;
  // The Unorthodox sphere list was once one comma-separated field; it is
  // picks now, two per Unorthodox Unarmed Training feat on the character.
  if (typeof u.otherSpheresText === 'string') {
    u.otherSpheres = u.otherSpheresText.split(',').map((s) => s.trim()).filter(Boolean);
    delete u.otherSpheresText;
  }
  if (!Array.isArray(u.otherSpheres)) u.otherSpheres = [];
  u.unorthodoxFeats = model.featCount(UNORTHODOX_FEAT);
  u.unorthodoxSlots = Math.max(u.unorthodoxFeats * UNORTHODOX_SPHERES_PER_FEAT,
    u.otherSpheres.filter(Boolean).length);
  // Talented Knuckle and the Brawler's Vest are had or not; a document that
  // still carries the sheet's numbers (2 and 4) reads them as had.
  u.talentedKnuckle = !!u.talentedKnuckle;
  u.brawlersVest = !!u.brawlersVest;
  // The Bands of the Asura veil, wherever it is shaped: its invested essence,
  // and the Open Hand talents its odd points give (1 or 2 essence is 4
  // talents, 3 or 4 is 8). Counted per veil, so two shaped copies each count
  // their own odd points.
  const asura = [...(model.data.akashic?.slots || []), ...(model.data.akashic?.kheshig || [])]
    .flatMap((h) => h.veils || [])
    .filter((v) => ASURA_VEIL.test(String(v?.name || '')))
    .map((v) => Number(v.essence) || 0);
  u.asuraEssence = asura.reduce((n, e) => n + e, 0);
  u.asuraTalents = asura.reduce((n, e) => n
    + Math.ceil(Math.max(0, Math.floor(e)) / 2) * ASURA_TALENTS_PER_ODD_ESSENCE, 0);
  delete u.veilEssence;
  // The sheet counts class and bonus talents only, never tradition ones;
  // includeTradition is an explicit player toggle on top of that.
  //
  // Every customized weapon counts here, drawn or stowed -- the third of the
  // three questions the tracks get asked, and the only place that asks it. A
  // die progression is a constant, and the armiger "does not suddenly lose
  // lingering benefits of these talents because they sheathed their knife
  // and drew their sword": the talents are still assigned to the weapon.
  const tally = sphereTally(model, t, {
    includeTradition: !!u.includeTradition, sideKey: 'combat', customizations: 'all',
  });

  const per = {};
  for (const s of UNARMED_SPHERES) per[s] = talentsIn(tally, s);
  per['Open Hand'] += u.asuraTalents;

  let talents = 0;
  if (u.usesBoxing) talents += per.Boxing;
  if (u.usesBrute) talents += per.Brute;
  if (u.usesOpenHand) talents += per['Open Hand'];
  if (u.usesWrestling) talents += per.Wrestling;
  // Named once each, however each was capitalised.
  const others = [...new Map((u.otherSpheres || []).filter((s) => String(s ?? '').trim())
    .map((s) => [String(s).trim().toLowerCase(), s])).values()];
  for (const s of others) talents += talentsIn(tally, s);
  if (u.talentedKnuckle) talents += TALENTED_KNUCKLE_TALENTS;
  if (u.brawlersVest) talents += BRAWLERS_VEST_TALENTS;
  talents += Number(u.extraTalents) || 0;
  // A bonus sent to `unarmed.talents` counts like Extra effective talents. Not
  // stored: the combat side saves its working, and this would save a 0 on
  // every sheet. The badge reads it off the bonuses instead.
  talents += forwarded(model, 'unarmed.talents');

  u.perSphere = per;
  u.effectiveTalents = Math.floor(talents);
  u.practitionerDice = unarmedDice(u.effectiveTalents, {
    stepIncreases: u.stepIncreases,
    sizeIncreases: u.sizeIncreases,
  });
  const anyUnarmedTalent = UNARMED_SPHERES.some((s) => talentsIn(tally, s) > 0)
    || others.some((s) => talentsIn(tally, s) > 0);
  u.improvedUnarmedStrike = anyUnarmedTalent;

  // How many talents are *associated with unarmed strikes*, which is a
  // different question from how many the practitioner table counts: the four
  // unarmed spheres and whatever Unorthodox Unarmed Training added to them,
  // and none of the virtual talents an item or feat grants "for determining
  // unarmed damage" -- those buy dice on that table, they are not talents a
  // class progression's threshold is counting. `extraAssoc` is the way to say
  // otherwise for a table that reads the clause the other way.
  u.assocTalents = Math.floor(
    UNARMED_SPHERES.reduce((n, s) => n + (per[s] || 0), 0)
    + others.reduce((n, s) => n + talentsIn(tally, s), 0)
    + (Number(u.native?.extraAssoc) || 0),
  );

  recomputeNativeUnarmed(model, u);

  // The dice everything else reads -- the weapon rows' 🥊, the formula
  // sandbox's `unarmed.dice`. A class progression replaces the practitioner
  // table rather than adding to it, which is what "instead of" means on every
  // class that prints one; where the progression cannot produce a die (no
  // rungs reached yet, a bad formula) the table is still there to fall back
  // on, so turning the toggle on can never leave a weapon with nothing.
  u.source = u.nativeProgression && u.nativeDice ? 'native' : 'practitioner';
  u.dice = u.source === 'native' ? u.nativeDice : u.practitionerDice;
}

/**
 * A class's own unarmed damage: the rung its table has reached, plus the
 * extra size increase the class grants for having unarmed talents at all.
 *
 * The ladder is the class's printed table and the formula is the escape
 * hatch for a table that is not a table -- one that scales off two classes,
 * or off something the rungs cannot say. The formula wins when it is filled
 * in, because a player who wrote one meant it.
 */
function recomputeNativeUnarmed(model, u) {
  if (!u.native || typeof u.native !== 'object') u.native = {};
  const n = u.native;
  if (!Array.isArray(n.ladder)) n.ladder = [];
  n.className = String(n.className ?? '');
  n.formula = String(n.formula ?? '');
  // Blank means "the usual", not zero: a threshold of 0 would grant the extra
  // size to a character with no talents at all, which is not what an empty
  // field is asking for. Both are the class's to name, so both are fields.
  const orDefault = (v, fallback) => (v === undefined || v === null || v === '' ? fallback : Number(v) || 0);
  n.threshold = orDefault(n.threshold, UNARMED_NATIVE_THRESHOLD);
  n.bonusSizes = orDefault(n.bonusSizes, 1);

  // The progression counts the class's own levels, for the same reason the
  // Planner's rule groups do: "at 4th level" on a class table is a statement
  // about that class, and a gestalt build's other side does not advance it.
  // No class named falls back to the character's level, which is right for a
  // single-classed sheet and visible as a hint on the panel for one that is not.
  n.classLevel = n.className
    ? model.classLevelCount(n.className)
    : (Number(model.data.identity?.level) || 0);

  n.error = null;
  n.rung = null;
  let base = null;
  if (n.formula.trim()) {
    try {
      const v = evaluateFormula(n.formula.replace(/^\s*\{=?\s*|\s*\}\s*$/g, ''), model.scope());
      base = String(v ?? '').trim() || null;
      if (!base) n.error = 'The formula produced nothing.';
    } catch (err) {
      n.error = err.message;
    }
  } else {
    // Which rung, not just its dice: the panel shows the reading it made, so
    // the level a die came from is the model's answer rather than the view's.
    const rung = ladderRung(n.ladder, n.classLevel);
    n.rung = rung ? rung.from : null;
    base = rung ? rung.dice : null;
  }
  n.baseDice = base;

  // "One size larger with 3+ unarmed talents", a size increase like any
  // other (`raiseDice`). Counted whether or not the ladder is what produced
  // the base, so a formula gets it too.
  n.qualifies = u.assocTalents >= (Number(n.threshold) || 0);
  n.sizeBonus = n.qualifies ? (Number(n.bonusSizes) || 0) : 0;

  const sizeIncreases = (Number(u.sizeIncreases) || 0) + n.sizeBonus;
  const stepIncreases = Number(u.stepIncreases) || 0;
  if (!base) {
    u.nativeDice = null;
  } else if (!sizeIncreases && !stepIncreases) {
    // No increase to apply, so a die the chain does not list is still fine --
    // a class may print dice the practitioner chain never mentions.
    u.nativeDice = base;
  } else {
    u.nativeDice = raiseDice(base, { sizeIncreases, stepIncreases });
    if (!u.nativeDice) {
      n.error = n.error || `${base} is not on the die chain, so it cannot be stepped up.`;
      u.nativeDice = base;
    }
  }
}
