/** Campaign rules: the per-character switches in model/campaign.js.
 *
 *  Three promises are held here. A sheet with no campaign block, or with every
 *  switch written at the table's rule, works out exactly as it did before
 *  there were switches -- every total, every hidden adjustment. A switch
 *  flipped while playing survives a save and reload without anything drifting
 *  into those adjustments. And each switch does what its panel says.
 *
 *  Run: node tests/campaign.test.mjs */
import { blankDocument } from '../app/js/convert.js';
import { Character } from '../app/js/model.js';
import {
  CAMPAIGN_DEFAULTS, XP_TRACKS, awardXp, campaignChanges, campaignRules, levelProgress, levelUp, mythicComputedTier,
  isAntihero, milestoneSteps as milestoneStepsOf, mythicLevels, mythicTierReached, tierUp, trialProgress, xpThresholds, traitPlan, mythicTierFloor,
} from '../app/js/model/campaign.js';
import { HERO_POINTS_ID, MYTHIC_POWER_ID } from '../app/js/model/trackers.js';
import { abpDefence, tierAtLevel } from '../app/js/rules.js';
import { fixtureIds, loadCharacter } from './fixtures.mjs';
import { renderStatsPanel } from '../app/js/ui/panels/stats.js';

let pass = 0;
let fail = 0;
const check = (label, actual, expected) => {
  if (JSON.stringify(actual) === JSON.stringify(expected)) pass++;
  else {
    fail++;
    console.log(`  FAIL ${label}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }
};

/** A value as text with its keys sorted, so the order a reload writes them in does not count. */
const canon = (v) => JSON.stringify(v, (k, x) => (x && typeof x === 'object' && !Array.isArray(x)
  ? Object.fromEntries(Object.keys(x).sort().map((key) => [key, x[key]])) : x));
/** What a character works out to, as one comparable value. */
const numbers = (m) => canon({ data: m.toJSON(), offsets: m.offsets });
const reopen = (m) => new Character(JSON.parse(JSON.stringify(m.toJSON())));

console.log('the rules read back with the table\'s as the default');
check('no block is the table\'s rules', campaignRules({}), { ...CAMPAIGN_DEFAULTS });
check('a value of the wrong kind is the default',
  campaignRules({ campaign: { abp: 'no', mythic: 0, mythicTier: 'sometimes', pointBuy: 'lots', advancement: 'vibes', xpTrack: 'glacial', milestoneRate: -2, mythicTrialRate: 'x' } }),
  { ...CAMPAIGN_DEFAULTS });
check('a number typed as text is still a number', campaignRules({ campaign: { pointBuy: '25' } }).pointBuy, 25);
check('the old top-level budget is still read', campaignRules({ pointBuyBudget: 20 }).pointBuy, 20);
check('changes name only what differs', campaignChanges({ campaign: { abp: false, mythic: true } }), ['abp']);

console.log('\nevery character works out the same with the table\'s rules written down');
for (const id of fixtureIds()) {
  const doc = loadCharacter(id);
  const plain = new Character(JSON.parse(JSON.stringify(doc)));
  const written = new Character({ ...JSON.parse(JSON.stringify(doc)), campaign: { ...CAMPAIGN_DEFAULTS } });
  const a = JSON.parse(numbers(plain));
  const b = JSON.parse(numbers(written));
  delete b.data.campaign;
  check(`${id}: same totals and adjustments`, canon(b), canon(a));
}

console.log('\na switch flipped in play survives a reload, and flipping it back restores everything');
for (const id of fixtureIds()) {
  for (const [key, value] of [['abp', false], ['mythic', false], ['heroPoints', false], ['pointBuy', 20], ['mythicTier', 'awarded'],
    ['mythicTier', 'trials'], ['advancement', 'xp'], ['advancement', 'milestones'], ['mythicTrialRate', 3], ['currency', 'Gold'], ['altTraining', false], ['tempHpStack', true], ['antiheroes', true],
    ['maxLevel', 6], ['maxLevel', 25], ['maxTier', 5], ['maxTier', 12], ['gestalt', false], ['hitPoints', 'average'], ['hitPoints', 'rolled'],
    ['abpLadder', 'core'], ['craftSpeed', 'multiply'], ['mythicLadder', 'core'], ['mythicFeats', 'even'], ['mythicFeats', 'every'], ['mythicFeatEvery', 3], ['pastColossal', true], ['minLevel', 1], ['minLevel', 8], ['maxLevel', 60],
    ['skillSystem', 'background'], ['backgroundUse', 'floating'], ['backgroundRanks', 3], ['agingEffects', true], ['vmc', true], ['archetypePackages', true], ['occupations', true], ['traditionPerClass', true], ['traits', 2], ['drawbackTraits', 1], ['mythicFloorLevels', 3],
    ['relatedTongues', true], ['relatedBy', 'both'], ['relatedAbility', 'wis'], ['relatedGaps', false], ['relatedMisheard', true]]) {
    const m = new Character(loadCharacter(id));
    const before = numbers(m);
    // A coin for money moves the wallet into the coin purse, where it stays.
    const purse = key === 'currency' ? JSON.stringify([m.data.wealth.current, m.data.equipment.coins]) : null;
    m.set(`campaign.${key}`, value);
    const flipped = numbers(m);
    const again = reopen(m);
    check(`${id} ${key}: nothing drifts on reopen`, numbers(again), flipped);
    again.set(`campaign.${key}`, CAMPAIGN_DEFAULTS[key]);
    if (purse) {
      check(`${id} ${key}: the wallet went into the purse`, again.data.wealth.current <= 0, true);
      const [current, coins] = JSON.parse(purse);
      again.data.wealth.current = current;
      if (coins) again.data.equipment.coins = coins; else delete again.data.equipment.coins;
      again.recompute();
    }
    const back = JSON.parse(numbers(again));
    const orig = JSON.parse(before);
    delete back.data.campaign;
    check(`${id} ${key}: back on, back where it was`, canon(back), canon(orig));
  }
}

console.log('\npoint buy and hero points');
{
  const c = new Character(blankDocument({ name: 'Budget', level: 1 }));
  check('the table\'s budget', c.pointBuySummary().budget, 30);
  c.set('campaign.pointBuy', 15);
  check('a campaign budget', c.pointBuySummary().budget, 15);
}

console.log('\nhero points are a pool, and an antihero gives them up for a feat');
{
  const { featNames } = await import('../app/js/model/feats.js');
  const { renderOverviewPanel } = await import('../app/js/ui/panels/overview.js');
  const { renderFeaturesPanel } = await import('../app/js/ui/panels/feats.js');
  const c = new Character(blankDocument({ name: 'Hero', level: 3 }));
  const pool = () => c.trackers.find((t) => t.id === HERO_POINTS_ID);
  c.data.identity.heroPoints = { current: 2, max: 3 };
  c.recompute();
  check('a pool on Trackers: 2 of 3 left, so 1 spent', [!!pool(), pool()?.max, pool()?.current, pool()?.refresh], [true, 3, 1, '']);
  check('kept while hero points are tracked', c.isProtectedTracker(HERO_POINTS_ID), true);
  c.updateTracker(HERO_POINTS_ID, { current: 2 });
  check('spending one is play, written back to Details', [c.data.identity.heroPoints.current, c.playActions.length > 0], [1, true]);
  c.undoPlay();
  check('and undone', c.data.identity.heroPoints.current, 2);

  const draw = () => renderOverviewPanel(c, { draft: {}, buildView: true });
  check('no antihero box unless the campaign offers it', draw().includes('identity.antihero'), false);
  c.set('identity.antihero', true);
  check('a ticked box with the rule off means nothing', [isAntihero(c.data), pool()?.max], [false, 3]);
  c.set('campaign.antiheroes', true);
  c.data.grantedFeats.antihero = { name: 'Toughness', note: '{hp.misc += 3}' };
  c.recompute();
  check('an antihero: no points to spend, the feat counts', [isAntihero(c.data), pool()?.max, pool()?.current, featNames(c.data).includes('Toughness')],
    [true, 0, 0, true]);
  check('the points written down are kept', c.data.identity.heroPoints.current, 2);
  check('Details says so, Feats has the row', [draw().includes('none: antihero'), renderFeaturesPanel(c, { draft: {} }).includes('grantedFeats.antihero.name')], [true, true]);
  check('the pool may go', c.isProtectedTracker(HERO_POINTS_ID), false);
  c.set('campaign.antiheroes', false);
  check('the bargain withdrawn: points back, feat gone', [isAntihero(c.data), pool()?.max, featNames(c.data).includes('Toughness')], [false, 3, false]);
}

console.log('\nwhat the money is called');
{
  const { wealthPanel } = await import('../app/js/ui/panels/gear.js');
  const c = new Character(blankDocument({ name: 'Purse', level: 1 }));
  const draw = () => wealthPanel(c, { draft: {} });
  check('the table\'s: mana', [c.wealthView().currency, draw().includes('Current mana')], ['Mana', true]);
  c.set('campaign.currency', ' Gold ');
  check('the campaign\'s own', [c.wealthView().currency, draw().includes('Current gold'), draw().includes('Gold / day'), draw().includes('Current mana')],
    ['Gold', true, true, false]);
  check('and it counts as a change', campaignChanges(c.data), ['currency']);
  // A coin for a currency: the purse on Equipment is the same money.
  c.set('equipment.coins', { pp: 1, gp: 400, sp: 2, cp: 7 });
  const coins = () => ['pp', 'gp', 'sp', 'cp'].map((k) => c.data.equipment.coins[k]);
  const v = c.wealthView();
  check('gold is the coin purse', [v.current, v.purse, v.onHand, v.after], [0, 410.27, 410.27, 410.27]);
  check('the panel shows the purse in its own box', [draw().includes('value="410.27" data-set="wealth.current"'), draw().includes('wallet')], [true, false]);
  check('and formulas read it', c.scope().mana.current, 410.27);
  c.set('wealth.current', 460.27);
  check('a figure typed there changes the gold coins', [coins(), c.data.wealth.current, c.wealthView().onHand], [[1, 450, 2, 7], 0, 460.27]);
  c.set('wealth.current', 460.5);
  check('with smaller coins for the change', coins(), [1, 450, 4, 10]);
  c.set('wealth.current', 460.27);
  check('and taken back the same way when they are there', coins(), [1, 450, 2, 7]);
  c.set('campaign.currency', 'gp');
  check('by its short name too', c.wealthView().onHand, 460.27);
  c.set('campaign.currency', 'Silver pieces');
  check('silver counts it in silver', c.wealthView().purse, 4602.7);
  c.set('wealth.oathOfOfferings', true); c.set('wealth.manaPerDay', 20);
  c.set('wealth.lastOffering', '2026-01-01');
  c.set('campaign.currency', 'Gold');
  const day = new Date(2026, 0, 3);
  check('an offering is owed out of the purse', c.wealthView(day).after, 460.27 - 20);
  c.makeOffering(day);
  check('and paid from it', [c.data.wealth.current, c.data.wealth.baseline, coins(), c.wealthView(day).gains], [0, 440.27, [1, 430, 2, 7], 0]);
  c.set('wealth.oathOfOfferings', false);
  c.addWealthEntry({ amount: 100, kind: 'session' });
  check('a ledger line adds to the purse', [coins(), c.data.wealth.current], [[1, 530, 2, 7], 0]);
  c.addWealthEntry({ amount: 535, kind: 'spend' });
  check('a spend past the gold coins counts the purse again from gold down', [coins(), c.wealthView().onHand], [[0, 5, 2, 7], 5.27]);
  c.removeWealthEntry(c.data.wealth.ledger.length - 1);
  check('removing the line gives it back', [coins(), c.wealthView().onHand], [[0, 540, 2, 7], 540.27]);
  c.addWealthEntry({ amount: 600, kind: 'spend' });
  check('a spend past the whole purse empties it and the rest is owing',
    [coins(), c.data.wealth.current, c.wealthView().onHand, draw().includes('owing 59.73')], [[0, 0, 0, 0], -59.73, -59.73, true]);
  c.set('equipment.coins', { pp: 0, gp: 100, sp: 0, cp: 0 });
  check('which the next coins pay', [coins(), c.data.wealth.current, c.wealthView().onHand], [[0, 40, 2, 7], 0, 40.27]);
  {
    // A sheet saved with gold in both places opens with it all in the purse.
    const old = JSON.parse(JSON.stringify(c.toJSON()));
    old.wealth.current = 50;
    const o = new Character(old);
    check('an older sheet\u2019s wallet gold moves into the purse', [o.data.wealth.current, o.data.equipment.coins.gp, o.wealthView().onHand], [0, 90, 90.27]);
  }
  c.set('equipment.coins', { pp: 0, gp: 0, sp: 0, cp: 0 });
  c.set('campaign.currency', '');
  c.set('wealth.current', 30);
  check('mana is not coin', [c.wealthView().purse, c.wealthView().onHand], [0, 30]);
  check('blank is the table\'s again', [c.wealthView().currency, campaignChanges(c.data)], ['Mana', []]);
}

console.log('\nAlternate Training off grants nothing, and keeps what was picked');
{
  const { setAltTrainingTables } = await import('../app/js/model/subsystems/alt-training.js');
  setAltTrainingTables({
    levels: [1, 3, 5, 7],
    repeatFrom: 7,
    techniques: [{
      name: 'Green Thumb',
      talents: { side: 'magic', sphere: 'Nature' },
      grants: { 1: [{ text: 'A talent', talent: true }], 3: [{ text: 'A feat', feat: true }] },
    }],
  });
  const c = new Character(blankDocument({ name: 'Gardener', level: 8 }));
  c.data.altTraining.technique = 'Green Thumb';
  c.data.altTraining.picks[3] = 'Power Attack';
  c.recompute();
  const calc = () => c.data.altTraining.calc;
  check('on: the grants count', [calc().counts.talent, calc().counts.feat, calc().talents?.count], [1, 1, 1]);
  c.set('campaign.altTraining', false);
  check('off: nothing counts', [calc().off, calc().counts.talent, calc().counts.feat, calc().talents, calc().unknown], [true, 0, 0, null, false]);
  check('off: the picks are kept', c.data.altTraining.picks[3], 'Power Attack');
  c.set('campaign.altTraining', true);
  check('back on, the grants again', [calc().off, calc().counts.feat], [false, 1]);
  setAltTrainingTables({});
}

console.log('\nABP off takes away the ladder and the prowess picks');
{
  const c = new Character(blankDocument({ name: 'Ladder', level: 10 }));
  c.data.progressionPicks = { ...(c.data.progressionPicks || {}), abp: [{ level: 6, mental: 'Int', physical: 'Str' }] };
  c.recompute();
  const on = abpDefence(10);
  const read = () => [c.data.saves.fortitude.bonuses.abpResistance, c.data.defenses.acBonuses.abpDeflection,
    c.data.defenses.acBonuses.abpNatural, c.data.statsBuild.int.abp, c.data.statsBuild.str.abp];
  check('on: the ladder and the picks', read(), [on.abpResistance, on.abpDeflection, on.abpNatural, 2, 2]);
  const intOn = c.data.abilities.int.score;
  c.set('campaign.abp', false);
  check('off: none of it', read(), [0, 0, 0, 0, 0]);
  check('off: the ability score loses the pick', c.data.abilities.int.score, intOn - 2);
  check('off: the picks are kept', c.data.progressionPicks.abp.length, 1);
}

console.log('\nthe optional array off takes away its picks and its panel');
{
  const c = new Character(blankDocument({ name: 'Array', level: 10 }));
  c.setPick('array', 8, 0, 'Con');
  const conOn = c.data.abilities.con.score;
  check('on: the pick counts', c.data.statsBuild.con.array, 2);
  check('on: the Stats tab shows the panel', renderStatsPanel(c, {}).includes('<h3>Optional array</h3>'), true);
  c.set('campaign.optionalArray', false);
  check('off: the column is 0 and the score loses it', [c.data.statsBuild.con.array, c.data.abilities.con.score], [0, conOn - 2]);
  check('off: the panel and the column are gone', [renderStatsPanel(c, {}).includes('<h3>Optional array</h3>'),
    renderStatsPanel(c, {}).includes('title="Array"')], [false, false]);
  check('off: the pick is kept', c.data.progressionPicks.array.find((r) => r.level === 8).slots[0], 'Con');
  c.set('campaign.optionalArray', true);
  check('back on, it counts again', c.data.abilities.con.score, conOn);
}

console.log('\nmythic off, and a tier the GM awards');
{
  // Levelled to 16th rather than made there: a blank sheet made at 16th saves
  // its tier as 0, which then reads as a typed tier.
  const c = new Character(blankDocument({ name: 'Mythic', level: 1 }));
  c.set('identity.level', 16);
  c.set('mythic.path', 'Champion');
  check('the table\'s ladder at 16th', c.data.identity.mythicTier, 6);
  check('with mythic hit points', c.mythicHp > 0, true);
  check('and a Mythic Power tracker that stays', [c.trackers.some((t) => t.id === MYTHIC_POWER_ID), c.isProtectedTracker(MYTHIC_POWER_ID)], [true, true]);
  c.set('campaign.mythic', false);
  check('off: tier 0, no mythic hit points', [c.data.identity.mythicTier, c.mythicHp], [0, 0]);
  check('off: Mythic Power may go', c.isProtectedTracker(MYTHIC_POWER_ID), false);
  c.data.mythic.tierOverride = 4;
  c.recompute();
  check('off: a typed tier counts for nothing', c.data.identity.mythicTier, 0);
  c.data.mythic.tierOverride = null;
  c.set('campaign.mythic', true);
  c.set('campaign.mythicTier', 'awarded');
  check('awarded: nothing until the GM says', [c.data.mythic.computedTier, c.data.identity.mythicTier], [0, 0]);
  c.set('mythic.tierOverride', 6);
  check('awarded: the GM\'s tier', c.data.identity.mythicTier, 6);
  check('awarded: kept on reopen, even where the ladder agrees', reopen(c).data.identity.mythicTier, 6);
}
{
  // A mythic tradition's bonus is written down, not in force, with mythic off.
  const c = new Character(blankDocument({ name: 'Tradition', level: 1 }));
  c.set('identity.level', 16);
  const fort = () => c.data.saves.fortitude.total;
  const without = fort();
  c.set('mythic.tradition.notes.quality', 'Hardy {fort += 2}');
  check('on: the tradition\'s bonus counts', fort(), without + 2);
  c.set('campaign.mythic', false);
  check('off: it waits', fort(), without);
}

console.log('\nlevels earned by XP or milestones');
{
  check('the core tables', [XP_TRACKS.slow[20], XP_TRACKS.medium[9], XP_TRACKS.fast[2]], [5350000, 75000, 1300]);
  const c = new Character(blankDocument({ name: 'Levels', level: 1 }));
  c.set('identity.level', 8);
  check('typed: no progress to show', levelProgress(c.data), null);
  c.set('campaign.advancement', 'xp');
  c.set('identity.xp', 51000);
  const p = levelProgress(c.data);
  check('xp: what the next level takes', [p.next, p.need, p.short, p.ready], [9, 75000, 24000, false]);
  check('xp: no level up before it is earned', levelUp(c), false);
  check('xp: an award is a play action', [awardXp(c, 24000), c.data.identity.xp, c.playActions[0]?.label], [true, 75000, '+24,000 XP']);
  check('xp: the level does not move on its own', c.data.identity.level, 8);
  check('xp: levelling is a press', [levelUp(c), c.data.identity.level, c.playActions[0]?.label], [true, 9, 'Leveled up to 9']);
  c.undoPlay();
  check('xp: and undone like one', c.data.identity.level, 8);
  c.set('campaign.xpTrack', 'fast');
  check('xp: the fast table', xpThresholds(c.data)[9], 50000);
  c.set('campaign.xpSteps.9', 60000);
  check('xp: a level of the campaign\'s own', [xpThresholds(c.data)[9], xpThresholds(c.data)[10]], [60000, 71000]);
  check('xp: and it counts as a change', campaignChanges(c.data).includes('advancement'), true);
  c.set('campaign.xpSteps.9', null);
  check('xp: blank goes back to the table', xpThresholds(c.data)[9], 50000);

  c.set('campaign.advancement', 'milestones');
  c.set('campaign.milestoneRate', 2);
  c.set('campaign.milestoneSteps.9', 3);
  c.set('identity.milestones', 4);
  const m = levelProgress(c.data);
  check('milestones: counted since the last level', [m.have, m.need, m.ready], [4, 3, true]);
  levelUp(c);
  check('milestones: levelling spends what it took', [c.data.identity.level, c.data.identity.milestones], [9, 1]);
  check('milestones: the next takes the rate', [levelProgress(c.data).need, levelProgress(c.data).short], [2, 1]);
}

console.log('\nthe Overview shows the progress, and offers the level once it is earned');
{
  const { renderOverviewPanel } = await import('../app/js/ui/panels/overview.js');
  const { campaignPanel } = await import('../app/js/ui/panels/campaign.js');
  const c = new Character(blankDocument({ name: 'Bar', level: 1 }));
  const draw = () => renderOverviewPanel(c, { draft: {}, buildView: true });
  check('typed: no progress row', draw().includes('class="levelprogress"'), false);
  c.set('campaign.advancement', 'xp');
  c.set('identity.xp', 1000);
  check('xp: the row, the box and the Add, no button yet',
    [draw().includes('class="levelprogress"'), draw().includes('data-set="identity.xp"'), draw().includes('data-action="xp-award"'), draw().includes('data-action="level-up"')],
    [true, true, true, false]);
  c.set('identity.xp', 99999);
  check('xp: earned, the button', draw().includes(`Level up to ${c.data.identity.level + 1}`), true);
  check('the rules panel draws in every mode', ['typed', 'xp', 'milestones'].flatMap((a) => ['level', 'trials', 'awarded'].map((t) => {
    c.set('campaign.advancement', a);
    c.set('campaign.mythicTier', t);
    const h = campaignPanel(c);
    return h.includes('id="campaign-rules"') && !h.includes('undefined') && !h.includes('NaN');
  })).every(Boolean), true);
}

console.log('\nmythic tiers from trials, and a ladder of the campaign\'s own');
{
  const c = new Character(blankDocument({ name: 'Trials', level: 1 }));
  c.set('identity.level', 16);
  c.set('campaign.mythicTier', 'trials');
  check('no trials, no tier', c.data.identity.mythicTier, 0);
  c.set('campaign.mythicTrialRate', 2);
  c.set('campaign.mythicTrialSteps.3', 4);
  c.set('mythic.trials', 7);
  check('trials only offer the tier', [c.data.identity.mythicTier, trialProgress(c.data).ready, trialProgress(c.data).next], [0, true, 1]);
  check('taking it is a press', [tierUp(c), c.data.identity.mythicTier, c.playActions[0]?.label], [true, 1, 'Reached mythic tier 1']);
  c.undoPlay();
  check('undone like one', c.data.identity.mythicTier, 0);
  tierUp(c);
  tierUp(c);
  check('a tier of its own counted: no third press', [c.data.identity.mythicTier, tierUp(c)], [2, false]);
  const t = trialProgress(c.data);
  check('and says what the next takes', [t.tier, t.next, t.toward, t.need, t.short, t.ready], [2, 3, 3, 4, 1, false]);
  check('the pressed tier is kept on reopen', reopen(c).data.identity.mythicTier, 2);
  c.set('mythic.trials', 3);
  check('fewer trials typed do not take a tier back', c.data.identity.mythicTier, 2);
  c.set('mythic.trials', 7);
  {
    // Saved under trials before the press existed: opens at the tier the count bought.
    const old = JSON.parse(JSON.stringify(c.toJSON()));
    delete old.mythic.trialTier;
    old.mythic.trials = 9;
    const o = new Character(old);
    check('an older sheet keeps the tier its trials gave', [o.data.identity.mythicTier, o.data.mythic.trialTier], [3, 3]);
  }
  check('the tables say trials in all', mythicTierReached(c.data, 3), { head: 'Trials', value: 8, title: 'Tier 3 after 8 trials in total (4 for this tier)' });
  // Under trials the Tier box writes the reached tier itself, so a tier can
  // be taken back and Tier up carries on from it.
  c.set('mythic.trialTier', 1);
  check('a lower tier typed is the tier', [c.data.identity.mythicTier, trialProgress(c.data).next, trialProgress(c.data).ready], [1, 2, true]);
  check('and Tier up goes on from it', [tierUp(c), c.data.identity.mythicTier], [true, 2]);
  c.set('mythic.trialTier', null);
  check('the box cleared is what the trials buy', [c.data.identity.mythicTier, c.data.mythic.trialTier], [2, 2]);
  {
    // An older sheet: a tier typed over the trials was the tier shown, and
    // Tier up raised the reached tier underneath it.
    const old = JSON.parse(JSON.stringify(c.toJSON()));
    old.mythic.tierOverride = 1;
    old.identity.mythicTier = 1;
    const o = new Character(old);
    check('a tier typed over the trials becomes the tier reached', [o.data.identity.mythicTier, o.data.mythic.trialTier], [1, 1]);
    check('so Tier up shows', [tierUp(o), o.data.identity.mythicTier], [true, 2]);
    check('and stays on reopen', reopen(o).data.identity.mythicTier, 2);
  }

  c.set('campaign.mythicTier', 'level');
  check('back to the level ladder, the trial tier dropped', [c.data.identity.mythicTier, 'trialTier' in c.data.mythic], [6, false]);
  c.set('campaign.mythicLevels.1', 1);
  c.set('campaign.mythicLevels.6', 18);
  check('a ladder of the campaign\'s own', [c.data.identity.mythicTier, mythicLevels(c.data)[1], mythicLevels(c.data)[2]], [5, 1, 10]);
  for (let level = 0; level <= 25; level++) {
    const same = mythicComputedTier({ identity: { level }, campaign: { mythicLevels: { 4: 14 } } }) === tierAtLevel(level);
    if (!same) check(`the table's ladder written down agrees at ${level}`, false, true);
  }
}

console.log('\ngestalt off: one class a level, each its own progression');
{
  const cls = (name, hd, bab, fort, ref, will, ranks, extra = {}) => ({
    name, hd, bab, babOverride: null, goodFort: fort, goodRef: ref, goodWill: will, skillRanks: ranks,
    archetypes: '', levelsOverride: null, systems: [], ...extra,
  });
  const c = new Character(blankDocument({ name: 'Multi', level: 1 }));
  c.data.classes = [cls('Fighter', 10, 1, true, false, false, 2), cls('Rogue', 8, 0.75, false, true, false, 8),
    cls('Monk', 8, 0.75, true, true, true, 4)];
  c.data.progression.tracks = 1;
  ['Fighter', 'Rogue', 'Monk'].forEach((n, i) => { c.data.progression.levels[i].classes = [n]; });
  c.set('identity.level', 3);
  const read = () => [c.data.saves.fortitude.base, c.data.saves.reflex.base, c.data.saves.will.base, c.data.attack.babBase,
    c.data.gestalt.ranksTotal];
  check('gestalt-style: one +2 a save, BAB rounded down once', read(), [3, 3, 3, 2, 24]);
  c.set('campaign.gestalt', false);
  check('core: a +2 for each good save, BAB rounded down per class, each class its ranks', read(), [4, 4, 2, 1, 14]);
  check('the skill budget counts them', c.data.skillBudget.available - (c.data.skillBudget.intPerLevel + c.data.skillBudget.bonusResolved) * 3, 14);
  check('one die a level: d10, d8, d8', [c.data.gestalt.dice, c.data.gestalt.hdTotal], [[10, 8, 8], 26]);
  c.data.progression.levels[1].classes = ['Rogue', 'Fighter'];
  c.recompute();
  check('a second track is not read', read(), [4, 4, 2, 1, 14]);

  const p = new Character(blankDocument({ name: 'Pinned', level: 1 }));
  p.data.classes = [cls('Wizard', 6, 0.5, false, false, true, 2), cls('Fighter', 10, 1, true, false, false, 2, { levelsOverride: 2 }),
    cls('Rogue', 8, 0.75, false, true, false, 8)];
  p.set('identity.level', 5);
  p.set('campaign.gestalt', false);
  check('an empty Planner: the pinned count, then the first class unnamed', p.data.classes.map((x) => x.gestaltLevels), [3, 2, 0]);
  const { renderOverviewPanel } = await import('../app/js/ui/panels/overview.js');
  check('and the class left without levels is named', renderOverviewPanel(p, { draft: {}, buildView: true }).includes('<strong>Rogue</strong>'), true);
}

console.log('\nhit points: maximum, average or rolled after 1st');
{
  const c = new Character(blankDocument({ name: 'Dice', level: 1 }));
  c.data.classes = [{ name: 'Fighter', hd: 10, bab: 1, goodFort: true, goodRef: false, goodWill: false, skillRanks: 2,
    archetypes: '', levelsOverride: null, systems: [] }];
  c.set('identity.level', 3);
  const dice = () => c.data.gestalt.hdTotal;
  const total = c.data.hp.total;
  check('the table\'s: every die whole', dice(), 30);
  c.set('campaign.hitPoints', 'average');
  check('average: half the die and 1 after 1st', [dice(), c.data.hp.total], [22, total - 8]);
  c.set('campaign.hitPoints', 'rolled');
  check('rolled, none kept: the average', dice(), 22);
  c.set('hp.rolls.2', 3);
  c.set('hp.rolls.3', 99);
  check('a roll counts; one above the die is the average', dice(), 10 + 3 + 6);
  check('the rolls are kept on reopen', reopen(c).data.gestalt.hdTotal, 19);
  c.set('campaign.hitPoints', 'max');
  check('back to the table\'s, the rolls kept', [dice(), c.data.hp.rolls[2]], [30, 3]);
}

console.log('\ncore ABP: attunement, prowess to 18th, legendary gifts');
{
  const { armorParts } = await import('../app/js/rules.js');
  const { blankWeapon } = await import('../app/js/model.js');
  const c = new Character(blankDocument({ name: 'Attuned', level: 1 }));
  c.set('identity.level', 9);
  Object.assign(c.data.equipment.armor, { name: 'Breastplate', acBonus: 6, active: true });
  c.data.equipment.shields = [{ kind: 'Shield', name: 'Heavy shield', acBonus: 2, enhancement: 0, active: true }];
  c.data.equipment.weapons = [{ ...blankWeapon(), name: 'Longsword' }, { ...blankWeapon(), name: 'Dagger', enhancement: 1 }];
  c.recompute();
  const worn = () => [armorParts(c.data).armor, armorParts(c.data).shield];
  const hits = () => c.data.equipment.weapons.map((w) => w.enhancementNow);
  const ac = c.data.defenses.ac;
  const attack = c.data.equipment.weapons[0].attackTotal;
  check('the table\'s ABP attunes nothing', [worn(), hits(), c.data.abpAttune], [[6, 2], [0, 1], undefined]);
  c.set('campaign.abpLadder', 'core');
  check('core: none ticked, the armour takes +2 at 9th', [worn(), hits(), c.data.defenses.ac], [[8, 2], [0, 1], ac + 2]);
  c.set('equipment.weapons.0.attuned', true);
  check('a weapon ticked: +2 on attack and damage', [hits(), c.data.equipment.weapons[0].attackTotal - attack, c.data.equipment.weapons[0].damageBonus >= 2], [[2, 1], 2, true]);
  c.set('equipment.weapons.1.attuned', true);
  check('two ticked: split +1 and +1, the higher of its own counting', hits(), [1, 1]);
  c.set('equipment.armor.attuned', true);
  c.set('equipment.shields.0.attuned', true);
  check('armour and shield ticked: split too', worn(), [7, 3]);
  c.set('equipment.armor.active', false);
  c.set('equipment.shields.0.attuned', false);
  check('nothing worn: the clothes take it', [armorParts(c.data).armor, c.data.abpAttune.clothing], [2, 2]);
  c.set('identity.level', 3);
  check('before 4th, nothing', [armorParts(c.data).armor, hits()], [0, [0, 1]]);

  const p = new Character(blankDocument({ name: 'Prowess', level: 1 }));
  p.set('identity.level', 20);
  p.data.progressionPicks = { ...(p.data.progressionPicks || {}), abp: [{ level: 19, mental: 'Int', physical: 'Str' }] };
  p.recompute();
  check('the table counts a 19th-level prowess pick', [p.data.statsBuild.int.abp, p.data.statsBuild.str.abp], [2, 2]);
  p.set('campaign.abpLadder', 'core');
  check('core stops prowess at 18th', [p.data.statsBuild.int.abp, p.data.statsBuild.str.abp], [0, 0]);
  const fort = p.data.saves.fortitude.total;
  p.set('progressionPicks.legendaryGifts', 'Legendary Body {fort += 1}');
  check('a legendary gift written with a formula counts at 19th and up', p.data.saves.fortitude.total, fort + 1);
  p.set('campaign.abpLadder', 'table');
  check('and waits under the table\'s ABP', p.data.saves.fortitude.total, fort);
}

console.log('\nthe core mythic ladder: no feat on an even tier');
{
  const { renderFeaturesPanel } = await import('../app/js/ui/panels/feats.js');
  const c = new Character(blankDocument({ name: 'Ladder', level: 1 }));
  c.set('identity.level', 12);
  const fort = c.data.saves.fortitude.total;
  c.data.mythic.abilities[1].featChoice = 'Path power';
  c.data.mythic.abilities[1].featEffect = '{fort += 2}';
  c.recompute();
  check('the table\'s: an even tier\'s grant counts', c.data.saves.fortitude.total, fort + 2);
  c.set('campaign.mythicLadder', 'core');
  check('core: it waits', c.data.saves.fortitude.total, fort);
  const html = renderFeaturesPanel(c, { draft: {} });
  check('the table says so', [html.includes('Mythic feat 1'), html.includes('The core ladder grants no feat at this tier')], [true, true]);
}

console.log('\nmythic feats: odd tiers, even tiers, or every so many');
{
  const { mythicFeatTiers, mythicFeatWhen, mythicTierGrantOf } = await import('../app/js/model/campaign.js');
  const { renderFeaturesPanel } = await import('../app/js/ui/panels/feats.js');
  const { campaignPanel } = await import('../app/js/ui/panels/campaign.js');
  const c = new Character(blankDocument({ name: 'Feat tiers', level: 1 }));
  c.set('identity.level', 12);
  const grants = () => [1, 2, 3, 4, 5, 6].map((t) => mythicTierGrantOf(c.data, t));
  check('default: odd tiers', [mythicFeatTiers(c.data), mythicFeatWhen(c.data)], [[1, 3, 5, 7, 9], 'odd tiers']);
  check('default: the table\'s labels', grants(), ['Feat 1', 'RP Power 1', 'Feat 2', 'RP Power 2', 'Feat 3', 'RP Power 3']);
  const fort = c.data.saves.fortitude.total;
  c.data.mythic.abilities[0].featEffect = '{fort += 1}';
  c.data.mythic.abilities[1].featEffect = '{fort += 2}';
  c.recompute();
  check('the table\'s ladder: every slot counts', c.data.saves.fortitude.total, fort + 3);

  c.set('campaign.mythicFeats', 'even');
  check('even tiers', [mythicFeatTiers(c.data), mythicFeatWhen(c.data)], [[2, 4, 6, 8, 10], 'even tiers']);
  check('even: feats and powers trade places', grants(), ['RP Power 1', 'Feat 1', 'RP Power 2', 'Feat 2', 'RP Power 3', 'Feat 3']);
  check('even, the table\'s ladder: still every slot', c.data.saves.fortitude.total, fort + 3);
  c.set('campaign.mythicLadder', 'core');
  check('even, core: only the even slot counts', c.data.saves.fortitude.total, fort + 2);
  check('even, core: labels', grants(), [null, 'Mythic feat 1', null, 'Mythic feat 2', null, 'Mythic feat 3']);

  c.set('campaign.mythicFeats', 'every');
  check('every tier', [mythicFeatTiers(c.data), mythicFeatWhen(c.data)], [[1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 'every tier']);
  check('every tier, core: both slots count', c.data.saves.fortitude.total, fort + 3);
  c.set('campaign.mythicFeatEvery', 3);
  check('every 3rd tier', [mythicFeatTiers(c.data), mythicFeatWhen(c.data)], [[3, 6, 9], 'every 3rd tier']);
  check('every 3rd, core: neither slot counts', c.data.saves.fortitude.total, fort);
  check('every 3rd, core: labels', grants(), [null, null, 'Mythic feat 1', null, null, 'Mythic feat 2']);
  c.set('campaign.mythicLadder', 'table');
  check('every 3rd, table: labels', grants(), ['RP Power 1', 'RP Power 2', 'Feat 1', 'RP Power 3', 'RP Power 4', 'Feat 2']);
  c.set('campaign.mythicFeatEvery', 0);
  check('a rate of 0 reads as 1', mythicFeatTiers(c.data).length, 10);
  c.set('campaign.mythicFeatEvery', 3);
  check('the feats table says when', renderFeaturesPanel(c, { draft: {} }).includes('A mythic feat comes on every 3rd tier.'), true);
  const folded = campaignPanel(c, {});
  check('each group starts folded to its heading',
    [(folded.match(/class="campgroup foldsub collapsed"/g) || []).length, folded.includes('data-set="campaign.mythicFeatEvery"')], [8, false]);
  for (const g of folded.matchAll(/data-collapse="(campgrp:[^"]+)"/g)) c.data.uiPrefs.collapsed[g[1].replace(/&amp;/g, '&')] = false;
  const fresh = new Character(blankDocument({ name: 'New', level: 3 }));
  fresh.data.uiPrefs.rulesFirst = true;
  const first = campaignPanel(fresh, {});
  check('on a new character the group with the required rule starts open',
    [(first.match(/class="campgroup foldsub"/g) || []).length, first.includes('data-set="campaign.minLevel"')], [1, true]);
  const panel = campaignPanel(c, {});
  check('the rules panel lists the tiers', panel.includes('A mythic feat at tiers 3, 6 and 9.'), true);
  check('the rules panel is grouped, and a group counts its changed rows',
    [(panel.match(/class="campgroup foldsub"/g) || []).length,/Mythic <span class="badge player">1 changed<\/span>/.test(panel)], [8, true]);
  c.set('campaign.mythicFeatEvery', 12);
  check('past the highest tier: none', campaignPanel(c, {}).includes('No tier grants a mythic feat.'), true);
}

console.log('\ncampaign rules in a link');
{
  const { campaignLink, linkRules } = await import('../app/js/campaign-link.js');
  const { campaignPanel } = await import('../app/js/ui/panels/campaign.js');
  const { changedRuleTitles } = await import('../app/js/model/campaign.js');
  const base = 'https://sheets.example/app/index.html?x=1#old';
  const rules = { gestalt: false, mythicFeats: 'every', mythicFeatEvery: 3, currency: 'Écus ✦', xpSteps: { 9: 60000 } };
  const link = campaignLink(rules, base);
  check('the link is the app\'s address with the rules after #', /^https:\/\/sheets\.example\/app\/index\.html#rules=[A-Za-z0-9_-]+$/.test(link), true);
  check('the rules come back as they went in', linkRules(new URL(link).hash), rules);
  check('no rules changed is still a link', linkRules(new URL(campaignLink({}, base)).hash), {});
  check('a key the rules do not know is dropped',
    linkRules(new URL(campaignLink({ gestalt: false }, base)).hash.replace(/=.*/, `=${btoa('{"gestalt":false,"identity":{"level":99},"__proto__":{"x":1}}').replace(/=+$/, '')}`)),
    { gestalt: false });
  check('anything else is no link', ['', '#', '#rules=', '#rules=%%%', '#rules=bm90IGpzb24', `#rules=${btoa('[1]').replace(/=+$/, '')}`,
    `#rules=${btoa('"x"').replace(/=+$/, '')}`, '#other=e30', `#rules=${'A'.repeat(20001)}`].map(linkRules), Array(9).fill(null));
  check('every changed rule has a name', changedRuleTitles({
    skillSystem: 'background', backgroundRanks: 3, backgroundUse: 'floating', agingEffects: true, vmc: true, archetypePackages: true,
    mythicFeats: 'even', mythicFeatEvery: 2,
  }).every((t) => /^[A-Z]/.test(t) && / |^[A-Z][a-z]+$/.test(t)), true);
  const c = new Character(blankDocument({ name: 'Linker', level: 3 }));
  check('the panel offers the link', campaignPanel(c, {}).includes('data-action="campaign-link"'), true);
  check('and shows it once copied', campaignPanel(c, { campaignLink: { url: link, copied: true } }).includes(`value="${link}"`), true);
}

console.log('\none set of rules for the party, as a file');
{
  const { campaignPreset, presetCampaign } = await import('../app/js/model/campaign.js');
  const gm = new Character(blankDocument({ name: 'GM', level: 1 }));
  gm.set('campaign.abp', false);
  gm.set('campaign.xpSteps.9', 60000);
  gm.data.campaign.nonsense = 'kept out';
  const file = JSON.parse(JSON.stringify(campaignPreset(gm.data)));
  check('the file is the rules alone', file, { kind: 'campaign-rules', campaign: { abp: false, xpSteps: { 9: 60000 } } });
  const player = new Character(blankDocument({ name: 'Player', level: 1 }));
  player.set('campaign', presetCampaign(file));
  check('loaded, the player plays under them', [campaignRules(player.data).abp, xpThresholds(player.data)[9]], [false, 60000]);
  check('another character\'s file gives its rules', presetCampaign(gm.toJSON()), { abp: false, xpSteps: { 9: 60000 } });
  check('a character with none gives the table\'s', presetCampaign(blankDocument({ name: 'Plain', level: 1 })), {});
  check('a file of neither gives nothing', [presetCampaign({ hello: 1 }), presetCampaign(null)], [null, null]);
}

console.log('\nrules every character shares, or this one alone');
{
  const { changedRuleTitles, followsShared, sameCampaign } = await import('../app/js/model/campaign.js');
  const { campaignPanel } = await import('../app/js/ui/panels/campaign.js');
  const { buildLibrary } = await import('../app/js/extensions.js');
  check('the same block, key order aside', [sameCampaign({ abp: false, gestalt: false }, { gestalt: false, abp: false }), sameCampaign({}, { abp: true }), sameCampaign({}, { abp: false })],
    [true, false, false]);
  check('named for a summary', changedRuleTitles({ gestalt: false, abpLadder: 'core' }), ['Gestalt', 'Which ABP']);
  const c = new Character(blankDocument({ name: 'Scope', level: 1 }));
  check('nothing shared: own rules', followsShared(c.data, null), false);
  check('shared and on: followed', followsShared(c.data, { on: true, rules: {} }), true);
  check('shared but off: own rules', followsShared(c.data, { on: false, rules: {} }), false);
  c.data.campaignOwn = true;
  check('set to its own: own rules', followsShared(c.data, { on: true, rules: {} }), false);
  delete c.data.campaignOwn;
  const draw = (ctx) => campaignPanel(c, ctx);
  check('the row says whom they are for', [draw({}).includes('This character uses its own rules.'),
    draw({ campaignShareArmed: true }).includes('Press <strong>Every character</strong> again'),
    draw({ sharedRules: { on: true, rules: {} } }).includes('All characters in this browser use these rules.'),
    (c.data.campaignOwn = true, draw({ sharedRules: { on: true, rules: {} } }).includes('Other characters use the shared rules.'))],
  [true, true, true, true]);
  delete c.data.campaignOwn;
  c.data.uiPrefs.collapsed = { ...(c.data.uiPrefs.collapsed || {}), 'campaign-rules': true };
  const shut = draw({});
  check('the panel folds to its heading', [shut.includes('collapsed'), shut.includes('campaign.pointBuy')], [true, false]);
  check('a library carries the shared rules', buildLibrary({ campaignRules: { on: true, rules: { gestalt: false } } }).campaignRules,
    { on: true, rules: { gestalt: false } });
  check('and leaves them out where there are none', 'campaignRules' in buildLibrary({}), false);

  // The browser's store, against a stand-in localStorage.
  const held = new Map();
  globalThis.localStorage = { getItem: (k) => held.get(k) ?? null, setItem: (k, v) => held.set(k, String(v)), removeItem: (k) => held.delete(k) };
  const { readShared, sharedRules, writeShared } = await import('../app/js/shared-rules.js');
  let heard = 0;
  sharedRules.addEventListener('change', () => { heard += 1; });
  check('none until written', readShared(), null);
  writeShared({ on: true, rules: { gestalt: false, nonsense: 1 } });
  check('written: on, the rules alone, and said', [readShared().on, readShared().rules, heard], [true, { gestalt: false }, 1]);
  writeShared({ on: false });
  check('a part left out keeps what was there', [readShared().on, readShared().rules], [false, { gestalt: false }]);
  delete globalThis.localStorage;
}

console.log('\nsizes past Colossal');
{
  const { blankWeapon } = await import('../app/js/model.js');
  const { weaponMoves, diceString } = await import('../app/js/rules.js');
  const c = new Character(blankDocument({ name: 'Titan', level: 5 }));
  c.set('identity.size', 'Gargantuan');
  c.data.equipment.weapons = [{ ...blankWeapon(), name: 'Greatclub', dice: '1d10' }];
  c.data.buffs = [{ name: 'Grow', on: true, bonuses: [{ target: 'size', value: 3, valueNum: 3 }] }];
  c.recompute();
  const w = () => c.data.equipment.weapons[0];
  const dice = () => diceString(weaponMoves(c.data, w(), c.conditionState).sized.dice);
  const atk = c.conditionState.delta?.melee;
  check('the table\'s: held at Colossal', [c.sizeNow(), c.conditionState.sizePast], ['Colossal', 0]);
  const atColossal = dice();
  c.set('campaign.pastColossal', true);
  check('allowed: two steps past, named so', [c.sizeNow(), c.conditionState.sizePast], ['Colossal+2', 2]);
  check('modifiers stay at Colossal\'s', c.conditionState.delta?.melee, atk);
  check('each step past adds 1d6', [dice() !== atColossal, dice().includes('d6')], [true, true]);
}

console.log('\nthe lowest level, and no ceiling on the highest');
{
  const { renderOverviewPanel } = await import('../app/js/ui/panels/overview.js');
  const rule = (campaign) => [campaignRules({ campaign }).minLevel, campaignRules({ campaign }).maxLevel];
  check('the table\'s: 3rd to 20th', rule({}), [3, 20]);
  check('any lowest from 1', [rule({ minLevel: 1 }), rule({ minLevel: 0 }), rule({ minLevel: 'x' })], [[1, 20], [3, 20], [3, 20]]);
  check('a lowest above the highest reads as the highest', rule({ minLevel: 30 }), [20, 20]);
  check('the highest has no ceiling', rule({ maxLevel: 500, minLevel: 30 }), [30, 500]);
  check('and counts as a change', campaignChanges({ campaign: { minLevel: 1 } }), ['minLevel']);
  const c = new Character(blankDocument({ name: 'Low', level: 3 }));
  const box = () => renderOverviewPanel(c, { draft: {}, buildView: true }).match(/<input[^>]*data-set="identity\.level"[^>]*>/)?.[0] || '';
  check('the level box starts at the lowest', box().includes('min="3"'), true);
  c.set('campaign.minLevel', 5);
  check('a level below it is kept and flagged', [c.data.identity.level, box().includes('min="5"'), box().includes('Below the campaign\'s lowest level of 5.')],
    [3, true, true]);
  check('a new sheet: the table\'s 3rd to 20th unless asked', [blankDocument({ level: 1 }).identity.level, blankDocument({ level: 25 }).identity.level],
    [3, 20]);
  check('the New character dialog asks for any level from 1',
    [1, 57].map((level) => blankDocument({ level, minLevel: 1, maxLevel: Infinity }).identity.level), [1, 57]);
}

console.log('\nthe highest level and tier');
{
  const { renderFeaturesPanel } = await import('../app/js/ui/panels/feats.js');
  const c = new Character(blankDocument({ name: 'Capped', level: 1 }));
  c.set('identity.level', 6);
  c.set('campaign.advancement', 'xp');
  c.set('identity.xp', 999999);
  c.set('campaign.maxLevel', 6);
  check('at the highest level: nothing to take', [levelProgress(c.data).next, levelUp(c), xpThresholds(c.data).length], [null, false, 7]);
  c.set('campaign.maxLevel', 22);
  c.set('identity.level', 20);
  c.set('identity.xp', 4000000);
  const p = levelProgress(c.data);
  check('past 20th, a level with no XP figure waits for one', [p.next, p.need, p.unset, p.ready], [21, null, true, false]);
  c.set('campaign.xpSteps.21', 3900000);
  check('given one, it is offered', [levelProgress(c.data).ready, levelUp(c), c.data.identity.level], [true, true, 21]);
  check('the Planner has a row for every level', c.data.progression.levels.length, 22);
  c.data.progression.levels[20].classes = ['Fighter'];
  c.set('campaign.maxLevel', 20);
  check('lowered, a row with a class on it stays, the blank one goes', c.data.progression.levels.length, 21);
  c.data.progression.levels[20].classes = [];
  c.recompute();
  check('and once it is blank it goes too', c.data.progression.levels.length, 20);
  check('the table\'s twenty are never taken away', (c.set('campaign.maxLevel', 6), c.data.progression.levels.length), 20);
  c.set('campaign.advancement', 'milestones');
  c.set('campaign.maxLevel', 25);
  check('milestones carry on at the rate', milestoneStepsOf(c.data)[24], 1);

  const m = new Character(blankDocument({ name: 'Tiers', level: 1 }));
  m.set('identity.level', 20);
  check('the table\'s ladder at 20th', m.data.identity.mythicTier, 10);
  m.set('campaign.maxTier', 5);
  check('held to the campaign\'s highest', m.data.identity.mythicTier, 5);
  const panel = renderFeaturesPanel(m, { draft: {} });
  check('Feats & Mythic lists that many tiers', (panel.match(/data-rowkey="mythladder"/g) || []).length, 5);
  check('a tier typed in is still the GM\'s word', (m.set('mythic.tierOverride', 7), m.data.identity.mythicTier), 7);
  m.set('mythic.tierOverride', null);
  m.set('campaign.maxTier', 12);
  check('raised: rows for every tier, no level for the new ones yet', [m.data.mythic.abilities.length, m.data.identity.mythicTier, mythicLevels(m.data)[11]], [12, 10, null]);
  m.set('campaign.mythicLevels.11', 20);
  check('given a level, the tier comes', m.data.identity.mythicTier, 11);
  m.set('campaign.mythicTier', 'trials');
  m.set('campaign.mythicTrialRate', 1);
  m.set('mythic.trials', 30);
  for (let i = 0; i < 20; i++) tierUp(m);
  check('trials stop at the highest tier', [m.data.identity.mythicTier, trialProgress(m.data).next], [12, null]);
}

console.log('\nbackground skills in place of the Specialty');
{
  const { freeBackgroundSkills, specialtyInPlay } = await import('../app/js/model/campaign.js');
  const { featNames } = await import('../app/js/model/feats.js');
  const { isBackgroundSkill } = await import('../app/js/rules.js');
  const { renderSkillsPanel } = await import('../app/js/ui/panels/skills.js');
  const { renderOverviewPanel } = await import('../app/js/ui/panels/overview.js');
  const key = (s) => `${s.name}|${s.spec || ''}`;
  const c = new Character(blankDocument({ name: 'Background', level: 1 }));
  c.set('identity.level', 6);
  const skill = (name) => c.data.skills.find((s) => s.name === name);
  const at = (name) => c.data.skills.findIndex((s) => s.name === name);
  check('the official split', ['Appraise', 'Kn. (history)', 'Sleight of Hand', 'Perception', 'Kn. (arcana)', 'Stealth'].map((n) => isBackgroundSkill(n)),
    [true, true, true, false, false, false]);

  // The table's Specialty: its skills at full ranks, its feat counted.
  c.set('specialtySkills.free', key(skill('Perception')));
  c.set('grantedFeats.specialty.name', 'Skill Focus');
  check('specialty: a specialty skill at full ranks, its feat counted',
    [specialtyInPlay(c.data), skill('Perception').totalRanks, featNames(c.data).includes('Skill Focus')], [true, 6, true]);
  check('specialty: the Specialty panel and skills', [renderOverviewPanel(c, { draft: {}, buildView: true }).includes('<h3>Specialty</h3>'),
    renderSkillsPanel(c, { showAllSkills: true }).includes('Specialty skills')], [true, true]);

  c.set('campaign.skillSystem', 'background');
  check('background: the Specialty goes, all of it', [specialtyInPlay(c.data), skill('Perception').totalRanks,
    featNames(c.data).includes('Skill Focus'), renderOverviewPanel(c, { draft: {}, buildView: true }).includes('<h3>Specialty</h3>'),
    renderSkillsPanel(c, { showAllSkills: true }).includes('Background skills')], [false, 0, false, false, true]);
  check('background: what it held is kept', [c.data.specialtySkills.free, c.data.grantedFeats.specialty.name], [key(skill('Perception')), 'Skill Focus']);

  // Allocated: a pick for each rank a level, each at full ranks, nothing typed.
  c.setItem('skills', at('Appraise'), 'rankSources.bought', 2);
  c.set('backgroundSkills.0', key(skill('Appraise')));
  c.set('backgroundSkills.1', key(skill('Perception')));
  c.set('backgroundSkills.2', key(skill('Linguistics')));
  check('allocated: picks up to the ranks a level, background skills only',
    [...freeBackgroundSkills(c.data)], [key(skill('Appraise'))]);
  check('allocated: a pick at full ranks, its typed ranks not counted',
    [skill('Appraise').totalRanks, skill('Appraise').backgroundFree, skill('Appraise').boughtResolved, c.data.skillBudget.assigned], [6, true, 0, 0]);
  check('allocated: the Bought box closed', renderSkillsPanel(c, { showAllSkills: true }).includes(`data-item="skills|${at('Appraise')}|rankSources.bought"`), false);
  c.set('campaign.backgroundRanks', 3);
  check('a third rank a level takes the third pick', [...freeBackgroundSkills(c.data)], [key(skill('Appraise')), key(skill('Linguistics'))]);

  // Floating: a pool that pays for background ranks before the skill points.
  c.set('campaign.backgroundUse', 'floating');
  check('floating: no free skills, typed ranks count again', [freeBackgroundSkills(c.data).size, skill('Appraise').totalRanks], [0, 2]);
  c.setItem('skills', at('Linguistics'), 'rankSources.bought', 20);
  c.setItem('skills', at('Stealth'), 'rankSources.bought', 3);
  const b = c.data.skillBudget;
  check('floating: the pool pays for background skills first, never adventuring ones',
    [b.background.pool, b.background.spent, b.background.used, b.assigned], [18, 22, 18, 3 + 4]);

  // A renamed skill carries its pick.
  c.set('campaign.backgroundUse', 'allocated');
  const craft = at('Craft');
  c.set('backgroundSkills.0', key(c.data.skills[craft]));
  c.setItem('skills', craft, 'spec', 'Bows');
  check('a renamed skill keeps its pick', c.data.backgroundSkills[0], 'Craft|Bows');

  // Back to the Specialty: everything as it was.
  c.set('campaign.skillSystem', 'specialty');
  check('back to the Specialty', [skill('Perception').totalRanks, featNames(c.data).includes('Skill Focus'), skill('Appraise').backgroundFree], [6, true, undefined]);
}

console.log('\nage categories and age effects');
{
  const { renderStatsPanel } = await import('../app/js/ui/panels/stats.js');
  const { renderOverviewPanel } = await import('../app/js/ui/panels/overview.js');
  const c = new Character(blankDocument({ name: 'Age', level: 1 }));
  const scores = () => ['str', 'dex', 'con', 'int', 'wis', 'cha'].map((k) => c.data.abilities[k].score);
  const base = scores();
  check('the category is on Details', renderOverviewPanel(c, { draft: {}, buildView: true }).includes('data-set="identity.ageCategory"'), true);
  c.set('identity.ageCategory', 'Venerable');
  check('rule off: the category changes nothing', scores(), base);
  check('rule off: no Age column', renderStatsPanel(c, {}).includes('title="Age category"'), false);
  c.set('campaign.agingEffects', true);
  const moved = (by) => base.map((v, i) => v + by[i]);
  check('venerable: -6 / +3', scores(), moved([-6, -6, -6, 3, 3, 3]));
  c.set('identity.ageCategory', 'Old');
  check('old: -3 / +2', scores(), moved([-3, -3, -3, 2, 2, 2]));
  c.set('identity.ageCategory', 'Middle-Aged');
  check('middle-aged: -1 / +1', scores(), moved([-1, -1, -1, 1, 1, 1]));
  check('rule on: the Age column', renderStatsPanel(c, {}).includes('title="Age category"'), true);
  c.set('identity.ageCategory', 'Adult');
  check('adult: nothing, and nothing written', [scores(), 'age' in c.data.statsBuild.str], [base, false]);
}

console.log('\nvariant multiclassing');
{
  const { featNames } = await import('../app/js/model/feats.js');
  const { renderProgressionPanel } = await import('../app/js/ui/panels/lore.js');
  const { renderFeaturesPanel } = await import('../app/js/ui/panels/feats.js');
  const c = new Character(blankDocument({ name: 'Multi', level: 1 }));
  c.set('identity.level', 8);
  const slots = c.data.featGroups[0].entries;
  const at = (lvl) => slots.findIndex((f) => String(f.detail) === String(lvl));
  c.setItem('featGroups.0.entries', at(3), 'name', 'Power Attack');
  c.setItem('featGroups.0.entries', at(5), 'name', 'Dodge');
  const fort = () => c.data.saves.fortitude.total;
  const base = fort();
  check('rule off: every Level Up feat counts', ['Power Attack', 'Dodge'].map((n) => featNames(c.data).includes(n)), [true, true]);
  check('rule off: no panel', renderProgressionPanel(c, { draft: {} }).includes('Variant multiclassing'), false);
  c.set('campaign.vmc', true);
  check('rule on, no class picked: feats still count', featNames(c.data).includes('Power Attack'), true);
  check('rule on: the panel', renderProgressionPanel(c, { draft: {} }).includes('data-set="vmc.class"'), true);
  c.set('vmc.class', 'Fighter');
  c.set('vmc.features.3.name', 'Bonus feat');
  c.set('vmc.features.3.note', 'Toughened {fort += 1}');
  c.set('vmc.features.11.note', 'Later {fort += 5}');
  check('a class picked: the 3rd-level feat no longer counts, the 5th still does',
    ['Power Attack', 'Dodge'].map((n) => featNames(c.data).includes(n)), [false, true]);
  check('a feature counts from its level, not before', fort(), base + 1);
  const feats = renderFeaturesPanel(c, { openText: new Set() });
  check('the Level Up slot shows the feature', feats.includes('VMC Fighter: Bonus feat'), true);
  check('the Level Up slot edits the feature notes', [feats.includes('data-set="vmc.features.3.note"'), feats.includes('Toughened')], [true, true]);
  c.set('campaign.vmc', false);
  check('rule off again: the feat is back, the feature gone', [featNames(c.data).includes('Power Attack'), fort()], [true, base]);
}

console.log('\noccupations: picked skills are class skills');
{
  const { occupationOf, occupationOffers, occupationFeatInPlay } = await import('../app/js/model/campaign.js');
  const { chooseOccupation, occupationBlocks, OWN_OCCUPATION } = await import('../app/js/occupations.js');
  const { normalizeBlock } = await import('../app/js/extensions.js');
  const { renderSkillsPanel } = await import('../app/js/ui/panels/skills.js');
  const { renderFeaturesPanel } = await import('../app/js/ui/panels/feats.js');
  const { featNames } = await import('../app/js/model/feats.js');
  const c = new Character(blankDocument({ name: 'Occupation', level: 4 }));
  const skill = (name) => c.data.skills.find((s) => s.name === name);
  const key = (s) => `${s.name}|${s.spec || ''}`;
  const at = (name) => c.data.skills.indexOf(skill(name));
  c.setItem('skills', at('Swim'), 'rankSources.bought', 1);
  c.setItem('skills', at('Climb'), 'rankSources.bought', 1);
  c.setItem('skills', at('Climb'), 'classSkill', true);
  c.setItem('skills', at('Stealth'), 'rankSources.bought', 1);
  const totals = () => ['Swim', 'Climb', 'Stealth'].map((n) => skill(n).bonus);
  const plain = totals();
  const sailor = normalizeBlock({
    kind: 'occupation', name: 'Sailor', picks: 2, skills: ['Climb', 'Knowledge (the planes)', 'Profession (sailor)', 'Swim'],
    feats: ['Dodge', 'Athletic'], money: '3d4 x 10 gp',
  });
  check('a block keeps what it offers', [sailor.picks, sailor.skills.length, sailor.feats, sailor.money], [2, 4, ['Dodge', 'Athletic'], '3d4 x 10 gp']);
  check('packs list their occupations by name', occupationBlocks([sailor, { kind: 'note', name: 'x' }]).map((b) => b.name), ['Sailor']);
  check('an offer reaches its rows', [
    occupationOffers('Knowledge (the planes)', { name: 'Kn. (planes)' }), occupationOffers('Knowledge (any)', { name: 'Kn. (arcana)' }),
    occupationOffers('Profession (sailor)', { name: 'Profession', spec: '' }), occupationOffers('Profession (sailor)', { name: 'Profession', spec: 'Cook' }),
    occupationOffers('Profession', { name: 'Profession', spec: 'Cook' }), occupationOffers('Climb', { name: 'Swim' }),
  ], [true, true, true, false, true, false]);

  chooseOccupation(c, sailor);
  c.set('occupation.skills.0', key(skill('Swim')));
  c.set('occupation.skills.1', key(skill('Climb')));
  check('rule off: an occupation on the sheet does nothing', [occupationOf(c.data), totals(), skill('Swim').occupationSkill], [null, plain, undefined]);

  c.set('campaign.occupations', true);
  check('a picked skill is a class skill', [skill('Swim').occupationSkill, skill('Swim').bonus - plain[0]], [true, 3]);
  check('one already a class skill gets +1 competence', [skill('Climb').occupationBonus, skill('Climb').bonus - plain[1]], [1, 1]);
  check('the tick is still the player\'s', [skill('Swim').classSkill, skill('Climb').classSkill], [false, true]);
  c.set('occupation.skills.1', key(skill('Stealth')));
  check('a skill the occupation does not offer gives nothing', [skill('Stealth').occupationSkill, skill('Stealth').bonus], [undefined, plain[2]]);
  c.set('occupation.skills.2', key(skill('Climb')));
  check('a pick past the count gives nothing', [...occupationOf(c.data).skills], [key(skill('Swim'))]);
  c.set('occupation.skills.1', key(skill('Climb')));

  c.set('grantedFeats.occupation', { name: 'Dodge', note: '' });
  check('its feat counts', [occupationFeatInPlay(c.data), featNames(c.data).includes('Dodge')], [true, true]);
  const skillsHtml = renderSkillsPanel(c, { showAllSkills: true });
  check('the panel shows the occupation, its offers and the marks',
    [skillsHtml.includes('data-set="occupation.skills.1"'), skillsHtml.includes('Pick 2 of: Climb'), skillsHtml.includes('occ +1'), skillsHtml.includes('Starting money: 3d4')],
    [true, true, true, true]);
  check('Granted feats names the choices', renderFeaturesPanel(c, { openText: new Set() }).includes('Sailor: Dodge or Athletic'), true);
  const again = reopen(c);
  check('nothing drifts on reopen', numbers(again), numbers(c));

  chooseOccupation(c, OWN_OCCUPATION);
  c.set('occupation.name', 'Ratcatcher');
  c.set('occupation.picks', 1);
  c.set('occupation.skills.0', key(skill('Stealth')));
  check('an own occupation offers any skill', [...occupationOf(c.data).skills], [key(skill('Stealth'))]);
  check('and may have a feat', occupationFeatInPlay(c.data), true);
  chooseOccupation(c, normalizeBlock({ kind: 'occupation', name: 'Miner', picks: 2, skills: ['Climb'] }));
  check('one from a pack with no feat has no feat row', [occupationFeatInPlay(c.data), featNames(c.data).includes('Dodge')], [false, false]);

  c.set('campaign.occupations', false);
  check('rule off again: the totals are back, the picks kept', [totals(), c.data.occupation.name, skill('Climb').occupationSkill], [plain, 'Miner', undefined]);
}

console.log('\na new character opens on its rules first');
{
  const { campaignPanel } = await import('../app/js/ui/panels/campaign.js');
  const doc = blankDocument({ name: 'First', level: 1 });
  doc.uiPrefs = { ...(doc.uiPrefs || {}), rulesFirst: true };
  const c = new Character(doc);
  const h = campaignPanel(c, {});
  check('the note, the lowest level to set, the way on',
    [h.includes('class="rulesfirst"'), /camprow[^"]*required[\s\S]*Lowest level/.test(h), h.includes('data-action="rules-first-done"')], [true, true, true]);
  c.set('uiPrefs.rulesFirst', undefined);
  check('and gone once continued', campaignPanel(c, {}).includes('rulesfirst'), false);
  check('the flag is not saved once continued', 'rulesFirst' in JSON.parse(JSON.stringify(c.toJSON())).uiPrefs, false);
}

console.log('\ntraits and drawbacks by the campaign\'s count');
{
  const c = new Character(blankDocument({ id: 'zz-traits', name: 'Traits', level: 10 }));
  const shape = () => traitPlan(c.data).map((s) => `${s.key}${s.standard ? '*' : ''}${s.requires ? `<${s.requires}` : ''}${s.closed ? '!' : ''}${s.spare ? '~' : ''}`).join(' ');
  check('the table\'s: three traits, a drawback each for two more',
    shape(), 'trait1* trait2* trait3* drawback1 trait4<drawback1 drawback2 trait5<drawback2 majorDrawback');
  c.set('campaign.traits', 2);
  c.set('campaign.drawbackTraits', 1);
  check('two traits and one drawback for a third',
    shape(), 'trait1* trait2* drawback1 trait3<drawback1 drawback2~ trait4! trait5! majorDrawback');
  check('both count as changes', campaignChanges(c.data).sort(), ['drawbackTraits', 'traits']);
  c.set('campaign.traits', 9);
  check('no more traits than the sheet has slots', [campaignRules(c.data).traits, shape()],
    [5, 'trait1* trait2* trait3* trait4* trait5* drawback1~ drawback2~ majorDrawback']);
  c.set('campaign.traits', 0);
  c.set('campaign.drawbackTraits', 0);
  check('none at all', shape(), 'drawback1~ drawback2~ trait1! trait2! trait3! trait4! trait5! majorDrawback');
  c.set('campaign.traits', null);
  c.set('campaign.drawbackTraits', null);
  check('blank is the table\'s again', campaignChanges(c.data), []);
}

console.log('\na lowest mythic tier by level');
{
  const c = new Character(blankDocument({ id: 'zz-floor', name: 'Floor', level: 10 }));
  c.set('campaign.mythicTier', 'trials');
  check('trials alone: no trials, no tier', [c.data.identity.mythicTier, mythicTierFloor(c.data)], [0, 0]);
  c.set('campaign.mythicFloorLevels', 3);
  check('a tier for every three levels', [c.data.identity.mythicTier, mythicTierFloor(c.data)], [3, 3]);
  const p = trialProgress(c.data);
  check('the next tier still takes its trials', [p.tier, p.next, p.ready], [3, 4, false]);
  c.set('campaign.mythicTrialRate', 1);
  c.set('mythic.trials', 4);
  check('and Tier up goes on from the lowest tier', [trialProgress(c.data).ready, tierUp(c), c.data.identity.mythicTier], [true, true, 4]);
  c.set('identity.level', 15);
  check('the lowest tier rises with the level', c.data.identity.mythicTier, 5);
  c.set('identity.level', 18);
  check('and again', c.data.identity.mythicTier, 6);
  c.set('campaign.maxTier', 4);
  check('never above the highest tier', c.data.identity.mythicTier, 4);
  c.set('campaign.maxTier', null);
  c.set('campaign.mythicTier', 'awarded');
  check('the GM\'s award has the same lowest tier', c.data.identity.mythicTier, 6);
  c.set('mythic.tierOverride', 8);
  check('and a higher award stands', c.data.identity.mythicTier, 8);
  c.set('mythic.tierOverride', null);
  c.set('campaign.mythicTier', 'level');
  check('a ladder of levels has none', mythicTierFloor(c.data), 0);
  c.set('campaign.mythicTier', 'trials');
  c.set('campaign.mythic', false);
  check('nor has a campaign without mythic', [mythicTierFloor(c.data), c.data.identity.mythicTier], [0, 0]);
}

console.log('emptying the Tier box under trials keeps the tier');
{
  const c = new Character(blankDocument({ id: 'zz-trialbox', name: 'Trials', level: 10 }));
  c.set('campaign.mythic', true);
  c.set('campaign.mythicTier', 'trials');
  c.set('campaign.mythicTrialRate', 1);
  c.set('mythic.trials', 6);
  c.set('mythic.trialTier', 2);
  check('six trials at one a tier, taken to tier 2', [c.data.identity.mythicTier, c.data.mythic.trialTier], [2, 2]);
  c.set('mythic.trialTier', null);
  check('emptied, the box keeps the tier it had', [c.data.identity.mythicTier, c.data.mythic.trialTier], [2, 2]);
  c.set('mythic.trialTier', '');
  check('however it is emptied', c.data.mythic.trialTier, 2);
  c.set('mythic.trialTier', 4);
  check('a number still changes it', c.data.identity.mythicTier, 4);
  tierUp(c);
  check('and Tier up carries on from there', c.data.identity.mythicTier, 5);
}

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
