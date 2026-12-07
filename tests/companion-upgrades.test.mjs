/**
 * Companion upgrades: progressions past 20th, level sources that add up, the
 * campaign's companion rules, traits, templates, cohorts and perks, and
 * minions.
 *
 *   node tests/companion-upgrades.test.mjs
 */
import { readFileSync } from 'node:fs';
import { Character, psionicPoints, setPsionicTables } from '../app/js/model.js';
import { blankDocument } from '../app/js/convert.js';
import {
  ANIMAL_COMPANION_TABLE, EIDOLON_TABLE, FAMILIAR_TABLE, abilityIncreaseLevels, companionBreakdown, companionLevelCap,
  companionRow, minionPreset,
} from '../app/js/companions.js';
import { campaignChanges, campaignName, campaignPreset } from '../app/js/model/campaign.js';
import { FORMULA_FIELDS } from '../app/js/model/reconcile.js';
import { companionPanel, psionicsPanel } from '../app/js/ui/panels/subsystems.js';
import { campaignPanel } from '../app/js/ui/panels/campaign.js';
import { formulaPlace } from '../app/js/ui/formula-places.js';
import { openCampaignGroups } from './fixtures.mjs';
// The panel with its groups open: they start folded.
const openPanel = (m, ctx) => campaignPanel(openCampaignGroups(m, campaignPanel), ctx);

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

/** A blank character at a level, with the campaign rules given. */
function character(level, campaign = {}) {
  const doc = blankDocument({ name: 'Test', level });
  doc.campaign = { ...(doc.campaign || {}), maxLevel: 60, ...campaign };
  const m = new Character(doc);
  if (m.data.identity.level !== level) m.set('identity.level', level);
  return m;
}
const sumOf = (w) => w.parts.reduce((n, x) => n + (Number(x.value) || 0), 0);
/** The formula boxes the audit lists, one row each. */
const fields = (m) => FORMULA_FIELDS.flatMap((entry) => entry.collect(m));
/** An object with its keys in order, so two rows compare by content. */
const sorted = (o) => Object.fromEntries(Object.keys(o).sort().map((k) => [k, o[k]]));

console.log('the closed forms reproduce the three tables');
for (let level = 1; level <= 20; level++) {
  for (const [kind, table] of [['familiar', FAMILIAR_TABLE], ['animalCompanion', ANIMAL_COMPANION_TABLE], ['eidolon', EIDOLON_TABLE]]) {
    check(`${kind} row ${level}`, sorted(companionRow(kind, level)), sorted(table[level - 1]));
  }
}

console.log('\npast 20th the progressions continue at the same rate');
check('animal companion 24: HD', companionRow('animalCompanion', 24).hd, 19);
check('animal companion 25: HD and its increase', [companionRow('animalCompanion', 25).hd, companionRow('animalCompanion', 25).special], [20, 'Ability score increase']);
check('animal companion 40', (({ hd, bab, naturalArmor, strDex, tricks }) => [hd, bab, naturalArmor, strDex, tricks])(companionRow('animalCompanion', 40)), [31, 23, 26, 13, 14]);
check('animal companion increases to 40', abilityIncreaseLevels('animalCompanion', 40), [4, 9, 14, 20, 25, 30, 36]);
check('eidolon increases to 40', abilityIncreaseLevels('eidolon', 40), [5, 10, 15, 21, 26, 31, 37]);
check('familiar 30', [companionRow('familiar', 30).naturalArmor, companionRow('familiar', 30).int], [15, 20]);

console.log('\nthe cap is 20 until the campaign lets companions pass it');
check('rule off', companionLevelCap('animalCompanion', { levelCap: 0 }), 20);
check('rule on, highest level 60', companionLevelCap('animalCompanion', { levelCap: 60 }), 60);
check('conjured keeps 40', companionLevelCap('conjured', { levelCap: 0 }), 40);
{
  const m = character(24);
  m.set('animalCompanion.0.name', 'Nebulus');
  m.set('animalCompanion.0.levelOverride', 24);
  check('typed 24, rule off: level 20', m.data.animalCompanion[0].calc.level, 20);
  m.set('campaign.companionsPast20', true);
  check('typed 24, rule on: level 24', m.data.animalCompanion[0].calc.level, 24);
  check('19 HD at 24th', m.data.animalCompanion[0].calc.hd, 19);
  m.set('animalCompanion.0.levelOverride', 25);
  check('a fifth increase row at 25th', m.data.animalCompanion[0].abilityIncreases.map((x) => x.level), [4, 9, 14, 20, 25]);
  const again = new Character(JSON.parse(JSON.stringify(m.toJSON())));
  check('the row is kept across a reload', again.data.animalCompanion[0].abilityIncreases.length, 5);
  m.set('familiar.0.name', 'Pip');
  check('a familiar follows the master past 20th', m.data.familiar[0].calc.level, 24);
  m.set('campaign.companionsPast20', false);
  check('and stops at 20th without the rule', m.data.familiar[0].calc.level, 20);
}

console.log('\nthe rule can be turned on in a campaign that stops at 20th');
{
  const m = character(20, { maxLevel: 20 });
  const box = () => /<input type="checkbox"[^>]*data-set="campaign\.companionsPast20"[^>]*>/.exec(openPanel(m, {}))?.[0] || '';
  check('the checkbox is there and not disabled', [box() !== '', / disabled/.test(box())], [true, false]);
  m.set('animalCompanion.0.name', 'Nebulus');
  m.listAdd('animalCompanion.0.levelSources', { label: 'Feat', formula: 24 });
  check('rule off: level 20', m.data.animalCompanion[0].calc.level, 20);
  m.set('campaign.companionsPast20', true);
  check('rule on: level 24', m.data.animalCompanion[0].calc.level, 24);
  check('Highest level shows no cap', /data-set="animalCompanion\.0\.levelMax"[^>]*placeholder="—"/.test(companionPanel(m, 'animalCompanion', {})), true);
  m.set('animalCompanion.0.levelMax', 22);
  check('the companion\'s own Highest level still caps it', m.data.animalCompanion[0].calc.level, 22);
}

console.log('\nlevel sources add up');
{
  const m = character(12, { companionsPast20: true });
  m.set('animalCompanion.0.name', 'Prism');
  m.set('animalCompanion.0.levelSource', 'handleAnimal');
  check('no ranks: level 0', m.data.animalCompanion[0].calc.level, 0);
  m.listAdd('animalCompanion.0.levelSources', { label: 'Animal Ally', formula: 'level - 3' });
  check('a formula row: 12 - 3', m.data.animalCompanion[0].calc.level, 9);
  m.listAdd('animalCompanion.0.levelSources', { label: 'Boon Companion', formula: 4 });
  check('two rows add: 9 + 4', m.data.animalCompanion[0].calc.level, 13);
  m.set('animalCompanion.0.levelMax', 'level');
  check('the Highest level box caps it at the character level', m.data.animalCompanion[0].calc.level, 12);
  const w = companionBreakdown('animalCompanion', m.data.animalCompanion[0], 'level');
  check('the level working adds up', sumOf(w), 12);
  check('and names each source', w.parts.map((x) => x.label).slice(0, 4), ['the master’s Handle Animal ranks', 'Animal Ally', 'Boon Companion', 'capped at 12']);
  m.set('animalCompanion.0.levelMax', '');
  m.set('animalCompanion.0.notes', '{animalCompanion.level += 2}');
  check('a note adds levels', m.data.animalCompanion[0].calc.level, 15);
  check('the working still adds up', sumOf(companionBreakdown('animalCompanion', m.data.animalCompanion[0], 'level')), 15);
  m.set('animalCompanion.0.levelOverride', 5);
  check('a typed level stands in for every source', m.data.animalCompanion[0].calc.level, 5);
  const place = formulaPlace(m, 'companionCell:animalCompanion:0:levelSources.0.formula');
  check('a source row is a place the Formulas tab can go to', place?.tab, 'animalCompanion');
  check('the row formula is listed for the audit', fields(m).some((r) => r.name === 'Prism (Animal Companion): Animal Ally levels'), true);
  const saved = JSON.parse(JSON.stringify(m.toJSON()));
  check('the formula is what is saved', saved.animalCompanion[0].levelSources[0].formula, 'level - 3');
}

console.log('\na companion nobody gave a level source saves no new lists');
{
  const m = character(5);
  const saved = JSON.parse(JSON.stringify(m.toJSON()));
  check('no levelSources, traits, templates, perks or minions', ['levelSources', 'traits', 'templates', 'perks']
    .filter((k) => k in saved.animalCompanion[0]).concat('minion' in saved ? ['minion'] : []), []);
}

console.log('\nthe campaign rules: BAB, hit points and the HD limit');
{
  const m = character(10);
  m.set('animalCompanion.0.name', 'Wolf');
  m.set('animalCompanion.0.levelOverride', 20);
  const b = () => m.data.animalCompanion[0].calc;
  check('16 HD, BAB 12 from the table', [b().hd, b().bab], [16, 12]);
  m.set('campaign.companionBabHD', true);
  check('BAB equals HD under the rule', b().bab, 16);
  check('no limit without the rule', [b().hd, b().hdLimit, b().hdLimitTook], [16, null, 0]);
  m.set('campaign.companionHdLimit', true);
  check('the limit is the master\'s level + 1 until one is typed: 11 HD at level 13', [b().hd, b().level, b().hdLimit, b().hdLimitTook], [11, 13, 11, 7]);
  check('and the level\'s working adds up', sumOf(companionBreakdown('animalCompanion', m.data.animalCompanion[0], 'level')), 13);
  check('the tab says so', companionPanel(m, 'animalCompanion', {}).includes('The campaign limits it to 11 HD.'), true);
  m.set('campaign.companionHdLimitIs', 'level + 3');
  check('a formula on the master\'s level: 13 HD', [b().hd, b().hdLimit], [13, 13]);
  m.set('campaign.companionHdLimitIs', 8);
  check('a number: 8 HD', b().hd, 8);
  const row = openPanel(m, {});
  check('the value box is on the rule\'s row', /data-set="campaign\.companionHdLimitIs" data-kind="expr-or-null"/.test(row), true);
  m.set('campaign.companionHdLimitIs', 'nosuchname + 1');
  check('a failing formula limits nothing', [b().hd, b().hdLimit], [16, null]);
  m.set('campaign.companionHdLimitIs', 'level + 3');
  check('the formula is in the Formula Audit', FORMULA_FIELDS.flatMap((f) => f.collect(m)).some((x) => x.name === 'Animal companion HD limit' && x.value === 13), true);
  check('and has a place to go to', !!formulaPlace(m, 'companionHdLimit'), true);
  check('the value travels in a rules file', campaignPreset(m.data).campaign.companionHdLimitIs, 'level + 3');
  m.set('campaign.companionHdLimitIs', null);
  m.set('animalCompanion.0.levelOverride', 12);
  check('10 HD is within the limit', [b().hd, b().hdLimitTook], [10, 0]);
  m.set('familiar.0.name', 'Pip');
  check('a familiar is not limited', m.data.familiar[0].calc.hdLimit, null);

  m.set('eidolon.0.name', 'Aspect');
  m.set('eidolon.0.levelOverride', 8);
  const e = () => m.data.eidolon[0].calc;
  check('eidolon: 8 a die', [e().hd, e().hpMax], [6, 48]);
  m.set('campaign.companionFullHD', true);
  check('eidolon: 10 a die under the rule', e().hpMax, 60);
  check('and the working adds up', sumOf(companionBreakdown('eidolon', m.data.eidolon[0], 'hp')), 60);
  check('the rules travel in a rules file', ['companionBabHD', 'companionHdLimit', 'companionFullHD'].every((k) => campaignPreset(m.data).campaign[k] === true), true);
}

console.log('\nhouse rules are marked with the campaign\'s name');
{
  const m = character(5);
  const count = (html, text) => html.split(`class="badge house" title="A house rule of this campaign">${text}<`).length - 1;
  check('six rows marked House rule', count(openPanel(m), 'House rule'), 6);
  m.set('campaign.name', 'Stonewake');
  check('named after the campaign', [campaignName(m.data), count(openPanel(m), 'Stonewake')], ['Stonewake', 6]);
  check('the name is not a changed rule', campaignChanges(m.data).includes('name'), false);
  check('the name travels in a rules file', campaignPreset(m.data).campaign.name, 'Stonewake');
}

console.log('\ntraits and templates on a companion');
{
  const m = character(8);
  m.set('animalCompanion.0.name', 'Prism');
  m.set('animalCompanion.0.levelOverride', 8);
  const will = () => m.data.animalCompanion[0].calc.saves.will.total;
  const before = will();
  m.listAdd('animalCompanion.0.traits', { source: '', name: 'Indomitable Faith', notes: '{animalCompanion.will += 1}' });
  check('a trait\'s note applies', will(), before + 1);
  check('and the jump finds it', formulaPlace(m, 'animalCompanion:trait:0')?.tab, 'animalCompanion');

  const str = () => m.data.animalCompanion[0].calc.scores.str;
  const base = str().total;
  m.listAdd('animalCompanion.0.templates', { name: 'Advanced', features: [{ name: 'Tougher', type: null, text: '{animalCompanion.str.score += 4}', tables: [], children: [] }] });
  check('a template ability\'s text applies', str().total, base + 4);
  m.set('animalCompanion.0.templates.0.type', 'simple class');
  m.set('animalCompanion.0.templates.0.abilityBonus', 'Str');
  check('a simple class template adds +4 to its ability', [str().total, str().template], [base + 8, 4]);
  check('the score working adds up', sumOf(companionBreakdown('animalCompanion', m.data.animalCompanion[0], 'str')), base + 8);
  check('its level is the Hit Dice', m.scope().animalCompanion.template.level, m.data.animalCompanion[0].calc.hd);
  check('the jump finds a template ability', formulaPlace(m, 'animalCompanion:template:0:0')?.tab, 'animalCompanion');
  m.listAdd('animalCompanion.0.templates.0.features', { name: 'Second', type: null, text: '', tables: [], children: [] });
  m.moveTemplateGroup('animalCompanion.0.templates.0', 1, 0);
  check('abilities reorder by the template\'s path', m.data.animalCompanion[0].templates[0].features.map((f) => f.name), ['Second', 'Tougher']);
  const html = companionPanel(m, 'animalCompanion');
  check('the tab draws the template with its path', html.includes('data-tdrop="animalCompanion.0.templates.0|0|-1"'), true);
  check('and the traits table', html.includes('data-item="animalCompanion.0.traits|0|name"'), true);
}

console.log('\ncohorts and leadership perks');
{
  const m = character(10);
  m.set('familiar.0.name', 'Pip');
  m.set('familiar.0.cohort', 'familiarCohort');
  const f = () => m.data.familiar[0].calc;
  check('nothing without the campaign\'s rule', [f().cohort, f().perkSlots, f().perksOffered], ['', 0, false]);
  check('and no picker', companionPanel(m, 'familiar').includes('.cohort"'), false);
  m.set('campaign.leadershipPerks', true);
  check('a Familiar Cohort at 10 HD: 5 perks, 5 feats', [f().cohort, f().perkSlots, f().featSlots], ['familiarCohort', 5, 5]);
  m.setItem('familiar.0.perks', 1, 'name', 'Additional Traits');
  check('typing into an open perk slot stores it', m.data.familiar[0].perks.map((x) => x.name), ['', 'Additional Traits']);
  const fort = () => m.data.familiar[0].calc.saves.fort.total;
  const before = fort();
  m.setItem('familiar.0.perks', 1, 'notes', '{familiar.fort += 2}');
  check('a perk\'s note applies', fort(), before + 2);
  m.setItem('familiar.0.perks', 6, 'name', 'Too Soon');
  check('nothing is stored past the slots', m.data.familiar[0].perks.length, 2);
  m.set('campaign.leadershipPerks', false);
  check('rule off: the perk no longer applies', fort(), before);

  m.set('campaign.leadershipPerks', true);
  m.set('animalCompanion.0.name', 'Rook');
  m.set('animalCompanion.0.levelOverride', 12);
  m.set('animalCompanion.0.scores.int.base', 2);
  m.set('animalCompanion.0.cohort', 'awakenedAnimal');
  const a = m.data.animalCompanion[0].calc;
  check('an Awakened Animal with 10 HD has a familiar\'s Intelligence', [a.hd, a.scores.int.total, a.perkSlots], [10, 10, 5]);
  const html = companionPanel(m, 'animalCompanion');
  check('the perks panel is drawn', html.includes('Leadership perks'), true);
}

console.log('\nminions');
{
  const m = character(9);
  check('a character starts with none', m.data.minion, undefined);
  check('the empty tab offers Add', companionPanel(m, 'minion').includes('data-action="companion-add" data-kind="minion"'), true);
  const b = m.addCompanion('minion');
  check('the first is `minion`', b.id, 'minion');
  const k = () => m.data.minion[0].calc;
  check('no source: level 0', k().level, 0);
  m.listAdd('minion.0.levelSources', { label: 'Reanimate', formula: 'level - 1' });
  check('level from a source row', k().level, 8);
  check('blank boxes: HD is the level, BAB three quarters, saves by HD', [k().hd, k().bab, k().saves.fort.base, k().saves.ref.base], [8, 6, 6, 2]);
  check('half the die + 1 a Hit Die', k().hpMax, 8 * 5);
  m.set('campaign.companionFullHD', true);
  check('the whole die under the campaign\'s rule', k().hpMax, 8 * 8);
  m.set('minion.0.hpPerDie', 4);
  check('or what the HP per die box says', k().hpMax, 32);
  m.set('minion.0.hpPerDie', '');

  m.applyMinionPreset(0, 'animalCompanion');
  check('the preset is formulas on the minion\'s own level', m.data.minion[0].progression.hd, 'minion.level + 1 - floor((minion.level + 1) / 4)');
  const row = companionRow('animalCompanion', 8);
  check('and gives an animal companion\'s numbers', [k().hd, k().bab, k().tableNatural, k().ranksAllowed, k().featsAllowed],
    [row.hd, row.bab, row.naturalArmor, row.skills, row.feats]);
  m.setItem('minion.0.levelSources', 0, 'formula', 'level + 3');
  const row12 = companionRow('animalCompanion', 12);
  check('a level change reaches every box in the same recompute', [k().level, k().hd, k().bab, k().tableNatural], [12, row12.hd, row12.bab, row12.naturalArmor]);
  for (const preset of ['eidolon', 'conjured']) {
    m.applyMinionPreset(0, preset);
    const want = companionRow(preset, 12);
    check(`${preset} preset`, [k().hd, k().bab, k().saves.fort.base, k().featsAllowed], [want.hd, want.bab, want.goodSave, want.feats]);
  }
  check('one undo puts the boxes back', (m.undo(), m.data.minion[0].progression.bab), 'minion.hd');
  m.applyMinionPreset(0, 'typed');
  check('Clear empties them', Object.values(m.data.minion[0].progression).every((v) => v === ''), true);
  check('no preset by that name', minionPreset('minion', 'dragon'), null);

  m.set('minion.0.hitDie', 8);
  m.set('minion.0.progression.hd', 3);
  m.set('minion.0.copies', 4);
  m.set('minion.0.copyDamage.1', 5);
  check('copies each keep their damage', k().copyHp, [24, 24, 19, 24]);
  check('formulas read the minion', [m.scope().minion.hd, m.scope().minion.copies], [3, 4]);
  m.set('minionHdLimit', '2 * level');
  check('the HD limit counts copies', [m.minionTotals.used, m.minionTotals.limit.value], [12, 18]);
  m.addCompanion('minion');
  m.listAdd('minion.1.levelSources', { label: '', formula: 7 });
  check('across every minion', m.minionTotals.used, 19);
  check('the second is `minion2`', m.data.minion[1].id, 'minion2');
  const html = companionPanel(m, 'minion');
  check('over the limit is marked', html.includes('<span class="badge err">19 of 18 HD</span>'), true);
  check('the limit is listed for the audit', fields(m).some((r) => r.place === 'minionHdLimit'), true);
  const again = new Character(JSON.parse(JSON.stringify(m.toJSON())));
  check('minions survive a reload', [again.data.minion.length, again.data.minion[0].calc.copyHp, again.minionTotals.used], [2, [24, 24, 19, 24], 19]);
  m.rest('day');
  check('a new day heals every copy', k().copyHp, [24, 24, 24, 24]);
  m.listRemove('minion', 1);
  m.listRemove('minion', 0);
  check('the last one can be removed', [m.data.minion.length, companionPanel(m, 'minion').includes('+ Add minion')], [0, true]);
}

console.log('\na manifesting block named as a simple class template');
{
  setPsionicTables(JSON.parse(readFileSync('tests/fixtures/public/packs/psionic-manifesting-tables.json', 'utf8')).provides.psionics);
  const m = character(14);
  m.listAdd('psionics.classes', { name: '', stat: 'Int', stat2: '', curveTotal: 0, manifesterLevelOverride: null, powers: [] });
  const html = psionicsPanel(m, {});
  check('the picker offers the classes as templates', html.includes('<optgroup label="Simple class template">')
    && html.includes('<option value="Psion (simple template)"'), true);
  m.setItem('psionics.classes', 0, 'name', 'Psion (simple template)');
  const p = m.data.psionics.classes[0];
  check('its boxes are filled', [p.curveTotal, p.manifesterLevelOverride, p.pointsLevelOverride], [343, 'level', 'floor(level / 2)']);
  check('manifester level is the level, power points are a psion\'s at half', [p.manifesterLevel, p.pointsLevel, p.basePoints], [14, 7, psionicPoints(343, 7)]);
  m.set('psionics.classes.0.pointsLevelOverride', 3);
  m.setItem('psionics.classes', 0, 'name', 'Wilder (simple template)');
  check('a typed box is kept when the name changes', m.data.psionics.classes[0].pointsLevelOverride, 3);
  m.listAdd('psionics.classes', { name: '', stat: 'Int', stat2: '', curveTotal: 0, manifesterLevelOverride: null, powers: [] });
  m.setItem('psionics.classes', 1, 'name', 'Psion');
  check('a class of the character\'s own fills nothing', m.data.psionics.classes[1].manifesterLevelOverride, null);
  setPsionicTables(null);
}

console.log('\nthe level override, master level penalty and base scores take formulas');
{
  const m = character(14);
  const ac = () => m.data.animalCompanion[0];
  m.listAdd('animalCompanion.0.levelSources', { label: 'Feat', formula: 5 });
  m.set('animalCompanion.0.levelOverride', 'level - 4');
  check('a level override formula sets the level', ac().calc.level, 10);
  check('what was typed is kept', ac().levelOverride, 'level - 4');
  m.set('animalCompanion.0.masterLevelPenalty', 'floor(level / 5)');
  check('a penalty formula comes off it', [ac().calc.level, ac().calc.typed.masterLevelPenalty.value], [8, 2]);
  m.set('animalCompanion.0.levelOverride', 'nosuchname + 1');
  check('a failing override leaves the level to its sources', [ac().calc.level, !!ac().calc.typed.levelOverride.error], [3, true]);
  m.set('animalCompanion.0.levelOverride', null);
  m.set('animalCompanion.0.scores.str.base', '10 + 3');
  check('a base score formula is the base', ac().calc.scores.str.base, 13);
  const html = companionPanel(m, 'animalCompanion', {});
  check('the three are formula boxes', ['levelOverride', 'masterLevelPenalty', 'scores.str.base']
    .map((k) => new RegExp(`type="text"[^>]*data-set="animalCompanion\\.0\\.${k.replaceAll('.', '\\.')}"\\s+data-kind="expr`).test(html)), [true, true, true]);
  check('a box whose blank means something saves a blank when emptied',
    /data-set="animalCompanion\.0\.levelMax"\s+data-kind="expr-or-null"/.test(html), true);
  const audited = FORMULA_FIELDS.flatMap((f) => f.collect(m)).map((x) => x.name);
  check('and they are in the Formula Audit', ['Master level penalty', 'Str base'].map((n) => audited.some((x) => x.endsWith(n))), [true, true]);

  m.set('conjured.0.scores.int.base', 'nosuchname');
  check('a failing base score on a conjured companion uses its form', m.data.conjured[0].calc.scores.int.base, 10);
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;
