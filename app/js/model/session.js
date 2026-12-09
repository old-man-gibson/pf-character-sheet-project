import { evaluateFormula } from '../formula.js';
import { forwarded } from './scope.js';
import { maneuverDcText, maneuverDetails, maneuverKey, readiedNames } from './subsystems/maneuvers.js';
import { veilDetails } from './subsystems/akashic.js';

// A maneuver's catalogue "Action" as the session's action type. Anything else
// ("See text") leaves the card free to be placed by hand.
const MANEUVER_ACTION_TYPES = { 'full-round': 'full', standard: 'standard', move: 'move', swift: 'swift', immediate: 'immediate', free: 'free' };
export const maneuverActionType = action => MANEUVER_ACTION_TYPES[String(action || '').trim().toLowerCase().replace(/\s+action$/, '')] || '';
import { executeChainAction } from './session-chains.js';
import { actionFeatures } from './action-features.js';
import { clampTracker, endCombatBuffs, endedText, tickBuffRounds } from './trackers.js';
import { applyDamage, applyHealing, grantTempHp } from './stats/defenses.js';
import { reachedClassFeatures } from './progression.js';
import { hasBlockModel, evaluateActionBlocks } from './action-blocks.js';

export const ACTION_TYPES = [['standard', 'Standard'], ['move', 'Movement'], ['swift', 'Swift'],
  ['immediate', 'Immediate'], ['aoo', 'Attacks of opportunity'], ['full', 'Full round'], ['free', 'Free']];
export const ACTION_POOLS = ACTION_TYPES.slice(0, 5);
const UNLIMITED_MAX = /^(unlimited|uncapped|infinite|inf|∞)$/i;
const count = v => Math.max(0, Math.floor(Number(v) || 0));

export function sessionState(model) {
  const raw = model.data.session || {};
  return { turn: 1, onTurn: true, spent: {}, maxima: {}, unlimited: {}, cards: [], folded: {}, pendingSwift: 0,
    ...raw, spent: { ...raw.spent }, maxima: { ...raw.maxima }, unlimited: { ...raw.unlimited },
    cards: Array.isArray(raw.cards) ? raw.cards : [], folded: { ...raw.folded } };
}

export function actionBudget(model, state = sessionState(model)) {
  const out = {};
  const scope = model.scope();
  for (const [key] of ACTION_POOLS) {
    const raw = String(state.maxima[key] ?? '1').trim();
    if (state.unlimited?.[key] || UNLIMITED_MAX.test(raw)) {
      out[key] = { max: Infinity, remaining: Infinity, unlimited: true, error: '' };
      continue;
    }
    let max = 0, error = '';
    try {
      const result = Number(evaluateFormula(raw || '1', scope));
      if (!Number.isFinite(result)) throw new Error('Enter a finite number or formula');
      max = count(result + forwarded(model, `actions.${key}`));
    } catch (e) { error = e.message; }
    out[key] = { max, remaining: Math.max(0, max - count(state.spent[key])), unlimited: false, error };
  }
  if (state.onTurn) out.immediate.remaining = Math.min(out.immediate.remaining, out.swift.remaining);
  return out;
}

// What one card takes from its resource, in whole points; null for none.
function resourceCost(model, card) {
  if (!card.resource) return null;
  const tracker = model.trackers.find(t => t.id === card.resource);
  if (!tracker) throw new Error('The linked resource no longer exists');
  // A resource is spent in whole points, rounded down like every formula
  // field: a cost of 1.5 is 1.
  const amount = Math.floor(Number(evaluateFormula(String(card.cost ?? '1'), model.scope())));
  if (!Number.isFinite(amount) || amount < 0) throw new Error('Resource cost must be zero or a positive number');
  return { tracker, amount };
}

// A whole amount from one of a card's gain boxes; `blank` when it is empty.
function gainAmount(model, raw, label, blank = 0) {
  if (String(raw ?? '').trim() === '') return blank;
  let amount;
  try { amount = Math.floor(Number(evaluateFormula(String(raw), model.scope()))); } catch (e) { throw new Error(`${label}: ${e.message}`); }
  if (!Number.isFinite(amount) || amount < 0) throw new Error(`${label} must be zero or a positive number`);
  return amount;
}

/**
 * What one card gives when it is used: a resource back, hit points healed
 * and temporary hit points. The mirror of its cost.
 */
export function cardGains(model, card) {
  let resource = null;
  if (card.gain) {
    const tracker = model.trackers.find(t => t.id === card.gain);
    if (!tracker) throw new Error('The gained resource no longer exists');
    resource = { tracker, amount: gainAmount(model, card.gainAmount, 'Resource gained', 1) };
  }
  return { resource, heal: gainAmount(model, card.heal, 'Healing'), temp: gainAmount(model, card.tempHp, 'Temporary hit points') };
}

/**
 * Give what a Use or a turn gains, inside the caller's play action. A
 * resource comes back no further than full, healing stops at the maximum,
 * and each grant of temporary hit points goes in under its own source, so
 * the highest stays, or they add where the campaign lets sources stack.
 */
export function applyGains(model, { resources = [], heal = 0, temps = [] } = {}) {
  for (const { tracker, amount } of resources) tracker.current = clampTracker(tracker, Number(tracker.current) - amount);
  if (heal) applyHealing(model, heal);
  for (const { source, amount } of temps) grantTempHp(model, amount, { source });
}

/**
 * What the ticked buffs give at one end of a turn (`at` is 'start' or
 * 'end'): their healing summed, and the buffs that grant temporary hit points.
 */
export function buffTurnGains(model, at) {
  let heal = 0;
  const temps = [];
  for (const b of model.data.buffs || []) {
    if (!b?.on || (b.turnAt === 'end' ? 'end' : 'start') !== at) continue;
    heal += Math.max(0, Number(b.turnHealNum) || 0);
    if (Number(b.turnTempHpNum) > 0) temps.push({ buff: b, amount: Number(b.turnTempHpNum) });
  }
  return { heal, temps };
}

/**
 * Give the ticked buffs' amounts for one end of a turn. A buff that grants
 * temporary hit points keeps the amount, so ending it can take them away.
 */
function giveBuffTurn(model, at) {
  const { heal, temps } = buffTurnGains(model, at);
  applyGains(model, { heal });
  // Each buff is its own source, and what it last gave is kept on the buff.
  for (const { buff, amount } of temps) {
    grantTempHp(model, amount, { had: Number(buff.tempGiven) || 0 });
    buff.tempGiven = amount;
  }
}

// Build a transaction before touching either actions or resources. A failed Use
// must never charge just one of its costs. `steps` are the cards a routine
// runs in the same Use: the card's action covers them, and their resources
// are paid with its own.
export function planAction(model, card, state = sessionState(model), budget = actionBudget(model, state), steps = []) {
  const next = { ...state, spent: { ...state.spent } };
  const type = card.type;
  const take = key => {
    if (budget[key].error) throw new Error(`${key}: ${budget[key].error}`);
    if (!budget[key].unlimited && !budget[key].remaining) throw new Error(`No ${ACTION_TYPES.find(x => x[0] === key)[1].toLowerCase()} remaining`);
    next.spent[key] = count(next.spent[key]) + 1;
  };
  try {
    if (card.kind === 'choice') throw new Error('Select an option from the choice group');
    if (!ACTION_TYPES.some(([k]) => k === type)) throw new Error('Choose an action type');
    if (card.source && !sessionShortcuts(model).some(s => s.key === card.source)) throw new Error('The linked source is missing or renamed');
    if (!state.onTurn && !['immediate', 'aoo', 'free'].includes(type)) throw new Error('Start your turn to use this action');
    if (type === 'full') { take('standard'); take('move'); }
    else if (type === 'move') take(budget.move.remaining ? 'move' : 'standard');
    else if (type === 'immediate') {
      take('immediate');
      if (state.onTurn) take('swift');
      else next.pendingSwift = count(state.pendingSwift) + 1;
    } else if (type !== 'free') take(type);
    const shortcuts = steps.length ? sessionShortcuts(model) : [];
    for (const step of steps) {
      if (step.source && !shortcuts.some(s => s.key === step.source)) throw new Error(`${step.title || 'A step'}: the linked source is missing or renamed`);
    }
    // One sum per resource, so two steps that each fit cannot overdraw it together.
    const costs = [];
    const gains = { resources: [], heal: 0, temps: [] };
    const buffs = [];
    const addCost = (cost) => {
      if (!cost || cost.amount <= 0) return;
      const same = costs.find(c => c.tracker === cost.tracker);
      if (same) same.amount += cost.amount; else costs.push({ tracker: cost.tracker, amount: cost.amount });
    };
    const addGainRes = (res) => {
      if (!res || res.amount <= 0) return;
      const same = gains.resources.find(g => g.tracker === res.tracker);
      if (same) same.amount += res.amount; else gains.resources.push({ tracker: res.tracker, amount: res.amount });
    };
    for (const one of [card, ...steps]) {
      if (hasBlockModel(one)) {
        const ev = evaluateActionBlocks(model, one);
        const effErr = ev.errors.find(e => /^(Cost|Gain|Healing|Temporary hit points|Buff )/.test(e));
        if (effErr) throw new Error(effErr);
        for (const c of ev.effects.costs) addCost(c);
        for (const g of ev.effects.gains) addGainRes(g);
        gains.heal += ev.effects.heal;
        if (ev.effects.tempHp) gains.temps.push({ source: `card:${one.id || one.title || ''}`, amount: ev.effects.tempHp });
        for (const bf of ev.effects.buffs) buffs.push(bf);
      } else {
        addCost(resourceCost(model, one));
        const gain = cardGains(model, one);
        addGainRes(gain.resource);
        gains.heal += gain.heal;
        if (gain.temp) gains.temps.push({ source: `card:${one.id || one.title || ''}`, amount: gain.temp });
      }
    }
    for (const { tracker, amount } of costs) {
      // Only a range that does not work blocks a spend; a zone that does not is
      // a matter of how the tracker looks, and + and − spend through it too.
      if (tracker.rangeError || Number(tracker.current) + amount > Number(tracker.max)) throw new Error(`Not enough ${tracker.name}`);
    }
    return { next, costs, gains, buffs, error: '' };
  } catch (e) { return { error: e.message }; }
}

export function useSessionAction(model, card) {
  return executeChainAction(model,card);
}

export function advanceTurn(model, start) {
  const state = sessionState(model);
  if (state.pendingFollowups?.length) return;
  if (!start && !state.onTurn) return;
  // The start of your turn is when a round of each ticked buff's duration
  // runs out, so the label says which ended.
  // Bleed is damage taken at the start of each turn, so it comes off here too.
  const bleed = start ? Math.max(0, Math.floor(Number(model.data.conditions?.bleed) || 0)) : 0;
  model.play((ended) => [start ? 'Next turn' : 'End turn', bleed ? `bleed ${bleed}` : '', endedText(ended)]
    .filter(Boolean).join(', '), () => {
    let ended = [];
    if (bleed) applyDamage(model, bleed);
    // A buff ticked when the turn ends gives its end-of-turn amounts; one
    // still ticked once the round has passed gives its start-of-turn ones.
    if (!start) giveBuffTurn(model, 'end');
    if (start) {
      state.turn = count(state.turn) + 1;
      state.spent = { swift: count(state.pendingSwift), immediate: count(state.pendingSwift) };
      state.pendingSwift = 0;
      state.onTurn = true;
      ({ ended } = tickBuffRounds(model));
      giveBuffTurn(model, 'start');
    } else {
      state.onTurn = false;
      // An immediate taken on your turn uses that turn's swift. After the
      // turn, a new immediate borrows from the next one instead.
      state.spent.immediate = count(state.pendingSwift);
    }
    model.set('session', state);
    return ended;
  });
}

/**
 * The combat is over: the turn count and the actions start again, a pending
 * chain is dropped, and the buffs that last until now end. One play action.
 */
export function endCombat(model) {
  const state = sessionState(model);
  return model.play((ended) => ['End combat', endedText(ended)].filter(Boolean).join(', '), () => {
    Object.assign(state, { spent: {}, pendingSwift: 0, turn: 1, onTurn: true, pendingFollowups: [] });
    const ended = endCombatBuffs(model);
    model.set('session', state);
    return ended;
  });
}

// Shortcuts resolve by name, not position, so rearranging a sheet cannot point
// an existing card at a different attack. Duplicate names require a custom card.
export function sessionShortcuts(model) {
  const out = [];
  for (const f of actionFeatures(model)) out.push({key:`class-feature:${f.id}`,title:f.title || 'Class feature',note:f.note || '',kind:'class feature',range:f.range,targets:f.targets,save:f.save,duration:f.duration});
  const add = (kind, name, note, extra = {}) => {
    if (typeof name !== 'string' || !name.trim()) return;
    out.push({ key: `${kind}:${name}`, title: name, note: typeof note === 'string' ? note : '', kind, ...extra });
  };
  // A feature named on the Progression ladder, at a level the character has
  // reached, with what the class's notes say of it. One already defined as an
  // action above is that one.
  const defined = new Set(out.map(x => x.title.trim().toLowerCase()));
  for (const f of reachedClassFeatures(model)) {
    if (defined.has(f.title.toLowerCase())) continue;
    out.push({ key: `feature:${f.title}`, title: f.title, note: f.note, kind: 'class feature', detail: f.className });
  }
  // Attack rows that share a name (a workbook's "Alt Melee" variants of one
  // weapon) are told apart by attack type, and rows of the same name and type
  // by their order among themselves -- the smallest set position can affect.
  const weapons = model.data.equipment?.weapons || [];
  const named = new Map();
  weapons.forEach(w => named.set(w.name, (named.get(w.name) || 0) + 1));
  const ordinals = new Map();
  weapons.forEach((w, i) => {
    let title = w.name;
    if (typeof w.name === 'string' && named.get(w.name) > 1) {
      const type = String(w.attackType || '').trim() || 'attack';
      const tie = `${w.name} · ${type}`;
      const n = (ordinals.get(tie) || 0) + 1;
      ordinals.set(tie, n);
      const ties = weapons.filter(x => x.name === w.name && (String(x.attackType || '').trim() || 'attack') === type).length;
      title = `${w.name} (${type}${ties > 1 ? ` ${n}` : ''})`;
    }
    add('attack', title, w.notes || w.note, { index: i, range: w.range });
  });
  // Named feature entries across optional systems share this small shape.
  const walk = (value, path = '', depth = 0) => {
    if (!value || typeof value !== 'object' || depth > 7) return;
    if (value.name || value.talent) add('ability', value.name || value.talent, value.text || value.description || value.note || value.notes);
    for (const [key, v] of Object.entries(value)) if (typeof v === 'object') walk(v, `${path}.${key}`, depth + 1);
  };
  // Feat groups are slots ("Level Up", "Class"), not abilities: only their entries count.
  for (const group of model.data.featGroups || []) walk(group.entries);
  // A shaped veil is its own kind, read the way the Akashic tab reads it: the
  // player's own description where they wrote one, the catalogue's under it.
  // The Kheshig receptacles hold veils too. Nothing else in the akashic block
  // -- its classes, the other receptacles -- is an ability to put on a card.
  const akashic = model.data.akashic || {};
  for (const holder of [...(akashic.slots || []), ...(akashic.kheshig || [])]) {
    for (const veil of holder.veils || []) {
      const v = veilDetails(veil);
      add('veil', veil?.name, v.desc, { detail: [holder.slot || holder.label, v.descriptor].filter(Boolean).join(' · ') });
    }
  }
  for (const key of ['grantedFeats', 'templates', 'training']) walk(model.data[key]);
  // A readied maneuver or a known stance carries its catalogue card: the
  // action it is initiated with decides which group offers it, and the rest
  // fills the card.
  for (const discipline of model.data.maneuvers?.disciplines || []) {
    for (const name of readiedNames(discipline)) {
      const entry = maneuverDetails(discipline, name);
      const action = String(entry.action || '').trim();
      const level = (discipline.entries || []).find((e) => maneuverKey(e.name) === maneuverKey(name))?.level;
      const dc = maneuverDcText(model.data.maneuvers, entry, level);
      add('maneuver', name, entry.text || 'See the Maneuvers tab for the full rules.', {
        range: entry.range, targets: entry.target, duration: entry.duration,
        save: [entry.save, dc && `DC ${dc}`].filter(Boolean).join(' · '),
        actionType: maneuverActionType(action),
        detail: [entry.type, action && `${action} action`, discipline.name].filter(Boolean).join(' · '),
      });
    }
  }
  const counts = new Map();
  out.forEach(x => counts.set(x.key, (counts.get(x.key) || 0) + 1));
  return out.filter(x => counts.get(x.key) === 1);
}
