/**
 * A minion from a pasted stat block: the parsed block's fields land on the
 * minion, and its stated totals are reached through the minion's own boxes.
 *
 *   node tests/minion-stat-block.test.mjs
 */
import { Character } from '../app/js/model.js';
import { blankDocument } from '../app/js/convert.js';
import { NOT_A_BLOCK, blockPreview, describeBlock, parseStatBlock } from '../app/js/monster/import.js';
import { minionFromBlock } from '../app/js/model/subsystems/minion-block.js';
import { companionPanel } from '../app/js/ui/panels/subsystems.js';

let passed = 0;
let failed = 0;
function check(name, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) passed++;
  else {
    failed++;
    console.log(`  FAIL ${name}\n       expected ${JSON.stringify(want)}\n       got      ${JSON.stringify(got)}`);
  }
}

const character = (campaign = {}) => {
  const doc = blankDocument({ name: 'Test', level: 8 });
  doc.campaign = { ...(doc.campaign || {}), ...campaign };
  return new Character(doc);
};

/** A made-up beast: natural attacks, a racial skill bonus, a feat that moves initiative. */
const HOUND = `Ashfang Hound CR 3
XP 800
NE Medium outsider (evil, extraplanar, fire)
Init +5; Senses darkvision 60 ft., scent; Perception +7
DEFENSE
AC 16, touch 11, flat-footed 15 (+1 Dex, +5 natural)
hp 30 (4d10+8)
Fort +6, Ref +5, Will +1
Immune fire
Weaknesses vulnerability to cold
OFFENSE
Speed 40 ft., climb 20 ft.
Melee bite +5 (1d8+1 plus 1d6 fire), 2 claws +0 (1d4)
Special Attacks breath weapon (10-ft. cone, 2d6 fire damage, Reflex DC 14 for half)
STATISTICS
Str 13, Dex 13, Con 15, Int 6, Wis 10, Cha 6
Base Atk +4; CMB +5; CMD 16 (20 vs. trip)
Feats Improved Initiative, Run
Skills Acrobatics +8, Perception +7, Stealth +13, Survival +7, Fortune-Telling +2; Racial Modifiers +5 Stealth
Languages Infernal (cannot speak)
SPECIAL ABILITIES
Ember Bite (Su) The hound's bite deals an extra 1d6 points of fire damage.
`;

/** A made-up undead soldier: no Con, armor and a shield, a weapon with iteratives, a ranged attack. */
const GUARD = `Barrow Guard CR 5
XP 1,600
LE Medium undead
Init +1; Senses darkvision 60 ft.; Perception +10
DEFENSE
AC 21, touch 12, flat-footed 20 (+6 armor, +1 deflection, +1 Dex, +1 natural, +2 shield)
hp 52 (8d8+16)
Fort +4, Ref +3, Will +8
DR 5/bludgeoning; Immune cold, undead traits
OFFENSE
Speed 30 ft.
Melee +1 longsword +10/+5 (1d8+4/19-20)
Ranged javelin +7 (1d6+3)
STATISTICS
Str 16, Dex 12, Con —, Int 10, Wis 14, Cha 15
Base Atk +6; CMB +9; CMD 21
Feats Power Attack, Weapon Focus (longsword)
Skills Intimidate +13, Perception +10
`;

console.log('a beast with natural attacks');
{
  const m = character();
  const block = parseStatBlock(HOUND);
  const b = m.addMinionFromBlock(block);
  const k = b.calc;
  check('it is a minion with its name, kind and size', [m.data.minion.length, b.id, b.name, b.creature, b.size],
    [1, 'minion', 'Ashfang Hound', 'outsider (evil, extraplanar, fire)', 'Medium']);
  check('its Hit Dice are its typed level', [b.levelOverride, k.level, k.hd], [4, 4, 4]);
  check('BAB equal to HD picks the full rate, with no typed box', [b.babRate, b.progression.bab, k.bab], ['full', '', 4]);
  check('natural armor goes in its box', b.progression.naturalArmor, 5);
  check('the scores are the base scores', ['str', 'dex', 'con', 'int', 'wis', 'cha'].map((a) => b.scores[a].base), [13, 13, 15, 6, 10, 6]);
  check('AC, touch and flat-footed match with no typed bonus', [k.ac, k.touch, k.flatFooted, b.ac], [16, 11, 15, { all: 0, touch: 0, ff: 0 }]);
  check('saves match: two good, one poor, no Misc', [k.saves.fort.total, k.saves.ref.total, k.saves.will.total, b.goodSaves,
    b.saves.fort.misc, b.saves.ref.misc, b.saves.will.misc], [6, 5, 1, { fort: true, ref: true, will: false }, 0, 0, 0]);
  check('hit points match: whole dice in HP per die, the rest in bonus max HP', [k.hpMax, b.hitDie, b.hpPerDie, b.hp.bonus], [30, 10, 5, 2]);
  check('initiative takes the difference as its bonus', [k.initiative, b.initBonus], [5, 4]);
  check('CMB and CMD match', [k.cmb, k.cmd, b.cmbOther, b.cmdOther], [5, 16, 0, 0]);
  check('each attack is a row', b.attacks.map((a) => [a.type, a.toHit, a.damage, a.crit, a.primary, a.bonus, a.qualities]), [
    ['Bite', 5, '1d8+1 plus 1d6 fire', '20/×2', null, 0, ''],
    ['Claw', 0, '1d4', '20/×2', 'secondary', 0, '2 attacks'],
  ]);
  check('speeds are rows', b.speeds.map((s) => [s.type, s.base]), [['Land', 40], ['Climb', 20]]);
  const skill = (name) => b.skills.filter((s) => s.name === name).map((s) => [s.ranks, s.misc, s.total])[0];
  check('skills match: ranks up to the HD, the rest in Misc', [skill('Acrobatics'), skill('Perception'), skill('Stealth')], [[4, 3, 8], [4, 3, 7], [4, 8, 13]]);
  check('a skill the list lacks is added', skill('Fortune-Telling'), [4, 0, 2]);
  check('feats are rows', b.feats.map((f) => f.name), ['Improved Initiative', 'Run']);
  check('immunities have their box', [b.immunities, b.dr, b.resistances], ['fire', '', '']);
  check('lines with no box go to Special qualities', ['Senses darkvision 60 ft., scent', 'Weaknesses vulnerability to cold',
    'Special attacks breath weapon', 'Languages Infernal (cannot speak)', 'CMD: 20 vs. trip', 'Ember Bite (Su) The hound\'s bite']
    .map((s) => b.specialQualities.includes(s)), [true, true, true, true, true, true]);
  check('and the rest to Notes', ['CR 3', 'Alignment: Neutral Evil'].map((s) => b.notes.includes(s)), [true, true]);

  check('it is one step back', m.undoLabel, 'Added Ashfang Hound from a stat block');
  m.undoLast();
  check('undo removes it', (m.data.minion || []).length, 0);
}

console.log('\nan undead soldier with armor and weapons');
{
  const m = character();
  m.addCompanion('minion');
  const b = m.addMinionFromBlock(parseStatBlock(GUARD));
  const k = b.calc;
  check('a second minion gets the next id', [m.data.minion.length, b.id], [2, 'minion2']);
  check('the three AC totals match through the three AC boxes', [k.ac, k.touch, k.flatFooted, b.ac], [21, 12, 20, { all: 1, touch: 0, ff: 8 }]);
  check('an undead\'s hit points use Charisma', [b.hpAbility, b.scores.con.base, k.hpMax, b.hpPerDie, b.hp.bonus], ['Cha', 10, 52, 4, 4]);
  check('the missing score is noted', b.specialQualities.includes('No score: Con'), true);
  check('BAB at three quarters needs no box', [b.babRate, b.progression.bab, k.bab], ['', '', 6]);
  check('saves match, with the difference in Misc', [k.saves.fort.total, k.saves.ref.total, k.saves.will.total], [4, 3, 8]);
  check('CMB and CMD match', [k.cmb, k.cmd], [9, 21]);
  check('a weapon is an Other row that names it', b.attacks.map((a) => [a.type, a.toHit, a.damage, a.crit, a.primary, a.qualities]), [
    ['Other', 10, '1d8+4', '19-20/×2', 'primary', 'longsword, +10/+5'],
    ['Other', 7, '1d6+3', '20/×2', 'primary', 'javelin, ranged'],
  ]);
  check('DR and immunities', [b.dr, b.immunities], ['5/bludgeoning', 'cold, undead traits']);
  check('a feat keeps what it names', b.feats.map((f) => f.name), ['Power Attack', 'Weapon Focus (longsword)']);
  // The tab shows the minion picked on its strip, as the Paste button leaves it.
  m.data.uiPrefs = { ...(m.data.uiPrefs || {}), activeCompanion: { minion: 1 } };
  const html = companionPanel(m, 'minion');
  check('the tab shows the pasted minion\'s numbers', ['Barrow Guard', 'data-action="minion-paste"'].map((s) => html.includes(s)), [true, true]);
  check('with no feat budget the Feats badge is the count alone', [html.includes('<h3>Feats <span class="badge">2</span>'), /Feats <span class="badge err">/.test(html)], [true, false]);
  m.set('minion.1.progression.feats', 1);
  check('with a budget it counts against it', companionPanel(m, 'minion').includes('<h3>Feats <span class="badge err">2 of 1</span>'), true);
}

console.log('\nthe campaign\'s hit point rule does not move a pasted total');
{
  const m = character({ companionFullHD: true });
  const b = m.addMinionFromBlock(parseStatBlock(HOUND));
  check('hit points still match', b.calc.hpMax, 30);
}

console.log('\na block missing lines');
{
  const { fields, fit } = minionFromBlock(parseStatBlock('Mote CR 1/2\nN Tiny ooze\nhp 5 (1d8+1)\nStr 3, Dex 14, Con 12, Int —, Wis 10, Cha 1\n'));
  check('what is not stated is not fitted', [fit.ac, fit.cmd, fit.saves, fit.attacks], [null, null, { fort: null, ref: null, will: null }, []]);
  check('and the fields keep the defaults', [fields.size, fields.levelOverride, fields.hitDie, fields.babRate, fields.speeds, fields.attacks], ['Tiny', 1, 8, '', [], []]);
  const m = character();
  const b = m.addMinionFromBlock(parseStatBlock('Mote CR 1/2\nN Tiny ooze\nhp 5 (1d8+1)\nStr 3, Dex 14, Con 12, Int —, Wis 10, Cha 1\n'));
  check('the minion is still made', [b.name, b.calc.hpMax, b.ac], ['Mote', 5, { all: 0, touch: 0, ff: 0 }]);
}

console.log('\nthe paste box');
{
  const read = blockPreview(parseStatBlock(HOUND));
  check('the preview names the creature and what was read', [read.ok, read.text.startsWith('Ashfang Hound: CR 3'), read.text.includes('4 HD')], [true, true, true]);
  const junk = parseStatBlock('hello there');
  check('text that is not a stat block is refused', [describeBlock(junk), blockPreview(junk).ok, NOT_A_BLOCK.startsWith('This is not a stat block.')], ['', false, true]);
  const m = character();
  check('an empty Minions tab offers both buttons', ['+ Add minion', 'Paste stat block'].map((s) => companionPanel(m, 'minion').includes(s)), [true, true]);
  check('the other tabs do not', companionPanel(m, 'eidolon').includes('minion-paste'), false);
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;
