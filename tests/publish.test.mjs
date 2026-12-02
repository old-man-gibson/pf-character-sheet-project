/** Tests what leaves the browser when a character is published.
 *
 *  The suite comes in two halves, because the claim worth making can only be
 *  made by something that does not have the packs. The first half registers
 *  the bundled packs and publishes. The second writes the two documents out
 *  and reads them back in a *child process* with nothing registered at all,
 *  which is the only honest way to ask the question: table registration is
 *  module-global, so there is no un-registering inside one process, and a fake
 *  would be testing the fake.
 *
 *  Run: node tests/publish.test.mjs */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Character } from '../app/js/model.js';
import * as model from '../app/js/model.js';
import { mergeTables, registerTables } from '../app/js/extensions.js';
import { citedSources, describePublish, publishDocument } from '../app/js/publish.js';
import { setAltTrainingTables } from '../app/js/model/subsystems/alt-training.js';
import { blankDocument } from '../app/js/convert.js';
import { COMPANION_KINDS, companionAbilityText as companionText } from '../app/js/companions.js';
import { fixtureIds, hasFixtures, loadCharacter } from './fixtures.mjs';

let pass = 0;
let fail = 0;

const check = (label, actual, expected) => {
  if (JSON.stringify(actual) === JSON.stringify(expected)) pass++;
  else {
    fail++;
    console.log(`  FAIL ${label}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }
};

/** Every pack a deployment carries, from either folder the app reads. */
function bundledPacks() {
  const packs = [];
  for (const dir of [join('data', 'extensions'), join('private', 'extensions')]) {
    const indexPath = join(dir, 'index.json');
    if (!existsSync(indexPath)) continue;
    for (const e of JSON.parse(readFileSync(indexPath, 'utf8')).extensions || []) {
      const file = join(dir, e.file);
      if (existsSync(file)) packs.push(JSON.parse(readFileSync(file, 'utf8')));
    }
  }
  return packs;
}

registerTables(mergeTables(bundledPacks()), model);

/*  Feats, spells and powers travel as the pack's words beside the player's
 *  own, never in their place, and a sheet with no pack reads them there. A
 *  small catalogue of our own, so this runs whatever the roster holds; the
 *  bundled tables are registered again after it. */
{
  model.setFeatCatalogue({ feats: [{ name: 'Power Attack', type: 'Combat', text: 'Trade attack for damage.', source: 'Core' }] });
  model.setSpellCatalogue({ spells: [{ name: 'Shield', school: 'abjuration', text: 'An invisible disc.', source: 'Core' }] });
  model.setPowerCatalogue({ powers: [{ name: 'Mind Thrust', discipline: 'telepathy', text: 'Deal damage to a mind.', source: 'Psionics' }] });
  const c = new Character(blankDocument({ name: 'Cited' }));
  c.data.featGroups = [{ name: 'Feats', entries: [{ name: 'Power Attack', detail: '', note: 'mine' }, { name: 'Homebrew Feat', detail: '', note: '' }] }];
  c.data.vancian.prepared = [{ prepUsed: '', classLevel: '', name: 'Shield', note: '' }];
  c.data.psionics.classes = [{ name: 'Psion', stat: 'Int', stat2: '', curveTotal: 343, manifesterLevelOverride: 1, powers: [{ name: 'Mind Thrust', level: 1, note: '' }] }];
  const { doc: out, report: r } = publishDocument(c.toJSON());
  const feat = out.featGroups[0].entries[0];
  check('a feat carries the pack’s words as cited, and the player’s note is untouched',
    [feat.cited?.text, feat.cited?.source, feat.note], ['Trade attack for damage.', 'Core', 'mine']);
  check('so do a prepared spell and a power',
    [out.vancian.prepared[0].cited?.text, out.psionics.classes[0].powers[0].cited?.text], ['An invisible disc.', 'Deal damage to a mind.']);
  check('each is counted under its kind, and the unpacked one is named',
    [r.carriedBy.feat, r.carriedBy.spell, r.carriedBy.power, r.unknown], [1, 1, 1, ['feat: Homebrew Feat']]);
  // No pack at all now: what the sheet reads is the cited text.
  model.setFeatCatalogue({ feats: [] });
  const reopened = new Character(out).toJSON();
  // Reopening gives the character its Level Up slots, ahead of this group.
  const back = reopened.featGroups.find((g) => g.name === 'Feats').entries[0];
  check('with no pack, the published feat still shows its text, and says where it came from',
    [model.featDetails(back).known, model.featDetails(back).text, model.featDetails(back).cited], [true, 'Trade attack for damage.', true]);
  check('and an unpublished one shows nothing, as before', model.featDetails({ name: 'Power Attack' }).known, false);
  model.setFeatCatalogue({ feats: [{ name: 'Power Attack', type: 'Combat', text: 'Corrected since.', source: 'Core' }] });
  check('with the pack back, the pack answers rather than the copy',
    [model.featDetails(back).cited, model.featDetails(back).text], [false, 'Corrected since.']);
  registerTables(mergeTables(bundledPacks()), model);
}

/*  A published sheet lists the sources of the pack text it includes, one
 *  line per book. Made-up entries, so this runs whatever the roster holds. */
{
  model.setFeatCatalogue({ feats: [
    { name: 'Test Feat', text: 'One.', source: 'Test Book pg. 12' },
    { name: 'Other Feat', text: 'Two.', source: 'Test Book p. 40' },
  ] });
  model.setSpellCatalogue({ spells: [{ name: 'Test Spell', text: 'Three.', source: 'Second Book, pgs. 4–7 (Test Press)' }] });
  model.setCardcastingTables({ manipulations: [{ name: 'Test Draw', group: 'Hand', text: 'Four.', source: 'A Third Book' }] });
  const c = new Character(blankDocument({ name: 'Sourced' }));
  c.data.featGroups = [{ name: 'Feats', entries: [{ name: 'Test Feat' }, { name: 'Other Feat' }, { name: 'Homebrew Feat' }] }];
  c.data.vancian.prepared = [{ name: 'Test Spell' }];
  c.set('cardcasting.manipulations', [{ name: 'Test Draw', count: 1, group: 'Hand', note: '' }]);
  const { doc } = publishDocument(c.toJSON());
  check('a published sheet lists one line per book, page references dropped, sorted', citedSources(doc),
    ['A Third Book', 'Second Book (Test Press)', 'Test Book']);
  check('a sheet with no pack text lists none', citedSources(new Character(blankDocument({ name: 'Bare' })).toJSON()), []);
  registerTables(mergeTables(bundledPacks()), model);
}

/*  An Alternate Training technique is a name on the sheet and a record in a
 *  pack. The record travels under `altTraining.cited`, and a sheet with no
 *  pack reads the ladder from it. A tiny catalogue of our own, so this runs
 *  whatever the roster holds; the bundled tables are registered again after. */
{
  const technique = {
    name: 'Test Technique',
    prereq: { key: 'bab', text: 'At least 3/4 BAB progression' },
    talents: { side: 'combat', sphere: 'Athletics' },
    grants: {
      1: [{ text: 'A feat', feat: true, name: 'Some Feat', cite: 'REF' }],
      3: [{ text: 'A talent', talent: true, name: 'Some Talent' }],
    },
    repeat: { text: 'A talent of choice', short: 'A talent', talent: true, pick: { label: 'Talent', placeholder: 'Which?' } },
  };
  setAltTrainingTables({ levels: [1, 3, 5, 7, 9], repeatFrom: 7, techniques: [technique], links: { REF: 'https://example.test/ref', UNUSED: 'https://example.test/x' } });
  const c = new Character(blankDocument({ name: 'Trained', level: 7 }));
  c.data.altTraining.technique = 'Test Technique';
  const { doc: out, report: r } = publishDocument(c.toJSON());
  check('the technique record travels with the document',
    [out.altTraining.cited?.technique?.name, out.altTraining.cited?.levels, out.altTraining.cited?.repeatFrom],
    ['Test Technique', [1, 3, 5, 7, 9], 7]);
  check('only the cite links the technique uses travel', Object.keys(out.altTraining.cited?.links || {}), ['REF']);
  check('it is counted under its kind', r.carriedBy.technique, 1);
  // No pack at all now: the ladder still stands, read from the copy.
  setAltTrainingTables({});
  const back = new Character(out).data.altTraining.calc;
  check('with no pack, the published technique is still known', [back.technique, back.unknown, back.cited], ['Test Technique', false, true]);
  check('and its ladder is the one it carried',
    back.rows.filter((row) => row.grants.length).map((row) => [row.level, row.grants[0].name || row.grants[0].short]),
    [[1, 'Some Feat'], [3, 'Some Talent'], [7, 'A talent'], [9, 'A talent']]);
  check('and its cite link is there', back.links.REF, 'https://example.test/ref');
  check('publishing it again with no pack keeps the copy', publishDocument(out).doc.altTraining.cited.technique.name, 'Test Technique');
  const bare = new Character(c.toJSON()).data.altTraining.calc;
  check('an unpublished sheet with no pack does not know it', [bare.technique, bare.unknown], [null, true]);
  check('and publishing it reports the technique as not in any pack', publishDocument(c.toJSON()).report.unknown, ['technique: Test Technique']);
  registerTables(mergeTables(bundledPacks()), model);
}

if (!hasFixtures()) {
  console.log('publish: skipped -- no roster to read.');
  process.exit(0);
}

/** Whichever character in the roster leans hardest on pack content. */
const richest = fixtureIds()
  .map((id) => {
    const doc = new Character(loadCharacter(id)).toJSON();
    const { report } = publishDocument(doc);
    // Veils and maneuvers, which the stranger below reads back.
    const weight = (report.carriedBy.veil || 0) + (report.carriedBy.maneuver || 0)
      + report.outline.filter((o) => /^(veil|maneuver):/.test(o)).length;
    return { id, doc, weight };
  })
  .sort((a, b) => b.weight - a.weight)[0];

console.log(`publish: checking against ${richest.id}`);

/* ---------------- the transform ---------------- */

const before = JSON.stringify(richest.doc);
const { doc: published, report } = publishDocument(richest.doc);

check('publishing never touches the document it was given', JSON.stringify(richest.doc), before);
check('a published document is still a character the model accepts',
  new Character(published).toJSON().identity.name, richest.doc.identity.name);
check('publishing twice changes nothing the first pass did not',
  JSON.stringify(publishDocument(published).doc), JSON.stringify(published));
check('the report says something a button could print', /pack text/.test(describePublish(report)), true);

/*  Every entry the character references lands in exactly one bucket. If the
 *  four do not add up to what was referenced, something travelled unreported
 *  or was reported twice -- and the whole point of the report is that an
 *  author can trust it about a sheet only a stranger can judge. */
const named = (list) => (list || []).filter((r) => String(r?.name ?? '').trim()).length;
const g = richest.doc.grantedFeats || {};
const referenced = [...(richest.doc.akashic?.slots || []), ...(richest.doc.akashic?.kheshig || [])]
  .flatMap((s) => s.veils || []).filter((v) => v?.name).length
  + (richest.doc.maneuvers?.disciplines || [])
    .reduce((n, d) => n + (d.known || []).length + (d.custom || []).length, 0)
  + (richest.doc.featGroups || []).reduce((n, grp) => n + named(grp.entries), 0)
  + named([g.drawback, g.specialty, ...(g.others || [])])
  + named(richest.doc.vancian?.prepared)
  + (richest.doc.psionics?.classes || []).reduce((n, c) => n + named(c.powers), 0)
  // The tables a class reads its numbers from, and the manipulations taken.
  + (richest.doc.vancian?.classes || []).filter((c) => model.castingTable(c.slotType)).length
  + (richest.doc.psionics?.classes || []).filter((c) => model.psionicCurve(c.curveTotal)).length
  + named(richest.doc.cardcasting?.manipulations)
  // The Alternate Training technique, where one is named.
  + (String(richest.doc.altTraining?.technique || '').trim() ? 1 : 0)
  // Companion abilities with pack text and none of the player's own.
  + (() => {
    const m = new Character(richest.doc);
    return COMPANION_KINDS.reduce((n, kind) => n + (m.data[kind] || []).reduce((k, b) => {
      const names = new Set((b.calc?.gains || []).flatMap((x) => x.abilities || [x.text]).filter(Boolean));
      return k + [...names].filter((nm) => companionText(nm)
        && !String(b.abilityNotes?.[nm.trim().toLowerCase()] ?? '').trim()).length;
    }, 0), 0);
  })();
check('every referenced entry is accounted for exactly once',
  report.carried + report.outline.length + report.blank.length + report.unknown.length,
  referenced);

/*  "Carried" has to mean a reader can read it. A maneuver whose pack gave only
 *  its type is an outline, not content: the bundled Path of War catalogue is
 *  deliberately that way, and counting it as carried is how an author sends
 *  out a sheet of names with badges beside them believing it readable. */
for (const d of published.maneuvers?.disciplines || []) {
  const outlined = report.outline
    .filter((o) => o.startsWith(`maneuver: ${d.name} / `))
    .map((o) => o.slice(`maneuver: ${d.name} / `.length));
  check(`${d.name}: nothing counted as an outline has rules text`,
    outlined.filter((n) => String(d.notes?.[n]?.text ?? '').trim()), []);
}

/*  A discipline gives up its name and the maneuvers this character listed --
 *  never its catalogue. */
for (const d of published.maneuvers?.disciplines || []) {
  const listed = new Set([...(d.known || []), ...(d.custom || [])]);
  check(`${d.name} carries only what it listed`,
    Object.keys(d.notes || {}).filter((n) => !listed.has(n)), []);
}

/*  An encounter in progress is not the character, so the card table stays
 *  behind. The player's own count of manipulations is the character, and
 *  travels: dropping it showed a reader the table's number, not the author's. */
{
  const withCount = JSON.parse(JSON.stringify(richest.doc));
  withCount.cardcasting = {
    ...(withCount.cardcasting || {}), manipulationsAvailable: 'int.mod + 7', table: { active: true, round: 3 },
  };
  const out = publishDocument(withCount).doc;
  check("the player's own count of manipulations travels", out.cardcasting?.manipulationsAvailable, 'int.mod + 7');
  check('the encounter in progress does not', out.cardcasting?.table ?? null, null);
}

/* ---------------- what a stranger sees ---------------- */

/*  The half below needs a character that actually references a pack, and the
 *  public fixture references none -- it is invented rather than converted, and
 *  the repository ships no catalogue for it to draw on. So in a fresh clone
 *  (and in CI) this stands down and says so, exactly as the roster suites do
 *  for checks written against a named character.
 *
 *  This is a real coverage gap and not a comfortable one: materializing pack
 *  text is the whole claim of publish.js, and CI never exercises it. Closing
 *  it means a small test-only pack -- one discipline, one veil -- committed
 *  for the fixture to reference. */
if (richest.weight === 0) {
  console.log('\npublish: no character in this roster references a pack, so what a stranger\n'
    + '  sees is not checked here. It needs a roster with veils or maneuvers on it.');
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}

const APP = pathToFileURL(resolve('app', 'js')).href;
const STRANGER = `
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
/* Nothing registered: this process is a browser that has none of the packs. */
const { Character } = await import('${APP}/model.js');
const A = await import('${APP}/model/subsystems/akashic.js');
const N = await import('${APP}/model/subsystems/maneuvers.js');
const dir = process.argv[2];
const look = (file) => {
  const doc = new Character(JSON.parse(readFileSync(join(dir, file), 'utf8'))).toJSON();
  const veils = (doc.akashic?.slots || []).flatMap((s) => s.veils || []).filter((v) => v?.name);
  const disc = (doc.maneuvers?.disciplines || []).find((d) => (d.known || []).length);
  return {
    veil: veils.length ? A.veilDetails(veils[0]).desc : '',
    veilCount: veils.length,
    maneuver: disc ? N.maneuverDetails(disc, disc.known[0]).type : '',
  };
};
process.stdout.write(JSON.stringify({ plain: look('plain.json'), published: look('published.json') }));
`;

const dir = mkdtempSync(join(tmpdir(), 'publish-'));
writeFileSync(join(dir, 'plain.json'), JSON.stringify(richest.doc));
writeFileSync(join(dir, 'published.json'), JSON.stringify(published));
writeFileSync(join(dir, 'stranger.mjs'), STRANGER);

const seen = JSON.parse(execFileSync(process.execPath, [join(dir, 'stranger.mjs'), dir], {
  encoding: 'utf8',
}));

check('without the packs an unpublished character shows a stranger nothing',
  [seen.plain.veil, seen.plain.maneuver], ['', '']);
check('the published one still carries its veil text', seen.published.veil.length > 0, true);
check('and what its maneuvers are', seen.published.maneuver.length > 0, true);
check('a stranger is shown no more entries than the author had',
  seen.published.veilCount, seen.plain.veilCount);

console.log('publish: the numbers and texts a reader with no packs could not get');
{
  const { setCompanionAbilityText } = await import('../app/js/companions.js');
  model.setCardcastingTables({ manipulations: [{ name: 'Loaded Hand', group: 'Hand', text: 'Hold one more card.' }] });
  setCompanionAbilityText([{ name: 'Alertness', text: 'The master gains Alertness.', source: 'Core' }]);
  const c = new Character(blankDocument({ name: 'Packed', level: 8 }));
  c.listAdd('classes', { name: 'Wizard', hd: 6, bab: 0.5, goodFort: false, goodRef: false, goodWill: true,
    skillRanks: 2, archetypes: '', levelsOverride: 8, systems: [] });
  c.listAdd('vancian.classes', { name: 'Wizard', slotType: 'Wizard', stat: 'Int', stat2: '', prep: 'prepared', source: 'arcane',
    casterLevelOverride: 8, concentration: 0, spells: [0, 1, 2, 3, 4].map((level) => ({ level, perDay: null, known: null })) });
  c.listAdd('psionics.classes', { name: 'Psion', stat: 'Int', stat2: '', curveTotal: 343, manifesterLevelOverride: 8, powers: [] });
  c.set('cardcasting.manipulations', [{ name: 'Loaded Hand', count: 1, group: 'Hand', note: '' }]);
  c.addCompanion('familiar');
  const author = { slots: c.data.vancian.classes[0].spells.map((s) => s.slots), pp: c.data.psionics.classes[0].points };
  const { doc } = publishDocument(c.toJSON());
  // The reader: no casting, manifesting, manipulation or companion text at all.
  model.setVancianTables({ classes: [] });
  model.setPsionicTables({ curves: [] });
  model.setCardcastingTables({ manipulations: [] });
  setCompanionAbilityText([]);
  const reader = new Character(doc);
  check('the reader sees the author\'s spell slots', reader.data.vancian.classes[0].spells.map((s) => s.slots), author.slots);
  check('and power points', reader.data.psionics.classes[0].points, author.pp);
  check('a manipulation keeps its text', model.manipulationEntry(reader.data.cardcasting.manipulations[0])?.text, 'Hold one more card.');
  check('a companion ability keeps its text', reader.data.familiar[0].citedAbilities?.alertness?.text, 'The master gains Alertness.');
  check('the author saw some slots in the first place', author.slots.some((n) => n > 0), true);
  registerTables(mergeTables(bundledPacks()), model);
}

console.log('publish: a companion archetype travels with the sheet');
{
  const { setCompanionArchetypes } = await import('../app/js/companions.js');
  setCompanionArchetypes([{ kind: 'familiar', name: 'Valet', source: 'Test p. 1', features: [
    { name: 'Able Assistant', level: 1, text: 'Helps craft.', replaces: ['alertnes'], alters: [] },
  ] }]);
  const c = new Character(blankDocument({ name: 'Valeted', level: 5 }));
  c.addCompanion('familiar');
  c.set('familiar.0.archetypes', 'Valet');
  const { doc, report } = publishDocument(c.toJSON());
  setCompanionArchetypes([]);
  const reader = new Character(doc);
  check('the archetype is carried', [doc.familiar[0].citedArchetypes?.valet?.name, report.carriedBy['companion archetype']], ['Valet', 1]);
  check('and a reader with no pack sees its ability in place of the table’s',
    reader.data.familiar[0].calc.gains[0].abilities[0], 'Able Assistant');
}

/*  A maneuver note saved as a bare string -- the description alone, the shape
 *  the notes map has always used for it -- leaves as one entry, not one key
 *  per character; and a note kept under another spelling of the name is the
 *  one that travels, not a second copy beside it. */
{
  const doc = new Character(blankDocument({ name: 'Noted' })).toJSON();
  doc.maneuvers = { ...(doc.maneuvers || {}), disciplines: [{
    name: 'Homebrew Path', known: ['Rising Strike', 'Low Sweep'], custom: [],
    notes: { 'Rising Strike': 'My own words.', 'low sweep': 'Kept in lower case.' },
  }] };
  const notes = publishDocument(doc).doc.maneuvers.disciplines[0].notes;
  check('a string note leaves as its text', notes['Rising Strike'], { text: 'My own words.' });
  check('under the key it was saved with, and only that one', Object.keys(notes).sort(), ['Rising Strike', 'low sweep']);
  check('which keeps its text', notes['low sweep'], { text: 'Kept in lower case.' });
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
