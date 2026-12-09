import assert from 'node:assert/strict';
import { Character } from '../app/js/model.js';
import { blankDocument } from '../app/js/convert.js';
import { useSessionAction } from '../app/js/model/session.js';
import { sessionRolls, sessionRollSpec } from '../app/js/model/session-rolls.js';
import { rollText } from '../app/js/roll20.js';
import {
  createPresetAction, blankAttackBlock, blankSaveBlock, blankEffectBlock,
  blankDetailsBlock, blankModifier, MODIFIER_PRESETS, evaluateActionBlocks,
} from '../app/js/model/action-blocks.js';
import { renderActionsPanel } from '../app/js/ui/panels/actions.js';
import { renderSessionBoard } from '../app/js/ui/panels/session.js';

const doc = blankDocument({ name: 'Blocks test', level: 10 });
doc.equipment.weapons = [{ name: 'Longsword', attackType: 'Melee', dice: '1d8', damageAbility: 'Str', abilityMult: 1, critRange: 19, critMult: 'x2', damageType: 'slashing' }];
const m = new Character(doc);
m.addTracker({ name: 'Burn', maxFormula: '7' });
m.addTracker({ name: 'Focus', maxFormula: '3' });
const burn = m.trackers.find((t) => t.name === 'Burn');
const focus = m.trackers.find((t) => t.name === 'Focus');
m.data.buffs = [{ name: 'Overflow', on: false, type: '', lasts: 'combat', duration: '', unit: 'rounds', rounds: '', attack: 2, damage: 2, ac: 0, saves: 0, skills: 0, initiative: 0, note: '', bonuses: [] }];
m.recompute();

// 1. Kinetic Blast with toggle + choice + Roll20 query modifiers, Save DC, and multi-cost Effect block.
const blast = createPresetAction('blast', 'standard', m);
blast.blocks.push(
  blankSaveBlock({ saveType: 'Reflex', dcFormula: '10 + floor(level / 2)', effect: 'half', sr: 'yes' }),
  blankEffectBlock({ costs: [{ id: 'c1', resource: burn.id, amount: '2' }, { id: 'c2', resource: focus.id, amount: '1' }], buffs: [{ name: 'Overflow', off: false }] }),
);
const pbs = MODIFIER_PRESETS.pointBlank();
const ext = MODIFIER_PRESETS.extendedRange();
const gather = MODIFIER_PRESETS.gatherPower();
const sneakQuery = blankModifier({ label: 'Sneak', mode: 'query', extraDamage: '3d6' });
blast.modifiers = [pbs, ext, gather, sneakQuery];
m.set('session.cards', [blast]);

let ev = sessionRolls(m, blast);
assert.equal(ev.errors.length, 0);
assert.equal(ev.save, 'Reflex DC 15 half SR: yes');
assert.equal(ev.range, '30 ft.');
assert.equal(ev.effects.costs[0].amount, 2);
assert.equal(ev.effects.costs[1].amount, 1);
assert.ok(ev.spec.rolls[1].formula.includes('?{Sneak (extra damage)|No, 0|Yes, 3d6}'), 'query modifier compiles to Roll20 prompt');

// Toggle Point-Blank Shot (+1 atk, +1 dmg) and Extended Range (120 ft., +1 burn) and Gather Power Move (-1 burn).
pbs.on = true;
ext.on = true;
gather.selected = 1;
ev = evaluateActionBlocks(m, blast);
assert.equal(ev.range, '120 ft.', 'range override applies when toggled');
assert.equal(ev.effects.costs[0].amount, 2, '+1 burn from Extended and -1 burn from Gather net to 2');
assert.ok(ev.spec.notes.some((n) => n.label === 'Active' && n.text.includes('Point-Blank Shot')), 'active modifiers appear in Roll20 notes');

// Use spends both resources atomically and turns on the Overflow buff; Undo reverses everything.
assert.equal(useSessionAction(m, blast), '');
assert.equal(Number(m.trackers.find((t) => t.id === burn.id).current), 2);
assert.equal(Number(m.trackers.find((t) => t.id === focus.id).current), 1);
assert.equal(m.data.buffs[0].on, true);
m.undo();
assert.equal(Number(m.trackers.find((t) => t.id === burn.id).current), 0);
assert.equal(Number(m.trackers.find((t) => t.id === focus.id).current), 0);
assert.equal(m.data.buffs[0].on, false);

// 2. Stacked multi-attack full-attack action (linked Longsword + custom Bite with rider).
const full = createPresetAction('full', 'full', m);
full.blocks[1].label = 'Bite';
full.blocks[1].riders = [{ id: 'r1', label: 'Fire', damage: '1d6' }];
m.set('session.cards', [blast, full]);
const fullSpec = sessionRollSpec(m, '1:all');
assert.equal(fullSpec.parts.length, 2, 'stacked attack blocks export as multi-part Roll20 messages');
const r20 = rollText(fullSpec, 'pf');
assert.equal(r20.split('\n').length, 2, 'each stacked attack block gets its own Pathfinder attack card');
assert.ok(sessionRollSpec(m, '1:block:1').rolls.some((r) => r.label === 'Damage' && r.formula.includes('1d6')), 'individual attack blocks copy cleanly');

// 3. UI rendering: Builder panel and Session board pills + stacked attacks render cleanly.
const builderHtml = renderActionsPanel(m, { act2Selected: 0 });
assert.ok(builderHtml.includes('Live Roll20 output') && builderHtml.includes('Point-Blank Shot') && builderHtml.includes('act2-workspace'));
const boardHtml = renderSessionBoard(m);
assert.ok(boardHtml.includes('data-act2-mod-toggle') && boardHtml.includes('data-act2-mod-choice'), 'board renders clickable toggle and choice pills');
assert.ok(boardHtml.includes('act2-stacked-attacks') && boardHtml.includes('Bite'), 'board renders stacked attack rows');

console.log('Action blocks: presets, stacked attacks, toggle/choice/query modifiers, multi-cost Use/Undo and v2 UI passed');
