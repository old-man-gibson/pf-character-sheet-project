import { evaluateFormula } from '../formula.js';
import { hasTokens, parseQuery, plainTokens } from '../inline.js';
import { DICE_TEXT, addDice, diceString, minusSign, spliceDiceNames, threatText } from '../rules.js';
import { d20, weaponRollSpec, queryText, shiftD20 as shiftAttack } from '../roll20.js';
import { sessionShortcuts, sessionState } from './session.js';
import { effectiveAction, linkedFeature } from './action-features.js';
import { unfold, routineBranches } from './session-chains.js';
import { hasBlockModel, evaluateActionBlocks } from './action-blocks.js';

/** Split on commas that are not inside parentheses, so "max(0, 4 - x)" stays whole. */
function splitTopLevel(text) {
  const parts = [];
  let depth = 0, start = 0;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '(') depth++;
    else if (text[i] === ')') depth = Math.max(0, depth - 1);
    else if (text[i] === ',' && !depth) { parts.push(text.slice(start, i)); start = i + 1; }
  }
  parts.push(text.slice(start));
  return parts;
}

/** "2d6 + 1d8 - 3" (already expanded) as a dice map and the flat part its formula leaves. */
function parseDamage(expanded, number) {
  expanded = minusSign(expanded).replace(/\s+/g, '');
  const dice = {};
  const scalar = expanded.replace(/(\d*)d(\d+)/gi, (match, n, sides, offset) => {
    const before = expanded.slice(0, offset), after = expanded.slice(offset + match.length);
    if ((before && !/[+-]$/.test(before)) || (after && !/^[+-]/.test(after))) throw new Error('Add dice with + or −; put calculated dice counts in braces');
    const count = Number(n || 1), die = Number(sides);
    if (die < 2 || !Number.isSafeInteger(die) || !Number.isSafeInteger(count)) throw new Error('Invalid dice');
    const signs = before.match(/[+-]+$/)?.[0] || '';
    dice[die] = (dice[die] || 0) + ((signs.match(/-/g) || []).length % 2 ? -count : count);
    return '0';
  });
  return { dice, flat: Math.floor(number(scalar)) };
}

/** Every count in a dice map multiplied, for critical hits and signed terms. */
function scaleDice(dice, times) {
  const out = {};
  for (const [size, count] of Object.entries(dice || {})) {
    if (count * times) out[size] = count * times;
  }
  return out;
}

/** Join signed terms onto a base dice or d20 formula. */
function joinTerms(base, terms) {
  let out = base;
  for (const raw of terms) {
    const t = String(raw ?? '').trim();
    if (!t || t === '0') continue;
    if (out === '0') out = t.startsWith('+') ? t.slice(1) : t;
    else out += t.startsWith('+') || t.startsWith('-') ? t : `+${t}`;
  }
  return out;
}

/** Deduplicate Roll20 questions by label, preserving order. */
function uniqueQueries(list) {
  const seen = new Set();
  const out = [];
  for (const q of list || []) {
    if (!q || seen.has(q.label)) continue;
    seen.add(q.label);
    out.push(q);
  }
  return out;
}

/** Resolve user rolls without executing dice or allowing chat commands. */
export function sessionRolls(model, card, answers = null) {
  card = effectiveAction(model, card);
  if (hasBlockModel(card)) return evaluateActionBlocks(model, card, answers);
  const source = card.source ? sessionShortcuts(model).find(s => s.key === card.source) : null;
  // "Highest bonus only" is a flurry's rule: no attacks at a reduced base
  // attack bonus, so a full-round card starts from the single attack too.
  // A routine's step can ask for one attack or the iteratives whatever the
  // card's own action is ("one", "full").
  const topOnly = card.attackSet === 'top';
  const single = card.attackSet === 'one' || topOnly || (card.attackSet !== 'full' && card.type !== 'full');
  const inherited = source?.kind === 'attack'
    ? weaponRollSpec(model.data, source.index, model.conditionState, answers, single) : null;
  const scope = model.scope();
  const adjusted = model.conditionState?.adjusted;
  if (adjusted) scope.attack = { ...scope.attack, melee: adjusted.melee, ranged: adjusted.ranged, cmb: adjusted.cmb };
  const value = text => evaluateFormula(String(text).replace(/^\s*=\s*/, ''), scope);
  const number = text => {
    const v = value(text);
    const n = Number(v);
    if (!Number.isFinite(n)) {
      if (typeof v === 'string' && v.trim()) throw new Error(`${String(text).trim()} is text (“${v}”), not a number${DICE_TEXT.test(v) ? '; dice values go in Damage roll or Extra damage' : ''}`);
      throw new Error('Formula must produce a finite number');
    }
    return n;
  };
  // A braced value that is itself dice ("4d6" from kinetic.fist.simple) is
  // spliced in as written; anything else must be a number.
  const expand = text => String(text).replace(/\{([^{}]+)\}/g, (_, expr) => {
    const v = value(expr);
    return typeof v === 'string' && DICE_TEXT.test(v) ? v.trim() : String(number(expr));
  });
  // The same for a bare name in a damage expression -- "2d6 + kinetic.fist.simple"
  // -- so a dice value needs no braces there. Names that are numbers, unknown
  // or functions are left for the formula to handle.
  const expandDice = text => spliceDiceNames(expand(text), value);

  const queries = [...(inherited?.queries || [])];

  /**
   * Pull `{?Label | Option, expr | ...}` Roll20 questions out of an expression
   * so the base formula evaluates cleanly and each question travels onto the
   * Roll20 lines (or resolves when answered).
   */
  const extractQueries = (src, { allowDice = false } = {}) => {
    const text = minusSign(String(src ?? ''));
    const terms = [];
    const base = text.replace(/\{([^{}]+)\}/g, (whole, inner, offset) => {
      const q = parseQuery(inner, whole);
      if (!q) return whole;
      const before = text.slice(0, offset).replace(/\s+$/, '');
      const after = text.slice(offset + whole.length).replace(/^\s+/, '');
      if ((before && !/[+-]$/.test(before)) || (after && !/^[+-]/.test(after))) {
        throw new Error('Add roll questions with + or −');
      }
      const signs = before.match(/[+-]+$/)?.[0] || '';
      const sign = (signs.match(/-/g) || []).length % 2 ? -1 : 1;
      const rawAnswers = q.free ? [{ label: q.label, expr: q.expr }] : q.options;
      const resolved = rawAnswers.map((o) => {
        if (allowDice) {
          try {
            const v = value(o.expr);
            if (typeof v === 'string' && DICE_TEXT.test(v)) return { ...o, text: v.trim() };
            if (Number.isFinite(Number(v))) return { ...o, text: String(Math.floor(Number(v))) };
          } catch {
            // Fall through to dice parsing for answers like "2d6" or "2d6 + str.mod".
          }
          const { dice, flat } = parseDamage(spliceDiceNames(o.expr, value), number);
          return { ...o, text: diceString(dice, flat) };
        }
        return { ...o, text: String(Math.round(number(o.expr))) };
      });
      const entry = { ...q, answers: resolved };
      queries.push(entry);
      terms.push({ query: entry, sign });
      return '0';
    });
    return { base, terms };
  };

  /** Turn extracted numeric query terms into a flat delta + remaining Roll20 terms. */
  const resolveNumericTerms = (terms, useFirst = false) => {
    let flat = 0;
    const rollTerms = [];
    for (const { query, sign } of terms) {
      const picked = useFirst ? (query.answers[0]?.text ?? '0') : answers?.[query.label];
      if (picked !== undefined && picked !== null) {
        const n = Number(picked);
        if (Number.isFinite(n)) flat += Math.round(n) * sign;
        else rollTerms.push(sign < 0 ? `-(${picked})` : String(picked));
      } else {
        const qt = queryText(query);
        rollTerms.push(sign < 0 ? `-(${qt})` : qt);
      }
    }
    return { flat, rollTerms };
  };

  /** Turn extracted damage query terms into dice/flat deltas + remaining Roll20 terms. */
  const resolveDamageTerms = (terms, mult = 1, useFirst = false) => {
    let dice = {};
    let flat = 0;
    const rollTerms = [];
    for (const { query, sign } of terms) {
      const picked = useFirst ? (query.answers[0]?.text ?? '0') : answers?.[query.label];
      if (picked !== undefined && picked !== null) {
        const s = String(picked).trim();
        if (!s || s === '0') continue;
        try {
          const parsed = parseDamage(spliceDiceNames(s, value), number);
          dice = addDice(dice, scaleDice(parsed.dice, sign * mult));
          flat += parsed.flat * sign * mult;
        } catch {
          rollTerms.push(mult > 1 ? `${sign < 0 ? '-' : ''}(${s})*${mult}` : (sign < 0 ? `-(${s})` : s));
        }
      } else {
        const qt = queryText(query);
        rollTerms.push(mult > 1 ? `${sign < 0 ? '-' : ''}(${qt})*${mult}` : (sign < 0 ? `-(${qt})` : qt));
      }
    }
    return { dice, flat, rollTerms };
  };

  let rolls = (inherited?.rolls || []).map(r => ({ ...r })), errors = [];
  const attack = String(card.attackFormula ?? '').trim();
  const damage = String(card.damageFormula ?? '').trim();
  const rawCritRange = String(card.critRange ?? '').trim();
  const rawCritMult = String(card.critMult ?? '').trim();
  let customCritRange = null;
  let customCritMult = null;
  if (rawCritRange) {
    try {
      const m = rawCritRange.match(/^(\d+)\s*[-–]\s*20$/);
      const n = m ? Number(m[1]) : Math.floor(number(expand(rawCritRange)));
      if (!Number.isInteger(n) || n < 2 || n > 20) throw new Error('Enter a threat range from 2 to 20');
      customCritRange = n;
    } catch (e) { errors.push(`Crit range: ${e.message}`); }
  }
  if (rawCritMult) {
    try {
      const stripped = rawCritMult.replace(/^[x×]\s*/i, '');
      const n = Math.floor(number(expand(stripped)));
      if (!Number.isInteger(n) || n < 2 || n > 10) throw new Error('Enter a multiplier from x2 to x10');
      customCritMult = n;
    } catch (e) { errors.push(`Crit multiplier: ${e.message}`); }
  }
  const hasCustomCrit = customCritRange !== null || customCritMult !== null;
  const critRange = customCritRange ?? 20;
  const critMult = customCritMult ?? 2;

  if (attack || damage) rolls = rolls.filter(r => !r.label.startsWith('Crit'));

  let customAttackBonus = null;
  let customAttackTerms = [];
  let displayAttackShift = 0;
  if (attack) {
    rolls = rolls.filter(r => !r.label.startsWith('Attack'));
    try {
      const { base, terms } = extractQueries(attack, { allowDice: false });
      const baseBonus = Math.round(number(expand(base)));
      const { flat, rollTerms } = resolveNumericTerms(terms, false);
      const first = resolveNumericTerms(terms, true);
      customAttackBonus = baseBonus + flat;
      customAttackTerms = rollTerms;
      displayAttackShift = first.flat - flat;
      rolls.unshift({
        label: 'Attack',
        formula: d20(customAttackBonus, { critRange: hasCustomCrit ? critRange : 20, terms: rollTerms }),
      });
    } catch (e) { errors.push(`Attack: ${e.message}`); }
  } else if (customCritRange !== null) {
    // Updating only the threat range on a linked weapon adjusts cs>N on its attacks and confirm.
    const cs = customCritRange < 20 ? `cs>${customCritRange}` : '';
    rolls = rolls.map(r => (r.label.startsWith('Attack') || r.label === 'Crit confirm'
      ? { ...r, formula: r.formula.replace(/^1d20(?:cs>\d+)?/, `1d20${cs}`) } : r));
  }

  let baseDmgParsed = null;
  let baseDmgTerms = [];
  let displayDamage = '';
  if (damage) {
    rolls = rolls.filter(r => r.label !== 'Damage');
    try {
      const { base, terms } = extractQueries(damage, { allowDice: true });
      const parsed = parseDamage(expandDice(base), number);
      baseDmgParsed = parsed;
      baseDmgTerms = terms;
      const resolved = resolveDamageTerms(terms, 1, false);
      const totalDice = addDice(parsed.dice, resolved.dice);
      const totalFlat = parsed.flat + resolved.flat;
      rolls.push({ label: 'Damage', formula: joinTerms(diceString(totalDice, totalFlat), resolved.rollTerms) });
      const first = resolveDamageTerms(terms, 1, true);
      displayDamage = diceString(addDice(parsed.dice, first.dice), parsed.flat + first.flat);
    } catch (e) { errors.push(`Damage: ${e.message}`); }
  }

  // Custom critical rolls when Crit range or Crit multiplier is set on a custom/overridden action.
  if ((attack || damage) && hasCustomCrit) {
    const firstAtk = rolls.find(r => r.label.startsWith('Attack'));
    if (firstAtk) rolls.push({ label: 'Crit confirm', formula: firstAtk.formula });
    if (baseDmgParsed) {
      const resolved = resolveDamageTerms(baseDmgTerms, critMult, false);
      const cDice = addDice(scaleDice(baseDmgParsed.dice, critMult), resolved.dice);
      const cFlat = baseDmgParsed.flat * critMult + resolved.flat;
      rolls.push({ label: `Crit damage (x${critMult})`, formula: joinTerms(diceString(cDice, cFlat), resolved.rollTerms) });
    } else if (rolls.some(r => r.label === 'Damage')) {
      const dmg = rolls.find(r => r.label === 'Damage');
      if (dmg && !/[?\[\]]/.test(dmg.formula)) {
        try {
          const parsed = parseDamage(dmg.formula, number);
          rolls.push({ label: `Crit damage (x${critMult})`, formula: diceString(scaleDice(parsed.dice, critMult), parsed.flat * critMult) });
        } catch {
          // Leave unmultipliable inherited damage without a synthetic crit damage row.
        }
      }
    }
  }

  // The multi-attack fields work on whatever the card has by now -- the linked
  // weapon's rolls or the custom ones -- so a flurry, Haste or a veil's extra
  // arms never mean retyping the weapon. Extra damage is a rider: it joins the
  // Damage line, and the crit line once, unmultiplied -- the same rule the
  // weapon's own riders follow, so "crit minus damage" stays the weapon's crit.
  if (!displayDamage) displayDamage = rolls.find(r => r.label === 'Damage')?.formula || '';
  const extraDamage = String(card.extraDamage ?? '').trim();
  if (extraDamage) {
    try {
      const { base, terms } = extractQueries(extraDamage, { allowDice: true });
      const parsed = parseDamage(expandDice(base), number);
      const resolved = resolveDamageTerms(terms, 1, false);
      const piece = joinTerms(diceString(addDice(parsed.dice, resolved.dice), parsed.flat + resolved.flat), resolved.rollTerms);
      const first = resolveDamageTerms(terms, 1, true);
      const firstPiece = diceString(addDice(parsed.dice, first.dice), parsed.flat + first.flat);
      const target = rolls.find(r => r.label === 'Damage');
      if (!target) {
        rolls.push({ label: 'Damage', formula: piece });
        displayDamage = firstPiece;
      } else {
        if (piece !== '0') {
          for (const r of rolls) {
            if (r.label === 'Damage' || r.label.startsWith('Crit damage')) r.formula = joinTerms(r.formula, [piece]);
          }
        }
        if (displayDamage && firstPiece !== '0') displayDamage = joinTerms(displayDamage, [firstPiece]);
      }
    } catch (e) { errors.push(`Extra damage: ${e.message}`); }
  }
  const modifier = String(card.attackModifier ?? '').trim();
  if (modifier) {
    try {
      const { base, terms } = extractQueries(modifier, { allowDice: false });
      const baseBy = Math.round(number(expand(base)));
      const { flat, rollTerms } = resolveNumericTerms(terms, false);
      const first = resolveNumericTerms(terms, true);
      const by = baseBy + flat;
      displayAttackShift += first.flat - flat;
      rolls = rolls.map(r => (r.label.startsWith('Attack') || r.label === 'Crit confirm'
        ? { ...r, formula: joinTerms(shiftAttack(r.formula, by), rollTerms) } : r));
    } catch (e) { errors.push(`Attack modifier: ${e.message}`); }
  }
  // "3", or groups with their own penalty, "1 @ -2, 2 @ -6": each group is a
  // count and an optional modifier, so off hands, grown arms and a flurry's
  // extra strikes can share one card. Extras follow the highest attack and
  // land after the weapon's own iteratives.
  const extra = String(card.extraAttacks ?? '').trim();
  if (extra) {
    try {
      const first = rolls.findIndex(r => r.label.startsWith('Attack'));
      if (first < 0) throw new Error('Nothing to repeat yet. Link a weapon from the picker, or fill in Attack bonus or formula (e.g. attack.melee)');
      const copies = [];
      for (const group of splitTopLevel(expand(extra))) {
        if (!group.trim()) continue;
        const [countText, modText = '0', ...more] = group.split('@');
        if (more.length) throw new Error('Write each group as a count, or count @ modifier');
        const n = Math.floor(number(countText));
        if (n < 0 || n > 20) throw new Error('Each count must be between 0 and 20');
        const by = Math.round(number(modText));
        for (let k = 0; k < n; k++) copies.push({ ...rolls[first], formula: shiftAttack(rolls[first].formula, by) });
      }
      if (copies.length > 20) throw new Error('At most 20 extra attacks');
      const last = rolls.length - 1 - [...rolls].reverse().findIndex(r => r.label.startsWith('Attack'));
      rolls.splice(last + 1, 0, ...copies);
    } catch (e) { errors.push(`Extra attacks: ${e.message}`); }
  }
  const attacks = rolls.filter(r => r.label.startsWith('Attack'));
  attacks.forEach((r, i) => { r.label = attacks.length > 1 ? `Attack ${i + 1}` : 'Attack'; });

  const plain = text => {
    const s = String(text ?? '');
    if (!s.trim()) return '';
    return (hasTokens(s) ? plainTokens(model.renderProse(s)) : s).trim();
  };
  const weaponDamageType = source?.kind === 'attack' ? (model.data.equipment?.weapons?.[source.index]?.damageType || '') : '';
  const damageType = String(card.damageType || weaponDamageType || '').trim();
  const range = card.range || source?.range || '';
  const targets = card.targets || source?.targets || '';
  const save = card.save || source?.save || '';
  const duration = card.duration || source?.duration || '';
  const note = card.note || (!linkedFeature(model, card) ? (source?.note || '') : '');

  const notes = (inherited?.notes || []).filter(n => (!attack && !hasCustomCrit || n.label !== 'Threat') && (!card.damageType || n.label !== 'Damage type'));
  if (hasCustomCrit && (critRange < 20 || critMult !== 2)) {
    notes.push({ label: 'Threat', text: threatText(critRange, critMult) });
  }
  if (card.damageType && plain(card.damageType)) {
    notes.push({ label: 'Damage type', text: plain(card.damageType) });
  }
  for (const [label, raw] of [['Save', save], ['Range', range], ['Targets', targets], ['Duration', duration], ['Notes', note]]) {
    const resolved = plain(raw);
    if (resolved) notes.push({ label, text: resolved });
  }

  const allQueries = uniqueQueries(queries);
  const spec = {
    name: `${model.data.identity.name}: ${plain(card.title || source?.title || 'Action')}`,
    rolls,
    notes,
    queries: allQueries,
  };

  // For the card face summary, display the first answer of any query so the
  // card stays readable (exact same rule as weapon rows on Equipment).
  const bonusOf = r => {
    const stripped = r.formula.replace(/^1d20(?:cs>\d+)?/, '').replace(/[+-]\(?(\?\{[^}]*\})\)?(\*\d+)?/g, '');
    const m = stripped.match(/^([+-]\d+)(.*)$/);
    if (!m) {
      const n = displayAttackShift;
      return `${n >= 0 ? '+' : ''}${n}${stripped}`;
    }
    const total = (Number(m[1]) || 0) + displayAttackShift;
    return `${total >= 0 ? '+' : ''}${total}${m[2]}`;
  };
  const bonuses = attacks.map(bonusOf);
  const attackText = bonuses.join(' / ');
  // The closed card reads "16 attacks · +40 ×9 · +38 ×2 · +35 · +30 · +25":
  // equal bonuses gathered, highest first, with how many there are of each.
  const counts = new Map();
  bonuses.forEach(b => counts.set(b, (counts.get(b) || 0) + 1));
  const lead = b => Number(b.match(/^[+-]\d+/)?.[0]) || 0;
  const grouped = [...counts].sort((a, b) => lead(b[0]) - lead(a[0])).map(([b, n]) => (n > 1 ? `${b} ×${n}` : b)).join(' · ');
  const attackSummary = attacks.length > 1 ? `${attacks.length} attacks · ${grouped}` : attackText;
  const damageText = displayDamage || rolls.find(r => r.label === 'Damage')?.formula || '';
  const critRow = rolls.find(r => r.label.startsWith('Crit damage'));
  const critText = hasCustomCrit
    ? threatText(critRange, critMult)
    : (critRow ? (notes.find(n => n.label === 'Threat')?.text || critRow.label.match(/\((x\d+)\)/)?.[1] || '') : '');

  return {
    spec, errors, attack: attackText, attackSummary, attackCount: attacks.length,
    damage: damageText, damageType, critText, hasPost: !!(spec.rolls.length || spec.notes.length),
    range, targets, save, duration,
  };
}

export function sessionRollSpec(model, ref, answers = null) {
  const s = String(ref);
  const at = s.indexOf(':');
  const index = at < 0 ? s : s.slice(0, at);
  const part = at < 0 ? 'all' : s.slice(at + 1);
  const card = sessionState(model).cards[Number(index)];
  if (!card) return null;
  return part === 'routine' ? routineRollSpec(model, card) : cardRollSpec(model, card, part, answers);
}

/**
 * A routine's copy: a message per card its Use runs, then one card of buttons
 * for the branches. Any `?{…}` a weapon asks stays in its roll for Roll20 to
 * ask, since each step's questions are its own.
 */
function routineRollSpec(model, card) {
  card = effectiveAction(model, card);
  const run = unfold(model, card);
  if (run.error) return null;
  const parts = run.parts.map(part => cardRollSpec(model, part, 'all', null));
  if (parts.some(p => p === undefined)) return null;
  const branches = routineBranches(model, card).map(row => ({ label: row.label,
    buttons: row.buttons.map(b => ({ label: b.label, spec: cardRollSpec(model, b.card, 'all', null) })).filter(b => b.spec) }));
  return { name: `${model.data.identity.name}: ${card.title || 'Routine'}`, rolls: [], notes: [], queries: [],
    parts: parts.filter(Boolean), branches };
}

// Pair multi-attack lines with per-attack damage on one Roll20 spec.
function pairAllRolls(spec) {
  const attacks = spec.rolls.filter(r => r.label.startsWith('Attack'));
  const damage = spec.rolls.find(r => r.label === 'Damage');
  if (attacks.length > 1 && damage) {
    const rest = spec.rolls.filter(r => !r.label.startsWith('Attack') && r.label !== 'Damage');
    spec.rolls = [...attacks.flatMap((a, i) => [a, { label: `Damage ${i + 1}`, formula: damage.formula }]), ...rest];
  }
}

// One card's rolls (or notes-only post when copying 'all'), or the part asked
// for; null when it has nothing to copy, undefined when a formula is broken.
function cardRollSpec(model, card, part, answers) {
  const result = sessionRolls(model, card, answers);
  if (result.errors.length) return undefined;
  const spec = result.spec;
  if (spec.parts) {
    if (part.startsWith('block:')) {
      const bi = Number(part.slice(6));
      const one = spec.parts[bi];
      if (!one) return null;
      pairAllRolls(one);
      one.queries = one.queries.filter(q => one.rolls.some(r => r.formula.includes(queryText(q))));
      return (one.rolls.length || one.notes.length) ? one : null;
    }
    if (part === 'attack') {
      const parts = spec.parts.map(p => ({ ...p, rolls: p.rolls.filter(r => r.label.startsWith('Attack')) })).filter(p => p.rolls.length);
      return parts.length ? { ...spec, parts } : null;
    }
    if (part === 'damage') {
      const parts = spec.parts.map(p => ({ ...p, rolls: p.rolls.filter(r => r.label === 'Damage') })).filter(p => p.rolls.length);
      return parts.length ? { ...spec, parts } : null;
    }
    spec.parts.forEach(pairAllRolls);
    return spec.parts.some(p => p.rolls.length || p.notes.length) ? spec : null;
  }
  if (part === 'attack') spec.rolls = spec.rolls.filter(r => r.label.startsWith('Attack'));
  if (part === 'damage') spec.rolls = spec.rolls.filter(r => r.label === 'Damage');
  if (part === 'all') pairAllRolls(spec);
  spec.queries = spec.queries.filter(q => spec.rolls.some(r => r.formula.includes(queryText(q))));
  if (part === 'attack' || part === 'damage') return spec.rolls.length ? spec : null;
  return (spec.rolls.length || spec.notes.length) ? spec : null;
}
