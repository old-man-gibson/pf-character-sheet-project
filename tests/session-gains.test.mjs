/*
 * What a session card gives when it is used, what a buff gives each turn,
 * and the class features the card picker offers from the Progression ladder.
 */
import assert from 'node:assert/strict';
import { Character } from '../app/js/model.js';
import { blankDocument } from '../app/js/convert.js';
import { sessionState, useSessionAction, advanceTurn, sessionShortcuts } from '../app/js/model/session.js';
import { previewChainUse } from '../app/js/model/session-chains.js';
import { switchBuff } from '../app/js/model/trackers.js';
import { renderSessionBoard } from '../app/js/ui/panels/session.js';
import { renderActionsPanel } from '../app/js/ui/panels/actions.js';

const fresh = (level = 5) => new Character(blankDocument({ name: 'Gains test', level }));
const hpTo = (m, current) => { m.hpState; m.set('hp.current', current); };

// ---- A card gives a resource back, heals and grants temporary hit points.
{
  const m = fresh();
  m.setOffset('hp.total', '40');
  m.addTracker({ name: 'Martial Focus', maxFormula: '1' });
  m.addTracker({ name: 'Ki', maxFormula: '4' });
  const focus = m.trackers.find((t) => t.name === 'Martial Focus');
  const ki = m.trackers.find((t) => t.name === 'Ki');
  m.updateTracker(focus.id, { current: 1 });
  hpTo(m, 10);
  const max = m.hpState.max;
  assert.ok(max >= 30, 'the test character has hit points to heal');

  const card = { title: 'Regain focus', type: 'standard', gain: focus.id, heal: 'level + 1', tempHp: '4' };
  assert.equal(previewChainUse(m, card).error, '');
  assert.equal(useSessionAction(m, card), '');
  assert.equal(Number(focus.current), 0, 'a blank amount gives one back');
  assert.equal(m.hpState.current, 16, 'healing takes a formula');
  assert.equal(m.hpState.temp, 4);

  // Undo takes back the whole Use: its action, the resource and the hit points.
  m.undo();
  assert.equal(Number(m.trackers.find((t) => t.id === focus.id).current), 1);
  assert.equal(m.hpState.current, 10);
  assert.equal(m.hpState.temp, 0);
  assert.equal(sessionState(m).spent.standard || 0, 0);

  // Nothing goes past full, and temporary hit points do not stack.
  m.updateTracker(ki.id, { current: 1 });
  hpTo(m, max - 2);
  assert.equal(useSessionAction(m, { title: 'Meditate', type: 'free', gain: ki.id, gainAmount: '3', heal: '50', tempHp: '6' }), '');
  assert.equal(Number(m.trackers.find((t) => t.id === ki.id).current), 0);
  assert.equal(m.hpState.current, max);
  assert.equal(m.hpState.temp, 6);
  assert.equal(useSessionAction(m, { title: 'Lesser ward', type: 'free', tempHp: '3' }), '');
  assert.equal(m.hpState.temp, 6, 'the higher amount stays');

  // A cost and a gain on one card: pay first, then gain.
  assert.equal(useSessionAction(m, { title: 'Trade', type: 'free', resource: ki.id, cost: '2', gain: ki.id, gainAmount: '1' }), '');
  assert.equal(Number(m.trackers.find((t) => t.id === ki.id).current), 1);

  // A broken amount stops the Use before anything is spent.
  const before = JSON.stringify(sessionState(m).spent);
  assert.match(useSessionAction(m, { title: 'Broken', type: 'free', heal: 'nonsense +' }), /^Healing:/);
  assert.match(useSessionAction(m, { title: 'Negative', type: 'free', tempHp: '-3' }), /Temporary hit points must be zero or a positive number/);
  assert.match(useSessionAction(m, { title: 'Gone', type: 'free', gain: 'no-such-tracker' }), /gained resource no longer exists/);
  assert.equal(JSON.stringify(sessionState(m).spent), before);

  // The card says what it gives on the board, and its Cost & effect block on the Actions tab has the fields.
  m.set('session', { ...sessionState(m), cards: [{ id: 'c1', title: 'Second Wind', type: 'swift', gain: ki.id, gainAmount: '1', heal: '7', tempHp: '2' }] });
  const html = renderSessionBoard(m);
  const editorHtml = renderActionsPanel(m, { act2Selected: 0 });
  assert.match(html, /<small>Gain<\/small> 1 Ki/);
  assert.match(html, /<small>Heal<\/small> 7/);
  assert.match(html, /<small>Temp HP<\/small> 2/);
  for (const attr of ['data-act2-eff="0|0|gains|0|resource"', 'data-act2-eff="0|0|gains|0|amount"', 'data-act2-bfield="0|0|heal"', 'data-act2-bfield="0|0|tempHp"']) {
    assert.ok(editorHtml.includes(attr), attr);
  }
}

// ---- A routine's steps give with the card that runs them.
{
  const m = fresh();
  m.setOffset('hp.total', '40');
  hpTo(m, 5);
  m.set('session', { ...sessionState(m), cards: [
    { id: 'a', title: 'Strike', type: 'standard', heal: '2', steps: [{ id: 's1', after: '', when: 'then', target: 'card:b' }] },
    { id: 'b', title: 'Rally', type: 'free', heal: '3', tempHp: '5' },
  ] });
  assert.equal(useSessionAction(m, sessionState(m).cards[0]), '');
  assert.equal(m.hpState.current, 10);
  assert.equal(m.hpState.temp, 5);
}

// ---- A ticked buff heals and renews temporary hit points each turn.
{
  const m = fresh();
  m.setOffset('hp.total', '40');
  hpTo(m, 10);
  m.set('buffs', [
    { name: 'Berserking', on: true, turnTempHp: '3 + floor(level / 3)' },
    { name: 'Fast healing', on: true, turnHeal: '2', turnAt: 'end' },
    { name: 'Off', on: false, turnHeal: '100', turnTempHp: '100' },
  ]);
  assert.equal(m.data.buffs[0].turnTempHpNum, 4);
  assert.equal('turnHealNum' in m.data.buffs[0], false, 'a blank box saves nothing');
  advanceTurn(m, true);
  assert.equal(m.hpState.temp, 4, 'granted at the start of the turn');
  assert.equal(m.hpState.current, 10, 'the end-of-turn healing waits');
  m.applyDamage(3);
  assert.equal(m.hpState.temp, 1);
  advanceTurn(m, false);
  assert.equal(m.hpState.current, 12, 'healed at the end of the turn');
  assert.equal(m.hpState.temp, 1);
  advanceTurn(m, true);
  assert.equal(m.hpState.temp, 4, 'renewed, not added');
  m.undo();
  assert.equal(m.hpState.temp, 1, 'one Undo takes the turn back');

  // A buff that runs out this turn gives nothing more.
  m.set('buffs', [{ name: 'Brief', on: true, rounds: 1, turnHeal: '5' }]);
  const was = m.hpState.current;
  advanceTurn(m, true);
  assert.equal(m.data.buffs[0].on, false);
  assert.equal(m.hpState.current, was);

  // A buff that ends takes its temporary hit points with it, as far as any are left.
  m.set('hp.temp', 0);
  m.set('buffs', [{ name: 'Berserking', on: true, rounds: 2, turnTempHp: '5' }, { name: 'Ward', on: true, turnTempHp: '3' }]);
  advanceTurn(m, true);
  assert.equal(m.hpState.temp, 5);
  m.applyDamage(2);
  advanceTurn(m, false);
  advanceTurn(m, true);
  assert.equal(m.data.buffs[0].on, false, 'ran out');
  assert.equal('tempGiven' in m.data.buffs[0], false);
  assert.equal(m.hpState.temp, 3, 'the other buff grants its own on the same turn');
  m.applyDamage(1);
  switchBuff(m, m.data.buffs[1], false);
  assert.equal(m.hpState.temp, 0, 'unticking takes what is left');
  // One that never granted takes nothing.
  m.set('hp.temp', 6);
  m.set('buffs', [{ name: 'Fresh', on: true, turnTempHp: '4' }]);
  switchBuff(m, m.data.buffs[0], false);
  assert.equal(m.hpState.temp, 6);
  m.set('hp.temp', 0);

  // Turning a buff on grants its temporary hit points at once, from a card's step too.
  m.set('buffs', [{ name: 'Berserking', on: false, lasts: 'time', duration: '1', unit: 'rounds', turnTempHp: '40' }]);
  m.set('session', { ...sessionState(m), cards: [
    { id: 'rage', title: 'Rage', type: 'free', steps: [{ id: 's1', after: '', when: 'then', target: 'buff:Berserking' }] },
  ] });
  assert.equal(useSessionAction(m, sessionState(m).cards[0]), '');
  assert.equal(m.data.buffs[0].on, true);
  assert.equal(m.hpState.temp, 40);
  m.undo();
  assert.equal(m.hpState.temp, 0, 'Undo takes the Use back');
  assert.equal(useSessionAction(m, sessionState(m).cards[0]), '');
  advanceTurn(m, false);
  advanceTurn(m, true);
  assert.equal(m.data.buffs[0].on, false, 'its one round ran out');
  assert.equal(m.hpState.temp, 0, 'and its temporary hit points went with it');
  m.set('buffs', []);

  // A broken formula is the buff's error and gives nothing.
  m.set('buffs', [{ name: 'Broken', on: true, turnHeal: 'level +' }]);
  assert.ok(m.data.buffs[0].turnHealError);
  advanceTurn(m, true);
  assert.equal(m.hpState.current, was);
}

// ---- The card picker offers the class features the character has reached.
{
  const m = fresh(4);
  m.set('progression.classFeatures', {
    Sentinel: {
      columns: ['Features'],
      byLevel: {
        1: { Features: 'Violent Challenge, Reckless Stance (Ex), Trap sense +1' },
        3: { Features: 'Second Wind, Trap sense +2' },
        4: { Features: 'Violent Challenge' },
        6: { Features: 'Frightening Response' },
      },
      rules: {},
      notes: [{ name: 'Second Wind', text: 'Heal as a swift action.' }],
      optionsFrom: {},
    },
  });
  const features = sessionShortcuts(m).filter((s) => s.kind === 'class feature');
  assert.deepEqual(features.map((s) => s.title), ['Violent Challenge', 'Reckless Stance', 'Trap sense', 'Second Wind']);
  assert.equal(features.find((s) => s.title === 'Second Wind').note, 'Heal as a swift action.');
  assert.equal(features[0].key, 'feature:Violent Challenge');
  assert.equal(features[0].detail, 'Sentinel');

  // One defined as an action in Progression is offered once, as that.
  m.set('progression.actionFeatures', [{ id: 'f1', className: 'Sentinel', title: 'Second Wind', type: 'swift', cost: '1', steps: [] }]);
  const again = sessionShortcuts(m).filter((s) => s.title === 'Second Wind');
  assert.deepEqual(again.map((s) => s.key), ['class-feature:f1']);

  // The link picker on the Actions tab is grouped by kind and opens the search list.
  m.set('session', { ...sessionState(m), folded: { 'editor:0': false }, cards: [{ id: 'c', title: 'Violent Challenge', source: 'feature:Violent Challenge', type: 'move', cost: '1' }] });
  const html = renderActionsPanel(m);
  assert.match(html, /<select data-session-field="cards\.0\.source" data-search>/);
  assert.match(html, /<optgroup label="Class features">.*?<option value="feature:Violent Challenge"[^>]*>Violent Challenge \(Sentinel\)<\/option>/s);
  assert.equal(useSessionAction(m, sessionState(m).cards[0]), '');
}

// ---- A campaign may let temporary hit points from different sources stack.
{
  const m = fresh();
  m.setOffset('hp.total', '40');
  m.set('campaign.tempHpStack', true);
  const ward = { id: 'w', title: 'Ward', type: 'free', tempHp: '6' };
  assert.equal(useSessionAction(m, ward), '');
  assert.equal(useSessionAction(m, { id: 'x', title: 'Aid', type: 'free', tempHp: '3' }), '');
  assert.equal(m.hpState.temp, 9, 'two cards add');
  assert.equal(useSessionAction(m, ward), '');
  assert.equal(m.hpState.temp, 9, 'one card does not stack with itself');
  m.applyDamage(5);
  assert.equal(useSessionAction(m, ward), '');
  assert.equal(m.hpState.temp, 6, 'used again, it tops its own back up');

  // Buffs are a source each, renew each turn, and take their own away.
  m.set('buffs', [{ name: 'Berserking', on: true, turnTempHp: '4' }, { name: 'Vigor', on: true, turnTempHp: '2' }]);
  advanceTurn(m, true);
  assert.equal(m.hpState.temp, 12);
  advanceTurn(m, false);
  advanceTurn(m, true);
  assert.equal(m.hpState.temp, 12, 'renewed, not added again');
  switchBuff(m, m.data.buffs[0], false);
  assert.equal(m.hpState.temp, 8);

  // The + Temp button is one source of its own.
  m.grantTempHp(5);
  m.grantTempHp(5);
  assert.equal(m.hpState.temp, 13);

  // Once they are all gone, an old source starts again.
  m.applyDamage(13);
  assert.equal(useSessionAction(m, ward), '');
  assert.equal(m.hpState.temp, 6);

  // The rule off, nothing is kept by source and the highest stays.
  const plain = fresh();
  assert.equal(useSessionAction(plain, ward), '');
  assert.equal(useSessionAction(plain, { id: 'x', title: 'Aid', type: 'free', tempHp: '3' }), '');
  assert.equal(plain.hpState.temp, 6);
  assert.equal('tempBy' in plain.data.hp, false);
}

console.log('session gains: ok');
