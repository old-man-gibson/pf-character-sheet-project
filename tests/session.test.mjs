import assert from 'node:assert/strict';
import { Character, setManeuverCatalogue, setVeilCatalogue } from '../app/js/model.js';
import { blankDocument } from '../app/js/convert.js';
import { actionBudget, sessionState, useSessionAction, advanceTurn, sessionShortcuts } from '../app/js/model/session.js';
import { renderSessionBoard } from '../app/js/ui/panels/session.js';
import { renderActionsPanel } from '../app/js/ui/panels/actions.js';
const fresh = () => new Character(blankDocument({ name: 'Session test', level: 5 }));
const use = (m, type, extra = {}) => useSessionAction(m, { type, ...extra });
let m = fresh();
assert.equal(use(m, 'move'), '');
assert.equal(use(m, 'move'), '');
assert.equal(actionBudget(m).standard.remaining, 0);
assert.match(use(m, 'standard'), /No standard/);
m.undo();
assert.equal(actionBudget(m).standard.remaining, 1);
assert.match(use(m, 'full'), /No movement/);
assert.equal(actionBudget(m).standard.remaining, 1, 'failed full-round is atomic');
advanceTurn(m, true);
assert.equal(use(m, 'full'), '');
assert.equal(actionBudget(m).move.remaining, 0);
advanceTurn(m, true);
assert.equal(use(m, 'swift'), '');
assert.equal(actionBudget(m).immediate.remaining, 0);
assert.match(use(m, 'immediate'), /No immediate/);
advanceTurn(m, false);
assert.equal(use(m, 'immediate'), '', 'off-turn immediate can borrow next swift');
assert.equal(sessionState(m).pendingSwift, 1);
m = new Character(JSON.parse(JSON.stringify(m.toJSON())));
assert.equal(sessionState(m).pendingSwift, 1, 'borrowed swift survives reopening');
assert.match(use(m, 'immediate'), /No immediate/);
assert.match(use(m, 'standard'), /Start your turn/);
advanceTurn(m, true);
assert.equal(actionBudget(m).swift.remaining, 0);
assert.equal(actionBudget(m).immediate.remaining, 0);
advanceTurn(m, false);
assert.equal(actionBudget(m).immediate.remaining, 1, 'immediate unlocks after owed turn ends');
advanceTurn(m, true);
assert.equal(actionBudget(m).swift.remaining, 1);
m.set('session.maxima.aoo', '1 + max(0, dex.mod)');
assert.equal(actionBudget(m).aoo.max, 1);
m.set('extras.approvalNotes', '{actions.aoo += 3}');
assert.equal(actionBudget(m).aoo.max, 4, 'bonuses target action maxima');
m.set('session.maxima.standard', 'unknown_variable');
assert.ok(actionBudget(m).standard.error);
assert.ok(use(m, 'standard'));
m = fresh();
m.trackers.push({ id: 'test', name: 'Power', min: 0, current: 1, max: 3, maxFormula: '3', minFormula: '0', source: 'player' });
assert.match(use(m, 'standard', { resource: 'test', cost: '3' }), /Not enough/);
assert.equal(actionBudget(m).standard.remaining, 1);
assert.equal(m.trackers.find(t => t.id === 'test').current, 1);
assert.equal(use(m, 'standard', { resource: 'test', cost: '2' }), '');
assert.equal(m.trackers.find(t => t.id === 'test').current, 3);
m.undo();
assert.equal(m.trackers.find(t => t.id === 'test').current, 1);
assert.equal(actionBudget(m).standard.remaining, 1);
m.set('session.cards', [{ type: 'standard', title: '<img src=x onerror=alert(1)>', note: '<script>bad</script>' }]);
m.set('session.folded.move', true);
const reopened = new Character(JSON.parse(JSON.stringify(m.toJSON())));
assert.deepEqual(sessionState(reopened), sessionState(m));
assert.equal(reopened.trackers.find(t => t.id === 'test').current, 1, 'resource restored with the session');
const html = renderSessionBoard(m);
assert.ok(html.includes('&lt;img'));
assert.ok(!html.includes('<script>bad'));
m.set('equipment.weapons', [{ name: 'Sword' }, { name: 'Bow' }]);
assert.equal(sessionShortcuts(m).find(s => s.key === 'attack:Sword').index, 0);
m.set('equipment.weapons', [{ name: 'Bow' }, { name: 'Sword' }]);
assert.equal(sessionShortcuts(m).find(s => s.key === 'attack:Sword').index, 1);
assert.match(use(m, 'standard', { source: 'attack:Missing' }), /missing/);
m.set('equipment.weapons', [{ name: 'Blade', attackType: 'Melee' }, { name: 'Blade', attackType: 'Alt Melee' }, { name: 'Blade', attackType: 'Alt Melee' }, { name: 'Bow' }]);
assert.deepEqual(sessionShortcuts(m).filter(s => s.kind === 'attack').map(s => [s.key, s.index]),
  [['attack:Blade (Melee)', 0], ['attack:Blade (Alt Melee 1)', 1], ['attack:Blade (Alt Melee 2)', 2], ['attack:Bow', 3]],
  'same-named attack rows stay linkable, told apart by type and order');
assert.equal(use(m, 'standard', { source: 'attack:Blade (Alt Melee 2)' }), '', 'a disambiguated attack resolves');
m.set('featGroups', [{ name: 'Level Up', entries: [{ name: 'Power Attack', detail: '', note: '' }] }]);
const abilityTitles = sessionShortcuts(m).filter(s => s.kind === 'ability').map(s => s.title);
assert.ok(abilityTitles.includes('Power Attack'), 'feats are linkable');
assert.ok(!abilityTitles.includes('Level Up'), 'feat group names are slots, not abilities');
// Maneuvers and veils take their card from the catalogues, and a maneuver is offered under its own action.
setManeuverCatalogue({ disciplines: [{ name: 'Black Seraph', entries: [
  { level: 1, kind: 'maneuver', name: 'Gutstrike', type: 'Strike', action: 'Standard', range: 'Melee attack', target: 'One creature', duration: '1 round', save: 'Fortitude negates', dc: '{= 11 + wis.mod}', text: 'Make an attack.' },
  { level: 1, kind: 'stance', name: 'Savage Stance', type: 'Stance', action: 'Swift', range: 'Personal', target: 'You', duration: 'Stance', text: 'A stance.' },
  { level: 2, kind: 'maneuver', name: 'Odd Trick', type: 'Boost', action: 'See text', text: 'Read it.' }] }] });
setVeilCatalogue({ veils: [{ name: "Marilith's Aspect", slot: 'Shoulders', descriptor: 'Fleshwarp', text: 'Grow two arms.' }] });
m.set('maneuvers.disciplines', [{ name: 'Black Seraph', known: ['Gutstrike', 'Savage Stance', 'Odd Trick'] }]);
m.set('akashic.slots', [{ slot: 'Shoulders', veils: [{ name: "Marilith's Aspect", essence: 2 }] }]);
const byKey = key => sessionShortcuts(m).find(s => s.key === key);
assert.deepEqual([byKey('maneuver:Gutstrike').actionType, byKey('maneuver:Savage Stance').actionType, byKey('maneuver:Odd Trick').actionType], ['standard', 'swift', ''], 'the catalogue action decides the group');
assert.equal(byKey('maneuver:Gutstrike').note, 'Make an attack.', 'the card carries the rules text alone; the facts have their own row');
assert.equal(byKey('maneuver:Gutstrike').detail, 'Strike · Standard action · Black Seraph');
assert.equal(byKey('maneuver:Gutstrike').save, 'Fortitude negates · DC {= 11 + wis.mod}');
assert.equal(byKey("veil:Marilith's Aspect").note, 'Grow two arms.', 'a shaped veil reads from the veil catalogue');
assert.equal(byKey("veil:Marilith's Aspect").detail, 'Shoulders · Fleshwarp');
assert.ok(!sessionShortcuts(m).some(s => s.key === "ability:Marilith's Aspect"), 'and is not also listed as a bare ability');
// The session board does not show an every-feat dropdown; linking lives inside the Actions tab builder.
assert.ok(!renderSessionBoard(m).includes('data-session-shortcut'), 'session board omits the every-feat dropdown');
m.set('session.cards', [
  { id: 'c-std', title: 'Std', type: 'standard' },
  { id: 'c-sw', title: 'Sw', type: 'swift' },
  { id: 'c-fr', title: 'Fr', type: 'free' },
]);
const pickerFor = (idx) => renderActionsPanel(m, { act2Selected: idx }).match(/<select data-session-field="cards\.\d+\.source"[^>]*>(.*?)<\/select>/s)?.[1] || '';
assert.ok(pickerFor(0).includes('maneuver:Gutstrike') && !pickerFor(1).includes('maneuver:Gutstrike'), 'a standard strike is offered under Standard only');
assert.ok(pickerFor(1).includes('maneuver:Savage Stance') && !pickerFor(0).includes('maneuver:Savage Stance'), 'a stance under Swift only');
assert.ok(pickerFor(0).includes('maneuver:Odd Trick') && pickerFor(2).includes('maneuver:Odd Trick'), 'an unplaceable action is offered everywhere');
assert.ok(pickerFor(0).includes("veil:Marilith") && pickerFor(1).includes("veil:Marilith"), 'a veil is offered everywhere');
m.set('session.cards', [{ title: 'Gutstrike', type: 'swift', source: 'maneuver:Gutstrike' }]);
assert.match(renderSessionBoard(m), /normally a standard action/, 'a moved maneuver says what it normally costs');
// A veil card reads what the Akashic tab shows: the player's own description
// over the catalogue's, a homebrew veil's own text, and the Kheshig veils.
// The akashic block's classes and other receptacles are not abilities.
m.set('akashic.slots', [{ slot: 'Shoulders', veils: [{ name: "Marilith's Aspect", essence: 2, desc: 'My own arms.' }, { name: 'Homebrew Hood', essence: 1, desc: 'A hood of my own.' }] }]);
m.set('akashic.kheshig', [{ label: 'Kheshig Veil', slot: '', veils: [{ name: "Marilith's Aspect II", essence: 0 }] }]);
m.set('akashic.classes', [{ name: 'Vizier', essenceCap: 2 }]);
m.set('akashic.otherReceptacles', [{ name: 'Lucky Coin', essence: 1 }]);
assert.equal(byKey("veil:Marilith's Aspect").note, 'My own arms.', "the player's description wins over the catalogue's");
assert.equal(byKey('veil:Homebrew Hood').note, 'A hood of my own.', 'a homebrew veil keeps its own text');
assert.equal(byKey("veil:Marilith's Aspect II").detail, 'Kheshig Veil', 'a Kheshig veil is a veil');
const akashicTitles = sessionShortcuts(m).filter(s => s.kind === 'ability').map(s => s.title);
assert.ok(!akashicTitles.includes('Vizier') && !akashicTitles.includes('Lucky Coin') && !akashicTitles.includes("Marilith's Aspect II"),
  'akashic classes, receptacles and Kheshig veils are not empty abilities');
setManeuverCatalogue({ disciplines: [] }); setVeilCatalogue({ veils: [] });

// Unlimited / uncapped action pools (both checkbox flag and "unlimited"/"∞" text in maximum).
{
  const u = fresh();
  u.set('session.unlimited.aoo', true);
  assert.equal(actionBudget(u).aoo.unlimited, true);
  assert.equal(actionBudget(u).aoo.remaining, Infinity);
  for (let k = 0; k < 12; k++) assert.equal(use(u, 'aoo'), '', `unlimited AoO spend ${k + 1}`);
  assert.equal(sessionState(u).spent.aoo, 12);
  assert.equal(actionBudget(u).aoo.remaining, Infinity);
  assert.ok(renderSessionBoard(u).includes('∞'), 'session board displays infinity for unlimited pools');
  assert.ok(renderActionsPanel(u).includes('∞'), 'actions tab displays infinity for unlimited pools');
  // Typing "unlimited" or "∞" into the maximum box works the same way.
  u.set('session.unlimited.aoo', false);
  u.set('session.maxima.aoo', 'unlimited');
  assert.equal(actionBudget(u).aoo.unlimited, true);
  u.set('session.maxima.aoo', '∞');
  assert.equal(actionBudget(u).aoo.unlimited, true);
  assert.equal(use(u, 'aoo'), '');
  // On-turn unlimited immediate still respects a finite swift action.
  u.set('session.maxima.immediate', 'unlimited');
  assert.equal(use(u, 'swift'), '');
  assert.match(use(u, 'immediate'), /No swift/, 'on-turn immediate still needs swift when swift is finite');
  // Hiding an action keeps it on the Actions tab while hiding it from the Session board.
  u.set('session.cards', [
    { id: 'vis', title: 'Visible Strike', type: 'standard' },
    { id: 'hid', title: 'Hidden Macro', type: 'standard', hidden: true },
  ]);
  const board = renderSessionBoard(u);
  const builder = renderActionsPanel(u);
  assert.ok(board.includes('Visible Strike') && !board.includes('Hidden Macro'), 'hidden actions stay off the session board');
  assert.ok(builder.includes('Visible Strike') && builder.includes('Hidden Macro'), 'actions tab lists both visible and hidden actions');
  assert.ok(builder.includes('action-hidden'), 'hidden actions are marked on the actions tab');
}
console.log('Session actions: relationships, formulas, costs, undo, persistence, unlimited pools and shortcuts passed');
