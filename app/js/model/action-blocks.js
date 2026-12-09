/**
 * model/action-blocks.js -- composable action blocks and toggles/modifiers
 * for the redesigned Actions builder (in-app forked preview).
 *
 * Stored optionally on a session card (`card.blocks`, `card.modifiers`) so
 * classic cards continue to work untouched and can be viewed or upgraded on
 * demand without losing data.
 */
import { evaluateFormula } from '../formula.js';
import { hasTokens, plainTokens } from '../inline.js';
import { DICE_TEXT, addDice, diceString, minusSign, spliceDiceNames, threatText } from '../rules.js';
import { d20, weaponRollSpec, queryText, shiftD20 as shiftAttack } from '../roll20.js';
import { sessionShortcuts } from './session.js';
import { effectiveAction, linkedFeature } from './action-features.js';
import { buffNamed } from './trackers.js';

export const BLOCK_KINDS = [
  ['attack', 'Attack & damage'],
  ['save', 'Save / check'],
  ['effect', 'Cost & effect'],
  ['details', 'Details & notes'],
];

export const ATTACK_BASES = [
  ['custom', 'Custom formula'],
  ['weapon', 'Linked weapon'],
  ['melee', 'Melee attack (attack.melee)'],
  ['ranged', 'Ranged attack (attack.ranged)'],
  ['cmb', 'Combat maneuver (attack.cmb)'],
];

export const SAVE_TYPES = [['', 'None'], ['Fortitude', 'Fortitude'], ['Reflex', 'Reflex'], ['Will', 'Will'], ['Custom', 'Custom']];
export const SAVE_EFFECTS = [['', '—'], ['half', 'half'], ['negates', 'negates'], ['partial', 'partial'], ['none', 'none']];
export const MOD_MODES = [['toggle', 'Card toggle'], ['choice', 'Pick-one choice'], ['query', 'Roll20 prompt']];

export const ACTION_PRESETS = [
  ['blast', 'Custom attack / blast'],
  ['weapon', 'From weapon'],
  ['spell', 'Save / spell / utility'],
  ['full', 'Full-attack routine'],
  ['buff', 'Buff / resource'],
  ['blank', 'Blank action'],
];

const uid = () => crypto.randomUUID();

export const hasBlockModel = (card) => Array.isArray(card?.blocks) || Array.isArray(card?.modifiers);

export const blankAttackBlock = (extra = {}) => ({
  id: uid(), kind: 'attack', label: '', base: 'ranged', source: '',
  attackFormula: '', damageFormula: '', damageType: '',
  critRange: '20', critMult: 'x2', attackSet: '', extraAttacks: '',
  attackModifier: '', riders: [], ...extra,
});

export const blankSaveBlock = (extra = {}) => ({
  id: uid(), kind: 'save', saveType: 'Reflex', customSave: '',
  dcFormula: '10 + floor(level / 2) + con.mod', effect: 'half', sr: '',
  checkLabel: '', checkFormula: '', ...extra,
});

export const blankEffectBlock = (extra = {}) => ({
  id: uid(), kind: 'effect', costs: [], gains: [], heal: '', tempHp: '', buffs: [], ...extra,
});

export const blankDetailsBlock = (extra = {}) => ({
  id: uid(), kind: 'details', range: '', targets: '', duration: '', note: '', postNotes: true, ...extra,
});

export const blankModifier = (extra = {}) => ({
  id: uid(), label: 'New modifier', mode: 'toggle', on: false, selected: 0,
  attack: '', damage: '', extraDamage: '', extraAttacks: '',
  costDelta: '', dcDelta: '', range: '', save: '', note: '',
  options: [
    { label: 'None', attack: '0', damage: '0', extraDamage: '', costDelta: '0', dcDelta: '0', range: '', save: '', note: '' },
    { label: 'Option 1', attack: '0', damage: '0', extraDamage: '', costDelta: '0', dcDelta: '0', range: '', save: '', note: '' },
  ],
  ...extra,
});

/** Preset modifiers for quick one-click setup in the builder. */
export const MODIFIER_PRESETS = {
  powerAttack: () => blankModifier({
    label: 'Power Attack', mode: 'toggle',
    attack: '-(1 + floor(bab / 4))', damage: '2 * (1 + floor(bab / 4))',
  }),
  pointBlank: () => blankModifier({
    label: 'Point-Blank Shot', mode: 'toggle',
    attack: '1', damage: '1',
  }),
  flanking: () => blankModifier({
    label: 'Flanking', mode: 'toggle',
    attack: '2',
  }),
  sneak: () => blankModifier({
    label: 'Sneak Attack', mode: 'toggle',
    extraDamage: '2d6',
  }),
  extendedRange: () => blankModifier({
    label: 'Extended Range', mode: 'toggle',
    range: '120 ft.', costDelta: '1',
  }),
  gatherPower: () => blankModifier({
    label: 'Gather Power', mode: 'choice', selected: 0,
    options: [
      { label: 'None', attack: '0', damage: '0', extraDamage: '', costDelta: '0', dcDelta: '0', range: '', save: '', note: '' },
      { label: 'Move (-1)', attack: '0', damage: '0', extraDamage: '', costDelta: '-1', dcDelta: '0', range: '', save: '', note: '' },
      { label: 'Full (-2)', attack: '0', damage: '0', extraDamage: '', costDelta: '-2', dcDelta: '0', range: '', save: '', note: '' },
    ],
  }),
};

/** Create a new card pre-populated from a preset. */
export function createPresetAction(preset, type, model) {
  const id = uid();
  const weapons = sessionShortcuts(model).filter((s) => s.kind === 'attack');
  const firstWeapon = weapons[0];
  switch (preset) {
    case 'weapon':
      return {
        id, title: firstWeapon?.title || 'Weapon attack', type, cost: '1',
        source: firstWeapon?.key || '',
        blocks: [
          blankAttackBlock({
            base: firstWeapon ? 'weapon' : 'melee',
            source: firstWeapon?.key || '',
            critRange: '', critMult: '',
          }),
        ],
        modifiers: [],
      };
    case 'blast':
      return {
        id, title: 'Kinetic Blast', type, cost: '1',
        blocks: [
          blankAttackBlock({
            base: 'ranged', damageFormula: '{ceil(level / 2)}d6 + con.mod',
            damageType: 'fire', critRange: '20', critMult: 'x2',
          }),
          blankDetailsBlock({ range: '30 ft.', targets: 'One creature' }),
        ],
        modifiers: [],
      };
    case 'spell':
      return {
        id, title: 'New ability', type, cost: '1',
        blocks: [
          blankSaveBlock(),
          blankDetailsBlock({ range: 'Close', targets: 'One creature', duration: 'Instantaneous' }),
        ],
        modifiers: [],
      };
    case 'full':
      return {
        id, title: 'Full attack', type: type || 'full', cost: '1',
        blocks: [
          blankAttackBlock({
            label: firstWeapon?.title || 'Primary attack',
            base: firstWeapon ? 'weapon' : 'melee',
            source: firstWeapon?.key || '',
            attackSet: 'full', critRange: firstWeapon ? '' : '20', critMult: firstWeapon ? '' : 'x2',
          }),
          blankAttackBlock({
            label: 'Secondary attack', base: 'melee', attackFormula: '',
            damageFormula: '1d6 + str.mod', attackModifier: '-5',
            critRange: '20', critMult: 'x2', attackSet: 'one',
          }),
        ],
        modifiers: [],
      };
    case 'buff':
      return {
        id, title: 'Activate ability', type, cost: '1',
        blocks: [blankEffectBlock()],
        modifiers: [],
      };
    default:
      return { id, title: 'New action', type, cost: '1', blocks: [], modifiers: [] };
  }
}

/**
 * Derive blocks from a classic card on the fly (without mutating the card) so
 * any classic card opens cleanly in the redesigned builder.
 */
export function blocksOf(model, rawCard) {
  const card = effectiveAction(model, rawCard);
  if (Array.isArray(card.blocks)) return card.blocks;
  const blocks = [];
  const source = card.source ? sessionShortcuts(model).find((s) => s.key === card.source) : null;
  const hasAttack = !!(card.attackFormula || card.damageFormula || card.extraDamage || card.extraAttacks || card.attackModifier || source?.kind === 'attack');
  if (hasAttack) {
    blocks.push(blankAttackBlock({
      id: 'legacy-atk',
      base: source?.kind === 'attack' && !card.attackFormula ? 'weapon' : 'custom',
      source: source?.kind === 'attack' ? card.source : '',
      attackFormula: card.attackFormula || '',
      damageFormula: card.damageFormula || '',
      damageType: card.damageType || '',
      critRange: card.critRange || '',
      critMult: card.critMult || '',
      attackSet: card.attackSet || '',
      extraAttacks: card.extraAttacks || '',
      attackModifier: card.attackModifier || '',
      riders: card.extraDamage ? [{ id: 'legacy-rider', label: 'Extra', damage: card.extraDamage }] : [],
    }));
  }
  if (card.save || source?.save) {
    blocks.push(blankSaveBlock({
      id: 'legacy-save', saveType: 'Custom', customSave: card.save || source?.save || '',
      dcFormula: '', effect: '', sr: '',
    }));
  }
  if (card.resource || card.gain || card.heal || card.tempHp) {
    blocks.push(blankEffectBlock({
      id: 'legacy-effect',
      costs: card.resource ? [{ id: 'legacy-cost', resource: card.resource, amount: String(card.cost ?? '1') }] : [],
      gains: card.gain ? [{ id: 'legacy-gain', resource: card.gain, amount: String(card.gainAmount ?? '1') }] : [],
      heal: card.heal || '',
      tempHp: card.tempHp || '',
      buffs: [],
    }));
  }
  if (card.range || card.targets || card.duration || card.note || (source && source.kind !== 'attack')) {
    blocks.push(blankDetailsBlock({
      id: 'legacy-details',
      range: card.range || '',
      targets: card.targets || '',
      duration: card.duration || '',
      note: card.note || '',
      postNotes: true,
    }));
  }
  return blocks;
}

/** Materialize virtual blocks onto a card before editing it in the v2 builder. */
export function ensureCardBlocks(model, card) {
  if (!Array.isArray(card.blocks)) card.blocks = structuredClone(blocksOf(model, card));
  if (!Array.isArray(card.modifiers)) card.modifiers = [];
  return card;
}

/* ------------------------------------------------------------------ *
 * Evaluation: blocks + active modifiers -> rolls, costs, gains, notes
 * ------------------------------------------------------------------ */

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

function scaleDice(dice, times) {
  const out = {};
  for (const [size, count] of Object.entries(dice || {})) {
    if (count * times) out[size] = count * times;
  }
  return out;
}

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

/**
 * Evaluate a block-based card (and its active modifiers) into:
 * - `attacks`: resolved attack block summaries + Roll20 specs
 * - `saves`: resolved save/check readouts + check rolls
 * - `effects`: resolved costs, gains, heal, tempHp, buffs
 * - `details`: range, targets, duration, note, postNotes
 * - `spec`: Roll20 spec (single card or multi-part `parts[]` when stacked)
 * - `errors`: all validation errors across blocks and modifiers
 * - compatibility summary fields (`attack`, `attackSummary`, `attackCount`, `damage`, `damageType`, `critText`, `save`, `range`, `targets`, `duration`, `hasPost`)
 */
export function evaluateActionBlocks(model, rawCard, answers = null) {
  const card = effectiveAction(model, rawCard);
  const shortcuts = sessionShortcuts(model);
  const cardSource = card.source ? shortcuts.find((s) => s.key === card.source) : null;
  const blocks = blocksOf(model, card);
  const modifiers = Array.isArray(card.modifiers) ? card.modifiers : [];
  const scope = model.scope();
  const adjusted = model.conditionState?.adjusted;
  if (adjusted) scope.attack = { ...scope.attack, melee: adjusted.melee, ranged: adjusted.ranged, cmb: adjusted.cmb };

  const value = (text) => evaluateFormula(String(text).replace(/^\s*=\s*/, ''), scope);
  const number = (text) => {
    const v = value(text);
    const n = Number(v);
    if (!Number.isFinite(n)) {
      if (typeof v === 'string' && v.trim()) throw new Error(`${String(text).trim()} is text (“${v}”), not a number`);
      throw new Error('Formula must produce a finite number');
    }
    return n;
  };
  const expand = (text) => String(text).replace(/\{([^{}]+)\}/g, (_, expr) => {
    const v = value(expr);
    return typeof v === 'string' && DICE_TEXT.test(v) ? v.trim() : String(number(expr));
  });
  const expandDice = (text) => spliceDiceNames(expand(text), value);
  const plain = (text) => {
    const s = String(text ?? '');
    if (!s.trim()) return '';
    return (hasTokens(s) ? plainTokens(model.renderProse(s)) : s).trim();
  };

  const errors = [];

  // 1. Gather active modifiers (toggle + choice) and Roll20 query modifiers.
  let modAtkFlat = 0;
  let modDmgDice = {};
  let modDmgFlat = 0;
  const modExtraDamage = [];
  const modExtraAttacks = [];
  let modCostDelta = 0;
  let modDcDelta = 0;
  let modRange = '';
  const modSaves = [];
  const modNotes = [];
  const queryAtkTerms = [];
  const queryDmgTerms = [];
  const queryExtraDmgTerms = [];
  const modQueries = [];
  const activeModNames = [];

  const applyDelta = (label, d) => {
    if (String(d.attack ?? '').trim()) {
      try { modAtkFlat += Math.round(number(expand(d.attack))); }
      catch (e) { errors.push(`${label} (attack): ${e.message}`); }
    }
    if (String(d.damage ?? '').trim()) {
      try {
        const parsed = parseDamage(expandDice(d.damage), number);
        modDmgDice = addDice(modDmgDice, parsed.dice);
        modDmgFlat += parsed.flat;
      } catch (e) { errors.push(`${label} (damage): ${e.message}`); }
    }
    if (String(d.extraDamage ?? '').trim()) {
      try {
        const parsed = parseDamage(expandDice(d.extraDamage), number);
        const s = diceString(parsed.dice, parsed.flat);
        if (s !== '0') modExtraDamage.push({ label, formula: s, parsed });
      } catch (e) { errors.push(`${label} (extra damage): ${e.message}`); }
    }
    if (String(d.extraAttacks ?? '').trim()) modExtraAttacks.push(String(d.extraAttacks).trim());
    if (String(d.costDelta ?? '').trim()) {
      try { modCostDelta += Math.round(number(expand(d.costDelta))); }
      catch (e) { errors.push(`${label} (cost): ${e.message}`); }
    }
    if (String(d.dcDelta ?? '').trim()) {
      try { modDcDelta += Math.round(number(expand(d.dcDelta))); }
      catch (e) { errors.push(`${label} (DC): ${e.message}`); }
    }
    if (String(d.range ?? '').trim()) modRange = String(d.range).trim();
    if (String(d.save ?? '').trim()) modSaves.push(String(d.save).trim());
    if (String(d.note ?? '').trim()) modNotes.push(String(d.note).trim());
  };

  for (const mod of modifiers) {
    const label = String(mod.label || 'Modifier').trim() || 'Modifier';
    if (mod.mode === 'toggle') {
      if (mod.on) {
        activeModNames.push(label);
        applyDelta(label, mod);
      }
    } else if (mod.mode === 'choice') {
      const opts = Array.isArray(mod.options) ? mod.options : [];
      const idx = Math.max(0, Math.min(opts.length - 1, Number(mod.selected) || 0));
      const picked = opts[idx];
      if (picked) {
        if (idx > 0) activeModNames.push(`${label}: ${picked.label || `Option ${idx}`}`);
        applyDelta(`${label} (${picked.label || idx})`, picked);
      }
    } else if (mod.mode === 'query') {
      // Compile modifier directly into Roll20 ?{Label|No, 0|Yes, ...} prompts!
      const evalNum = (raw) => String(Math.round(number(expand(raw))));
      const evalDmg = (raw) => {
        const p = parseDamage(expandDice(raw), number);
        return diceString(p.dice, p.flat);
      };
      if (String(mod.attack ?? '').trim()) {
        try {
          const val = evalNum(mod.attack);
          const q = { label: `${label} (attack)`, free: false, answers: [{ label: 'No', text: '0' }, { label: 'Yes', text: val }] };
          modQueries.push(q);
          queryAtkTerms.push(q);
        } catch (e) { errors.push(`${label} (attack): ${e.message}`); }
      }
      if (String(mod.damage ?? '').trim()) {
        try {
          const val = evalDmg(mod.damage);
          const q = { label: `${label} (damage)`, free: false, answers: [{ label: 'No', text: '0' }, { label: 'Yes', text: val }] };
          modQueries.push(q);
          queryDmgTerms.push(q);
        } catch (e) { errors.push(`${label} (damage): ${e.message}`); }
      }
      if (String(mod.extraDamage ?? '').trim()) {
        try {
          const val = evalDmg(mod.extraDamage);
          const q = { label: `${label} (extra damage)`, free: false, answers: [{ label: 'No', text: '0' }, { label: 'Yes', text: val }] };
          modQueries.push(q);
          queryExtraDmgTerms.push(q);
        } catch (e) { errors.push(`${label} (extra damage): ${e.message}`); }
      }
    }
  }

  const resolveQueryList = (qList, mult = 1) => {
    let flat = 0;
    let dice = {};
    const terms = [];
    for (const q of qList) {
      const ans = answers?.[q.label];
      if (ans !== undefined && ans !== null) {
        const s = String(ans).trim();
        if (!s || s === '0') continue;
        try {
          const p = parseDamage(spliceDiceNames(s, value), number);
          dice = addDice(dice, scaleDice(p.dice, mult));
          flat += p.flat * mult;
        } catch {
          terms.push(mult > 1 ? `(${s})*${mult}` : s);
        }
      } else {
        const qt = queryText(q);
        terms.push(mult > 1 ? `(${qt})*${mult}` : qt);
      }
    }
    return { flat, dice, terms };
  };

  // 2. Details block(s)
  const detailBlocks = blocks.filter((b) => b.kind === 'details');
  const firstDetails = detailBlocks[0] || {};
  const range = modRange || firstDetails.range || cardSource?.range || '';
  const targets = firstDetails.targets || cardSource?.targets || '';
  const duration = firstDetails.duration || cardSource?.duration || '';
  const rawNotes = [
    ...detailBlocks.map((b) => (b.postNotes === false ? '' : b.note)),
    !detailBlocks.length && card.note ? card.note : '',
    !linkedFeature(model, card) && cardSource?.note && !detailBlocks.some((b) => b.postNotes === false) ? cardSource.note : '',
    ...modNotes,
  ].filter((x) => String(x || '').trim());
  const displayNotes = [
    ...detailBlocks.map((b) => b.note),
    !detailBlocks.length && card.note ? card.note : '',
    ...modNotes,
  ].filter((x) => String(x || '').trim()).join('\n');

  // 3. Save / Check blocks
  const saveTexts = [];
  const checkRolls = [];
  for (const b of blocks.filter((x) => x.kind === 'save')) {
    const saveName = b.saveType === 'Custom' ? String(b.customSave || '').trim() : String(b.saveType || '').trim();
    if (saveName) {
      let dcText = '';
      if (String(b.dcFormula ?? '').trim()) {
        try {
          const dc = Math.floor(number(expand(b.dcFormula))) + modDcDelta;
          dcText = `DC ${dc}`;
        } catch (e) { errors.push(`Save DC: ${e.message}`); }
      }
      const eff = String(b.effect || '').trim();
      const sr = b.sr === 'yes' ? 'SR: yes' : b.sr === 'no' ? 'SR: no' : '';
      saveTexts.push([saveName, dcText, eff, sr].filter(Boolean).join(' '));
    }
    if (String(b.checkFormula ?? '').trim()) {
      try {
        const bonus = Math.round(number(expand(b.checkFormula)));
        checkRolls.push({ label: String(b.checkLabel || 'Check').trim() || 'Check', formula: d20(bonus) });
      } catch (e) { errors.push(`${b.checkLabel || 'Check'}: ${e.message}`); }
    }
  }
  for (const s of modSaves) {
    const resolved = plain(s);
    if (resolved) saveTexts.push(resolved);
  }
  const saveSummary = saveTexts.join('; ');

  // 4. Cost & Effect blocks
  const costs = [];
  const gains = [];
  let heal = 0;
  let tempHp = 0;
  const buffs = [];
  for (const b of blocks.filter((x) => x.kind === 'effect')) {
    for (const row of b.costs || []) {
      if (!row.resource) continue;
      const tracker = model.trackers.find((t) => t.id === row.resource);
      if (!tracker) { errors.push('Cost: the linked resource no longer exists'); continue; }
      try {
        const rawAmt = Math.floor(number(expand(String(row.amount ?? '1') || '1')));
        const amount = Math.max(0, rawAmt + (costs.length === 0 ? modCostDelta : 0));
        const same = costs.find((c) => c.tracker === tracker);
        if (same) same.amount += amount;
        else costs.push({ tracker, amount, resource: row.resource });
      } catch (e) { errors.push(`Cost (${tracker.name}): ${e.message}`); }
    }
    for (const row of b.gains || []) {
      if (!row.resource) continue;
      const tracker = model.trackers.find((t) => t.id === row.resource);
      if (!tracker) { errors.push('Gain: the linked resource no longer exists'); continue; }
      try {
        const amount = Math.floor(number(expand(String(row.amount ?? '1') || '1')));
        if (amount < 0) throw new Error('Must be zero or positive');
        const same = gains.find((g) => g.tracker === tracker);
        if (same) same.amount += amount;
        else gains.push({ tracker, amount });
      } catch (e) { errors.push(`Gain (${tracker.name}): ${e.message}`); }
    }
    if (String(b.heal ?? '').trim()) {
      try {
        const n = Math.floor(number(expand(b.heal)));
        if (n < 0) throw new Error('Must be zero or positive');
        heal += n;
      } catch (e) { errors.push(`Healing: ${e.message}`); }
    }
    if (String(b.tempHp ?? '').trim()) {
      try {
        const n = Math.floor(number(expand(b.tempHp)));
        if (n < 0) throw new Error('Must be zero or positive');
        tempHp = Math.max(tempHp, n);
      } catch (e) { errors.push(`Temporary hit points: ${e.message}`); }
    }
    for (const bf of b.buffs || []) {
      if (!bf.name) continue;
      const found = buffNamed(model, bf.name);
      if (!found) errors.push(`Buff "${bf.name}" is missing or duplicated`);
      else buffs.push({ name: bf.name, buff: found, off: !!bf.off });
    }
  }

  // 5. Shared notes for Roll20 output
  const sharedNotes = [];
  if (activeModNames.length) sharedNotes.push({ label: 'Active', text: activeModNames.join(', ') });
  if (saveSummary) sharedNotes.push({ label: 'Save', text: plain(saveSummary) });
  if (plain(range)) sharedNotes.push({ label: 'Range', text: plain(range) });
  if (plain(targets)) sharedNotes.push({ label: 'Targets', text: plain(targets) });
  if (plain(duration)) sharedNotes.push({ label: 'Duration', text: plain(duration) });
  const joinedNotes = rawNotes.map(plain).filter(Boolean).join('\n');
  if (joinedNotes) sharedNotes.push({ label: 'Notes', text: joinedNotes });

  // 6. Attack blocks (supports multiple stacked attack blocks on one action!)
  const attackBlocks = blocks.filter((b) => b.kind === 'attack');
  const evaluatedAttacks = [];
  const allQueries = [...modQueries];

  const qAtk = resolveQueryList(queryAtkTerms, 1);
  const qDmg1 = resolveQueryList(queryDmgTerms, 1);
  const qExtra = resolveQueryList(queryExtraDmgTerms, 1);

  for (const [bi, b] of attackBlocks.entries()) {
    const tag = b.label ? `${b.label}: ` : (attackBlocks.length > 1 ? `Attack ${bi + 1}: ` : '');
    const src = b.base === 'weapon' && b.source ? shortcuts.find((s) => s.key === b.source) : null;
    const topOnly = b.attackSet === 'top';
    const single = b.attackSet === 'one' || topOnly || (b.attackSet !== 'full' && card.type !== 'full');
    const inherited = src?.kind === 'attack'
      ? weaponRollSpec(model.data, src.index, model.conditionState, answers, single) : null;
    if (inherited?.queries) allQueries.push(...inherited.queries);

    let rolls = (inherited?.rolls || []).map((r) => ({ ...r }));
    const rawCritRange = String(b.critRange ?? '').trim();
    const rawCritMult = String(b.critMult ?? '').trim();
    let customCritRange = null;
    let customCritMult = null;
    if (rawCritRange) {
      try {
        const m = rawCritRange.match(/^(\d+)\s*[-–]\s*20$/);
        const n = m ? Number(m[1]) : Math.floor(number(expand(rawCritRange)));
        if (!Number.isInteger(n) || n < 2 || n > 20) throw new Error('Enter 2 to 20');
        customCritRange = n;
      } catch (e) { errors.push(`${tag}Crit range: ${e.message}`); }
    }
    if (rawCritMult) {
      try {
        const n = Math.floor(number(expand(rawCritMult.replace(/^[x×]\s*/i, ''))));
        if (!Number.isInteger(n) || n < 2 || n > 10) throw new Error('Enter x2 to x10');
        customCritMult = n;
      } catch (e) { errors.push(`${tag}Crit multiplier: ${e.message}`); }
    }
    const hasCustomCrit = customCritRange !== null || customCritMult !== null;
    const critRange = customCritRange ?? 20;
    const critMult = customCritMult ?? 2;

    const basePresetExpr = b.base === 'melee' ? 'attack.melee'
      : b.base === 'ranged' ? 'attack.ranged'
        : b.base === 'cmb' ? 'attack.cmb' : '';
    const rawAtk = String(b.attackFormula ?? '').trim();
    const effectiveAtkExpr = b.base === 'weapon'
      ? rawAtk
      : (basePresetExpr ? (rawAtk ? `${basePresetExpr} + (${rawAtk})` : basePresetExpr) : rawAtk);
    const rawDmg = String(b.damageFormula ?? '').trim();

    if (effectiveAtkExpr || rawDmg) rolls = rolls.filter((r) => !r.label.startsWith('Crit'));

    if (effectiveAtkExpr) {
      rolls = rolls.filter((r) => !r.label.startsWith('Attack'));
      try {
        const bonus = Math.round(number(expand(effectiveAtkExpr)));
        const atkOpts = { critRange: hasCustomCrit ? critRange : 20, terms: qAtk.terms };
        if (!single && b.base !== 'cmb' && card.type === 'full') {
          const bab = Math.floor(Number(model.data.attack?.bab) || 0);
          const vals = [];
          for (let at = bab; at > 0 && vals.length < 4; at -= 5) vals.push(bonus - (bab - at));
          if (!vals.length) vals.push(bonus);
          vals.forEach((v, idx) => rolls.push({
            label: vals.length > 1 ? `Attack ${idx + 1}` : 'Attack',
            formula: d20(v + modAtkFlat + qAtk.flat, atkOpts),
          }));
        } else {
          rolls.unshift({ label: 'Attack', formula: d20(bonus + modAtkFlat + qAtk.flat, atkOpts) });
        }
      } catch (e) { errors.push(`${tag}Attack: ${e.message}`); }
    } else if (inherited) {
      if (modAtkFlat || qAtk.flat || qAtk.terms.length) {
        rolls = rolls.map((r) => (r.label.startsWith('Attack') || r.label === 'Crit confirm'
          ? { ...r, formula: joinTerms(shiftAttack(r.formula, modAtkFlat + qAtk.flat), qAtk.terms) } : r));
      }
      if (customCritRange !== null) {
        const cs = customCritRange < 20 ? `cs>${customCritRange}` : '';
        rolls = rolls.map((r) => (r.label.startsWith('Attack') || r.label === 'Crit confirm'
          ? { ...r, formula: r.formula.replace(/^1d20(?:cs>\d+)?/, `1d20${cs}`) } : r));
      }
    }

    let baseDmgParsed = null;
    if (rawDmg) {
      rolls = rolls.filter((r) => r.label !== 'Damage');
      try {
        const parsed = parseDamage(expandDice(rawDmg), number);
        baseDmgParsed = {
          dice: addDice(parsed.dice, modDmgDice),
          flat: parsed.flat + modDmgFlat,
        };
        const dmgFormula = joinTerms(
          diceString(addDice(baseDmgParsed.dice, qDmg1.dice), baseDmgParsed.flat + qDmg1.flat),
          qDmg1.terms,
        );
        rolls.push({ label: 'Damage', formula: dmgFormula });
      } catch (e) { errors.push(`${tag}Damage: ${e.message}`); }
    } else if (inherited && (modDmgFlat || Object.keys(modDmgDice).length || qDmg1.flat || qDmg1.terms.length)) {
      const addStr = joinTerms(diceString(addDice(modDmgDice, qDmg1.dice), modDmgFlat + qDmg1.flat), qDmg1.terms);
      if (addStr && addStr !== '0') {
        const mult = Number(rolls.find((r) => r.label.startsWith('Crit damage'))?.label.match(/x(\d+)/)?.[1]) || 2;
        const qDmgM = resolveQueryList(queryDmgTerms, mult);
        const critAddStr = joinTerms(
          diceString(addDice(scaleDice(modDmgDice, mult), qDmgM.dice), modDmgFlat * mult + qDmgM.flat),
          qDmgM.terms,
        );
        rolls = rolls.map((r) => {
          if (r.label === 'Damage') return { ...r, formula: joinTerms(r.formula, [addStr]) };
          if (r.label.startsWith('Crit damage')) return { ...r, formula: joinTerms(r.formula, [critAddStr]) };
          return r;
        });
      }
    }

    if ((effectiveAtkExpr || rawDmg) && hasCustomCrit) {
      const firstAtk = rolls.find((r) => r.label.startsWith('Attack'));
      if (firstAtk) rolls.push({ label: 'Crit confirm', formula: firstAtk.formula });
      if (baseDmgParsed) {
        const qDmgM = resolveQueryList(queryDmgTerms, critMult);
        const cDice = addDice(scaleDice(baseDmgParsed.dice, critMult), qDmgM.dice);
        const cFlat = baseDmgParsed.flat * critMult + qDmgM.flat;
        rolls.push({ label: `Crit damage (x${critMult})`, formula: joinTerms(diceString(cDice, cFlat), qDmgM.terms) });
      }
    }

    // Riders (block riders + active modifier extraDamage + query extraDamage) -- unmultiplied on crit.
    const riderParts = [];
    for (const rider of b.riders || []) {
      if (!String(rider.damage ?? '').trim()) continue;
      try {
        const p = parseDamage(expandDice(rider.damage), number);
        const s = diceString(p.dice, p.flat);
        if (s !== '0') riderParts.push(s);
      } catch (e) { errors.push(`${tag}${rider.label || 'Rider'}: ${e.message}`); }
    }
    for (const m of modExtraDamage) riderParts.push(m.formula);
    const qExtraStr = joinTerms(diceString(qExtra.dice, qExtra.flat), qExtra.terms);
    if (qExtraStr && qExtraStr !== '0') riderParts.push(qExtraStr);

    if (riderParts.length) {
      const target = rolls.find((r) => r.label === 'Damage');
      if (!target) rolls.push({ label: 'Damage', formula: joinTerms('0', riderParts) });
      else {
        rolls = rolls.map((r) => (r.label === 'Damage' || r.label.startsWith('Crit damage')
          ? { ...r, formula: joinTerms(r.formula, riderParts) } : r));
      }
    }

    // Block-level attack modifier
    if (String(b.attackModifier ?? '').trim()) {
      try {
        const by = Math.round(number(expand(b.attackModifier)));
        rolls = rolls.map((r) => (r.label.startsWith('Attack') || r.label === 'Crit confirm'
          ? { ...r, formula: shiftAttack(r.formula, by) } : r));
      } catch (e) { errors.push(`${tag}Attack modifier: ${e.message}`); }
    }

    // Extra attacks (block + active modifiers)
    const extraExpr = [String(b.extraAttacks ?? '').trim(), ...modExtraAttacks].filter(Boolean).join(', ');
    if (extraExpr) {
      try {
        const first = rolls.findIndex((r) => r.label.startsWith('Attack'));
        if (first < 0) throw new Error('Add an attack roll before adding extra attacks');
        const copies = [];
        for (const grp of splitTopLevel(expand(extraExpr))) {
          if (!grp.trim()) continue;
          const [countText, modText = '0', ...more] = grp.split('@');
          if (more.length) throw new Error('Write count, or count @ modifier');
          const n = Math.floor(number(countText));
          if (n < 0 || n > 20) throw new Error('Each count must be 0 to 20');
          const by = Math.round(number(modText));
          for (let k = 0; k < n; k++) copies.push({ ...rolls[first], formula: shiftAttack(rolls[first].formula, by) });
        }
        if (copies.length > 20) throw new Error('At most 20 extra attacks');
        const last = rolls.length - 1 - [...rolls].reverse().findIndex((r) => r.label.startsWith('Attack'));
        rolls.splice(last + 1, 0, ...copies);
      } catch (e) { errors.push(`${tag}Extra attacks: ${e.message}`); }
    }

    const atkRows = rolls.filter((r) => r.label.startsWith('Attack'));
    atkRows.forEach((r, i) => { r.label = atkRows.length > 1 ? `Attack ${i + 1}` : 'Attack'; });

    const weaponDmgType = src?.kind === 'attack' ? (model.data.equipment?.weapons?.[src.index]?.damageType || '') : '';
    const damageType = String(b.damageType || weaponDmgType || '').trim();
    const blockNotes = (inherited?.notes || []).filter((n) => (!effectiveAtkExpr && !hasCustomCrit || n.label !== 'Threat') && (!b.damageType || n.label !== 'Damage type'));
    if (hasCustomCrit && (critRange < 20 || critMult !== 2)) {
      blockNotes.push({ label: 'Threat', text: threatText(critRange, critMult) });
    }
    if (b.damageType && plain(b.damageType)) {
      blockNotes.push({ label: 'Damage type', text: plain(b.damageType) });
    }

    const stripQ = (f) => f.replace(/[+-]\(?(\?\{[^}]*\})\)?(\*\d+)?/g, '');
    const bonuses = atkRows.map((r) => stripQ(r.formula).replace(/^1d20(?:cs>\d+)?/, '') || '+0');
    const counts = new Map();
    bonuses.forEach((x) => counts.set(x, (counts.get(x) || 0) + 1));
    const lead = (x) => Number(x.match(/^[+-]\d+/)?.[0]) || 0;
    const grouped = [...counts].sort((a, z) => lead(z[0]) - lead(a[0])).map(([x, n]) => (n > 1 ? `${x} ×${n}` : x)).join(' · ');
    const attackSummary = atkRows.length > 1 ? `${atkRows.length} attacks · ${grouped}` : (bonuses[0] || '');
    const damageRow = rolls.find((r) => r.label === 'Damage');
    const critRow = rolls.find((r) => r.label.startsWith('Crit damage'));
    const critText = hasCustomCrit ? threatText(critRange, critMult)
      : (critRow ? (blockNotes.find((n) => n.label === 'Threat')?.text || critRow.label.match(/\((x\d+)\)/)?.[1] || '') : '');

    evaluatedAttacks.push({
      id: b.id,
      label: b.label || src?.title || (attackBlocks.length > 1 ? `Attack ${bi + 1}` : ''),
      rolls,
      notes: blockNotes,
      attack: bonuses.join(' / '),
      attackSummary,
      attackCount: atkRows.length,
      damage: damageRow ? stripQ(damageRow.formula) : '',
      damageType,
      critText,
    });
  }

  // Build final Roll20 spec: single spec when <= 1 attack block, or multi-part `parts[]` when stacked!
  const charName = model.data.identity?.name || '';
  const cardTitle = plain(card.title || cardSource?.title || 'Action');
  const fullName = charName ? `${charName}: ${cardTitle}` : cardTitle;
  const dedupedQueries = uniqueQueries(allQueries);

  let spec;
  if (evaluatedAttacks.length > 1) {
    const parts = evaluatedAttacks.map((a, i) => {
      const partRolls = [...a.rolls];
      if (i === evaluatedAttacks.length - 1 && checkRolls.length) partRolls.push(...checkRolls);
      const partNotes = [...a.notes, ...(i === evaluatedAttacks.length - 1 ? sharedNotes : [])];
      return {
        name: a.label ? `${fullName} (${a.label})` : fullName,
        rolls: partRolls,
        notes: partNotes,
        queries: dedupedQueries.filter((q) => partRolls.some((r) => r.formula.includes(queryText(q)))),
      };
    });
    spec = { name: fullName, rolls: [], notes: [], queries: dedupedQueries, parts, branches: [] };
  } else {
    const firstAtk = evaluatedAttacks[0];
    const rolls = [...(firstAtk?.rolls || []), ...checkRolls];
    const notes = [...(firstAtk?.notes || []), ...sharedNotes];
    spec = {
      name: fullName,
      rolls,
      notes,
      queries: dedupedQueries.filter((q) => rolls.some((r) => r.formula.includes(queryText(q)))),
    };
  }

  const primary = evaluatedAttacks[0] || {};
  const totalAttackCount = evaluatedAttacks.reduce((sum, a) => sum + a.attackCount, 0);
  const hasPost = evaluatedAttacks.length > 1
    ? spec.parts.some((p) => p.rolls.length || p.notes.length)
    : !!(spec.rolls.length || spec.notes.length);

  return {
    spec,
    errors,
    attacks: evaluatedAttacks,
    checks: checkRolls,
    effects: { costs, gains, heal, tempHp, buffs },
    activeModNames,
    // Compatibility summary fields for shared card face helpers:
    attack: primary.attack || '',
    attackSummary: primary.attackSummary || '',
    attackCount: totalAttackCount,
    damage: primary.damage || '',
    damageType: primary.damageType || '',
    critText: primary.critText || '',
    hasPost,
    range,
    targets,
    save: saveSummary,
    duration,
    note: displayNotes,
  };
}
