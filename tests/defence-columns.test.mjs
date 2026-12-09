/** Bonus type columns on the Stats tab's Save and AC bonus tables.
 *  Run: node tests/defence-columns.test.mjs */
import { blankDocument } from '../app/js/convert.js';
import { Character, FORMULA_FIELDS } from '../app/js/model.js';
import { breakdown } from '../app/js/model/breakdown.js';
import { defenceColumnChoices, defenceColumnKey } from '../app/js/rules.js';
import { renderStatsPanel } from '../app/js/ui/panels/stats.js';
import { formulaPlace } from '../app/js/ui/formula-places.js';

let pass = 0;
let fail = 0;
const check = (label, actual, expected) => {
  if (JSON.stringify(actual) === JSON.stringify(expected)) pass++;
  else {
    fail++;
    console.log(`  FAIL ${label}\n    expected ${JSON.stringify(expected)}\n    got      ${JSON.stringify(actual)}`);
  }
};

const fresh = (level = 5) => new Character(blankDocument({ name: 'DefCols', level, createdAt: '2026-01-01T00:00:00' }));
const reopen = (m) => new Character(JSON.parse(JSON.stringify(m.toJSON())));
const tableHtml = (m, heading) => {
  const html = renderStatsPanel(m, {});
  const at = html.indexOf(heading);
  return at < 0 ? '' : html.slice(at).split('</table>')[0];
};
const headersOf = (html) => {
  const thead = (html.split('</thead>')[0] || '');
  return [...thead.matchAll(/<th[^>]*>([^<]+)<\/th>/g)].map((m) => m[1].trim()).filter(Boolean);
};

console.log('standard bonus types offered');
{
  const keys = (list) => list.map(([k]) => k);
  check('saves offers remaining standard save bonus types minus core columns',
    keys(defenceColumnChoices('saves')),
    ['alchemical', 'circumstance', 'competence', 'enhancement', 'morale', 'profane', 'sacred', 'untyped']);
  check('ac offers remaining standard AC bonus types minus core columns',
    keys(defenceColumnChoices('ac')),
    ['circumstance', 'morale', 'profane', 'sacred', 'size', 'untyped']);
  check('already-shown types are omitted from choices',
    keys(defenceColumnChoices('saves', ['morale', 'Sacred'])),
    ['alchemical', 'circumstance', 'competence', 'enhancement', 'profane', 'untyped']);
  check('defenceColumnKey identifies built-in keys and returns empty for custom names',
    [defenceColumnKey('saves', 'Luck'), defenceColumnKey('ac', 'Natural Armor'), defenceColumnKey('saves', 'Primordial')],
    ['luck', 'natural', '']);
}

console.log('default columns on a blank character');
{
  const m = fresh(5);
  check('blank sheet saves no defenceColumns key', 'defenceColumns' in m.toJSON(), false);
  check('saves shows default columns with ABP on',
    headersOf(tableHtml(m, 'Save bonuses')), ['Total', 'ABP', 'Res', 'Ins', 'Luck', 'Trt', 'Rac']);
  check('AC shows default columns with ABP on',
    headersOf(tableHtml(m, 'AC bonuses')), ['Total', 'ABP', 'Defl', 'ABP', 'ENat', 'Nat', 'Enh', 'Ddg', 'Ins', 'Luck']);
  check('read-only ABP inputs set size="1" so they do not expand to 20-character intrinsic width',
    tableHtml(m, 'Save bonuses').includes('<input type="text" size="1" class="ro"'), true);
  m.set('campaign.abp', false);
  check('saves shows default columns with ABP off',
    headersOf(tableHtml(m, 'Save bonuses')), ['Total', 'Res', 'Ins', 'Luck', 'Trt', 'Rac']);
  check('AC shows default columns with ABP off',
    headersOf(tableHtml(m, 'AC bonuses')), ['Total', 'Defl', 'ENat', 'Nat', 'Enh', 'Ddg', 'Ins', 'Luck']);
}

console.log('adding, editing, removing, and undoing standard bonus columns');
{
  const m = fresh(5);
  m.addDefenceColumn('saves', 'Morale');
  check('added Morale column appears in Save bonuses with a remove button', [
    headersOf(tableHtml(m, 'Save bonuses')).includes('Mor'),
    tableHtml(m, 'Save bonuses').includes('data-action="remove-defence-column"'),
  ], [true, true]);
  m.set('saves.will.bonuses.morale', 2);
  check('editing the added Morale cell moves Will', m.data.saves.will.total, 1 + 2);
  const reloaded = reopen(m);
  check('added column and value survive save and reload', [
    headersOf(tableHtml(reloaded, 'Save bonuses')).includes('Mor'),
    reloaded.data.saves.will.total,
  ], [true, 3]);

  m.removeDefenceColumn('saves', { key: 'morale' });
  check('removing Morale hides the column and clears its value', [
    headersOf(tableHtml(m, 'Save bonuses')).includes('Mor'),
    m.data.saves.will.bonuses.morale,
    m.data.saves.will.total,
  ], [false, 0, 1]);

  m.undoLast();
  check('undo restores the removed column and its value', [
    headersOf(tableHtml(m, 'Save bonuses')).includes('Mor'),
    m.data.saves.will.bonuses.morale,
    m.data.saves.will.total,
  ], [true, 2, 3]);

  // Existing sheets: any non-core save or AC column with a non-zero value or a
  // formula (even one that evaluates to 0 or errors) stays visible automatically,
  // without needing defenceColumns or re-adding, and survives reload and edits.
  const doc = JSON.parse(JSON.stringify(fresh(5).toJSON()));
  doc.saves.fortitude.bonuses.sacred = 2;
  doc.saves.reflex.bonuses.alchemical = -1;
  doc.saves.will.bonuses.morale = 'floor(level / 10)';     // resolves to 0 at level 5
  doc.saves.fortitude.bonuses.competence = 'unknown_var';  // invalid formula
  doc.saves.fortitude.bonuses.template = 1;
  doc.defenses.acBonuses.circumstance = 2;
  doc.defenses.acBonuses.size = -1;
  doc.defenses.acBonuses.untyped = 'floor(level / 10)';    // resolves to 0 at level 5
  const existing = new Character(doc);
  const saveHeads = headersOf(tableHtml(existing, 'Save bonuses'));
  const acHeads = headersOf(tableHtml(existing, 'AC bonuses'));
  check('existing non-zero and formula save columns show automatically without defenceColumns', [
    'defenceColumns' in existing.toJSON(),
    ['Sacr', 'Alch', 'Mor', 'Comp', 'Tmpl'].every((h) => saveHeads.includes(h)),
  ], [false, true]);
  check('existing non-zero and formula AC columns show automatically without defenceColumns',
    ['Circ', 'Size', 'Unt'].every((h) => acHeads.includes(h)), true);
  // Zeroing an existing non-core column during editing keeps it visible until removed with ×.
  existing.set('saves.fortitude.bonuses.sacred', 0);
  existing.set('defenses.acBonuses.circumstance', 0);
  check('editing an existing non-core column to 0 keeps the column present', [
    headersOf(tableHtml(existing, 'Save bonuses')).includes('Sacr'),
    headersOf(tableHtml(existing, 'AC bonuses')).includes('Circ'),
  ], [true, true]);
  const existingReloaded = reopen(existing);
  check('edited existing columns stay present after save and reload', [
    headersOf(tableHtml(existingReloaded, 'Save bonuses')).includes('Sacr'),
    headersOf(tableHtml(existingReloaded, 'AC bonuses')).includes('Circ'),
    headersOf(tableHtml(existingReloaded, 'Save bonuses')).includes('Mor'),
    headersOf(tableHtml(existingReloaded, 'AC bonuses')).includes('Unt'),
  ], [true, true, true, true]);
  existingReloaded.removeDefenceColumn('saves', { key: 'sacred' });
  check('removing with × hides the column once the player explicitly removes it',
    headersOf(tableHtml(existingReloaded, 'Save bonuses')).includes('Sacr'), false);
}

console.log('custom bonus type columns: totals, stacking, scope, breakdowns, and audit');
{
  const m = fresh(8);
  const will0 = m.data.saves.will.total;
  const ac0 = m.data.defenses.ac;
  const touch0 = m.data.defenses.touch;
  const ff0 = m.data.defenses.flatFooted;
  const cmd0 = m.data.defenses.cmd;

  m.addDefenceColumn('saves', 'Primordial');
  m.setItem('defenceColumns.saves', 0, 'will', 'floor(level / 4)');
  check('custom save column formula resolves and adds to Will', [
    m.data.defenceColumns.saves[0].resolved.will,
    m.data.saves.will.total,
    m.scope().saves.will.primordial,
  ], [2, will0 + 2, 2]);

  // Forwarded bonus of the same custom type stacks (only excess counts).
  m.data.formulaNotes = '{saves.will += 3 as primordial}';
  m.recompute();
  check('forwarded bonus of same custom type only adds the excess', m.data.saves.will.total, will0 + 3);
  m.data.formulaNotes = '';
  m.recompute();

  // Formula Audit and breakdown go-to place.
  const saveAudit = FORMULA_FIELDS.find((f) => f.key === 'saveCell').collect(m);
  check('custom save formula is listed in Formula Audit',
    saveAudit.some((r) => r.place === 'defenceCell:saves:0:will' && r.value === 2), true);
  check('formulaPlace locates custom defence cell on Stats tab',
    formulaPlace(m, 'defenceCell:saves:0:will')?.tab, 'stats');
  const willBd = breakdown(m, 'will');
  check('breakdown includes custom save column with its place',
    willBd.parts.some((p) => p.label === 'Primordial' && p.value === 2 && p.place === 'defenceCell:saves:0:will'), true);

  // Custom AC column: bonus adds to AC, touch, flat-footed, not CMD; penalty applies to CMD too.
  m.addDefenceColumn('ac', 'Primordial');
  m.setItem('defenceColumns.ac', 0, 'value', 2);
  check('positive custom AC bonus adds to AC, touch, flat-footed, not CMD', [
    m.data.defenses.ac, m.data.defenses.touch, m.data.defenses.flatFooted, m.data.defenses.cmd, m.scope().ac.primordial,
  ], [ac0 + 2, touch0 + 2, ff0 + 2, cmd0, 2]);

  m.setItem('defenceColumns.ac', 0, 'value', -2);
  check('negative custom AC penalty applies to CMD as well', [
    m.data.defenses.ac, m.data.defenses.cmd,
  ], [ac0 - 2, cmd0 - 2]);

  // Renaming a Custom column to a built-in bonus type moves its values cleanly onto the built-in row.
  const m3 = fresh(5);
  m3.addDefenceColumn('saves', 'Custom');
  m3.setItem('defenceColumns.saves', 0, 'reflex', 3);
  m3.setItem('defenceColumns.saves', 0, 'type', 'Sacred');
  check('renaming Custom to Sacred moves its value onto saves.reflex.bonuses.sacred', [
    m3.data.saves.reflex.bonuses.sacred,
    'reflex' in m3.data.defenceColumns.saves[0],
  ], [3, false]);
}

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
