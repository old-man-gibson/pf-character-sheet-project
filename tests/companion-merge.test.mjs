/**
 * Merged companions, a campaign rule: a familiar and an animal companion as
 * one creature, on either as the base.
 *
 *   node tests/companion-merge.test.mjs
 */
import { Character } from '../app/js/model.js';
import { blankDocument } from '../app/js/convert.js';
import { companionBreakdown, companionMerges, companionRow } from '../app/js/companions.js';
import { companionPanel } from '../app/js/ui/panels/subsystems.js';
import { campaignPanel } from '../app/js/ui/panels/campaign.js';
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

/** A 10th-level character with a familiar and a pinned 10th-level animal companion. */
const character = (rule = true) => {
  const m = new Character(blankDocument({ name: 'Test', level: 10 }));
  m.set('campaign.mergedCompanions', rule);
  m.set('hp.misc', 61);
  m.set('familiar.0.name', 'Pip');
  m.set('animalCompanion.0.name', 'Bramble');
  m.set('animalCompanion.0.levelOverride', 10);
  return m;
};
const sums = (kind, b, stat) => {
  const w = companionBreakdown(kind, b, stat);
  return w.parts.reduce((n, x) => n + x.value, 0) === w.total;
};

console.log('an animal companion as the base');
{
  const m = character();
  const before = { ...m.data.animalCompanion[0].calc };
  const fam = m.data.familiar[0].calc;
  m.set('animalCompanion.0.mergeWith', 'familiar');
  const b = m.data.animalCompanion[0];
  const k = b.calc;
  check('it says what it merged with', [k.merge.from, k.merge.name], ['familiar', 'Pip']);
  check('hit points add half the master\'s', [m.hpMax, fam.hpFromMaster, k.hpMax - before.hpMax, k.hpMerged], [61, 30, 30, 30]);
  check('natural armor adds the familiar table\'s', [k.tableNatural - before.tableNatural, k.ac - before.ac], [5, 5]);
  check('Intelligence is the familiar\'s', [before.scores.int.total, k.scores.int.total], [10, 10]);
  m.set('animalCompanion.0.scores.int.base', 2);
  check('a lower one is raised to it', m.data.animalCompanion[0].calc.scores.int.base, 10);
  check('level, HD, BAB and saves stay the animal companion\'s', [k.level, k.hd, k.bab, k.saves.fort.base],
    [before.level, before.hd, before.bab, before.saves.fort.base]);
  check('the familiar\'s abilities are listed', k.mergeGains.map((g) => g.level), [1, 3, 5, 7]);
  check('the working adds up', ['hp', 'ac', 'ff', 'touch'].map((s) => sums('animalCompanion', m.data.animalCompanion[0], s)), [true, true, true, true]);
  check('the familiar says where it went', m.data.familiar[0].calc.mergedInto.name, 'Bramble');
  const html = companionPanel(m, 'animalCompanion');
  check('the tab shows the merge', ['merged with Pip', 'From Pip:', 'Alertness', 'The merged familiar adds'].map((s) => html.includes(s)), [true, true, true, true]);
  const part = companionPanel(m, 'familiar');
  check('the familiar\'s tab has a line and no picker', [part.includes('Merged into Bramble.'), part.includes('familiar.0.mergeWith')], [true, false]);
  check('the picker lists the familiars', /data-set="animalCompanion\.0\.mergeWith"[\s\S]*?<option value="familiar"[^>]*>Pip</.test(html), true);
}

console.log('\na familiar as the base');
{
  const m = character();
  const before = { ...m.data.familiar[0].calc };
  m.set('animalCompanion.0.abilityIncreases.0.ability', 'Con');
  m.set('familiar.0.mergeWith', 'animalCompanion');
  m.set('familiar.0.baseCR', 2);
  const b = m.data.familiar[0];
  const k = b.calc;
  const row = companionRow('animalCompanion', 8);
  check('the animal companion counts at its level less the CR', [k.merge.level, k.merge.cr], [8, 2]);
  check('Str and Dex take the table\'s bonus', [k.scores.str.lvlUp, k.scores.dex.lvlUp], [row.strDex, row.strDex]);
  check('an ability increase picked on the animal companion counts', k.scores.con.lvlUp, 1);
  check('hit points add the table\'s dice', k.hpMax - before.hpMax, row.hd * 8 + k.scores.con.mod * row.hd);
  check('natural armor adds the table\'s', k.tableNatural - before.tableNatural, row.naturalArmor);
  check('it has the table\'s feats and skill ranks', [k.featsAllowed, k.featSlots, k.ranksAllowed], [row.feats, row.feats, row.skills]);
  check('level, HD and BAB stay the familiar\'s', [k.level, k.hd, k.bab], [before.level, before.hd, before.bab]);
  check('abilities past the reduced level are left out', k.mergeGains.every((g) => g.level <= 8), true);
  check('the working adds up', ['hp', 'ac', 'ff', 'str', 'con'].map((s) => sums('familiar', b, s)), [true, true, true, true, true]);
  check('the animal companion\'s tricks are counted at that level', m.data.animalCompanion[0].calc.mergedInto.bonusTricks, row.tricks);
  const html = companionPanel(m, 'familiar');
  check('the tab shows the CR box, the feats and the level', ['Base form CR', 'data-set="familiar.0.baseCR"', '<h3>Feats', 'at level 8.'].map((s) => html.includes(s)), [true, true, true, true]);
  m.set('familiar.0.baseCR', '');
  check('a blank CR counts as 1', m.data.familiar[0].calc.merge.level, 9);
  m.set('familiar.0.baseCR', 12);
  const low = m.data.familiar[0].calc;
  check('a CR past the level leaves nothing to add', [low.merge.level, low.hpMerged, low.mergeNatural, low.featsAllowed], [0, 0, 0, 0]);
}

console.log('\nwhich pairs count');
{
  const m = character();
  m.set('familiar.0.mergeWith', 'animalCompanion');
  m.set('animalCompanion.0.mergeWith', 'familiar');
  check('two that name each other are one pair, the familiar the base', companionMerges(m.data).map((x) => [x.kind, x.part.id]), [['familiar', 'animalCompanion']]);
  m.set('familiar.0.mergeWith', 'nothing');
  check('a name that is no companion merges nothing', companionMerges(m.data).map((x) => x.kind), ['animalCompanion']);
  m.set('campaign.mergedCompanions', false);
  const k = m.data.animalCompanion[0].calc;
  check('with the rule off nothing merges', [k.merge, k.mergeOffered, m.data.familiar[0].calc.mergedInto], [undefined, false, undefined]);
  check('and the tabs have no picker', ['familiar', 'animalCompanion'].map((kind) => companionPanel(m, kind).includes('mergeWith')), [false, false]);
  check('other kinds never have one', (() => { m.set('campaign.mergedCompanions', true); return companionPanel(m, 'eidolon').includes('mergeWith'); })(), false);
}

console.log('\nthe campaign rule');
{
  const m = character(false);
  const html = openPanel(m);
  check('it has a row under Companions', html.includes('data-set="campaign.mergedCompanions"') || html.includes('mergedCompanions'), true);
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;
