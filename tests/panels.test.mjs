/** Renders every panel module for every character, and fails if one throws.
 *
 *  This is the cheapest possible check on `app/js/ui/panels/*`, and it exists
 *  because the alternative was nothing: the panels are string builders that
 *  take `(model, ctx)` and touch no DOM at all, so Node can run them, and
 *  until this file none of the suites did. What that cost, once: a helper in
 *  `ui/prose.js` that shadowed the module function it meant to call recursed
 *  until the stack gave out, every panel holding a `{…}` formula threw on
 *  render, and because `#render()` builds the whole shadow root in one go, the
 *  tab simply stopped opening. No error reached the page. This suite fails in
 *  five lines of output instead.
 *
 *  It checks that a panel renders, not that it renders *correctly* — that
 *  still wants `tools/panel-snapshot.js` in a browser. Every tab's panel is a
 *  module now; the ⚙ manager's tab lists are the element's to work out, so it
 *  is drawn here with empty ones.
 *
 *  Every character is swept four times: folds shut and folds open, in each of
 *  the two view modes. The open pass is not thoroughness for its own sake — a
 *  branch that runs only while something is expanded is invisible to the shut
 *  one, which is how `ctx.dashArrangePanel()` reached players and took the
 *  whole Overview down for anyone who clicked *Arrange cards*.
 *
 *  Runs everywhere: the roster it sweeps is the private one when it is there
 *  and the committed public fixture otherwise, plus a blank sheet, a
 *  character with a formula in every kind of prose field and one with a
 *  formula and an address in every grid of workbook cells, built here.
 *
 *  Run: node tests/panels.test.mjs */
import { blankDocument } from '../app/js/convert.js';
import { Character, setOptionCatalogues } from '../app/js/model.js';
import { hasFixtures, fixtureIds, loadCharacter } from './fixtures.mjs';
import * as overview from '../app/js/ui/panels/overview.js';
import * as actions from '../app/js/ui/panels/actions.js';
import * as combat from '../app/js/ui/panels/combat.js';
import * as guile from '../app/js/ui/panels/guile.js';
import * as subsystems from '../app/js/ui/panels/subsystems.js';
import * as lore from '../app/js/ui/panels/lore.js';
import * as admin from '../app/js/ui/panels/admin.js';
import * as gear from '../app/js/ui/panels/gear.js';
import * as trackers from '../app/js/ui/panels/trackers.js';
import * as feats from '../app/js/ui/panels/feats.js';
import * as techniques from '../app/js/ui/panels/techniques.js';
import * as manager from '../app/js/ui/panels/manager.js';
import * as wizard from '../app/js/ui/panels/wizard.js';
import { renderStatsPanel } from '../app/js/ui/panels/stats.js';
import { renderSkillsPanel, skillRowIndices } from '../app/js/ui/panels/skills.js';
import { prose, renderedProse } from '../app/js/ui/prose.js';
import * as statBlock from '../app/js/monster/panel.js';
import { blankDraft, blankTrackerDraft, blankView } from '../app/js/ui/view-state.js';
import { foldValue } from '../app/js/ui/folds.js';
import { hasTokens } from '../app/js/inline.js';
import { hasLink } from '../app/js/ui/links.js';
import { portraitCss, portraitFrame, portraitHtml } from '../app/js/ui/html.js';

let pass = 0;
let fail = 0;
const check = (label, actual, expected) => {
  if (JSON.stringify(actual) === JSON.stringify(expected)) pass++;
  else {
    fail++;
    console.log(`  FAIL ${label}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }
};
const ok = (label, actual) => check(label, !!actual, true);

/**
 * The view a sheet opens on -- every fold shut, nothing armed, nothing typed --
 * from ui/view-state.js, which is where the element gets its own. The ⚙
 * manager's tab lists are the element's to work out, so they are drawn empty.
 */
const shutCtx = () => ({ ...blankView(), tabEntries: [], barEntries: [] });

/**
 * The same state with every fold open, which is the half the shut sweep can
 * never reach: a branch that only runs while something is expanded renders on
 * nobody's first look at the tab, so a mistake in one ships. That is exactly
 * what happened to the dashboard's card arranger -- `ctx.dashArrangePanel()`
 * for a function that was never on the ctx -- and the tab would not draw at
 * all for anyone who clicked Arrange cards.
 *
 * The lookups are answered rather than populated: a `has()` that always says
 * yes forces every branch keyed on one open without this file having to know
 * the table names, post ids and tracker ids each panel invents. The keys
 * matched with `===` do have to be real, so they are read off the character.
 */
const openCtx = (model) => {
  const d = model.data;
  const yes = { has: () => true, get: () => true, size: 1 };
  const disc = (d.maneuvers?.disciplines || [])[0];
  const firstManeuver = (disc?.entries || [])[0];
  return {
    ...shutCtx(),
    condPickerOpen: true,
    dashArrange: true,
    draft: { ...blankDraft(), newSystem: 'New' },
    openBuff: (d.buffs || []).length ? 0 : null,
    openClassSystems: (d.classes || []).length ? 0 : null,
    showCells: yes,
    openPosts: yes,
    showAllGear: true,
    openGear: (d.equipment?.gear || []).length ? 'equipment.gear|0' : null,
    deckView: 'deck',
    maneuverEdit: true,
    openManeuver: firstManeuver ? `maneuvers.disciplines.0|${firstManeuver.name}` : null,
    veilEdit: (d.akashic?.slots?.[0]?.veils || []).length ? 'akashic.slots.0.veils|0' : null,
    // The element sets these two together, so the harness does too: an
    // editor open on a tracker with no draft behind it is a state the sheet
    // cannot be in, and failing on it would be the test's fault.
    editDraft: blankTrackerDraft(),
    editMeter: 'hp',
    editTracker: (d.customTrackers || [])[0]?.id ?? null,
    openText: yes,
    formulaDraft: '{= 1 + 1}',
    formulaQuery: 'a',
    formulaValueQuery: 'mod',
    formulaTargetQuery: 'will',
    formulaRefOpen: true,
    tab: 'audit',
    showAllSkills: true,
    armedRemove: (d.sheetTabs || []).length ? 'systab|0' : null,
    extSearch: 'a',
  };
};

/** Every panel that is a module, by the name its tab wears. */
const panelsWith = (CTX) => [
  ['Overview', (m) => overview.renderOverviewPanel(m, CTX)],
  ['Overview (session dashboard)', (m) => overview.renderDashboardPanel(m, CTX)],
  ['Stats', (m) => renderStatsPanel(m, CTX)],
  ['Skills', (m) => renderSkillsPanel(m, CTX)],
  ['Martial Spheres', (m) => combat.renderMartialPanel(m)],
  ['Magic Spheres', (m) => combat.renderMagicPanel(m)],
  ['Guile Spheres', (m) => guile.renderGuilePanel(m)],
  ['Template', (m) => combat.renderTemplatePanel(m, CTX)],
  ['Equipment', (m) => gear.renderGearPanel(m, CTX)],
  ['Crafting', (m) => gear.renderCraftingPanel(m, CTX)],
  ['Wealth', (m) => gear.wealthPanel(m, CTX)],
  ['Trackers', (m) => trackers.renderTrackersPanel(m, CTX)],
  ['Alternate Training', (m) => subsystems.altTrainingPanel(m)],
  ['Akashic', (m) => subsystems.akashicPanel(m, CTX)],
  ['Maneuvers', (m) => subsystems.maneuversPanel(m, CTX)],
  ['Vancian', (m) => subsystems.vancianPanel(m)],
  ['Psionics', (m) => subsystems.psionicsPanel(m, CTX)],
  ['Cardcasting', (m) => subsystems.cardcastingPanel(m, CTX)],
  ['Card table window', (m) => subsystems.cardTableView(m, CTX, 'table')],
  ['Card hand window', (m) => subsystems.cardTableView(m, CTX, 'hand')],
  ['Familiar', (m) => subsystems.companionPanel(m, 'familiar')],
  ['Animal Companion', (m) => subsystems.companionPanel(m, 'animalCompanion')],
  ['Eidolon', (m) => subsystems.companionPanel(m, 'eidolon')],
  ['Conjured Companion', (m) => subsystems.companionPanel(m, 'conjured')],
  ['Progression', (m) => lore.renderProgressionPanel(m, CTX)],
  ['Lore', (m) => lore.renderLorePanel(m, CTX)],
  ['Extras & Notes', (m) => lore.renderExtrasPanel(m, CTX)],
  ['Formulas', (m) => admin.renderFormulaPanel(m, CTX)],
  ['Formula Audit', (m) => admin.renderAuditPanel(m, CTX)],
  ['Feats & Mythic', (m) => feats.renderFeaturesPanel(m, CTX)],
  ['Actions', (m) => actions.renderActionsPanel(m, CTX)],
  ['Technique List', (m) => techniques.renderTechniqueListPanel(m, CTX)],
  ['AutoTechnique', (m) => techniques.renderAutoTechniquePanel(m, CTX)],
  ['Auto-Cooking', (m) => techniques.renderCookingPanel(m, CTX)],
  ['⚙ manager', (m) => manager.renderSystemManagerPanel(m, CTX)],
  ['Setup guide systems', (m) => wizard.renderWizardSystemsPanel(m, CTX)],
  ['Stat Block', (m) => statBlock.renderStatBlockPanel(m, CTX)],
  // A workbook tab the sheet does not model: the element's tab around this
  // grid, one per worksheet.
  ['Worksheets', (m) => (m.data.sheetTabs || []).map((tab, i) => lore.gridTab(m, i, tab)).join('')],
];

const CTX = shutCtx();
const PANELS = panelsWith(CTX);

/** The first checkbox not inside a `<label>`, or null. */
function looseCheckbox(html) {
  let depth = 0;
  for (const [tag] of html.matchAll(/<label\b|<\/label>|<input\b[^>]*\btype="checkbox"[^>]*>/g)) {
    if (tag === '<label') depth++;
    else if (tag === '</label>') depth = Math.max(0, depth - 1);
    else if (!depth) return tag;
  }
  return null;
}

/**
 * A box bound to a cell of a workbook grid: a worksheet's (`sheetTabs.N.rows`)
 * or a sub-system tab's cells from the source tab (`akashic.sourceExtras`).
 */
const GRID_BOX = /<input\b[^>]*\bdata-item="(?:sheetTabs\.\d+\.rows|\w+\.sourceExtras)\|\d+\|cells\.\d+"[^>]*>/g;

/** An attribute value as it was before `esc`. */
const unesc = (s) => String(s ?? '').replace(/&(quot|#39|lt|gt|amp);/g,
  (_, e) => ({ quot: '"', '#39': "'", lt: '<', gt: '>', amp: '&' })[e]);

/** Render one panel, reporting a throw as the failure it is on the page. */
function renders(who, name, draw, model) {
  let html = null;
  try {
    html = draw(model);
  } catch (err) {
    fail++;
    console.log(`  FAIL ${who} — ${name} threw ${err.constructor.name}: ${err.message.slice(0, 90)}`);
    return null;
  }
  if (typeof html !== 'string') {
    fail++;
    console.log(`  FAIL ${who} — ${name} returned ${typeof html}, not markup`);
    return null;
  }
  // Every gold badge is forwardedBadge's, which is what makes it open the
  // hover panel; one written by hand has the class and not the names.
  if (/<span class="fwd[^"]*"(?! data-fwd=)/.test(html)) {
    fail++;
    console.log(`  FAIL ${who} — ${name} draws a forwarded-bonus badge by hand`);
    return html;
  }
  // Every control that only changes how the sheet is read says so with
  // data-view, which is what a published sheet keeps working; one without it
  // is disabled for every reader. These attributes are view controls by what
  // they do, so each must carry it.
  const viewless = (html.match(/<button[^>]*>/g) || []).filter((b) => !/sdata-view[s=>]/.test(b)
    && /sdata-(?:collapse|tab|gearopen|mopen|mclose|textopen|deck-view|copy|cfpeek|ladderfocus|buildcol|veilcols|cells)=/.test(b));
  if (viewless.length) {
    fail++;
    console.log(`  FAIL ${who} — ${name} has a view control a reader would lose: ${viewless[0].slice(0, 120)}`);
    return html;
  }
  // A list dropped into a template without `.join('')` comes out with a
  // comma between every item, and in a grid each comma takes a cell of its
  // own -- the conjured companion's ability increases sat in a grid half
  // made of commas. Two shapes are that and nothing else: a comma hard up
  // against both tags, and a comma that starts a line of its own. Prose's
  // comma follows its word and is followed by a space or a line break.
  const stray = /<\/[a-z0-9]+>(?:,<|\s*\n\s*,\s*<)/i.exec(html);
  if (stray) {
    fail++;
    console.log(`  FAIL ${who} — ${name} has a stray comma between tags (a list not joined): `
      + `${html.slice(Math.max(0, stray.index - 80), stray.index + 40).replace(/\s+/g, ' ')}`);
    return html;
  }
  // Every × is rows.removeControl's, which names what it takes; a remove
  // button that says nothing to a screen reader was written by hand.
  const bare = (html.match(/<button[^>]*\sdata-remove(?:-armed)?="[^"]*"[^>]*>/g) || [])
    .filter((b) => !/aria-label="Remove/.test(b));
  if (bare.length) {
    fail++;
    console.log(`  FAIL ${who} — ${name} draws a × by hand: ${bare[0].slice(0, 120)}`);
    return html;
  }
  // Every ↗ is fields.linkField's, which opens only an http or https address
  // and tells the page it opens nothing about the sheet.
  const arrow = /<a\b(?![^>]*\bclass="weblink")[^>]*>↗<\/a>/.exec(html);
  if (arrow) {
    fail++;
    console.log(`  FAIL ${who} — ${name} draws a link's ↗ by hand: ${arrow[0].slice(0, 120)}`);
    return html;
  }
  // Every cell of a workbook grid is rows.gridCell's, which draws one that
  // holds a formula or a web address as a prose field: its read view shows
  // the value and the link. A box drawn for one shows the source as typed.
  const sourceBox = (html.match(GRID_BOX) || []).find((tag) => {
    const value = unesc(/\bvalue="([^"]*)"/.exec(tag)?.[1]);
    return hasTokens(value) || hasLink(value);
  });
  if (sourceBox) {
    fail++;
    console.log(`  FAIL ${who} — ${name} draws a grid cell with a formula or an address as a box: ${sourceBox.slice(0, 120)}`);
    return html;
  }
  // Every checkbox sits in a label (`rows.itemCheck`, `fields.check`): a
  // touch screen hangs its bigger hit area on the label, and a bare one
  // stops at the 24px it is drawn.
  const loose = looseCheckbox(html);
  if (loose) {
    fail++;
    console.log(`  FAIL ${who} — ${name} has a checkbox outside a label: ${loose.slice(0, 120)}`);
    return html;
  }
  pass++;
  return html;
}

const sweep = (who, model) => {
  for (const [name, draw] of PANELS) renders(who, name, draw, model);
  // Again with every fold open, which is where a branch can hide.
  for (const [name, draw] of panelsWith(openCtx(model))) {
    renders(`${who} (folds open)`, name, draw, model);
  }
  // The session view puts different panels up; the tab bar is the element's,
  // but which panels the model offers is not.
  model.setViewMode('session');
  for (const [name, draw] of PANELS) renders(`${who} (session view)`, name, draw, model);
  for (const [name, draw] of panelsWith(openCtx(model))) {
    renders(`${who} (session view, folds open)`, name, draw, model);
  }
  model.setViewMode('build');

  /*
   * And once with every panel fold *shut*, which is a different branch again
   * and until now an untested one. `collapsible()` keeps a collapsed panel's
   * header by regex-matching its own <h3>, and falls back to a bare button
   * when it finds none -- so a panel whose header is not shaped the way it
   * expects loses its whole body the moment somebody folds it, silently.
   *
   * The state lives in uiPrefs rather than in ctx, and the keys are strings
   * chosen panel by panel, so there is no list of them to iterate. A `get`
   * that answers "folded" for every key folds all of them at once without
   * needing one -- which is `true` for most keys and `false` for the few
   * that store *open* (ui/folds.js), or those few would be opened instead.
   */
  const realCollapsed = model.data.uiPrefs.collapsed;
  model.data.uiPrefs.collapsed = new Proxy({}, { get: (_, key) => foldValue(String(key), false) });
  for (const [name, draw] of PANELS) {
    const html = renders(`${who} (folds shut)`, name, draw, model);
    // A fold that ate its own header is the failure this is here to catch.
    if (html && html.includes('class="panel') && !/<h[34]/.test(html) && html.length > 40) {
      fail++;
      console.log(`  FAIL ${who} — ${name} collapsed to a body with no heading`);
    }
  }
  model.data.uiPrefs.collapsed = realCollapsed;
};

console.log('a blank sheet draws every panel');
sweep('a blank sheet', new Character(blankDocument('panels-test')));

console.log('a portrait is framed by its sliders');
{
  check('a frame out of range is held to it', portraitFrame({ x: 150, y: -3, zoom: 50 }), { x: 100, y: 0, zoom: 100 });
  check('the default frame writes no style', portraitHtml('p.png', { x: 50 }), '<div class="portrait"><img src="p.png" alt="" loading="lazy"></div>');
  check('a frame moves and scales the picture', portraitCss({ x: 20, y: 30, zoom: 150 }),
    'object-position: 20% 30%; transform-origin: 20% 30%; transform: scale(1.5);');
  const c = new Character(blankDocument('portrait-test'));
  const details = () => overview.renderOverviewPanel(c, blankView());
  check('no picture, no sliders', details().includes('data-frame'), false);
  c.set('identity.image', 'https://example.com/p.png');
  c.set('identity.imageFrame.y', 20);
  check('with a picture, three sliders holding the frame', [(details().match(/data-frame="/g) || []).length,
    /data-frame="y"/.test(details()) && /value="20"[^>]*data-set="identity\.imageFrame\.y"/.test(details())], [3, true]);
}

console.log('a casting companion draws its pool and its tradition');
{
  // The blank sweep's conjured companion casts nothing, and the Casting panel
  // -- the pool's line, the tradition's lists -- is a branch of its own.
  const m = new Character(blankDocument('casting-panels-test'));
  m.set('conjured.0.levelOverride', 9);
  m.set('conjured.0.baseForm', 'Orb');
  m.set('conjured.0.archetypes.mage', true);
  m.set('conjured.0.tradition.name', 'Fey Magic');
  m.listAdd('conjured.0.tradition.drawbacks', 'Verbal Casting');
  m.listAdd('conjured.0.tradition.boons', 'Easy Focus {conjured.cha.score += 2}');
  const html = renders('a casting companion', 'Conjured Companion', (x) => subsystems.companionPanel(x, 'conjured'), m);
  for (const [what, needle] of [['its pool', 'data-pool-step="tracker:conjured_spell_points"'],
    ['its tradition', 'value="Fey Magic"'], ['a drawback', 'conjured.0.tradition.drawbacks|0|self'],
    ['a boon', 'conjured.0.tradition.boons|0|self'],
    // 9th level is 7 dice: four feat slots, open, and labelled by Hit Die.
    ['its last open feat slot', 'data-item="conjured.0.feats|3|name"'], ['a slot’s Hit Die', 'placeholder="7 HD"'],
    ['the bonus feats box', 'data-set="conjured.0.bonusFeats"']]) {
    if (html && !html.includes(needle)) {
      fail++;
      console.log(`  FAIL a casting companion — the Casting panel does not draw ${what}`);
    } else pass++;
  }
}

console.log('a conjured companion\'s talents are drawn in two groups');
{
  // One list, two panels: Form and Type talents, and Other Conjuration
  // Talents (the rows marked `group: 'other'`). Each row keeps its place in
  // the list, which is what its fields and its × are bound to.
  const m = new Character(blankDocument('talent-groups-test'));
  m.listAdd('conjured.0.talents', { source: '(form)', name: 'Glass Hide', notes: '' });
  m.listAdd('conjured.0.talents', { source: 'Conjuration', name: 'Spark Bond', notes: '', group: 'other' });
  m.listAdd('conjured.0.talents', { source: '(type)', name: 'Ember Kin', notes: '' });
  const html = renders('talent groups', 'Conjured Companion', (x) => subsystems.companionPanel(x, 'conjured'), m) || '';
  const section = (heading) => {
    const at = html.indexOf(`<h3>${heading} `);
    return at < 0 ? '' : html.slice(at, html.indexOf('</section>', at));
  };
  const shape = section('Form and Type talents');
  const other = section('Other Conjuration Talents');
  const row = (i) => `data-item="conjured.0.talents|${i}|name"`;
  for (const [what, ok] of [
    ['the (form) and (type) rows under Form and Type talents, at their places in the list',
      shape.includes(row(0)) && shape.includes(row(2)) && !shape.includes(row(1))],
    ['the other row under Other Conjuration Talents, at its place in the list',
      other.includes(row(1)) && !other.includes(row(0)) && !other.includes(row(2))],
    ['each group\'s count', shape.includes('2 shaping this companion') && other.includes('1 taken')],
    ['Add under Other Conjuration Talents adds an other talent', other.includes('&quot;group&quot;:&quot;other&quot;')],
    ['Add under Form and Type talents adds one with no group', shape.includes('data-add="conjured.0.talents"')
      && !shape.includes('&quot;group&quot;')],
  ]) {
    if (!ok) {
      fail++;
      console.log(`  FAIL talent groups — ${what}`);
    } else pass++;
  }
}

console.log('a tradition\'s drawbacks on Expanded Essence Pool are a formula box');
{
  const m = new Character(blankDocument('boon-split-test'));
  for (const d of ['Verbal Casting', 'Somatic Casting', 'Focus Casting']) m.listAdd('training.magic.tradition.drawbacks', d);
  const html = renders('tradition box', 'Magic Spheres', (x) => combat.renderMagicPanel(x), m) || '';
  const box = /<input[^>]*data-set="training\.magic\.tradition\.essenceDrawbacks"[^>]*>/.exec(html)?.[0] || '';
  for (const [what, ok] of [
    ['one box for the drawbacks on Expanded Essence Pool', box !== ''],
    ['a number or a formula, blank for the default', /data-kind="expr-or-null"/.test(box)],
    ['no split boxes left', !html.includes('data-split')],
    ['the drawbacks left are shown', html.includes('Drawbacks left')],
  ]) {
    if (!ok) {
      fail++;
      console.log(`  FAIL tradition box — ${what}`);
    } else pass++;
  }
}

console.log('a minionmancer\'s tab draws its chips and the companion selected');
{
  // Two of a kind: the sweep above only ever sees one, and the chip strip,
  // the id badge and the uiPrefs-selected second block are all branches of
  // their own.
  const m = new Character(blankDocument('minion-panels-test'));
  m.addCompanion('eidolon');
  m.set('eidolon.0.name', 'Alpha');
  m.set('eidolon.1.name', 'Brutus');
  m.set('eidolon.1.levelOverride', 5);
  const first = renders('a minionmancer', 'Eidolon (first selected)',
    (x) => subsystems.companionPanel(x, 'eidolon'), m);
  if (first && !(first.includes('Alpha') && first.includes('Brutus') && first.includes('companion-select'))) {
    fail++;
    console.log('  FAIL a minionmancer — the chip strip is missing a companion');
  }
  m.data.uiPrefs.activeCompanion = { eidolon: 1 };
  const second = renders('a minionmancer', 'Eidolon (second selected)',
    (x) => subsystems.companionPanel(x, 'eidolon'), m);
  if (second && !(second.includes('>eidolon2<') && second.includes('eidolon.1.name') && !second.includes('companion.'))) {
    fail++;
    console.log('  FAIL a minionmancer — the second companion does not draw under its own names');
  }
}

/**
 * A formula in every shape of prose field there is.
 *
 * This is the case the outage was made of: plain text rendered, `{…}` did not,
 * and each of these lands in a different panel.
 */
function formulaCharacter() {
  const model = new Character(blankDocument('prose-test'));
  const d = model.data;
  d.identity.name = 'Tokens Everywhere';
  d.identity.level = 6;
  d.classes[0] = { ...d.classes[0], name: 'Incanter', hd: 6, gestaltLevels: 6 };
  d.customTrackers = [{
    id: 'qi', name: 'Qi', max: 8, min: 0, current: 4, refresh: 'Daily',
    note: 'spend {= 1 + wis.mod} a round', style: null, maxFormula: '8', minFormula: null,
  }];
  d.notes = [{ title: 'Notes', body: 'carries {= level * 2} of them' }];
  d.backgroundSections = [{ label: 'History', text: 'walked {= level * 10} miles' }];
  d.skills[0].situational = '{= 2 + level} while running';
  d.equipment.weapons[0] = {
    ...d.equipment.weapons[0], name: 'Glaive', dice: '1d10',
    special: 'reach {= 5 + level} ft.',
  };
  d.featGroups = [{ name: 'Level Up', entries: [{ name: 'Toughness', detail: '{= level} hp' }] }];
  d.progression.classFeatures.General = {
    columns: ['Special'],
    byLevel: { 1: { Special: 'heals {= 2 + level}d8' } },
    rules: {},
    optionsFrom: {},
    notes: [{ name: 'Ki pool', type: 'Su', text: 'holds {= wis.mod + level} points' }],
  };
  d.effects = [{ name: 'Aura', text: 'allies gain {= level} temporary hit points', on: true }];
  model.recompute();
  return model;
}

console.log('and so does a character with a formula in every kind of prose field');
const tokens = formulaCharacter();
sweep('formulas everywhere', tokens);

console.log('the prose fields themselves, which is where this broke');
// A token of each kind, since each takes a different branch of renderedProse.
const proseModel = formulaCharacter();
for (const [what, text] of [
  ['a value', 'heals {= 2 + 3}d8'],
  ['a definition', 'pool of {qi.max = 4 + wis.mod}'],
  ['a forwarded bonus', 'grants {bluff += 2}'],
  ['a broken formula', 'bad {= nope + 1}'],
  ['no tokens at all', 'just words'],
]) {
  let html = null;
  try {
    html = renderedProse(proseModel, text);
  } catch (err) {
    fail++;
    console.log(`  FAIL ${what} threw ${err.constructor.name}: ${err.message.slice(0, 60)}`);
    continue;
  }
  pass++;
  check(`${what} renders something`, html.length > 0, true);
}
// The tooltip is the part the shadowed helper was reaching for, so its
// absence is what the stack overflow would have looked like if it had failed
// quietly instead: check the working is really in there. Guarded like the
// panels above, so a throw is one line of failure rather than a dead suite.
const drew = (label, draw) => {
  try {
    return draw();
  } catch (err) {
    fail++;
    console.log(`  FAIL ${label} threw ${err.constructor.name}: ${err.message.slice(0, 60)}`);
    return '';
  }
};
const withTitle = drew('a value token', () => renderedProse(proseModel, 'heals {= 2 + 3}d8'));
ok('a token shows its value', withTitle.includes('>5<'));
ok('and its working on the tooltip', withTitle.includes('2 + 3'));
ok('a field wraps both layers',
  drew('a prose field', () => prose(proseModel, 'data-item="x|0|y"', 'heals {= 1 + 1}')).includes('prose-view'));

/**
 * The tabs that keep a workbook's cells no heading claimed ("From the source
 * tab"), by the key their block has in the document.
 */
const SOURCE_TABS = {
  akashic: (m) => subsystems.akashicPanel(m, CTX),
  maneuvers: (m) => subsystems.maneuversPanel(m, CTX),
  vancian: (m) => subsystems.vancianPanel(m),
  psionics: (m) => subsystems.psionicsPanel(m, CTX),
  // On the deck view; the tab opens on the table.
  cardcasting: (m) => subsystems.cardcastingPanel(m, { ...CTX, deckView: 'deck' }),
  crafting: (m) => gear.renderCraftingPanel(m, CTX),
  extras: (m) => lore.renderExtrasPanel(m, CTX),
};

/**
 * Both grids of workbook cells, with a formula, a web address and plain words
 * in each: a worksheet the sheet does not model, and the cells from the
 * source tab on every tab that keeps them. No roster character has a
 * worksheet, or a formula or an address in a grid cell.
 */
function gridsCharacter() {
  const c = new Character(blankDocument({ name: 'Grids', level: 4 }));
  const cells = (where) => [`${where}: {= level * 5} ft.`, `see https://zq.example/${where}.`, 'plain words'];
  c.set('sheetTabs', [{ name: 'Scratch', custom: true, rows: [{ cells: cells('scratch') }] }]);
  for (const key of Object.keys(SOURCE_TABS)) c.set(`${key}.sourceExtras`, [{ cells: cells(key) }]);
  c.recompute();
  return c;
}

/**
 * A cell of a grid as it is drawn: a prose field's read view as text, with
 * the address it links, or a box's value and whether it carries the mark
 * that has it drawn again as a prose field once it gains a formula or an
 * address. Null when the cell is not there.
 */
function gridCellShown(html, list, row, col) {
  const item = `data-item="${list}|${row}|cells.${col}"`.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const field = new RegExp(`<textarea ${item}[^>]*>[^<]*</textarea>\\s*<span class="prose-view"[^>]*>([\\s\\S]*?)</span>\\s*</span>`).exec(html);
  if (field) {
    const link = /<a class="weblink" href="([^"]*)"/.exec(field[1]);
    return { view: field[1].replace(/<[^>]+>/g, ''), ...(link ? { link: link[1] } : {}) };
  }
  const box = new RegExp(`<input type="text" value="([^"]*)" ${item}[^>]*>`).exec(html);
  return box ? { box: unesc(box[1]), gridcell: /\sdata-gridcell[\s>]/.test(box[0]) } : null;
}

console.log('\nboth grids of workbook cells show a formula\'s value and an address as a link');
{
  const c = gridsCharacter();
  // Every panel, every view: `renders` fails a grid cell drawn as a box while
  // it holds a formula or an address.
  sweep('a character with workbook grids', c);
  const grids = [['scratch', 'sheetTabs.0.rows', lore.gridTab(c, 0, c.data.sheetTabs[0])],
    ...Object.entries(SOURCE_TABS).map(([key, draw]) => [key, `${key}.sourceExtras`, draw(c)])];
  for (const [key, list, html] of grids) {
    check(`${list}: the formula shows its value, the address is a link, the words are a box`,
      [0, 1, 2].map((col) => gridCellShown(html, list, 0, col)),
      [{ view: `${key}: 20 ft.` },
        { view: `see https://zq.example/${key}.`, link: `https://zq.example/${key}` },
        { box: 'plain words', gridcell: true }]);
  }
}

console.log('\nthe unarmed practitioner table folds, and the shared increases do not go with it');
{
  // A default fold is not the same as a stored one: the practitioner table
  // starts folded once a class progression is live, but a click still has to
  // open it -- which it would not if the handler toggled storage rather than
  // what is on screen (`!undefined` is `true`, so the first click would store
  // the fold it was already showing and nothing would move).
  const KEY = 'unarmed-practitioner';
  const c = new Character(blankDocument('Fold Test'));
  // No weapon reads the unarmed dice, so there is nothing unarmed to show.
  ok('without a 🥊 weapon the unarmed setup is not there at all',
    !/unarmed-setup|usesBoxing/.test(gear.renderGearPanel(c, {})));
  // One that does carries the setup in its card, folded, the dice on its line.
  c.listAdd('equipment.weapons', { name: 'Fist', useUnarmedDice: true });
  c.listAdd('equipment.weapons', { name: 'Kick', useUnarmedDice: true });
  const shut = gear.renderGearPanel(c, {});
  ok('a 🥊 weapon brings it, folded, with the dice still showing',
    /data-collapse="unarmed-setup"/.test(shut) && !/usesBoxing/.test(shut) && /class="unarmed-dice">1d3</.test(shut));
  ok('and a second one points at the first rather than repeating it',
    shut.match(/data-collapse="unarmed-setup"/g).length === 1 && /set up under\s+Fist/.test(shut));
  c.data.uiPrefs.collapsed['unarmed-setup'] = false;
  const seen = () => {
    const html = gear.renderGearPanel(c, {});
    const sub = html.slice(html.indexOf('Practitioner table'));
    return {
      // Its own fold's button: the weapon card around it has folds of its own.
      folded: sub.match(/aria-expanded="(\w+)"/)?.[1] === 'false',
      expanded: sub.match(/aria-expanded="(\w+)"/)?.[1],
      controls: /usesBoxing/.test(html),
      shared: /sizeIncreases/.test(html),
    };
  };
  // What the click handler in sheet-element.js does, in one line.
  const click = () => { c.data.uiPrefs.collapsed[KEY] = seen().expanded === 'true'; };

  ok('the practitioner table is open while it is what the character uses', !seen().folded && seen().controls);
  c.set('training.combat.unarmed.nativeProgression', true);
  ok('a class progression folds it by default', seen().folded && !seen().controls);
  ok('but the step and size increases stay reachable', seen().shared);
  click();
  ok('the first click opens it rather than doing nothing', !seen().folded && seen().controls);
  click();
  ok('and the second folds it again', seen().folded);
  c.set('training.combat.unarmed.nativeProgression', false);
  ok('a fold asked for by hand outranks the default', seen().folded);
  ok('the shared increases were never inside the fold', seen().shared);
}

console.log('\nthe gear table: three cells a bonus, and the card grows with its description');
{
  const c = new Character(blankDocument('Gear Test'));
  c.setItem('equipment.gear', 0, 'name', 'Ring of protection');
  c.setItem('equipment.gear', 0, 'bonuses.0.value', 'floor(level / 4) + 1');
  c.setItem('equipment.gear', 0, 'bonuses.0.type', 'Deflection');
  c.setItem('equipment.gear', 0, 'bonuses.0.target', 'ac.total');
  c.setItem('equipment.gear', 0, 'bonuses.1.value', 1);
  c.setItem('equipment.gear', 0, 'bonuses.1.target', 'nowhere.at.all');
  const html = gear.renderGearPanel(c, { showAllGear: false });
  const at = html.indexOf('<table class="gear');
  const head = html.slice(at, html.indexOf('<tbody>', at));
  ok('the header reads B1, Type, To for each bonus', (head.match(/>To</g) || []).length === 3 && /B1<\/th>/.test(head));
  ok('the amount is a formula field showing what it came to',
    /data-item="equipment\.gear\|0\|bonuses\.0\.value" data-kind="expr-or-null"/.test(html)
      && /class="xf-view"[^>]*>1</.test(html));
  ok('the type picker shows the short form and keeps the whole name',
    /<option value="Deflection" title="Deflection"[^>]*selected>Defl</.test(html));
  const to = html.match(/<select class="target"[^>]*bonuses\.0\.target[\s\S]*?<\/select>/)?.[0] || '';
  // What the sheet puts in the picker when it is pressed or focused.
  const all = gear.targetChoices(c, 'ac.total');
  ok('the To cell is drawn with only its choice, and asks for the rest',
    /data-fill="targets"/.test(to) && (to.match(/<option/g) || []).length === 2
      && /<option value="ac\.total" selected title="ac\.total">AC</.test(to));
  ok('the rest is a grouped picker showing plain names',
    /<optgroup label="Armor class">/.test(all) && /<option value="ac\.total" selected title="ac\.total">AC</.test(all)
      && /<optgroup label="Skills">[\s\S]*<option value="skill\.bluff"[^>]*>Bluff</.test(all));
  ok('the working scores stay off it', !/dex\.temp/.test(all));
  const bad = html.match(/<select class="target invalid"[^>]*bonuses\.1\.target[\s\S]*?<\/select>/)?.[0] || '';
  const kept = /<option value="nowhere\.at\.all" selected>nowhere\.at\.all \*</;
  ok('a destination the sheet cannot place is marked on its cell, and kept',
    /is not something a bonus can be forwarded to/.test(bad) && kept.test(bad)
      && kept.test(gear.targetChoices(c, 'nowhere.at.all')));
  ok('a destination the picker does not list reads the same before and after it is filled',
    /dex\.temp \*</.test(gear.targetChoices(c, 'dex.temp', { all: false }))
      && /dex\.temp \*</.test(gear.targetChoices(c, 'dex.temp')));
  ok('an empty picker reads — either way',
    gear.targetChoices(c, '', { all: false }) === '<option value="" selected>—</option>'
      && gear.targetChoices(c, '').startsWith('<option value="" selected>—</option><optgroup'));

  const open = gear.renderGearPanel(c, { showAllGear: false, openGear: 'equipment.gear|0' });
  ok('the open card lists the bonuses as rows of amount, type, To', /<table class="gearbonuses">/.test(open)
    && (open.match(/<th scope="row">Bonus \d<\/th>/g) || []).length === 3);
  ok('the card adds a free box for a destination the list has not got',
    /<input type="text" class="target-free"[^>]*bonuses\.0\.target/.test(open));
  ok('and its description is a growing prose field', /<span class="prose  grow"[^>]*>\s*<textarea data-item="equipment\.gear\|0\|note"/.test(open));
  const span = Number(open.match(/gearcardrow"><td colspan="(\d+)"/)?.[1]);
  ok('the card spans exactly the row’s cells', span === 5 + 3 * 3 + 4);
}

console.log('\ncybertech and tech augment sections on Equipment');
{
  const c = new Character(blankDocument({ id: 'zz-tech-panel', name: 'Tech Panel', level: 8 }));
  const emptyHtml = gear.renderGearPanel(c, blankView());
  ok('empty cybertech and tech augments start folded',
    /<section class="panel span2 collapsed"><h3>Cybertech[\s\S]*data-collapse="gear-cybertech"/.test(emptyHtml)
      && /<section class="panel span2 collapsed"><h3>Tech augments[\s\S]*data-collapse="gear-augments"/.test(emptyHtml));
  ok('cybertech heading shows implantation total and limit',
    /Implantation 0 \/ 10/.test(emptyHtml));
  ok('slotted gear offers Add slot',
    /data-add="equipment\.gear"[^>]*>\+ Add slot</.test(emptyHtml));
  ok('Load & value omits zero cybertech and tech augment weights',
    !/<span class="label">Cybertech<\/span>/.test(emptyHtml) && !/<span class="label">Tech augments<\/span>/.test(emptyHtml));

  // Unfolding empty sections reveals all default slots right away.
  c.set('uiPrefs.collapsed.gear-cybertech', false);
  c.set('uiPrefs.collapsed.gear-augments', false);
  const unfoldedHtml = gear.renderGearPanel(c, blankView());
  ok('unfolding empty cybertech shows default slots, Imp. formula box, and Add slot',
    unfoldedHtml.includes('Brain') && unfoldedHtml.includes('Arm 1') && unfoldedHtml.includes('Arm 2')
      && /data-item="equipment\.cybertech\|0\|implantation" data-kind="expr-or-null"/.test(unfoldedHtml)
      && /data-add="equipment\.cybertech"[^>]*>\+ Add slot</.test(unfoldedHtml));
  ok('unfolding empty tech augments shows default slots and Add slot',
    unfoldedHtml.includes('Arms') && unfoldedHtml.includes('Legs')
      && /data-add="equipment\.augments"[^>]*>\+ Add slot</.test(unfoldedHtml));

  // Filling a slot opens the section by default and updates implantation and weights.
  const c2 = new Character(blankDocument({ id: 'zz-tech-filled', name: 'Tech Filled', level: 8 }));
  c2.setItem('equipment.cybertech', 0, 'name', 'Skillslot');
  c2.setItem('equipment.cybertech', 0, 'implantation', 'floor(level / 4)');
  c2.setItem('equipment.cybertech', 0, 'weight', 1);
  c2.setItem('equipment.augments', 0, 'name', 'Neural Link');
  c2.setItem('equipment.augments', 0, 'weight', 2);
  const filledHtml = gear.renderGearPanel(c2, { ...blankView(), openGear: 'equipment.cybertech|0' });
  ok('filled cybertech and tech augments start open without manual unfold',
    !/<section class="panel span2 collapsed"><h3>Cybertech/.test(filledHtml)
      && !/<section class="panel span2 collapsed"><h3>Tech augments/.test(filledHtml));
  ok('cybertech implantation badge and open card show resolved formula value',
    /Implantation 2 \/ 10/.test(filledHtml)
      && /class="gearcard"[\s\S]*Implantation[\s\S]*data-item="equipment\.cybertech\|0\|implantation"/.test(filledHtml));
  ok('filled slotted rows arm their remove button',
    /data-remove-armed="equipment\.cybertech\|0"/.test(filledHtml)
      && /data-remove-armed="equipment\.augments\|0"/.test(filledHtml));
  ok('Load & value lists non-zero cybertech and tech augment weights',
    /<span class="label">Cybertech<\/span>\s*<span class="value ">1 lbs<\/span>/.test(filledHtml)
      && /<span class="label">Tech augments<\/span>\s*<span class="value ">2 lbs<\/span>/.test(filledHtml));
  const cSpan = Number(filledHtml.match(/gearcardrow"><td colspan="(\d+)"/)?.[1]);
  ok('cybertech card spans the extra Implantation column', cSpan === 5 + 3 * 3 + 4 + 1);

  // Removing all slots reveals the Default slots restore button.
  c2.set('equipment.cybertech', []);
  c2.set('uiPrefs.collapsed.gear-cybertech', false);
  const emptyListHtml = gear.renderGearPanel(c2, blankView());
  ok('emptied slot list offers Default slots restore button',
    /data-add-many="equipment\.cybertech"[^>]*>\+ Default slots</.test(emptyListHtml));
}

console.log('\nthe Progression tab: a menu picker is drawn with its choice and filled when pressed');
{
  const menu = (name, cls, feature, extra = {}) => ({ name, class: cls, feature, options: [{ name: `${name} one`, text: 'x' }], ...extra });
  setOptionCatalogues([
    menu('Kiai Arts', 'Samurai', 'Kiai art'), menu('Rogue Talents', 'Rogue', 'Rogue talent'),
    menu('Samurai — features', 'Samurai', '', { hidden: true }),
  ]);
  const c = new Character(blankDocument({ name: 'Menus', level: 3 }));
  for (let l = 1; l <= 3; l++) c.setProgressionClass(l, 0, 'Samurai');
  for (const col of ['Kiai art', 'Special', 'Gone']) c.addClassFeatureColumn('Samurai', col);
  const cols = c.data.progression.classFeatures.Samurai.columns;
  c.setClassFeatureColumnOptions('Samurai', cols.indexOf('Gone'), 'Old Menu');
  c.addClassFeatureRuleGroup('Samurai', cols.indexOf('Special'), { rule: 'odd' });
  c.addClassFeatureRuleGroup('Samurai', cols.indexOf('Special'), { rule: 'even' });
  c.setClassFeatureRuleGroup('Samurai', cols.indexOf('Special'), 1, { optionsFrom: 'rogue talents' });
  const html = lore.renderProgressionPanel(c, CTX);
  const pickers = [...html.matchAll(/<select class="colmenu[^>]*>[\s\S]*?<\/select>/g)].map((m) => m[0]);
  const fill = (s) => s.match(/data-fill="(\w+)"/)?.[1];
  const picked = (s) => s.match(/<option [^>]*selected>[^<]*<\/option>/)?.[0];
  const options = (s) => (s.match(/<option\b/g) || []).length;
  const full = (s, value) => (fill(s) === 'menus' ? lore.columnMenuChoices : lore.groupMenuChoices)(c, value);
  const valueOf = (s) => s.match(/<option value="([^"]*)"[^>]*selected>/)?.[1];
  ok('every picker is drawn with its blank and its choice only, and asks for the rest',
    pickers.length === 5 && pickers.every((s) => fill(s) && options(s) <= 2));
  ok('filled, each lists every menu but the hidden, and reads the same as before',
    pickers.every((s) => {
      const all = full(s, valueOf(s));
      return picked(all) === picked(s) && /Kiai Arts/.test(all) && /Rogue Talents/.test(all) && !/features/.test(all);
    }));
  const kiai = pickers.find((s) => /Kiai Arts/.test(s));
  ok('a column a menu names is drawn with it', /<option value="Kiai Arts" selected>Kiai Arts<\/option>/.test(kiai));
  ok('a group menu written in other letters reads as the pack spells it, both ways',
    pickers.some((s) => fill(s) === 'groupmenus' && /<option value="Rogue Talents" selected>/.test(s))
      && /<option value="Rogue Talents" selected>/.test(lore.groupMenuChoices(c, 'rogue talents')));
  const gone = pickers.find((s) => /Old Menu/.test(s));
  ok('a menu no pack provides is marked, and kept when the list is filled',
    /class="colmenu bad"/.test(gone) && /<option value="Old Menu" selected>Old Menu<\/option>/.test(gone)
      && /<option value="Old Menu" selected>Old Menu<\/option>$/.test(lore.columnMenuChoices(c, 'Old Menu')));
  ok('an empty picker reads the blank either way',
    lore.columnMenuChoices(c, '', { all: false }) === '<option value="" selected>— no menu —</option>'
      && lore.columnMenuChoices(c, '').startsWith('<option value="" selected>— no menu —</option><option value="Kiai Arts">'));
  setOptionCatalogues([]);
}

if (hasFixtures()) {
  console.log('\nevery character on the roster, every panel');
  for (const id of fixtureIds()) sweep(id, new Character(loadCharacter(id)));
}

/* ---------------------------------------------------------------------- *
 * nothing a character carries becomes markup
 * ---------------------------------------------------------------------- */

/*
 * Every panel is a string builder writing straight into `innerHTML`, and every
 * value it writes came out of a spreadsheet cell or a text box. So a character
 * document that holds `"><svg onload=...>` in a field nobody escaped puts a
 * script on the page of whoever opens it -- and since `app/published.html`
 * takes a `?src=` URL, whoever opens it need not be the person who wrote it.
 * There is no CSP behind this and a shadow root is not a boundary, so the
 * escaping *is* the defence.
 *
 * Two helpers had holes when this was written: `bigStat`'s `sub`, which took
 * raw markup while carrying ability names straight off the workbook, and
 * `foldButton`, which built `data-collapse` out of a feature group's name.
 * Both are shared, so the leak showed up in panels neither one is named in --
 * which is the argument for sweeping all of them rather than testing the two.
 *
 * Poison every string in the document, render everything, and look for the
 * payload still able to open a tag. Four shapes, because a value can land in a
 * double- or single-quoted attribute, inside a <textarea>, or as element text,
 * and each leaves by a different door.
 */
console.log('\nthe ladder offers a peek at what a feature does, once something is written');
{
  const c = new Character(blankDocument({ id: 'peek', name: 'Peek' }));
  c.set('identity.level', 3);
  c.addClassFeatureColumn('Monk', 'Features');
  c.setClassFeature('Monk', 3, 'Features', 'Fast movement (Ex), Maneuver training');
  c.data.uiPrefs.collapsed = {};
  const draw = () => lore.renderProgressionPanel(c, { menuLists: new Map() });
  check('no note, no peek', draw().includes('data-cfpeek'), false);
  c.addClassFeatureNote('Monk', {
    name: 'Fast movement', type: 'Ex', text: 'Faster by {fast = 10 * floor(level / 3)} ft.',
  });
  const html = draw();
  check('a cell naming a written feature gets one', html.includes('data-cfpeek'), true);
  check('the notes can be dragged and folded',
    [html.includes('data-cfngrip'), html.includes('data-collapse="cfnote-Monk-Fast movement"')], [true, true]);
  check('open, a note binds its name, its type and its text', html.split('data-cfnote=').length - 1, 3);
  const peek = lore.featurePeekHtml(c, 'Monk', 'Fast movement (Ex), Maneuver training');
  check('the peek shows the note, its type and its level, with the formula worked out',
    [peek.includes('Fast movement'), peek.includes('Ex · arrived at level 3'), /class="tok[^"]*"[^>]*>10</.test(peek)],
    [true, true, true]);
  check('a cell about nothing written peeks at nothing', lore.featurePeekHtml(c, 'Monk', 'Maneuver training'), '');
  c.data.uiPrefs.collapsed['cfnote-Monk-Fast movement'] = true;
  const shut = draw();
  check('a folded note keeps its name row and drops its text',
    [shut.includes('class="cfnote collapsed"'), shut.split('data-cfnote=').length - 1], [true, 2]);
}

console.log('\nthe Details panel has a nickname beside the portrait link');
{
  const c = new Character(blankDocument({ name: 'Alexander Reyes', level: 1 }));
  c.set('identity.nickname', 'Sandy');
  c.set('identity.image', 'https://example.com/sandy.png');
  // Saved and opened again, as a reload does.
  const again = new Character(JSON.parse(JSON.stringify(c.toJSON())));
  const html = overview.renderOverviewPanel(again, { ...CTX, buildView: true });
  const row = /<div class="portraitrow">([\s\S]*?)<\/div>/.exec(html)?.[1] || '';
  check('the nickname is kept, and shares a row with the portrait link',
    [again.data.identity.nickname, row.includes('data-set="identity.nickname"'), row.includes('value="Sandy"'),
      row.includes('data-set="identity.image"'), /class="fld portraiturl"/.test(row), /class="fld wide"/.test(row)],
    ['Sandy', true, true, true, true, false]);
}

console.log('\nthe dashboard lays out the cards a character uses, and the wallet names its currency once');
{
  const c = new Character(blankDocument({ name: 'Caster', level: 5 }));
  check('no magic class, no casting card', overview.dashCardIds(c).includes('spheres'), false);
  c.listAdd('training.magic.classes', {
    name: 'Incanter', type: 'High', talentsPerLevel: null, mod1: 'Int', mod2: null, classLevelsOverride: 5,
    levels: Array.from({ length: 20 }, (_, i) => ({ level: i + 1, talent: null, sphere: null, notes: null })),
  });
  check('a magic class brings the casting card', overview.dashCardIds(c).includes('spheres'), true);
  c.set('wealth.currency', 'Gold & Glory');
  const html = overview.renderOverviewPanel(c, CTX);
  check('the currency is escaped once', [html.includes('Gold &amp; Glory'), html.includes('&amp;amp;')], [true, false]);
  // Each switch that is on gets a part of its own: its fields, what it owes,
  // and how that was worked out. A switch that is off shows none of it.
  const wealth = () => gear.wealthPanel(c, CTX);
  const parts = () => [...wealth().matchAll(/<div class="owedpart">([\s\S]*?)<\/p>\s*<\/div>/g)]
    .map((m) => m[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
  check('no switch on: no parts, and no offering date to fill in', [parts().length, wealth().includes('wealth.lastOffering')], [0, false]);
  c.set('wealth.materialCasting', true);
  check('material casting alone: its part, and none of the oath\'s fields',
    [parts().length, /^Material casting owes 0 .*No offering recorded yet/.test(parts()[0]), wealth().includes('OoO / day')], [1, true, false]);
  check('it says what a month costs', /<span>Per month<\/span>\s*<input[^>]*value="50"/.test(wealth()), true);
  const day = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  check('the date box stops at today', wealth().includes(`max="${day(new Date())}"`), true);
  const ago = new Date();
  ago.setDate(ago.getDate() - 70);
  c.set('wealth.lastOffering', day(ago));
  check('and works out its months, the cost and the next month',
    /\d+ whole months? × 50 = [\d,]+; the next month is counted on \d{4}-\d{2}-\d{2}/.test(parts()[0]), true);
  c.set('wealth.oathOfOfferings', true);
  c.set('wealth.manaPerDay', 10);
  check('the oath gets its own part, first', /^Oath of Offerings owes 350 .*70 days × 5 = 350/.test(parts()[0]), true);
  c.set('wealth.lastOffering', '275760-05-05');
  check('a six-digit year is no date, not NaN', [wealth().includes('NaN'), /No offering recorded yet/.test(parts()[0])], [false, true]);
}

console.log('\nthe spell list\'s ask-twice × says when it is armed');
{
  // The panel moved out of the element and stopped being told which × was
  // armed, so the second click still removed -- with no "sure?" in between.
  const c = new Character(blankDocument({ name: 'Wizard', level: 3 }));
  c.set('vancian', { classes: [], prepared: [{ name: 'Sleep', prepared: 1, used: 0 }] });
  const plain = subsystems.vancianPanel(c);
  const armed = subsystems.vancianPanel(c, { armedRemove: 'vancian.prepared|0' });
  check('unarmed it is a ×, armed it asks', [plain.includes('>sure?<'), armed.includes('>sure?<')], [false, true]);
}

console.log('\nno character text reaches the page as markup');
{
  const SHAPES = {
    'a double-quoted attribute': 'Zq"><svg/onload=x(1)>',
    'a single-quoted attribute': "Zq'><svg/onload=x(1)>",
    'a textarea': 'Zq</textarea><svg/onload=x(1)>',
    'element content': 'Zq</td></tr><svg/onload=x(1)>',
    // A web address is drawn as a link, so it leaves through the link's own
    // markup: its href, and its text.
    'a link': 'https://zq.example/"><svg/onload=x(1)>',
    // And words linked to one are drawn as the link's text.
    'the words of a link': '[Zq</a><svg/onload=x(1)>](https://zq.example/)',
  };
  // Which values a pass replaces with the payload. Text is most of a
  // document. Blanks and numbers matter as much: an edited file can put a
  // string where a number or a "blank to work it out" belongs, and a box that
  // prints its stored value as it stands would let it in. The fixtures hold
  // null in every such box, so a text-only sweep never reached them.
  const KINDS = {
    text: (v) => typeof v === 'string' && v !== '',
    blank: (v) => v === null,
    number: (v) => typeof v === 'number',
  };
  const poisonWith = (payload, picks) => function walk(v) {
    if (picks(v)) return payload;
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === 'object') {
      const o = {};
      // The schema version steers which importers run; poisoning it would
      // test a document shape the app never loads.
      for (const [k, x] of Object.entries(v)) o[k] = k === 'schemaVersion' ? x : walk(x);
      return o;
    }
    return v;
  };

  // The roster, and a character with both grids of workbook cells, which no
  // roster character fills with formulas or addresses.
  const subjects = [...(hasFixtures() ? fixtureIds() : []).map((id) => [id, () => loadCharacter(id)]),
    ['workbook grids', () => gridsCharacter().toJSON()]];
  for (const [kind, picks] of Object.entries(KINDS)) {
    for (const [where, payload] of Object.entries(SHAPES)) {
      const poison = poisonWith(payload, picks);
      let leaked = 0;
      let drawn = 0;
      for (const [id, load] of subjects) {
        const model = new Character(poison(load()));
        for (const [name, draw] of [...PANELS, ...panelsWith(openCtx(model))]) {
          let html;
          try { html = String(draw(model) ?? ''); } catch { continue; }
          drawn++;
          // Escaped, the payload is still in the output -- as text. What must
          // not survive is the `<` that makes it a tag again.
          if (html.includes('<svg/onload=x')) {
            leaked++;
            if (leaked === 1) console.log(`  FAIL first leak: ${id} — ${name}`);
          }
        }
      }
      if (drawn) check(`${kind} values: escaped on the way out of ${where}`, leaked, 0);
    }
  }
}

/*
 * A talent's text in the panel. A pack keeps a table as tab-separated rows,
 * which is all a string can do; the panel is markup, so there it is drawn as
 * one. And it is pack text going into `innerHTML`, so every cell is escaped.
 */
{
  const { richText } = await import('../app/js/ui/links.js');
  console.log('\nrules text in the panel -- tables drawn, and nothing let through');
  const html = richText('Fire grows.\n\nTable: Fire Size\nLevel\tSize\n1st\tFine\n3rd\t<svg/onload=x>\n\nAfter it.');
  check('a run of tabbed rows is a table, its first row the header',
    [html.includes('<thead><tr><th>Level</th><th>Size</th></tr></thead>'), html.includes('<td>1st</td><td>Fine</td>')], [true, true]);
  check('the line above it is the caption, and not said twice',
    [html.includes('<caption>Table: Fire Size</caption>'), html.split('Table: Fire Size').length], [true, 2]);
  check('the text either side is still there', [html.startsWith('Fire grows.'), html.endsWith('After it.')], [true, true]);
  check('a cell is escaped', [html.includes('<svg'), html.includes('&lt;svg/onload=x&gt;')], [false, true]);
  check('one line with a tab in it is a line', richText('a\tb').includes('<table'), false);
  // An earlier build of the wiki packs wrote a table as rows of pipes, and a
  // note filled from one keeps them; markdown writes them the same way.
  const piped = richText('Teleport capacity:\n\n| Creature Size | Equivalent |\n|---|:-:|\n| Fine | 1/16 |\n| Colossal | 16 |');
  check('rows of pipes are a table too, and markdown\'s rule is not a row',
    [piped.includes('<th>Creature Size</th><th>Equivalent</th>'), piped.includes('<td>Fine</td><td>1/16</td>'),
      piped.includes('---'), piped.includes('| Fine')],
    [true, true, false, false]);
  check('a lone piped line is left as it was written', richText('| not a table |').includes('<table'), false);

  // A Notes box is a text box and has no tables in it, so a note with one is
  // read through a rendered view and edited in the box underneath -- the
  // bargain formula fields already strike. A note without one is the plain
  // box, and one with a formula keeps the formula view, which computes.
  const { foldingNote } = await import('../app/js/ui/talents.js');
  const noteModel = new Character(blankDocument({ name: 'Reader', level: 1 }));
  const tabled = foldingNote(noteModel, 'data-item="x|0|notes"', 'Sizes.\n\nLevel\tSize\n1st\tFine\n3rd\tSmall', 'x|0|notes');
  check('a note with a table is read as a table and still edited as text',
    [tabled.includes('<table class="peektable">'), tabled.includes('prose-view rich'), tabled.includes('<textarea data-item="x|0|notes"'), tabled.includes('Level\tSize')],
    [true, true, true, true]);
  check('a note without one is the plain box', foldingNote(noteModel, 'data-item="x|0|notes"', 'Taken at 5th.', 'x|0|notes').includes('prose-view'), false);

  // Every Notes cell folds the one way. A long note starts shut on its first
  // line, with its formulas worked out; a short one has no caret at all.
  const long = `{= 1 + 1} hits.\n${'More of the rules text. '.repeat(10)}`;
  const shutNote = foldingNote(noteModel, 'data-item="x|0|notes"', long, 'x|0|notes');
  check('a long note starts shut on its first line, worked out',
    [shutNote.includes('class="notepeek"'), shutNote.includes('>2 hits. More of the rules text.'), shutNote.includes('<textarea')], [true, true, false]);
  check('the line carries the note past its first line, for the cell to cut where it ends',
    [shutNote.includes('…'), /class="notepeek"[^>]*>[^<]{200,500}</.test(shutNote.replace(/title="[^"]*"/g, ''))], [false, true]);
  // A bonus written in a note shows in the shut line as it does in the open
  // box, with its sign.
  const bonusNote = foldingNote(noteModel, 'data-item="x|0|notes"', `Grows a size. (Str {str.score += 4}, Dex {dex.score += -4})\n${'More of the rules text. '.repeat(10)}`, 'x|0|notes');
  check('a shut line shows the bonuses in it', bonusNote.includes('>Grows a size. (Str +4, Dex -4) More of'), true);
  check('a short note has nothing to fold', foldingNote(noteModel, 'data-item="x|0|notes"', 'Taken at 5th.', 'x|0|notes').includes('data-collapse'), false);
  check('an empty note is the plain box, with no caret', foldingNote(noteModel, 'data-item="x|0|note"', '', 'x|0|note').includes('data-collapse'), false);

  // The cells that fold this way: traits, race traits, feats and mythic effects.
  const folding = new Character(blankDocument({ name: 'Folder', level: 3 }));
  folding.set('traitSlots.trait1.text', long);
  folding.listAdd('raceTraits', { name: 'Darkvision', text: long });
  folding.set('featGroups.0.entries.0.note', long);
  folding.setItem('mythic.abilities', 0, 'effect', long);
  const over = overview.renderOverviewPanel(folding, { ...CTX, buildView: true });
  const tab = feats.renderFeaturesPanel(folding, CTX);
  check('trait, race trait, feat and mythic notes fold',
    [over.includes('data-collapse="tnote:traitSlots.trait1.text"'),
      over.includes(`data-collapse="tnote:raceTraits|${folding.data.raceTraits.length - 1}|text"`),
      tab.includes('data-collapse="tnote:featGroups.0.entries|0|note"'),
      tab.includes('data-collapse="tnote:mythic.abilities|0|effect"')],
    [true, true, true, true]);
}

console.log('feats and companion lists fill their notes from packs, one list at a time');
{
  const { setFeatCatalogue } = await import('../app/js/model.js');
  const { setCompanionAbilityText } = await import('../app/js/companions.js');
  setFeatCatalogue({ feats: [
    { name: 'Dodge', text: 'You gain a +1 dodge bonus to your AC.', type: 'Combat', source: 'Core' },
    { name: 'Toughness', text: 'You gain +3 hit points.', source: 'Core' },
  ] });
  setCompanionAbilityText([{ name: 'Alertness', text: 'The master gains the Alertness feat.', source: 'Core' }]);
  try {
    const c = new Character(blankDocument({ name: 'Filler', level: 5 }));
    c.setItem('featGroups.0.entries', 0, 'name', 'Dodge');
    c.setItem('featGroups.0.entries', 1, 'name', 'Toughness');
    c.setItem('featGroups.0.entries', 1, 'note', 'Mine.');
    c.setItem('featGroups.0.entries', 2, 'name', 'Nobody Published This');
    c.listAdd('featGroups', { name: 'Class', entries: [{ name: 'Dodge', detail: '', note: '' }] });
    const g = c.data.featGroups.length - 1;
    c.listAdd('grantedFeats.others', { source: 'Oath', name: 'Toughness', note: '' });
    c.listAdd('animalCompanion.0.feats', { source: '', name: 'Dodge', notes: '' });
    c.listAdd('animalCompanion.0.tricks', { source: '', name: 'Dodge', notes: '' });
    const scopes = ['feats|featGroups.0.entries|note', `feats|featGroups.${g}.entries|note`, 'feats|grantedFeats|note',
      'feats|animalCompanion.0.feats|notes', 'abilities|familiar.0'];
    check('each list counts its own blank notes a pack can fill', scopes.map((x) => c.blankNotes(x)), [1, 1, 1, 1, 1]);

    const tab = feats.renderFeaturesPanel(c, CTX);
    const fam = subsystems.companionPanel(c, 'familiar');
    const pet = subsystems.companionPanel(c, 'animalCompanion');
    check('each has its own Fill button',
      scopes.map((x) => (x.includes('familiar') ? fam : x.includes('animal') ? pet : tab).split(`data-action="fill-notes" data-scope="${x}"`).length - 1), [1, 1, 1, 1, 1]);
    ok('a feat a pack knows carries its mark, and the pack text is not drawn under the note',
      tab.includes('data-tpop="{&quot;k&quot;:&quot;feat&quot;,&quot;p&quot;:&quot;featGroups.0.entries|0&quot;}"') && !tab.includes('catface'));
    ok('one no pack knows has none', !tab.includes('featGroups.0.entries|2&quot;}'));
    ok('a familiar ability a pack knows carries its mark',
      fam.includes('{&quot;k&quot;:&quot;ability&quot;,&quot;p&quot;:&quot;familiar.0&quot;,&quot;n&quot;:&quot;Alertness&quot;}') && !fam.includes('catface'));
    ok('tricks and companion feats use the folding notes cell',
      pet.includes('<textarea data-item="animalCompanion.0.tricks|0|notes"') && !pet.includes('data-scope="feats|animalCompanion.0.tricks'));

    check('filling one list fills it alone', [c.fillNotes(scopes[0]), c.data.featGroups[0].entries[0].note, c.data.featGroups[0].entries[1].note,
      ...scopes.map((x) => c.blankNotes(x))], [1, 'You gain a +1 dodge bonus to your AC.', 'Mine.', 0, 1, 1, 1, 1]);
    c.undo();
    check('and is one step back', [c.data.featGroups[0].entries[0].note, c.blankNotes(scopes[0])], ['', 1]);
    check('the others fill the same way', scopes.slice(1).map((x) => c.fillNotes(x)), [1, 1, 1, 1]);
    check('into the notes each list keeps', [c.data.featGroups[g].entries[0].note, c.data.grantedFeats.others[0].note,
      c.data.animalCompanion[0].feats[0].notes, c.data.familiar[0].abilityNotes.alertness],
    ['You gain a +1 dodge bonus to your AC.', 'You gain +3 hit points.', 'You gain a +1 dodge bonus to your AC.', 'The master gains the Alertness feat.']);
    const after = feats.renderFeaturesPanel(c, CTX);
    check('a filled list has no button left', after.split(`data-scope="${scopes[1]}"`).length - 1, 0);

    c.setItem('featGroups.0.entries', 3, 'name', 'Toughness');
    check('a typed name fills its own row only', [c.fillNotes(scopes[0], 3), c.data.featGroups[0].entries[3].note, c.data.featGroups[0].entries[0].note],
      [1, 'You gain +3 hit points.', '']);

    // A sheet saved before notes were filled showed the pack text under its
    // empty notes; opened now, that text is in the notes.
    const { savedBefore } = await import('../app/js/rules.js');
    const old = new Character(blankDocument({ name: 'Saved Earlier', level: 5 }));
    old.setItem('featGroups.0.entries', 0, 'name', 'Dodge');
    old.setItem('featGroups.0.entries', 1, 'name', 'Toughness');
    old.setItem('featGroups.0.entries', 1, 'note', 'Mine.');
    old.listAdd('animalCompanion.0.feats', { source: '', name: 'Dodge', notes: '' });
    const saved = old.toJSON();
    check('a document saved now is not one saved before', savedBefore(saved, 'pack-notes'), false);
    saved.corrections = saved.corrections.filter((n) => n !== 'pack-notes');
    check('one without the mark is', [savedBefore(saved, 'pack-notes'), savedBefore({}, 'pack-notes')], [true, true]);
    const opened = new Character(structuredClone(saved));
    check('its feat and ability notes take the text that was shown, and nothing else',
      [opened.fillShownNotes(), opened.data.featGroups[0].entries[0].note, opened.data.featGroups[0].entries[1].note,
        opened.data.familiar[0].abilityNotes.alertness, opened.data.animalCompanion[0].feats[0].notes],
      [2, 'You gain a +1 dodge bonus to your AC.', 'Mine.', 'The master gains the Alertness feat.', '']);
    opened.setItem('featGroups.0.entries', 0, 'note', '');
    const again = new Character(structuredClone(opened.toJSON()));
    check('a note emptied afterwards stays empty on the next open',
      [savedBefore(again.toJSON(), 'pack-notes'), again.data.featGroups[0].entries[0].note], [false, '']);

    const { talentPopHtml } = await import('../app/js/ui/talents.js');
    const pop = talentPopHtml(c, JSON.stringify({ k: 'feat', p: 'featGroups.0.entries|0' }));
    ok('the mark opens the pack entry', pop.includes('Dodge') && pop.includes('Type: Combat') && pop.includes('+1 dodge bonus') && pop.includes('Core'));
  } finally {
    setFeatCatalogue({ feats: [] });
    setCompanionAbilityText([]);
  }
}

console.log('skill rows stay put while the player is on the tab');
{
  const c = new Character(blankDocument({ name: 'Ranks', level: 3 }));
  const all = skillRowIndices(c, {});
  check('nothing in use: every row', all.length, c.data.skills.length);
  c.setItem('skills', 0, 'rankSources.bought', 2);
  check('a first rank alone narrows the table to that row', skillRowIndices(c, {}), [0]);
  check('but the rows shown a moment ago are kept', skillRowIndices(c, { keep: new Set(all) }).length, all.length);
  c.setItem('skills', 1, 'hidden', true);
  check('except one hidden with the eye', skillRowIndices(c, { keep: new Set(all) }).includes(1), false);
}

console.log('\nthe dashboard Offense card opens the same breakdowns as the Defense card');
{
  const c = new Character(blankDocument({ name: 'Striker', level: 5 }));
  const html = overview.renderDashboardPanel(c, CTX);
  const card = (title) => html.slice(html.indexOf(`<h3>${title}`), html.indexOf('</section>', html.indexOf(`<h3>${title}`)));
  const keys = (title) => (card(title).match(/data-bd="([a-z]+)"/g) || []).map((m) => m.slice(9, -1));
  check('Melee, Ranged, CMB and Init each open theirs', keys('Offense'), ['melee', 'ranged', 'cmb', 'initiative']);
  ok('as the Defense card does', keys('Defense').includes('ac'));
}

console.log('\nCounts as waits for a class name, on every training tab');
{
  const c = new Character(blankDocument({ name: 'Unnamed', level: 5 }));
  const blank = { type: 'Expert', talentsPerLevel: 'Expert', mod1: null, mod2: null, classLevelsOverride: 5,
    levels: Array.from({ length: 20 }, (_, i) => ({ level: i + 1, talent: null, sphere: null, notes: null })) };
  c.listAdd('training.combat.classes', { name: '', ...blank });
  c.listAdd('training.combat.classes', { name: 'Sentinel', ...blank });
  c.addGuileClass('');
  const live = (html, attr) => (html.match(new RegExp(`<input type="checkbox"[^>]*${attr}="[^"]*"`, 'g')) || []).length;
  const martial = combat.renderMartialPanel(c);
  check('the named martial class can be ticked, the unnamed one cannot', live(martial, 'data-reach'), 2);
  const guileHtml = guile.renderGuilePanel(c);
  check('nor the unnamed guile class', [live(guileHtml, 'data-reach'), guileHtml.includes('Pick the class first')], [0, true]);
  ok('and it says why', martial.includes('Pick the class first'));
}

console.log('\none way of asking twice: the worksheet and feature-group ×');
{
  const c = new Character(blankDocument({ name: 'Asker', level: 3 }));
  c.set('sheetTabs', [{ name: 'Scratch', custom: true, rows: [{ cells: ['a'] }] }]);
  // A feature group whose class has gone: the only kind with a ×.
  c.set('progression.classFeatures', { ...(c.data.progression?.classFeatures || {}), Ghost: { columns: ['Old'], byLevel: {}, rules: {}, optionsFrom: {} } });
  const sheet = { id: 'sys-0', key: 'sys:Scratch', label: 'Scratch', kind: 'system', index: 0, tab: c.data.sheetTabs[0] };
  const mgr = (armed) => manager.renderSystemManagerPanel(c, { ...CTX, tabEntries: [sheet], armedRemove: armed });
  const prog = (armed) => lore.renderProgressionPanel(c, { ...CTX, armedRemove: armed });
  const sure = (html, key) => new RegExp(`data-arm="${key.replace('|', '\\|')}"[^>]*>sure\\?<`).test(html.replace(/\n\s*/g, ' '));
  check('the worksheet × arms, then says sure?', [sure(mgr(null), 'systab|0'), sure(mgr('systab|0'), 'systab|0')], [false, true]);
  check('so does the feature group ×', [sure(prog(null), 'cfgroup|Ghost'), sure(prog('cfgroup|Ghost'), 'cfgroup|Ghost')], [false, true]);
  check('and no Delete / Keep sentence is left', /delete-system-confirm|remove-cf-group-confirm/.test(mgr('systab|0') + prog('cfgroup|Ghost')), false);
}

console.log('\ndeck manipulations fold to their names, and the hover says the card or the note');
{
  const model = await import('../app/js/model.js');
  const { talentPopHtml } = await import('../app/js/ui/talents.js');
  const kept = model.deckManipulationCatalogue();
  model.setCardcastingTables({ manipulations: [{ name: 'Loaded Hand', group: 'General', requires: ['cooldown'], text: 'Hold one more card.' }] });
  const c = new Character(blankDocument({ name: 'Dealer', level: 5 }));
  c.set('cardcasting.manipulations', [
    { name: 'Loaded Hand', count: 1, group: 'General', note: '' },
    { name: 'Loaded Hand', count: 1, group: 'Cooldown', note: 'Mine: {= 2 + 2} cards' },
  ]);
  const html = subsystems.cardcastingPanel(c, { ...CTX, deckView: 'deck' });
  check('shut by default: rows drawn, no rule text in them', [/class="manipname"/.test(html), /class="rule"/.test(html)], [true, false]);
  const pop = (i) => talentPopHtml(c, JSON.stringify({ k: 'manip', p: `cardcasting.manipulations|${i}` }));
  ok('an empty note shows the card', pop(0).includes('Hold one more card.'));
  check('a written note shows instead, worked out', [pop(1).includes('Mine: 4 cards'), pop(1).includes('Hold one more card.')], [true, false]);
  c.set('uiPrefs.collapsed', { 'manip:loaded hand': false });
  ok('opened, the row shows the card and the note field', /class="rule"/.test(subsystems.cardcastingPanel(c, { ...CTX, deckView: 'deck' })));
  model.setCardcastingTables({ manipulations: kept });
}

console.log('\nmanipulation groups keep their columns');
{
  const { manipColumns } = await import('../app/js/ui/panels/subsystems.js');
  check('four groups into three even runs, in order', manipColumns([17, 8, 4, 10], 3), [[0], [1, 2], [3]]);
  check('fewer groups than columns: one each', manipColumns([5, 5], 3), [[0], [1]]);
  check('none: no columns', manipColumns([], 3), []);
}

console.log('\nThe Sheet column on Stats stays only while it holds something');
{
  const c = new Character(blankDocument({ name: 'Imported', level: 5 }));
  // The two typed-bonus tables, saves first, as the panel draws them.
  const tables = () => {
    const html = renderStatsPanel(c, {});
    const at = html.indexOf('Save bonuses');
    return html.slice(at).split('<table').slice(1, 3).map((t) => t.split('</table>')[0].includes('>Sht<'));
  };
  check('a character built here has no Sheet column', tables(), [false, false]);
  c.set('saves.will.bonuses.sheet', 3);
  check('an imported save remainder shows it on the saves table only', tables(), [true, false]);
  c.set('defenses.acBonuses.sheet', 'floor(level / 5)');
  check('and a formula left on AC shows it there', tables(), [true, true]);
  c.set('saves.will.bonuses.sheet', 0);
  c.set('defenses.acBonuses.sheet', '');
  check('cleared, both go', tables(), [false, false]);
}

console.log('\nevery gold badge is the one badge, and opens the same panel');
{
  const { forwardedPop } = await import('../app/js/ui/badges.js');
  const c = new Character(blankDocument({ name: 'Badges', level: 8 }));
  c.data.defenses.dr = '5/magic, 2/—';
  c.addCompanion('eidolon');
  const id = c.data.eidolon[0].id || 'eidolon';
  c.listAdd('eidolon.0.attacks', { type: 'Bite', damage: '1d8', crit: '20/×2', primary: null, bonus: 0, dmgBonus: 2, qualities: '' });
  c.data.notes = [{
    title: 'Aegis',
    body: `{dr.magic += 3} {defenses.dr += 1} {hp.temp += 10} {${id}.damage += 2} {${id}.damage.bite += 1}`,
  }];
  c.recompute();
  c.data.hp.tempSpent = 3;
  c.recompute();
  // Every panel, every view, with badges actually up -- `renders` fails on
  // one drawn by hand.
  sweep('a character with forwarded bonuses', c);
  const html = overview.renderOverviewPanel(c, CTX);
  const mate = subsystems.companionPanel(c, 'eidolon');

  const dr = html.match(/<span class="fwd" data-fwd="defenses\.dr dr\.magic dr\.none" data-fwdx="([^"]*)"[^>]*>([^<]*)</);
  ok('the DR box: one badge for the family and every part', dr);
  check('saying the line as it stands', dr && dr[2], c.data.defenses.calc.drText);
  const drPop = forwardedPop(c, 'defenses.dr dr.magic dr.none', dr ? dr[1].replace(/&quot;/g, '"') : '');
  ok('its panel names the part each rule went to',
    drPop.includes('to dr.magic · += 3') && drPop.includes('to defenses.dr · += 1'));
  ok('under the line it is explaining', drPop.includes(`<span class="bdtotal">${c.data.defenses.calc.drText}</span>`));

  const temp = html.match(/<span class="fwd" data-fwd="hp\.temp" data-fwdx="([^"]*)"[^>]*>([^<]*)</);
  check('temporary hit points: the ones still unspent', temp && temp[2], '+7');
  const tempPop = forwardedPop(c, 'hp.temp', temp ? temp[1].replace(/&quot;/g, '"') : '');
  ok('and the panel says how many were spent',
    tempPop.includes('<div class="bdsub">10 temporary hit points forwarded here, 3 of them already spent.'));
  ok('above the rule that granted them', tempPop.includes('<span class="v">+10</span>'));

  const bite = mate.match(new RegExp(`<span class="fwd" data-fwd="${id}\\.damage ${id}\\.damage\\.bite"[^>]*>([^<]*)<`));
  check('a companion attack\'s damage: the bonus to every attack and to this one', bite && bite[1], '+3');
  ok('the typed Dmg + is not in it', !mate.includes('>+5</span>'));

  // The Stats tab asks for each half of what reaches a score on its own.
  c.data.notes.push({ title: 'Bull', body: '{str.score += 1} {str.score += 2 as temp.size}' });
  c.recompute();
  const stats = renderStatsPanel(c, {});
  const half = (only) => stats.match(new RegExp(
    `data-fwd="str\\.score" data-fwdx="\\{&quot;only&quot;:&quot;${only}&quot;\\}"[^>]*>([^<]*)<`))?.[1];
  check('the Stats tab splits a score\'s badge into its permanent and temporary halves',
    [half('permanent'), half('temporary')], ['+1', '+2']);
}

console.log('\nevery × is the one ×');
{
  const { removeAction, removeButton, removeControl, rowRemove } = await import('../app/js/ui/rows.js');
  check('a row\'s ×', removeButton('buffs', 2, { what: 'buff' }),
    '<button class="danger" data-remove="buffs|2" title="Remove buff" aria-label="Remove buff">×</button>');
  check('with nothing named, the plain one the row tools always drew', removeButton('x', 0),
    '<button class="danger" data-remove="x|0" title="Remove" aria-label="Remove">×</button>');
  const ask = (armed) => removeButton('vancian.prepared', 1, { what: 'Fireball', armed });
  check('one that asks twice is armed under list|i', ask(null).includes('data-remove-armed="vancian.prepared|1"'), true);
  check('and says so on the hover', ask(null).includes('title="Remove Fireball (click twice)"'), true);
  check('armed, it reads sure?', [ask('vancian.prepared|1').includes('class="danger armed"'),
    ask('vancian.prepared|1').endsWith('>sure?</button>')], [true, true]);
  check('another key armed leaves it a ×', ask('vancian.prepared|0').endsWith('>×</button>'), true);
  check('an action carries its parameters, escaped, and the key it arms under',
    removeAction('remove-cf-group', { class: 'Ghost "One"' }, { what: 'the group', arm: 'cfgroup|Ghost', armed: null })
      .includes('data-action="remove-cf-group" data-class="Ghost &quot;One&quot;" data-arm="cfgroup|Ghost"'), true);
  check('words in place of the ×', removeButton('psionics.classes', 0, { what: 'this class', text: 'Remove' }).endsWith('>Remove</button>'), true);
  const clear = (armed) => removeControl('data-action="undo-play-clear"', {
    text: 'Clear list', armedText: 'Clear 3 actions — sure?', arm: 'clear', armed,
  });
  check('and in place of sure?, escaped', [clear(null).endsWith('>Clear list</button>'), clear('clear').endsWith('>Clear 3 actions — sure?</button>'),
    removeControl('', { arm: 'k', armed: 'k', armedText: '<b>' }).endsWith('>&lt;b&gt;</button>')], [true, true, true]);
  check('what it takes is escaped', removeControl('data-x="1"', { what: '<b>' }).includes('aria-label="Remove &lt;b&gt;"'), true);
  check('a row\'s cell holds it', /^<td class="tools">\s*<button class="danger" data-remove="a\|1"/.test(rowRemove('a', 1, { what: 'row' })), true);

  // The two removals that had no way back now leave one.
  const { handleAction } = await import('../app/js/monster/sheet.js');
  const m = new Character(blankDocument('monster-undo'));
  handleAction(m, 'monster-block');
  check('a stat block asks twice before it goes',
    statBlock.renderStatBlockPanel(m, { ...CTX, armedRemove: 'monster-block' }).includes('>sure?</button>'), true);
  handleAction(m, 'monster-unblock');
  check('and leaves the way back', [m.data.monster, m.undoStack?.at(-1)?.label], [undefined, 'Removed the monster block']);
}

console.log('\nan address in prose is a link, and every ↗ is the one ↗');
{
  // The roster's own links are on characters CI does not have, so these are
  // written here: a note, an approval and a template, one link field of
  // which holds no address.
  const c = new Character(blankDocument({ name: 'Links', level: 3 }));
  c.listAdd('notes', { title: 'Map', body: 'The map: https://zq.example/map. About {= level} pages.' });
  c.listAdd('extras.approvals', { name: 'Custom feat', approvedBy: 'GM', link: 'https://zq.example/approval/1' });
  c.listAdd('templates', {
    tab: null, name: 'Template', link: 'https://zq.example/template', approvalLink: 'asked, no answer yet', features: [],
  });
  c.recompute();
  // Every panel, every view: `renders` fails on an ↗ drawn by hand.
  sweep('a character with links', c);
  const hrefs = (html) => [...html.matchAll(/<a class="weblink" href="([^"]*)"/g)].map((m) => m[1]);
  check('the note\'s address is a link in its read view, the approval\'s has its ↗',
    hrefs(lore.renderExtrasPanel(c, CTX)), ['https://zq.example/map', 'https://zq.example/approval/1']);
  check('the template link has its ↗, and the approval link holding no address has none',
    hrefs(combat.renderTemplatePanel(c, CTX)), ['https://zq.example/template']);
}

console.log('\nevery moved number is the one moved number');
{
  const { movedValue } = await import('../app/js/ui/rows.js');
  check('down: red, with what it was and what moved it on the hover',
    movedValue('12', -2, { base: '14', sources: 'Shaken' }),
    '<strong class="adj" title="Base 14. Shown with Shaken applied.">12</strong>');
  check('up: green', movedValue('16', 2, { base: '14', sources: 'Bull' }).includes('class="adj up"'), true);
  check('not moved: the figure as it is', movedValue('14', 0, { base: '14' }), '14');
  check('kept: its own classes either way', movedValue('+3', 0, { tag: 'span', cls: 'mod', keep: true }), '<span class="mod">+3</span>');

  // The Overview's ability panel marked a moved score in a class that was
  // always red, so a buff that raised Strength showed as a loss.
  const c = new Character(blankDocument({ name: 'Bull', level: 5 }));
  c.data.buffs = [{ name: 'Bull', on: true, bonuses: [{ target: 'str', value: 4 }] }];
  c.recompute();
  const html = overview.renderOverviewPanel(c, CTX);
  const str = html.slice(html.indexOf('data-ab="str"'), html.indexOf('data-ab="dex"'));
  check('a buff that raises a score shows it raised', [/temp-score[^"]*adj up/.test(str), /temp-mod[^"]*adj up/.test(str)], [true, true]);
  check('and nothing on the sheet wears the always-red class', /\bconditioned\b/.test(html), false);
}

console.log('\none way to write a sign');
{
  const { group, minus, signed } = await import('../app/js/ui/format.js');
  check('plus, a true minus, and a bare zero', [signed(2), signed(-3), signed(0)], ['+2', '−3', '0']);
  check('the size written its own way', signed(-1200, group), '−1,200');
  check('a figure that carries no plus', [minus(-12), minus(4)], ['−12', '4']);
}

console.log('\nthe card table has three faces: the tab, a table window, a hand window');
{
  const c = new Character(blankDocument({ name: 'Dealer', level: 9 }));
  c.data.cardcasting.enabled = true;
  c.data.cardcasting.manaPool = true;
  c.data.cardcasting.cards = [
    { name: 'Bolt', qty: 4, cost: '1', color: 'R', mana: '', effect: 'Fire Blast', dice: '{1+floor(level/2)}d6', sphere: 'Destruction', tags: '' },
    { name: 'Ember', qty: 3, cost: '', color: '', mana: 'R', effect: '', dice: '', sphere: '', tags: '' },
  ];
  c.data.cardcasting.copyOnCast = true;
  c.recompute();
  let seed = 5;
  c.rng = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const ctx = { ...blankView(), tab: 'cardcasting', deckView: 'table', rollFormat: 'template' };
  const closed = subsystems.cardcastingPanel(c, ctx);
  ok('before an encounter the tab offers the two windows and the Roll20 switch', /data-table="window\|table\|"/.test(closed) && /data-table="window\|hand\|"/.test(closed) && closed.includes('data-set="cardcasting.copyOnCast"'));
  c.tableStart();
  const t = c.data.cardcasting.table;
  const inHand = t.hand[0];
  c.tablePeek(1);
  const peeked = t.deck[0];
  ctx.peek = [peeked];
  const sheet = subsystems.cardcastingPanel(c, ctx);
  const table = subsystems.cardTableView(c, ctx, 'table');
  const hand = subsystems.cardTableView(c, ctx, 'hand');
  ok('the tab draws every zone', ['f-hand', 'f-play', 'f-deck', 'f-mana', 'f-piles', 'f-log'].every((z) => sheet.includes(z)));
  ok('the table window has no hand, no round controls and no window buttons', !table.includes('f-hand') && !table.includes(`data-card="${inHand}"`)
    && !/data-table="next\|/.test(table) && !/data-table="window\|/.test(table) && !table.includes('data-set="cardcasting.copyOnCast"'));
  ok('and never shows the card Read the Cards turned up', !table.includes(`data-card="${peeked}"`));
  ok('the table window still has the field: in play, the deck, mana, the piles, the log', ['f-play', 'f-deck', 'f-mana', 'f-piles', 'f-log'].every((z) => table.includes(z)));
  ok('the piles hold the banished under the exile, on the tab and on the table window', sheet.includes('<h3>Banished') && table.includes('<h3>Banished'));
  ok('and every card offers banishing among its moves', /<option value="banished">banished until spell points recover<\/option>/.test(hand));
  ok('the hand window has the hand, the controls and the peeked card, and nothing in play', hand.includes(`data-card="${inHand}"`) && /data-table="next\|/.test(hand)
    && hand.includes(`data-card="${peeked}"`) && !hand.includes('f-play') && !hand.includes('f-mana'));
  ok('a card in hand carries its Roll20 text for the window to copy, on the d20 and on Cast',
    new RegExp(`data-roll="card\\|${inHand}"[^>]*data-copytext="&amp;\\{template:default\\}`).test(hand)
    && new RegExp(`data-table="play\\|${inHand}\\|cast"[^>]*data-copytext=`).test(hand));
  c.data.cardcasting.copyOnCast = false;
  ok('with the switch off a Cast carries nothing', !new RegExp(`data-table="play\\|${inHand}\\|cast"[^>]*data-copytext=`).test(subsystems.cardTableView(c, ctx, 'hand')));
  ok('the hand zone is one implementation: the tab and the window draw the same card', sheet.includes(hand.match(/<div class="mcard mini[^]*?<\/div>\s*<\/div>/)[0]));
  c.tableEnd();
  ok('with no encounter the table window is the head alone', !subsystems.cardTableView(c, ctx, 'table').includes('tablefield'));

  const deck = subsystems.cardcastingPanel(c, { ...ctx, deckView: 'deck' });
  ok('a face has its Dice row: the field, the picker, the d20 and the preview', deck.includes('data-item="cardcasting.cards|0|dice"')
    && deck.includes('data-append="cardcasting.cards|0|dice"') && deck.includes('data-roll="card|cardcasting.cards|0"') && />5d6<\/span>/.test(deck));
  ok('the picker offers the blast shapes and the casting modifier', deck.includes('value="{1+floor(caster.level/2)}d6"') && deck.includes('+int.mod'));
  ok('a face with dice and a twin offers to hand them on; one without a twin does not', !deck.includes('data-dice-share="cardcasting.cards|0"'));
  c.data.cardcasting.cards.push({ name: 'Spark', qty: 1, cost: '1', color: 'R', mana: '', effect: 'Fire Blast', dice: '', sphere: '', tags: '' });
  c.recompute();
  ok('…and does once a twin exists', subsystems.cardcastingPanel(c, { ...ctx, deckView: 'deck' }).includes('data-dice-share="cardcasting.cards|0"'));

  // Sorting the faces: the shared select, bound to the deck; the bindings keep their index.
  const at = (html, i) => html.indexOf(`data-item="cardcasting.cards|${i}|name"`);
  const typed = subsystems.cardcastingPanel(c, { ...ctx, deckView: 'deck' });
  ok('the deck offers its sort and shows the faces as typed', typed.includes('data-set="cardcasting.deckSort"') && at(typed, 0) < at(typed, 1) && at(typed, 1) < at(typed, 2));
  c.set('cardcasting.deckSort', 'cost');
  const byCost = subsystems.cardcastingPanel(c, { ...ctx, deckView: 'deck' });
  ok('sorted by cost the Mana Point card goes last while every face keeps its binding', at(byCost, 0) < at(byCost, 2) && at(byCost, 2) < at(byCost, 1) && byCost.includes('data-item="cardcasting.cards|1|mana"'));

  // The deck and the sideboard fold, the fold kept with the character.
  ok('the deck and the sideboard offer a fold', byCost.includes('data-collapse="deck:cards"') && byCost.includes('data-collapse="deck:sideboard"'));
  c.set('uiPrefs.collapsed', { 'deck:cards': true });
  const shut = subsystems.cardcastingPanel(c, { ...ctx, deckView: 'deck' });
  ok('shut, the deck is its heading alone', !shut.includes('class="cardgrid"') && shut.includes('data-collapse="deck:cards"'));
  c.set('uiPrefs.collapsed', {});

  // Rainbow Efficiency: the face shows the cost to pay beside the typed one.
  c.data.cardcasting.mods.coloredMana = 3;
  c.data.cardcasting.colors = 'RUB';
  c.data.training.magic.tradition.boughtOff = ['Rainbow Efficiency [Deck]'];
  c.data.cardcasting.cards[0].color = 'RU';
  c.data.cardcasting.cards[0].cost = '2';
  c.recompute();
  const rainbow = subsystems.cardcastingPanel(c, { ...ctx, deckView: 'deck' });
  ok('a two-colour face shows its discounted cost', /Rainbow Efficiency: 1 off for 2 colors. Costs 1 to cast."[^>]*>→ 1</.test(rainbow));
  c.tableStart();
  const bolt = c.data.cardcasting.table.hand.find((id) => id.startsWith('0#')) || c.data.cardcasting.table.deck.find((id) => id.startsWith('0#'));
  c.tableMove(bolt, 'hand');
  ok('and the hand shows the cost to pay, the typed one on hover', /title="Cost 2, reduced by 1 by Rainbow Efficiency.">1</.test(subsystems.cardTableView(c, ctx, 'hand')));
  c.tableEnd();
}

console.log('\na squad member takes its own deck manipulations');
{
  const c = new Character(blankDocument({ name: 'Nico', level: 15 }));
  const p = c.data.cardcasting;
  Object.assign(p, { enabled: true, manaPool: true, cooldown: true, colors: 'RBU', castingStat: 'Int' });
  p.mods.coloredMana = 3;
  c.addCompanion('conjured');
  const cc = c.data.conjured.at(-1);
  Object.assign(cc, { name: 'Lira', archetypes: { mage: true }, talents: [{ name: 'Magical Companion' }], levelSource: 'override', levelOverride: 12 });
  cc.tradition = { name: 'Fey', drawbacks: ['Card Casting', 'Cooldown', 'Mana Pool', 'Colored Mana (WGB)'], boons: [] };
  cc.feats = [{ source: '1 HD', name: 'Card Shark [Deck]', notes: '' }];
  p.manipulations = [{ group: 'General', name: 'Mulligan', note: '', count: 1, owner: cc.id }, { group: 'General', name: 'Fused Cards', note: '', count: 3, owner: '' }];
  p.cards = [
    { name: 'Bolt', qty: 20, cost: '1', color: 'R', mana: '', effect: 'Fire Blast', sphere: 'Destruction', tags: '', dice: '' },
    { name: 'Mend', qty: 10, cost: '1', color: 'W', mana: '', effect: 'Cure', sphere: 'Life', tags: '', dice: '', owner: cc.id },
  ];
  c.recompute();
  const ctx = { ...blankView(), tab: 'cardcasting' };
  const html = (s, needle) => s.split(needle).length - 1;
  const mine = subsystems.cardcastingPanel(c, { ...ctx, deckView: 'deck' });
  ok('each caster\'s deck has a sub-tab', mine.includes(`data-deck-view="deck:${cc.id}"`) && /Lira’s deck/.test(mine));
  ok('the character\'s view shows its own cards, rows and picker alone', mine.includes('data-item="cardcasting.cards|0|name"') && !mine.includes('data-item="cardcasting.cards|1|name"')
    && html(mine, 'data-manip-owner="1"') === 3 && html(mine, 'data-manip-owner="0"') === 0 && mine.includes('class="manip-pick" data-owner=""'));
  ok('and lists the other deck at the top, with its own counts and a way in', /class="panel span2 otherdecks"/.test(mine) && /<strong>Lira<\/strong>/.test(mine) && /1 of 2 manipulations/.test(mine) && mine.includes(`<button data-deck-view="deck:${cc.id}"`));
  const hers = subsystems.cardcastingPanel(c, { ...ctx, deckView: `deck:${cc.id}` });
  ok('the member\'s view shows its cards, its rows and a picker that adds for it', hers.includes('data-item="cardcasting.cards|1|name"') && !hers.includes('data-item="cardcasting.cards|0|name"')
    && html(hers, 'data-manip-owner="0"') === 1 && html(hers, 'data-manip-owner="1"') === 0 && hers.includes(`class="manip-pick" data-owner="${cc.id}"`) && /1 of 2 taken/.test(hers));
  ok('with the character\'s deck among the others, and no ladder of its own', /<strong>Nico<\/strong>/.test(hers) && !hers.includes('data-set="cardcasting.cooldown"') && !hers.includes('data-set="cardcasting.notes"'));
  ok('its colours are drawn as chips, not shown as markup', hers.includes('<span class="chip W" title="White">W</span>') && !hers.includes('&lt;span class="chip'));
  ok('its Harrow toggle is its own', hers.includes(`data-set="cardcasting.harrowBy.${cc.id}"`) && mine.includes('data-set="cardcasting.harrow"'));
  c.set(`cardcasting.harrowBy.${cc.id}`, true);
  const harrow = subsystems.cardcastingPanel(c, { ...ctx, deckView: `deck:${cc.id}` });
  ok('switched on for the member, its faces get the suit row and the character\'s do not', harrow.includes('data-item="cardcasting.cards|1|suit"')
    && !subsystems.cardcastingPanel(c, { ...ctx, deckView: 'deck' }).includes('data-item="cardcasting.cards|0|suit"') && c.data.cardcasting.harrow === false);
  ok('a member the deck no longer knows falls back to the character\'s view', subsystems.cardcastingPanel(c, { ...ctx, deckView: 'deck:nobody' }).includes('data-item="cardcasting.cards|0|name"'));
  const alone = new Character(blankDocument({ name: 'Solo', level: 5 }));
  alone.data.cardcasting.enabled = true;
  alone.recompute();
  const solo = subsystems.cardcastingPanel(alone, { ...ctx, deckView: 'deck' });
  ok('without a squad there is one deck, no owner picks and no other decks', !solo.includes('data-manip-owner') && !solo.includes('otherdecks') && /The deck/.test(solo));

  // Handed to the GM: the control view, the features pane, the Squad panel's buttons.
  let seed = 3;
  c.rng = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  c.tableSquad(cc.id, true);
  c.tableStart();
  const t = c.data.cardcasting.table;
  const mend = [...t.deck, ...t.hand].find((id) => id.startsWith('1#'));
  const bolt = [...t.deck, ...t.hand].find((id) => id.startsWith('0#'));
  c.tableMove(mend, 'hand');
  c.tableMove(bolt, 'hand');
  c.tablePlay(bolt, 'ongoing');
  const control = subsystems.cardTableView(c, ctx, 'control', cc.id);
  ok('the control view is the member\'s hand with its buttons, and says whose it is', control.includes('controlview') && control.includes(`data-card="${mend}"`) && new RegExp(`data-table="play\\|${mend}\\|cast"`).test(control) && /You control Lira/.test(control));
  ok('the character\'s cards are not in that hand, and in play they take no press', !new RegExp(`class="mcard mini[^"]*" [^>]*data-card="${bolt}"[^]*?data-table="resolve\\|${bolt}`).test(control) && control.includes('f-play') && !control.includes(`data-table="resolve|${bolt}|"`));
  ok('no round controls, no windows, no peek, no spell points of the player\'s', !/data-table="next\|/.test(control) && !/data-table="window\|/.test(control) && !/data-table="peek\|/.test(control) && !/data-table="sp\|/.test(control) && !/data-table="exileRandom\|/.test(control));
  ok('the table window itself is unchanged by the member', subsystems.cardTableView(c, ctx, 'table').includes(`data-table="resolve|${bolt}|"`));
  const face = subsystems.companionFace(c, 'conjured', cc.id);
  ok('the features pane is the companion\'s tab inside a disabled fieldset, without the switch', face.startsWith('<fieldset disabled class="companionface">') && face.includes('Lira') && !face.includes('companionswitch'));
  check('an unknown member has no face', subsystems.companionFace(c, 'conjured', 'nobody'), '');
  const offer = subsystems.cardcastingPanel(c, { ...ctx, deckView: 'deck', grants: {} });
  ok('the Squad panel offers to hand a member over', offer.includes(`data-action="hand-over" data-member="${cc.id}"`));
  const grants = { [cc.id]: { url: 'https://x/app/cards.html?view=control', name: 'Lira', viewers: 1, since: 'now' } };
  const given = subsystems.cardcastingPanel(c, { ...ctx, deckView: 'deck', grants });
  ok('handed over, it shows the link, who is watching, Copy and Take back', given.includes('value="https://x/app/cards.html?view=control"') && /handed to the GM · 1 watching/.test(given) && given.includes(`data-action="take-back" data-member="${cc.id}"`) && given.includes('data-action="copy-grant-link"'));
  ok('and the roster flags the member', subsystems.cardcastingPanel(c, { ...ctx, deckView: 'table', grants }).includes('⚑'));
  c.tableEnd();
  ok('with no encounter the control view says so', /No encounter in play/.test(subsystems.cardTableView(c, ctx, 'control', cc.id)));
}

console.log('\na card with several modes asks on the way in');
{
  const c = new Character(blankDocument({ name: 'Dealer', level: 9 }));
  c.data.cardcasting.enabled = true;
  c.data.cardcasting.copyOnCast = true;
  c.data.cardcasting.cards = [
    { name: 'Bolt', qty: 1, cost: '1', color: 'R', mana: '', effect: 'Fire Blast', dice: '0 SP: 5d6; boost (1 SP): 7d6', sphere: 'Destruction', tags: '' },
    { name: 'Hex', qty: 1, cost: '1', color: 'B', mana: '', effect: 'Curse', dice: '2d4', sphere: 'Death', tags: '' },
  ];
  c.recompute();
  c.tableStart();
  const t = c.data.cardcasting.table;
  const bolt = t.hand.find((id) => id.startsWith('0#'));
  const hex = t.hand.find((id) => id.startsWith('1#'));
  const ctx = { ...blankView(), tab: 'cardcasting', deckView: 'table', rollFormat: 'template' };
  const hand = subsystems.cardTableView(c, ctx, 'hand');
  ok('a many-mode card offers Cast… and no plain Cast; a one-mode card the reverse',
    hand.includes(`data-table="pick|${bolt}|"`) && !hand.includes(`data-table="play|${bolt}|cast"`)
    && hand.includes(`data-table="play|${hex}|cast"`) && !hand.includes(`data-table="pick|${hex}|"`));
  const open = subsystems.cardTableView(c, { ...ctx, castPick: bolt }, 'hand');
  const form = open.match(/<div class="mcard mini castpick"[^]*?<\/select>/)?.[0] || '';
  ok('opened, the chooser lists the modes with their dice and price, each with its own Roll20 text',
    form.includes('<option value="0 SP" data-sp="0" data-copytext="&amp;{template:default} {{name=Bolt: Fire Blast}} {{0 SP=[[5d6]]}}')
    && form.includes('<option value="boost (1 SP)" data-sp="1"') && /boost \(1 SP\): 7d6 \(1 SP\)</.test(form));
  ok('with a points field and Cast, Ongoing and a way out', open.includes('name="sp"') && open.includes(`data-table="play|${bolt}|cast"`)
    && open.includes(`data-table="play|${bolt}|ongoing"`) && open.includes('data-table="pick||"'));
  ok('the chooser is the hand\'s: the table window never draws it', !subsystems.cardTableView(c, { ...ctx, castPick: bolt }, 'table').includes('castpick'));
  ok('the sheet draws it too', subsystems.cardcastingPanel(c, { ...ctx, castPick: bolt }).includes('castpick'));
}
console.log('\na card opens out to be read or edited at length');
{
  const c = new Character(blankDocument({ name: 'Dealer', level: 9 }));
  c.data.cardcasting.enabled = true;
  c.data.cardcasting.cards = [
    { name: 'Bolt', qty: 1, cost: '1', color: 'R', mana: '', effect: 'Fire Blast, a long effect that wants room', dice: '0 SP: 5d6; boost (1 SP): 7d6', sphere: 'Destruction', tags: '' },
  ];
  c.recompute();
  const ctx = { ...blankView(), tab: 'cardcasting', deckView: 'deck', rollFormat: 'template' };
  const shut = subsystems.cardcastingPanel(c, ctx);
  ok('a face shut has the opener, a one-line Dice field and a three-line text', shut.includes('data-table="expand|cardcasting.cards.0|"')
    && shut.includes('<input type="text" class="dice"') && /rows="3"[^>]*>Fire Blast/.test(shut) && !/class="mcard R open"/.test(shut));
  ctx.openCards = new Set(['cardcasting.cards.0']);
  const open = subsystems.cardcastingPanel(c, ctx);
  ok('opened: the face is marked, the text has nine lines, the Dice field is a line a roll', /class="mcard R open"/.test(open)
    && /rows="9"[^>]*>Fire Blast/.test(open) && /<textarea class="dice"[^>]*rows="3"[^>]*>0 SP: 5d6\nboost \(1 SP\): 7d6<\/textarea>/.test(open));
  c.tableStart();
  const id = c.data.cardcasting.table.hand[0];
  const tctx = { ...ctx, deckView: 'table', openCards: new Set() };
  const hand = subsystems.cardTableView(c, tctx, 'hand');
  ok('a card in hand has the opener and no roll list', hand.includes(`data-table="expand|${id}|"`) && !hand.includes('class="rolls"'));
  tctx.openCards.add(id);
  const wide = subsystems.cardTableView(c, tctx, 'hand');
  ok('opened, it is marked and lists its rolls worked out', new RegExp(`class="mcard mini R open"[^>]*data-card="${id}"`).test(wide)
    && /<div class="rolls"><span class="roll"><b>0 SP<\/b> 5d6<\/span><span class="roll"><b>boost \(1 SP\)<\/b> 7d6 <small>1 SP<\/small><\/span><\/div>/.test(wide));
}
console.log('\nthe squad on the deck and at the table');
{
  const c = new Character(blankDocument({ name: 'Nico', level: 15 }));
  const p = c.data.cardcasting;
  Object.assign(p, { enabled: true, manaPool: true, cooldown: true, colors: 'RBU', castingStat: 'Int' });
  p.mods.coloredMana = 3;
  c.addCompanion('conjured');
  const cc = c.data.conjured.at(-1);
  Object.assign(cc, { name: 'Lira', archetypes: { mage: true }, talents: [{ name: 'Magical Companion' }], levelSource: 'override', levelOverride: 12 });
  cc.tradition = { name: 'Fey', drawbacks: ['Card Casting', 'Cooldown', 'Mana Pool', 'Colored Mana (WG)'], boons: [] };
  p.cards = [
    { name: 'Bolt', qty: 2, cost: '1', color: 'R', mana: '', effect: 'Fire Blast', sphere: 'Destruction', tags: '', dice: '5d6' },
    { name: 'Mend', qty: 2, cost: '1', color: 'W', mana: '', effect: 'Cure', sphere: 'Life', tags: '', dice: '', owner: cc.id },
  ];
  c.recompute();
  const ctx = { ...blankView(), tab: 'cardcasting', deckView: 'deck', rollFormat: 'template' };
  const deck = subsystems.cardcastingPanel(c, ctx);
  ok('the deck view has a squad panel with the member and its deck', deck.includes('Squad: Multi-Headed Play') && deck.includes('<strong>Lira</strong>') && /badge ok[^>]*>combines</.test(deck));
  ok('each caster\'s deck is a view of its own: the character\'s faces and add buttons here', deck.includes('Nico’s deck') && deck.includes('Lira’s deck')
    && (deck.match(/data-add="cardcasting\.cards"/g) || []).length === 2 && deck.includes('data-item="cardcasting.cards|0|name"') && !deck.includes('data-item="cardcasting.cards|1|name"'));
  const hers = subsystems.cardcastingPanel(c, { ...ctx, deckView: `deck:${cc.id}` });
  ok('and the member\'s on its own, each face with an owner pick that moves it', (hers.match(/data-add="cardcasting\.cards"/g) || []).length === 2
    && (deck.match(/data-item="cardcasting\.cards\|\d+\|owner"/g) || []).length === 1 && (hers.match(/data-item="cardcasting\.cards\|\d+\|owner"/g) || []).length === 1
    && hers.includes(`<option value="${cc.id}" selected>Lira</option>`));

  ctx.deckView = 'table';
  const shut = subsystems.cardcastingPanel(c, ctx);
  ok('the roster offers the member before the encounter, out', new RegExp(`data-table="squad\\|${cc.id}\\|"[^>]*>○ Lira`).test(shut) && !shut.includes('with Lira'));
  c.tableSquad(cc.id, true);
  let seed = 3;
  c.rng = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  c.tableStart();
  const t = p.table;
  const mend = [...t.deck, ...t.hand].find((id) => id.startsWith('1#'));
  c.tableMove(mend, 'hand');
  const bolt = [...t.deck, ...t.hand].find((id) => id.startsWith('0#'));
  c.tableMove(bolt, 'hand');
  const hand = subsystems.cardTableView(c, ctx, 'hand');
  ok('with the member at the table the head says so and the roster shows it in', hand.includes('with Lira') && new RegExp(`data-table="squad\\|${cc.id}\\|"[^>]*>✓ Lira`).test(hand));
  ok('a member\'s card wears its owner\'s initial', new RegExp(`data-card="${mend}"[^>]*>\\s*<div class="bar title">\\s*<span class="owner" title="Lira&#39;s card">L</span>`).test(hand));
  ok('a one-mode card keeps its plain Cast, with a … beside it to cast as a member', hand.includes(`data-table="play|${bolt}|cast"`) && hand.includes(`data-table="pick|${bolt}|"`)
    && hand.includes(`data-table="play|${mend}|cast"`) && hand.includes(`data-table="pick|${mend}|"`));
  const open = subsystems.cardTableView(c, { ...ctx, castPick: mend }, 'hand');
  const who = open.match(/<select name="who"[^]*?<\/select>/)?.[0] || '';
  ok('the chooser offers who casts, the character first and by default', /<option value="" selected>Nico \(CL \d+\)/.test(who) && new RegExp(`<option value="${cc.id}">Lira \\(CL ${cc.calc.casting.cl}\\)`).test(who));
  const table = subsystems.cardTableView(c, ctx, 'table');
  ok('the shared screen sees who is in but has no roster buttons', table.includes('with Lira') && !table.includes('data-table="squad|'));
}

console.log('\na character may have more than one template');
{
  const c = new Character(blankDocument({ name: 'Templated', level: 5 }));
  const blank = (name) => ({ tab: null, name, link: null, approvalLink: null, features: [] });
  c.listAdd('templates', blank('Half-Fiend'));
  check('one template: Add template still offered', combat.renderTemplatePanel(c, CTX).includes('Add template'), true);
  c.listAdd('templates', blank('Lich'));
  const html = combat.renderTemplatePanel(c, CTX);
  check('two templates, each its own panel, and Add template once',
    [(html.match(/data-tmpl=/g) || []).length, (html.match(/Add template/g) || []).length], [2, 1]);
}

console.log('\na companion skill’s Misc is a number-or-formula box showing what it came to');
{
  const c = new Character(blankDocument({ name: 'Skill Misc', level: 6 }));
  const i = c.data.animalCompanion[0].skills.findIndex((s) => s.name === 'Perception');
  c.setItem('animalCompanion.0.skills', i, 'misc', '1 + 2');
  const html = subsystems.companionPanel(c, 'animalCompanion');
  const cell = new RegExp(`<span class="xf has-value"[^>]*>\\s*<input type="text"[^>]*value="1 \\+ 2"[^>]*data-item="animalCompanion\\.0\\.skills\\|${i}\\|misc" data-kind="expr"[^]*?<span class="xf-view"[^>]*>3</span>`);
  ok('the box holds the formula and shows 3', cell.test(html));
  ok('and no skill Misc is a plain number box', !/type="number"[^>]*data-item="animalCompanion\.0\.skills\|\d+\|misc"/.test(html));
}

console.log('\na companion’s bonus boxes are number-or-formula boxes; its temporary HP stays a number');
{
  const c = new Character(blankDocument({ name: 'Companion Boxes', level: 6 }));
  c.listAdd('animalCompanion.0.attacks', { type: 'Bite', damage: '1d6', bonus: 0, dmgBonus: 0 });
  c.listAdd('eidolon.0.attacks', { type: 'Claw', damage: '1d4', bonus: 0, dmgBonus: 0 });
  c.set('animalCompanion.0.attackBonus', '1 + 1');
  const boxes = (html) => {
    const all = [...html.matchAll(/<input type="(number|text)"[^>]*?data-(?:set|item)="(?:animalCompanion|eidolon)\.0\.([^"]+)"\s+data-kind="(\w+)"/g)];
    return Object.fromEntries(all.map(([, type, path, kind]) => [path.replace(/\|\d+\|/, '|#|').replace(/scores\.\w+\./, 'scores.*.'), `${type}/${kind}`]));
  };
  const ac = boxes(subsystems.companionPanel(c, 'animalCompanion'));
  const eid = boxes(subsystems.companionPanel(c, 'eidolon'));
  check('these take a formula', ['hp.bonus', 'scores.*.misc', 'attackBonus', 'attacks|#|bonus', 'attacks|#|dmgBonus',
    'skills|#|ranks', 'skills|#|misc'].map((k) => ac[k]).concat(['scores.*.evo', 'bonusEvoPoints'].map((k) => eid[k])),
  Array(9).fill('text/expr'));
  check('so do the level penalty and base scores', ['masterLevelPenalty', 'scores.*.base'].map((k) => ac[k]),
    ['text/expr', 'text/expr']);
  check('temporary HP stays a number', ac['hp.temp'], 'number/number');
  ok('a formula shows what it came to', /value="1 \+ 1"[^>]*data-set="animalCompanion\.0\.attackBonus" data-kind="expr"[^]*?<span class="xf-view"[^>]*>2<\/span>/
    .test(subsystems.companionPanel(c, 'animalCompanion')));
}

console.log('\nevery tracker row has a grip, on the Trackers tab and the session Resources card');
{
  const c = new Character(blankDocument({ name: 'Grips', level: 6 }));
  c.addTracker({ name: 'Burn', maxFormula: '7' });
  c.addTracker({ name: 'Focus', maxFormula: '2' });
  const count = (html, re) => (html.match(re) || []).length;
  const tab = trackers.renderTrackersPanel(c, { ...CTX, editTracker: null });
  const card = overview.renderDashboardPanel(c, CTX);
  const n = c.trackers.length;
  check('Trackers tab: one drop row and one grip a tracker',
    [count(tab, /data-trackerdrop="/g), count(tab, /<span class="grip" data-trackergrip /g)], [n, n]);
  check('Resources card: the same',
    [count(card, /class="dashtracker[^"]*" data-trackerdrop="/g), count(card, /<span class="grip" data-trackergrip /g)], [n, n]);
}
console.log('\na familiar’s abilities are a table, and can be replaced, removed and added by hand');
{
  const c = new Character(blankDocument({ name: 'Familiar By Hand', level: 6 }));
  c.set('familiar.0.replacedAbilities.alertness', 'Sharp Eyes');
  c.set('familiar.0.abilityNotes.alertness', 'Written before the rename');
  c.set('familiar.0.removedAbilities.improved evasion', true);
  c.set('familiar.0.abilityNotes.improved evasion', 'Kept with the removed one');
  c.listAdd('familiar.0.addedAbilities', { name: 'Extra Sense', level: 3 });
  c.listAdd('familiar.0.addedAbilities', { name: 'Improved Evasion', level: 3 });
  c.listAdd('familiar.0.addedAbilities', { name: 'Far Off', level: 9 });
  c.data.uiPrefs.collapsed = new Proxy({}, { get: (_, key) => foldValue(String(key), true) });
  const html = subsystems.companionPanel(c, 'familiar');
  const rows = html.split('<tr').slice(1).map((r) => `<tr${r.split('</tr>')[0]}`);
  const row = (re) => rows.filter((r) => re.test(r));
  const one = (re) => { const hit = row(re); return hit.length === 1 ? hit[0] : ''; };
  ok('the abilities are one table with a row each', /<table class="compabilities stacked">/.test(html) && !/class="gainrow/.test(html));
  const sharp = one(/value="Sharp Eyes"/);
  ok('a replaced ability is typed over in its name box, which keeps the table name',
    /Replaces alertness\./.test(sharp) && /data-set="familiar\.0\.replacedAbilities\.alertness"/.test(sharp) && /placeholder="Alertness"/.test(sharp));
  ok('an unchanged one has its own name in the box', /value="share spells"[^>]*data-set="familiar\.0\.replacedAbilities\.share spells"/.test(html));
  const gone = one(/<tr class="removed">/);
  ok('a removed one stays in its level, struck, with its tick on and its notes',
    /<span class="aname">improved evasion<\/span>/.test(gone) && /Removed\./.test(gone)
    && /checked\s+data-set="familiar\.0\.removedAbilities\.improved evasion"/.test(gone)
    && /Kept with the removed one/.test(gone) && !/replacedAbilities/.test(gone));
  const extra = one(/addedAbilities\|0\|name/);
  ok('an added one has its level, name and notes boxes, and a ×',
    /Added by hand\./.test(extra) && /data-item="familiar\.0\.addedAbilities\|0\|level"/.test(extra)
    && /data-item="familiar\.0\.addedAbilities\|0\|notes"/.test(extra) && /data-remove="familiar\.0\.addedAbilities\|0"/.test(extra)
    && !/replacedAbilities|removedAbilities/.test(extra));
  ok('one added under a removed one’s name does not take its notes',
    !/Kept with the removed one/.test(one(/addedAbilities\|1\|name/)));
  ok('one not reached yet is shown, dimmed', /<tr class="future">[^]*Not reached yet\./.test(one(/addedAbilities\|2\|name/)));
  ok('notes left by a rename are shown as not on the list',
    /<tr class="unlisted">[^]*Not on the list\.[^]*Written before the rename/.test(one(/<tr class="unlisted">/)));
  ok('the list has an Add button', /data-add="familiar\.0\.addedAbilities"/.test(html));
  ok('a companion with no archetype field has none of these', !/addedAbilities|removedAbilities|replacedAbilities/.test(subsystems.companionPanel(c, 'eidolon')));
}
console.log('\nthe Extensions tab: a shelf of many blocks arrives with every pack folded');
{
  const { runtime } = await import('../app/js/extension-runtime.js');
  const { normalizeExtension } = await import('../app/js/extensions.js');
  const had = runtime.bundled;
  const pack = (id, n) => normalizeExtension({ id, name: id, blocks: Array.from({ length: n }, (_, i) => ({ kind: 'note', name: `${id} note ${i}` })) });
  const c = new Character(blankDocument({ name: 'Shelf', level: 1 }));
  const draw = (extSearch = '') => manager.renderSystemManagerPanel(c, { ...shutCtx(), extSearch });
  const packs = (html) => [...html.matchAll(/<div class="foldsub extpack( collapsed)?">/g)].map((m) => !!m[1]);
  const panelShut = (html) => /<section class="panel span2 collapsed"><h3>Extension blocks/.test(html);
  runtime.bundled = [pack('small-a', 30), pack('small-b', 30)];
  ok('a short shelf draws its small packs open', packs(draw()).join() === 'false,false');
  ok('and its panel starts open', !panelShut(draw()));
  runtime.bundled = [pack('small-a', 30), pack('small-b', 30), ...Array.from({ length: 6 }, (_, i) => pack(`more-${i}`, 30))];
  // Every edit on the ⚙ tab redraws this panel, so a long shelf starts as its heading alone.
  const shut = draw();
  ok('a long shelf starts folded to its heading', panelShut(shut) && packs(shut).length === 0);
  c.data.uiPrefs.collapsed = { 'ext-blocks': false };
  const many = draw();
  ok('opened, it folds every pack', packs(many).length === 8 && packs(many).every(Boolean) && !/data-action="ext-add-block"/.test(many));
  c.data.uiPrefs.collapsed = { 'ext-blocks': false, 'extpack:small-a': false };
  ok('and a pack opened by hand stays open', packs(draw()).filter((x) => !x).length === 1);
  ok('a search still shows what it finds', /data-action="ext-add-block"/.test(draw('more-3 note 7')));
  // A keystroke in the search redraws only the list and the count
  // (sheet-element.js #refreshShelf); they must read as the panel draws them.
  const alone = (extSearch) => manager.extensionShelf(c, { ...shutCtx(), extSearch });
  const same = (extSearch) => {
    const html = draw(extSearch);
    const { count, list } = alone(extSearch);
    return html.includes(`<span data-ext-count style="display:contents">${count}</span>`)
      && html.includes(`<div class="rowlist" data-ext-shelf>${list}</div>`);
  };
  ok('the shelf drawn alone matches the panel, searching or not',
    ['', 'note', 'more-3 note 7', 'nothing like this'].every(same));
  ok('its count says how many match', alone('more-3').count.includes('30 of 240')
    && alone('').count === '' && /Nothing matches/.test(alone('nothing like this').list));
  runtime.bundled = had;
}

console.log('\nthe search list over a long picker');
{
  const { rankRows, ownChoice, searchListRows, searchRowsHtml } = await import('../app/js/ui/search-list.js');
  const rows = [
    { value: '', label: '-', side: '', group: '' },
    { value: 'ac.insight', label: 'Insight bonus to AC', side: 'ac.insight', group: 'Armor class' },
    { value: 'ac.natural', label: 'Natural Armor bonus to AC', side: 'ac.natural', group: 'Armor class' },
    { value: 'ac.touch', label: 'Touch AC', side: 'ac.touch', group: 'Armor class' },
    { value: 'hp.total', label: 'Max hit points', side: 'hp.total', group: 'Hit points' },
    { value: 'int.score', label: 'Intelligence', side: 'int.score', group: 'Ability scores' },
    { value: 'skill.intimidate', label: 'Intimidate', side: 'skill.intimidate', group: 'Skills' },
    { value: 'sphere.telekinesis.cl', label: 'Telekinesis: caster level', side: 'sphere.telekinesis.cl', group: 'Spheres' },
    { value: 'familiar.ac.touch', label: 'Tau-to: Touch AC', side: 'familiar.ac.touch', group: 'Tau-to' },
  ];
  const found = (typed) => rankRows(rows, typed).map((r) => r.value);
  check('nothing typed is the whole list as it stands', found('  ').length, rows.length);
  check('"int" finds Intelligence first, and nothing from the middle of a word', found('int'), ['int.score', 'skill.intimidate']);
  check('a later word of a name counts', found('armor'), ['ac.natural', 'ac.insight', 'ac.touch']);
  check('so does the formula name, as written', found('ac.touch'), ['ac.touch', 'familiar.ac.touch']);
  check('every word typed must be there, in any order', found('touch tau'), ['familiar.ac.touch']);
  check('capitals do not matter', found('TELEK'), ['sphere.telekinesis.cl']);
  check('a name nothing goes by may be the player\u2019s own', [ownChoice(rows, ' Fury '), ownChoice(rows, 'touch ac'), ownChoice(rows, 'INT.SCORE'), ownChoice(rows, '')], ['Fury', '', '', '']);
  const whole = searchRowsHtml(rankRows(rows, ''), { current: 'int.score', at: 5 });
  ok('untyped, the groups are headings and the held choice is marked',
    (whole.match(/class="sl-group"/g) || []).length === 6 && /class="sl-row on"[^>]*data-sl="5" aria-selected="true"/.test(whole));
  const some = searchRowsHtml(rankRows(rows, 'int'), { typed: 'int', own: 'int' });
  ok('typed, each row says its group and the own name is the last row',
    !some.includes('sl-group') && some.includes('<span class="sl-in">Ability scores</span>') && /data-sl="2"[^>]*>\s*<span class="sl-label">Use \u201cint\u201d/.test(some));
  ok('a name is escaped', searchRowsHtml([{ value: 'x', label: '<b>', side: '', group: '' }]).includes('&lt;b&gt;'));
  ok('nothing found says so', searchRowsHtml([], { typed: 'zz' }).includes('Nothing matches.'));

  const c = new Character(blankDocument({ id: 'zz-search', name: 'Search', level: 3 }));
  c.set('equipment.gear', [{ name: 'Ring', slot: 'Ring 1', bonuses: [{ value: 1, type: 'Deflection', target: 'ac.total' }] }]);
  const html = gear.renderGearPanel(c, {});
  ok('the gear type and To pickers open as search lists',
    /<select data-item="equipment\.gear\|0\|bonuses\.0\.type"[^>]*data-search="own"/.test(html)
      && /<select class="target"[^>]*data-search /.test(html));

  const tmplRows = searchListRows([
    { value: '', text: '—', group: '' },
    { value: 'Mindseer (simple template)', text: 'Mindseer (simple template)', group: 'Simple class template' },
    { value: 'Simple class template (Martial)', text: 'Simple class template (Martial)', group: 'Simple class template' },
  ]);
  check('searchListRows strips redundant (simple template) suffix under Simple class template group',
    tmplRows.slice(1).map((r) => [r.value, r.label]),
    [['Mindseer (simple template)', 'Mindseer'], ['Simple class template (Martial)', 'Simple class template (Martial)']]);
  check('rankRows matches both class name and "simple" on cleaned simple-template rows',
    [rankRows(tmplRows, 'mind').map((r) => r.value), rankRows(tmplRows, 'simple').map((r) => r.value)],
    [['Mindseer (simple template)'], ['Simple class template (Martial)', 'Mindseer (simple template)']]);
}


console.log('\na casting or manifesting block picks one of the character’s classes');
{
  const c = new Character(blankDocument({ id: 'zz-classpick', name: 'Pick', level: 6 }));
  c.listAdd('vancian.classes', { name: '', slotType: 'Wizard' });
  c.listAdd('psionics.classes', { name: '', stat: 'Int', stat2: '', curveTotal: 343, manifesterLevelOverride: null, powers: [] });
  const pick = (html, list) => (html.split(`<select data-item="${list}|0|name"`)[1] || '').split('</select>')[0];
  const blankOnly = (html, list) => [...pick(html, list).matchAll(/<option value="([^"]*)"/g)].map((x) => x[1]).join() === '';
  ok('with no classes yet the picker offers only the blank, as every class picker does',
    blankOnly(subsystems.vancianPanel(c, {}), 'vancian.classes') && blankOnly(subsystems.psionicsPanel(c, {}), 'psionics.classes'));
  c.set('classes', [{ name: 'Wizard', levelsOverride: 4 }, { name: 'Psion', levelsOverride: 2 }]);
  c.setItem('psionics.classes', 0, 'name', 'Wilder');
  const v = pick(subsystems.vancianPanel(c, {}), 'vancian.classes');
  const p = pick(subsystems.psionicsPanel(c, {}), 'psionics.classes');
  ok('with classes it is a picker of them', v.includes('>Wizard<') && v.includes('>Psion<') && v.includes('<option value="" selected>'));
  ok('a name that is not one of them stays, marked', p.includes('<option value="Wilder" selected>Wilder *<') && p.includes('>Psion<'));
}


console.log('\nprototype-polluting inline names and paths are blocked');
{
  const c = new Character(blankDocument({ id: 'zz-proto', name: 'Proto', level: 3 }));
  const payloads = [
    '{__proto__.attrs = "onload=alert(1)"}',
    '{constructor.prototype.attrs = "onload=alert(1)"}',
    '{prototype.attrs = "onload=alert(1)"}',
    '{__proto__.polluted = 1}',
    '{foo.__proto__.bar = 2}',
  ];
  c.set('notes', [{ title: 'Attack', body: payloads.join('\n') }]);
  const html = overview.renderOverviewPanel(c, blankView());
  ok('Object.prototype gained no attrs key', !Object.prototype.hasOwnProperty.call(Object.prototype, 'attrs'));
  ok('Object.prototype gained no polluted key', !Object.prototype.hasOwnProperty.call(Object.prototype, 'polluted'));
  ok('Object.prototype gained no bar key', !Object.prototype.hasOwnProperty.call(Object.prototype, 'bar'));
  ok('Overview contains no injected attribute', !html.includes('onload=alert(1)'));
  c.set('__proto__.pollutedViaSet', 1);
  ok('model.set ignores __proto__ paths', !Object.prototype.hasOwnProperty.call(Object.prototype, 'pollutedViaSet'));
}


console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
