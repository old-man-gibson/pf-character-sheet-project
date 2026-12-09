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
  check('saves offers all standard save bonus types minus core resistance',
    keys(defenceColumnChoices('saves')),
    ['alchemical', 'circumstance', 'competence', 'enhancement', 'insight', 'luck', 'morale', 'profane', 'racial', 'sacred', 'trait', 'untyped']);
  check('ac offers all standard AC bonus types minus core deflection/natural/dodge',
    keys(defenceColumnChoices('ac')),
    ['circumstance', 'enhancement', 'insight', 'luck', 'morale', 'profane', 'sacred', 'size', 'untyped']);
  check('already-shown types are omitted from choices',
    keys(defenceColumnChoices('saves', ['luck', 'Sacred'])),
    ['alchemical', 'circumstance', 'competence', 'enhancement', 'insight', 'morale', 'profane', 'racial', 'trait', 'untyped']);
  check('defenceColumnKey identifies built-in keys and returns empty for custom names',
    [defenceColumnKey('saves', 'Luck'), defenceColumnKey('ac', 'Natural Armor'), defenceColumnKey('saves', 'Primordial')],
    ['luck', 'natural', '']);
}

console.log('default columns on a blank character');
{
  const m = fresh(5);
  check('blank sheet saves no defenceColumns key', 'defenceColumns' in m.toJSON(), false);
  check('saves shows only Total, ABP, and Res with ABP on',
    headersOf(tableHtml(m, 'Save bonuses')), ['Total', 'ABP', 'Res']);
  check('AC shows only Total, ABP, Defl, ABP, ENat, Nat, and Ddg with ABP on',
    headersOf(tableHtml(m, 'AC bonuses')), ['Total', 'ABP', 'Defl', 'ABP', 'ENat', 'Nat', 'Ddg']);
  check('read-only ABP inputs set size="1" so they do not expand to 20-character intrinsic width',
    tableHtml(m, 'Save bonuses').includes('<input type="text" size="1" class="ro"'), true);
  m.set('campaign.abp', false);
  check('saves shows only Total and Res with ABP off',
    headersOf(tableHtml(m, 'Save bonuses')), ['Total', 'Res']);
  check('AC shows only Total, Defl, ENat, Nat, and Ddg with ABP off',
    headersOf(tableHtml(m, 'AC bonuses')), ['Total', 'Defl', 'ENat', 'Nat', 'Ddg']);
}

console.log('adding, editing, removing, and undoing standard bonus columns');
{
  const m = fresh(5);
  m.addDefenceColumn('saves', 'Luck');
  check('added Luck column appears in Save bonuses with a remove button', [
    headersOf(tableHtml(m, 'Save bonuses')).includes('Luck'),
    tableHtml(m, 'Save bonuses').includes('data-action="remove-defence-column"'),
  ], [true, true]);
  m.set('saves.will.bonuses.luck', 2);
  check('editing the added Luck cell moves Will', m.data.saves.will.total, 1 + 2);
  const reloaded = reopen(m);
  check('added column and value survive save and reload', [
    headersOf(tableHtml(reloaded, 'Save bonuses')).includes('Luck'),
    reloaded.data.saves.will.total,
  ], [true, 3]);

  m.removeDefenceColumn('saves', { key: 'luck' });
  check('removing Luck hides the column and clears its value', [
    headersOf(tableHtml(m, 'Save bonuses')).includes('Luck'),
    m.data.saves.will.bonuses.luck,
    m.data.saves.will.total,
  ], [false, 0, 1]);

  m.undoLast();
  check('undo restores the removed column and its value', [
    headersOf(tableHtml(m, 'Save bonuses')).includes('Luck'),
    m.data.saves.will.bonuses.luck,
    m.data.saves.will.total,
  ], [true, 2, 3]);

  // Existing non-zero non-core columns stay visible automatically.
  const m2 = fresh(5);
  m2.set('saves.fortitude.bonuses.trait', 1);
  m2.set('defenses.acBonuses.circumstance', 2);
  check('existing non-zero non-core columns show automatically', [
    headersOf(tableHtml(m2, 'Save bonuses')).includes('Trt'),
    headersOf(tableHtml(m2, 'AC bonuses')).includes('Circ'),
  ], [true, true]);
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
