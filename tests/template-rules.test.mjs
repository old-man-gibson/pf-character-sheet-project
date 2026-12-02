/**
 * Template kinds and rules: every template can be marked a simple or a
 * greater template, and a template filled from a pack has its Rebuild Rules
 * written out as bonuses, on the character and on a companion alike.
 *
 *   node tests/template-rules.test.mjs
 */
import { Character, TEMPLATE_KINDS, setReferenceCatalogue, withRebuildFormulas } from '../app/js/model.js';
import { blankDocument } from '../app/js/convert.js';
import { companionPanel } from '../app/js/ui/panels/subsystems.js';
import { renderTemplatePanel } from '../app/js/ui/panels/combat.js';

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

/** A made-up catalogue of creature templates, written the way the books write them. */
const PACK = {
  catalogues: [{
    kind: 'monster template',
    entries: [
      {
        name: 'Hardy',
        fields: [['Simple Template', 'Yes']],
        text: 'Hardy creatures are tougher.\n\nQuick Rules: +2 hp/HD.\n\nRebuild Rules: AC increase natural armor by +2; Ability Scores +4 Str, –2 Dex.',
        source: 'Test Bestiary p. 1',
      },
      {
        name: 'Towering',
        fields: [['Simple Template', 'Yes']],
        text: 'Rebuild Rules: Size increase by one category; Ability Scores +4 size bonus to Str and Con, –2 Dex.',
        source: 'Test Bestiary p. 2',
      },
      {
        name: 'Warrior',
        fields: [['Simple Template', 'Yes']],
        text: 'Rebuild Rules: Ability Scores +4 Strength.',
        source: 'Test Bestiary p. 3',
      },
      {
        name: 'Dread Lord',
        fields: [['Simple Template', 'No']],
        text: 'A dread lord rules the dead.\n\nArmor Class: natural armor improves by +4.',
        source: 'Test Bestiary p. 4',
      },
    ],
  }],
};

const BLANK = { tab: null, name: '', link: null, approvalLink: null, features: [] };

console.log('the reader');
{
  check('the kinds a template can be marked as', TEMPLATE_KINDS, [['simple', 'Simple template'], ['greater', 'Greater template']]);
  check('text with no Rebuild Rules is left as it is', withRebuildFormulas('Armor Class: natural armor improves by +4.'), 'Armor Class: natural armor improves by +4.');
  check('ability scores and natural armor on the character',
    withRebuildFormulas('Rebuild Rules: AC increase natural armor by +2; Ability Scores +4 Str, –2 Dex.'),
    'Rebuild Rules: AC increase natural armor by +2 {ac.natural += 2}; Ability Scores +4 Str {str.score += 4}, –2 Dex {dex.score -= 2}.');
  check('on a companion, by its name',
    withRebuildFormulas('Rebuild Rules: AC natural armor bonus increases by 1; Ability Scores +2 Str.', { prefix: 'eidolon2.' }),
    'Rebuild Rules: AC natural armor bonus increases by 1 {eidolon2.ac.total += 1} {eidolon2.ac.flatFooted += 1}; Ability Scores +2 Str {eidolon2.str.score += 2}.');
  check('a typed bonus keeps its type on the character',
    withRebuildFormulas('Rebuild Rules: Ability Scores +4 size bonus to Str and Con'),
    'Rebuild Rules: Ability Scores +4 size bonus to Str and Con {str.score += 4 as size} {con.score += 4 as size}');
  check('every score at once',
    (withRebuildFormulas('Rebuild Rules: Ability Scores -4 to all ability scores (minimum 1).').match(/\{[^}]*\}/g) || []).length, 6);
  check('a choice is left to the player',
    withRebuildFormulas('Rebuild Rules: Ability Scores +4 Strength or Dexterity.'), 'Rebuild Rules: Ability Scores +4 Strength or Dexterity.');
  check('a reduction is a penalty',
    withRebuildFormulas('Rebuild Rules: AC reduce natural armor by –2 (minimum +0)'),
    'Rebuild Rules: AC reduce natural armor by –2 {ac.natural -= 2} (minimum +0)');
  check('the scores can be left alone',
    withRebuildFormulas('Rebuild Rules: Ability Scores +4 Strength.', { scores: false }), 'Rebuild Rules: Ability Scores +4 Strength.');
}

console.log('\non the character');
{
  setReferenceCatalogue(PACK);
  const m = new Character(blankDocument({ name: 'Test', level: 5 }));
  const before = { str: m.scope().str.score, dex: m.scope().dex.score, ac: m.scope().ac.total, touch: m.scope().ac.touch };
  m.listAdd('templates', { ...BLANK, name: 'Hardy' });
  const html = renderTemplatePanel(m, {});
  check('the Template tab has a Kind with both marks', [
    /data-set="templates\.0\.type"/.test(html), html.includes('>Simple template<'), html.includes('>Greater template<'),
    html.includes('Simple class template'),
  ], [true, true, true, false]);
  check('Fill writes one ability', [m.fillNotes('templates|templates'), m.data.templates[0].features.length], [1, 1]);
  check('with the bonuses in its text', m.data.templates[0].features[0].text.includes('{str.score += 4}'), true);
  check('and marks a simple template as one', m.data.templates[0].type, 'simple');
  check('the bonuses reach the character', {
    str: m.scope().str.score - before.str, dex: m.scope().dex.score - before.dex,
    ac: m.scope().ac.total - before.ac, touch: m.scope().ac.touch - before.touch,
  }, { str: 4, dex: -2, ac: 1, touch: -1 });
  m.undoLast();
  check('one Undo takes the fill back', [m.data.templates[0].features.length, m.data.templates[0].type ?? '', m.scope().str.score], [0, '', before.str]);

  m.listAdd('templates', { ...BLANK, name: 'Dread Lord', type: 'greater' });
  m.fillNotes('templates|templates', 1);
  check('a template the pack does not call simple keeps its mark', m.data.templates[1].type, 'greater');
  m.listAdd('templates', { ...BLANK, name: 'Dread Lord' });
  m.fillNotes('templates|templates', 2);
  check('and is not marked by the fill', m.data.templates[2].type ?? '', '');
  check('a kind the player picked is kept', (() => {
    m.listAdd('templates', { ...BLANK, name: 'Warrior', type: 'greater' });
    m.fillNotes('templates|templates', 3);
    return m.data.templates[3].type;
  })(), 'greater');
}

console.log('\non a companion');
{
  const m = new Character(blankDocument({ name: 'Test', level: 8 }));
  const k = () => m.data.animalCompanion[0].calc;
  const before = { str: k().scores.str.total, dex: k().scores.dex.total, ac: k().ac, ff: k().flatFooted, touch: k().touch };
  m.listAdd('animalCompanion.0.templates', { ...BLANK, name: 'Hardy' });
  const html = companionPanel(m, 'animalCompanion');
  check('a companion template has all three kinds', [
    html.includes('>Simple template<'), html.includes('>Greater template<'), html.includes('>Simple class template<'),
  ], [true, true, true]);
  m.fillNotes('templates|animalCompanion.0.templates', 0);
  check('the bonuses are aimed at the companion', m.data.animalCompanion[0].templates[0].features[0].text.includes('{animalCompanion.str.score += 4}'), true);
  // Dexterity falls by 2, so AC and touch lose 1 to it; natural armor adds 2 to AC and flat-footed.
  check('and reach it', {
    str: k().scores.str.total - before.str, dex: k().scores.dex.total - before.dex,
    ac: k().ac - before.ac, ff: k().flatFooted - before.ff, touch: k().touch - before.touch,
  }, { str: 4, dex: -2, ac: 1, ff: 2, touch: -1 });

  m.listAdd('animalCompanion.0.templates', { ...BLANK, name: 'Warrior', type: 'simple class', abilityBonus: 'Strength' });
  m.fillNotes('templates|animalCompanion.0.templates', 1);
  check('a simple class template takes its +4 from the row, once', [
    m.data.animalCompanion[0].templates[1].features[0].text, k().scores.str.total - before.str,
  ], ['Rebuild Rules: Ability Scores +4 Strength.', 8]);
  check('the +4 picker is drawn for it alone', (companionPanel(m, 'animalCompanion').match(/templates\.\d+\.abilityBonus"/g) || []).length, 1);
}

setReferenceCatalogue(null);
console.log(`\n${passed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;
