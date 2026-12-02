/**
 * Pack names on companions: a companion's Traits table and every Templates
 * panel suggest the traits and creature templates the packs describe, and a
 * picked name fills from the pack.
 *
 *   node tests/companion-pack-names.test.mjs
 */
import { Character, packTemplate, packTrait, setReferenceCatalogue, templatesAvailable, traitsAvailable } from '../app/js/model.js';
import { blankDocument } from '../app/js/convert.js';
import { datalistOptions } from '../app/js/ui/datalist.js';
import { companionPanel } from '../app/js/ui/panels/subsystems.js';
import { renderTemplatePanel } from '../app/js/ui/panels/combat.js';
import { talentPopHtml } from '../app/js/ui/talents.js';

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

/** A made-up reference catalogue: three traits and three creature templates. */
const PACK = {
  catalogues: [
    {
      kind: 'trait',
      entries: [
        { name: 'River Runner', fields: [['Category', 'Regional']], text: 'You gain a +1 trait bonus on Swim checks.', source: 'Test Book p. 3' },
        { name: 'Ash Walker', fields: [['Category', 'Combat']], text: 'You gain a +1 trait bonus on Fortitude saves.', source: 'Test Book p. 2' },
        { name: 'Ash Walker', fields: [['Category', 'Combat']], text: 'A second copy from another pack.', source: 'Other Book p. 9' },
        { name: 'Quiet Step', fields: [], text: '', source: '' },
      ],
    },
    {
      kind: 'monster template',
      entries: [
        { name: 'Stonehide', fields: [['Simple Template', 'No']], text: 'Rebuild Rules: natural armor increases by 2.', source: 'Test Bestiary p. 8' },
        { name: 'Swift', fields: [['Simple Template', 'Yes']], text: 'Rebuild Rules: all speeds increase by 10 ft.', source: 'Test Bestiary p. 9' },
        { name: 'Hollow', fields: [], text: '', source: '' },
      ],
    },
    { kind: 'deity', entries: [{ name: 'Ash Mother', fields: [], text: 'A deity.', source: '' }] },
  ],
};

function character() {
  const m = new Character(blankDocument({ name: 'Test', level: 8 }));
  m.listAdd('animalCompanion.0.traits', { source: '', name: '', notes: '' });
  return m;
}
const traits = (m) => m.data.animalCompanion[0].traits;
const templates = (m) => m.data.animalCompanion[0].templates;

console.log('with no pack loaded');
{
  setReferenceCatalogue(null);
  const m = character();
  m.listAdd('animalCompanion.0.templates', { tab: null, name: '', link: null, approvalLink: null, features: [] });
  const html = companionPanel(m, 'animalCompanion');
  check('no list is offered', [traitsAvailable().length, templatesAvailable().length, datalistOptions('traits'), datalistOptions('templates')], [0, 0, [], []]);
  check('the name boxes point at no list', [/data-item="animalCompanion\.0\.traits\|0\|name"[^>]*\slist=/.test(html), html.includes('data-fill="traits"'),
    html.includes('data-fill="templates"')], [false, false, false]);
  m.setItem('animalCompanion.0.traits', 0, 'name', 'Ash Walker');
  check('a typed trait fills nothing', [m.fillNotes('traits|animalCompanion.0.traits|notes', 0), traits(m)[0].notes], [0, '']);
}

console.log('\ntraits');
{
  setReferenceCatalogue(PACK);
  check('the packs\' traits, in name order, one of each name', traitsAvailable().map((e) => [e.name, e.category]),
    [['Ash Walker', 'Combat'], ['Quiet Step', ''], ['River Runner', 'Regional']]);
  check('a trait by name, whatever its case', [packTrait('ash walker')?.source, packTrait('Ash Mother')], ['Test Book p. 2', null]);
  check('suggestions match anywhere in the name and carry the category', datalistOptions('traits', { query: 'run' }),
    [{ value: 'River Runner', label: 'Regional' }]);

  const m = character();
  let html = companionPanel(m, 'animalCompanion');
  check('the name box points at the panel\'s list', [
    /data-item="animalCompanion\.0\.traits\|0\|name"[^>]*\slist="traits:animalCompanion\.0\.traits"/.test(html),
    html.includes('<datalist id="traits:animalCompanion.0.traits" data-fill="traits">'),
  ], [true, true]);

  m.setItem('animalCompanion.0.traits', 0, 'name', 'Ash Walker');
  check('typing a name fills its empty note', [m.fillNotes('traits|animalCompanion.0.traits|notes', 0), traits(m)[0].notes],
    [1, 'You gain a +1 trait bonus on Fortitude saves.']);
  html = companionPanel(m, 'animalCompanion');
  check('the name carries the pack mark', html.includes('data-tpop="{&quot;k&quot;:&quot;trait&quot;,&quot;p&quot;:&quot;animalCompanion.0.traits|0&quot;}"'), true);
  const pop = talentPopHtml(m, JSON.stringify({ k: 'trait', p: 'animalCompanion.0.traits|0' }));
  check('and the mark opens its text', ['Ash Walker', 'Category: Combat', 'Test Book p. 2'].map((s) => pop.includes(s)), [true, true, true]);

  m.setItem('animalCompanion.0.traits', 0, 'notes', 'My own words.');
  m.setItem('animalCompanion.0.traits', 0, 'name', 'River Runner');
  check('a written note is left alone', [m.fillNotes('traits|animalCompanion.0.traits|notes', 0), traits(m)[0].notes], [0, 'My own words.']);

  m.listAdd('animalCompanion.0.traits', { source: '', name: 'River Runner', notes: '' });
  m.listAdd('animalCompanion.0.traits', { source: '', name: 'Quiet Step', notes: '' });
  m.listAdd('animalCompanion.0.traits', { source: '', name: 'Homemade', notes: '' });
  check('the list counts the notes it can fill', [m.blankNotes('traits|animalCompanion.0.traits|notes'),
    companionPanel(m, 'animalCompanion').includes('Fill 1 blank note from packs')], [1, true]);
  check('Fill fills them as one step', [m.fillNotes('traits|animalCompanion.0.traits|notes'), traits(m).map((t) => t.notes)],
    [1, ['My own words.', 'You gain a +1 trait bonus on Swim checks.', '', '']]);
  check('and the step is named', m.undoLabel, 'Filled trait notes');
  m.undoLast();
  check('undo empties the note again', traits(m)[1].notes, '');
}

console.log('\ntemplates');
{
  setReferenceCatalogue(PACK);
  check('the packs\' templates, simple ones marked', templatesAvailable().map((e) => [e.name, e.simple]),
    [['Hollow', false], ['Stonehide', false], ['Swift', true]]);
  check('suggestions label a simple template', datalistOptions('templates', { query: 's' }),
    [{ value: 'Stonehide', label: '' }, { value: 'Swift', label: 'simple template' }]);
  check('a template by name', [packTemplate('swift')?.source, packTemplate('Ash Walker')], ['Test Bestiary p. 9', null]);

  const m = character();
  m.listAdd('animalCompanion.0.templates', { tab: null, name: '', link: null, approvalLink: null, features: [] });
  const html = companionPanel(m, 'animalCompanion');
  check('a companion template\'s name box points at its list', [
    /data-set="animalCompanion\.0\.templates\.0\.name"[^>]*\slist="templates:animalCompanion\.0\.templates\.0"/.test(html),
    html.includes('<datalist id="templates:animalCompanion.0.templates.0" data-fill="templates">'),
    html.includes('data-notefill="templates|animalCompanion.0.templates" data-noterow="0"'),
  ], [true, true, true]);

  m.set('animalCompanion.0.templates.0.name', 'Stonehide');
  check('naming it adds the pack\'s text as its first ability', [m.fillNotes('templates|animalCompanion.0.templates', 0), templates(m)[0].features],
    [1, [{ name: 'Stonehide', type: null, text: 'Rebuild Rules: natural armor increases by 2 {animalCompanion.ac.total += 2} {animalCompanion.ac.flatFooted += 2}.', tables: [], children: [] }]]);
  m.set('animalCompanion.0.templates.0.name', 'Swift');
  check('a template with abilities is left alone', [m.fillNotes('templates|animalCompanion.0.templates', 0), templates(m)[0].features[0].name], [0, 'Stonehide']);

  m.listAdd('animalCompanion.0.templates', { tab: null, name: 'Hollow', link: null, approvalLink: null, features: [] });
  m.listAdd('animalCompanion.0.templates', { tab: null, name: 'Homemade', link: null, approvalLink: null, features: [] });
  check('a name with no pack text fills nothing', [m.fillNotes('templates|animalCompanion.0.templates', 1), m.fillNotes('templates|animalCompanion.0.templates', 2),
    templates(m).slice(1).map((t) => t.features.length)], [0, 0, [0, 0]]);

  m.listAdd('templates', { tab: null, name: 'Template', link: null, approvalLink: null, features: [] });
  const own = renderTemplatePanel(m, {});
  check('the character\'s Template tab has the same list', [
    /data-set="templates\.0\.name"[^>]*\slist="templates:templates\.0"/.test(own),
    own.includes('data-notefill="templates|templates" data-noterow="0"'),
  ], [true, true]);
  m.set('templates.0.name', 'Swift');
  check('and fills the same way', [m.fillNotes('templates|templates', 0), m.data.templates[0].features.map((f) => f.text)],
    [1, ['Rebuild Rules: all speeds increase by 10 ft.']]);
}

setReferenceCatalogue(null);
console.log(`\n${passed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;
