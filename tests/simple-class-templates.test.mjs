/** Simple class templates across Vancian, Maneuvers, Akashic, Spheres and scope.
 *
 *  Run: node tests/simple-class-templates.test.mjs */
import { blankDocument } from '../app/js/convert.js';
import {
  Character, SIMPLE_AKASHIC_TEMPLATE, SIMPLE_MARTIAL_TEMPLATE, SIMPLE_PSIONIC_TABLES, SIMPLE_VANCIAN_TABLES,
  blankCastingClass, classEssenceTable, monsterManeuverProgression,
  psionicClassNames, psionicCurveTotals, psionicTables,
  setClassEssenceTables, setInitiatorClasses, setPowerCatalogue, setPsionicTables,
  setReferenceCatalogue, setSpellCatalogue, setVancianTables, setVeilCatalogue,
  simplePsionicPowers, simpleVancianRow, spellsAvailable, veilsAvailable,
} from '../app/js/model.js';
import { extractTextTables } from '../app/js/text.js';
import { akashicPanel, maneuversPanel, psionicsPanel, vancianPanel } from '../app/js/ui/panels/subsystems.js';
import { renderMartialPanel, renderMagicPanel, renderTemplatePanel } from '../app/js/ui/panels/combat.js';
import { formulaPlace } from '../app/js/ui/formula-places.js';
import {
  applyBlock, grantsForSimpleClass, normalizeBlock, psionicTablesFromTables, removeSimpleClassRow, sphereClassesFromTables,
  syncSimpleClassPick, syncSimpleTemplateName, templateGrantClasses, templateMissingSimpleClass,
} from '../app/js/extensions.js';
import { classNames } from '../app/js/ui/class-select.js';
import { registerPacks } from '../app/js/extension-runtime.js';
import { publishDocument } from '../app/js/publish.js';

let pass = 0;
let fail = 0;
const check = (label, actual, expected) => {
  if (JSON.stringify(actual) === JSON.stringify(expected)) pass++;
  else {
    fail++;
    console.log(`  FAIL ${label}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }
};
const reopen = (m) => new Character(JSON.parse(JSON.stringify(m.toJSON())));
const ctx = { view: { collapsed: {}, openCell: null, fold: {} } };

// Clean pack fixtures with made-up class names.
const nineRow = Array.from({ length: 20 }, (_, i) => [4, 2, i >= 2 ? 1 : null, i >= 4 ? 1 : null, i >= 6 ? 1 : null, i >= 8 ? 1 : null, i >= 10 ? 1 : null, i >= 12 ? 1 : null, i >= 14 ? 1 : null, i >= 16 ? 1 : null]);
const sixRow = Array.from({ length: 20 }, (_, i) => [4, 2, i >= 3 ? 1 : null, i >= 6 ? 1 : null, i >= 9 ? 1 : null, i >= 12 ? 1 : null, i >= 15 ? 1 : null, null, null, null]);

setVancianTables({
  classes: [
    { name: 'Runecaster', perDay: nineRow, known: null, bonus: null },
    { name: 'Spellblade', perDay: sixRow, known: null, bonus: null },
    { name: 'Channeler', perDay: nineRow, known: nineRow, bonus: null },
    { name: 'Cantor', perDay: sixRow, known: sixRow, bonus: null },
  ],
});
setSpellCatalogue({
  spells: [
    { name: 'Spark', classes: [{ name: 'Runecaster', level: 1 }] },
    { name: 'Chime', classes: [{ name: 'Cantor', level: 1 }] },
  ],
});
setInitiatorClasses([
  { name: 'Lancer', stat: 'Int', table: { known: [4, 5], readied: [3, 3], stances: [1, 2] } },
]);
setClassEssenceTables([
  { name: 'Weaver', essence: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] },
]);

console.log('Vancian simple class templates');
{
  // Prepared 9th table: every HD tier from 1 to 26.
  check('prepared 9th HD 1', simpleVancianRow('Simple prepared (9th)', 1).perDay, [2, 1, null, null, null, null, null, null, null, null]);
  check('prepared 9th HD 4', simpleVancianRow('Simple prepared (9th)', 4).perDay, [2, 2, 1, null, null, null, null, null, null, null]);
  check('prepared 9th HD 7', simpleVancianRow('Simple prepared (9th)', 7).perDay, [null, 2, 2, 1, null, null, null, null, null, null]);
  check('prepared 9th HD 13', simpleVancianRow('Simple prepared (9th)', 13).perDay, [null, null, null, 2, 2, 1, null, null, null, null]);
  check('prepared 9th HD 25', simpleVancianRow('Simple prepared (9th)', 25).perDay, [null, null, null, null, null, null, null, 2, 2, 1]);

  // Prepared 6th table.
  check('prepared 6th HD 4', simpleVancianRow('Simple prepared (6th)', 4).perDay, [2, 1, null, null, null, null, null, null, null, null]);
  check('prepared 6th HD 5', simpleVancianRow('Simple prepared (6th)', 5).perDay, [2, 2, 1, null, null, null, null, null, null, null]);
  check('prepared 6th HD 9', simpleVancianRow('Simple prepared (6th)', 9).perDay, [null, 2, 2, 1, null, null, null, null, null, null]);
  check('prepared 6th HD 21', simpleVancianRow('Simple prepared (6th)', 21).perDay, [null, null, null, null, 2, 2, 1, null, null, null]);

  // Spontaneous 9th table.
  check('spontaneous 9th HD 4', simpleVancianRow('Simple spontaneous (9th)', 4).known, [2, 1, null, null, null, null, null, null, null, null]);
  check('spontaneous 9th HD 5', simpleVancianRow('Simple spontaneous (9th)', 5).known, [2, 2, 1, null, null, null, null, null, null, null]);
  check('spontaneous 9th HD 8', simpleVancianRow('Simple spontaneous (9th)', 8).known, [null, 2, 2, 1, null, null, null, null, null, null]);
  check('spontaneous 9th HD 26', simpleVancianRow('Simple spontaneous (9th)', 26).known, [null, null, null, null, null, null, null, 2, 2, 1]);

  // Spontaneous 6th table.
  check('spontaneous 6th HD 4', simpleVancianRow('Simple spontaneous (6th)', 4).known, [2, 1, null, null, null, null, null, null, null, null]);
  check('spontaneous 6th HD 5', simpleVancianRow('Simple spontaneous (6th)', 5).known, [2, 2, 1, null, null, null, null, null, null, null]);
  check('spontaneous 6th HD 9', simpleVancianRow('Simple spontaneous (6th)', 9).known, [null, 2, 2, 1, null, null, null, null, null, null]);
  check('spontaneous 6th HD 21', simpleVancianRow('Simple spontaneous (6th)', 21).known, [null, null, null, null, 2, 2, 1, null, null, null]);

  // Auto-fill and recompute for prepared 9th.
  const c = new Character(blankDocument({ name: 'Vancian Template', level: 10 }));
  c.set('statsBuild.int.untyped', 16); // Int 26 (+8 mod): must NOT add bonus spell slots.
  c.listAdd('vancian.classes', blankCastingClass());
  c.setItem('vancian.classes', 0, 'name', 'Runecaster (simple template)');
  c.set('vancian.classes.0.stat', 'Int');
  const vc = c.data.vancian.classes[0];
  check('prepared template fills CL, slotTable and prep',
    [vc.casterLevelOverride, vc.slotType, vc.prep, vc.casterLevel, vc.slotTypeUnknown],
    ['level', 'Simple prepared (9th)', 'prepared', 10, false]);
  check('prepared HD 10 slots: top 3 levels only, no ability bonus',
    vc.spells.map((s) => s.slots),
    [null, null, 2, 2, 1, null, null, null, null, null]);
  check('prepared HD 10 abilityBonus is 0',
    vc.spells.every((s) => s.abilityBonus === 0), true);

  // Player can type optional lower-level (double dagger) slots.
  c.set('vancian.classes.0.spells.1.perDay', 2);
  check('manual lower-level slot works', c.data.vancian.classes[0].spells[1].slots, 2);

  // Spontaneous 6th auto-fill and 2 slots per known spell level.
  c.listAdd('vancian.classes', blankCastingClass());
  c.setItem('vancian.classes', 1, 'name', 'Cantor (simple template)');
  c.set('statsBuild.cha.untyped', 14); // Cha 24 (+7 mod)
  c.set('vancian.classes.1.stat', 'Cha');
  const sc = c.data.vancian.classes[1];
  check('spontaneous 6th fills slotTable and prep',
    [sc.slotType, sc.prep, sc.casterLevel],
    ['Simple spontaneous (6th)', 'spontaneous', 10]);
  check('spontaneous 6th HD 10 known',
    sc.spells.map((s) => s.knownCount),
    [null, 2, 2, 1, null, null, null, null, null, null]);
  check('spontaneous 6th HD 10 gets 2 slots per known level (no ability bonus)',
    sc.spells.map((s) => s.slots),
    [null, 2, 2, 2, null, null, null, null, null, null]);
  // Typing a lower-level known spell grants 2 slots at that level (or at-will for 0th).
  c.set('vancian.classes.1.spells.0.known', 2);
  check('typing level-0 known makes cantrips at-will', c.data.vancian.classes[1].spells[0].atWill, true);

  // Spontaneous 9th auto-fill.
  c.listAdd('vancian.classes', blankCastingClass());
  c.setItem('vancian.classes', 2, 'name', 'Channeler (simple template)');
  check('spontaneous 9th inferred', [c.data.vancian.classes[2].slotType, c.data.vancian.classes[2].prep],
    ['Simple spontaneous (9th)', 'spontaneous']);

  // Prepared 6th auto-fill and slots (top 3 levels only, no ability bonus).
  c.listAdd('vancian.classes', blankCastingClass());
  c.setItem('vancian.classes', 3, 'name', 'Spellblade (simple template)');
  c.set('vancian.classes.3.stat', 'Int');
  const p6 = c.data.vancian.classes[3];
  check('prepared 6th inferred', [p6.slotType, p6.prep, p6.casterLevel], ['Simple prepared (6th)', 'prepared', 10]);
  check('prepared 6th HD 10 slots', p6.spells.map((s) => s.slots), [null, 2, 2, 1, null, null, null, null, null, null]);

  // Spell list filtering recognizes simple template suffix.
  check('spellsAvailable strips simple template suffix',
    spellsAvailable({ classes: ['Runecaster (simple template)'] }).map((s) => s.name),
    ['Spark']);

  // UI renders optgroups and slot tables; reopen preserves state.
  c.listAdd('templates', { name: 'Feybound', features: [] });
  const html = vancianPanel(c, ctx);
  check('vancian panel renders simple class template optgroup', html.includes('Runecaster (simple template)'), true);
  check('vancian panel renders Templates optgroup', html.includes('Feybound'), true);
  check('vancian panel renders simple slot tables', SIMPLE_VANCIAN_TABLES.every((t) => html.includes(t)), true);
  const again = reopen(c);
  check('vancian simple template survives round-trip',
    [again.data.vancian.classes[0].casterLevel, again.data.vancian.classes[0].spells[4].slots, again.data.vancian.classes[1].spells[3].slots],
    [10, 1, 2]);
}

console.log('\nMartial (Path of War) simple class templates');
{
  const expected = [
    [0, { known: 0, readied: 0, stances: 0 }],
    [1, { known: 2, readied: 2, stances: 1 }],
    [3, { known: 2, readied: 2, stances: 1 }],
    [4, { known: 3, readied: 2, stances: 1 }],
    [7, { known: 4, readied: 3, stances: 2 }],
    [10, { known: 5, readied: 4, stances: 2 }],
    [13, { known: 6, readied: 4, stances: 3 }],
    [16, { known: 7, readied: 5, stances: 3 }],
    [19, { known: 8, readied: 6, stances: 4 }],
    [22, { known: 9, readied: 6, stances: 4 }],
    [25, { known: 10, readied: 7, stances: 5 }],
    [30, { known: 10, readied: 7, stances: 5 }],
  ];
  for (const [hd, want] of expected) {
    check(`Monster Maneuver Progression HD ${hd}`, monsterManeuverProgression(hd), want);
  }

  const c = new Character(blankDocument({ name: 'Martial Template', level: 11 }));
  c.set('statsBuild.int.untyped', 8); // Int 18 (+4)
  c.listAdd('maneuvers.sources', { name: 'Lancer (simple template)', known: '', readied: '', stances: '' });
  const k = c.data.maneuvers.calc;
  check('martial simple template fills counts from HD',
    [k.possibleManeuvers, k.possibleReadied, k.possibleStances],
    [5, 4, 2]);
  check('martial simple template sets initiator level to HD and inherits stat',
    [k.initiator.level, k.initiator.stat, k.initiator.mod],
    [11, 'Int', 4]);

  // Scaling up updates counts and IL live.
  c.set('identity.level', 17);
  check('leveling up updates counts and IL',
    [c.data.maneuvers.calc.possibleManeuvers, c.data.maneuvers.calc.possibleReadied,
      c.data.maneuvers.calc.possibleStances, c.data.maneuvers.calc.initiator.level],
    [7, 5, 3, 17]);

  // Manual override on one column wins over table.
  c.setItem('maneuvers.sources', 0, 'known', 'level');
  check('formula override replaces table column', c.data.maneuvers.calc.possibleManeuvers, 17);

  // Generic simple martial template works with no pack class name.
  const g = new Character(blankDocument({ name: 'Generic Martial', level: 8 }));
  g.listAdd('maneuvers.sources', { name: SIMPLE_MARTIAL_TEMPLATE, known: '', readied: '', stances: '' });
  check('generic martial template counts and IL',
    [g.data.maneuvers.calc.possibleManeuvers, g.data.maneuvers.calc.possibleReadied,
      g.data.maneuvers.calc.possibleStances, g.data.maneuvers.calc.initiator.level],
    [4, 3, 2, 8]);

  const html = maneuversPanel(c, ctx);
  check('maneuvers panel lists simple class template options',
    html.includes('Lancer (simple template)') && html.includes(SIMPLE_MARTIAL_TEMPLATE), true);
}

console.log('\nAkashic simple class templates');
{
  check('classEssenceTable strips simple template suffix', classEssenceTable('Weaver (simple template)')?.name, 'Weaver');
  setVeilCatalogue({
    veils: [
      { name: 'Woven Cloak', slot: 'Shoulders', classes: ['Weaver'] },
      { name: 'Storm Crown', slot: 'Storm', classes: ['Tempest'] },
    ],
  });
  check('veilsAvailable strips simple template suffix',
    veilsAvailable({ classes: ['Weaver (simple template)'] }).map((v) => v.name), ['Woven Cloak']);
  check('Simple akashic template unlocks any veil list',
    veilsAvailable({ classes: [SIMPLE_AKASHIC_TEMPLATE] }).map((v) => v.name), ['Storm Crown', 'Woven Cloak']);

  const c = new Character(blankDocument({ name: 'Akashic Template', level: 10 }));
  c.listAdd('akashic.classes', { name: '', mod: 'Wis', levelOverride: null, essence: null, essenceCap: 0, bonusCap: 0, added: true });
  c.setItem('akashic.classes', 0, 'name', 'Weaver (simple template)');
  const row = c.data.akashic.classes[0];
  check('akashic simple template fills level (HD)', row.levelOverride, 'level');
  check('akashic level and essence follow HD at 10', [row.level, row.essenceLevel, row.essenceNum], [10, 10, 10]);
  check('veilweaving level tracks template level', c.data.akashic.veilweaving.level, 10);

  // Custom formula override (e.g. max(1, level - 3) for martial veilweaving) works and clamps.
  c.setItem('akashic.classes', 0, 'levelOverride', 'max(1, level - 3)');
  check('custom level formula evaluates at HD 10', [c.data.akashic.classes[0].level, c.data.akashic.classes[0].essenceNum], [7, 7]);
  c.set('identity.level', 2);
  check('akashic level formula clamps to 1 at HD 2', [c.data.akashic.classes[0].level, c.data.akashic.classes[0].essenceNum], [1, 1]);

  // Generic Simple akashic template fills both Lvl and Essence with level.
  c.set('identity.level', 12);
  c.listAdd('akashic.classes', { name: '', mod: 'Cha', levelOverride: null, essence: null, essenceCap: 0, bonusCap: 0, added: true });
  c.setItem('akashic.classes', 1, 'name', SIMPLE_AKASHIC_TEMPLATE);
  check('generic akashic template fills level for Lvl and Essence',
    [c.data.akashic.classes[1].levelOverride, c.data.akashic.classes[1].essence,
      c.data.akashic.classes[1].level, c.data.akashic.classes[1].essenceNum],
    ['level', 'level', 12, 12]);

  // Formula audit and go-to place.
  const audit = c.audit().find((x) => x.place === 'akashicLevel:0');
  check('akashic level formula is audited', [audit?.formula, audit?.value, audit?.status], ['max(1, level - 3)', 9, 'ok']);
  check('akashic level go-to place resolves', formulaPlace(c, 'akashicLevel:0')?.tab, 'akashic');

  const html = akashicPanel(c, ctx);
  check('akashic panel renders simple template options',
    html.includes('Weaver (simple template)') && html.includes(SIMPLE_AKASHIC_TEMPLATE), true);
  check('akashic round-trip keeps formula', reopen(c).data.akashic.classes[0].levelOverride, 'max(1, level - 3)');
  const pub = publishDocument(c.toJSON());
  check('published akashic simple template cites base class essence',
    Array.isArray(pub.doc.akashic.classes[0].cited?.essence), true);
  setVeilCatalogue(null);
}

console.log('\nSpheres training, customized weapons and template.level scope');
{
  const c = new Character(blankDocument({ name: 'Spheres Template', level: 12 }));
  c.listAdd('templates', {
    name: 'Bladesmith Creature',
    features: [{ name: 'Scale', type: 'Ex', text: 'Effective level {= max(1, template.level - 6)}' }],
  });
  check('template.level equals character level', c.scope().template.level, 12);

  // Training class block with formula classLevelsOverride.
  c.listAdd('training.combat.classes', {
    name: 'Bladesmith Creature', type: null, talentsPerLevel: '3/4', mod1: null, mod2: null,
    classLevelsOverride: 'max(1, level - 6)',
    levels: Array.from({ length: 20 }, (_, i) => ({ level: i + 1, talent: null, sphere: null, notes: null })),
  });
  const cls = c.data.training.combat.classes[0];
  check('training classLevelsOverride evaluates formula', [cls.classLevels, cls.classLevelsCurrent], [6, 6]);
  const tAudit = c.audit().find((x) => x.place === 'trainingLevels:combat:0');
  check('training level formula is audited', [tAudit?.formula, tAudit?.value, tAudit?.status], ['max(1, level - 6)', 6, 'ok']);
  check('training level go-to place resolves', formulaPlace(c, 'trainingLevels:combat:0')?.tab, 'martial');

  // Customized weapons block attached to a template.
  c.listAdd('training.combat.customizations', {
    className: '', active: 0, sets: [],
    spec: { unit: 'weapon', sets: { start: 1, gainsAt: '10' }, talents: { start: 0, gainsAt: '5, +5' }, spheres: 'combat' },
  });
  c.setItem('training.combat.customizations', 0, 'className', 'Bladesmith Creature');
  const cust = c.data.training.combat.customizations[0];
  check('customization attached to template fills level formula',
    [cust.levelOverride, cust.classLevels, cust.setCount, cust.talentCount],
    ['level', 12, 2, 2]);
  const cAudit = c.audit().find((x) => x.place === 'customizationLevel:0');
  check('customization level formula is audited', [cAudit?.formula, cAudit?.value], ['level', 12]);
  check('customization level go-to place resolves', formulaPlace(c, 'customizationLevel:0')?.tab, 'martial');

  // Panels include Templates optgroup; saved JSON strips derived fields.
  c.listAdd('training.magic.classes', {
    name: '', type: null, talentsPerLevel: null, mod1: null, mod2: null,
    classLevelsOverride: null, levels: [],
  });
  check('combat panel lists template in class pickers', renderMartialPanel(c, ctx).includes('Bladesmith Creature'), true);
  check('magic panel lists template in class pickers', renderMagicPanel(c, ctx).includes('Bladesmith Creature'), true);
  const saved = c.toJSON();
  check('saved customization strips levelAuto and levelError',
    [saved.training.combat.customizations[0].levelAuto, saved.training.combat.customizations[0].levelError],
    [undefined, undefined]);
}

console.log('\nPsionic simple class templates');
{
  // 9th-level (2/2/1, 2/2/2 at 28+).
  check('psionic 9th HD 1', simplePsionicPowers('9th', 1), [2, 1, null, null, null, null, null, null, null, null]);
  check('psionic 9th HD 7', simplePsionicPowers('9th', 7), [null, 2, 2, 1, null, null, null, null, null, null]);
  check('psionic 9th HD 25', simplePsionicPowers('9th', 25), [null, null, null, null, null, null, null, 2, 2, 1]);
  check('psionic 9th HD 28', simplePsionicPowers('9th', 28), [null, null, null, null, null, null, null, 2, 2, 2]);

  // 9th-level reduced (1/1/1).
  check('psionic 9th-reduced HD 1', simplePsionicPowers('9th-reduced', 1), [1, 1, null, null, null, null, null, null, null, null]);
  check('psionic 9th-reduced HD 10', simplePsionicPowers('9th-reduced', 10), [null, null, 1, 1, 1, null, null, null, null, null]);
  check('psionic 9th-reduced HD 28', simplePsionicPowers('9th-reduced', 28), [null, null, null, null, null, null, null, 1, 1, 1]);

  // 6th-level (2/2/1, 2/2/2 at 25+).
  check('psionic 6th HD 4', simplePsionicPowers('6th', 4), [2, 1, null, null, null, null, null, null, null, null]);
  check('psionic 6th HD 9', simplePsionicPowers('6th', 9), [null, 2, 2, 1, null, null, null, null, null, null]);
  check('psionic 6th HD 21', simplePsionicPowers('6th', 21), [null, null, null, null, 2, 2, 1, null, null, null]);
  check('psionic 6th HD 25', simplePsionicPowers('6th', 25), [null, null, null, null, 2, 2, 2, null, null, null]);

  // Power points only.
  check('psionic none HD 10', simplePsionicPowers('none', 10), [null, null, null, null, null, null, null, null, null, null]);

  // Curves and powers catalogue inference (made-up class names).
  setPsionicTables({
    curves: [
      { total: 343, points: Array.from({ length: 20 }, (_, i) => (i + 1) * 10) },
      { total: 127, points: Array.from({ length: 20 }, (_, i) => (i + 1) * 5) },
      { total: 20, points: Array.from({ length: 20 }, (_, i) => i + 1) },
    ],
    classes: [
      { name: 'Mindbender', total: 343 },
      { name: 'Thoughtblade', total: 127 },
      { name: 'Shellguard', total: 20 },
    ],
  });
  setPowerCatalogue({
    powers: [
      { name: 'Mind Bolt', kind: 'power', classes: [{ name: 'Mindbender', level: 9 }] },
      { name: 'Blade Pulse', kind: 'power', classes: [{ name: 'Thoughtblade', level: 6 }] },
    ],
  });

  const c = new Character(blankDocument({ name: 'Psionic Templates', level: 10 }));
  c.set('statsBuild.int.untyped', 8); // Int 18 (+4)

  // 9th-level manifesting template.
  c.listAdd('psionics.classes', { name: '', stat: 'Int', stat2: '', curveTotal: 0, manifesterLevelOverride: null, pointsLevelOverride: null, powers: [] });
  c.setItem('psionics.classes', 0, 'name', 'Mindbender (simple template)');
  const m9 = c.data.psionics.classes[0];
  check('9th-level psionic template fills curve, ML, PP level and powers kind',
    [m9.curveTotal, m9.manifesterLevelOverride, m9.pointsLevelOverride, m9.simplePowers, m9.manifesterLevel, m9.pointsLevel],
    [343, 'level', 'floor(level / 2)', '9th', 10, 5]);
  check('9th-level simplePowersRow at HD 10', m9.simplePowersRow, [null, null, 2, 2, 1, null, null, null, null, null]);

  // 6th-level manifesting template.
  c.listAdd('psionics.classes', { name: '', stat: 'Int', stat2: '', curveTotal: 0, manifesterLevelOverride: null, pointsLevelOverride: null, powers: [] });
  c.setItem('psionics.classes', 1, 'name', 'Thoughtblade (simple template)');
  check('6th-level psionic template inferred',
    [c.data.psionics.classes[1].simplePowers, c.data.psionics.classes[1].simplePowersRow],
    ['6th', [null, 2, 2, 1, null, null, null, null, null, null]]);

  // Power-points-only template (no manifester level, still gains PP at half HD).
  c.listAdd('psionics.classes', { name: '', stat: 'Int', stat2: '', curveTotal: 0, manifesterLevelOverride: null, pointsLevelOverride: null, powers: [] });
  c.setItem('psionics.classes', 2, 'name', 'Shellguard (simple template)');
  const ppOnly = c.data.psionics.classes[2];
  check('power-points-only template sets ML 0 and still earns PP at half HD',
    [ppOnly.simplePowers, ppOnly.manifesterLevelOverride, ppOnly.manifesterLevel, ppOnly.pointsLevel, ppOnly.basePoints],
    ['none', 0, 0, 5, 5]);

  // Switching to reduced 9th (1/1/1) updates powers known and persists.
  c.set('psionics.classes.0.simplePowers', '9th-reduced');
  check('reduced 9th updates simplePowersRow', c.data.psionics.classes[0].simplePowersRow,
    [null, null, 1, 1, 1, null, null, null, null, null]);

  const html = psionicsPanel(c, ctx);
  check('psionics panel renders Template powers dropdown and Powers known lines',
    SIMPLE_PSIONIC_TABLES.every(([, label]) => html.includes(label))
    && html.includes('2nd: 1, 3rd: 1, 4th: 1 (3 total)')
    && html.includes('None (power points only)'),
    true);

  const saved = c.toJSON();
  check('simplePowersRow is stripped on save', 'simplePowersRow' in saved.psionics.classes[0], false);
  check('reopening preserves simplePowers', reopen(c).data.psionics.classes[0].simplePowers, '9th-reduced');

  // "<Class> Creature" naming (e.g. from a Template tab entry) triggers the exact same auto-fill.
  c.listAdd('psionics.classes', { name: '', stat: 'Int', stat2: '', curveTotal: 0, manifesterLevelOverride: null, pointsLevelOverride: null, powers: [] });
  c.setItem('psionics.classes', 3, 'name', 'Mindbender Creature');
  const cr = c.data.psionics.classes[3];
  check('psionic "<Class> Creature" fills curve, ML, PP level and powers kind',
    [cr.curveTotal, cr.manifesterLevelOverride, cr.pointsLevelOverride, cr.simplePowers, cr.manifesterLevel, cr.pointsLevel],
    [343, 'level', 'floor(level / 2)', '9th', 10, 5]);

  c.listAdd('vancian.classes', blankCastingClass());
  c.setItem('vancian.classes', 0, 'name', 'Runecaster Creature');
  check('vancian "<Class> Creature" fills CL, slotType and prep',
    [c.data.vancian.classes[0].casterLevelOverride, c.data.vancian.classes[0].slotType, c.data.vancian.classes[0].prep],
    ['level', 'Simple prepared (9th)', 'prepared']);

  c.listAdd('maneuvers.sources', { name: 'Lancer Creature', known: '', readied: '', stances: '' });
  check('martial "<Class> Creature" fills counts and initiator level',
    [c.data.maneuvers.calc.possibleManeuvers, c.data.maneuvers.calc.initiator.level, c.data.maneuvers.calc.initiator.stat],
    [5, 10, 'Int']);

  c.listAdd('akashic.classes', { name: '', mod: 'Cha', levelOverride: null, essence: null, essenceCap: 0, bonusCap: 0, added: true });
  c.setItem('akashic.classes', 0, 'name', 'Akashic Creature');
  check('Akashic Creature fills level for Lvl and Essence',
    [c.data.akashic.classes[0].levelOverride, c.data.akashic.classes[0].essence],
    ['level', 'level']);

  setPsionicTables(null);
  setPowerCatalogue(null);
}

console.log('\nOne-click template block grants and undo');
{
  const c = new Character(blankDocument({ name: 'One-Click', level: 10 }));
  c.set('statsBuild.int.untyped', 8); // Int 18 (+4)

  // Template with a Vancian grant adds the template, casting block, and shows both tabs in one undo step.
  const vBlock = normalizeBlock({
    kind: 'template',
    name: 'Runecaster Creature',
    group: 'Core',
    features: [{ name: 'Ability Scores', text: '+4 Intelligence {int.score += 4}' }],
    grants: [{ system: 'vancian', stat: 'Int', slotType: 'Simple prepared (9th)', prep: 'prepared', source: 'arcane', casterLevelOverride: 'level' }],
  });
  const vMsg = applyBlock(c, vBlock);
  check('vancian template grant message names Template and Vancian Magic', vMsg.includes('Template') && vMsg.includes('Vancian Magic'), true);
  check('vancian template grant adds casting block with all fields set',
    [c.data.vancian.classes.length, c.data.vancian.classes[0].name, c.data.vancian.classes[0].stat,
      c.data.vancian.classes[0].slotType, c.data.vancian.classes[0].casterLevel, c.data.vancian.classes[0].spells[4].slots],
    [1, 'Runecaster (simple template)', 'Int', 'Simple prepared (9th)', 10, 1]);
  check('vancian template grant shows Template and Vancian tabs',
    c.tabOrder().includes('template') && c.tabOrder().includes('vancian'), true);

  // One undo reverts template, casting block, and tab bar together.
  c.undo();
  check('one undo reverts entire template grant', [c.data.templates.length, c.data.vancian.classes.length], [0, 0]);

  // Multi-grant template (maneuvers + akashic) wires both subsystems at once.
  const dual = normalizeBlock({
    kind: 'template',
    name: 'Sovereign Creature',
    features: [{ name: 'Rule', text: 'Effective level {= max(1, level - 3)}' }],
    grants: [
      { system: 'maneuvers', stat: 'Cha' },
      { system: 'akashic', mod: 'Cha', levelOverride: 'max(1, level - 3)', essence: 'level - floor(level / 4)' },
    ],
  });
  applyBlock(c, dual);
  check('dual grant adds maneuver source and initiation stat',
    [c.data.maneuvers.sources[0].name, c.data.maneuvers.calc.possibleManeuvers, c.data.maneuvers.calc.initiator.level, c.data.maneuvers.initiationStat],
    ['Sovereign (simple template)', 5, 10, 'Cha']);
  check('dual grant adds akashic row with custom level and essence formulas',
    [c.data.akashic.classes[0].name, c.data.akashic.classes[0].level, c.data.akashic.classes[0].essenceNum],
    ['Sovereign (simple template)', 7, 8]);
  check('dual grant shows maneuvers and akashic tabs',
    c.tabOrder().includes('maneuvers') && c.tabOrder().includes('akashic'), true);

  // Psionic grant with explicit reduced powers and curve.
  setPsionicTables({
    curves: [{ total: 343, points: Array.from({ length: 20 }, (_, i) => (i + 1) * 10) }],
    classes: [{ name: 'Mindbender', total: 343 }],
  });
  const pBlock = normalizeBlock({
    kind: 'template',
    name: 'Mindbender Creature',
    features: [{ name: 'Ability Scores', text: '+4 Wisdom {wis.score += 4}' }],
    grants: [{ system: 'psionics', stat: 'Wis', curveTotal: 343, manifesterLevelOverride: 'level', pointsLevelOverride: 'floor(level / 2)', simplePowers: '9th-reduced' }],
  });
  applyBlock(c, pBlock);
  const ps = c.data.psionics.classes[0];
  check('psionic grant fills curve, stat, ML, PP level and reduced powers',
    [ps.name, ps.stat, ps.curveTotal, ps.manifesterLevel, ps.pointsLevel, ps.simplePowers, ps.simplePowersRow[4]],
    ['Mindbender (simple template)', 'Wis', 343, 10, 5, '9th-reduced', 1]);
  setPsionicTables(null);

  // Customization grant wires customized weapons block with level formula.
  const custBlock = normalizeBlock({
    kind: 'template',
    name: 'Bladesmith Creature',
    features: [{ name: 'Weapons', text: 'Customized weapons' }],
    grants: [{ system: 'customization', spec: { unit: 'weapon', sets: { start: 1, gainsAt: '10' }, talents: { start: 0, gainsAt: '5, +5' }, spheres: 'combat' }, levelOverride: 'level' }],
  });
  applyBlock(c, custBlock);
  const cust = c.data.training.combat.customizations[0];
  check('customization grant adds customized weapons block with sets and talents',
    [cust.className, cust.levelOverride, cust.setCount, cust.talentCount],
    ['Bladesmith (simple template)', 'level', 2, 2]);

  // Training grant wires Spheres combat/magic/guile training classes and shows their tabs.
  const trainBlock = normalizeBlock({
    kind: 'template',
    name: 'Spellblade Creature',
    features: [{ name: 'Style', text: 'Blends combat and magic.' }],
    grants: [
      { system: 'training', side: 'combat', classLevelsOverride: 'level' },
      { system: 'training', side: 'magic', classLevelsOverride: 'level' },
    ],
  });
  applyBlock(c, trainBlock);
  check('training grants add combat and magic blocks using simple template naming',
    [c.data.training.combat.classes.at(-1)?.name, c.data.training.magic.classes.at(-1)?.name,
      c.tabOrder().includes('martial'), c.tabOrder().includes('magic')],
    ['Spellblade (simple template)', 'Spellblade (simple template)', true, true]);

  // Template feature tables survive normalizeBlock, applyBlock, panel rendering, and round-trip.
  const tBlock = normalizeBlock({
    kind: 'template',
    name: 'Tabled Creature',
    features: [{
      name: 'Progression',
      text: 'Uses the table below.',
      tables: [{
        caption: 'Table: Test Progression',
        columns: ['HD', 'Known'],
        rows: [{ cells: ['1-3', '2'] }, { cells: ['4-6', '3'] }],
      }],
    }],
  });
  applyBlock(c, tBlock);
  const addedTmpl = c.data.templates.at(-1);
  check('template block preserves feature tables',
    [addedTmpl.features[0].tables.length, addedTmpl.features[0].tables[0].caption,
      addedTmpl.features[0].tables[0].columns, addedTmpl.features[0].tables[0].rows[1].cells],
    [1, 'Table: Test Progression', ['HD', 'Known'], ['4-6', '3']]);

  // renderTemplatePanel renders added templates and HTML tables cleanly.
  const html = renderTemplatePanel(c, { ...ctx, showCells: new Set() });
  check('template panel renders added templates and HTML tables',
    html.includes('Sovereign (simple template)') && html.includes('Table: Test Progression') && html.includes('<table class="tmpltable">'), true);
}

console.log('\nPsionic and Spheres simple template lists from catalogue packs');
{
  const ppRows = Array.from({ length: 20 }, (_, i) => `| ${i + 1}st | +${i} | +0 | +0 | +2 | — | ${(i + 1) * 5} |`).join('\n');
  const catPack = {
    format: 'character-sheet-extension',
    formatVersion: 1,
    id: 'cat-test-classes',
    name: 'Test Classes',
    provides: {
      catalogues: {
        catalogues: [{
          kind: 'class',
          entries: [
            {
              name: 'Mindseer',
              fields: [['System', 'Psionic']],
              text: `| Level | Base Attack Bonus | Fort | Ref | Will | Special | Power Points Per Day |\n${ppRows}`,
            },
            {
              name: 'Ironhand',
              fields: [['System', 'Spheres of Might']],
              text: '| Level | Base Attack Bonus | Combat Talents |\n| 1st | +1 | 1 |',
            },
            {
              name: 'Starweaver',
              fields: [['System', 'Spheres of Power']],
              text: '| Level | Base Attack Bonus | Magic Talents |\n| 1st | +0 | 2 |',
            },
            {
              name: 'Whisper',
              fields: [['System', 'Spheres of Guile']],
              text: '| Level | Base Attack Bonus | Any | Utility |\n| 1st | +0 | 1 | 1 |',
            },
          ],
        }],
      },
    },
    blocks: [],
  };

  const psOut = psionicTablesFromTables(catPack.provides);
  check('psionicTablesFromTables reads class and curve from catalogue pack',
    [psOut.classes, psOut.curves.length, psOut.curves[0]?.total, psOut.curves[0]?.points[19]],
    [[{ name: 'Mindseer', total: 100 }], 1, 100, 100]);

  const spOut = sphereClassesFromTables(catPack.provides);
  check('sphereClassesFromTables groups Spheres classes by side',
    spOut, { combat: ['Ironhand'], magic: ['Starweaver'], guile: ['Whisper'] });

  registerPacks([catPack]);
  const c = new Character(blankDocument({ name: 'Catalogue Picks', level: 8 }));
  c.listAdd('psionics.classes', { name: '', stat: 'Int', stat2: '', curveTotal: 0, manifesterLevelOverride: null, pointsLevelOverride: null, powers: [] });
  const psHtml = psionicsPanel(c, ctx);
  check('psionics picker offers catalogue psionic class as simple template',
    psHtml.includes('Mindseer (simple template)') && psHtml.includes('100 (Mindseer)'), true);
  c.setItem('psionics.classes', 0, 'name', 'Mindseer (simple template)');
  check('catalogue psionic simple template auto-fills curve, ML, PP level and powers',
    [c.data.psionics.classes[0].curveTotal, c.data.psionics.classes[0].manifesterLevel, c.data.psionics.classes[0].pointsLevel, c.data.psionics.classes[0].simplePowers],
    [100, 8, 4, '6th']);

  c.listAdd('training.combat.classes', { name: '', type: null, talentsPerLevel: null, mod1: null, mod2: null, classLevelsOverride: null, levels: [] });
  c.listAdd('training.magic.classes', { name: '', type: null, talentsPerLevel: null, mod1: null, mod2: null, classLevelsOverride: null, levels: [] });
  check('Martial Spheres picker offers Spheres of Might simple template',
    renderMartialPanel(c, ctx).includes('Ironhand (simple template)'), true);
  check('Magic Spheres picker offers Spheres of Power simple template',
    renderMagicPanel(c, ctx).includes('Starweaver (simple template)'), true);
  c.setItem('training.combat.classes', 0, 'name', 'Ironhand (simple template)');
  check('Spheres training simple template fills classLevelsOverride with level',
    c.data.training.combat.classes[0].classLevelsOverride, 'level');

  registerPacks([]);
}

console.log('\nBidirectional simple class template sync and orphan highlight');
{
  const dualBlock = normalizeBlock({
    kind: 'template',
    name: 'Sovereign Creature',
    features: [{ name: 'Veilweaving', text: 'Effective level {= max(1, level - 3)}.' }],
    grants: [
      { system: 'maneuvers', stat: 'Cha' },
      { system: 'akashic', mod: 'Cha', levelOverride: 'max(1, level - 3)', essence: 'level - floor(level / 4)' },
    ],
  });
  const nonSystemBlock = normalizeBlock({
    kind: 'template',
    name: 'Brawler Creature',
    features: [{ name: 'Rage', text: 'Fights harder.' }],
  });
  const blocks = [dualBlock, nonSystemBlock];

  // Picking a multi-system simple class on Maneuvers adds it to Akashic and Template.
  const c = new Character(blankDocument({ name: 'Sync Test', level: 10 }));
  c.listAdd('maneuvers.sources', { name: '', known: '', readied: '', stances: '' });
  syncSimpleClassPick(c, 'maneuvers.sources', 0, 'name', 'Sovereign (simple template)', blocks);
  check('maneuvers pick adds Sovereign to Template and Akashic with pack rules',
    [c.data.maneuvers.sources[0].name, c.data.akashic.classes[0]?.name, c.data.akashic.classes[0]?.level,
      c.data.templates[0]?.name, c.data.templates[0]?.features[0]?.name,
      c.tabOrder().includes('template'), c.tabOrder().includes('akashic')],
    ['Sovereign (simple template)', 'Sovereign (simple template)', 7,
      'Sovereign (simple template)', 'Veilweaving', true, true]);
  check('active multi-system template is not marked missing',
    templateMissingSimpleClass(c, c.data.templates[0], blocks), false);

  // Removing only one of the two systems keeps the template intact and not orphaned.
  removeSimpleClassRow(c, 'maneuvers.sources', 0);
  check('removing one system of a dual template keeps template while other system remains',
    [c.data.maneuvers.sources.length, c.data.akashic.classes.length, c.data.templates.length,
      templateMissingSimpleClass(c, c.data.templates[0], blocks)],
    [0, 1, 1, false]);

  // Removing the last system auto-deletes the template when untouched.
  removeSimpleClassRow(c, 'akashic.classes', 0);
  check('removing last matching system auto-deletes untouched template',
    [c.data.akashic.classes.length, c.data.templates.length], [0, 0]);

  // Vice versa: picking on Akashic adds it to Maneuvers and Template, and enriches Akashic.
  c.listAdd('akashic.classes', { name: '', mod: null, levelOverride: null, essence: null, essenceCap: 0, bonusCap: 0, added: true });
  syncSimpleClassPick(c, 'akashic.classes', 0, 'name', 'Sovereign (simple template)', blocks);
  check('akashic pick adds Maneuvers and Template and enriches Akashic overrides',
    [c.data.akashic.classes[0].name, c.data.akashic.classes[0].level, c.data.maneuvers.sources[0]?.name,
      c.data.templates[0]?.name, c.tabOrder().includes('maneuvers')],
    ['Sovereign (simple template)', 7, 'Sovereign (simple template)', 'Sovereign (simple template)', true]);

  // If the player edits the template, removing all matching systems keeps it and highlights it.
  c.listAdd('templates.0.features', { name: 'Custom Note', type: 'Ex', text: 'Player added this.', tables: [], children: [] });
  removeSimpleClassRow(c, 'maneuvers.sources', 0);
  removeSimpleClassRow(c, 'akashic.classes', 0);
  check('edited template is kept and marked missing when no matching simple class remains',
    [c.data.templates.length, templateMissingSimpleClass(c, c.data.templates[0], blocks)], [1, true]);
  const orphanHtml = renderTemplatePanel(c, { ...ctx, showCells: new Set() });
  check('template panel highlights edited orphan template with notice',
    orphanHtml.includes('tmpl-orphan') && orphanHtml.includes('No matching simple class applied.'), true);

  // Re-applying a matching simple class clears the highlight and does not duplicate the template.
  c.listAdd('maneuvers.sources', { name: '', known: '', readied: '', stances: '' });
  syncSimpleClassPick(c, 'maneuvers.sources', 0, 'name', 'Sovereign (simple template)', blocks);
  check('re-applying clears missing highlight without duplicating template',
    [c.data.templates.length, templateMissingSimpleClass(c, c.data.templates[0], blocks)], [1, false]);

  // Non-subsystem simple template is never marked missing.
  applyBlock(c, nonSystemBlock);
  check('non-subsystem simple template is never marked missing',
    templateMissingSimpleClass(c, c.data.templates.at(-1), blocks), false);

  // Manual rename on Template tab to a simple class template adds counterpart systems and shows tabs.
  const c2 = new Character(blankDocument({ name: 'Manual Rename', level: 8 }));
  c2.listAdd('templates', { tab: null, name: 'Template', link: null, approvalLink: null, features: [] });
  syncSimpleTemplateName(c2, 0, 'Sovereign (simple template)', blocks);
  check('manual template rename adds all counterpart systems and reveals their tabs',
    [c2.data.templates[0].name, c2.data.maneuvers.sources[0]?.name, c2.data.akashic.classes[0]?.name,
      c2.tabOrder().includes('maneuvers'), c2.tabOrder().includes('akashic')],
    ['Sovereign (simple template)', 'Sovereign (simple template)', 'Sovereign (simple template)', true, true]);
  c2.undo();
  check('one undo reverts manual template rename and its granted systems',
    [c2.data.templates[0].name, c2.data.maneuvers.sources.length, c2.data.akashic.classes.length],
    ['Template', 0, 0]);

  // Older template block without explicit grants still falls back to loaded catalog class tables.
  setInitiatorClasses([{ name: 'Vanguard', stat: 'Cha' }]);
  setClassEssenceTables([{ name: 'Vanguard', essence: Array(20).fill(1) }]);
  setPsionicTables({
    curves: [{ total: 128, points: Array.from({ length: 20 }, (_, i) => (i + 1) * 5) }],
    classes: [{ name: 'Drifter', total: 128 }, { name: 'Bladeborn', total: 0 }],
  });
  const legacyBlock = normalizeBlock({
    kind: 'template',
    name: 'Vanguard Creature',
    features: [{ name: 'Stance', text: 'Uses stances.' }],
  });
  check('grantsForSimpleClass falls back to catalog inference when pack block lacks grants',
    grantsForSimpleClass('Vanguard', [legacyBlock]),
    [{ system: 'maneuvers' }, { system: 'akashic' }]);
  check('catalog psionic inference skips zero-PP non-manifesting psionic classes',
    [grantsForSimpleClass('Drifter', []), grantsForSimpleClass('Bladeborn', [])],
    [[{ system: 'psionics' }], []]);
  const c3 = new Character(blankDocument({ name: 'Legacy Pack', level: 8 }));
  applyBlock(c3, legacyBlock);
  check('applyBlock falls back to catalog inference for legacy template block without grants',
    [c3.data.templates[0]?.name, c3.data.maneuvers.sources[0]?.name, c3.data.akashic.classes[0]?.name,
      c3.tabOrder().includes('maneuvers'), c3.tabOrder().includes('akashic')],
    ['Vanguard (simple template)', 'Vanguard (simple template)', 'Vanguard (simple template)', true, true]);
  setInitiatorClasses([]);
  setClassEssenceTables([]);
  setPsionicTables(null);

  // templateGrantClasses extracts base classes per system from loaded template blocks.
  check('templateGrantClasses returns base classes for each granted system',
    [templateGrantClasses(blocks, 'maneuvers'), templateGrantClasses(blocks, 'akashic'), templateGrantClasses(blocks, 'psionics')],
    [['Sovereign'], ['Sovereign'], []]);

  // Simple class templates in Spheres training blocks do not leak into classNames(model).
  const c4 = new Character(blankDocument({ name: 'No Leak', level: 6 }));
  c4.listAdd('classes', { name: 'Warrior', hd: 10, bab: 1, goodFort: true, skillRanks: 2 });
  c4.addGuileClass();
  syncSimpleClassPick(c4, 'training.guile.classes', 0, 'name', 'Whisper (simple template)', []);
  check('classNames excludes simple templates held in training blocks',
    classNames(c4), ['Warrior']);

  // Pipe tables in feature text or catalog monster templates extract into structured HTML tables.
  const pipeSample = [
    'Casts spells at CL {= level}.',
    '',
    'Table: Test Slots',
    'HD | 0 | 1st',
    '---|---:|---',
    '1-3 | 2 | 1',
    '4-6 | 2 | 2',
  ].join('\n');
  const extracted = extractTextTables(pipeSample);
  check('extractTextTables splits prose, caption, columns, and rows while skipping divider lines',
    [extracted.text, extracted.tables.length, extracted.tables[0].caption,
      extracted.tables[0].columns, extracted.tables[0].rows.map((r) => r.cells)],
    ['Casts spells at CL {= level}.', 1, 'Table: Test Slots', ['HD', '0', '1st'], [['1-3', '2', '1'], ['4-6', '2', '2']]]);
  const singlePipe = extractTextTables('Use choice A | B at 1st level.');
  check('extractTextTables ignores a single prose line containing a pipe',
    [singlePipe.text, singlePipe.tables.length], ['Use choice A | B at 1st level.', 0]);

  // Legacy template block with pipe table in text produces structured table on applyBlock and syncSimpleTemplateName.
  const pipeBlock = normalizeBlock({
    kind: 'template',
    name: 'Chronomancer Creature',
    features: [{ name: 'Spells', text: pipeSample }],
    grants: [{ system: 'vancian', stat: 'Int', slotType: 'Simple prepared (9th)', prep: 'prepared', source: 'arcane', casterLevelOverride: 'level' }],
  });
  check('normalizeBlock extracts pipe tables from template feature text',
    [pipeBlock.features[0].text, pipeBlock.features[0].tables.length, pipeBlock.features[0].tables[0].caption],
    ['Casts spells at CL {= level}.', 1, 'Table: Test Slots']);
  const c5 = new Character(blankDocument({ name: 'Rename Table', level: 8 }));
  c5.listAdd('templates', { tab: null, name: 'Template', link: null, approvalLink: null, features: [] });
  syncSimpleTemplateName(c5, 0, 'Chronomancer Creature', [pipeBlock]);
  const c5Html = renderTemplatePanel(c5, { ...ctx, showCells: new Set() });
  check('syncSimpleTemplateName populates blank template with pack features and HTML tables',
    [c5.data.templates[0].features.length, c5.data.templates[0].features[0].tables.length,
      c5Html.includes('<table class="tmpltable">') && c5Html.includes('Table: Test Slots')],
    [1, 1, true]);

  // Catalog monster template filled via note-fill converts pipe tables into structured HTML tables.
  setReferenceCatalogue({
    catalogues: [{
      kind: 'monster template',
      entries: [{ name: 'Starlight Creature', fields: [['Simple Template', 'Yes']], text: pipeSample }],
    }],
  });
  const c6 = new Character(blankDocument({ name: 'Catalog Table Fill', level: 6 }));
  c6.listAdd('templates', { tab: null, name: 'Starlight Creature', link: null, approvalLink: null, features: [] });
  c6.fillNotes('templates|templates', 0);
  const c6Html = renderTemplatePanel(c6, { ...ctx, showCells: new Set() });
  check('note-fill parses catalog monster template pipe tables into structured HTML tables',
    [c6.data.templates[0].features[0].text, c6.data.templates[0].features[0].tables.length,
      c6Html.includes('<table class="tmpltable">') && c6Html.includes('Table: Test Slots')],
    ['Casts spells at CL {= level}.', 1, true]);
  setReferenceCatalogue({ catalogues: [] });
}

console.log('\nPsionic curve extraction, sorting, and missing-curve notice');
{
  const tenLvlRows = Array.from({ length: 10 }, (_, i) => `| ${i + 1}st | +${i + 1} | +0 | +0 | +0 | — | ${(i + 1) * 7} |`).join('\n');
  const twentyLvl70 = Array.from({ length: 20 }, (_, i) => `| ${i + 1}st | +${i} | +0 | +0 | +0 | — | ${i === 19 ? 70 : i + 1} |`).join('\n');
  const twentyLvl128 = Array.from({ length: 20 }, (_, i) => `| ${i + 1}st | +${i} | +0 | +0 | +0 | — | ${i === 19 ? 128 : (i + 1) * 2} |`).join('\n');

  const prcPack = {
    format: 'character-sheet-extension',
    formatVersion: 1,
    id: 'test-psionic-prc-curves',
    name: 'Test Psionic Curves',
    provides: {
      catalogues: {
        catalogues: [
          {
            kind: 'prestige class',
            entries: [
              {
                name: 'Bladewarden',
                fields: [['System', 'Psionic']],
                text: `| Level | Base Attack Bonus | Fort | Ref | Will | Special | Power Points Per Day |\n${tenLvlRows}`,
              },
            ],
          },
          {
            kind: 'class',
            entries: [
              {
                name: 'Mindguard',
                fields: [['System', 'Psionic']],
                text: `| Level | Base Attack Bonus | Fort | Ref | Will | Special | Power Points Per Day |\n${twentyLvl70}`,
              },
              {
                name: 'Thoughtshaper',
                fields: [['System', 'Psionic']],
                text: `| Level | Base Attack Bonus | Fort | Ref | Will | Special | Power Points Per Day |\n${twentyLvl128}`,
              },
            ],
          },
        ],
      },
    },
    blocks: [],
  };

  const extracted = psionicTablesFromTables(prcPack.provides);
  check('10-level prestige class does not shadow 20-level curve of the same total',
    [extracted.curves.map((c) => c.total), extracted.curves.find((c) => c.total === 70)?.points[0], extracted.curves.find((c) => c.total === 70)?.points[19]],
    [[70, 128], 1, 70]);
  check('10-level prestige class keeps total 0 so it is not labeled on the 70 curve',
    extracted.classes,
    [{ name: 'Bladewarden', total: 0 }, { name: 'Mindguard', total: 70 }, { name: 'Thoughtshaper', total: 128 }]);

  // Explicit psionics pack + catalog pack: curves stay sorted ascending and classes alphabetical.
  const explicitPack = {
    format: 'character-sheet-extension',
    formatVersion: 1,
    id: 'test-psionic-explicit',
    name: 'Test Explicit Psionics',
    provides: {
      psionics: {
        curves: [
          { total: 0, points: Array(20).fill(0) },
          { total: 343, points: Array.from({ length: 20 }, (_, i) => (i + 1) * 15 + (i === 19 ? 43 : 0)) },
        ],
        classes: [{ name: 'Dreamweaver', total: 343 }],
      },
    },
    blocks: [],
  };

  registerPacks([explicitPack, prcPack]);
  check('registerPacks keeps merged psionic curves sorted ascending by total',
    psionicCurveTotals(), [0, 70, 128, 343]);
  check('registerPacks keeps merged psionic classes sorted and retains prestige class name',
    [psionicTables().classes.map((c) => `${c.name}:${c.total}`), psionicClassNames().includes('Bladewarden')],
    [['Bladewarden:0', 'Dreamweaver:343', 'Mindguard:70', 'Thoughtshaper:128'], true]);

  // Missing-curve notice directs player to active packs.
  registerPacks([]);
  const missingChar = new Character(blankDocument({ name: 'Missing Curve', level: 10 }));
  missingChar.listAdd('psionics.classes', {
    name: 'Dreamweaver', stat: 'Wis', stat2: '', curveTotal: 343,
    manifesterLevelOverride: 10, pointsLevelOverride: null, powers: [],
  });
  const warnHtml = psionicsPanel(missingChar, ctx);
  check('missing-curve notice explains the curve is not in the active packs',
    warnHtml.includes('No power point curve for') && warnHtml.includes('343') && warnHtml.includes('in the active packs'), true);

  // Curve dropdown keeps 0 compact as "0 (None)", caps long class lists, and enables search.
  setPsionicTables({
    curves: [
      { total: 0, points: Array(20).fill(0) },
      { total: 70, points: Array.from({ length: 20 }, (_, i) => (i === 19 ? 70 : i + 1)) },
    ],
    classes: [
      { name: 'ZeroOne', total: 0 },
      { name: 'ZeroTwo', total: 0 },
      { name: 'Alpha', total: 70 },
      { name: 'Beta', total: 70 },
      { name: 'Gamma', total: 70 },
      { name: 'Delta', total: 70 },
      { name: 'Epsilon', total: 70 },
      { name: 'Zeta', total: 70 },
    ],
  });
  const compactHtml = psionicsPanel(missingChar, ctx);
  check('curve 0 renders as "0 (None)" without listing zero-PP classes',
    [compactHtml.includes('>0 (None)<'), compactHtml.includes('0 (ZeroOne')],
    [true, false]);
  check('curves with more than four classes cap the label and put remaining names in title',
    compactHtml.includes('title="Epsilon, Zeta">70 (Alpha, Beta, Gamma, Delta, +2)</option>'), true);
  check('Points at 20 and Vancian Slot table selects are searchable',
    [/<select data-set="psionics\.classes\.0\.curveTotal"[^>]*data-search/.test(compactHtml),
      (() => {
        const vc = new Character(blankDocument({ name: 'Vancian Search', level: 5 }));
        vc.listAdd('vancian.classes', blankCastingClass());
        return /<select data-set="vancian\.classes\.0\.slotType"[^>]*data-search/.test(vancianPanel(vc, ctx));
      })()],
    [true, true]);
  setPsionicTables(null);
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
