/** Tests the live model against the converted characters.
 *
 *  The suite comes in two halves. The first sweeps whatever roster is in use
 *  (see tests/fixtures.mjs) and asks only what is true of any character: that
 *  every derived stat matches the sheet it was imported from, and that the
 *  skill totals reproduce it. Those run everywhere, against the public fixture
 *  in a fresh clone.
 *
 *  The second half is the bulk of the file, and it names characters: the
 *  numbers it checks were read off five particular workbooks, so it needs the
 *  private fixtures. Without them it reports what the sweeps found and exits 0.
 *
 *  Run: node tests/model.test.mjs */
import { readFileSync, existsSync } from 'node:fs';
import {
  loadCharacter, fixtureIds, missingCharacters, missingNote, CHARACTERS_DIR,
} from './fixtures.mjs';
import {
  Character, MYTHIC_POWER_FORMULA, SCHEMA_VERSION, DEFAULT_TAB_ORDER, inspectDocument, abilityCollapse, LOG_MAX,
  setManeuverCatalogue, disciplineEntries, describeSource, maneuverDetails, maneuverIsWritten, stackingNote,
  maneuverOwn, blankWeapon, blankClassRow,
  setVancianTables, castingTableNames, castingTable, closestName,
  setPsionicTables, psionicTables, psionicCurve, psionicPoints, psionicClassTotal,
  setCardcastingTables, deckManipulation, deckManipulationCatalogue,
  setCookingTables, cookingDish, emptyDish,
  setAltTrainingTables,
  techniqueStats, emptyTechnique, normalizeTechnique, TECHNIQUE_SLOTS,
  wealthView, emptyWealth, isoDay, MATERIAL_CASTING_PER_LEVEL,
  parseProficiencyText, normalizeProficiencies, weaponProficient, speedForwardKey,
  gearColumnCount, gearColumnInUse, importAnimalCompanion, systemTabWidth, columnLetter,
  rowLabel, UNDO_DEPTH, VEIL_TRADITIONS, setSphereCatalogue, skillForwardKey, refreshKind,
  sphereCatalogue, trackSphereNames, altTrainingPrereq, setVeilCatalogue, veilCatalogue, veilsAvailable, maneuverCatalogue,
  hasManipulation, setFeatCatalogue, featCatalogue, sphereTalent, plannedLevels, evaluateAmount, appendDiceText, appendListText, CARD_STAT_FIELDS, stepCastingTime, deckOrder, remoteAllowed, remotePlayArg } from '../app/js/model.js';
import {
  MENTAL_PROWESS_LEVELS, PHYSICAL_PROWESS_LEVELS, ARRAY_SLOTS, ARRAY_LEVELS,
  FORWARD_LATE, FORWARD_STATS,
  arraySourceLevel, arrayFollowers,
  parseLevelRule, levelRuleLevels, levelRuleGrants, summariseLevels, trackCount, isBasePick,
  trackSpheres, normalizeTalentTracks, TRACK_SPHERE_SIDES, COMBAT_SPHERES, MAGIC_SPHERES,
  cleanSkillVariant, skillVariantKind, skillLabel, PERFORM_CATEGORIES, performCategory,
  MYTHIC_TIERS, MYTHIC_STAT_TIERS, MYTHIC_TIER_LEVEL, mythicTierGrant,
  ATTACK_MODES, ATTACK_MODE_KEY, attackModeTotal, attackModeAbility,
  WEAPON_ATTACK_TYPES,
  KHESHIG_VEILS, wikiUrl, mergeLayout,
  CONDITIONS, SHEET_CONDITIONS, conditionInfo, conditionCount, skillConditionDelta, fmt, abilityMod, armorParts, statMod, statKeys, critMultOf, threatText, readCrit, weaponMoves,
  AC_BONUS_TYPES, SAVE_BONUS_TYPES, SHEET_ALIASES, ABILITIES,
  MONK_UNARMED_LADDER, UNARMED_NATIVE_THRESHOLD, ladderDice, stepDice, raiseDice, unarmedDice,
  gestaltSaveBase,
} from '../app/js/rules.js';
import { zoneAt, barLayout, normalizeStyle, squareLayout } from '../app/js/tracker-style.js';
import { mergeTables, registerTables } from '../app/js/extensions.js';
import { blankDocument } from '../app/js/convert.js';
import { tempEnhancementNote } from '../app/js/rules.js';
import { importConjuredCompanion } from '../app/js/model/subsystems/companions.js';
import { companionTabNumber } from '../app/js/companions.js';
import { featNames } from '../app/js/model/feats.js';
import { possessedSpheres } from '../app/js/model/spheres.js';
import { emptyMonster } from '../app/js/monster/block.js';
import { subsystems } from '../app/js/model/subsystems/registry.js';
import { GAME_SYSTEMS } from '../app/js/rules.js';
import { countChanges } from '../app/js/history.js';
import { isComputedPath } from '../app/js/model/computed-paths.js';
import { importCrafting } from '../app/js/model/subsystems/crafting.js';
import { importVancian } from '../app/js/model/subsystems/vancian.js';
import { importPsionics } from '../app/js/model/subsystems/psionics.js';
import { advanceTurn, sessionState, useSessionAction } from '../app/js/model/session.js';
import {
  CONJURED_TABLE, COMPANION_KINDS, companionBreakdown, companionScopeName, defaultCompanion, normalizeCompanion,
  splitAbilities, setCompanionAbilityText, companionAbilityText, abilityTextKey, companionById, companionEntries,
  companionNameTest, levelSourceOf, levelSourceLabel, COMPANION_LEVEL_SOURCES, CONJURED_LEVEL_SOURCES, naturalAttack,
  setCompanionArchetypes, companionArchetype, companionArchetypeNames, addedAbilitiesOf,
} from '../app/js/companions.js';
import { namedTextFrom, companionArchetypesFrom } from '../app/js/extensions.js';
import { parseDiceExpr as readDice, stepDamageDice, stepDiceMap } from '../app/js/rules.js';
import { enhancementCapNote, resolveAbility } from '../app/js/rules.js';
import {
  GUILE_SPHERES, expertiseTalents, guilePackages, guileRanges, guileSkillHint,
  leveragePool, carryTiers, reducedSpeed,
} from '../app/js/rules.js';
import { concentrationRollSpec, rollSpec, skillRollSpec } from '../app/js/roll20.js';
import { NameIndex, evaluateFormula, resolvePath } from '../app/js/formula.js';
import { positionedRows } from '../app/js/model/templates.js';
import { blankGuileClass, guileTally } from '../app/js/model/subsystems/guile.js';
import { veilTraditionClasses } from '../app/js/model/subsystems/akashic.js';
import { BREAKDOWNS } from '../app/js/model/breakdown.js';
import { breakdownHtml, forwardedPopHtml, placeAt } from '../app/js/ui/breakdown-popover.js';
import { movedInline, working, workingTitle } from '../app/js/ui/rows.js';
import * as combatPanels from '../app/js/ui/panels/combat.js';
import * as trainingPanels from '../app/js/ui/panels/training.js';
import * as classSelectUi from '../app/js/ui/class-select.js';
import * as guilePanels from '../app/js/ui/panels/guile.js';
import * as overviewPanels from '../app/js/ui/panels/overview.js';
import * as subsystemPanels from '../app/js/ui/panels/subsystems.js';
import * as trackerPanels from '../app/js/ui/panels/trackers.js';
import * as sessionPanels from '../app/js/ui/panels/session.js';
import { formulaLookup, formulaDrawerResults } from '../app/js/ui/formula-drawer.js';
import * as gearPanels from '../app/js/ui/panels/gear.js';
import { talentPopHtml } from '../app/js/ui/talents.js';

let pass = 0;
let fail = 0;
const check = (label, actual, expected) => {
  if (JSON.stringify(actual) === JSON.stringify(expected)) pass++;
  else {
    fail++;
    console.log(`  FAIL ${label}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }
};

// The shared tables -- the discipline catalogue, the casting and manifesting
// tables, the deck manipulations, the iron chef's ingredients -- are what a
// character's disciplines, slots, pools and dishes are read from, so they are
// registered before any character is constructed, exactly as the app does on
/*
 * load: every extension pack this checkout has, merged, through the same
 * registrars the page uses.
 *
 * The test packs (the Wizard casting table and the power-point curves), then
 * `private/extensions/`, the git-ignored folder the app also reads. The app
 * ships no packs. A fresh clone has only the test packs, so the handful of
 * checks that read a technique's ladder stand down there, the same way the
 * ones naming a real character do.
 */
const packFolder = (dir) => {
  if (!existsSync(`${dir}/index.json`)) return [];
  return JSON.parse(readFileSync(`${dir}/index.json`, 'utf8'))
    .extensions.map((e) => JSON.parse(readFileSync(`${dir}/${e.file}`, 'utf8')));
};
const packs = [...packFolder('tests/fixtures/public/packs'), ...packFolder('private/extensions')];
/** Whether this checkout has the techniques to read a ladder off. */
const hasAltTraining = packs.some((p) => (p?.provides?.altTraining?.techniques || []).length);
const merged = mergeTables(packs);
registerTables(merged, {
  setManeuverCatalogue, setVancianTables, setPsionicTables, setCardcastingTables, setCookingTables,
  setAltTrainingTables,
});
const catalogue = merged.maneuvers;
const castingTables = merged.vancian;
const psionicTableDoc = merged.psionics;

const load = loadCharacter;
// Every character in the fixture roster, so one added to it is tested without
// anyone having to remember to list it here too.
const IDS = fixtureIds();
// The five real characters this suite is mostly written against. They are not
// in the repository, so a fresh clone gets the public fixture instead and the
// checks that name a character stand down -- see the gate below.
const REAL = ['angou', 'bryva', 'narockro', 'nico', 'saburo'];

console.log('import fidelity -- every derived stat must match the source sheet');
for (const id of IDS) {
  const raw = load(id);
  const c = new Character(raw);
  const d = c.data;
  check(`${id} AC`, d.defenses.ac, raw.defenses.ac);
  check(`${id} touch`, d.defenses.touch, raw.defenses.touch);
  check(`${id} flat-footed`, d.defenses.flatFooted, raw.defenses.flatFooted);
  check(`${id} CMD`, d.defenses.cmd, raw.defenses.cmd);
  check(`${id} fortitude`, d.saves.fortitude.total, raw.saves.fortitude.total);
  check(`${id} reflex`, d.saves.reflex.total, raw.saves.reflex.total);
  check(`${id} will`, d.saves.will.total, raw.saves.will.total);
  check(`${id} melee`, d.attack.totalMelee, raw.attack.totalMelee);
  check(`${id} ranged`, d.attack.totalRanged, raw.attack.totalRanged);
  check(`${id} cmb`, d.attack.totalCmb, raw.attack.totalCmb);
  check(`${id} initiative`, d.hp.initiative, raw.hp.initiative);
  check(`${id} no diff on load`, c.diffFromSource(), []);
}

console.log('skill totals reproduce the sheet');
for (const id of IDS) {
  const raw = load(id);
  const c = new Character(raw);
  const mismatched = c.data.skills
    .filter((s, i) => s.bonus !== raw.skills[i].bonus)
    .map((s) => s.name);
  check(`${id} all ${raw.skills.length} skills match`, mismatched, []);
}

console.log('every typed column publishes itself under its own name');
for (const id of IDS) {
  const c = new Character(load(id));
  const s = c.scope();
  const names = c.scopeNames();

  // The names are generated from the bonus tables rather than listed here, so
  // this asks the thing that would actually break: that adding a column to
  // AC_BONUS_TYPES adds a name, and that the name reads the resolved cell.
  const wrongAc = AC_BONUS_TYPES
    .filter(([key]) => s.ac[key] !== (Number(c.data.defenses.acBonusesResolved?.[key]) || 0));
  check(`${id} all ${AC_BONUS_TYPES.length} AC columns read their cell`, wrongAc.map(([k]) => k), []);
  const wrongSaves = [];
  for (const save of ['fortitude', 'reflex', 'will']) {
    const resolved = c.data.saves[save].bonusesResolved;
    for (const [key] of SAVE_BONUS_TYPES) {
      if (s.saves[save][key] !== (Number(resolved?.[key]) || 0)) wrongSaves.push(`${save}.${key}`);
    }
  }
  check(`${id} all ${SAVE_BONUS_TYPES.length * 3} save columns read their cell`, wrongSaves, []);

  // A total that grew parts is still a name, and still the same number.
  const missingNames = ['saves.will', 'saves.will.luck', 'saves.fortitude.base', 'ac', 'ac.total',
    'ac.armor', 'ac.shield', 'ac.ability', 'ac.dodge'].filter((n) => !names.includes(n));
  check(`${id} the new names are all published`, missingNames, []);
  check(`${id} saves.will still reads the total`, evaluateFormula('saves.will', s), c.data.saves.will.total);
  check(`${id} ac still reads the total`, evaluateFormula('ac', s), c.data.defenses.ac);

  // Armour and shield, split the way the equipment rows are: only what is
  // ticked active counts, and the two together are what AC was already using.
  const worn = armorParts(c.data);
  const pieceAc = (p) => (Number(p.acBonus) || 0) + (Number(p.enhancement) || 0);
  const armorAc = c.data.equipment?.armor?.active ? pieceAc(c.data.equipment.armor) : 0;
  const shieldAc = (c.data.equipment?.shields || [])
    .filter((sh) => sh.active).reduce((t, sh) => t + pieceAc(sh), 0);
  check(`${id} ac.armor is the armour worn`, evaluateFormula('ac.armor', s), armorAc);
  check(`${id} ac.shield is the shields carried`, evaluateFormula('ac.shield', s), shieldAc);
  check(`${id} the two still come to the AC bonus`, worn.armor + worn.shield, worn.ac);

  // One name per shield row, numbered from one the way the rows are
  // labelled, and adding up to the total. A row nobody is holding reads 0
  // rather than the bonus it would give if they were.
  const rows = c.data.equipment?.shields || [];
  const numbered = rows.map((_, i) => s.ac[`shield${i + 1}`]);
  check(`${id} every shield row has a name`, numbered.filter((v) => v === undefined).length, 0);
  check(`${id} no name for a row that is not there`, s.ac[`shield${rows.length + 1}`], undefined);
  check(`${id} the rows add up to ac.shield`, numbered.reduce((t, n) => t + n, 0), evaluateFormula('ac.shield', s));
  check(`${id} a row that is not held contributes nothing`,
    rows.map((sh) => (sh.active ? pieceAc(sh) : 0)), numbered);
  check(`${id} ACBonusShield<n> names the same row`,
    rows.map((_, i) => resolvePath(s, `ACBonusShield${i + 1}`)), numbered);
  check(`${id} ac.ability is capped by the armour`, s.ac.ability,
    Math.min(worn.maxDex, statMod(c.data, c.data.defenses.acStat1, c.data.defenses.acStat2)));
}

console.log('the workbook’s own names still read, and read the same number');
for (const id of IDS) {
  const c = new Character(load(id));
  const s = c.scope();
  const names = new Set(c.scopeNames());

  // An alias is worth having only if it is the same number as the thing it
  // stands for. Where the path does not exist on this character the alias
  // must not exist either -- a name reading 0 because it points at nothing is
  // exactly the silent wrongness this is meant to avoid.
  const wrong = [];
  for (const [alias, path] of Object.entries(SHEET_ALIASES)) {
    const target = resolvePath(s, path);
    const via = resolvePath(s, alias);
    if (target === undefined) { if (via !== undefined) wrong.push(`${alias} (points at nothing)`); continue; }
    if (via !== target) wrong.push(`${alias}: ${via} vs ${path} = ${target}`);
    if (!names.has(alias)) wrong.push(`${alias} (not published)`);
  }
  check(`${id} all ${Object.keys(SHEET_ALIASES).length} sheet aliases agree`, wrong, []);

  // Case is not part of a name, here or in the list that judges one.
  const known = new NameIndex(c.scopeNames());
  const shouted = ['LEVEL', 'Ac.Total', 'SAVES.WILL', 'strmod', 'FORT'];
  check(`${id} case-blind lookup`, shouted.map((n) => resolvePath(s, n)),
    ['level', 'ac.total', 'saves.will', 'StrMod', 'Fort'].map((n) => resolvePath(s, n)));
  check(`${id} case-blind validation`, shouted.filter((n) => !known.has(n)), []);

  // An alias means the same name when a bonus is sent to it, not only when
  // one is read from it.
  const targets = c.forwardTargets();
  check(`${id} {Fort += …} lands where {saves.fortitude += …} does`,
    targets.expand('Fort'), targets.expand('saves.fortitude'));
  check(`${id} and case does not change a destination`,
    targets.expand('SAVES.WILL'), targets.expand('saves.will'));
}

console.log('companions -- a filled Animal Companion tab is read, not left as a grid');
{
  // The workbook's Animal Companion tab with a companion on it. The layout is
  // the template's, addresses and all, and the numbers the sheet worked out
  // for itself are left where they were -- the level and HD, the BAB, the
  // saves, the AC line, the skill totals -- because none of them may be read
  // back. Only what a player types is.
  //
  // Cells go in by their column letter so the fixture reads like a worksheet.
  const row = (r, cells) => ({
    r,
    cells: Object.entries(cells).reduce((out, [col, v]) => {
      const i = col.charCodeAt(0) - 65;
      while (out.length < i) out.push(null);
      out[i] = v;
      return out;
    }, []),
  });
  const raw = blankDocument({ id: 'pete', name: 'Pete’s Owner', level: 13 });
  raw.extraTabs['Animal Companion'] = {
    hidden: false,
    rows: [
      row(1, { B: 'Name', C: 'Rustle', H: 'Spheres', I: false }),
      row(3, {
        B: 'Animal Companion', D: 'Master Class', E: 'Beastmaster', H: 'Saves', J: 'Ability',
        L: 'Familiar Skills', N: 'Skill Bonus', O: 'Class Skill', P: 'Ranks', Q: 'Race', R: 'Ability', T: 'Misc',
      }),
      row(4, { B: 'Class Level', C: 13, D: 'Master Lvl Penalty', E: 1, H: 'Fort', I: 9, J: 'Con', L: 'Acrobatics', N: 17, O: 3, P: 9, Q: 2, R: 'Dex' }),
      row(5, { B: 'HP', C: 76, D: 'Effective Level', E: 12, H: 'Ref', I: 9, J: 'Dex', L: 'Climb', N: 6, O: 3, R: 'Str' }),
      row(6, { B: 'Bonus HP', C: 4, D: 'Size', E: 'Large', H: 'Will', I: 3, J: 'Wis', L: 'Escape Artist', N: 3, O: 0, R: 'Dex' }),
      row(7, { B: 'HD', C: 9, D: 'Ability Score', E: 'Con', F: 9, H: 'Good Fort', I: 'Good Ref', J: 'Good Will', L: 'Fly', N: 3, O: 3, R: 'Dex' }),
      row(8, { B: 'Type', C: 'Dire wolf', D: 'Body Type', E: 'Quadruped (claws)', H: true, I: true, J: false, L: 'Intimidate', N: 1, O: 0, R: 'Cha' }),
      row(9, { B: 'Archetype', C: 'Charger', L: 'Perception', N: 6, O: 3, P: 3, R: 'Wis', T: 1 }),
      row(10, { B: 'BAB', C: 6, D: 'Ability', E: 'Str', H: 'Initiative', I: 'Bonus', J: 'Total', L: 'Stealth', N: 3, O: 3, R: 'Dex' }),
      row(11, { B: 'Attack Bonus', C: 4, D: 'Total Attack', E: 10, H: 'Dex', I: 2, J: 7, L: 'Survival', N: 1, O: 0, R: 'Wis' }),
      row(12, { B: 'Special Qualities', C: 'Scent, low-light vision', L: 'Swim', N: 6, O: 3, R: 'Str' }),
      row(13, { B: 'Trip on a bite', H: 'AC', J: 'Ability', M: 'Skill Ranks', N: 8, O: 'Total Ranks', P: 12 }),
      row(14, { H: 'AC', I: 17, J: 'Dex' }),
      row(15, { B: 'Scores', C: 'Base', D: 'Lvl up Bonuses', E: 'Total', F: 'Modifier', H: 'Touch', I: 13, J: 'Dex', L: 'Attacks', N: 'CMB', O: 10 }),
      row(16, { B: 'Str', C: 17, D: 3, E: 20, F: 5, H: 'Flat-Footed', I: 15, J: 'Dex', L: 'Type', M: 'Bite', N: 'Damage Type', P: 'Primary?', Q: 'Yes' }),
      row(17, { B: 'Dex', C: 15, D: 3, E: 18, F: 4, H: 'Bonus AC (All)', I: 'Bonus AC (Touch)', J: 'Natural & other FF', L: 'Qualities', M: 'Trip' }),
      row(18, { B: 'Con', C: 15, D: 0, E: 15, F: 2, H: 1, I: 2, J: 3, L: 'To-Hit Bonus', M: 10, N: 'Damage', O: '1d8', P: 'Crit', Q: '20/', R: 'x2' }),
      row(19, { B: 'Int', C: 2, D: 0, E: 2, F: -4, H: 'CMD', I: 'Other Bonus', J: 'Total CMD' }),
      row(20, { B: 'Wis', C: 12, D: 0, E: 12, F: 1, H: 'CMD', I: 1, J: 24, L: 'Type', M: 'Claw', N: 'Damage Type', P: 'Primary?', Q: 'No' }),
      row(21, { B: 'Cha', C: 6, D: 0, E: 6, F: -2, H: 'FF CMD', J: 19, L: 'Qualities' }),
      row(22, { L: 'To-Hit Bonus', M: 10, N: 'Damage', O: '1d4', P: 'Crit', Q: '19-20/', R: 'x2' }),
      row(23, { B: 'Ability Score Increase', E: 'Speed', H: 'Tricks', I: 'Bonus Tricks', J: 4 }),
      row(24, { B: 4, C: 'Str', E: 'Base', F: 50, H: 'Attack' }),
      row(25, { B: 9, C: 'Con', E: 'Fly', H: 'Come' }),
      row(26, { B: 14, C: 'Str', E: 'Burrow', H: 'Heel' }),
      row(27, { B: 20, C: 'Con', E: 'Swim', F: 20 }),
      row(29, { B: 'Class Level', C: 'Feat' }),
      row(30, { B: 1, C: 'Weapon Focus (bite)' }),
      row(31, { B: 2, C: 'Multiattack' }),
      row(32, { B: 5, C: 'Toughness' }),
      row(39, { B: 'Items', D: 'Can Grasp', E: 'No', F: 'Cost' }),
      row(40, { B: 'Belt (saddle)', C: 'Belt of giant strength', F: 4000 }),
      row(41, { B: 'Chest', H: 'Slotless Items', J: 'Cost' }),
      row(42, { B: 'Eyes', H: 'Cracked pale green ioun stone', J: 4000 }),
    ],
  };
  const gridRows = JSON.parse(JSON.stringify(raw.extraTabs['Animal Companion'].rows));
  const c = new Character(raw);
  const b = c.data.animalCompanion[0];
  check('the grid retires once it has been read',
    (c.data.sheetTabs || []).some((t) => t.name === 'Animal Companion'), false);
  check('name, creature, archetype, body type',
    [b.name, b.creature, b.archetype, b.bodyType], ['Rustle', 'Dire wolf', 'Charger', 'Quadruped (claws)']);
  check('where the level comes from', [b.levelSource, b.masterClass, b.masterLevelPenalty], ['class', 'Beastmaster', 1]);
  check('size, the hit-point ability, the attack ability', [b.size, b.hpAbility, b.attackAbility], ['Large', 'Con', 'Str']);
  check('bonus hit points', b.hp.bonus, 4);
  check('the base scores, not the totals beside them',
    ['str', 'dex', 'con', 'int', 'wis', 'cha'].map((a) => b.scores[a].base), [17, 15, 15, 2, 12, 6]);
  check('the increases chosen', b.abilityIncreases.map((x) => `${x.level}:${x.ability}`),
    ['4:Str', '9:Con', '14:Str', '20:Con']);
  check('the good saves ticked', b.goodSaves, { fort: true, ref: true, will: false });
  check('the typed AC, CMD and initiative bonuses',
    [b.ac.all, b.ac.touch, b.ac.ff, b.cmdOther, b.initBonus], [1, 2, 3, 1, 2]);
  check('the speeds, as movement rows', b.speeds.map((s) => [s.type, s.base, s.bonus]), [['Land', 50, 0], ['Swim', 20, 0]]);
  check('special qualities, both merged lines', b.specialQualities, 'Scent, low-light vision\nTrip on a bite');
  check('the tricks', b.tricks.map((t) => t.name), ['Attack', 'Come', 'Heel']);
  // The level is where the feat came from, so it lands in Source and leaves
  // the note empty for whatever the player wants to say about it.
  check('the feats, with the level each was taken at', b.feats.map((f) => `${f.name} @ ${f.source}`),
    ['Weapon Focus (bite) @ Level 1', 'Multiattack @ Level 2', 'Toughness @ Level 5']);
  check('and nothing left in their notes', b.feats.map((f) => f.notes), ['', '', '']);
  check('a trick has the same three fields, its source for the player to fill in',
    b.tricks.map((t) => `${t.source}|${t.name}|${t.notes}`), ['|Attack|', '|Come|', '|Heel|']);
  check('the attacks, three rows each', b.attacks.map((a) => [a.type, a.damage, a.crit, a.primary, a.qualities]),
    [['Bite', '1d8', '20/×2', true, 'Trip'], ['Claw', '1d4', '19-20/×2', false, '']]);
  check('the skills: ranks, the class tick and the racial and misc columns, never the total',
    b.skills.map((s) => `${s.name} ${s.ranks}${s.classSkill ? 'c' : '-'}${s.misc}`),
    ['Acrobatics 9c2', 'Climb 0c0', 'Escape Artist 0-0', 'Fly 0c0', 'Intimidate 0-0',
      'Perception 3c1', 'Stealth 0c0', 'Survival 0-0', 'Swim 0c0']);
  // Worn and doing nothing until told to: the two fields equipment grew when
  // a companion's stats became things a bonus could be aimed at.
  check('the item in its slot, and the slotless one', [b.items['Belt (saddle)'], b.slotless],
    [{ name: 'Belt of giant strength', cost: 4000, worn: true, effect: '' },
      [{ name: 'Cracked pale green ioun stone', cost: 4000, worn: true, effect: '' }]]);

  // The sheet's own cells said 9 HD, BAB +6, 4 bonus tricks and 8 ranks --
  // it looked the level-keyed table up by hit dice. Read again by level, at
  // 13 less the master-level penalty, the table says otherwise.
  c.set('animalCompanion.0.levelOverride', 13);
  const k = c.data.animalCompanion[0].calc;
  check('and every number is worked out again rather than read off the grid',
    [k.level, k.hd, k.bab, k.tableNatural, k.bonusTricks, k.ranksAllowed], [12, 10, 7, 8, 5, 10]);
  check('a natural attack still knows its damage type and role',
    c.data.animalCompanion[0].attacks.map((a) => `${a.damageType} ${a.toHit}`),
    [`B, P, and S ${k.totalAttack}`, `B and S ${k.totalAttack - 2}`]);
  // Auto follows the Bestiary's table, which the workbook's last rows had off by one.
  for (const type of ['Slam', 'Sting', 'Talons', 'Tail Slap']) {
    c.listAdd('animalCompanion.0.attacks', { type, damage: '', crit: '20/×2', primary: null, bonus: 0, dmgBonus: 0, qualities: '' });
  }
  const auto = () => c.data.animalCompanion[0].attacks.slice(2);
  check('slam, sting and talons are primary; a tail slap is secondary',
    auto().map((a) => `${a.type} ${a.damageType} ${a.primaryResolved ? 'primary' : 'secondary'}`),
    ['Slam B primary', 'Sting P primary', 'Talons S primary', 'Tail Slap B secondary']);
  // The role select stores 'primary' / 'secondary' / '' -- a word, not a boolean.
  const tail = c.data.animalCompanion[0].attacks.length - 1;
  const roleHit = (v) => { c.setItem('animalCompanion.0.attacks', tail, 'primary', v); return c.data.animalCompanion[0].attacks[tail].toHit; };
  check('a tail slap set to primary loses the penalty, set to secondary keeps it',
    [roleHit('primary'), roleHit('secondary'), roleHit('')].map((h) => h - k.totalAttack),
    [0, k.multiattack ? -2 : -5, k.multiattack ? -2 : -5]);

  // Ticking Spheres takes the level from the skill named beside the box.
  const spheres = JSON.parse(JSON.stringify(raw));
  delete spheres.animalCompanion;
  spheres.extraTabs['Animal Companion'].rows[0].cells[8] = true;
  spheres.extraTabs['Animal Companion'].rows[0].cells[9] = 'Ride';
  check('the Spheres box switches where the level is counted',
    new Character(spheres).data.animalCompanion[0].levelSource, 'ride');

  // What a document saved by the older import looks like: the grid kept as a
  // worksheet beside a block nothing was ever read into. Loading it now reads
  // the one into the other -- but a companion somebody has since typed is
  // never overwritten by the grid it came from.
  const stranded = JSON.parse(JSON.stringify(raw));
  stranded.animalCompanion = defaultCompanion('animalCompanion');
  stranded.sheetTabs = [{ name: 'Animal Companion', hidden: false, rows: stranded.extraTabs['Animal Companion'].rows }];
  const rescued = new Character(stranded);
  check('a companion stranded on the grid by an older import is recovered',
    [rescued.data.animalCompanion[0].name, (rescued.data.sheetTabs || []).length], ['Rustle', 0]);
  const typed = JSON.parse(JSON.stringify(stranded));
  typed.animalCompanion = { ...defaultCompanion('animalCompanion'), name: 'Someone else' };
  check('and one already typed in is left alone',
    new Character(typed).data.animalCompanion[0].name, 'Someone else');

  // The grid reaches the importer with no row numbers on it: `normalise`
  // drops them when it builds `sheetTabs`, and a document saved by an older
  // build never carried them at all. So the tab has to read the same either
  // way, and nothing may depend on a blank worksheet row still being there.
  const withRows = importAnimalCompanion({ rows: gridRows });
  const withoutRows = importAnimalCompanion({ rows: gridRows.map((r) => ({ cells: r.cells })) });
  check('row numbers on the grid change nothing -- they are gone before it is read',
    withoutRows, withRows);
  check('and it is the whole companion either way',
    [withoutRows.name, withoutRows.tricks.length, withoutRows.attacks.length, withoutRows.feats.length],
    ['Rustle', 3, 2, 3]);
}

console.log('companions -- a Conjuration Companion tab is read into the conjured block');
{
  // A Conjuration Companion tab laid out after the Eidolon worksheet, with a
  // companion on it. As with the Animal Companion tab, the numbers the sheet
  // worked out for itself are left where they were and only what a player
  // typed is read.
  const row = (r, cells) => ({
    r,
    cells: Object.entries(cells).reduce((out, [col, v]) => {
      const i = col.charCodeAt(0) - 65;
      while (out.length < i) out.push(null);
      out[i] = v;
      return out;
    }, []),
  });
  const rows = [
    row(1, { B: 'Name', C: 'Wisp' }),
    row(2, { I: 'Talents', L: 'Kind', O: 'Conjured Skills', Q: 'Skill Bonus', R: 'Class Skill', S: 'Ranks', T: 'Race', U: 'Base Ability', V: 'Requires Training' }),
    row(3, { B: 'Conjuration Companion', D: 'Master Class', I: 'Magical Companion', L: 'Form', O: 'Acrobatics', Q: 2, R: 0, S: 0, T: 0, U: 'Dex', V: 'No' }),
    row(4, { B: 'HP', C: 165, D: 'Size', E: 'Medium', F: 18, I: 'Improved Companion', L: 'Other', O: 'Appraise', Q: -2, R: 0, S: 0, U: 'Int', V: 'No' }),
    row(5, { B: 'HD', C: 14, D: 'Ability Score', E: 'Con', F: 'Bonus HP', G: 5, O: 'Climb', Q: 9, R: 3, S: 2, T: 0, U: 'Str', V: 'No' }),
    row(6, { B: 'Master Lvl Penalty', C: 0, D: 'Alignment', E: 'Neutral', O: 'Craft (Sphere)', P: 'Alchemy', Q: -1, R: 0, S: 1, U: 'Int', V: 'No' }),
    row(7, { B: 'Base Form', C: 'Biped', O: 'Fly', Q: 2, R: 3, S: 0, T: 1, U: 'Dex', V: 'No' }),
    row(8, { B: 'Level', C: 18, D: 'Level Override', E: 18 }),
    row(9, { B: 'BAB', C: 7, D: 'Ability', E: 'Str', F: 'Misc Attack', G: 1 }),
    row(10, { B: 'Attack Bonus', C: 4, D: 'Total Attack', E: 12 }),
    row(11, { B: 'Special Qualities', C: 'Darkvision 60 ft.' }),
    row(12, { B: 'Link to master' }),
    row(13, { B: 'Form', C: 'Speed 30 ft.; 2 slams 1d4' }),
    row(14, { B: 'Archetypes', C: 'Taken', D: 'Hit Dice' }),
    row(15, { B: 'Aquatic', C: false, D: 'Table HD', E: 14 }),
    row(16, { B: 'Beast', C: false, D: 'Own HD', E: 14 }),
    row(17, { B: 'Distinct Kin', C: true, D: 'Bonus HD', E: 0 }),
    row(18, { B: 'Familiar', C: false, D: 'Hit Die', E: 'd6' }),
    row(19, { B: 'Guileful Companion', C: false, D: 'Feat Slots', E: 8 }),
    row(20, { B: 'Mage', C: true, D: 'Bonus Feats', E: 1 }),
    row(21, { B: 'Martial Companion', C: false, D: 'Skill Points', E: 14, I: 'Form / Type', J: 1, K: 'Other', L: 1 }),
    row(22, { B: 'Mindless', C: false, D: 'Summon Cost', E: 1 }),
    row(23, { B: 'Puppet', C: false }),
    row(24, { B: 'Unwilling', C: false, I: 'HD', J: 'Feat' }),
    row(25, { B: 'Warrior', C: false, I: 1, J: 'Toughness' }),
    row(26, { I: 3, J: 'Multiattack' }),
    row(27, { I: 5 }),
    row(28, { B: 'Scores', C: 'Base', D: 'Misc Bonus', E: 'Lvl up Bonus', F: 'Total', G: 'Modifier', I: 7 }),
    row(29, { B: 'Str', D: 2, E: 2, F: 20, G: 5, I: 9 }),
    row(30, { B: 'Dex', C: 14, D: 0, E: 0, F: 14, G: 2, I: 11 }),
    row(31, { B: 'Con', D: 0, E: 0, F: 13, G: 1, I: 13 }),
    row(32, { B: 'Int', D: 0, E: 0, F: 7, G: -2, I: 15 }),
    row(33, { B: 'Wis', D: 0, E: 0, F: 10, G: 0, I: 17 }),
    row(34, { B: 'Cha', D: 4, E: 1, F: 16, G: 3, I: 19 }),
    row(35, { I: 21 }),
    row(36, { B: 'Defenses', D: 'Ability', E: 'Other Bonus AC', G: 'UnDodge', I: 23 }),
    row(37, { B: 'AC', C: 21, D: 'Dex', E: 'To AC (All)', F: 1, I: 25 }),
    row(38, { B: 'Touch', C: 15, D: 'Dex', E: 'To Touch', F: 2, G: false, I: 27 }),
    row(39, { B: 'Flat-Footed', C: 19, D: 'Dex', E: 'Natural & other FF', F: 3, I: 29 }),
    row(40, { B: 'DR', C: '5/cold iron', E: 'Natural Armor', F: 9, I: 'Bonus', J: 'Iron Will' }),
    row(41, { B: 'Resistances', C: 'fire 10', E: 'To Armor', F: 4, I: 'Bonus' }),
    row(42, { B: 'Immunities', C: 'sleep', E: 'To Natural Armor', F: 0 }),
    row(43, { I: 'CMD', J: 'Other Bonus', K: 'Total' }),
    row(44, { B: 'Speed', E: 'Saves', G: 'Ability', I: 'CMD', J: 2, K: 26 }),
    row(45, { B: 'Base', C: 30, E: 'Fort', F: 8, G: 'Con', I: 'FF CMD', K: 24 }),
    row(46, { B: 'Fly', C: '60 (good)', E: 'Ref', F: 6, G: 'Dex', I: 'Initiative', J: 3, K: 5 }),
    row(47, { E: 'Will', F: 10, G: 'Wis' }),
    row(48, { E: 'Good Fort', F: 'Good Ref', G: 'Good Will', I: 'Casting', J: 'Granted By', L: 'CL', M: 'SP' }),
    row(49, { E: true, F: false, G: true, I: 'Caster', J: 'Mage archetype', L: 10, M: 17, P: 'Skill Ranks', Q: 14, R: 'Total Skill Ranks', S: 3 }),
    row(50, { I: 'SP Left', J: 12, L: 'Ability', M: 'Cha' }),
    row(51, { B: 'Ability Score Increase', I: 'Tradition', J: 'Blood magic', O: 'Attacks', Q: 'CMB', R: 12, S: 'CMB Bonus', T: 1 }),
    row(52, { B: 4, C: 'Str', I: 'Drawback', J: 'Somatic Casting', O: 'Type', P: 'Slam', Q: 'Damage Type', R: 'B', S: 'Attack Type', T: 'Primary' }),
    row(53, { B: 8, C: 'Str', I: 'Drawback', O: 'Qualities', P: 'Grab' }),
    row(54, { B: 12, C: 'Cha', I: 'Boon', J: 'Easy Focus', O: 'To-Hit Bonus', P: 12, Q: 'Damage', R: '1d4+5', S: 'Crit', T: '20/', U: 'x2' }),
    row(55, { B: 16, I: 'Boon' }),
    row(56, { B: 20, O: 'Type', P: 'Bite', Q: 'Damage Type', R: 'B, P, and S', S: 'Attack Type', T: 'Secondary' }),
    row(57, { B: 24, O: 'Qualities' }),
    row(58, { B: 28, I: 'HD', J: 'Special', O: 'To-Hit Bonus', P: 10, Q: 'Damage', R: '1d6', S: 'Crit', T: '19-20/', U: 'x2' }),
    row(59, { I: 2, J: 'Evasion' }),
    row(60, { I: 5, J: 'Devotion' }),
  ];
  const raw = blankDocument({ id: 'wisp', name: 'Wisp’s Caster', level: 20 });
  raw.extraTabs['Conjuration Companion'] = { hidden: false, rows };
  const gridRows = JSON.parse(JSON.stringify(rows));
  const c = new Character(raw);
  const b = c.data.conjured[0];
  check('the grid retires once it has been read',
    (c.data.sheetTabs || []).some((t) => /Companion/.test(t.name)), false);
  check('name, form, alignment, size',
    [b.name, b.baseForm, b.alignment, b.size], ['Wisp', 'Biped', 'Neutral', 'Medium']);
  check('the level: the sphere’s caster level unless a class is named, with the override and penalty',
    [b.levelSource, b.masterClass, b.levelOverride, b.masterLevelPenalty], ['casterLevel', '', 18, 0]);
  check('the archetypes ticked', b.archetypes, { distinctKin: true, mage: true });
  check('the typed bonuses',
    [b.hp.bonus, b.hpAbility, b.attackAbility, b.attackBonus, b.bonusFeats, b.ac.all, b.ac.touch, b.ac.ff, b.cmdOther, b.cmbOther, b.initBonus],
    [5, 'Con', 'Str', 1, 1, 1, 2, 7, 2, 1, 3]);
  check('special qualities are both lines, and the Form line beneath them is not one',
    b.specialQualities, 'Darkvision 60 ft.\nLink to master');
  check('DR, resistances, immunities', [b.dr, b.resistances, b.immunities], ['5/cold iron', 'fire 10', 'sleep']);
  check('the good saves as ticked', b.goodSaves, { fort: true, ref: false, will: true });
  check('scores: a blank Base stays the form’s, a typed one pins it, Misc is the player’s',
    [b.scores.str.base, b.scores.str.misc, b.scores.dex.base, b.scores.cha.misc], [null, 2, 14, 4]);
  check('the ability increases by Hit Dice',
    b.abilityIncreases.map((x) => `${x.level}:${x.ability}`), ['4:Str', '8:Str', '12:Cha', '16:', '20:', '24:', '28:']);
  check('speeds: the base and a picked type',
    b.speeds.map((s) => [s.type, s.base]), [['Land', 30], ['Fly (good)', 60]]);
  check('talents in their two groups',
    b.talents.map((t) => [t.name, t.source, t.group || '']),
    [['Magical Companion', '(form)', ''], ['Improved Companion', '', 'other']]);
  check('feats by the die that grants them, then the bonus slots',
    b.feats.map((f) => [f.source, f.name]), [['1 HD', 'Toughness'], ['3 HD', 'Multiattack'], ['Bonus', 'Iron Will']]);
  check('skills: ranks, class-skill ticks, the racial column and a variant',
    b.skills.map((s) => [s.name, s.spec, s.ranks, s.classSkill, s.misc]),
    [['Acrobatics', '', 0, false, 0], ['Appraise', '', 0, false, 0], ['Climb', '', 2, true, 0],
      ['Craft (Sphere)', 'Alchemy', 1, false, 0], ['Fly', '', 0, true, 1]]);
  check('attacks: the type, its role, qualities, damage and crit',
    b.attacks.map((a) => [a.type, a.primary, a.qualities, a.damage, a.crit]),
    [['Slam', true, 'Grab', '1d4+5', '20/×2'], ['Bite', false, '', '1d6', '19-20/×2']]);
  check('the tradition with its drawbacks and boons',
    [b.tradition.name, b.tradition.drawbacks, b.tradition.boons], ['Blood magic', ['Somatic Casting'], ['Easy Focus']]);
  // And the sums are worked out afresh from what was read: the mage
  // archetype at the pinned 18th level is 14 d6 Hit Dice on a poor BAB,
  // casting at three quarters of its dice.
  const k = b.calc;
  check('the block is in use and its numbers come from the tables',
    [k.level, k.hd, k.hitDie, k.bab, k.casting?.cl, k.featSlots], [18, 14, 6, 7, 10, 8]);

  // A second of a kind comes from a numbered tab, and the number is its place
  // in the list -- for the animal companion as much as the conjured one.
  check('tab numbers', [
    companionTabNumber('conjured', 'Conjuration Companion'), companionTabNumber('conjured', 'Conjuration Companion 2'),
    companionTabNumber('conjured', 'Conjured Companion'), companionTabNumber('animalCompanion', 'Animal Companion 3'),
    companionTabNumber('animalCompanion', 'Animal Companions'), companionTabNumber('eidolon', 'Eidolon'),
  ], [1, 2, 1, 3, 0, 1]);
  const several = JSON.parse(JSON.stringify(raw));
  several.extraTabs['Conjuration Companion 2'] = { hidden: false, rows: [row(1, { B: 'Name', C: 'Second' }), row(7, { B: 'Base Form', C: 'Orb' })] };
  several.extraTabs['Animal Companion 2'] = {
    hidden: false,
    rows: [row(1, { B: 'Name', C: 'Rex' }), row(3, { B: 'Animal Companion', D: 'Master Class', E: 'Druid' })],
  };
  const two = new Character(several);
  check('a numbered tab is the second block of its kind, under the id a formula reads it by',
    [two.data.conjured.map((x) => [x.id, x.name, x.baseForm]), two.data.animalCompanion.map((x) => [x.id, x.name])],
    [[['conjured', 'Wisp', 'Biped'], ['conjured2', 'Second', 'Orb']], [['animalCompanion', ''], ['animalCompanion2', 'Rex']]]);
  check('and every one of those grids retires', (two.data.sheetTabs || []).length, 0);

  // The app's own name for the tab reads the same as the sphere's.
  const alias = JSON.parse(JSON.stringify(raw));
  alias.extraTabs = { 'Conjured Companion': raw.extraTabs['Conjuration Companion'] };
  check('the tab answers to either name', new Character(alias).data.conjured[0].name, 'Wisp');

  // A grid stranded beside an untouched block by an older build is read into
  // it; one somebody has since shaped is left alone.
  const stranded = JSON.parse(JSON.stringify(raw));
  stranded.conjured = defaultCompanion('conjured');
  stranded.sheetTabs = [{ name: 'Conjuration Companion', hidden: false, rows: gridRows }];
  check('a companion stranded on the grid is recovered',
    [new Character(stranded).data.conjured[0].name, (new Character(stranded).data.sheetTabs || []).length], ['Wisp', 0]);
  const typed = JSON.parse(JSON.stringify(stranded));
  typed.conjured = { ...defaultCompanion('conjured'), baseForm: 'Ooze' };
  check('and one already shaped is left alone', new Character(typed).data.conjured[0].baseForm, 'Ooze');

  // Row numbers are gone before the grid is read; the tab reads the same.
  const withRows = importConjuredCompanion({ rows: gridRows });
  const withoutRows = importConjuredCompanion({ rows: gridRows.map((r) => ({ cells: r.cells })) });
  check('row numbers on the grid change nothing', withoutRows, withRows);
}

console.log('a class’s own unarmed progression -- rungs, and the die chain they sit on');
{
  // The chain, walked and clamped. A step increase is one step of it.
  check('one step up', stepDice('1d6', 1), '1d8');
  check('two steps', stepDice('1d6', 2), '1d10');
  check('and down again', stepDice('2d6', -2), '1d8');
  // A size increase is not a fixed number of steps: it walks the damage chart
  // the way a weapon's does, one step from 1d6 or less and two above it. It
  // used to be two chain steps everywhere, which made a Medium 1d6 a Large
  // 1d10 where the monk's own table says 1d8.
  check('a size up from 1d6 is 1d8, the monk’s Large column',
    raiseDice('1d6', { sizeIncreases: 1 }), '1d8');
  check('from 1d8 it is two steps, 2d6', raiseDice('1d8', { sizeIncreases: 1 }), '2d6');
  check('2d8 goes to 3d8, as the monk’s Large column has it', raiseDice('2d8', { sizeIncreases: 1 }), '3d8');
  check('a size down from 1d6 is 1d4', raiseDice('1d6', { sizeIncreases: -1 }), '1d4');
  check('size first, then the steps raise that die',
    raiseDice('1d6', { sizeIncreases: 1, stepIncreases: 1 }), '1d10');
  check('no increases leaves the die alone', raiseDice('1d6'), '1d6');
  check('a die the chain never lists is still refused', raiseDice('1d5', { sizeIncreases: 1 }), null);
  check('the practitioner table: 4 talents and one size is 1d8, not 1d10',
    unarmedDice(4, { sizeIncreases: 1 }), '1d8');
  check('clamped at the top', stepDice('16d6', 3), '16d6');
  check('clamped at the bottom, which is a flat 1', [stepDice('1d2', -5), stepDice('1', 1)], ['1', '1d2']);
  check('a die the chain never lists says so rather than guessing', stepDice('1d5', 1), null);

  // The ladder: the highest rung at or below the level, and nothing below the
  // first rung -- a progression that has not started is not 1d2, it is absent.
  const L = MONK_UNARMED_LADDER;
  check('the first rung', ladderDice(L, 1), '1d6');
  check('between rungs, the one below', ladderDice(L, 7), '1d8');
  check('on a rung, that rung', ladderDice(L, 8), '1d10');
  check('past the last, the last', ladderDice(L, 40), '2d10');
  check('below the first, nothing at all', ladderDice(L, 0), null);
  check('an empty ladder is nothing too', ladderDice([], 20), null);
  // Rungs are typed by hand, so they are not required to arrive in order and
  // a rung with no dice in it yet is not a rung.
  check('out of order reads the same', ladderDice([{ from: 8, dice: '1d10' }, { from: 1, dice: '1d6' }], 9), '1d10');
  check('a half-typed rung is skipped', ladderDice([{ from: 1, dice: '1d6' }, { from: 4, dice: '  ' }], 20), '1d6');
  check('a later rung wins a tie, so correcting one by typing under it works',
    ladderDice([{ from: 4, dice: '1d8' }, { from: 4, dice: '2d6' }], 4), '2d6');

  // The monk's own table is why a ladder exists rather than a step count:
  // 2d8 -> 2d10 is one rung but two chain steps, so no "+N steps" reproduces it.
  check('the ladder is not walkable as steps', stepDice('2d8', 1), '3d6');
  check('the threshold the classes print', UNARMED_NATIVE_THRESHOLD, 3);
  // The practitioner table is untouched by any of this.
  check('19 talents and five size increases is still Angou’s 12d8',
    unarmedDice(19, { sizeIncreases: 5 }), '12d8');
}

/* ------------------------------------------------------------------ *
 * Everything above sweeps the roster, whichever roster that is; everything
 * below names a character and checks a number read off that character's own
 * workbook -- Angou's 83 spell points, Bryva's Max Dex 3 breastplate, the
 * Samurai levels Saburo drops. Those numbers are the test, so they cannot be
 * asked of an invented character: without the real five the suite reports what
 * it managed and stops here rather than failing 2,000 checks about a character
 * it does not have.
 * ------------------------------------------------------------------ */
/*
 * The bar a character opens on, built rather than read off a roster.
 *
 * This sits above the guard on purpose. The seeding is written against
 * `systemTabsInUse`, the private five are the only characters that carry any
 * of those systems, and CI has none of them -- so tested down there it would
 * be tested nowhere that runs on every push. A blank sheet with one tradition,
 * one project and one class tag exercises all three answers it depends on.
 */
console.log('\nthe build bar is seeded from what the character uses');
{
  const c = new Character(blankDocument({ name: 'Seedy' }));
  check('a blank sheet opens on the standard nine and nothing else',
    c.tabOrder(), DEFAULT_TAB_ORDER);
  // The receptacles every workbook prints must not read as veilweaving, or
  // each of these bars would carry an Akashic tab nobody asked for.
  check('empty veil receptacles are not use', c.systemTabsInUse().akashic, false);

  c.set('training.magic.tradition.name', 'Fey Adept');
  c.listAdd('crafting.projects', { name: 'Cloak of Resistance', value: 1000 });
  c.listAdd('classes', {
    name: 'Warlord', hd: 10, bab: 1, goodFort: true, goodRef: true, goodWill: false,
    skillRanks: 4, archetypes: '', levelsOverride: null, systems: [],
  });
  c.toggleClassSystem(c.data.classes.length - 1, 'path-of-war');

  // `uiPrefs: {}` is a document that has never had its bar touched, which is
  // what an import is.
  const seeded = new Character({ ...c.toJSON(), uiPrefs: {} });
  check('the standard tabs still lead it', seeded.tabOrder().slice(0, DEFAULT_TAB_ORDER.length), DEFAULT_TAB_ORDER);
  check('a system in use is on it', seeded.tabOrder().includes('magic'), true);
  check('so is a crafting project', seeded.tabOrder().includes('crafting'), true);
  check('and a system only marked on a class', seeded.tabOrder().includes('maneuvers'), true);
  check('a system it does not use is not', seeded.tabOrder().includes('psionics'), false);

  // Hiding outranks the seeding, or a tab put away would return on every load.
  seeded.hideTab('maneuvers');
  const reopened = new Character(JSON.parse(JSON.stringify(seeded.toJSON())));
  check('a seeded tab that was hidden stays hidden', reopened.tabOrder().includes('maneuvers'), false);
  check('and the others are left alone', reopened.tabOrder().includes('magic'), true);
  reopened.resetTabOrder();
  check('reset brings it back', reopened.tabOrder().includes('maneuvers'), true);
}

console.log('\ntab colours -- a preference on the tab, not on the bar');
{
  const c = new Character(blankDocument({ name: 'Tinty' }));
  check('no colour to begin with', c.tabColor('skills'), null);
  c.setTabColor('skills', '#6EA8FE');
  check('set, and normalised to lower case', c.tabColor('skills'), '#6ea8fe');
  check('shorthand is expanded', new Character({
    ...blankDocument({ name: 'Tinty' }), uiPrefs: { tabColors: { skills: '#ABC' } },
  }).tabColor('skills'), '#aabbcc');
  c.setTabColor('lore', 'not a colour');
  check('an unreadable value colours nothing', c.tabColor('lore'), null);
  check('and is not stored', 'lore' in c.data.uiPrefs.tabColors, false);
  c.setTabColor('skills', '');
  check('blank clears it back to the theme', c.tabColor('skills'), null);

  // It rides in uiPrefs, so it exports with the character and is the same
  // colour on whichever bar the tab appears on.
  c.setTabColor('maneuvers', '#3fb8a5');
  const back = new Character(JSON.parse(JSON.stringify(c.toJSON())));
  check('survives a round trip through JSON', back.tabColor('maneuvers'), '#3fb8a5');
  back.setViewMode('session');
  check('the session bar sees the same colour', back.tabColor('maneuvers'), '#3fb8a5');
  back.setViewMode('build');
  // A colour is not a place: colouring a tab does not put it on the bar.
  check('colouring an off-bar tab does not show it', back.tabOrder().includes('cooking'), false);
  back.setTabColor('cooking', '#f07f3c');
  check('still off the bar', back.tabOrder().includes('cooking'), false);
  check('but the colour is remembered for when it is shown', back.tabColor('cooking'), '#f07f3c');
}

/*
 * A race trait forwards a bonus, like every other kind of trait.
 *
 * It was the one prose field on the sheet carrying `{…}` that the forwarding
 * scan never walked, and nothing caught it: the text is drawn with `prose`, so
 * the bonus resolved and showed its number on the page and simply never
 * reached the skill. No character in either roster had ever written one, which
 * is why this is built here rather than read off a fixture -- a sweep can only
 * find what somebody already wrote down.
 */
console.log('\na race trait forwards a bonus, like the trait slots beside it');
{
  const c = new Character(blankDocument({ name: 'Oni-Spawn' }));
  const skill = (n) => (c.data.skills || []).find((s) => s.name === n);
  check('nothing forwarded to begin with',
    [skill('Intimidate').bonus, c.forwardedInto('skill.intimidate')], [0, null]);

  // The shape a player actually writes, two destinations at once.
  c.listAdd('raceTraits', {
    name: 'Fiendish Presence',
    text: 'Oni-Spawn gain a {skill.disguise, skill.intimidate += 2} racial bonus.',
  });
  c.recompute();
  check('it reaches the skill', [skill('Intimidate').bonus, skill('Intimidate').forwarded], [2, 2]);
  check('and every destination named, not just the first', c.forwardedInto('skill.disguise')?.total, 2);
  check('reported against the trait it came from',
    c.forwardedInto('skill.intimidate')?.from?.[0]?.where, 'race trait 4');

  // The trap this shares with every other forwarded source: a bonus that is
  // written down and visible must not be folded into an offset on reload.
  const again = new Character(JSON.parse(JSON.stringify(c.toJSON())));
  check('and reopening leaves it forwarded rather than absorbed',
    [again.forwardedInto('skill.intimidate')?.total,
      (again.data.skills || []).find((s) => s.name === 'Intimidate').bonus], [2, 2]);

  // A document old enough to store a race trait as a bare string, which the
  // palette already reads both ways.
  const old = new Character(blankDocument({ name: 'Older' }));
  old.data.raceTraits = ['Stonecunning: a {skill.stealth += 3} racial bonus.'];
  old.recompute();
  check('a race trait stored as a bare string forwards too',
    old.forwardedInto('skill.stealth')?.total, 3);
}

console.log('the defence boxes -- formulas in them, and bonuses aimed at their parts');
for (const id of IDS) {
  const c = new Character(load(id));
  c.data.defenses.dr = 'DR {= 5 + floor(level / 4)}/magic, 2/—';
  c.data.defenses.resistance = 'fire 10, cold 5';
  c.data.defenses.weakness = 'sonic 5';
  c.data.defenses.immunities = 'sleep, paralysis';
  c.data.defenses.spellResistance = 'Yes (17)';
  c.recompute();
  const k = () => c.data.defenses.calc;
  const lvl = Number(c.data.identity.level) || 0;
  check(`${id} the box's own formula resolves`, k().drBest, 5 + Math.floor(lvl / 4));
  check(`${id} a dash bypass is its own part`, k().dr.map((p) => p.key), ['dr.magic', 'dr.none']);
  check(`${id} energies are parsed by name`, k().resistance.map((p) => `${p.energy} ${p.amount}`),
    ['fire 10', 'cold 5']);
  check(`${id} immunities are a list of names`, k().immunitiesText, 'sleep, paralysis');
  check(`${id} spell resistance keeps its sentence`, k().sr.text, 'Yes (17)');

  // Now aim things at them from a note, which is prose like any other.
  c.data.notes = [{
    title: 'Aegis',
    body: '{dr.magic += 3} {defenses.dr += 1} {resistance.fire += 5} {resistance.acid += 10}'
      + ' {immune.fire += 1} {immune.sleep -= 1} {defenses.sr += 2} {defenses.weakness -= 5}',
  }];
  c.recompute();
  check(`${id} a part takes its own bonus and the family's`, k().dr[0].amount,
    5 + Math.floor(lvl / 4) + 3 + 1);
  check(`${id} the family reaches every part`, k().dr[1].amount, 3);
  check(`${id} one energy moves, the others do not`,
    k().resistance.filter((p) => !p.granted).map((p) => p.amount), [15, 5]);
  check(`${id} a resistance the box has not got is granted, not refused`,
    k().resistance.find((p) => p.energy === 'acid')?.amount, 10);
  check(`${id} and says it was granted`,
    !!k().resistance.find((p) => p.energy === 'acid')?.granted, true);
  check(`${id} an immunity can be granted by name`,
    k().immunities.find((p) => p.name === 'fire')?.granted, true);
  check(`${id} and one can be suppressed`, k().immunities.find((p) => p.name === 'sleep')?.off, true);
  check(`${id} a suppressed immunity leaves the line`, k().immunitiesText, 'paralysis, fire');
  check(`${id} spell resistance takes its bonus in place`, k().sr.text, 'Yes (19)');
  check(`${id} a penalty is a penalty`, k().weakness[0].amount, 0);

  // Every part is a name a formula reads back, under the same spelling.
  const s = c.scope();
  check(`${id} the parts read back`,
    [s.dr.magic, s.resistance.fire, s.resistance.acid, s.immune.fire, s.immune.sleep, s.defenses.sr],
    [5 + Math.floor(lvl / 4) + 4, 15, 10, 1, undefined, 19]);
  check(`${id} the family name is the best of them`, s.dr.total, s.dr.magic);
  check(`${id} nothing went nowhere`, c.contributions.errors, []);
}

console.log('temporary hit points and the death threshold -- rules can move both');
for (const id of IDS) {
  const c = new Character(load(id));
  // Negative Con, or twice that for a mythic character (Hard to Kill).
  const con = (Number(c.data.abilities.con.tempScore) || 10) * (c.data.identity.mythicTier >= 1 ? 2 : 1);
  // `con.mod` is the permanent modifier -- the working one is `con.tempMod`.
  const conMod = Number(c.scope().con.mod) || 0;
  check(`${id} death is at negative Con, doubled when mythic`, c.hpState.deathAt, -con);
  c.set('hp.deathBonus', 'con.mod');
  check(`${id} the threshold takes a formula`, c.data.hp.deathBonusResolved, conMod);
  check(`${id} and it moves the threshold`, c.hpState.deathAt, -(con + conMod));
  c.data.notes = [{ body: "Death's Door {hp.deathBonus += 4} and Ferocity {hp.temp += 12}" }];
  c.recompute();
  check(`${id} a rule moves it too`, c.hpState.deathAt, -(con + conMod + 4));
  check(`${id} temporary hit points can be forwarded`, c.hpState.temp, 12);
  check(`${id} the box itself is untouched`, c.data.hp.temp, 0);

  // Damage spends the box first, then the granted pool.
  c.set('hp.temp', 5);
  check(`${id} both pools count`, c.hpState.temp, 17);
  c.applyDamage(8);
  check(`${id} the typed box goes first`, [c.data.hp.temp, c.hpState.tempGrantLeft], [0, 9]);
  const full = c.hpMax;
  c.applyDamage(20);
  check(`${id} then off current`, [c.hpState.temp, c.hpState.current], [0, full - 11]);
  c.rest('day');
  check(`${id} a rest refills the granted pool`, c.hpState.temp, 12);

  // They do not stack: the better of the two is what you keep.
  check(`${id} a smaller grant is refused`, c.grantTempHp(4).granted, 0);
  check(`${id} a bigger one lands`, c.grantTempHp(30).granted, 30);
  check(`${id} and is what the character has`, c.hpState.temp, 30);
  check(`${id} nonlethal does not touch current or temp`,
    [c.applyNonlethal(6).taken, c.hpState.nonlethal, c.hpState.temp], [6, 6, 30]);
}

console.log('the hit-point parts take formulas');
for (const id of IDS) {
  const c = new Character(load(id));
  const level = Number(c.data.identity.level) || 0;
  c.setOffset('hp.total', 0);
  const base = Number(c.data.hp.base) || 0;
  const conMod = Number(c.scope().con.mod) || 0;
  c.set('hp.misc', 'con.mod * 2');
  check(`${id} misc resolves`, c.data.hp.miscResolved, conMod * 2);
  check(`${id} and the maximum follows`, c.data.hp.base, base + conMod * 2);
  c.set('hp.toughness', 'if(level >= 10, 2, 1)');
  check(`${id} toughness resolves per level`, c.data.hp.toughnessResolved, level >= 10 ? 2 : 1);
  c.set('hp.misc', 'nonsense.value');
  check(`${id} a broken one contributes nothing and says why`,
    [c.data.hp.miscResolved, !!c.data.hp.miscError], [0, true]);
  check(`${id} and turns up in the audit`,
    c.audit().find((r) => r.id === 'hp-misc')?.status, 'error');
  check(`${id} the source is what is saved, never the answer`,
    [c.toJSON().hp.misc, 'miscResolved' in c.toJSON().hp], ['nonsense.value', false]);
}

console.log('CMD -- the AC bonuses it is allowed, and every AC penalty there is');
for (const id of IDS) {
  const c = new Character(load(id));
  const cmd = () => c.data.defenses.cmd;
  const luck = Number(c.data.defenses.acBonuses.luck) || 0;
  const natural = Number(c.data.defenses.acBonuses.natural) || 0;
  const misc = Number(c.data.defenses.miscAC) || 0;
  const before = cmd();
  // Luck is on the rules' list; natural armour is not. (Deflection is on it
  // too, but it pairs with ABP's own and caps with it, so it is the wrong
  // column to measure a plain +2 in.)
  c.set('defenses.acBonuses.luck', luck + 2);
  const withLuck = cmd();
  check(`${id} a luck bonus reaches CMD`, withLuck, before + 2);
  c.set('defenses.acBonuses.natural', natural + 4);
  check(`${id} natural armour does not`, cmd(), withLuck);
  c.set('defenses.acBonuses.natural', natural - 3);
  check(`${id} but a penalty in that same column does`, cmd(), withLuck - 3);
  c.set('defenses.acBonuses.natural', natural);
  c.set('defenses.acBonuses.luck', luck);
  check(`${id} back where it started`, cmd(), before);
  c.set('defenses.miscAC', -4);
  check(`${id} and so does a penalty typed into Misc AC`, cmd(), before - 4 - Math.min(0, misc));
  c.set('defenses.miscAC', Math.abs(misc) + 3);
  check(`${id} while a bonus there is armour-side and stays off it`,
    cmd(), before - Math.min(0, misc));
  c.set('defenses.miscAC', misc);

  // Conditions and buffs: "any penalties to a creature's AC also apply to its CMD".
  const dex = Math.max(0, Number(c.data.abilities.dex.totalMod) || 0);
  c.set('conditions.Blinded', 1);
  check(`${id} blinded is its −2 and the lost Dexterity`, c.conditionState.delta.cmd, -2 - dex);
  check(`${id} flat-footed CMD has no Dexterity to lose`, c.conditionState.delta.ffCmd, -2);
  c.set('conditions.Blinded', 0);
  // A size row says what it does to CMD itself, so its AC change -- which
  // *is* the size modifier -- must not be counted a second time.
  c.data.buffs = [{ name: 'Enlarge', on: true, bonuses: [{ target: 'size', value: 1, valueNum: 1 }] }];
  c.recompute();
  check(`${id} growing is −1 AC and +1 CMD, not −1 twice`,
    [c.conditionState.delta.ac, c.conditionState.delta.cmd], [-1, 1]);
}

console.log('the working -- how every totalled number was arrived at');
for (const id of IDS) {
  const c = new Character(load(id));
  const off = [];
  for (const key of BREAKDOWNS.keys()) {
    const b = c.breakdown(key);
    if (b.sum !== b.total) off.push(`${key}: parts ${b.sum}, total ${b.total}`);
  }
  check(`${id} every breakdown adds up to the number it explains`, off, []);
  const ac = c.breakdown('ac');
  check(`${id} AC starts at 10, a number rather than a bonus`, ac.parts[0], { label: 'Base', value: 10, note: '', plain: true, key: 'base' });
  check(`${id} and is the number the sheet shows`, ac.total, c.data.defenses.ac);
  check(`${id} a zero part is not shown`, ac.parts.every((p) => p.value !== 0), true);
  check(`${id} an unknown key has no working`, c.breakdown('nonsense'), null);
  // The working survives a bonus arriving from elsewhere, and names it.
  c.data.notes = [{ body: '{saves.will += 3}' }];
  c.recompute();
  const will = c.breakdown('will');
  check(`${id} a forwarded bonus is one of the parts`,
    will.parts.find((p) => p.label === 'forwarded')?.value, 3);
  check(`${id} and the parts still add up`, will.sum, will.total);
}

console.log('the working -- an ability score names each forwarded bonus, once');
{
  const c = new Character(blankDocument({ name: 'Working', level: 5 }));
  c.data.notes = [{ body: '{con.score += 4} {con.temp += 2 as morale}' }];
  c.recompute();
  const lines = (b) => b.parts.filter((p) => p.label === 'forwarded').map((p) => [p.value, p.note]);
  const score = c.breakdown('con');
  const temp = c.breakdown('con.temp');
  check('the permanent bonus is a line of the score, named by where it was written', lines(score), [[4, 'bonus from note 1 on Lore']]);
  check('the working score starts from the score and adds only the temporary one', lines(temp), [[2, 'morale bonus from note 1 on Lore']]);
  check('so the permanent one is not counted twice', [temp.parts[0].value, temp.total], [c.data.abilities.con.score, c.data.abilities.con.score + 2]);
  check('and both add up with nothing left over', [score.sum - score.total, temp.sum - temp.total], [0, 0]);
}

console.log('the working -- a companion\'s numbers carry theirs too');
{
  const STATS = ['hp', 'ac', 'touch', 'ff', 'cmd', 'ffCmd', 'cmb', 'init', 'attack', 'fort', 'ref', 'will', 'level', ...ABILITIES];
  for (const id of IDS) {
    const c = new Character(load(id));
    // Every companion of every kind, shaped enough to have numbers: a level
    // and a form, so the sums have something in them to disagree about.
    for (const kind of COMPANION_KINDS) {
      const b = c.data[kind]?.[0];
      if (!b) continue;
      b.name = `Test ${kind}`;   // in use, so a bonus has somewhere to land
      if (kind !== 'familiar') b.levelOverride = 8;
      if (kind === 'conjured') b.baseForm = 'Quadruped';
      b.ac = { all: 1, touch: 2, ff: 3 };
      b.saves = { fort: { misc: 1 }, ref: { misc: 0 }, will: { misc: 2 } };
    }
    c.data.notes = [{ body: '{eidolon.fort += 3} {animalCompanion.ac += 2} {familiar.str.score += 4}' }];
    c.recompute();
    const off = [];
    for (const kind of COMPANION_KINDS) {
      for (const b of c.data[kind] || []) {
        const sn = companionScopeName(kind, b);
        for (const stat of STATS) {
          const w = c.breakdown(`${sn}.${stat}`);
          if (!w) off.push(`${sn}.${stat} has no working`);
          else if (w.sum !== w.total) off.push(`${sn}.${stat}: parts ${w.sum}, total ${w.total}`);
        }
      }
    }
    check(`${id} every companion working adds up to the number it explains`, off, []);
    check(`${id} a forwarded bonus is one of the parts`,
      c.breakdown('eidolon.fort').parts.find((p) => p.label === 'forwarded')?.value, 3);
    check(`${id} and reaches every AC it was aimed at`,
      ['ac', 'touch', 'ff'].map((s) => c.breakdown(`animalCompanion.${s}`).parts.find((p) => p.label === 'forwarded')?.value), [2, 2, 2]);
    check(`${id} the score's working names what was forwarded at it`,
      c.breakdown('familiar.str').parts.find((p) => p.label === 'forwarded')?.value, 4);
    check(`${id} the level's working says where the level came from`,
      c.breakdown('eidolon.level').parts[0].label, 'the level typed in');
    check(`${id} a stat nobody reads by has no working`, c.breakdown('eidolon.nonsense'), null);
    check(`${id} nor has a name that is no companion's`, c.breakdown('imp.ac'), null);
    // The panel hook: the same span the character's own numbers wear.
    const html = working(c, 'eidolon.ac', '42');
    check(`${id} a companion's number carries its key`, html.includes('data-bd="eidolon.ac"'), true);
    check(`${id} and the plain working on its title`,
      html.includes(`title="Armor class ${c.data.eidolon[0].calc.ac}\n`), true);
    check(`${id} a number with no working goes out as it came in`, working(c, 'eidolon.nonsense', '42'), '42');
  }
}

console.log('the working -- what the buffs and conditions did, one row each');
for (const id of IDS) {
  const c = new Character(load(id));
  const keys = ['ac', 'touch', 'flatFooted', 'cmd', 'fortitude', 'reflex', 'will', 'melee', 'ranged', 'cmb', 'initiative', 'hp'];
  check(`${id} nothing ticked, nothing to list`, keys.map((k) => c.breakdown(k).adjustments), keys.map(() => undefined));
  // Two buffs and three conditions, between them every road into a number:
  // a dial, a targeted row, an ability, a size step, a ladder condition, a
  // counted one, and blindness taking the Dexterity bonus away.
  c.data.buffs = [
    { name: 'Haste', on: true, attack: 1, ac: 1, bonuses: [{ target: 'reflex', value: 1 }, { target: 'dex', value: 4 }] },
    { name: 'Bull', on: true, bonuses: [{ target: 'str', value: 4 }, { target: 'size', value: 1 }] },
  ];
  c.set('conditions.Shaken', true);
  c.set('conditions.Blinded', true);
  c.set('conditions.Negative levels', 2);
  c.recompute();
  const cs = c.conditionState;
  const off = [];
  for (const key of keys) {
    const w = c.breakdown(key);
    const d = cs.delta[key] || 0;
    const sum = (w.adjustments || []).reduce((t, p) => t + p.value + (p.lines || []).reduce((s, l) => s + l.value, 0), 0);
    if (sum !== d) off.push(`${key}: rows ${sum}, moved ${d}`);
    if ((w.adjustments || []).some((p) => p.label === 'unaccounted for')) off.push(`${key}: a share nobody owns`);
    if (d && w.adjusted !== cs.adjusted[key]) off.push(`${key}: adjusted ${w.adjusted}, sheet ${cs.adjusted[key]}`);
    if (d && w.total !== cs.base[key]) off.push(`${key}: total ${w.total}, base ${cs.base[key]}`);
  }
  check(`${id} the rows add up to the move on every number`, off, []);
  const ac = c.breakdown('ac');
  const row = (b, label) => b.adjustments.find((p) => p.label === label);
  check(`${id} a buff's dial is a row under the buff's name`, row(ac, 'Haste')?.value, 1);
  check(`${id} marked as a buff`, row(ac, 'Haste')?.note, 'buff');
  check(`${id} a condition's penalty is a row under the condition's name`, row(ac, 'Blinded')?.value, -2);
  check(`${id} a size step is a row of its own`, row(ac, '1 size larger')?.value, -1);
  const ref = c.breakdown('reflex');
  check(`${id} a share that came by a wider road says which`, row(ref, 'Shaken')?.note, 'condition, every save');
  check(`${id} a counted condition says how many`, row(ref, 'Energy Drain ×2')?.value, -2);
  check(`${id} a targeted row lands on its own save alone`,
    [row(ref, 'Haste')?.value, row(c.breakdown('will'), 'Haste')?.value], [1, undefined]);
  check(`${id} what a buff did through an ability is a line under its own, and no further broken down`,
    row(ref, 'Haste')?.lines, [{ label: 'through Dex', value: 2, note: '' }]);
  check(`${id} a source with only that to show gets it as its own line`,
    [row(c.breakdown('melee'), 'Bull')?.value, row(c.breakdown('melee'), 'Bull')?.note], [2, 'buff, through Str']);
  const cmd = c.breakdown('cmd');
  check(`${id} an AC penalty's second life on CMD is said out loud`,
    row(cmd, 'Blinded')?.note, 'condition, an AC penalty applies to CMD too');
  // ...where there was a Dexterity bonus to lose: a +0 modifier moves nothing,
  // and a line that adds nothing is not drawn. Blinded is counted before the
  // Dexterity buff, so the bonus it takes is the one the character had.
  const dexMod = c.data.abilities.dex.totalMod;
  if (dexMod > 0) {
    check(`${id} the lost Dexterity bonus is a line under the condition that took it`,
      row(cmd, 'Blinded')?.lines, [{ label: 'through Dex', value: -dexMod, note: '' }]);
    check(`${id} and the buff that would have raised it gets nothing, since it was taken anyway`,
      row(cmd, 'Haste'), undefined);
  }
  check(`${id} the moved number is the heading, the base the total`,
    [ac.adjusted, ac.total], [cs.adjusted.ac, c.data.defenses.ac]);
  check(`${id} and the sources are named the way the sheet names them`, ac.moved, 'conditions and buffs');
  // The tooltip, which a browser with no popover API is left with.
  const title = workingTitle(ac, 'Base 40 — with conditions and buffs applied');
  check(`${id} the title leads with the moved number, then the permanent total`,
    title.startsWith(`Armor Class ${cs.adjusted.ac}\nPermanent total ${c.data.defenses.ac}\n`), true);
  const net = cs.delta.ac;
  check(`${id} heads the temporary half with its net`,
    title.includes(`\n\n  ${net > 0 ? '+' : ''}${net}  Buffs and conditions\n`), true);
  check(`${id} and lists the entries after it`,
    title.indexOf('\n  +1  Haste (buff)') > title.indexOf('Buffs and conditions'), true);
  check(`${id} a base is a number in the title too`, title.includes('\n  10  Base\n'), true);
  const refTitle = workingTitle(c.breakdown('reflex'));
  check(`${id} a share through an ability is a line under its source, set in further`,
    refTitle.includes('\n  +1  Haste (buff)\n    +2  through Dex'), true);
  // Two things ticked that cancel are still two entries, under a net of 0:
  // the working says what is evenly matched rather than nothing at all.
  c.data.buffs = [{ name: 'Steady', on: true, attack: 2 }];
  c.set('conditions.Blinded', 0);
  c.set('conditions.Negative levels', 0);
  c.recompute();
  const melee = c.breakdown('melee');
  check(`${id} a buff and a condition that cancel are listed under a net of 0`,
    [melee.delta, melee.adjustments?.map((p) => [p.label, p.value]), melee.adjusted === melee.total],
    [0, [['Shaken', -2], ['Steady', 2]], true]);
  check(`${id} and the title says so`, workingTitle(melee).includes('\n\n  0  Buffs and conditions\n  -2  Shaken (condition, every attack)\n  +2  Steady (buff, every attack)'), true);
  // A companion has no condition layer, and its working says nothing about one.
  c.data.eidolon[0].levelOverride = 8;
  c.recompute();
  check(`${id} a companion's number is not moved by the master's buffs`, c.breakdown('eidolon.ac').adjustments, undefined);
}

console.log('the working, as the panel draws it');
{
  // Built by hand rather than taken off a character: this is the renderer, and
  // it has to be shown the cases a real sheet only sometimes has -- a part
  // with a note, a total the parts do not reach, a label somebody typed.
  const b = {
    key: 'ac',
    label: 'Armor Class',
    total: 43,
    sum: 41,
    parts: [
      { label: 'base', value: 10, note: '' },
      { label: 'Dex', value: 6, note: 'capped by armour' },
      { label: '+3 Mithral <b>Breastplate</b>', value: 25, note: '' },
    ],
  };
  const html = breakdownHtml(b, 'Base 41 — with 2 conditions applied');
  check('the heading is the name and the total', /<span class="bdname">Armor Class<\/span><span class="bdtotal">43<\/span>/.test(html), true);
  check('a total is a number, not a bonus', html.includes('>+43<'), false);
  check('a part is a bonus, and signed', html.includes('<span class="v">+10</span>'), true);
  check('a note goes under the label it belongs to', html.includes('<span class="bdnote">capped by armour</span>'), true);
  check('a part with no note gets no empty line', html.includes('<span class="bdnote"></span>'), false);
  // The labels come off a spreadsheet cell, and a published sheet is opened by
  // people who did not type it. See ui/html.js.
  check('a label somebody typed cannot carry markup', html.includes('<b>Breastplate</b>'), false);
  check('it is escaped instead', html.includes('&lt;b&gt;Breastplate&lt;/b&gt;'), true);
  check('the extra line is the subheading', html.includes('<div class="bdsub">Base 41 — with 2 conditions applied</div>'), true);
  // The one thing the panel must never do is show working that does not work.
  check('parts short of the total say so', html.includes('unaccounted for'), true);
  check('and say it in the row that is marked wrong', html.includes('<div class="bdrow odd">'), true);
  check('an honest sum has no such row',
    breakdownHtml({ ...b, sum: 43 }).includes('unaccounted for'), false);
  check('no extra, no subheading', breakdownHtml({ ...b, sum: 43 }).includes('bdsub'), false);
  check('nothing adding up is said out loud',
    breakdownHtml({ label: 'Will', total: 0, sum: 0, parts: [] }).includes('Nothing is adding to it'), true);
  check('and no breakdown at all draws nothing', breakdownHtml(null), '');

  // Moved by a buff: the heading is the moved number, a subtotal rules off
  // the base, and each source is a row in the colour of its direction.
  const moved = {
    ...b,
    sum: 43,
    delta: 1,
    adjusted: 44,
    moved: 'conditions and buffs',
    adjustments: [
      { label: 'Haste', value: 1, note: 'buff', lines: [{ label: 'through Dex', value: 2, note: '' }] },
      { label: 'Shaken', value: -2, note: 'condition' },
    ],
  };
  const html2 = breakdownHtml(moved, 'Base 43 — with conditions and buffs applied');
  check('the heading is the number as it stands', /<span class="bdtotal">44<\/span>/.test(html2), true);
  check('the subheading is the permanent total, and only that', html2.includes('<div class="bdsub">Permanent total 43</div>'), true);
  check('the sentence handed in is not repeated under it', html2.includes('Base 43 — with'), false);
  check('the temporary half is headed by its net, ruled off from the parts',
    html2.includes('<div class="bdrow bdtemp up"><span class="k">Buffs and conditions</span><span class="v">+1</span></div>'), true);
  check('a buff is a row, up, and what it did through an ability is a line under it in one entry',
    html2.includes('<div class="bdentry"><div class="bdrow up"><span class="k">Haste<span class="bdnote">buff</span></span><span class="v">+1</span></div>'
      + '<div class="bdrow sub up"><span class="k">through Dex</span><span class="v">+2</span></div></div>'), true);
  check('a condition is a row, down', html2.includes('<div class="bdrow down"><span class="k">Shaken<span class="bdnote">condition</span></span><span class="v">-2</span></div>'), true);
  check('the parts come first', html2.indexOf('base</span><span class="v">+10') < html2.indexOf('bdtemp'), true);
  check('and the entries come after the net', html2.indexOf('bdtemp') < html2.indexOf('Haste'), true);
  check('nothing moved, no temporary half', breakdownHtml({ ...b, sum: 43 }).includes('bdtemp'), false);
  // Two things ticked that cancel: still two entries, under a net of 0 in the
  // third colour -- evenly matched, not nothing.
  const even = breakdownHtml({
    ...moved, delta: 0, adjusted: 43,
    adjustments: [{ label: 'Steady', value: 2, note: 'buff' }, { label: 'Shaken', value: -2, note: 'condition' }],
  });
  check('a net of nothing is a plain 0 in its own colour',
    even.includes('<div class="bdrow bdtemp even"><span class="k">Buffs and conditions</span><span class="v">0</span></div>'), true);
  check('with the entries that cancelled still listed', even.includes('Steady') && even.includes('Shaken'), true);
  check('and a net down wears red', breakdownHtml({ ...moved, delta: -2, adjusted: 41 }).includes('<div class="bdrow bdtemp down"><span class="k">Buffs and conditions</span><span class="v">-2</span>'), true);
  // The number a sum starts from is a number, not a bonus.
  const plain = breakdownHtml({ ...b, sum: 43, parts: [{ label: 'Base', value: 10, note: '', plain: true }, ...b.parts.slice(1)] });
  check('a base is drawn without a sign', plain.includes('<span class="k">Base</span><span class="v">10</span>'), true);
  check('and the parts laid on it keep theirs', plain.includes('<span class="v">+6</span>'), true);

  // A part from a field the sheet can go to is a button to it; one the sheet
  // cannot go to, or a panel asked for without `goes`, stays a plain row.
  const placed = {
    ...b,
    sum: 43,
    parts: [{ ...b.parts[0] }, { ...b.parts[1], place: 'ability:dex' }, { ...b.parts[2], place: 'nowhere' }],
  };
  const goes = (place) => place === 'ability:dex';
  const linked = breakdownHtml(placed, '', { goes });
  check('a part with a known place is a button carrying it',
    linked.includes('<button type="button" class="bdrow go" data-bd-goto="ability:dex"><span class="k"><span class="bdlabel">Dex</span>'), true);
  check('a part whose place is not known is a plain row', linked.includes('data-bd-goto="nowhere"'), false);
  check('without goes nothing is a button', breakdownHtml(placed).includes('<button'), false);
  const movedLinked = breakdownHtml({
    ...moved, adjustments: [{ label: 'Shaken', value: -2, note: 'condition', place: 'ability:dex' }],
  }, '', { goes });
  check('a buff or condition row keeps its colour as a button',
    movedLinked.includes('<button type="button" class="bdrow go down" data-bd-goto="ability:dex">'), true);
}

console.log('...a forwarded bonus, in the same panel');
{
  const f = {
    total: 4,
    from: [
      { where: 'Feats → Iron Will', value: 4, expr: '4', sign: 1, type: 'size', temporary: true, counts: true },
      { where: 'Buffs → Enlarge', value: 2, expr: '2', sign: 1, type: 'size', temporary: true, counts: false },
      { where: 'Notes', value: 1, expr: 'floor(level / 20)', sign: 1, type: '', temporary: false, counts: true },
    ],
  };
  const one = [{ name: 'str.temp', f }];
  const html = forwardedPopHtml(one, { tag: 'temp' });
  check('the heading says what it is, with the badge\'s tag, and the total',
    html.startsWith('<div class="bdhead"><span class="bdname">Forwarded here (temp)</span><span class="bdtotal">+4</span></div>'), true);
  check('one row a rule, where it was written beside what it gives',
    html.includes('<span class="k">Feats → Iron Will<span class="bdnote">temporary size bonus · += 4</span></span><span class="v">+4</span>'), true);
  check('one outranked by a bigger bonus of its type is greyed, and says why',
    html.includes('<div class="bdrow idle"><span class="k">Buffs → Enlarge<span class="bdnote">temporary size bonus · += 2</span><span class="bdnote">does not stack with the other size</span>'), true);
  check('an untyped permanent one says only what it is written as',
    html.includes('<span class="k">Notes<span class="bdnote">+= floor(level / 20)</span></span>'), true);
  check('a column of its type that covers it all greys it too',
    forwardedPopHtml([{ name: 'x', f: { total: 0, from: [{ where: 'X', value: 2, expr: '2', sign: 1, type: 'luck', counts: true, column: 3, adds: 0 }] } }])
      .includes('<div class="bdrow idle">'), true);
  check('a held-back bonus says what it waits for',
    forwardedPopHtml(one, { waiting: 'casting is not unlocked yet' }).includes('<div class="bdsub">Waiting: casting is not unlocked yet</div>'), true);
  // A badge that stands for several destinations -- a defence box -- says
  // which one each rule went to, and heads the panel with what it shows.
  const box = forwardedPopHtml([
    { name: 'defenses.dr', f: { total: 1, from: [{ where: 'Notes', value: 1, expr: '1', sign: 1, counts: true }] } },
    { name: 'dr.magic', f: { total: 3, from: [{ where: 'Notes', value: 3, expr: '3', sign: 1, counts: true }] } },
    { name: 'dr.none', f: null },
  ], { shown: '9/magic, 3/—', note: 'The box keeps what was typed.' });
  check('several destinations: each row says where it went',
    [box.includes('<span class="bdnote">to defenses.dr · += 1</span>'), box.includes('<span class="bdnote">to dr.magic · += 3</span>')], [true, true]);
  check('the heading is the figure the badge shows', box.includes('<span class="bdtotal">9/magic, 3/—</span>'), true);
  check('and its note goes under it', box.includes('<div class="bdsub">The box keeps what was typed.</div>'), true);
  check('one destination: no "to"', html.includes('to str.temp'), false);
  check('nothing forwarded draws nothing', [forwardedPopHtml(null), forwardedPopHtml([{ name: 'x', f: null }])], ['', '']);
  // A rule written somewhere the sheet can go to is a button to it.
  const written = { total: 1, from: [{ where: 'Ward, on Lore', path: 'note:0', value: 1, expr: '1', sign: 1, counts: true }] };
  check('a row whose rule the sheet can go to is a button',
    forwardedPopHtml([{ name: 'x', f: written }], { goes: () => true }).includes('<button type="button" class="bdrow go" data-bd-goto="note:0">'), true);
  check('and a plain row without goes',
    forwardedPopHtml([{ name: 'x', f: written }]).includes('<button'), false);
}

console.log('...and where the panel stands');
{
  const view = { width: 1200, height: 800 };
  const box = { width: 260, height: 160 };
  const at = (left, top, width = 40) => ({ left, top, right: left + width, bottom: top + 20, width });
  const roomy = placeAt(at(500, 300), box, view);
  check('room below: it goes below, 8px clear', [roomy.below, roomy.top], [true, 328]);
  check('and centred on the number', roomy.left, 500 + 20 - 130);
  check('no room below: it goes above', placeAt(at(500, 700), box, view).below, false);
  check('and clears the number by the same 8px', placeAt(at(500, 700), box, view).top, 700 - 8 - 160);
  // A stat in the last column: centring alone would put half the panel off the
  // screen, which is the failure the clamp exists for.
  check('at the right edge it is pushed back inside',
    placeAt(at(1170, 300, 25), box, view).left, 1200 - 260 - 8);
  check('at the left edge, likewise', placeAt(at(2, 300, 25), box, view).left, 8);
  // Taller than the window either way: below is the one that at least starts
  // where the number is, rather than starting off the top of the screen.
  check('fitting nowhere, it still goes below',
    placeAt(at(500, 400), { width: 260, height: 900 }, view).below, true);
}

console.log('a number that can be opened says which working it opens');
for (const id of IDS) {
  const c = new Character(load(id));
  const cs = c.conditionState;
  const ac = movedInline(cs, 'ac', c.data.defenses.ac, undefined, c);
  check(`${id} a totalled number carries its key`, ac.includes('data-bd="ac"'), true);
  check(`${id} and keeps the plain working as well`, ac.includes('title="Armor Class'), true);
  // `movedInline` is called with whatever a condition delta is keyed by, and
  // not all of those have a breakdown behind them.
  check(`${id} a key with no working carries none`,
    movedInline(cs, 'nonsense', 1, undefined, c).includes('data-bd'), false);
  check(`${id} and neither does a caller with no model`,
    movedInline(cs, 'ac', 1).includes('data-bd'), false);
}

console.log('a buff switches its note off with itself');
for (const id of IDS) {
  const c = new Character(load(id));
  const willBase = c.data.saves.will.total;
  c.data.buffs = [{
    name: 'Heroism',
    on: true,
    bonuses: [],
    note: 'Morale: {saves += 2 as morale} — and the pool it sizes, {my.heroism = 2}',
  }];
  c.recompute();
  check(`${id} a ticked buff's note forwards`, c.data.saves.will.total, willBase + 2);
  check(`${id} and defines`, c.inlineNames['my.heroism'], 2);
  c.data.buffs[0].on = false;
  c.recompute();
  check(`${id} unticked, the bonus stops`, c.data.saves.will.total, willBase);
  check(`${id} but the name it defines still reads`, c.inlineNames['my.heroism'], 2);
}

console.log('the working score is a destination of its own');
for (const id of IDS) {
  const c = new Character(load(id));
  const a = () => c.data.abilities.str;
  const score = a().score;
  const temp = a().tempScore;
  c.data.raceTraits = [{ name: 'Size shift', text: '{str.temp += 3 as size}' }];
  c.recompute();
  check(`${id} the permanent score is untouched`, a().score, score);
  check(`${id} the working score moves`, a().tempScore, temp + 3);
  check(`${id} and it lands, rather than going nowhere`, c.contributions.errors, []);
  check(`${id} the scope reads it back`, c.scope().str.temp, temp + 3);
  // Two size bonuses are one size bonus, here as anywhere.
  c.data.raceTraits.push({ name: 'Again', text: '{str.temp += 1 as size}' });
  c.recompute();
  check(`${id} and stacks by its type`, a().tempScore, temp + 3);
}

console.log('companions -- equipment that moves the numbers it is worn for');
for (const id of IDS) {
  const c = new Character(load(id));
  const b = c.data.animalCompanion[0];
  b.name = 'Rustle';
  b.levelOverride = 10;
  b.size = 'Medium';
  b.attacks = [{ type: 'Bite', damage: '1d8', crit: '20/×2', primary: true, bonus: 0, dmgBonus: 0, qualities: '' }];
  c.recompute();
  const k = () => b.calc;
  const skill = (name) => b.skills.find((s) => s.name === name);
  const was = {
    str: k().scores.str.total,
    ac: k().ac,
    ff: k().flatFooted,
    cmb: k().cmb,
    init: k().initiative,
    hp: k().hpMax,
    toHit: b.attacks[0].toHit,
  };
  check(`${id} CMB is BAB + Str + the special size modifier`,
    k().cmb, k().bab + k().scores.str.mod - k().sizeAC);
  b.slotless = [
    { name: 'Belt of giant strength', cost: 4000, worn: true, effect: '{animalCompanion.str.score += 4 as enhancement}' },
    { name: 'Barding', cost: 1000, worn: true, effect: '{animalCompanion.ac.total += 2 as armor} {animalCompanion.ac.flatFooted += 2 as armor}' },
    { name: 'Amulet of mighty fists', cost: 6000, worn: true, effect: '{animalCompanion.attack += 1} {animalCompanion.damage += 1}' },
    { name: 'Collar', cost: 500, worn: true, effect: '{animalCompanion.skill.perception += 5} {animalCompanion.init += 2} {animalCompanion.cmb += 2} {animalCompanion.hp += 7} {animalCompanion.saves += 1 as resistance}' },
    { name: 'Cloak in the saddlebag', cost: 100, worn: false, effect: '{animalCompanion.saves += 5}' },
  ];
  c.recompute();
  check(`${id} an ability score cascades`, k().scores.str.total, was.str + 4);
  check(`${id} and the CMB built on it moves with it`, k().cmb, was.cmb + 2 + 2);
  check(`${id} armour reaches the armour classes it names`,
    [k().ac - was.ac, k().flatFooted - was.ff], [2, 2]);
  check(`${id} attack and damage are separate channels`,
    [b.attacks[0].toHit - was.toHit, b.attacks[0].damageBonus], [3, 1]);
  check(`${id} a skill takes its bonus beside Misc`, skill('Perception').forwarded, 5);
  check(`${id} hit points and initiative are destinations`,
    [k().hpMax - was.hp, k().initiative - was.init], [7, 2]);
  check(`${id} the saves family reaches all three`,
    [k().saves.fort.gear, k().saves.ref.gear, k().saves.will.gear], [1, 1, 1]);
  check(`${id} what is not worn does not apply`, k().saves.will.gear, 1);
  check(`${id} nothing went nowhere`, c.contributions.errors, []);
  check(`${id} every stat reads back under the name it is aimed at`,
    [c.scope().animalCompanion.cmb, c.scope().animalCompanion.skill.perception,
      c.scope().animalCompanion.ac.flatFooted],
    [k().cmb, skill('Perception').total, k().flatFooted]);
  // Taking it off leaves the row where it is and stops it working.
  b.slotless[0].worn = false;
  c.recompute();
  check(`${id} unworn, the belt stops`, k().scores.str.total, was.str);
  check(`${id} and the row is still there`, b.slotless[0].name, 'Belt of giant strength');
}

console.log('companions -- barding in the Armor slot');
{
  const c = new Character(blankDocument('barding-test'));
  const set = (path, v) => c.set(`animalCompanion.0.${path}`, v);
  const b = () => c.data.animalCompanion[0];
  const k = () => b().calc;
  set('name', 'Warhorse');
  set('levelOverride', 4);
  set('size', 'Large');
  set('bodyType', 'Quadruped (hooves)');
  set('scores.dex.base', 18);
  for (const [type, base] of [['Land', 50], ['Fly', 60], ['Swim', 20]]) {
    c.listAdd('animalCompanion.0.speeds', { type, base, bonus: 0 });
  }
  const skill = (name) => b().skills.find((s) => s.name === name).total;
  const was = {
    ac: k().ac, touch: k().touch, ff: k().flatFooted, cmd: k().cmd, dex: k().scores.dex.mod,
    stealth: skill('Stealth'), perception: skill('Perception'),
  };
  set('items.Armor.name', 'Chainmail barding');
  set('items.Armor.type', 'Medium');
  set('items.Armor.acBonus', 6);
  set('items.Armor.maxDex', 2);
  set('items.Armor.acp', -5);
  check('the armour bonus is on AC and flat-footed, not touch or CMD',
    [k().flatFooted - was.ff, k().cmd - was.cmd], [6, 0]);
  check('max Dex caps the Dex bonus on AC and touch',
    [k().ac - was.ac, k().touch - was.touch], [6 - (was.dex - 2), 2 - was.dex]);
  check('the working names both',
    companionBreakdown('animalCompanion', b(), 'ac').parts
      .filter((x) => x.label === 'armor' || x.label === 'Dex').map((x) => [x.label, x.value]),
    [['Dex', 2], ['armor', 6]]);
  check('the check penalty is on Str and Dex skills only',
    [skill('Stealth') - was.stealth, skill('Perception') - was.perception], [-5, 0]);
  check('medium barding slows land speed by the table and stops flight',
    k().speeds.map((s) => [s.final, s.uncut ?? null]), [[35, 50], [0, 60], [20, null]]);
  check('a typed check penalty of 5 is still a penalty', (set('items.Armor.acp', 5), skill('Stealth') - was.stealth), -5);
  set('items.Armor.type', 'Heavy');
  check('heavy barding runs at ×3', k().armor.run, 3);

  // The row takes the armour table's weight and cost; the size scales them.
  set('items.Armor.weight', 40);
  set('items.Armor.cost', 150);
  check('Large barding weighs ×2 and costs ×4',
    [k().armorPrice.weight, k().armorPrice.cost], [80, 600]);
  set('size', 'Medium');
  check('Medium barding weighs ×1 and costs ×2', [k().armorPrice.weight, k().armorPrice.cost], [40, 300]);
  set('size', 'Large');

  // An armour bonus forwarded at it (mage armour) does not stack with barding.
  c.listAdd('animalCompanion.0.slotless', {
    name: 'Mage armor', cost: 0, worn: true,
    effect: '{animalCompanion.ac.total, animalCompanion.ac.flatFooted += 4 as armor}',
  });
  check('a smaller armour bonus adds nothing', [k().ac - was.ac, c.contributions.errors], [6 - (was.dex - 2), []]);
  set('items.Armor.worn', false);
  check('taken off, it stops and the forwarded one applies',
    [k().flatFooted - was.ff, k().touch - was.touch, k().speeds[0].final, skill('Stealth')], [4, 0, 50, was.stealth]);
  set('items.Armor.worn', true);
  set('bodyType', 'Serpentine');
  check('a body type with no Armor slot wears none', k().armor, null);

  // The eidolon has no body types; its armour slows it but is not barding.
  c.set('eidolon.0.items.Armor', { name: 'Breastplate', type: 'Medium', acBonus: 6, worn: true });
  c.listAdd('eidolon.0.speeds', { type: 'Land', base: 30, bonus: 0 });
  c.listAdd('eidolon.0.speeds', { type: 'Fly', base: 40, bonus: 0 });
  check('an eidolon in medium armour is slowed but still flies',
    c.data.eidolon[0].calc.speeds.map((s) => s.final), [20, 40]);
  c.set('eidolon.0.items.Armor.weight', 30);
  c.set('eidolon.0.items.Armor.cost', 200);
  c.set('eidolon.0.size', 'Large');
  const eidolonPrice = () => c.data.eidolon[0].calc.armorPrice;
  check('a Large biped eidolon\'s armour is priced as for a humanoid',
    [eidolonPrice().humanoid, eidolonPrice().weight, eidolonPrice().cost], [true, 60, 400]);
  c.set('eidolon.0.baseForm', 'Quadruped');
  check('and as for a non-humanoid once it is a quadruped',
    [eidolonPrice().humanoid, eidolonPrice().cost], [false, 800]);
  c.set('eidolon.0.size', 'Tiny');
  check('a Tiny creature\'s armour weighs a tenth', eidolonPrice().weight, 3);
  check('the saved document keeps no worked-out skill penalty', JSON.stringify(c.toJSON()).includes('armorCheck'), false);
  const back = new Character(JSON.parse(JSON.stringify(c.toJSON())));
  check('and reopens wearing the same barding', back.data.animalCompanion[0].items.Armor.name, 'Chainmail barding');
}

/*
 * The conjured companion never had a worksheet, so its checks need no fixture:
 * a blank sheet carries the block, and every number is the wiki table's. This
 * runs before the private-roster gate on purpose -- it is new rules logic, and
 * a fresh clone should be checking it.
 */
console.log('companions -- the conjured companion follows the Conjuration sphere table');
{
  // The generated table against the wiki's printed rows:
  // caster level -> HD, BAB, skill points, feats, natural armour, good, bad.
  const wiki = {
    1: [1, 1, 1, 1, 0, 2, 0],
    2: [2, 2, 2, 1, 1, 3, 0],
    5: [4, 4, 4, 2, 2, 4, 1],
    9: [7, 7, 7, 4, 3, 5, 2],
    14: [11, 11, 11, 6, 5, 7, 3],
    20: [15, 15, 15, 8, 7, 9, 5],
    26: [20, 20, 20, 10, 10, 12, 6],
    40: [30, 30, 30, 15, 15, 17, 10],
  };
  for (const [cl, want] of Object.entries(wiki)) {
    const r = CONJURED_TABLE[cl - 1];
    check(`the printed row at caster level ${cl}`,
      [r.hd, r.bab, r.skills, r.feats, r.naturalArmor, r.goodSave, r.poorSave], want);
  }
  check('the specials land where the wiki prints them',
    [CONJURED_TABLE[1].special, CONJURED_TABLE[4].special, CONJURED_TABLE[5].special,
      CONJURED_TABLE[8].special, CONJURED_TABLE[13].special, CONJURED_TABLE[36].special],
    ['Evasion', 'Ability score increase', 'Devotion', 'Multiattack', 'Improved evasion',
      'Ability score increase']);

  const c = new Character(blankDocument('conjured-test'));
  check('a blank sheet has the block, not yet in use',
    [!!c.data.conjured?.[0]?.calc, c.systemTabsInUse().conjured], [true, false]);
  check('and no level with nothing to read one from', c.data.conjured[0].calc.level, 0);

  c.set('conjured.0.levelOverride', 9);
  c.set('conjured.0.baseForm', 'Quadruped');
  check('shaping it lights the tab', c.systemTabsInUse().conjured, true);
  let k = c.data.conjured[0].calc;
  check('9th: HD, BAB, feats, ranks (1 a die at the form\'s Int 7)',
    [k.hd, k.bab, k.featsAllowed, k.ranksAllowed], [7, 7, 4, 7]);
  check('natural armour is the table\'s +3 over the form\'s own +2', k.tableNatural, 5);
  check('the form fills the auto scores',
    ['str', 'dex', 'con', 'int', 'wis', 'cha'].map((a) => k.scores[a].total), [14, 14, 13, 7, 10, 11]);
  check('good Fort and Ref off the table at 7 HD',
    [k.saves.fort.base, k.saves.ref.base, k.saves.will.base], [5, 5, 2]);
  check('hit points are the full d10 plus Con, by HD', k.hpMax, 7 * 10 + 1 * 7);
  check('a spell point to summon', k.summonCost, 1);

  c.set('conjured.0.scores.int.base', 10);
  check('2 ranks a die once Intelligence reaches 10', c.data.conjured[0].calc.ranksAllowed, 14);
  c.set('conjured.0.scores.int.base', null);

  // Chosen Small at creation: +2 Dex, -2 Str -- on the auto line only.
  c.set('conjured.0.size', 'Small');
  k = c.data.conjured[0].calc;
  check('Small adjusts the auto Str and Dex', [k.scores.str.base, k.scores.dex.base], [12, 16]);
  c.set('conjured.0.scores.str.base', 14);
  check('a typed base is the player\'s own', c.data.conjured[0].calc.scores.str.base, 14);
  c.set('conjured.0.scores.str.base', null);
  c.set('conjured.0.size', 'Medium');

  // The increases arrive by Hit Dice, one every 4 possessed.
  c.setItem('conjured.0.abilityIncreases', 0, 'ability', 'Con');
  c.setItem('conjured.0.abilityIncreases', 1, 'ability', 'Con');
  check('the 4-HD increase is in at 7 HD, the 8-HD one waits',
    c.data.conjured[0].calc.scores.con.total, 14);

  // The archetypes the sums act on.
  c.set('conjured.0.archetypes.familiar', true);
  k = c.data.conjured[0].calc;
  check('the familiar archetype has half the dice, rounded down, 2 points cheaper',
    [k.hd, k.summonCost], [3, 0]);
  check('and its gains sit where a companion of that many dice has them', k.gains.map((g) => g.level), [2]);
  // Half the dice, not the dice of half the level: at 20th a companion has 15
  // dice, which halve to 7, where a 10th-level companion would have 8.
  c.set('conjured.0.levelOverride', 20);
  k = c.data.conjured[0].calc;
  check('half of 15 dice is 7, not the 8 of a 10th-level companion', [k.hd, k.bab, k.featsAllowed], [7, 7, 4]);
  check('and its specials are the ones 7 dice bring', k.gains.map((g) => g.level), [2, 5, 6, 9]);
  c.set('conjured.0.levelOverride', 4);
  check('at 4th, 3 dice halve to 1', c.data.conjured[0].calc.hd, 1);
  c.set('conjured.0.levelOverride', 1);
  k = c.data.conjured[0].calc;
  check('at 1st it keeps 1 HD on half hit points', [k.hd, k.hpMax], [1, Math.floor((10 + 1) / 2)]);
  c.set('conjured.0.levelOverride', 9);
  c.set('conjured.0.archetypes.familiar', false);

  c.set('conjured.0.archetypes.mage', true);
  k = c.data.conjured[0].calc;
  // Con is 14 by now -- the 4-HD increase above landed on it -- so +2 a die.
  check('the mage archetype is a d6, in full, with poor BAB', [k.hitDie, k.bab, k.hpMax], [6, 3, 7 * 6 + 2 * 7]);
  c.set('conjured.0.archetypes.mage', false);

  c.set('conjured.0.archetypes.mindless', true);
  k = c.data.conjured[0].calc;
  check('mindless: a die every 4 caster levels, no feats or skills',
    [k.hd, k.featsAllowed, k.ranksAllowed], [9, 0, 0]);
  check('and every column follows the dice', [k.bab, k.tableNatural], [9, 6]);
  c.set('conjured.0.archetypes.mindless', false);

  // Unwilling: the same extra dice, and the increases they bring are listed
  // where the dice cross each fourth -- at caster level 12, 9 + 3 = 12 dice.
  c.set('conjured.0.archetypes.unwilling', true);
  c.set('conjured.0.levelOverride', 12);
  k = c.data.conjured[0].calc;
  const increasesListed = k.gains.filter((g) => /Ability score increase/.test(g.text)).length;
  check('unwilling at 12th: 12 dice, three increases, and all three listed',
    [k.hd, increasesListed], [12, 3]);
  check('evasion and the rest still arrive by caster level',
    k.gains.filter((g) => /Evasion/.test(g.text)).map((g) => g.level), [2]);
  c.set('conjured.0.archetypes.unwilling', false);
  c.set('conjured.0.levelOverride', 9);

  // The base form sets the good saves, whatever the block's own ticks say.
  c.set('conjured.0.baseForm', 'Orb');
  k = c.data.conjured[0].calc;
  check('an Orb is good at Reflex and Will, bad at Fortitude',
    [k.saves.fort.base, k.saves.ref.base, k.saves.will.base], [2, 5, 5]);
  c.set('conjured.0.baseForm', 'Quadruped');

  // CMD takes the AC bonuses the character's would, and every penalty.
  const cmd0 = () => [c.data.conjured[0].calc.cmd, c.data.conjured[0].calc.ffCmd];
  const [base0, ff0] = cmd0();
  c.set('conjured.0.ac.all', 2);
  c.set('conjured.0.ac.touch', 1);
  c.set('conjured.0.ac.ff', 3);
  check('deflection and the like count toward CMD, dodge too, armour not',
    cmd0(), [base0 + 2 + 1, ff0 + 2]);
  c.set('conjured.0.ac.ff', -2);
  check('a penalty in any bucket comes off both', cmd0(), [base0 + 2 + 1 - 2, ff0 + 2 - 2]);
  for (const k2 of ['all', 'touch', 'ff']) c.set(`conjured.0.ac.${k2}`, 0);

  // Tiny or smaller uses Dexterity for CMB, and the choice can be made.
  const cmbOf = () => c.data.conjured[0].calc;
  c.set('conjured.0.size', 'Tiny');
  check('a Tiny companion uses Dex for CMB', cmbOf().cmbAbility, 'Dex');
  c.set('conjured.0.size', 'Medium');
  check('a Medium one Str', cmbOf().cmbAbility, 'Str');
  c.set('conjured.0.cmbAbility', 'Dex');
  check('unless told otherwise, as Agile Maneuvers would', cmbOf().cmbAbility, 'Dex');
  c.set('conjured.0.cmbAbility', '');

  c.set('conjured.0.archetypes.puppet', true);
  check('a puppet is a point cheaper to summon', c.data.conjured[0].calc.summonCost, 0);
  c.set('conjured.0.archetypes.puppet', false);

  // Readable, rollable, forwardable -- and only what was typed is saved.
  c.listAdd('conjured.0.attacks', { type: 'Bite', damage: '1d6', crit: '20/×2', primary: null, bonus: 0, dmgBonus: 0, qualities: '' });
  check('readable from a formula', [c.scope().conjured.hd, c.scope().conjured.summonCost], [7, 1]);
  check('the roller answers for it',
    (rollSpec(c.data, 'conjured', 'attack:0')?.rolls || []).length > 0, true);
  const ffBefore = c.data.conjured[0].calc.flatFooted;
  c.listAdd('conjured.0.talents', {
    source: '(form)', name: 'Armored Companion', notes: '{conjured.ac.flatFooted += 2 as armor}',
  });
  check('a talent\'s note forwards at the companion', c.data.conjured[0].calc.flatFooted, ffBefore + 2);
  const saved = JSON.parse(JSON.stringify(c.toJSON()));
  check('no derived numbers are saved', saved.conjured[0].calc, undefined);
  const back = new Character(saved);
  check('and they come back on load, talent and all',
    [back.data.conjured[0].calc.hd, back.data.conjured[0].talents.length,
      back.data.conjured[0].calc.flatFooted], [7, 1, ffBefore + 2]);
  const old = new Character({ ...saved, conjured: undefined });
  check('a document saved before the block existed grows one', !!old.data.conjured?.[0]?.calc, true);
}

/*
 * A bonus aimed at something worked out after the early stats -- a companion,
 * a skill -- reads them with their own bonuses in. Every bonus used to be
 * worked out once, before any applied, so the Mage form's Charisma read the
 * Hit Dice of a caster level that four `{spheres.cl += 1}` talents had not
 * yet raised: 12 dice on the sheet, +4 to Charisma.
 */
console.log('forwarded bonuses -- one aimed late reads the early stats with their bonuses in');
{
  const c = new Character(blankDocument({ name: 'Late', level: 12 }));
  const levels = Array.from({ length: 20 }, (_, i) => ({
    level: i + 1, talent: i === 0 ? 'Summon Companion' : null, sphere: i === 0 ? 'Conjuration' : null, notes: null,
  }));
  c.listAdd('training.magic.classes', {
    name: 'Mage', type: 'High', talentsPerLevel: null, mod1: 'Int', mod2: null, classLevelsOverride: 12, levels,
  });
  c.set('conjured.0.baseForm', 'Orb');
  const k = () => c.data.conjured[0].calc;
  const note = (text) => {
    const at = c.data.notes.length;
    c.listAdd('notes', { title: 'Test', body: text });
    return () => c.listRemove('notes', at);
  };
  c.listAdd('conjured.0.talents', {
    source: '(form)', name: 'Mage', notes: '{conjured.cha.score += floor(conjured.hd/2)}',
  });
  check('caster level 12 is 9 dice, and the Mage form gives half of them to Charisma',
    [k().hd, k().scores.cha.gear], [9, 4]);
  let drop = note('Four talents of it {spheres.cl += 4}');
  check('a caster-level bonus raises the dice, and the Charisma follows them',
    [k().level, k().hd, k().scores.cha.gear], [16, 12, 6]);
  const settled = k().scores.cha.total;
  c.recompute(); c.recompute();
  check('recomputing settles', k().scores.cha.total, settled);
  check('and so does reopening',
    new Character(JSON.parse(JSON.stringify(c.toJSON()))).data.conjured[0].calc.scores.cha.total, settled);
  drop();
  check('and it goes with the bonus', [k().hd, k().scores.cha.gear], [9, 4]);

  // The companion is read without its own bonuses for this, so a bonus
  // reading the very stat it lands on does not count itself.
  c.setItem('conjured.0.talents', 0, 'notes', '{conjured.cha.score += floor(conjured.cha.score/4)}');
  const alone = k().scores.cha.gear;
  drop = note('{spheres.cl += 4}');
  check('a companion bonus reading its own destination does not count itself', k().scores.cha.gear, alone);
  drop();

  // A name reads the companion with its bonuses, as it always has.
  c.setItem('conjured.0.talents', 0, 'notes', '{conjured.cha.score += 4} {orb_cha = conjured.cha.score}');
  drop = note('{spheres.cl += 4}');
  check('a name reading the companion sees its bonuses', c.inlineNames.orb_cha, k().scores.cha.total);
  drop();
  c.setItem('conjured.0.talents', 0, 'notes', '');

  // Skills are worked out after the early stats as well.
  drop = note('Headband {int.score += 4} and {skill.appraise += int.mod}');
  check('a skill bonus reads an ability with its bonus in',
    [c.data.abilities.int.mod, c.data.skills.find((s) => s.name === 'Appraise').forwarded], [2, 2]);
  drop();
  // A bonus aimed at an early stat still reads the sheet from before any.
  const wis = c.data.abilities.wis.score;
  drop = note('{int.score += 4} {wis.score += int.mod}');
  check('a bonus to an ability score still reads the sheet before any bonus applies', c.data.abilities.wis.score, wis);
  drop();

  // Any other early stat reads the ability scores with their bonuses in.
  const before = { ac: c.data.defenses.ac, will: c.data.saves.will.total, cha: c.data.abilities.cha.mod };
  drop = note('{cha.score += 10} {ac += cha.mod} {saves.will += cha.mod}');
  const cha = c.data.abilities.cha.mod;
  check('the bonus moved the modifier', cha, before.cha + 5);
  check('a bonus to AC reads an ability with its bonus in', c.data.defenses.ac, before.ac + cha);
  check('and so does a bonus to a save', c.data.saves.will.total, before.will + cha);
  const settledAc = c.data.defenses.ac;
  c.recompute(); c.recompute();
  check('recomputing settles it', c.data.defenses.ac, settledAc);
  const saved = JSON.parse(JSON.stringify(c.toJSON()));
  const again = new Character(saved);
  check('reopening keeps it, with nothing in Other',
    [again.data.defenses.ac, again.offsets['defenses.ac']], [settledAc, c.offsets['defenses.ac']]);
  // A document saved when the bonus read the score from before its bonuses
  // holds the lower total. It opens at the right one, not with the
  // difference taken off in Other.
  const old = structuredClone(saved);
  old.corrections = old.corrections.filter((x) => x !== 'bonus-order');
  for (const key of ['ac', 'touch', 'flatFooted']) old.defenses[key] -= 5;
  old.saves.will.total -= 5;
  const opened = new Character(old);
  check('a document saved under the old order opens with the full bonus',
    [opened.data.defenses.ac, opened.offsets['defenses.ac'], opened.data.saves.will.total],
    [settledAc, c.offsets['defenses.ac'], c.data.saves.will.total]);
  drop();
  check('and it goes with the bonus', [c.data.defenses.ac, c.data.saves.will.total], [before.ac, before.will]);
}

/*
 * A conjured companion with the Magical Companion (form) talent casts on
 * Charisma: CL half its dice, a pool of its Charisma modifier. The mage
 * archetype must take that talent and counts as a Mid-Caster: CL three
 * quarters of its dice, its dice added to the pool. The pool is a tracker
 * of its own, as the character's Spell Points are.
 */
console.log('companions -- a casting conjured companion keeps its own spell points');
{
  const c = new Character(blankDocument({ name: 'Caster', level: 12 }));
  const levels = Array.from({ length: 20 }, (_, i) => ({
    level: i + 1, talent: i === 0 ? 'Summon Companion' : null, sphere: i === 0 ? 'Conjuration' : null, notes: null,
  }));
  c.listAdd('training.magic.classes', {
    name: 'Mage', type: 'High', talentsPerLevel: null, mod1: 'Int', mod2: null, classLevelsOverride: 12, levels,
  });
  c.set('conjured.0.baseForm', 'Orb');
  const k = () => c.data.conjured[0].calc;
  const pool = (id = 'conjured') => c.trackers.find((t) => t.pool === `sp:${id}`);
  check('9 dice, and no casting without the talent', [k().hd, k().casting, pool()], [9, null, undefined]);

  c.listAdd('conjured.0.talents', {
    source: '(form)', name: 'Magical Companion', notes: '{conjured.cha.score += floor(conjured.hd/2)}',
  });
  const cha = k().scores.cha.mod;
  check('Magical Companion: CL half its dice, spell points its Charisma modifier',
    [k().casting.cl, k().casting.spellPoints], [4, cha]);
  check('readable from a formula', [c.scope().conjured.cl, c.scope().conjured.sp], [4, cha]);
  check('and a pool of its own, kept while it casts',
    [pool()?.id, pool()?.name, pool()?.max, pool()?.refresh, c.isProtectedTracker(pool()?.id)],
    ['conjured_spell_points', 'Conjured Companion Spell Points', cha, 'Daily', true]);

  c.set('conjured.0.archetypes.mage', true);
  check('the mage archetype: a Mid-Caster, its dice added to the pool',
    [k().casting.cl, k().casting.spellPoints, pool().max], [6, 9 + cha, 9 + cha]);
  check('one pool still', c.trackers.filter((t) => t.pool === 'sp:conjured').length, 1);

  // Its tradition: the drawbacks left give spell points by their row of the
  // tradition table at its 9 Hit Dice -- two drawbacks, row 2: 1 + 9/3 = 4.
  c.listAdd('conjured.0.tradition.drawbacks', 'Somatic Casting');
  c.listAdd('conjured.0.tradition.drawbacks', 'Verbal Casting');
  check('two drawbacks, no boons written: row 2 as spell points',
    [k().casting.left, k().casting.traditionSP, k().casting.spellPoints, pool().max],
    [2, 4, 9 + cha + 4, 9 + cha + 4]);
  c.listAdd('conjured.0.tradition.boons', 'Easy Focus');
  check('a boon costs two drawbacks', [k().casting.boons, k().casting.left, k().casting.traditionSP, k().casting.spellPoints],
    [1, 0, 0, 9 + cha]);
  c.listAdd('conjured.0.tradition.drawbacks', 'Card Casting x2');
  check('two more drawbacks: row 2 again', [k().casting.left, k().casting.traditionSP], [2, 4]);
  // A drawback feat costs two drawbacks too, as on the character's tradition.
  c.listAdd('conjured.0.tradition.boughtOff', 'Rainbow Efficiency [Deck]');
  check('so does a drawback feat', [k().casting.drawbacks, k().casting.boughtOff, k().casting.left, k().casting.traditionSP], [4, 1, 0, 0]);
  c.listRemove('conjured.0.tradition.boughtOff', 0);
  check('and gives them back when removed', [k().casting.left, k().casting.traditionSP], [2, 4]);
  c.listRemove('conjured.0.tradition.drawbacks', 2);
  check('a picture is kept by address', (c.set('conjured.0.image', 'https://example.test/orb.png'), c.toJSON().conjured[0].image), 'https://example.test/orb.png');
  // Back to a bare tradition for the checks below.
  c.listRemove('conjured.0.tradition.boons', 0);
  c.listRemove('conjured.0.tradition.drawbacks', 1);
  c.listRemove('conjured.0.tradition.drawbacks', 0);
  check('cleared again', [k().casting.boons, k().casting.spellPoints], [0, 9 + cha]);

  c.stepTracker(pool().id, 3);
  check('spent like any tracker', pool().current, 3);
  c.companionRest('conjured', 0);
  check('the companion’s rest refills it', pool().current, 0);
  c.stepTracker(pool().id, 2);
  c.rest('day');
  check('and so does a new day', pool().current, 0);
  // One companion rest (restCompanion in rest.js) serves both. A new day
  // leaves the pool to its own Refresh, as it does every tracker: one set to
  // weekly keeps what was spent, while the companion's hit points come back.
  c.updateTracker(pool().id, { refresh: 'Weekly' });
  c.stepTracker(pool().id, 2);
  c.data.conjured[0].hp = { ...(c.data.conjured[0].hp || {}), damage: 4 };
  c.rest('day');
  check('a new day: hit points back, a weekly pool left as it is',
    [c.data.conjured[0].hp.damage, pool().current], [0, 2]);
  c.companionRest('conjured', 0);
  check('the companion’s own rest refills it whatever its Refresh', pool().current, 0);
  c.updateTracker(pool().id, { refresh: 'Daily' });
  // Every walk over all the companions goes through companionEntries; a name
  // is matched to one ignoring case, as a formula's names are.
  const is = companionNameTest(c.data);
  check('the companions are found by id, and a name is matched ignoring case',
    [companionEntries(c.data).map(({ kind, b }) => `${kind}:${b.id}`).includes('conjured:conjured'),
      companionById(c.data, 'conjured')?.kind, companionById(c.data, 'nobody'),
      is('Conjured.cha.score'), is('conjured'), is('saves.will')],
    [true, 'conjured', null, true, true, false]);
  const back = new Character(JSON.parse(JSON.stringify(c.toJSON())));
  check('reopened, the same pool and no second',
    back.trackers.filter((t) => t.pool === 'sp:conjured').map((t) => [t.id, t.max]), [['conjured_spell_points', 9 + cha]]);

  // Its own casting tradition: a name, and drawbacks and boons as prose.
  check('a companion starts with no tradition: natural casting', c.data.conjured[0].tradition,
    { name: '', drawbacks: [], boughtOff: [], boons: [] });
  const chaBefore = k().scores.cha.total;
  c.set('conjured.0.tradition.name', 'Fey Magic');
  c.listAdd('conjured.0.tradition.drawbacks', 'Verbal Casting');
  c.listAdd('conjured.0.tradition.boons', 'Easy Focus {conjured.cha.score += 2}');
  check('a boon forwards what it grants', k().scores.cha.total, chaBefore + 2);
  check('and the spell points are left as they were', pool().max, 9 + k().scores.cha.mod);
  check('the bonus says where it came from',
    c.forwardedInto('conjured.cha.score').from.map((f) => f.where).includes('the conjured companion, tradition boon 1'),
    true);
  const saved = JSON.parse(JSON.stringify(c.toJSON()));
  check('saved and reopened, tradition and all',
    new Character(saved).data.conjured[0].tradition,
    { name: 'Fey Magic', drawbacks: ['Verbal Casting'], boughtOff: [], boons: ['Easy Focus {conjured.cha.score += 2}'] });
  delete saved.conjured[0].tradition;
  check('a companion saved before traditions grows an empty one',
    new Character(saved).data.conjured[0].tradition, { name: '', drawbacks: [], boughtOff: [], boons: [] });
  saved.conjured[0].tradition = { name: '', drawbacks: ['Verbal Casting'], boughtOff: [], boons: [], boonSP: '0' };
  check('an old split box is dropped on load', 'boonSP' in new Character(saved).data.conjured[0].tradition, false);
  c.set('conjured.0.archetypes.mage', false);
  c.setItem('conjured.0.talents', 0, 'name', 'Not yet chosen');
  check('the tradition goes quiet when the companion stops casting', k().scores.cha.total, chaBefore);
  c.setItem('conjured.0.talents', 0, 'name', 'Magical Companion');
  c.set('conjured.0.archetypes.mage', true);
  c.listRemove('conjured.0.tradition.boons', 0);

  // A second casting companion has a pool of its own, named for it.
  c.addCompanion('conjured');
  c.set('conjured.1.archetypes.mage', true);
  check('a second casting companion has its own pool',
    [pool('conjured2')?.id, pool('conjured2')?.name], ['conjured2_spell_points', 'Conjured Companion 2 Spell Points']);

  // One that stops casting keeps the tracker, which may now be removed.
  c.set('conjured.0.archetypes.mage', false);
  c.setItem('conjured.0.talents', 0, 'name', '');
  check('a companion that stops casting has no pool to keep',
    [k().casting, pool().max, c.isProtectedTracker(pool().id)], [null, 0, false]);
}

/*
 * A companion's typed boxes take a formula as readily as a number: the AC
 * buckets, CMD and CMB other, initiative, each save's misc -- and its speeds,
 * which are text ("30 ft.") until one is written as a formula.
 */
console.log('companions -- a typed box takes a formula');
{
  const c = new Character(blankDocument('companion-formulas'));
  c.set('conjured.0.levelOverride', 9);
  c.set('conjured.0.baseForm', 'Orb');
  const k = () => c.data.conjured[0].calc;
  const before = { ac: k().ac, cmd: k().cmd, will: k().saves.will.total, init: k().initiative };
  c.set('conjured.0.ac.all', 'floor(conjured.hd / 2)');
  c.set('conjured.0.saves.will.misc', '1 + 1');
  c.set('conjured.0.initBonus', 'conjured.str.mod');
  check('the sums read what each formula came to',
    [k().ac, k().cmd, k().saves.will.total, k().initiative],
    [before.ac + 3, before.cmd + 3, before.will + 2, before.init + k().scores.str.mod]);
  check('and say what that was', [k().typed['ac.all'], k().typed['saves.will.misc']],
    [{ value: 3, error: null }, { value: 2, error: null }]);
  check('the working shows the number, not the formula',
    companionBreakdown('conjured', c.data.conjured[0], 'ac').parts.find((x) => /all/.test(x.label))?.value, 3);
  c.set('conjured.0.cmbOther', 'conjured.nosuch');
  check('a broken one counts nothing and says why',
    [k().typed.cmbOther.value, /nosuch/.test(k().typed.cmbOther.error || '')], [0, true]);
  c.set('conjured.0.cmbOther', 0);

  c.listAdd('conjured.0.speeds', { type: 'Land', base: 30, bonus: 0 });
  c.listAdd('conjured.0.speeds', { type: 'Fly (good)', base: 0, bonus: '20 + 10 * floor(conjured.hd / 5)' });
  check('a speed is a row, its bonus a number or a formula, as the character\'s are',
    k().speeds.map((s) => [s.final, s.bonus, s.error]), [[30, 0, null], [30, 30, null]]);
  // A block saved with the five speed boxes reads them into rows, and keeps
  // nothing of the old shape.
  const old = JSON.parse(JSON.stringify(c.toJSON()));
  delete old.conjured[0].speeds;
  old.conjured[0].speed = {
    base: '30 ft.', fly: '60 ft. (good)', swim: '20 + 10 * floor(conjured.hd / 5)', climb: '20 ft. in trees', burrow: '',
  };
  const read = new Character(old).data.conjured[0];
  check('the old speed boxes become rows, nothing typed lost',
    [read.speeds.map((s) => [s.type, s.base, s.bonus]), read.speed, read.calc.speeds.map((s) => s.final)],
    [[['Land', 30, 0], ['Fly (good)', 60, 0], ['Swim', 0, '20 + 10 * floor(conjured.hd / 5)'], ['Climb (20 ft. in trees)', 20, 0]],
      undefined, [30, 60, 30, 20]]);

  // Every one of them is on the Formulas tab and in the audit, as the
  // character's own boxes are: by companion, with what it came to and the
  // place its go-to button opens.
  const rows = () => c.audit().filter((r) => r.id.startsWith('companion-'));
  const who = 'Conjured Companion';
  check('each box written as a formula is audited, and a number or plain text is not',
    rows().map((r) => [r.name, r.value, r.status, r.place, r.where]), [
      [`${who}: Bonus AC (all)`, 3, 'ok', 'companionCell:conjured:0:ac.all', 'the Conjured Companion tab'],
      [`${who}: Initiative bonus`, k().scores.str.mod, 'ok', 'companionCell:conjured:0:initBonus', 'the Conjured Companion tab'],
      [`${who}: Will misc`, 2, 'ok', 'companionCell:conjured:0:saves.will.misc', 'the Conjured Companion tab'],
      [`${who}: Fly (good) bonus`, 30, 'ok', 'companionCell:conjured:0:speeds.1.bonus', 'the Conjured Companion tab'],
    ]);
  c.set('conjured.0.cmdOther', '2');
  check('a number kept as text counts, and is not listed as a formula',
    [k().typed.cmdOther, rows().some((r) => r.place.endsWith(':cmdOther'))], [{ value: 2, error: null }, false]);
  c.set('conjured.0.cmbOther', 'conjured.nosuch');
  c.listAdd('conjured.0.speeds', { type: 'Swim', base: 0, bonus: 'conjured.nosuch * 2' });
  check('a broken one is a problem the Formulas tab lists, with the way to it',
    ['cmbOther', 'speeds.2.bonus'].map((p) => c.formulaProblems()
      .some((x) => x.places.some((pl) => pl.place === `companionCell:conjured:0:${p}`))), [true, true]);
  c.set('conjured.0.cmbOther', 0);
  c.listRemove('conjured.0.speeds', 2);

  const back = new Character(JSON.parse(JSON.stringify(c.toJSON())));
  check('what was typed is what is saved, and works out again on load',
    [back.data.conjured[0].ac.all, back.data.conjured[0].calc.ac], ['floor(conjured.hd / 2)', k().ac]);
}

console.log('a companion skill’s Misc takes a number or a formula');
{
  const c = new Character(blankDocument('companion-skill-misc'));
  c.set('animalCompanion.0.levelOverride', 6);
  const b = () => c.data.animalCompanion[0];
  const i = b().skills.findIndex((s) => s.name === 'Perception');
  const before = b().skills[i].total;
  c.setItem('animalCompanion.0.skills', i, 'misc', 'floor(animalCompanion.hd / 2)');
  const hd = b().calc.hd;
  check('the total reads what the formula came to', [b().skills[i].total, b().calc.typed[`skills.${i}.misc`]],
    [before + Math.floor(hd / 2), { value: Math.floor(hd / 2), error: null }]);
  check('the row keeps the formula as typed', b().skills[i].misc, 'floor(animalCompanion.hd / 2)');
  const first = b().skills[0].total;
  c.setItem('animalCompanion.0.skills', 0, 'misc', 2);
  check('a number still counts as a number, and is not a formula',
    [b().skills[0].total, b().calc.typed['skills.0.misc']], [first + 2, undefined]);
  check('it is audited, with the way to the box',
    c.audit().filter((r) => r.id.startsWith('companion-')).map((r) => [r.name, r.value, r.status, r.place]),
    [['Animal Companion: Perception misc', Math.floor(hd / 2), 'ok', `companionCell:animalCompanion:0:skills.${i}.misc`]]);
  c.setItem('animalCompanion.0.skills', 1, 'misc', 'animalCompanion.nosuch');
  check('a broken one counts nothing and is a problem the Formulas tab lists',
    [b().calc.typed['skills.1.misc'].value, c.formulaProblems()
      .some((x) => x.places.some((pl) => pl.place === 'companionCell:animalCompanion:0:skills.1.misc'))], [0, true]);
  c.setItem('animalCompanion.0.skills', 1, 'misc', 0);
  const back = new Character(JSON.parse(JSON.stringify(c.toJSON())));
  check('what was typed is what is saved, and works out again on load',
    [back.data.animalCompanion[0].skills[i].misc, back.data.animalCompanion[0].skills[i].total],
    ['floor(animalCompanion.hd / 2)', b().skills[i].total]);
}

console.log('a companion’s bonus max HP, score, attack, ranks and evolution boxes take a formula');
{
  const c = new Character(blankDocument('companion-more-formulas'));
  c.set('animalCompanion.0.levelOverride', 6);
  c.listAdd('animalCompanion.0.attacks', { type: 'Bite', damage: '1d6', crit: '20/×2', primary: null, bonus: 0, dmgBonus: 0, qualities: '' });
  const b = () => c.data.animalCompanion[0];
  const k = () => b().calc;
  const i = b().skills.findIndex((s) => s.name === 'Perception');
  const hd = k().hd;
  const before = {
    hp: k().hpMax, str: k().scores.str.total, strMod: k().scores.str.mod, attack: k().totalAttack,
    toHit: b().attacks[0].toHit, damage: b().attacks[0].damageBonus, spent: k().ranksSpent,
  };
  c.set('animalCompanion.0.hp.bonus', 'animalCompanion.hd');
  c.set('animalCompanion.0.scores.str.misc', '1 + 1');
  c.set('animalCompanion.0.attackBonus', 'floor(animalCompanion.hd / 3)');
  c.setItem('animalCompanion.0.attacks', 0, 'bonus', '0 + 1');
  c.setItem('animalCompanion.0.attacks', 0, 'dmgBonus', 'floor(animalCompanion.hd / 2)');
  c.setItem('animalCompanion.0.skills', i, 'ranks', 'animalCompanion.hd');
  const strUp = k().scores.str.mod - before.strMod;
  check('the sums read what each formula came to',
    [k().hpMax, k().scores.str.total, k().totalAttack, b().attacks[0].toHit, b().attacks[0].damageBonus,
      b().skills[i].effectiveRanks, k().ranksSpent],
    [before.hp + hd, before.str + 2, before.attack + strUp + Math.floor(hd / 3),
      before.toHit + strUp + Math.floor(hd / 3) + 1, before.damage + Math.floor(hd / 2), hd, before.spent + hd]);
  check('the rows keep the formulas as typed',
    [b().attacks[0].bonus, b().attacks[0].dmgBonus, b().skills[i].ranks],
    ['0 + 1', 'floor(animalCompanion.hd / 2)', 'animalCompanion.hd']);
  check('the working shows the numbers',
    [companionBreakdown('animalCompanion', b(), 'hp').parts.find((x) => /bonus/.test(x.label))?.value,
      companionBreakdown('animalCompanion', b(), 'attack').parts.find((x) => /attack bonus/.test(x.label))?.value],
    [hd, Math.floor(hd / 3)]);
  c.data.notes = [{ body: '{animalCompanion.skill += if(target.ranks == 0, 0, 1)}' }];
  c.recompute();
  check('a bonus reads the ranks a formula came to', c.forwardedInto('animalCompanion.skill.perception')?.total, 1);
  c.data.notes = [];

  c.set('eidolon.0.levelOverride', 5);
  const e = () => c.data.eidolon[0].calc;
  const pool = e().evoPool;
  const dex = e().scores.dex.total;
  c.set('eidolon.0.bonusEvoPoints', 'floor(eidolon.hd / 2)');
  c.set('eidolon.0.scores.dex.evo', '2 * 1');
  check('an eidolon’s Evo and bonus evolution points too',
    [e().evoPool, e().scores.dex.total], [pool + Math.floor(e().hd / 2), dex + 2]);

  const rows = c.audit().filter((r) => r.id.startsWith('companion-')).map((r) => [r.name, r.value, r.status, r.place]);
  check('each is audited, with the way to the box', rows, [
    ['Animal Companion: Bonus max HP', hd, 'ok', 'companionCell:animalCompanion:0:hp.bonus'],
    ['Animal Companion: Str misc', 2, 'ok', 'companionCell:animalCompanion:0:scores.str.misc'],
    ['Animal Companion: Attack misc', Math.floor(hd / 3), 'ok', 'companionCell:animalCompanion:0:attackBonus'],
    ['Animal Companion: Perception ranks', hd, 'ok', `companionCell:animalCompanion:0:skills.${i}.ranks`],
    ['Animal Companion: Bite attack bonus', 1, 'ok', 'companionCell:animalCompanion:0:attacks.0.bonus'],
    ['Animal Companion: Bite damage bonus', Math.floor(hd / 2), 'ok', 'companionCell:animalCompanion:0:attacks.0.dmgBonus'],
    ['Eidolon: Dex evo', 2, 'ok', 'companionCell:eidolon:0:scores.dex.evo'],
    ['Eidolon: Bonus evolution points', Math.floor(e().hd / 2), 'ok', 'companionCell:eidolon:0:bonusEvoPoints'],
  ]);
  c.setItem('animalCompanion.0.attacks', 0, 'dmgBonus', 'animalCompanion.nosuch');
  check('a broken one counts nothing and is a problem the Formulas tab lists',
    [b().attacks[0].damageBonus, c.formulaProblems()
      .some((x) => x.places.some((pl) => pl.place === 'companionCell:animalCompanion:0:attacks.0.dmgBonus'))],
    [before.damage, true]);
  c.setItem('animalCompanion.0.attacks', 0, 'dmgBonus', 'floor(animalCompanion.hd / 2)');

  const saved = JSON.parse(JSON.stringify(c.toJSON()));
  const again = new Character(saved).data;
  check('what was typed is what is saved, and works out again on load',
    [saved.animalCompanion[0].hp.bonus, saved.animalCompanion[0].attacks[0].dmgBonus, saved.animalCompanion[0].skills[i].ranks,
      again.animalCompanion[0].calc.hpMax, again.animalCompanion[0].attacks[0].toHit, again.eidolon[0].calc.evoPool],
    ['animalCompanion.hd', 'floor(animalCompanion.hd / 2)', 'animalCompanion.hd',
      k().hpMax, b().attacks[0].toHit, e().evoPool]);
  check('and saves no worked-out numbers on the rows',
    ['toHit', 'damageBonus', 'effectiveRanks'].some((key) => key in saved.animalCompanion[0].attacks[0]
      || key in saved.animalCompanion[0].skills[i]), false);
}

/*
 * A conjured companion's feats are slots: one per odd Hit Die, then a slot
 * for each bonus feat. They are drawn whether or not a row is stored, and a
 * feat typed into one stores the list up to it.
 */
console.log('companions -- a conjured companion has a feat slot per odd Hit Die');
{
  const c = new Character(blankDocument({ name: 'Slots', level: 12 }));
  const levels = Array.from({ length: 20 }, (_, i) => ({
    level: i + 1, talent: i === 0 ? 'Summon Companion' : null, sphere: i === 0 ? 'Conjuration' : null, notes: null,
  }));
  c.listAdd('training.magic.classes', {
    name: 'Mage', type: 'High', talentsPerLevel: null, mod1: 'Int', mod2: null, classLevelsOverride: 12, levels,
  });
  const b = () => c.data.conjured[0];
  check('9 dice is five slots, and nothing stored', [b().calc.hd, b().calc.featSlots, b().feats.length], [9, 5, 0]);
  check('open slots do not make an untouched companion one in use', c.systemTabsInUse().conjured, false);
  c.setItem('conjured.0.feats', 2, 'name', 'Power Attack');
  check('a feat typed into the 5 HD slot stores the list up to it',
    b().feats.map((f) => f.name), ['', '', 'Power Attack']);
  c.setItem('conjured.0.feats', 5, 'name', 'Toughness');
  check('and a write past the last slot goes nowhere', b().feats.length, 3);
  c.set('conjured.0.bonusFeats', 'floor(conjured.hd / 4)');
  check('bonus feats add slots, and take a formula', [b().calc.bonusFeats, b().calc.featSlots], [2, 7]);
  c.setItem('conjured.0.feats', 5, 'name', 'Toughness');
  check('so the first bonus slot takes one now', [b().feats.length, b().feats[5].name], [6, 'Toughness']);
  check('and both count against the slots', [b().calc.featsTaken, b().calc.featSlots], [2, 7]);
}

console.log('companions -- a minionmancer keeps more than one of a kind');
{
  const c = new Character(blankDocument('minion-test'));
  c.set('eidolon.0.levelOverride', 12);
  const second = c.addCompanion('eidolon');
  check('the second block arrives with its own stable id', [c.data.eidolon.length, second.id], [2, 'eidolon2']);
  c.set('eidolon.1.name', 'Brutus');
  c.set('eidolon.1.levelOverride', 5);
  check('each level is its own', [c.data.eidolon[0].calc.hd, c.data.eidolon[1].calc.hd], [9, 4]);

  // Reading: each companion reads under its own id -- the bare kind name for
  // the first of the kind, which is every formula written before a character
  // could keep several, and eidolon2 for the next.
  const s = c.scope();
  check('the first of a kind reads under the bare kind name', s.eidolon.hd, 9);
  check('the next under the kind with a number', s.eidolon2.hd, 4);
  check('the id names validate', ['eidolon2.hp', 'eidolon2.str.mod']
    .every((n) => c.scopeNames().includes(n)), true);
  check('and there is no second spelling', [s.companion, c.scopeNames().some((n) => n.startsWith('companion.'))],
    [undefined, false]);
  check('the destinations name the creature and its id',
    c.forwardTargets().list.find((t) => t.name === 'eidolon2.ac.total')?.label, 'Brutus (eidolon2): Armor class');

  // Aiming: by id at the second, by the bare name at the first -- each lands
  // on its own creature and nothing else.
  const ac0 = c.data.eidolon[0].calc.ac;
  const ac1 = c.data.eidolon[1].calc.ac;
  c.listAdd('eidolon.1.slotless', { name: 'Amulet', cost: 0, worn: true, effect: '{eidolon2.ac.total += 2 as natural}' });
  check('a bonus aimed by id lands on that companion alone',
    [c.data.eidolon[0].calc.ac, c.data.eidolon[1].calc.ac], [ac0, ac1 + 2]);
  c.listAdd('eidolon.0.slotless', { name: 'Ring', cost: 0, worn: true, effect: '{eidolon.ac.total += 1 as dodge}' });
  check('a bare-name bonus lands on the first alone',
    [c.data.eidolon[0].calc.ac, c.data.eidolon[1].calc.ac], [ac0 + 1, ac1 + 2]);

  // Damage, healing and the roller all say which of the kind they mean.
  c.companionDamage('eidolon', 1, 7);
  check('damage by index hits that companion alone',
    [c.data.eidolon[0].hp.damage, c.data.eidolon[1].hp.damage], [0, 7]);
  check('the roller answers for the second as eidolon:1',
    rollSpec(c.data, 'eidolon:1', 'init')?.name?.includes('Brutus'), true);
  check('and the bare kind still means the first',
    rollSpec(c.data, 'eidolon', 'init')?.name?.includes('Brutus'), false);

  // A second companion of any kind lights the kind's tab.
  check('a named second familiar counts as in use', (() => {
    c.addCompanion('familiar');
    c.set('familiar.1.name', 'Wisp');
    return c.systemTabsInUse().familiar;
  })(), true);
  check('ids stay unique across every kind', c.addCompanion('eidolon').id, 'eidolon3');

  // Only what was typed is saved, for every block, and it all comes back.
  const saved = JSON.parse(JSON.stringify(c.toJSON()));
  check('each block saves without its derived half',
    [saved.eidolon.length, saved.eidolon[0].calc, saved.eidolon[1].calc], [3, undefined, undefined]);
  const back = new Character(saved);
  check('and comes back whole', [back.data.eidolon[1].name, back.data.eidolon[1].id,
    back.data.eidolon[1].calc.hd, back.data.eidolon[1].calc.ac], ['Brutus', 'eidolon2', 4, ac1 + 2]);

  // An id is the creature's for good. Reordering the list moves nothing, and
  // removing the first does not promote the next into its name: the bare
  // name goes with the block that carried it, and the amulet aimed at Brutus
  // is still Brutus's.
  back.listMove('eidolon', 1, -1);
  check('reordering moves no id', [back.data.eidolon[0].id, back.scope().eidolon.hd, back.scope().eidolon2.hd],
    ['eidolon2', 9, 4]);
  back.listMove('eidolon', 0, 1);
  back.listRemove('eidolon', 0);
  check('the survivor keeps its id and its bonus, and the bare name goes with the block that had it',
    [back.data.eidolon[0].name, back.data.eidolon[0].id, back.scope().eidolon2.hd, back.scope().eidolon,
      back.data.eidolon[0].calc.ac],
    ['Brutus', 'eidolon2', 4, undefined, ac1 + 2]);
  // The lowest free id is coined for the next one, the bare name included.
  check('a new one takes the lowest free id', back.addCompanion('eidolon').id, 'eidolon');
}

console.log('alternate training -- the primordia spelling migrates and nothing is lost');
{
  // What every document saved before the rename looks like: the block under
  // the old server's name, the choice off on the identity block, and a saved
  // tab bar keyed by the old tab id.
  const doc = blankDocument('alt-training-migration');
  doc.identity.primordiaTechnique = 'Light Body';
  doc.primordia = { picks: { 1: '(run)', 7: 'Swim package' }, alt: {}, notes: 'old note' };
  doc.uiPrefs = {
    tabOrder: ['overview', 'primordia'],
    hiddenTabs: { primordia: true },
    tabColors: { primordia: '#123456' },
  };
  const c = new Character(doc);
  check('the block and the choice fold into altTraining',
    [c.data.altTraining.technique, c.data.altTraining.picks[1], c.data.altTraining.notes],
    ['Light Body', '(run)', 'old note']);
  check('the old spellings are gone',
    [c.data.primordia, c.data.identity.primordiaTechnique], [undefined, undefined]);
  check('the saved tab bar follows the tab', c.data.uiPrefs.tabOrder, ['overview', 'altTraining']);
  check('so do its hidden flag and colour',
    [c.data.uiPrefs.hiddenTabs.altTraining, c.data.uiPrefs.tabColors.altTraining], [true, '#123456']);
  // The one check in this suite that needs the *techniques* pack rather than
  // just the ladder shape, and that pack is not shipped -- see `packFolder`.
  // Everything below it works from `setAltTrainingTables` directly and holds
  // either way, which is why this is the only line that has to stand down.
  if (hasAltTraining) {
    check('and the ladder still computes off the pack', c.data.altTraining.calc.technique, 'Light Body');
  }
  const saved = JSON.parse(JSON.stringify(c.toJSON()));
  check('a save writes only the new spelling',
    ['primordia' in saved, saved.altTraining.technique], [false, 'Light Body']);

  // The catalogue is a pack's now: with none registered the tab stands, the
  // ladder shape holds its default, and nothing written is lost.
  setAltTrainingTables({});
  const bare = new Character(JSON.parse(JSON.stringify(saved)));
  check('no pack: the technique is kept but unknown',
    [bare.data.altTraining.technique, bare.data.altTraining.calc.technique, bare.data.altTraining.calc.unknown],
    ['Light Body', null, true]);
  check('and the ladder rows still stand on the default shape',
    bare.data.altTraining.calc.rows.map((r) => r.level), [1, 3, 5, 7, 9, 11, 13, 15, 17, 19]);
  setAltTrainingTables(merged.altTraining);
}

console.log('tabs -- a player names a tab their own way; the original is kept');
{
  const c = new Character(blankDocument('tab-name-test'));
  check('no name by default', c.tabName('trackers'), null);
  c.setTabName('trackers', '  Ki & Grudges ');
  check('stored trimmed', c.tabName('trackers'), 'Ki & Grudges');
  const back = new Character(JSON.parse(JSON.stringify(c.toJSON())));
  check('survives a round trip', back.tabName('trackers'), 'Ki & Grudges');
  c.setTabName('trackers', '   ');
  check('blank gives the name back', c.tabName('trackers'), null);
  // A worksheet's own rename carries the player's label with it, the same
  // way its colour and its place on the bar already travel.
  const t = c.addSystemTab('Ledger');
  c.setTabName(`sys:${t.name}`, 'The Books');
  c.renameSystemTab(c.data.sheetTabs.findIndex((x) => x.name === t.name), 'Ledger II');
  check('the label follows a worksheet rename', c.tabName('sys:Ledger II'), 'The Books');
  check('and leaves nothing behind', c.tabName('sys:Ledger'), null);
}

/*
 * `target` in forwarded bonuses, and skill.<name>.ranks.
 *
 * "A -2 penalty on skill checks for skills with which you are untrained"
 * needs a per-skill condition: `{skill -= 2}` also hits trained skills, and
 * before this no formula could read a skill's ranks. Built from a blank
 * document rather than a fixture because no roster character uses it yet,
 * and so it runs in every checkout.
 */
console.log('\ntarget in forwarded bonuses, and skill ranks');
{
  const { eachLine, eachShown, tokenScope, tokenTitle } = await import('../app/js/ui/prose.js');
  const c = new Character(blankDocument({ name: 'Meticulous', level: 12 }));
  const skill = (n) => c.data.skills.find((s) => s.name === n);
  const buy = (n, ranks) => { skill(n).rankSources.bought = ranks; };
  const write = (body) => { c.data.notes = [{ body }]; c.recompute(); };
  buy('Acrobatics', 2);
  skill('Acrobatics').classSkill = true;
  buy('Bluff', 10);
  c.recompute();
  const base = (n) => skill(n).bonus - (skill(n).forwarded || 0);

  // The ranks are readable by name, and the name goes on reading the total.
  const scope = c.scope();
  check('a skill still reads as its total', resolvePath(scope, 'skill.acrobatics'), skill('Acrobatics').bonus);
  check('its ranks and class-skill mark hang off it',
    [resolvePath(scope, 'skill.acrobatics.ranks'), resolvePath(scope, 'skill.acrobatics.classSkill')], [2, 1]);
  check('and are among the names a formula may use',
    ['skill.bluff.ranks', 'skill.bluff.classSkill'].every((n) => c.scopeNames().includes(n)), true);
  check('Skill Focus, written against its own ranks',
    evaluateFormula('if(skill.bluff.ranks >= 10, 6, 3)', scope), 6);
  write('{skill.bluff.ranks += 1}');
  check('ranks are read, not sent to',
    /a value you can read, but the sheet has nowhere to put a bonus/.test(c.contributions.errors[0]?.error), true);

  // Meticulous, as the drawback says it.
  const climb = base('Climb');
  write('Meticulous {skill -= if(target.ranks == 0, 2, 0)}');
  check('an untrained skill takes the penalty', skill('Climb').bonus, climb - 2);
  check('a trained one does not', [skill('Acrobatics').forwarded, skill('Bluff').forwarded], [0, 0]);
  check('and nothing is reported as wrong', c.contributions.errors, []);
  const entry = c.contributions.entries[0];
  check('the bonus keeps what each skill got',
    [entry.values['skill.climb'], entry.values['skill.bluff']], [-2, 0]);
  check('and the one number its sentence shows is the penalty', entry.value, -2);
  check('the skill names the rule that took the two',
    c.forwardedInto('skill.climb').from.map((f) => [f.value, f.expr]), [[-2, 'if(target.ranks == 0, 2, 0)']]);
  check('a trained skill shows nothing arriving', c.forwardedInto('skill.bluff'), null);

  // The ranks are settled before the prose is read, so the first rank bought
  // takes the penalty off in the same edit rather than the one after.
  buy('Climb', 1);
  c.recompute();
  check('buying a rank lifts it at once', skill('Climb').forwarded, 0);
  buy('Climb', 0);
  c.recompute();
  check('and selling it back puts it on again', skill('Climb').forwarded, -2);

  const settled = c.data.skills.map((s) => s.bonus);
  c.recompute(); c.recompute();
  check('recomputing settles', c.data.skills.map((s) => s.bonus), settled);
  check('and so does reopening -- neither absorbed nor doubled',
    new Character(JSON.parse(JSON.stringify(c.toJSON()))).data.skills.map((s) => s.bonus), settled);

  // What the sentence says, and what hovering it says.
  const seg = c.renderProse(c.data.notes[0].body).find((s) => s.kind === 'push');
  check('the sentence shows the penalty', eachShown(seg), '-2');
  check('the tooltip lists amounts per destination, +0 last',
    /^-2 to Appraise, .+ and \d+ more; \+0 to Acrobatics and Bluff$/.test(eachLine(c, seg)), true);
  check('and works it out on one of them',
    /on Appraise: if\(target\.ranks == 0, 2, 0\) {2}= {2}if\(0 == 0, 2, 0\) {2}= {2}2/.test(
      tokenTitle(c, seg, tokenScope(c, null))), true);

  // Two destinations, two amounts: Deceitful, +2 or +4 at 10 ranks.
  write('Deceitful {skill.bluff, skill.disguise += if(target.ranks >= 10, 4, 2)}');
  check('each destination gets its own amount', [skill('Bluff').forwarded, skill('Disguise').forwarded], [4, 2]);
  check('and the sentence shows both', eachShown(c.renderProse(c.data.notes[0].body)[1]), '+4 / +2');

  // Mistakes, told apart, each said once.
  write('{skill.bluff, saves.will += target.ranks}');
  check('a part one destination lacks errors there and still applies to the other',
    [skill('Bluff').forwarded, c.forwardedInto('saves.will')], [10, null]);
  check('saying what the save has instead',
    /^A saving throw has no "ranks"\. Available: .*target\.base/.test(c.contributions.errors[0]?.error), true);
  check('and the bonus as a whole still works', c.contributions.entries[0].error, null);
  write('{skill -= if(target.rank == 0, 2, 0)}');
  check('a misspelt part is one complaint, not one per skill', c.contributions.errors.map((e) => e.error),
    ['A skill has no "rank". Available: target.ranks and target.classSkill.']);
  check('moves nothing', skill('Climb').forwarded, 0);
  check('and is listed with the bonuses that go nowhere',
    c.formulaProblems().some((p) => p.kind === 'misdirected' && /no "rank"/.test(p.detail)), true);
  write('{skill.bluff += target}');
  check('a skill has no total of its own to give a bonus aimed at it',
    /calculated after bonuses are applied/.test(c.contributions.errors[0]?.error), true);

  // A destination totalled before the prose gives its own number, as it stood
  // before any bonus arrived -- so a bonus reading it cannot chase itself.
  c.data.hp.initMisc = 3;
  write('{initiative += target} {str.score += if(target.mod < 1, 2, 0)} {saves -= if(target.base == 0, 1, 0)}');
  const init = c.data.hp.initiative;
  const str = c.data.abilities.str.score;
  check('target is the destination\'s pre-bonus value', init, 6);
  check('a part beside it reads before the bonus too, so the +2 stays', str, 12);
  check('and a save reads its own base', c.forwardedInto('saves.will')?.total, -1);
  c.recompute(); c.recompute(); c.recompute();
  check('none of them chases itself', [c.data.hp.initiative, c.data.abilities.str.score], [init, str]);
  const reopened = new Character(JSON.parse(JSON.stringify(c.toJSON())));
  check('not even across a reopen', [reopened.data.hp.initiative, reopened.data.abilities.str.score], [init, str]);
  c.data.hp.initMisc = 0;

  // A total's Other column is measured afresh on every reopen, so `target`
  // reads the total without it -- or a bonus doubling its own save would read
  // a column the measurement had not finished with, and reopen with it gone.
  write('');
  c.setOffset('saves.will.total', 2);
  const willOwn = c.data.saves.will.total - 2;   // what the sheet works out itself
  write('{saves.will += target}');
  const will = c.data.saves.will.total;
  check('target leaves the Other column out', c.forwardedInto('saves.will')?.total, willOwn);
  check('and a save reading itself reopens as it was saved',
    new Character(JSON.parse(JSON.stringify(c.toJSON()))).data.saves.will.total, will);
  c.setOffset('saves.will.total', 0);

  // A weapon offers what is written on its row.
  c.listAdd('equipment.weapons', { name: 'Greatsword', attackType: 'Melee', dice: '2d6', handedness: 'Two-Handed', enhancement: 1 });
  c.listAdd('equipment.weapons', { name: 'Longsword', attackType: 'Melee', dice: '1d8', handedness: 'One-Handed' });
  write('Power Attack {weapon.melee.damage += if(target.twoHanded, 3, 2)} {weapon.attack += target.enhancement}');
  check('a two-handed weapon gets the larger share',
    [c.forwardedInto('weapon.0.damage')?.total, c.forwardedInto('weapon.1.damage')?.total], [3, 2]);
  check('and a +1 weapon its enhancement', [c.forwardedInto('weapon.0.attack')?.total, c.forwardedInto('weapon.1.attack')], [1, null]);

  // A familiar's skill reads its own ranks, or its master's where higher.
  c.data.familiar[0].name = 'Pip';
  write('{familiar.skill -= if(target.ranks == 0, 2, 0)}');
  check('a familiar borrows its master\'s ranks', c.forwardedInto('familiar.skill.acrobatics'), null);
  check('and is untrained where the master is', c.forwardedInto('familiar.skill.appraise')?.total, -2);
  c.data.familiar[0].name = '';

  // Outside a bonus there is nothing for it to mean, and it says so.
  write('Shown {= target.ranks} and named {my.x = target}');
  check('a shown value or a name is told where target belongs',
    c.renderProse(c.data.notes[0].body).filter((s) => s.kind !== 'text')
      .every((s) => /only defined inside a forwarded bonus/.test(s.error)), true);
  check('and Needs attention says which kind of field it lives in',
    c.formulaProblems().some((p) => p.kind === 'orphan' && p.name === 'target.ranks' && /forwarded bonus/.test(p.detail)), true);
  {
    // The two tabs that draw every formula's working must draw these too.
    const admin = await import('../app/js/ui/panels/admin.js');
    const ctx = { formulaDraft: '', formulaQuery: '', formulaValueQuery: '', formulaTargetQuery: '', formulaRefOpen: true, tab: 'formulas' };
    let drawn = true;
    try { admin.renderFormulaPanel(c, ctx); admin.renderAuditPanel(c, ctx); } catch { drawn = false; }
    check('the Formulas tab and the audit still draw', drawn, true);
  }
  write('{target = 5} {skill -= if(target.ranks == 0, 2, 0)}');
  check('target cannot be a name of your own', c.formulaProblems().some((p) => p.kind === 'shadow' && p.name === 'target'), true);
  check('and the bonus still reads its destination', skill('Appraise').forwarded, -2);

  // A tracker's note may carry one too, and the audit does not mistake
  // `target` for a name nothing defines.
  c.data.notes = [];
  const t = c.addTracker({ name: 'Focus', maxFormula: '3', note: 'While focused {skill += if(target.classSkill, 1, 0)}' });
  check('a note forwards it like any prose', skill('Acrobatics').forwarded, 1);
  check('and its audit row reads it as a bonus, not an unknown',
    c.audit().filter((r) => String(r.id).startsWith(`${t.id}:note`)).map((r) => [r.status, r.value]), [['ok', 1]]);
  c.removeTracker(t.id);
}

console.log('a range whose formula fails holds still under a forwarded bonus');
{
  // A failed formula used to leave last pass's number in place and add the
  // bonus on top of it again, so the range grew by the bonus every recompute
  // -- and was saved that way.
  const c = new Character(blankDocument({ name: 'Grit', level: 3 }));
  c.addTracker({ name: 'Grit', maxFormula: 'floor(', minFormula: 'ceil(' });
  c.data.notes = [{ body: '{tracker.grit.max += 2} {tracker.grit.min -= 1}' }];
  const grit = () => c.trackers.find((t) => t.id === 'grit');
  c.recompute();
  const first = [grit().max, grit().min];
  c.recompute();
  c.recompute();
  check('the bonus is all a broken max and min come to', first, [2, -1]);
  check('and they stay there', [grit().max, grit().min], first);
  check('the formula is still reported as broken', /max: .*min: /.test(grit().error || ''), true);
}

console.log('a value typed into a tracker stays inside its range');
{
  const c = new Character(blankDocument({ name: 'Pool', level: 3 }));
  c.addTracker({ name: 'Focus', maxFormula: '5' });
  const id = c.trackers.find((t) => t.name === 'Focus').id;
  c.updateTracker(id, { current: 99 });
  const high = c.trackers.find((t) => t.id === id).current;
  c.updateTracker(id, { current: -3 });
  const low = c.trackers.find((t) => t.id === id).current;
  c.updateTracker(id, { current: 2 });
  check('typed past either end, it stops at the end; inside, it is what was typed',
    [high, low, c.trackers.find((t) => t.id === id).current], [5, 0, 2]);
}

console.log('a customized weapon\'s "then at" is read the way a talent ladder\'s is');
{
  // A typo is read the way a talent ladder reads one: it adds nothing. Read
  // as a feature column reads it, "11, 1x" granted every level up to 5.
  check('a "then at" that is not a rule adds nothing to the start',
    [trackCount({ start: 3, gainsAt: '11, 1x' }, 5), trackCount({ start: 3, gainsAt: '11, 1x' }, 20)], [3, 3]);
  check('a blank one is the start alone, and a good one still counts',
    [trackCount({ start: 3, gainsAt: '' }, 20), trackCount({ start: 3, gainsAt: '11, 19' }, 19)], [3, 5]);
}

console.log('sphere bonus skill ranks pay on a character built here, not only on an import');
{
  // The rows used to exist only where the workbook converter wrote them, so a
  // character started in the app had none and its sphere ranks never paid.
  const c = new Character(blankDocument({ name: 'Scout', level: 5 }));
  c.listAdd('training.combat.classes', {
    name: 'Sentinel', type: 'Expert', talentsPerLevel: 'Expert', mod1: null, mod2: null, classLevelsOverride: 5,
    levels: Array.from({ length: 20 }, (_, i) => ({ level: i + 1, talent: null, sphere: null, notes: null })),
  });
  c.setItem('training.combat.classes.0.levels', 0, 'sphere', 'Scout');
  c.setItem('training.combat.classes.0.levels', 0, 'talent', 'Scout sphere');
  const stealth = c.trainingSkillRanks.find((r) => r.skill === 'Stealth');
  const skill = c.data.skills.find((s) => s.name === 'Stealth');
  check('every row of the table is there', c.trainingSkillRanks.length, 17);
  check('the Scout sphere pays Stealth its ranks', [stealth?.state, stealth?.current], ['met', 5]);
  check('and the skill has them', skill?.sphereRanks, 5);
  const off = c.trainingSkillRanks.findIndex((r) => r.skill === 'Stealth');
  c.setItem('training.combat.skillRanks', off, 'enabled', false);
  check('a row switched off pays nothing', c.data.skills.find((s) => s.name === 'Stealth')?.sphereRanks, 0);
}

console.log('two martial spheres feeding one skill stack their ranks, within the level cap');
{
  // Leadership and Warleader both pay Diplomacy. Guile's "do not stack, take
  // a competence bonus" is guile's own rule; martial spheres add.
  const c = new Character(blankDocument({ name: 'Captain', level: 12 }));
  c.listAdd('training.combat.classes', {
    name: 'Commander', type: 'Expert', talentsPerLevel: 'Expert', mod1: null, mod2: null, classLevelsOverride: 12,
    levels: Array.from({ length: 20 }, (_, i) => ({ level: i + 1, talent: null, sphere: null, notes: null })),
  });
  c.setItem('training.combat.classes.0.levels', 0, 'sphere', 'Leadership');
  c.setItem('training.combat.classes.0.levels', 0, 'talent', 'Leadership sphere');
  const dip = () => c.trainingSkillRanks.find((r) => r.skill === 'Diplomacy')?.current;
  check('one talent in Leadership is 5 ranks', dip(), 5);
  c.setItem('training.combat.classes.0.levels', 1, 'sphere', 'Warleader');
  c.setItem('training.combat.classes.0.levels', 1, 'talent', 'Warleader sphere');
  check('one in Warleader as well adds its 5', dip(), 10);
  c.setItem('training.combat.classes.0.levels', 2, 'sphere', 'Warleader');
  c.setItem('training.combat.classes.0.levels', 2, 'talent', 'Another');
  check('and a third stops at the level', dip(), 12);
  check('the skill has them, no competence bonus', [c.data.skills.find((s) => s.name === 'Diplomacy')?.sphereRanks,
    c.data.skills.find((s) => s.name === 'Diplomacy')?.competence], [12, 0]);
}

console.log('a tally counts only what the character has at the level they are');
{
  // Planned talents past the character's level, and talents typed in a row
  // the class does not grant, used to count on the sphere sides.
  const c = new Character(blankDocument({ name: 'Planner', level: 4 }));
  c.listAdd('training.magic.classes', {
    name: 'Incanter', type: 'High', talentsPerLevel: null, mod1: 'Int', mod2: null, classLevelsOverride: 20,
    levels: Array.from({ length: 20 }, (_, i) => ({ level: i + 1, talent: null, sphere: null, notes: null })),
  });
  const rows = () => c.data.training.magic.classes[0].levels;
  c.setItem('training.magic.classes.0.levels', 0, 'sphere', 'Dark');
  c.setItem('training.magic.classes.0.levels', 0, 'talent', 'Dark Sphere');
  c.setItem('training.magic.classes.0.levels', 9, 'sphere', 'Dark');
  c.setItem('training.magic.classes.0.levels', 9, 'talent', 'Planned for 10th');
  check('a talent planned at 10th does not count at 4th', c.data.training.magic.tally.Dark, 1);
  check('the row says it is future', rows()[9].future, true);
  c.set('identity.level', 10);
  check('at 10th it does', c.data.training.magic.tally.Dark, 2);
  // A greyed row: one the class's rate does not grant a talent at.
  c.set('training.magic.classes.0.talentsPerLevel', 'Proficient');
  const ungranted = rows().findIndex((lv) => !lv.granted && !lv.future);
  if (ungranted >= 0) {
    c.setItem('training.magic.classes.0.levels', ungranted, 'sphere', 'Dark');
    c.setItem('training.magic.classes.0.levels', ungranted, 'talent', 'Typed in a greyed row');
    check('a talent in a row the class does not grant does not count',
      c.data.training.magic.tally.Dark, rows().filter((lv) => lv.sphere === 'Dark' && lv.granted && !lv.future).length);
  } else check('a Proficient class leaves some row ungranted', ungranted >= 0, true);
}

console.log('a guile tradition’s adroit talents count only at adroit rank');
{
  const c = new Character(blankDocument({ name: 'Operative', level: 5 }));
  c.set('training.guile.tradition.rank', 'Competent');
  c.listAdd('training.guile.tradition.entries', { talent: 'Sneaky', sphere: 'Stealth', adroit: false });
  c.listAdd('training.guile.tradition.entries', { talent: 'Sneakier', sphere: 'Stealth', adroit: true });
  const stealth = () => guileTally(c.data.training.guile).Stealth || 0;
  check('competent: the adroit entry is greyed and not counted', stealth(), 1);
  c.set('training.guile.tradition.rank', 'Adroit');
  check('adroit: it counts', stealth(), 2);
}

console.log('a blended class\'s talents are read once, though the class sits on two sides');
{
  // The pair shares one list of levels, so a walk over both sides meets every
  // talent twice. The formula walk was the one that did not skip the mirror,
  // and a bonus written in a pooled talent landed twice.
  const c = new Character(blankDocument({ name: 'Twin', level: 5 }));
  c.listAdd('training.magic.classes', {
    name: 'Hedgewitch', type: 'Mid', talentsPerLevel: null, mod1: 'Wis', mod2: null, classLevelsOverride: 5,
    levels: Array.from({ length: 20 }, (_, i) => ({ level: i + 1, talent: null, sphere: null, notes: null })),
  });
  c.setBlended('magic', 0, true);
  check('the pair shares one pool', c.data.training.combat.classes[0]?.levels === c.data.training.magic.classes[0].levels, true);
  const will = c.data.saves.will.total;
  c.setItem('training.magic.classes.0.levels', 0, 'talent', 'Warded {saves.will += 2}');
  check('a bonus in a pooled talent counts once', c.data.saves.will.total - will, 2);
  c.setItem('training.magic.classes.0.levels', 1, 'talent', 'Named {ward = 3}');
  check('and a name defined there is defined once', (c.inlineDuplicates || []).map((d) => d.name), []);
}

console.log('renaming a class onto another side\'s class does not take over its talents');
{
  // Pairing shares one list of rows, and it used to happen to any two blocks
  // that came to share a name -- so renaming the martial class to the magic
  // one's name replaced the magic talents with the martial ones.
  const levels = (sphere, talent) => Array.from({ length: 20 }, (_, i) => ({
    level: i + 1, talent: i === 0 ? talent : null, sphere: i === 0 ? sphere : null, notes: null,
  }));
  const c = new Character(blankDocument({ name: 'Two', level: 5 }));
  c.listAdd('training.combat.classes', {
    name: 'Fighter', type: 'Expert', talentsPerLevel: 'Expert', mod1: null, mod2: null, classLevelsOverride: 5, levels: levels('Boxing', 'Jab'),
  });
  c.listAdd('training.magic.classes', {
    name: 'Mage', type: 'High', talentsPerLevel: null, mod1: 'Int', mod2: null, classLevelsOverride: 5, levels: levels('Destruction', 'Fire Blast'),
  });
  const magicTalent = () => c.data.training.magic.classes[0].levels[0].talent;
  c.setItem('training.combat.classes', 0, 'name', 'Mage');
  check('the magic class keeps its own talent', magicTalent(), 'Fire Blast');
  check('and the two are not made one pool', c.blendedClasses().length, 0);
  c.setItem('training.combat.classes', 0, 'name', 'Fighter');
  c.setItem('training.combat.classes.0.levels', 1, 'talent', 'Hook');
  check('renamed back, each is still its own', [magicTalent(), c.data.training.magic.classes[0].levels[1].talent], ['Fire Blast', null]);

  // A class added with nothing written in it and named after the magic one
  // is asking to be paired -- and the pool it joins is the magic one.
  c.listAdd('training.combat.classes', {
    name: 'Mage', type: 'Expert', talentsPerLevel: 'Expert', mod1: null, mod2: null, classLevelsOverride: 5, levels: levels(null, null),
  });
  check('a blank class named like the magic one pairs with it', c.blendedClasses().map((p) => p.name), ['Mage']);
  check('and the talents in the pool are the magic ones', [magicTalent(), c.data.training.combat.classes[1].levels[0].talent], ['Fire Blast', 'Fire Blast']);
}

console.log('a poor save is a third of the level, and never one short');
{
  // Six thirds added in floating point came to 1.999..., which floored to 1.
  const poor = (n) => gestaltSaveBase(Array(n).fill(false), false);
  check('poor saves at 6th, 15th and 18th are +2, +5 and +6', [poor(6), poor(15), poor(18)], [2, 5, 6]);
  check('every level from 1st to 20th is a third of it, rounded down',
    Array.from({ length: 20 }, (_, i) => poor(i + 1)), Array.from({ length: 20 }, (_, i) => Math.floor((i + 1) / 3)));
  check('a good save is untouched', gestaltSaveBase(Array(6).fill(true), true), 5);
}

console.log('the same ability in both psionic slots counts once');
{
  const c = new Character(blankDocument({ name: 'Mind', level: 10 }));
  c.set('statsBuild.int.untyped', (Number(c.data.statsBuild.int.untyped) || 0) + (18 - c.data.abilities.int.tempScore));
  check('Int 18 is a +4 modifier', c.data.abilities.int.totalMod, 4);
  c.listAdd('psionics.classes', {
    name: 'Psion', stat: 'Int', stat2: 'Int', curveTotal: 343, manifesterLevelOverride: 10, powers: [],
  });
  const psion = () => c.data.psionics.classes[0];
  check('Int and Int is Int: half of +4 per level, once', psion().abilityPoints, 20);
  c.setItem('psionics.classes', 0, 'stat2', '');
  check('the same as Int alone', psion().abilityPoints, 20);
}

console.log('size on an attack roll is the AC modifier, and on CMB the other way round');
{
  const c = new Character(blankDocument({ name: 'Ogre', level: 3 }));
  c.listAdd('equipment.weapons', {
    name: 'Club', attackType: 'Melee', dice: '1d6', damageAbility: 'Str', abilityMult: 1,
    miscDamage: 0, miscAttack: 0, enhancement: 0, critRange: 20, critMult: 'x2', attackOffset: 0,
  });
  const read = () => [c.data.attack.totalMelee, c.data.attack.totalRanged, c.data.attack.totalCmb,
    c.data.defenses.ac, c.data.equipment.weapons[0].attackTotal];
  const medium = read();
  c.set('identity.size', 'Large');
  check('Large: -1 to melee, ranged, AC and the weapon row, +1 to CMB',
    read().map((v, i) => v - medium[i]), [-1, -1, 1, -1, -1]);
  c.set('identity.size', 'Small');
  check('Small: the other way', read().map((v, i) => v - medium[i]), [1, 1, -1, 1, 1]);
  const sum = (key) => BREAKDOWNS.get(key).build(c).reduce((n, p) => n + (Number(p.value) || 0), 0);
  check('the melee and CMB breakdowns still add up to their totals',
    [sum('melee'), sum('cmb')], [c.data.attack.totalMelee, c.data.attack.totalCmb]);
}

console.log('a sheet saved under the old size rule comes back right, and a workbook’s stays as it was');
{
  // Built here and saved Large before the fix: melee was worked out as BAB +
  // Str + 1, and saved that way. Reopened, it is -1, with no offset to show
  // for it -- not the old figure held up by an offset of +2.
  const base = blankDocument({ name: 'Old Ogre', level: 3 });
  const built = new Character(base);
  built.set('identity.size', 'Large');
  const right = built.data.attack.totalMelee;
  const saved = JSON.parse(JSON.stringify(built.toJSON()));
  delete saved.corrections;
  saved.attack.totalMelee = right + 2;
  saved.attack.totalRanged += 2;
  const reopened = new Character(saved);
  check('a sheet built here: the old +1 becomes -1, and no offset appears',
    [reopened.data.attack.totalMelee, reopened.offsets['attack.totalMelee']], [right, 0]);
  check('the fix is recorded, so it is not made twice',
    new Character(JSON.parse(JSON.stringify(reopened.toJSON()))).data.attack.totalMelee, right);

  // A workbook's total was the workbook's, and right: it stays, and its
  // offset comes out 2 smaller than it did.
  const book = JSON.parse(JSON.stringify(saved));
  delete book.source.kind;
  book.attack.totalMelee = right + 3;
  const fromBook = new Character(book);
  check('a workbook sheet keeps its own figure', [fromBook.data.attack.totalMelee, fromBook.offsets['attack.totalMelee']], [right + 3, 3]);

  // A weapon row keeps an adjustment against the figure its source printed,
  // and gives back what the fix moved, so the printed figure stands.
  const armed = JSON.parse(JSON.stringify(saved));
  armed.equipment.weapons = [{
    name: 'Greatclub', attackType: 'Melee', dice: '2d8', damageAbility: 'Str', abilityMult: 1.5,
    miscDamage: 0, miscAttack: 0, enhancement: 0, critRange: 20, critMult: 'x2', sheetAttack: 9, attackOffset: 9 - (right + 2),
  }];
  check('a printed weapon attack stands', new Character(armed).data.equipment.weapons[0].attackTotal, 9);
}

console.log('negative levels take 5 from current and total hit points alike');
{
  // They used to cap current at the drained maximum, so a wounded character
  // lost nothing to them and a dying one was never nearer death.
  const c = new Character(blankDocument({ name: 'Drained', level: 5 }));
  // A character begun here has no hit points until it has a class.
  c.setOffset('hp.total', 30);
  c.set('hp.current', c.hpState.max);
  const full = c.hpState.max;
  c.applyDamage(4);
  c.set('conditions.Energy Drain', 2);
  const hp = c.hpState;
  check('current and total both come down 10', [hp.current, hp.max], [full - 14, full - 10]);
  check('the stored figure is the undrained one', [hp.baseCurrent, hp.baseMax, c.data.hp.current], [full - 4, full, full - 4]);
  check('the meter shows the drained figure', squareLayout(c.meterSpec('hp')).lit, full - 14);
  c.applyHealing(100);
  check('healing stops at the drained maximum', [c.hpState.current, c.hpState.max], [full - 10, full - 10]);
  c.applyDamage(full - 5);
  check('and the character is dying at what is left after the drain', [c.hpState.current, c.hpState.dying], [-5, true]);
  c.set('conditions.Energy Drain', 0);
  check('restored, the 10 come back', [c.hpState.current, c.hpState.dying], [5, false]);
}

console.log('a class on the Classes table casts at the levels its saves are counted at');
{
  // The Planner used to be the only count casting read, so a Wizard 12 with
  // an empty Planner had 12th-level saves and cast as nobody at all.
  const c = new Character(blankDocument({ name: 'Tabled', level: 12 }));
  c.data.classes = [{ name: 'Wizard', hd: 6, bab: 0.5, goodFort: false, goodRef: false, goodWill: true, skillRanks: 2, levelsOverride: null }];
  c.recompute();
  c.listAdd('vancian.classes', {
    name: 'Wizard', slotType: '', stat: 'Int', stat2: '', types: '', casterLevelOverride: null, concentration: 0,
    spells: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((level) => ({ level, perDay: null, known: null })),
  });
  check('an empty Planner: every level, as the saves count it',
    [c.classLevelCount('Wizard'), c.data.vancian.classes[0].casterLevel, c.data.saves.will.base], [12, 12, 8]);
  c.data.classes[0].levelsOverride = 5;
  c.recompute();
  check('the Levels box, where one is set, for casting and saves alike',
    [c.classLevelCount('Wizard'), c.data.vancian.classes[0].casterLevel, c.scope().class.wizard.level, c.data.saves.will.base],
    [5, 5, 5, 4]);
  check('a class on neither the table nor the Planner is nobody', c.classLevelCount('Druid'), 0);
}

console.log('class levels are read through an index of the Planner, which never answers from an old one');
{
  // plannerIndex in progression.js keeps, per character, which Planner rows
  // name each class. It is checked once per recalculation and on every
  // lookup outside one, so however the Planner changes, the next read sees it.
  const c = new Character(blankDocument({ name: 'Indexed', level: 4 }));
  c.data.classes = [{ name: 'Legendary Kineticist', hd: 8, bab: 0.75, goodFort: true, goodRef: true, goodWill: false, skillRanks: 4, levelsOverride: null }];
  ['legendary kineticst', 'legendary kineticst', 'legendary kineticst', 'Fighter']
    .forEach((name, i) => { c.data.progression.levels[i].classes = [name]; });
  c.recompute();
  check('a misspelt Planner row still counts for the class',
    [c.classLevelCount('Legendary Kineticist'), plannedLevels(c, 'Legendary Kineticist', 4)], [3, [true, true, true, false]]);
  check('and no recalculation token is left behind', c.recomputing, undefined);
  c.data.progression.levels[3].classes[0] = 'Legendary Kineticist';
  check('a row edited in place is read without a recompute', c.classLevelCount('Legendary Kineticist'), 4);
  c.data.classes[0].name = 'Brawler';
  check('a class renamed on the table is read as renamed', c.classLevelCount('Brawler'), 4);
  c.recompute();
  check('and a recompute after it agrees', [c.classLevelCount('Brawler'), c.data.classes[0].gestaltLevels], [4, 4]);
}

console.log('the formula scope is built only where a formula needs it');
{
  // A stage with nothing written as a formula builds no scope (lazyScope and
  // scopeIfFormulas in scope.js), and one that has a formula builds it where
  // it always did, so what the formula reads is unchanged.
  check('evaluateAmount calls a scope function only for a formula',
    [evaluateAmount(3, () => { throw new Error('built'); }).value, evaluateAmount('level + 1', () => ({ level: 4 })).value],
    [3, 5]);
  const c = new Character(blankDocument({ name: 'Scoped', level: 5 }));
  c.recompute();
  let builds = 0;
  const own = c.scope;
  c.scope = function counted(...a) { builds++; return own.apply(this, a); };
  c.recompute();
  const plain = builds;
  c.data.skills.find((s) => s.name === 'Bluff').offset = 'floor(level / 2)';
  builds = 0;
  c.recompute();
  check('a skill Misc written as a formula builds the one scope the skills need, and reads it',
    [builds - plain, c.data.skills.find((s) => s.name === 'Bluff').miscResolved], [1, 2]);
  c.data.identity.speeds = [{ type: 'Land', base: 30, bonus: 0 }, { type: 'Fly', base: 0, bonus: 'speed.land' }];
  c.recompute();
  check('a speed formula still reads the speeds above it', c.data.identity.speeds.map((sp) => sp.final), [30, 30]);
}

console.log('the last hand-written number-or-formula fields go through evaluateAmount');
{
  // Speeds were the one formula field that did not round down; the skill
  // budget's bonus points per level were missing from the Formula Audit.
  const c = new Character(blankDocument({ name: 'Amounts', level: 9 }));
  c.data.identity.speeds = [{ type: 'Land', base: 30, bonus: '35 / 2' }];
  c.data.skillBudget = { ...(c.data.skillBudget || {}), bonusPerLevel: 'floor(level / 4)' };
  c.recompute();
  check('a speed bonus rounds down, as every formula field does',
    [c.data.identity.speeds[0].bonusNum, c.data.identity.speeds[0].final], [17, 47]);
  const row = () => c.audit().find((r) => r.id === 'skill-budget-bonus');
  check('bonus skill points per level are in the audit, with their place',
    [row()?.value, row()?.status, row()?.place, c.data.skillBudget.bonusResolved], [2, 'ok', 'skillBudget', 2]);
  c.data.skillBudget.bonusPerLevel = 'floor(';
  c.recompute();
  check('and a broken one is among the problems',
    c.formulaProblems().some((p) => p.places.some((pl) => pl.place === 'skillBudget')), true);
}

console.log('companions -- one table for where a level comes from; the character\'s names read and aim');
{
  // LEVEL_SOURCES decides a companion's level and how its working names it.
  const src = (kind, b) => levelSourceOf(kind, b)?.id;
  check('each kind\'s source, its pick, and a pick it does not offer',
    [src('familiar', { levelSource: 'class' }), src('animalCompanion', {}), src('animalCompanion', { levelSource: 'ride' }),
      src('animalCompanion', { levelSource: 'casterLevel' }), src('eidolon', { levelSource: 'ride' }),
      src('conjured', {}), src('conjured', { levelSource: 'class' }), src('conjured', { levelSource: 'handleAnimal' })],
    ['master', 'class', 'ride', 'class', 'class', 'casterLevel', 'class', 'class']);
  check('the pickers list what each kind offers, in order',
    [COMPANION_LEVEL_SOURCES.map(([id]) => id), CONJURED_LEVEL_SOURCES.map(([id]) => id)],
    [['class', 'handleAnimal', 'ride'], ['casterLevel', 'class']]);
  check('the working names the source, a pin, and never a familiar\'s pin',
    [levelSourceLabel('eidolon', { masterClass: 'Summoner', levelOverride: null }),
      levelSourceLabel('eidolon', { masterClass: 'Summoner', levelOverride: 5 }),
      levelSourceLabel('familiar', { levelOverride: 5 })],
    ['the master’s levels in Summoner', 'the level typed in', 'the master’s level']);

  // The character's spellings, beside the companion's own.
  const c = new Character(blankDocument({ name: 'Kin', level: 8 }));
  c.set('conjured.0.levelOverride', 6);
  c.set('conjured.0.baseForm', 'Orb');
  const init = c.data.conjured[0].calc.initiative;
  c.data.notes = [{ title: 'A', body: 'quick {conjured.initiative += 2}' }];
  c.recompute();
  const k = c.data.conjured[0].calc;
  check('a bonus aimed at conjured.initiative lands on its initiative', k.initiative, init + 2);
  check('and the character\'s names read the companion\'s numbers',
    ['conjured.initiative', 'conjured.saves.will', 'conjured.attack.cmb', 'conjured.hp', 'conjured.hp.current']
      .map((name) => evaluateAmount(name, c.scope()).value),
    [k.initiative, k.saves.will.total, k.cmb, k.hpMax, k.hpCurrent]);

  check('a natural attack is found singular or plural',
    ['claws', 'talon', 'Tail Slaps', 'pincer', '', 'nope'].map((n) => naturalAttack(n)?.name ?? null),
    ['Claw', 'Talons', 'Tail Slap', 'Pincers', null, null]);
}

console.log('a two-stat slot is read one way');
{
  // statKeys decides which abilities a slot holds for every reader of one:
  // the second only when it differs, names that are no ability left out.
  check('the abilities in a slot',
    [statKeys('Int', 'Wis'), statKeys('Int', 'int'), statKeys('Intelligence', ''), statKeys('', 'Cha'), statKeys('Foo', 'Foo')],
    [['int', 'wis'], ['int'], ['int'], ['cha'], []]);
}

console.log('a new weapon or class row starts from one blank');
{
  // Add weapon and an older save's simple weapon both start from blankWeapon;
  // Add class and a pack's class block both from blankClassRow.
  const doc = blankDocument({ name: 'Old', level: 3 });
  doc.weapons = [{ name: 'Old Club', type: 'melee', damage: '1d6', crit: 'x2' }];
  const c = new Character(doc);
  const club = c.data.equipment.weapons.find((w) => w.name === 'Old Club');
  check('an older save\'s weapon gets every field a new one has, keeping its own',
    [Object.keys(blankWeapon()).every((k) => k in club), club.critRange, club.dice, club.damageAbility],
    [true, 20, '1d6', null]);
  check('a class row carries its BAB override, as a pack\'s class does',
    ['babOverride', 'levelsOverride', 'systems'].every((k) => k in blankClassRow()), true);
}

console.log('a crit is read and written one way');
{
  // The weapon's damage, the Stat Block and the Roll20 copy read the
  // multiplier through critMultOf; the short lines write a threat through
  // threatText.
  check('the multiplier however it was saved, never below x2',
    [critMultOf(3), critMultOf('x3'), critMultOf('×4'), critMultOf(''), critMultOf('x1')], [3, 3, 4, 2, 2]);
  check('a threat as a short line writes it', [threatText(19, 3), threatText(20, 2)], ['19-20/x3', '20/x2']);
  check('and read back however it was printed',
    ['19-20/×3', '18–20', 'x4', '', '17-20/x1'].map(readCrit),
    [{ from: 19, mult: 3 }, { from: 18, mult: 2 }, { from: 20, mult: 4 }, { from: 20, mult: 2 }, { from: 17, mult: 2 }]);
  // What a buff does to a weapon row: one reading for the weapon cards and the Roll20 copy.
  const cs = { delta: { melee: 2, damage: 3 }, sizeSteps: 1 };
  const w = { attackType: 'Melee', sizeNow: 'Medium', calc: { baseDmgDice: { 8: 1 } } };
  const moved = weaponMoves({ identity: { size: 'Medium' } }, w, cs);
  check('a buff moves the attack and damage, and a size step the weapon\'s own dice',
    [moved.atkDelta, moved.dmgDelta, moved.grow, moved.sized.dice], [2, 3, 1, { 6: 2 }]);
  check('a row not worked out yet moves by its attack only',
    [weaponMoves({}, { attackType: 'Melee' }, cs).dmgDelta, weaponMoves({}, { attackType: 'Melee' }, cs).grow], [0, 0]);
}

console.log('a psionic class with no curve chosen manifests nothing');
{
  const c = new Character(blankDocument({ name: 'Unset', level: 8 }));
  c.set('statsBuild.int.untyped', (Number(c.data.statsBuild.int.untyped) || 0) + (18 - c.data.abilities.int.tempScore));
  c.listAdd('psionics.classes', {
    name: 'Psion', stat: 'Int', stat2: '', curveTotal: null, manifesterLevelOverride: 8, powers: [],
  });
  const p = c.data.psionics.classes[0];
  // Number(null) is 0, which is the curve of a class that never manifests,
  // and it used to pay the ability share on top of its nothing.
  check('no curve, no points, not even the ability share', [p.basePoints, p.abilityPoints, c.data.psionics.pool], [null, 0, 0]);
}

console.log('a bonus that reads power points or a caster level holds still across reopening');
{
  // The prose used to be read before power points, the Vancian and
  // manifester levels, the deck and the companions were worked out: one edit
  // behind while playing, and missing as the sheet opened -- when the offset
  // swallowed the bonus, and the next edit added it again. Will climbed by
  // the bonus every session.
  let c = new Character(blankDocument({ name: 'Climber', level: 10 }));
  c.listAdd('psionics.classes', { name: 'Psion', stat: 'Int', stat2: '', curveTotal: 343, manifesterLevelOverride: 10, powers: [] });
  c.listAdd('vancian.classes', {
    name: 'Wizard', slotType: '', stat: 'Int', stat2: '', types: '', casterLevelOverride: 9, concentration: 0,
    spells: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((level) => ({ level, perDay: null, known: null })),
  });
  c.data.notes = [{ body: '{saves.will += floor(pp.pool / 30)} {vancian.wizard.cl += 2} {my_cl = vancian.wizard.cl}' }];
  c.recompute();
  const will = c.data.saves.will.total;
  const seen = [];
  for (let i = 0; i < 3; i++) {
    c = new Character(JSON.parse(JSON.stringify(c.toJSON())));
    seen.push(c.data.saves.will.total);
    c.set('identity.player', `edit ${i}`);
    seen.push(c.data.saves.will.total);
  }
  check('reopened and edited three times, Will stays where it was', seen, Array(6).fill(will));
  check('with no offset made up for it', c.offsets['saves.will.total'], 0);
  check('the bonus is there, read off this pass’s pool', c.forwardedInto('saves.will') > 0 || c.data.saves.will.total > c.data.saves.will.base, true);
  check('a name reading a raised caster level reads it raised, as the class shows it',
    [c.inlineNames.my_cl, c.data.vancian.classes[0].casterLevel], [11, 11]);
}

console.log('a formula that comes to a fraction rounds down, in every field');
{
  // Saves, AC cells, hit-point parts and forwarded bonuses used to truncate
  // (-5/2 was -2) while a skill's Misc and the buff dials floored (-3).
  const c = new Character(blankDocument({ name: 'Rounder', level: 5 }));
  const will = c.data.saves.will.total;
  const skill = c.data.skills.find((s) => s.name === 'Bluff');
  const bluff = skill.bonus;
  c.set('saves.will.bonuses.untyped', '-5 / 2');
  c.setItem('skills', c.data.skills.indexOf(skill), 'offset', '-5 / 2');
  check('a save cell and a skill’s Misc agree: -5/2 is -3', [c.data.saves.will.total - will, skill.bonus - bluff], [-3, -3]);
  c.set('saves.will.bonuses.untyped', 0);
  c.data.notes = [{ body: '{saves.will += -5 / 2} {saves.fortitude -= 5 / 2}' }];
  const fort = c.data.saves.fortitude.total;
  c.recompute();
  check('a bonus written as -5/2 is -3; "-= 5/2" takes off the 2 it rounds down to',
    [c.data.saves.will.total - will, c.data.saves.fortitude.total - fort], [-3, -2]);
}

console.log('forwarded bonuses stack as the rulebook says');
{
  const c = new Character(blankDocument({ name: 'Stacker', level: 1 }));
  const ac0 = c.data.defenses.ac;
  const will0 = c.data.saves.will.total;
  const str0 = c.data.abilities.str.score;
  const with_ = (body) => { c.data.notes = [{ body }]; c.recompute(); };
  with_('{ac.total += 1 as dodge} {ac.total += 1 as dodge}');
  check('two dodge bonuses stack', c.data.defenses.ac - ac0, 2);
  with_('{ac.total += 1 as circumstance} {ac.total += 2 as circumstance}');
  check('two circumstance bonuses stack', c.data.defenses.ac - ac0, 3);
  with_('{ac.total += 1} {ac.total += 2 as untyped}');
  check('untyped bonuses stack', c.data.defenses.ac - ac0, 3);
  with_('{saves.will += 2 as morale} {saves.will += 1 as morale}');
  check('two morale bonuses are the larger one', c.data.saves.will.total - will0, 2);
  with_('{saves.will -= 2 as morale} {saves.will -= 1 as morale}');
  check('penalties stack, whatever their type', c.data.saves.will.total - will0, -3);
  // A column of the same type at the destination is a bonus of that type
  // too: +3 typed here, on top of ABP's +1, is a resistance column of 4.
  with_('');
  c.set('saves.will.bonuses.resistance', 3);
  const will3 = c.data.saves.will.total;
  with_('{saves.will += 2 as resistance}');
  check('a forwarded +2 resistance under a resistance column of 4 adds nothing', c.data.saves.will.total, will3);
  with_('{saves.will += 6 as resistance}');
  check('a +6 adds the 2 past the column', c.data.saves.will.total, will3 + 2);
  check('and the breakdown still adds up to the total',
    BREAKDOWNS.get('will').build(c).reduce((n, p) => n + (Number(p.value) || 0), 0), c.data.saves.will.total);
  c.set('saves.will.bonuses.resistance', 0);
  // An ability score's build columns are typed as well.
  c.set('statsBuild.str.gear', 4);
  const str4 = c.data.abilities.str.score;
  with_('{str.score += 2 as enhancement}');
  check('an enhancement bonus under the belt’s +4 adds nothing', c.data.abilities.str.score, str4);
  with_('{str.score += 6 as enhancement}');
  check('a +6 adds the 2 past it', c.data.abilities.str.score, str4 + 2);
  check('the belt itself is counted', str4 - str0, 4);
}

console.log('three rests: the end of an encounter, a new day, a new week');
{
  const c = new Character(blankDocument({ name: 'Rester', level: 5 }));
  const tr = (name, refresh) => c.addTracker({ name, maxFormula: '5', refresh });
  const ids = {
    fight: tr('Grit', 'per encounter').id, day: tr('Ki', 'Daily').id,
    week: tr('Favours', 'per week').id, mine: tr('Tally', '').id,
  };
  for (const id of Object.values(ids)) c.updateTracker(id, { current: 3 });
  c.listAdd('psionics.classes', { name: 'Psion', stat: 'Int', stat2: '', curveTotal: 343, manifesterLevelOverride: 5, powers: [] });
  c.set('psionics.spent', 4);
  c.listAdd('vancian.prepared', { prepUsed: '', classLevel: '', name: 'Shield', note: '', uses: 2, used: 1 });
  c.set('akashic.essence.spTemp', 2);
  c.applyDamage(7);
  const at = () => Object.fromEntries(Object.entries(ids).map(([k, id]) => [k, c.trackers.find((t) => t.id === id).current]));

  const fight = c.rest('encounter');
  check('end of encounter: the encounter tracker alone', [fight.label, at()], ['End encounter', { fight: 0, day: 3, week: 3, mine: 3 }]);
  check('and nothing else moves', [c.hpState.current < c.hpState.max, c.data.psionics.spent], [true, 4]);
  check('undo takes it back as one step', [c.undo(), at().fight], ['End encounter', 3]);

  c.rest('day');
  check('a new day: encounter and daily trackers, not weekly or the player’s own', at(), { fight: 0, day: 0, week: 3, mine: 3 });
  check('hit points, power points, prepared spells and temporary essence back',
    [c.hpState.current === c.hpState.max, c.data.psionics.spent, c.data.vancian.prepared[0].used, c.data.akashic.essence.spTemp],
    [true, 0, 0, 0]);
  c.rest('week');
  check('a new week: the weekly one too, and still not the player’s own', at(), { fight: 0, day: 0, week: 0, mine: 3 });
  check('what lasts how long, read off the Refresh cell',
    ['per encounter', 'Daily', 'At dawn', 'per week', 'Combat', 'At Will', ''].map(refreshKind),
    ['encounter', 'day', 'day', 'week', 'encounter', null, null]);
  // Whole words: these three used to be read as daily and wiped by a new day.
  check('and only whole words: a week in days, a word that holds "rest", a weekday',
    ['once per 7 days', 'Until restored', 'Weekly (Sundays)', '3/day', 'after a long rest', 'every 3 days'].map(refreshKind),
    ['week', null, 'week', 'day', 'day', null]);
}

console.log('a pool that shrinks keeps what was spent out of it');
{
  const c = new Character(blankDocument({ name: 'Shrinker', level: 10 }));
  c.listAdd('psionics.classes', { name: 'Psion', stat: 'Int', stat2: '', curveTotal: 343, manifesterLevelOverride: 10, powers: [] });
  const p = () => c.data.psionics;
  const pool = p().pool;
  c.set('psionics.spent', 30);
  c.setItem('psionics.classes', 0, 'manifesterLevelOverride', 1);
  check('shrunk: shown spent no more than the pool, the spend kept', [p().spentNow, p().left, p().spent], [p().pool, 0, 30]);
  const saved = JSON.parse(JSON.stringify(c.toJSON()));
  check('saved as spent, not as what fitted', [saved.psionics.spent, 'spentNow' in saved.psionics], [30, false]);
  c.setItem('psionics.classes', 0, 'manifesterLevelOverride', 10);
  check('grown back, the thirty are still spent', p().left, pool - 30);
}

console.log('caster, manifester and sphere caster levels each belong to their own system');
{
  const doc = blankDocument({ name: 'Wizard', level: 9 });
  delete doc.training.magic;
  const c = new Character(doc);
  c.listAdd('vancian.classes', {
    name: 'Wizard', slotType: '', stat: 'Int', stat2: '', types: '', casterLevelOverride: 9, concentration: 0,
    spells: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((level) => ({ level, perDay: null, known: null })),
  });
  c.listAdd('psionics.classes', { name: 'Psion', stat: 'Int', stat2: '', curveTotal: 343, manifesterLevelOverride: 5, powers: [] });
  const s = c.scope();
  // It used to fall back to the character's level with no magic side at all.
  check('no Spheres casting, no sphere caster level: a CL 9 wizard is not one',
    [s.caster.level, s.vancian.wizard.cl, s.manifester.psion.level], [0, 9, 5]);
}

console.log('conditions move CMD through Strength as well as Dexterity');
{
  const c = new Character(blankDocument({ name: 'Tired', level: 5 }));
  c.set('statsBuild.str.pointBuy', 14);
  c.set('statsBuild.dex.pointBuy', 14);
  c.set('conditions.Fatigued', 1);
  const s = c.conditionState;
  check('fatigued is −2 Str and −2 Dex: one from each modifier', [s.deltas.str, s.deltas.dex], [-1, -1]);
  check('so CMB moves by the Str and CMD by both', [s.delta.cmb, s.delta.cmd], [-1, -2]);
  check('flat-footed CMD keeps its Str, so it moves by that', s.delta.ffCmd, -1);

  // Flat-footed CMD is worked out, where it used to sit at the 10 a blank
  // sheet starts with.
  const d = () => c.data.defenses;
  check('flat-footed CMD is the CMD less the Dex bonus', [d().cmd, d().ffCmd], [15, 13]);
  c.set('defenses.acBonuses.dodge', 1);
  check('and less a dodge bonus, which CMD keeps', [d().cmd, d().ffCmd], [16, 13]);
  c.set('defenses.uncannyDodge', true);
  check('uncanny dodge keeps both', d().ffCmd, 16);
  c.set('defenses.uncannyDodge', false);
  c.set('statsBuild.dex.pointBuy', 8);
  check('a Dex penalty is not lost, only the dodge bonus', [d().cmd, d().ffCmd], [13, 12]);
  const again = new Character(JSON.parse(JSON.stringify(c.toJSON())));
  check('and the figure survives a save and reload', again.data.defenses.ffCmd, 12);
}

console.log('caster-level bonuses wait for casting; spell points count classes the character has');
{
  const c = new Character(blankDocument({ name: 'Early', level: 5 }));
  c.set('training.magic.clBonus', 2);
  c.listAdd('notes', { title: 'Items', body: '{spheres.cl += 1} {class.incanter.level += 4} {vancian.wizard.cl += 3}' });
  c.listAdd('vancian.classes', {
    name: 'Wizard', slotType: '', stat: 'Int', stat2: '', casterLevelOverride: null, concentration: null,
    spells: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((level) => ({ level, perDay: null, known: null })),
  });
  const m = () => c.data.training.magic;
  check('no casting class yet: caster level bonuses wait, typed and forwarded',
    [m().castingUnlocked, m().globalCL, m().clWaiting], [false, 0, 3]);
  check('and a Vancian class with no levels holds its own',
    [c.data.vancian.classes[0].casterLevel, c.data.vancian.classes[0].casterLevelWaiting], [0, 3]);

  // Incanter planned for 6th to 10th: on the Planner, not taken yet at 5th.
  for (let lv = 6; lv <= 10; lv++) c.setProgressionClass(lv, 0, 'Incanter');
  c.listAdd('training.magic.classes', { name: 'Incanter', type: 'High', mod1: 'Int', mod2: 'Int', levels: [] });
  c.set('statsBuild.int.pointBuy', 14);
  const inc = () => m().classes.find((x) => x.name === 'Incanter');
  check('a class still to come unlocks nothing and takes no class-level bonus',
    [m().castingUnlocked, m().globalCL, inc().levelWaiting], [false, 0, 4]);
  check('nor has spell points', m().classSP.find((x) => x.name === 'Incanter').sp, 0);

  c.set('identity.level', 7);
  check('at 7th it has two levels: casting unlocks and every bonus lands',
    [m().castingUnlocked, m().globalCL, m().clWaiting, inc().levelWaiting], [true, 2 + 4 + 2 + 1, 0, 0]);
  check('spell points are the two levels it has, not the five planned, plus Int once though both slots say Int',
    m().classSP.map((x) => [x.name, x.sp]), [['Incanter', 2], ['Casting modifier', 2]]);
}

console.log('a blended twin: no guessed casting type, one level count, a second score that shows');
{
  const c = new Character(blankDocument({ name: 'Monk', level: 6 }));
  c.listAdd('training.combat.classes', { name: 'Monk', type: 'Expert', talentsPerLevel: 'Expert', mod1: 'Wis', levels: [] });
  c.set('statsBuild.wis.pointBuy', 14);
  c.set('statsBuild.cha.pointBuy', 12);
  c.setItem('training.combat.classes', 0, 'classLevelsOverride', 6);
  c.setBlended('combat', 0, true);
  const m = () => c.data.training.magic;
  const twin = () => m().classes.find((x) => x.name === 'Monk');
  check('the twin copies the martial rate but takes no casting type from it',
    [twin().talentsPerLevel, twin().effectiveType, m().castingUnlocked, m().globalCL], ['Expert', null, false, 0]);
  check('and earns no spell points without one', m().classSP.find((x) => x.name === 'Monk').sp, 0);
  check('it counts the owner\'s levels', [twin().classLevelsOverride, twin().classLevelsCurrent], [6, 6]);

  c.setItem('training.magic.classes', m().classes.indexOf(twin()), 'type', 'Mid');
  check('a type picked: a Mid caster at 6th', [m().castingUnlocked, m().globalCL], [true, 4]);
  c.setItem('training.magic.classes', m().classes.indexOf(twin()), 'classLevelsOverride', 2);
  check('an override typed on the twin gives way to the owner\'s', twin().classLevelsCurrent, 6);
  c.setItem('training.magic.classes', m().classes.indexOf(twin()), 'mod2', 'Cha');
  check('its second score adds to its casting modifier', m().classSP.map((x) => [x.name, x.sp]),
    [['Monk', 6], ['Casting modifier', 2 + 1]]);
  const html = combatPanels.renderMagicPanel(c);
  check('and has a field in the blended panel', html.includes(`data-item="training.magic.classes|${m().classes.indexOf(twin())}|mod2"`), true);
}

console.log('without a build, a forwarded ability bonus moves the working score everything reads');
{
  const doc = { ...blankDocument({ name: 'Typed', level: 9 }), statsBuild: null };
  doc.abilities = { ...doc.abilities, int: { ...doc.abilities.int, score: 10, tempScore: 10 } };
  const c = new Character(doc);
  c.listAdd('notes', { title: 'Headband', body: '{int.score += 4}' });
  c.listAdd('vancian.classes', {
    name: 'Wizard', slotType: 'Wizard', stat: 'Int', stat2: '', casterLevelOverride: 9, concentration: null,
    spells: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((level) => ({ level, perDay: null, known: null })),
  });
  const a = c.data.abilities.int;
  check('the typed box keeps what was typed; the working score adds the headband',
    [a.tempScore, a.workingScore, a.totalMod], [10, 14, 2]);
  const k = c.data.vancian.classes[0];
  check('castability reads the same score the bonus slots do', [k.statScore, k.statMod], [14, 2]);
  check('and no condition ticked moves nothing', c.conditionState.deltas.int, 0);
  check('formulas read it too', c.scope().int.temp, 14);
}

console.log('a casting block named for its archetype still counts its class\'s levels');
{
  const c = new Character(blankDocument({ name: 'Evoker', level: 5 }));
  for (let lv = 1; lv <= 5; lv++) c.setProgressionClass(lv, 0, 'Wizard');
  c.listAdd('vancian.classes', {
    name: 'Wizard (Evoker)', slotType: 'Wizard', stat: 'Int', stat2: '', casterLevelOverride: null, concentration: null,
    spells: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((level) => ({ level, perDay: null, known: null })),
  });
  c.listAdd('vancian.classes', {
    name: 'Blood Arcanist', slotType: 'Wizard', stat: 'Int', stat2: '', casterLevelOverride: null, concentration: null,
    spells: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((level) => ({ level, perDay: null, known: null })),
  });
  const [evoker, other] = c.data.vancian.classes;
  check('the parenthetical is dropped to find the class', [evoker.levelClass, evoker.casterLevel], ['Wizard', 5]);
  check('and a name that is no class at all falls back to its slot table', [other.levelClass, other.casterLevel], ['Wizard', 5]);
  c.listAdd('psionics.classes', { name: 'Psion (Telepath)', stat: 'Int', stat2: '', curveTotal: 343, powers: [] });
  for (let lv = 1; lv <= 5; lv++) c.setProgressionClass(lv, 0, 'Psion');
  check('a manifesting block too', [c.data.psionics.classes[0].levelClass, c.data.psionics.classes[0].manifesterLevel], ['Psion', 5]);
}

console.log('one dice reader: d6 is a die, a spaced minus counts, a dice-valued name is spliced');
{
  const pick = (p) => [p.dice, p.flat, p.error];
  check('d6+2 is one d6 and two', pick(readDice('d6+2', null)), [{ 6: 1 }, 2, null]);
  check('2d6 - 1 keeps its minus with no formula reader', pick(readDice('2d6 - 1', Number)), [{ 6: 2 }, -1, null]);
  const names = { 'kinetic.fist.simple': '4d6', 'speed30': 5, 'con.mod': 3 };
  const evaluate = (t) => {
    const k = t.trim();
    if (k in names) return names[k];
    return k.split('+').reduce((s, x) => s + Number(names[x.trim()] ?? x), 0);
  };
  check('a name holding dice is read as those dice', pick(readDice('kinetic.fist.simple + 2', evaluate)), [{ 6: 4 }, 2, null]);
  check('a name ending in digits is a name, not a die', pick(readDice('1d8 + speed30', evaluate)), [{ 8: 1 }, 5, null]);
}

console.log('hit points and resource costs are whole points, rounded down');
{
  const c = new Character(blankDocument({ name: 'Halves', level: 5 }));
  c.setOffset('hp.total', 30);
  c.set('hp.current', 30);
  const before = c.hpState.current;
  c.damage(2.5);
  check('2.5 damage is 2', c.hpState.current, before - 2);
  c.heal(1.9);
  check('1.9 healing is 1', c.hpState.current, before - 1);
  c.damage(3.7, { nonlethal: true });
  check('nonlethal too', c.hpState.nonlethal, 3);
  const ki = c.addTracker({ name: 'Ki', maxFormula: '5' });
  c.set('session', { cards: [{ id: 'a', title: 'Flurry', type: 'standard', resource: ki.id, cost: '1.5' }] });
  useSessionAction(c, sessionState(c).cards[0]);
  check('a card costing 1.5 spends 1', c.trackers.find((t) => t.id === ki.id).current, 1);
}

console.log('a breakdown names the ability a number is actually built on');
{
  const c = new Character(blankDocument({ name: 'Sage', level: 5 }));
  c.set('statsBuild.wis.pointBuy', 14);
  c.set('hp.initAbility', 'Wis');
  c.data.buffs = [{ name: 'Owl', on: true, bonuses: [{ target: 'wis', value: 4 }] },
    { name: 'Bull', on: true, bonuses: [{ target: 'str', value: 4 }] }];
  c.recompute();
  const row = (key, label) => c.breakdown(key).adjustments?.find((p) => p.label === label);
  check('an initiative keyed to Wisdom says so', row('initiative', 'Owl')?.note, 'buff, through Wis');
  check('and CMD names the Strength it adds', row('cmd', 'Bull')?.note, 'buff, through Str');
}

console.log('companion ids are unique across every kind, whatever a file says');
{
  const doc = blankDocument({ name: 'Dupes', level: 5 });
  doc.eidolon = [{ id: 'eidolon', name: 'A' }, { id: 'eidolon', name: 'B' }];
  doc.conjured = [{ id: 'eidolon2', name: 'C' }];
  const c = new Character(doc);
  const ids = ['eidolon', 'conjured'].flatMap((k) => c.data[k].map((b) => b.id));
  // The conjured block's odd "eidolon2" is still its own, so it keeps it; the
  // repeated eidolon takes the next name nobody has.
  check('a repeated id takes the next free one of its own kind', ids, ['eidolon', 'eidolon3', 'eidolon2']);
}

console.log('customized weapons count the class the way everything else does');
{
  const spec = { sets: { start: 3, gainsAt: '11, 19' }, talents: { start: 1, gainsAt: '3, +4' } };
  const c = new Character(blankDocument({ name: 'Armiger', level: 9 }));
  c.listAdd('training.combat.classes', { name: 'Armiger', type: 'Expert', talentsPerLevel: 'Expert', levels: [] });
  const block = c.addCustomization('Armiger', spec);
  const cust = () => c.data.training.combat.customizations[0];
  check('no levels anywhere: no weapons', [cust().classLevels, cust().setCount], [0, 0]);
  c.setItem('training.combat.classes', 0, 'classLevelsOverride', 7);
  check('the class-level override counts, on an empty Planner', [cust().classLevels, cust().setCount, cust().talentCount], [7, 3, 3]);
  c.setItem('training.combat.classes', 0, 'classLevelsOverride', null);
  c.listAdd('classes', { name: 'Armiger', levelsOverride: 5 });
  check('and so does the Classes table', cust().classLevels, 5);
  check('the block is the one added', block === cust(), true);
}

console.log('a Vancian class\'s concentration may be a formula');
{
  const c = new Character(blankDocument({ name: 'Wizard', level: 9 }));
  c.listAdd('vancian.classes', {
    name: 'Wizard', slotType: '', stat: 'Int', stat2: '', casterLevelOverride: 9, concentration: 3,
    spells: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((level) => ({ level, perDay: null, known: null })),
  });
  const k = () => c.data.vancian.classes[0];
  check('a number is itself', [k().concentrationNum, concentrationRollSpec(c.data, 'vancian:0').rolls[0].formula], [3, '1d20+3']);
  c.set('vancian.classes.0.concentration', 'vancian.wizard.cl + 4');
  check('a formula reads this class\'s caster level, and the roll uses it',
    [k().concentrationNum, concentrationRollSpec(c.data, 'vancian:0').rolls[0].formula], [13, '1d20+13']);
  check('and is audited', c.audit().find((r) => r.id === 'vancian-0-concentration')?.status, 'ok');
  c.set('vancian.classes.0.concentration', 'vancian.wizard.cl + nope');
  check('a bad name is an error, not a number', [k().concentrationNum, !!k().concentrationError,
    c.audit().find((r) => r.id === 'vancian-0-concentration')?.status], [0, true, 'error']);
  check('the working is not saved', 'concentrationNum' in JSON.parse(JSON.stringify(c.toJSON())).vancian.classes[0], false);
  c.set('statsBuild.int.pointBuy', 16);
  c.set('vancian.classes.0.concentration', null);
  check('blank is caster level + the casting modifier', k().concentrationNum, 9 + k().statMod);
  c.set('vancian.classes.0.concentration', 0);
  check('and a stored 0 is blank too, as every block was created with it', k().concentrationNum, 9 + k().statMod);
  check('the modifier is really in it', k().statMod, 3);
}

console.log('the veilweaving level and DCs are worked out, as the Veilweaving sphere says');
{
  const c = new Character(blankDocument({ name: 'Weaver', level: 10 }));
  c.data.classes = [
    { name: 'Guru', hd: 8, bab: 0.75, goodFort: false, goodRef: false, goodWill: true, skillRanks: 4, levelsOverride: 6 },
    { name: 'Incanter', hd: 6, bab: 0.5, goodFort: false, goodRef: false, goodWill: true, skillRanks: 2, levelsOverride: null },
  ];
  c.set('statsBuild.wis.untyped', (Number(c.data.statsBuild.wis.untyped) || 0) + (16 - c.data.abilities.wis.tempScore));
  c.data.akashic.classes = [{ name: 'Guru', mod: 'Wis', essenceCap: 2, bonusCap: 0 }];
  c.recompute();
  const a = () => c.data.akashic;
  check('a veilweaving class: its own levels, 10 + Wis for the base DC, and half the level on top for a steady veil',
    [a().classes[0].level, a().baseDC, a().steadyVeilDC], [6, 13, 16]);
  // The sphere makes casting class levels veilweaving levels too, each level once.
  c.listAdd('training.magic.classes', {
    name: 'Incanter', type: 'High', talentsPerLevel: null, mod1: 'Int', mod2: null, classLevelsOverride: 10,
    levels: Array.from({ length: 20 }, (_, i) => ({ level: i + 1, talent: i === 0 ? 'Veilweaving Sphere' : null, sphere: i === 0 ? 'Veilweaving' : null, notes: null })),
  });
  check('with the Veilweaving sphere, Guru 6 and Incanter 10 on the same levels come to 10',
    [a().veilweaving.sphere, a().classes[0].level, c.scope().veilweaving.level], [true, 10, 10]);
  c.setItem('akashic.classes', 0, 'levelOverride', 4);
  check('a typed level pins it', [a().classes[0].level, a().classes[0].levelAuto], [4, 10]);
  c.set('akashic.baseDCOverride', 20);
  check('and a typed base DC pins that, lifting the veils', a().baseDC, 20);
}

console.log('a bonus raises the essence capacity');
{
  const c = new Character(blankDocument({ name: 'Weaver', level: 10 }));
  c.data.classes = [
    { name: 'Guru', hd: 8, bab: 0.75, goodFort: false, goodRef: false, goodWill: true, skillRanks: 4, levelsOverride: 10 },
  ];
  c.data.akashic.classes = [{ name: 'Guru', mod: 'Wis', essenceCap: 2, bonusCap: 1 }];
  c.data.akashic.slots = [{ slot: 'Hands', veils: [{ name: 'Gloves', essence: 4 }] }];
  c.recompute();
  const k = () => c.data.akashic.calc;
  const misdirected = () => c.formulaProblems().filter((p) => p.kind === 'misdirected');
  check('essence cap 2 and bonus cap 1, with a veil of 4 over it', [k().totalCap, k().overCap], [3, ['Gloves']]);

  c.listAdd('training.magic.classes', {
    name: 'Incanter', type: 'High', talentsPerLevel: null, mod1: 'Int', mod2: null, classLevelsOverride: 10,
    levels: Array.from({ length: 20 }, (_, i) => ({ level: i + 1, talent: null, sphere: null, notes: null })),
  });
  c.setItem('training.magic.classes.0.levels', 0, 'talent', 'Veilweaving Sphere');
  c.setItem('training.magic.classes.0.levels', 0, 'sphere', 'Veilweaving');
  c.setItem('training.magic.classes.0.levels', 2, 'talent', 'Capacity Increase');
  c.setItem('training.magic.classes.0.levels', 2, 'sphere', 'Veilweaving');
  c.setItem('training.magic.classes.0.levels', 2, 'notes', '{essence.cap += 1}');
  check('a talent with {essence.cap += 1} raises the capacity by 1',
    [k().totalCap, k().capForwarded, c.scope().essence.cap], [4, 1, 4]);
  check('and the error is gone', [misdirected(), c.contributions.errors], [[], []]);
  check('the veil of 4 is within it now', k().overCap, []);
  check('the Formulas tab offers it on a character who uses the tab',
    c.forwardTargets().list.find((t) => t.name === 'essence.cap'), { name: 'essence.cap', label: 'Essence capacity' });

  c.setClassFeature('Guru', 6, 'Features', 'Improved capacity {essence.cap += 1} {cap_now = essence.cap}');
  check('a class feature stacks with the talent', [k().totalCap, k().capForwarded], [5, 2]);
  check('a name reading essence.cap sees both bonuses', c.inlineNames.cap_now, 5);
  check('the workbook name takes a bonus too', (() => {
    c.setClassFeature('Guru', 7, 'Features', '{EssenceCapTotal1 += 1}');
    const cap = k().totalCap;
    c.setClassFeature('Guru', 7, 'Features', '');
    return cap;
  })(), 6);
  check('the Essence panel shows the bonus beside the cap',
    subsystemPanels.akashicPanel(c, {}).includes('data-fwd="essence.cap"'), true);

  const back = new Character(JSON.parse(JSON.stringify(c.toJSON())));
  check('reopening keeps the capacity', [back.data.akashic.calc.totalCap, back.inlineNames.cap_now], [5, 5]);
  const again = new Character(JSON.parse(JSON.stringify(back.toJSON())));
  check('and so does reopening the reopened one', again.data.akashic.calc.totalCap, 5);
  check('the typed caps are saved as they were', again.data.akashic.classes[0].bonusCap, 1);

  c.setItem('training.magic.classes.0.levels', 2, 'notes', '');
  c.setClassFeature('Guru', 6, 'Features', '');
  check('and it goes with the bonuses', [k().totalCap, k().capForwarded, k().overCap], [3, 0, ['Gloves']]);
}

console.log('a veilweaver has essence capacity by character level');
{
  const c = new Character(blankDocument({ name: 'Weaver', level: 3 }));
  c.data.classes = [
    { name: 'Wizard', hd: 6, bab: 0.5, goodFort: false, goodRef: false, goodWill: true, skillRanks: 2, levelsOverride: null },
  ];
  c.data.akashic.classes = [{ name: 'Wizard', mod: 'Int', essenceCap: 0, bonusCap: 0 }, { name: '', essenceCap: 0, bonusCap: 0 }];
  c.recompute();
  const k = () => c.data.akashic.calc;
  const row = () => c.data.akashic.classes[0];
  check('a named veilweaving class has the base capacity without the sphere', [k().baseCap, k().totalCap, row().totalCap], [1, 1, 1]);
  c.setItem('akashic.classes', 0, 'name', '');
  check('with no class and no sphere there is no capacity', k().totalCap, 0);
  c.setItem('akashic.classes', 0, 'name', 'Wizard');

  c.listAdd('training.magic.classes', {
    name: 'Wizard', type: 'High', talentsPerLevel: null, mod1: 'Int', mod2: null, classLevelsOverride: 3,
    levels: Array.from({ length: 20 }, (_, i) => ({ level: i + 1, talent: i === 0 ? 'Veilweaving Sphere' : null, sphere: i === 0 ? 'Veilweaving' : null, notes: null })),
  });
  check('with it, 1 at 3rd level, on the class row too',
    [k().baseCap, k().totalCap, row().totalCap, c.scope().essence.cap], [1, 1, 1, 1]);
  check('a row with no class takes nothing from it', c.data.akashic.classes[1].totalCap, 0);
  check('1 more at 6th, 12th and 18th level, and no more past 20th',
    [1, 5, 6, 11, 12, 17, 18, 20, 25].map((level) => { c.set('identity.level', level); return k().baseCap; }),
    [1, 1, 2, 2, 3, 3, 4, 4, 4]);

  c.set('identity.level', 12);
  c.setItem('akashic.classes', 0, 'essenceCap', 4);
  check('a class with a higher cap keeps its own', [row().totalCap, k().totalCap], [4, 4]);
  c.setItem('akashic.classes', 0, 'essenceCap', 0);
  c.setItem('akashic.classes', 0, 'bonusCap', 1);
  check('the Bonus column adds to the sphere\'s', [row().totalCap, k().totalCap], [4, 4]);
  c.setItem('akashic.classes', 0, 'bonusCap', 0);
  c.setItem('training.magic.classes.0.levels', 2, 'talent', 'Capacity Increase');
  c.setItem('training.magic.classes.0.levels', 2, 'sphere', 'Veilweaving');
  c.setItem('training.magic.classes.0.levels', 2, 'notes', '{essence.cap += 1}');
  check('a talent raises it', [k().baseCap, k().capForwarded, k().totalCap], [3, 1, 4]);
  check('reopening keeps it, and saves no cap of its own',
    (() => {
      const saved = JSON.parse(JSON.stringify(c.toJSON()));
      return [new Character(saved).data.akashic.calc.totalCap, saved.akashic.classes[0].essenceCap, saved.akashic.classes[0].totalCap];
    })(), [4, 0, undefined]);
}

console.log('essence.cap is a destination before the tab is in use');
{
  const c = new Character(blankDocument({ name: 'Unwoven', level: 5 }));
  c.listAdd('notes', { title: 'Talent', body: '{essence.cap += 1}' });
  check('the bonus lands and reports nothing',
    [c.data.akashic.calc.totalCap, c.formulaProblems().filter((p) => p.kind === 'misdirected')], [1, []]);
  check('but is not offered in the list',
    c.forwardTargets().list.find((t) => t.name === 'essence.cap')?.unused, true);
}

console.log('bonuses reach the daily pools that have a bonus box');
{
  // Each of these totals already adds a typed bonus box; a forwarded bonus
  // lands beside it, shows as a gold badge, and holds through a reopen.
  const c = new Character(blankDocument({ name: 'Pools', level: 9 }));
  const note = (body) => {
    const at = c.data.notes.length;
    c.listAdd('notes', { title: 'Bonus', body });
    return () => c.listRemove('notes', at);
  };
  const misdirected = () => c.formulaProblems().filter((p) => p.kind === 'misdirected');
  const reopened = () => new Character(JSON.parse(JSON.stringify(c.toJSON())));

  // Essence per day: the typed pool plus the bonus. The sources are still
  // checked against the typed pool.
  c.set('akashic.essence.pool', 10);
  let drop = note('Extra Essence {essence.pool += 2}');
  const k = () => c.data.akashic.calc;
  check('essence.pool adds to the typed pool',
    [k().pool, k().poolForwarded, c.scope().essence.pool, c.scope().essence.total, k().free], [12, 2, 12, 12, 12]);
  check('the typed pool is kept as typed', c.data.akashic.essence.pool, 10);
  check('the sources are checked against the typed pool', k().sourcesShort, k().sources - 10);
  check('the Essence panel shows the bonus',
    subsystemPanels.akashicPanel(c, {}).includes('data-fwd="essence.pool"'), true);
  check('a reopened sheet has the same pool', reopened().data.akashic.calc.pool, 12);
  drop();
  check('and it goes with the bonus', k().pool, 10);

  // Spell points, beside Bonus SP.
  c.listAdd('training.magic.classes', {
    name: 'Incanter', type: 'High', talentsPerLevel: null, mod1: 'Int', mod2: null, classLevelsOverride: 9,
    levels: Array.from({ length: 20 }, (_, i) => ({ level: i + 1, talent: null, sphere: null, notes: null })),
  });
  const sp = c.data.training.magic.totalSP;
  drop = note('{spheres.sp += 3}');
  check('spheres.sp adds to the spell points',
    [c.data.training.magic.totalSP, c.scope().caster.sp, c.scope().spheres.sp], [sp + 3, sp + 3, sp + 3]);
  check('a reopened sheet has the same spell points', reopened().data.training.magic.totalSP, sp + 3);
  drop();
  check('and they go with the bonus', c.data.training.magic.totalSP, sp);

  // Power points, beside Bonus points.
  c.set('psionics.bonusPoints', 2);
  drop = note('Psionic Talent {pp.pool += 3}');
  check('pp.pool adds to the power points',
    [c.data.psionics.pool, c.data.psionics.left, c.scope().pp.pool], [5, 5, 5]);
  check('the bonus points box is kept as typed', c.data.psionics.bonusPoints, 2);
  check('the Psionics panel shows the bonus',
    subsystemPanels.psionicsPanel(c, {}).includes('data-fwd="pp.pool"'), true);
  check('a reopened sheet has the same pool', reopened().data.psionics.pool, 5);
  drop();

  // The operative's plans and leverage.
  const g = c.data.training.guile;
  g.classes.push({ ...blankGuileClass('Envoy'), expertise: 'Virtuoso', classLevelsOverride: 9 });
  c.recompute();
  drop = note('{operative.leverage += 2}');
  check('leverage takes no bonus until a sphere unlocks it', g.leverage.pool, 0);
  drop();
  Object.assign(g.classes[0].levels[1], { talent: 'Piercing Wit', sphere: 'Bluster' });
  g.planBonus = 1;
  c.recompute();
  check('one plan talent is two plans, and leverage is 4 at 9 HD', [g.plans.pool, g.leverage.pool], [2, 4]);
  drop = note('{operative.plans += 1} {operative.utilityPlans += 1} {operative.leverage += 2}');
  check('each pool takes its bonus',
    [g.plans.pool, g.plans.utilityPool, g.leverage.pool, c.scope().operative.leverage], [3, 1, 6, 6]);
  check('a reopened sheet has the same pools',
    (() => { const r = reopened().data.training.guile; return [r.plans.pool, r.plans.utilityPool, r.leverage.pool]; })(), [3, 1, 6]);
  drop();

  // Talents counted for unarmed damage, beside Extra effective talents.
  const u = c.data.training.combat.unarmed;
  const talents = u.effectiveTalents;
  drop = note('{unarmed.talents += 2}');
  check('unarmed.talents adds to the effective talents',
    [u.effectiveTalents, c.scope().unarmed.talents], [talents + 2, talents + 2]);
  check('but not to the talents a class progression counts', u.assocTalents, 0);
  check('the box is kept as typed', Number(u.extraTalents) || 0, 0);
  check('a reopened sheet counts the same',
    reopened().data.training.combat.unarmed.effectiveTalents, talents + 2);
  drop();

  // An eidolon's evolution points, beside its Bonus points.
  c.set('eidolon.0.levelOverride', 12);
  c.set('eidolon.0.bonusEvoPoints', 2);
  const e = () => c.data.eidolon[0].calc;
  const evo = e().evoPool;
  drop = note('Extra Evolution {eidolon.evoPool += 1}');
  check('eidolon.evoPool adds to the evolution points', [e().evoPool, c.scope().eidolon.evoPool], [evo + 1, evo + 1]);
  check('a reopened sheet has the same pool', reopened().data.eidolon[0].calc.evoPool, evo + 1);
  check('only an eidolon has one',
    c.forwardTargets().list.some((t) => /^(familiar|animalCompanion)\.evoPool$/.test(t.name)), false);
  drop();

  drop = note('{essence.pool += 1} {spheres.sp += 1} {pp.pool += 1} {operative.plans += 1}'
    + ' {operative.utilityPlans += 1} {operative.leverage += 1} {unarmed.talents += 1} {eidolon.evoPool += 1}');
  check('none of them is reported as having no destination', [misdirected(), c.contributions.errors], [[], []]);
  drop();
  check('the six are offered as destinations',
    ['essence.pool', 'spheres.sp', 'pp.pool', 'operative.plans', 'operative.utilityPlans', 'operative.leverage',
      'unarmed.talents', 'eidolon.evoPool'].filter((n) => !c.forwardTargets().list.some((t) => t.name === n)), []);
}

console.log('the Lifebound piles hold until a rest to regain spell points');
{
  // "When you rest to regain spell points, remove all cards from your Stun,
  // Death, and Wounds piles." A new encounter used to empty them.
  const c = new Character(blankDocument({ name: 'Dealer', level: 5 }));
  let seed = 11;
  c.rng = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  c.data.cardcasting.enabled = true;
  c.data.cardcasting.mods = { ...(c.data.cardcasting.mods || {}), lifeboundDeck: true };
  c.data.cardcasting.cards = [{ name: 'Bolt', qty: 6, color: 'R', mana: '', effect: '', art: '', dice: '' }];
  c.recompute();
  const t = () => c.data.cardcasting.table;
  c.tableStart();
  const hurt = t().deck[0];
  c.tableMove(hurt, 'wounds');
  c.tableEnd();
  check('the encounter ends with the card still wounded', t().wounds, [hurt]);
  c.tableStart();
  check('and the next one starts without it', [t().wounds, [...t().deck, ...t().hand].includes(hurt)], [[hurt], false]);
  c.tableEnd();
  c.rest('day');
  check('a new day takes it off the pile', t().wounds, []);
  c.tableStart();
  check('and it is in the next shuffle', [...t().deck, ...t().hand, ...t().mana.map((m) => m.id)].includes(hurt), true);
}

console.log('a poor save saved one short is put right once');
{
  const c = new Character(blankDocument({ name: 'Sixer', level: 6 }));
  c.data.classes = [{ name: 'Wizard', hd: 6, bab: 0.5, goodFort: false, goodRef: false, goodWill: true, skillRanks: 2 }];
  c.recompute();
  const fort = c.data.saves.fortitude.total;
  check('a poor save at 6th is +2', c.data.saves.fortitude.base, 2);
  const saved = JSON.parse(JSON.stringify(c.toJSON()));
  delete saved.corrections;
  saved.saves.fortitude.total = fort - 1;   // what the float sum saved
  const reopened = new Character(saved);
  check('the one-short figure comes back right, with no offset',
    [reopened.data.saves.fortitude.total, reopened.offsets['saves.fortitude.total']], [fort, 0]);
}

console.log('undo at the table -- one action back, and only that');
{
  const c = new Character(blankDocument({ name: 'Player', level: 5 }));
  const ki = c.addTracker({ name: 'Ki', maxFormula: '5' });
  const kiNow = () => c.trackers.find((t) => t.id === ki.id).current;
  const lost = () => c.hpState.max - c.hpState.current;

  c.stepTracker(ki.id, 2);
  c.applyDamage(6);
  check('each action is named the way its button offers it back',
    c.playActions.map((a) => a.label), ['6 damage', 'Ki 0 → 2']);
  // The case this is for: a spend noticed after the next hit landed.
  const spend = c.undoPlay(c.playActions[1].seq);
  check('the spend goes back out of turn, and the damage after it stays',
    [spend.ok, kiNow(), lost()], [true, 0, 6]);
  check('and it is off the list', c.playActions.map((a) => a.label), ['6 damage']);

  // Damage and a heal answer the same question, so the heal goes first.
  c.applyHealing(2);
  const hp = c.hpState.current;
  const refused = c.undoPlay(c.playActions[1].seq);
  check('damage behind a heal is refused, naming the heal',
    [refused.ok, refused.reason, c.hpState.current], [false, 'heal 2 changed the same thing since. Undo that first.', hp]);
  check('newest first, both go', [c.undoPlay().label, c.undoPlay().label, lost()], ['heal 2', '6 damage', 0]);

  // A plain edit is not play, and play inside play is one action.
  c.set('hp.current', c.hpState.baseMax - 3);
  check('a field set by the model is not an action', c.playActions.length, 0);
  c.rest('day');
  check('a rest is one action, whatever it resets', c.playActions.map((a) => a.label), ['New day']);
  check('and an action that changed nothing keeps nothing', [c.rest('day').label, c.playActions.length], ['New day', 1]);
  c.clearUndo();

  // Ctrl+Z takes whichever is newest: a removal's snapshot, or play.
  c.listAdd('equipment.weapons', { name: 'Test Axe', dice: '1d8' });
  const n = c.list('equipment.weapons').length;
  c.listRemove('equipment.weapons', n - 1);
  c.applyDamage(4);
  check('newest first across both', [c.undo(), c.undo()], ['4 damage', 'Removed Test Axe']);
  check('the axe and the hit points both back', [c.list('equipment.weapons').length, lost()], [n, 0]);

  // Play undone out of turn must not come back with an older snapshot.
  c.applyDamage(5);
  c.listRemove('equipment.weapons', n - 1);
  check('damage taken back past a removal', c.undoPlay(c.playActions[0].seq).ok, true);
  check('then the removal, and the damage stays undone', [c.undo(), lost()], ['Removed Test Axe', 0]);
}

console.log('redo -- what was undone comes back, until something new is done');
{
  const c = new Character(blankDocument({ name: 'Redoer', level: 5 }));
  const lost = () => c.hpState.max - c.hpState.current;
  c.listAdd('equipment.weapons', { name: 'Test Axe', dice: '1d8' });
  const n = c.list('equipment.weapons').length;
  c.listRemove('equipment.weapons', n - 1);
  c.applyDamage(4);
  check('nothing to redo before an undo', [c.redoLabel, c.redoLast()], [null, null]);
  c.undo();
  c.undo();
  check('both undone, the newer one redoes first', [c.redoLabel, lost(), c.list('equipment.weapons').length], ['Removed Test Axe', 0, n]);
  check('the removal comes back', [c.redoLast().label, c.list('equipment.weapons').length], ['Removed Test Axe', n - 1]);
  check('then the damage', [c.redoLast().label, lost(), c.redoLabel], ['4 damage', 4, null]);
  check('and both can be undone again', [c.undo(), c.undo(), lost(), c.list('equipment.weapons').length],
    ['4 damage', 'Removed Test Axe', 0, n]);

  // A redo waiting behind an out-of-turn undo keeps the play undone since.
  c.redoLast();                        // removal again; damage still waiting
  c.applyHealing(1);                   // new play: the redo stack is gone
  check('a new action empties the redo stack', c.redoLabel, null);
  c.undo();
  c.set('identity.player', 'Someone');
  check('so does an edit', c.redoLabel, null);

  // Kept across a reload: the stacks survive JSON and a fresh model.
  c.applyDamage(3);
  c.undo();
  const kept = JSON.parse(JSON.stringify(c.undoState()));
  const reopened = new Character(JSON.parse(JSON.stringify(c.toJSON())));
  reopened.adoptUndoState(kept);
  check('a reopened sheet can redo and undo what the old one could',
    [reopened.redoLabel, reopened.redoLast().label, reopened.hpState.max - reopened.hpState.current, reopened.undo()],
    ['3 damage', '3 damage', 3, '3 damage']);
  reopened.applyDamage(1);
  check('and newer entries still sort newest', reopened.undoLabel, '1 damage');
}

console.log('clearing the undo list -- the play actions go, nothing else does');
{
  const c = new Character(blankDocument({ name: 'Clearer', level: 5 }));
  const lost = () => c.hpState.max - c.hpState.current;
  c.listAdd('equipment.weapons', { name: 'Test Axe', dice: '1d8' });
  const n = c.list('equipment.weapons').length;
  c.listRemove('equipment.weapons', n - 1);
  c.applyDamage(4);
  c.applyDamage(2);
  c.applyDamage(1);
  c.undoPlay();                        // 1 damage, waiting to be redone
  const log = c.data.log.length;
  check('the list before', [c.playActions.map((a) => a.label), c.redoLabel], [['2 damage', '4 damage'], '1 damage']);
  check('answers how many went', c.clearPlayActions(), 2);
  check('the list is empty, and so is the redo of a play action',
    [c.playActions.length, c.redoLabel, c.undoState().play.length], [0, null, 0]);
  check('the character is as it was, and the log keeps every line', [lost(), c.data.log.length], [6, log]);
  check('a removal can still be taken back', [c.undo(), c.list('equipment.weapons').length, lost()], ['Removed Test Axe', n, 6]);
  check('and redone', c.redoLabel, 'Removed Test Axe');
  check('an empty list clears to nothing', c.clearPlayActions(), 0);
  c.applyDamage(3);
  check('and play is kept again after it', c.playActions.map((a) => a.label), ['3 damage']);
}

console.log('a timed buff with no duration written keeps its rounds when switched on');
{
  const c = new Character(blankDocument({ name: 'Timed', level: 6 }));
  c.data.buffs = [{ name: 'Arcane Pool', on: false, type: '', lasts: 'time', duration: '', unit: 'rounds', rounds: 10, bonuses: [] }];
  c.recompute();
  c.switchBuff(0, true);
  check('the rounds typed on it stand', c.data.buffs[0].rounds, 10);
  c.setBuffDuration(0, 'duration', '4');
  check('a duration written starts it over', c.data.buffs[0].rounds, 4);
  c.setBuffDuration(0, 'duration', '');
  check('and clearing the duration leaves the rounds left', c.data.buffs[0].rounds, 4);
}

console.log('the Formula Audit lists forwarded bonuses');
{
  const admin = await import('../app/js/ui/panels/admin.js');
  const c = new Character(blankDocument({ name: 'Audited', level: 6 }));
  check('none forwarded, no section', admin.renderAuditPanel(c, {}).includes('Forwarded bonuses'), false);
  c.data.formulaNotes = '{skill.bluff += floor(level / 2)} {nowhere.at.all += 1}';
  c.recompute();
  const html = admin.renderAuditPanel(c, {}).split('Forwarded bonuses')[1] || '';
  check('each bonus is a row, and the one that lands nowhere is the problem',
    [(html.match(/class="audit-row/g) || []).length, html.includes('2 bonus(es), 1 problem(s)'),
      html.includes('<strong>Bluff</strong>'), html.includes('<span class="tag">level</span>')],
    [2, true, true, true]);
}

console.log('typed buffs -- the largest of a type counts, penalties stack, rounds run out');
{
  const c = new Character(blankDocument({ name: 'Buffed', level: 6 }));
  const buff = (o) => ({ name: '', on: true, type: '', rounds: '', attack: 0, damage: 0, ac: 0, saves: 0, skills: 0, initiative: 0, note: '', bonuses: [], ...o });
  c.data.buffs = [
    buff({ name: 'Heroism', type: 'morale', attack: 2, saves: 2 }),
    buff({ name: 'Good Hope', type: 'morale', attack: 2, damage: 2 }),
    buff({ name: 'Haste', attack: 1 }),
    buff({ name: 'Untyped too', attack: 1 }),
  ];
  c.recompute();
  let cs = c.conditionState;
  check('two morale +2s to attack are +2, the untyped ones still stack', cs.delta.melee, 2 + 1 + 1);
  check('morale damage from the one that has it', cs.delta.damage, 2);
  check('the loser says why', cs.buffStacking[1], ['attack: Heroism’s morale bonus counts instead']);

  c.data.buffs.push(buff({ name: 'Crushing Despair', type: 'morale', attack: -2 }));
  c.recompute();
  check('a typed penalty still counts against the best bonus', c.conditionState.delta.melee, 2 + 1 + 1 - 2);

  // Settled against the save's own column of that type, save by save. ABP's
  // +1 resistance at 6th is not in the way: a resistance bonus stacks with it
  // up to +5. The cloak's +2 on Fortitude is, so the buff's +3 adds 1 there.
  c.data.buffs = [buff({ name: 'Resistance', type: 'resistance', saves: 3 })];
  c.data.saves.fortitude.bonuses.resistance = 2;
  c.recompute();
  cs = c.conditionState;
  check('1 past a +2 cloak on Fortitude, all of it on top of ABP alone',
    [cs.delta.fortitude, cs.delta.reflex, cs.delta.will], [1, 3, 3]);
  check('and it says so', cs.buffStacking[0], ['Fortitude: adds only 1, past the resistance bonus already there']);
  c.data.identity.level = 13;
  c.recompute();
  cs = c.conditionState;
  check('at 13th ABP gives +4, and the pair stops at +5',
    [c.data.saves.reflex.bonuses.abpResistance, cs.delta.fortitude, cs.delta.reflex, cs.delta.will], [4, 0, 1, 1]);
  check('and it says that too', cs.buffStacking[0], [
    'Fortitude: ABP and resistance stack up to +5',
    'Reflex, Will: adds only 1, since ABP and resistance stack up to +5',
  ]);
  c.data.identity.level = 6;
  c.data.buffs[0].type = '';
  c.recompute();
  check('untyped, it adds everywhere', c.conditionState.delta.fortitude, 3);

  // A typed AC bonus reaches the armour classes its type counts for, as a
  // forwarded bonus to `ac` does: shield, armor and natural armor miss touch
  // AC, dodge misses flat-footed, and the types CMD counts reach CMD.
  const acOf = (o) => {
    c.data.buffs = [buff({ name: 'Ward', ...o })];
    c.recompute();
    const d = c.conditionState.delta;
    return [d.ac, d.touch, d.flatFooted, d.cmd, d.ffCmd];
  };
  check('a shield bonus is not on touch AC', acOf({ type: 'shield', ac: 4 }), [4, 0, 4, 0, 0]);
  check('nor an armor bonus', acOf({ type: 'armor', ac: 4 }), [4, 0, 4, 0, 0]);
  check('nor natural armor, by its name', acOf({ type: 'Natural Armor', ac: 2 }), [2, 0, 2, 0, 0]);
  check('a deflection bonus is on every one, and CMD', acOf({ type: 'deflection', ac: 2 }), [2, 2, 2, 2, 2]);
  check('a dodge bonus is lost flat-footed', acOf({ type: 'dodge', ac: 1 }), [1, 1, 0, 1, 0]);
  check('an untyped bonus is on all three armour classes', acOf({ ac: 3 }), [3, 3, 3, 0, 0]);
  check('a typed penalty reaches everything, CMD too', acOf({ type: 'shield', ac: -2 }), [-2, -2, -2, -2, -2]);
  check('the breakdown gives touch AC nothing from the shield',
    [acOf({ type: 'shield', ac: 4 }) && (c.breakdown('touch').adjustments || []).length,
      c.breakdown('ac').adjustments.map((p) => [p.label, p.value])], [0, [['Ward', 4]]]);

  // Rounds: one off per round, off at none, one undo step.
  c.data.buffs = [buff({ name: 'Haste', attack: 1, rounds: 2 }), buff({ name: 'Bless', attack: 1 })];
  c.recompute();
  c.clearUndo();
  c.buffRound();
  check('a round off', [c.data.buffs[0].rounds, c.data.buffs[0].on, c.playActions[0].label], [1, true, 'Next round']);
  c.buffRound();
  check('at none it switches off, and the label says so',
    [c.data.buffs[0].rounds, c.data.buffs[0].on, c.data.buffs[1].on, c.playActions[0].label], [0, false, true, 'Next round, Haste ended']);
  check('a round with nothing counting is not an action', [c.buffRound().ticked, c.playActions.length], [0, 2]);
  c.undo();
  check('undo puts it back on', [c.data.buffs[0].rounds, c.data.buffs[0].on, c.conditionState.delta.melee], [1, true, 2]);
  advanceTurn(c, true);
  check('the session board’s Next turn is a round too', [c.data.buffs[0].on, c.playActions[0].label], [false, 'Next turn, Haste ended']);
}

console.log('ABP stacks with gear and buffs of its type, up to the cap');
{
  // 10th level: ABP gives +3 resistance and +2 deflection.
  const c = new Character(blankDocument({ name: 'Cloaked', level: 10 }));
  c.recompute();
  const saves = () => ['fortitude', 'reflex', 'will'].map((k) => c.data.saves[k].total);
  const s0 = saves();
  const ac0 = c.data.defenses.ac;
  c.setItem('equipment.gear', 0, 'name', 'Cloak of Resistance');
  c.setItem('equipment.gear', 0, 'bonuses.0.value', 1);
  c.setItem('equipment.gear', 0, 'bonuses.0.type', 'Resistance');
  c.setItem('equipment.gear', 0, 'bonuses.0.target', 'saves');
  check('a +1 cloak in slotted gear adds 1 on top of ABP’s +3', saves().map((v, i) => v - s0[i]), [1, 1, 1]);
  c.setItem('equipment.gear', 0, 'bonuses.0.value', 4);
  check('a +4 cloak adds 2, to +5', saves().map((v, i) => v - s0[i]), [2, 2, 2]);
  check('and its badge says why', stackingNote(c.forwardedInto('saves.will').from[0]), '  (adds 2: ABP and resistance stack up to +5)');
  c.setItem('equipment.gear', 0, 'bonuses.0.value', 1);

  c.setItem('equipment.gear', 1, 'bonuses.0.value', 1);
  c.setItem('equipment.gear', 1, 'bonuses.0.type', 'Deflection');
  c.setItem('equipment.gear', 1, 'bonuses.0.target', 'ac');
  check('a +1 ring of protection adds 1 on top of ABP’s +2', c.data.defenses.ac - ac0, 1);
  c.setItem('equipment.gear', 1, 'bonuses.0.value', 0);

  // A buff joins the same pair: with the cloak's +1 there, a +2 Resistance
  // buff adds 1 more; Shield of Faith's +4 adds 3, to +5.
  const buff = (o) => ({ name: '', on: true, type: '', rounds: '', attack: 0, damage: 0, ac: 0, saves: 0, skills: 0, initiative: 0, note: '', bonuses: [], ...o });
  c.data.buffs = [buff({ name: 'Resistance', type: 'resistance', saves: 2 }), buff({ name: 'Shield of Faith', type: 'deflection', ac: 4 })];
  c.recompute();
  const cs = c.conditionState;
  check('buffs stack with ABP too', [cs.adjusted.fortitude - s0[0], cs.adjusted.ac - ac0], [2, 3]);
  check('and say why they add less', [cs.buffStacking[0], cs.buffStacking[1]], [
    ['saves: adds only 1, past the resistance bonus already there'],
    ['AC: adds only 3, since ABP and deflection stack up to +5'],
  ]);

  // An ability's enhancement: ABP's +2 Strength and Bull's Strength's +4 are +6.
  c.data.progressionPicks.abp = [{ level: 7, physical: 'Strength', mental: null }];
  c.data.buffs = [buff({ name: 'Bull’s Strength', type: 'enhancement', bonuses: [{ target: 'str', value: 4, valueNum: 4 }] })];
  c.recompute();
  check('Bull’s Strength adds all 4 on top of ABP’s +2 Strength',
    [c.data.abilities.str.score, c.conditionState.scores.str, c.conditionState.buffStacking[0]], [12, 16, undefined]);

  // A source above the cap is not cut to it: it counts on its own, and ABP
  // adds nothing to it. Physical enhancement at CL 21+ is +8; Idealize at
  // 20th makes it +12. Every way onto the sheet gives the same score.
  const strWith = (v, how) => {
    c.data.buffs = [];
    c.setItem('equipment.other', 0, 'note', '');
    c.data.statsBuild.str.tempEnhancement = 0;
    if (how === 'buff') c.data.buffs = [buff({ name: 'Physical Enhancement', type: 'enhancement', bonuses: [{ target: 'str', value: v, valueNum: v }] })];
    if (how === 'column') c.data.statsBuild.str.tempEnhancement = v;
    if (how === 'temp.') c.setItem('equipment.other', 0, 'note', `{str.score += ${v} as temp.enhancement}`);
    if (how === '.temp') c.setItem('equipment.other', 0, 'note', `{str.temp += ${v} as enhancement}`);
    c.recompute();
    return c.conditionState.scores.str;
  };
  for (const v of [8, 12]) {
    check(`a +${v} enhancement over ABP’s +2 gives Str ${10 + v} every way`,
      ['buff', 'column', 'temp.', '.temp'].map((how) => strWith(v, how)), [10 + v, 10 + v, 10 + v, 10 + v]);
  }
  check('the buff says ABP drops out', (strWith(8, 'buff'), c.conditionState.buffStacking[0]),
    ['Str: adds only 6, since enhancement above +6 counts on its own, without ABP']);
  strWith(8, 'column');
  check('the temporary column shows what it adds, and why', [c.data.statsBuild.str.resolved.temporary, tempEnhancementNote(c.data.statsBuild.str)],
    [6, 'Temporary enhancement above +6 counts on its own. ABP and gear add nothing to it.']);
  check('a +4 there adds all of it, to +6', strWith(4, 'column'), 16);
  check('a +6 there adds 4, to +6', [strWith(6, 'column'), tempEnhancementNote(c.data.statsBuild.str)],
    [16, 'Temporary enhancement stacks with ABP up to +6. 2 is wasted.']);
  c.data.statsBuild.str.gear = 4;
  check('and a +4 adds nothing past a +4 belt', [strWith(4, 'column'), tempEnhancementNote(c.data.statsBuild.str)],
    [16, 'Temporary enhancement does not stack with gear\'s +4. 4 is wasted.']);
  c.data.progressionPicks.abp = [];
  check('with no ABP, a +2 there does not stack with the belt’s +4', [strWith(2, 'column'), tempEnhancementNote(c.data.statsBuild.str)],
    [14, 'Temporary enhancement does not stack with gear\'s +4. 2 is wasted.']);
  check('and a penalty typed there still counts', strWith(-2, 'column'), 12);
  c.data.statsBuild.str.gear = 0;
  strWith(0, 'none');
  check('nothing typed, nothing noted', [c.data.statsBuild.str.resolved.tempEnhancementWasted, tempEnhancementNote(c.data.statsBuild.str)], [undefined, '']);
}

console.log('ability damage and drain -- the modifier, the score, a night’s rest');
{
  const c = new Character(blankDocument({ name: 'Drained', level: 5 }));
  const str = () => c.data.abilities.str;
  const before = { score: str().workingScore, mod: str().totalMod, melee: c.data.attack.totalMelee };
  c.set('abilities.str.damage', 3);
  check('3 damage is −1 to the modifier and leaves the score',
    [str().workingScore, str().totalMod, c.data.attack.totalMelee], [before.score, before.mod - 1, before.melee - 1]);
  c.set('abilities.str.damage', 4);
  check('4 is −2', str().totalMod, before.mod - 2);
  check('and the conditions’ now-figures leave it alone', [c.conditionState.deltas.str, c.conditionState.changed], [0, false]);
  c.set('conditions.fatigued', 1);
  check('fatigue on top is its own −1 to the modifier', c.conditionState.deltas.str, -1);
  c.set('conditions.fatigued', 0);
  c.set('abilities.str.drain', 2);
  check('drain lowers the score itself', [str().workingScore, str().totalMod], [before.score - 2, before.mod - 1 - 2]);
  check('nothing collapses yet', abilityCollapse('str', str()), null);
  c.rest('day');
  check('a New day heals 1 damage, and no drain', [str().damage, str().drain], [3, 2]);
  c.set('abilities.con.drain', c.data.abilities.con.workingScore);
  check('Con worn to 0 is death', abilityCollapse('con', c.data.abilities.con), 'dead');

  // Con takes hit points with it: the maximum and what is left fall together.
  const h = new Character(blankDocument({ name: 'Frail', level: 10 }));
  h.data.abilities.con.drain = 0;
  h.recompute();
  h.applyDamage(5);
  const [cur, max] = [h.hpState.current, h.hpMax];
  h.set('abilities.con.drain', 4);
  check('Con drain lowers current hit points with the maximum, damage taken unchanged',
    [h.hpMax < max, max - cur, h.hpMax - h.hpState.current], [true, 5, 5]);
  h.set('abilities.con.drain', 0);
  check('and restoring it gives them back', [h.hpMax, h.hpState.current], [max, cur]);
}

console.log('conditions -- skill penalties by ability and by skill, bleed, non-proficiency');
{
  const c = new Character(blankDocument({ name: 'Unlucky', level: 5 }));
  const skill = (name) => c.data.skills.find((s) => s.name === name);
  c.set('conditions.blinded', 1);
  let cs = c.conditionState;
  check('blinded is −4 on a Dex skill and on Perception, nothing on a mental one',
    [skillConditionDelta(cs, skill('Acrobatics')), skillConditionDelta(cs, skill('Perception')), skillConditionDelta(cs, skill('Diplomacy'))],
    [-4, -4, 0]);
  c.set('conditions.blinded', 0);
  c.set('conditions.dazzled', 1);
  cs = c.conditionState;
  check('dazzled is −1 on attack and on Perception', [cs.delta.melee, skillConditionDelta(cs, skill('Perception'))], [-1, -1]);
  check('the d20 copy reads the same', skillRollSpec(c.data, c.data.skills.indexOf(skill('Perception')), cs).rolls[0].formula,
    `1d20${fmt((Number(skill('Perception').bonus) || 0) - 1)}`);
  c.set('conditions.dazzled', 0);

  // Bleed comes off at the start of the turn, with the turn, as one action.
  c.set('conditions.bleed', 3);
  const hp = c.hpState.current;
  c.clearUndo();
  advanceTurn(c, true);
  check('bleed 3 is 3 damage at Next turn, named on the undo', [hp - c.hpState.current, c.playActions[0].label], [3, 'Next turn, bleed 3']);
  c.undo();
  check('and undoes with it', c.hpState.current, hp);
  c.set('conditions.bleed', 0);

  // A weapon the character is not proficient with is −4 to hit.
  c.set('identity.proficiencies.weapons', ['Longsword']);
  c.listAdd('equipment.weapons', { ...blankWeapon(), name: 'Greataxe', baseWeapon: 'greataxe', groups: ['Axes'], attackType: 'Melee' });
  const axe = () => c.list('equipment.weapons').at(-1);
  check('not proficient, −4 applied', [axe().proficient, axe().nonproficiency], [false, -4]);
  const flagged = axe().attackTotal;
  c.setItem('equipment.weapons', c.list('equipment.weapons').length - 1, 'nonproficiencyPenalty', false);
  check('a row with the −4 already in Misc can switch it off', axe().attackTotal, flagged + 4);

  // A row flagged before the sheet applied it keeps its total.
  const old = JSON.parse(JSON.stringify(c.toJSON()));
  delete old.equipment.weapons.at(-1).nonproficiencyPenalty;
  old.corrections = old.corrections.filter((n) => n !== 'nonproficiency-penalty');
  const reopened = new Character(old);
  check('an old non-proficient row opens with the −4 off', reopened.list('equipment.weapons').at(-1).nonproficiencyPenalty, false);
}

console.log('the play log -- every action, its undo and redo, notes, kept through a snapshot undo');
{
  const c = new Character(blankDocument({ name: 'Logger', level: 5 }));
  const texts = () => c.playLog.map((e) => e.text);
  c.applyDamage(5);
  c.applyHealing(2);
  check('actions are logged newest first', texts(), ['heal 2', '5 damage']);
  c.undo();
  check('an undo adds a line and keeps the one it undid', texts(), ['Undid heal 2', 'heal 2', '5 damage']);
  c.redoLast();
  check('so does a redo', texts()[0], 'Redid heal 2');
  c.addLogNote('Session 12: the hydra');
  check('a note is a line of its own', [c.playLog[0].text, c.playLog[0].kind], ['Session 12: the hydra', 'note']);
  c.listAdd('equipment.weapons', { name: 'Spare Axe', dice: '1d8' });
  c.listRemove('equipment.weapons', c.list('equipment.weapons').length - 1);
  c.applyDamage(1);
  c.undo();   // the damage
  c.undo();   // the removal: a snapshot, older than the log
  check('a snapshot undo leaves the log as it is', texts().slice(0, 3), ['Undid 1 damage', '1 damage', 'Session 12: the hydra']);
  check('and the log is saved with the character', JSON.parse(JSON.stringify(c.toJSON())).log.length, c.playLog.length);
  for (let i = 0; i < LOG_MAX + 10; i++) c.addLogNote(`n${i}`);
  check('the oldest go past the cap', [c.playLog.length, c.playLog[0].text], [LOG_MAX, `n${LOG_MAX + 9}`]);
}

console.log('from level -- feats, granted feats and bonus talents wait for the level they are gained at');
{
  const c = new Character(blankDocument({ name: 'Planner', level: 5 }));
  const stealth = () => c.forwardedInto('skill.stealth')?.total ?? 0;
  // A feat in the 9th-level Level Up slot is the plan at 5th.
  const lu = c.data.featGroups.findIndex((g) => g.levelUp);
  const slot9 = c.data.featGroups[lu].entries.findIndex((f) => String(f.detail) === '9');
  Object.assign(c.data.featGroups[lu].entries[slot9], { name: 'Skill Focus (Stealth)', note: '{skill.stealth += 3}' });
  // Another group's feat says its own level; one with none is had now.
  c.data.featGroups.push({ name: 'Bonus', entries: [
    { name: 'Alertness', detail: 'Trait', note: '{skill.perception += 2}', level: 7 },
    { name: 'Toughness', detail: 'Fighter', note: '' },
  ] });
  c.data.grantedFeats.others.push({ source: 'Oath 2', name: 'Iron Will', note: '{saves.will += 2}', level: 6 });
  c.data.training.magic.bonusTalents = [{ talent: 'Darkness', sphere: 'Dark', source: 'Item', notes: '', level: 8 }];
  c.recompute();
  const names = () => featNames(c.data);
  check('nothing waiting counts yet: no bonus, no name, no sphere',
    [stealth(), c.forwardedInto('skill.perception')?.total ?? 0, c.forwardedInto('saves.will')?.total ?? 0,
      names().includes('Skill Focus (Stealth)'), names().includes('Alertness'), names().includes('Iron Will'),
      names().includes('Toughness'), possessedSpheres(c).has('dark')],
    [0, 0, 0, false, false, false, true, false]);
  check('the plan still lists them', featNames(c.data, { planned: true }).includes('Alertness'), true);
  c.set('identity.level', 9);
  check('at 9th all of it has arrived',
    [stealth(), c.forwardedInto('skill.perception')?.total, c.forwardedInto('saves.will')?.total,
      names().includes('Skill Focus (Stealth)'), possessedSpheres(c).has('dark')],
    [3, 2, 2, true, true]);
}

console.log('undo at the table -- cards, a use, slots across a rest');
{
  const c = new Character(blankDocument({ name: 'Dealer', level: 5 }));
  let seed = 7;
  c.rng = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  c.data.cardcasting.enabled = true;
  c.data.cardcasting.cards = [
    { name: 'Bolt', qty: 3, color: 'R', mana: '', effect: 'Deal damage', art: '', dice: '' },
    { name: 'Ward', qty: 3, color: 'W', mana: '', effect: 'Shield', art: '', dice: '' },
  ];
  c.recompute();
  const t = () => c.data.cardcasting.table;
  const piles = () => JSON.stringify([t().deck, t().hand, t().discard]);
  c.tableStart();
  const opened = piles();
  c.tableDraw(1);
  const drawn = t().hand.at(-1);
  c.applyDamage(4);
  const undrawn = c.undoPlay(c.playActions[1].seq);
  check('a draw goes back out of turn, to the top of the deck',
    [undrawn.ok, t().hand.includes(drawn), t().deck[0], c.hpState.max - c.hpState.current], [true, false, drawn, 4]);
  c.tableDraw(1);
  const card = t().hand.at(-1);
  c.tablePlay(card, 'cast');
  const name = c.tableCard(card).name;
  check('but not once the card has been played', c.undoPlay(c.playActions.find((a) => a.label === 'Draw a card').seq).reason,
    `Cast ${name} changed the same thing since. Undo that first.`);
  while (c.playActions.length > 1) c.undoPlay();
  check('newest first, back to the opening hand', piles(), opened);

  const d = new Character(blankDocument({ name: 'Caster', level: 5 }));
  const ki = d.addTracker({ name: 'Ki', maxFormula: '5' });
  d.set('session', { cards: [{ id: 'a', title: 'Flurry', type: 'standard', resource: ki.id, cost: '2' }] });
  useSessionAction(d, sessionState(d).cards[0]);
  d.applyDamage(3);
  const use = d.undoPlay(d.playActions.find((a) => a.label === 'Flurry').seq);
  check('a Use is named for its card, and goes back alone: its action and its resource',
    [use.ok, d.trackers.find((x) => x.id === ki.id).current, sessionState(d).spent.standard ?? 0, d.hpState.max - d.hpState.current],
    [true, 0, 0, 3]);
  useSessionAction(d, { type: 'standard' });
  check('a bare spend is named for its action', d.playActions[0].label, 'standard action');

  d.listAdd('vancian.prepared', { prepUsed: '', classLevel: '', name: 'Shield', note: '', uses: 2, used: 0 });
  d.play('Shield 2 → 1', () => d.setItem('vancian.prepared', 0, 'used', 1));
  d.rest('day');
  check('a slot spent before a new day waits for the new day to go first',
    d.undoPlay(d.playActions.find((a) => a.label.startsWith('Shield')).seq).reason,
    'New day changed the same thing since. Undo that first.');
  check('then comes back spent, and then unspent',
    [d.undoPlay().label, d.data.vancian.prepared[0].used, d.undoPlay().label, d.data.vancian.prepared[0].used],
    ['New day', 1, 'Shield 2 → 1', 0]);
}

console.log('talent requirements read every talent the tally counts');
{
  // Perception's sphere ranks need Great Senses (Scout). A guile class that
  // reaches martial spends its free pick there; the tally counted it, but the
  // requirement never saw its name and called it missing.
  const s = new Character(blankDocument({ name: 'Reach' }));
  s.data.identity.level = 6;
  s.addGuileClass('Shifter');
  s.set('training.guile.classes.0.expertise', 'Virtuoso');
  s.set('training.guile.classes.0.classLevelsOverride', 6);
  s.setGuileBlend(0, 'combat', true);
  s.setGuileBlend(0, 'magic', true);
  const g = s.data.training.guile.classes[0];
  const anyAt = g.levels.findIndex((lv) => lv.granted);
  const utilAt = g.levels.findIndex((lv) => lv.utilityGranted);
  s.set(`training.guile.classes.0.levels.${anyAt}.sphere`, 'Scout');
  s.set(`training.guile.classes.0.levels.${anyAt}.talent`, 'Great Senses');
  const perception = () => s.trainingSkillRanks.find((r) => r.skill === 'Perception');
  check('a guile pick that lands on combat meets a talent requirement', perception().state, 'met');
  s.set(`training.guile.classes.0.levels.${anyAt}.talent`, 'Sniper');
  check('and a different name there is a plain no', perception().state, 'unmet');

  // Its [utility] slot, spent magically on a veil tradition.
  s.set(`training.guile.classes.0.levels.${utilAt}.utilitySphere`, 'Veilweaving');
  s.set(`training.guile.classes.0.levels.${utilAt}.utilityTalent`, "Daevic's Tradition");
  check('a [utility] talent opens its veil list', veilTraditionClasses(s), ['Daevic']);

  // A blended pool kept on the magic side whose martial talent is Great Senses.
  const doc = blankDocument({ name: 'Magic owned' });
  doc.identity.level = 4;
  const levels = Array.from({ length: 20 }, (_, i) => ({ level: i + 1, talent: null, sphere: null, notes: null }));
  Object.assign(levels[0], { sphere: 'Scout', talent: 'Great Senses' });
  doc.training = {
    ...(doc.training || {}),
    magic: { classes: [{ name: 'Hybrid', type: 'High', talentsPerLevel: 'High Caster', classLevelsOverride: 4, levels }] },
    combat: { classes: [{ name: 'Hybrid', type: 'Expert', classLevelsOverride: 4, levels: [] }] },
  };
  const h = new Character(doc);
  check('a blended pool owned by the other side meets it too',
    [h.data.training.combat.tally.Scout, h.trainingSkillRanks.find((r) => r.skill === 'Perception').state], [1, 'met']);
}

console.log('a guile sphere listed twice pays once');
{
  const c = new Character(blankDocument({ name: 'Twice' }));
  c.set('identity.level', 8);
  c.listAdd('training.guile.bonusTalents', { sphere: 'Study', talent: 'Lore Expert' });
  c.addGuileSphere('Study');
  c.addGuileSphere('Study');
  c.setItem('training.guile.spheres', 0, 'skill', 'Perception');
  c.setItem('training.guile.spheres', 1, 'skill', 'Sense Motive');
  const rows = c.data.training.guile.sphereRows;
  const ranks = (name) => c.data.skills.find((x) => x.name === name).totalRanks;
  check('the first row pays its skill', [rows[0].paysRanks, ranks('Perception')], [true, 5]);
  check('the second points back at it and pays nothing',
    [rows[1].repeatOf, rows[1].talents, rows[1].ranksGranted, rows[1].paysRanks, ranks('Sense Motive')],
    [0, 0, 0, false, 0]);
  check('sphere.study reads the first row', c.scope().sphere.study.ranks, 5);
  check('the panel says so', guilePanels.renderGuilePanel(c).includes('already listed above'), true);
  c.listRemove('training.guile.spheres', 0);
  check('remove the first and the second takes over',
    [c.data.training.guile.sphereRows[0].repeatOf, ranks('Sense Motive')], [null, 5]);
}

console.log('customized weapons -- one sphere list, offered and checked');
{
  const before = sphereCatalogue();
  setSphereCatalogue({ spheres: [
    { name: 'Shadowcraft', kind: 'magic', talents: [] },
    { name: 'Gunslinging', kind: 'combat', talents: [] },
    { name: 'Lockcraft', kind: 'guile', talents: [] },
  ] });
  const c = new Character(blankDocument({ name: 'Armiger' }));
  c.set('identity.level', 5);
  c.listAdd('training.combat.classes', { name: 'Armiger', type: 'Expert', classLevelsOverride: 5, levels: [] });
  c.addCustomization('Armiger', { sets: { start: 1, gainsAt: '' }, talents: { start: 2, gainsAt: '' } });
  const cust = () => c.data.training.combat.customizations[0];
  check('a martial track offers the pack martial sphere',
    [trackSphereNames(cust().spec).includes('Gunslinging'), trackSphereNames(cust().spec).includes('Shadowcraft')],
    [true, false]);
  const list = 'training.combat.customizations.0.sets.0.talents';
  c.setItem(list, 0, 'sphere', 'Gunslinging');
  c.setItem(list, 1, 'sphere', 'Shadowcraft');
  const flags = () => cust().sets[0].talents.slice(0, 2).map((r) => !!r.offList);
  check('a pack sphere it offers is not flagged; the magic one is', flags(), [false, true]);
  check('a pack magic sphere counts on the magic side',
    [c.data.training.combat.tally.Shadowcraft, c.data.training.magic.tally.Shadowcraft], [undefined, 1]);
  c.setCustomizationRule(0, 'spheres', 'both');
  const both = trackSphereNames(cust().spec);
  check('martial and magical offers both, and no skill sphere',
    [both.includes('Shadowcraft'), both.includes('Gunslinging'), both.includes('Lockcraft'), both.includes('Study')],
    [true, true, false, false]);
  check('and flags nothing', flags(), [false, false]);
  setSphereCatalogue(before);
}

console.log('customized weapons -- the drawn weapon’s talents read {…}');
{
  const c = new Character(blankDocument({ name: 'Armiger' }));
  c.set('identity.level', 3);
  c.listAdd('training.combat.classes', { name: 'Armiger', type: 'Expert', classLevelsOverride: 3, levels: [] });
  c.addCustomization('Armiger', { sets: { start: 2, gainsAt: '' }, talents: { start: 1, gainsAt: '' } });
  const base = c.data.attack.totalMelee;
  c.setItem('training.combat.customizations.0.sets.0.talents', 0, 'talent', 'Keen {attack.melee += 1}');
  c.setItem('training.combat.customizations.0.sets.1.talents', 0, 'talent', 'Heavy {attack.melee += 5}');
  check('the drawn weapon’s talent applies, the stowed one’s does not', c.data.attack.totalMelee - base, 1);
  c.setCustomizationActive(0, 1);
  check('draw the other and it swaps', c.data.attack.totalMelee - base, 5);
}

console.log('alternate training -- every reader takes the branch the player ticked');
{
  // Levels written out of order, a talent at 1st whose "already had it"
  // branch is a feat, and a second technique that teaches a skill sphere.
  const grants = {
    1: [{ talent: true, name: 'Athletics Sphere', alt: { feat: true, name: 'Bonus feat' } }],
    3: [{ talent: true, name: 'Wall Stunt' }],
    5: [{ talent: true, name: 'Air Stunt' }],
  };
  setAltTrainingTables({
    levels: [5, 1, 3],
    repeatFrom: 99,
    techniques: [
      { name: 'Test Body', talents: { side: 'combat', sphere: 'Athletics' }, grants },
      { name: 'Test Mind', talents: { side: 'guile', sphere: 'Study' }, grants },
    ],
  });
  const c = new Character(blankDocument({ name: 'Trainee' }));
  c.set('identity.level', 5);
  c.set('altTraining.technique', 'Test Body');
  const counts = () => c.data.altTraining.calc.counts;
  const athletics = () => c.data.training.combat.tally.Athletics;
  check('the ladder is drawn in level order', c.data.altTraining.calc.rows.map((r) => r.level), [1, 3, 5]);
  check('three talents on the tab and in the tally', [counts().talent, athletics()], [3, 3]);
  c.set('altTraining.alt.1', true);
  check('already had it: a feat instead, on the tab and in the tally alike',
    [counts().talent, counts().feat, athletics()], [2, 1, 2]);
  check('and so do the sphere skill ranks',
    c.trainingSkillRanks.find((r) => r.skill === 'Climb').talents, 2);

  c.set('altTraining.alt.1', false);
  c.set('altTraining.technique', 'Test Mind');
  check('a skill-sphere technique counts on the guile side',
    [c.data.training.guile.tally.Study, c.data.training.combat.tally.Athletics], [3, undefined]);
  setAltTrainingTables(merged.altTraining);
}

console.log('sphere names -- one sphere however it was capitalised');
{
  const c = new Character(blankDocument({ name: 'Lower' }));
  c.set('identity.level', 4);
  c.listAdd('training.combat.bonusTalents', { sphere: 'boxing', talent: 'Haymaker' });
  c.listAdd('training.combat.bonusTalents', { sphere: 'Boxing', talent: 'Jab' });
  c.listAdd('training.magic.classes', { name: 'Incanter', type: 'High', classLevelsOverride: 4, levels: [] });
  c.listAdd('training.magic.sphereBonuses', { sphere: 'dark', clBonus: 2, dcBonus: 1 });
  const combatRow = c.data.training.combat.sphereRows.filter((r) => r.sphere.toLowerCase() === 'boxing');
  check('boxing and Boxing are one row, with both talents', combatRow.map((r) => [r.sphere, r.talents]), [['Boxing', 2]]);
  check('the tally has one key', Object.keys(c.data.training.combat.tally), ['Boxing']);
  const dark = c.data.training.magic.sphereRows.filter((r) => r.sphere.toLowerCase() === 'dark');
  check('a bonus row typed as dark applies to Dark',
    dark.map((r) => [r.sphere, r.clBonusNum, r.dcBonusNum]), [['Dark', 2, 1]]);
  c.setSphereBonus('magic', 'Dark', 'clBonus', 3);
  check('and an edit to Dark writes that same row',
    [c.data.training.magic.sphereBonuses.length, c.data.training.magic.sphereBonuses[0].clBonus], [1, 3]);
}

console.log('a pack sphere with no kind -- on the table its talents put it on');
{
  const before = sphereCatalogue();
  setSphereCatalogue({ spheres: [{ name: 'Mystery', kind: '', talents: [] }] });
  const c = new Character(blankDocument({ name: 'Kindless' }));
  c.set('identity.level', 6);
  c.listAdd('training.magic.classes', { name: 'Incanter', type: 'High', classLevelsOverride: 6, levels: [] });
  const on = (side) => (c.data.training[side].sphereRows || []).some((r) => r.sphere === 'Mystery');
  check('untrained, it sits on neither table', [on('combat'), on('magic')], [false, false]);
  c.listAdd('training.magic.bonusTalents', { sphere: 'Mystery', talent: 'A' });
  check('a magic talent puts it on the magic table only', [on('combat'), on('magic')], [false, true]);
  const magicDC = c.data.training.magic.sphereRows.find((r) => r.sphere === 'Mystery').dc;
  c.listAdd('training.combat.bonusTalents', { sphere: 'Mystery', talent: 'B' });
  check('trained both ways, sphere.mystery counts both and keeps the DC of the side it has more on',
    [on('combat'), c.scope().sphere.mystery.talents, c.scope().sphere.mystery.dc], [true, 2, magicDC]);
  setSphereCatalogue(before);
}

console.log('splitting a blended class, and filling notes, can be undone');
{
  const c = new Character(blankDocument({ name: 'Split' }));
  c.set('identity.level', 4);
  c.listAdd('training.combat.classes', { name: 'Hybrid', type: 'Expert', classLevelsOverride: 4,
    levels: Array.from({ length: 20 }, (_, i) => ({ level: i + 1, talent: null, sphere: null, notes: null })) });
  c.setBlended('combat', 0, true);
  const twin = () => (c.data.training.magic.classes || []).find((x) => x.name === 'Hybrid');
  c.set(`training.magic.classes.${c.data.training.magic.classes.indexOf(twin())}.type`, 'Mid');
  c.setBlended('combat', 0, false);
  check('unticking drops the twin it added', twin(), undefined);
  check('and one undo brings it back with its casting type',
    [c.undo(), twin()?.type, c.data.training.combat.classes[0].blended], ['Split Hybrid from its magic half', 'Mid', true]);
  c.setBlendedSkill('combat', 0, true);
  c.setBlendedSkill('combat', 0, false);
  check('unticking skill talents is a step too', [c.undo(), c.data.training.combat.classes[0].blendedSkill],
    ['Stopped Hybrid counting skill talents', true]);
  const before = sphereCatalogue();
  setSphereCatalogue({ spheres: [{ name: 'Boxing', kind: 'combat', talents: [{ name: 'Haymaker', text: 'Hit hard.' }] }] });
  c.set('training.combat.classes.0.levels.0.sphere', 'Boxing');
  c.set('training.combat.classes.0.levels.0.talent', 'Haymaker');
  const note = () => c.data.training.combat.classes[0].levels[0].notes;
  check('Fill notes fills, and is one step back', [c.fillTalentNotes('combat'), note(), c.undo(), note() ?? null],
    [1, 'Hit hard.', 'Filled talent notes', null]);
  setSphereCatalogue(before);
}

console.log('a guile sphere row with talents offers no ×');
{
  const c = new Character(blankDocument({ name: 'Rows' }));
  c.set('identity.level', 4);
  c.listAdd('training.guile.bonusTalents', { sphere: 'Study', talent: 'Lore Expert' });
  c.addGuileSphere('Bluster');
  const html = guilePanels.renderGuilePanel(c);
  const removable = (i) => html.includes(`data-remove="training.guile.spheres|${i}"`);
  const studyAt = c.data.training.guile.spheres.findIndex((r) => r.sphere === 'Study');
  const blusterAt = c.data.training.guile.spheres.findIndex((r) => r.sphere === 'Bluster');
  check('the trained sphere has no live ×; the untrained one does', [removable(studyAt), removable(blusterAt)], [false, true]);
  check('and says why', html.includes('Study has 1 talent, so it stays on the table.'), true);
}

console.log('Fill notes counts the rows each tab draws');
{
  const before = sphereCatalogue();
  setSphereCatalogue({ spheres: [
    { name: 'Boxing', kind: 'combat', talents: [{ name: 'Haymaker', text: 'Hit hard.' }] },
    { name: 'Study', kind: 'guile', talents: [{ name: 'Lore Expert', text: 'Know things.' }] },
  ] });
  const c = new Character(blankDocument({ name: 'Notes' }));
  c.set('identity.level', 4);
  c.listAdd('training.magic.classes', { name: 'Hybrid', type: 'High', talentsPerLevel: 'High Caster', classLevelsOverride: 4,
    levels: Array.from({ length: 20 }, (_, i) => ({ level: i + 1, talent: null, sphere: null, notes: null })) });
  c.setBlended('magic', 0, true);
  c.setBlendedSkill('magic', 0, true);
  c.set('training.magic.classes.0.utilityRule', 'every');
  const lv = c.data.training.magic.classes[0].levels[0];
  c.set('training.magic.classes.0.levels.0.sphere', 'Boxing');
  c.set('training.magic.classes.0.levels.0.talent', 'Haymaker');
  c.set('training.magic.classes.0.levels.0.utilitySphere', 'Study');
  c.set('training.magic.classes.0.levels.0.utilityTalent', 'Lore Expert');
  check('the pool is drawn on all three tabs, and each tab counts both of its notes',
    ['combat', 'magic', 'guile'].map((k) => c.blankTalentNotes(k)), [2, 2, 2]);
  c.fillTalentNotes('combat');
  check('the martial tab fills the [utility] note too', [lv.notes, lv.utilityNotes], ['Hit hard.', 'Know things.']);
  setSphereCatalogue(before);
}

console.log('the training class picker offers the Planner’s classes');
{
  const c = new Character(blankDocument({ name: 'Planned' }));
  c.set('identity.level', 3);
  c.setProgressionClass(1, 0, 'Incanter');
  check('a class only on the Planner can be picked', classSelectUi.classNames(c).includes('Incanter'), true);
}

console.log('a training side is in use by one rule');
{
  const c = new Character(blankDocument({ name: 'Sides' }));
  const used = () => { const u = c.systemTabsInUse(); return [u.martial, u.magic, u.guile]; };
  check('a blank character uses none of the three', used(), [false, false, false]);
  c.listAdd('training.combat.bonusTalents', { sphere: 'Boxing', talent: 'Haymaker' });
  c.listAdd('training.magic.bonusTalents', { sphere: 'Dark', talent: 'Darkness' });
  check('a bonus talent puts martial and magic in use, as it does guile', used(), [true, true, false]);

  const d = blankDocument({ name: 'No magic' });
  delete d.training.magic;
  const n = new Character(d);
  check('a document with no magic side still gets a magic tab it can add a class on',
    combatPanels.renderMagicPanel(n).includes('data-action="add-training-class" data-side="magic"'), true);
}

console.log('dashboard sphere cards show what the character has');
{
  const levels = () => Array.from({ length: 20 }, (_, i) => ({ level: i + 1, talent: null, sphere: null, notes: null }));
  const caster = new Character(blankDocument({ name: 'Caster' }));
  caster.set('identity.level', 3);
  caster.listAdd('training.magic.classes', { name: 'Incanter', type: 'High', talentsPerLevel: 'High Caster', classLevelsOverride: 3, levels: levels() });
  const card = overviewPanels.dashSystemCards(caster);
  check('a pure caster sees no practitioner DC', [card.includes('Caster level'), card.includes('Practitioner DC')], [true, false]);

  const fighter = new Character(blankDocument({ name: 'Fighter' }));
  fighter.set('identity.level', 3);
  fighter.listAdd('training.combat.classes', { name: 'Armiger', type: 'Expert', talentsPerLevel: 'Expert', classLevelsOverride: 3, levels: levels() });
  fighter.set('training.combat.classes.0.levels.0.sphere', 'Boxing');
  fighter.set('training.combat.classes.0.levels.0.talent', 'Haymaker {haymaker.x = 2}');
  fighter.set('training.combat.classes.0.levels.9.sphere', 'Boxing');
  fighter.set('training.combat.classes.0.levels.9.talent', 'Future Punch');
  fighter.addCustomization('Armiger', { sets: { start: 1, gainsAt: '' }, talents: { start: 1, gainsAt: '' } });
  fighter.setItem('training.combat.customizations.0.sets.0.talents', 0, 'talent', 'Weapon Trick');
  const fcard = overviewPanels.dashSystemCards(fighter);
  check('a martial-only block prints no caster level, and its practitioner DC',
    [fcard.includes('Caster level'), fcard.includes('Practitioner DC')], [false, true]);
  check('the talents card leaves out a talent at a level not reached, and lists the drawn weapon’s',
    [fcard.includes('Haymaker'), fcard.includes('Future Punch'), fcard.includes('Weapon Trick')], [true, false, true]);
  check('and its hover shows the text as it reads, not the raw braces', fcard.includes('title="Haymaker {'), false);
}

console.log('customized weapons -- the armiger’s counts by default, and a note per talent');
{
  const before = sphereCatalogue();
  setSphereCatalogue({ spheres: [{ name: 'Boxing', kind: 'combat', talents: [{ name: 'Haymaker', text: 'Hit hard.' }] }] });
  const c = new Character(blankDocument({ name: 'Armiger' }));
  c.set('identity.level', 11);
  c.listAdd('training.combat.classes', { name: 'Armiger', type: 'Expert', classLevelsOverride: 11, levels: [] });
  const block = c.addCustomization('Armiger');
  check('3 weapons + 1 at 11th; 1 talent + 1 at 3rd, 7th and 11th', [block.setCount, block.talentCount], [4, 4]);

  const list = 'training.combat.customizations.0.sets.0.talents';
  c.setItem(list, 0, 'sphere', 'Boxing');
  c.setTalentEntry(list, 0, 'Haymaker', { sphere: 'sphere', notes: 'notes' });
  const row = () => c.data.training.combat.customizations[0].sets[0].talents[0];
  check('naming a known talent fills its note', row().notes, 'Hit hard.');
  c.setItem(list, 0, 'notes', '');
  check('and Fill notes reaches weapon talents', [c.blankTalentNotes('combat'), c.fillTalentNotes('combat'), row().notes], [1, 1, 'Hit hard.']);

  const pop = talentPopHtml(c, JSON.stringify({ k: 'wtalent', p: `${list}|0` }));
  check('hovering the name shows name and sphere, then the text',
    [pop.includes('<span class="bdname">Haymaker</span><span class="bdsphere">Boxing</span>'), pop.includes('Hit hard.')], [true, true]);

  const shut = combatPanels.renderMartialPanel(c);
  check('the note starts folded behind an arrow', [shut.includes(`data-collapse="wnote:${list}|0"`), shut.includes(`data-item="${list}|0|notes"`)], [true, false]);
  c.data.uiPrefs.collapsed = { ...(c.data.uiPrefs.collapsed || {}), [`wnote:${list}|0`]: false };
  check('opened, the note is there to edit', combatPanels.renderMartialPanel(c).includes(`data-item="${list}|0|notes"`), true);
  setSphereCatalogue(before);
}

console.log('a maneuver bonus waits for the maneuver to be readied');
{
  const c = new Character(blankDocument({ name: 'Warlord' }));
  c.set('maneuvers.disciplines', [{ name: 'Golden Lion', known: [], custom: [], notes: {} }]);
  const will = () => c.data.saves.will.total;
  const base = will();
  c.setManeuverNote('maneuvers.disciplines.0', 'Roar', 'Steady {saves.will += 2} {roar.size = 30}');
  check('not readied: the bonus waits, the name is there', [will() - base, c.scope().roar.size], [0, 30]);
  c.toggleManeuver('maneuvers.disciplines.0', 'Roar', true);
  check('readied: it applies', will() - base, 2);
}

console.log('a psionic power’s note reads {…}');
{
  const c = new Character(blankDocument({ name: 'Psion' }));
  c.set('psionics.classes', [{ name: 'Psion', stat: 'Int', powers: [{ name: 'Mind Thrust', level: '1', note: 'Deals {thrust.dice = 2}d10' }] }]);
  check('a name defined in a power note can be read', c.scope().thrust?.dice, 2);
  check('and the Formulas tab says where it is', describeSource('powerNote:0:0'), 'power 1 of manifesting class 1, its note');
  {
    const doc = { mythic: { abilities: [{ name: 'Beyond Morality', featChoice: 'Mythic Improved Initiative {initiative += 1}' }, { name: '', featChoice: '' }] } };
    check('a mythic feat is named as a feat is',
      [describeSource('mythic:0:featEffect', doc), describeSource('mythic:0:featChoice', doc)],
      ['Mythic Improved Initiative, its effect', 'Mythic Improved Initiative']);
    check('and a path ability by its own name',
      [describeSource('mythic:0:effect', doc), describeSource('mythic:0', doc)], ['Beyond Morality, its effect', 'Beyond Morality']);
    check('a row with no name keeps its tier',
      [describeSource('mythic:1:featEffect', doc), describeSource('mythic:1:effect', doc)],
      ['the tier 2 feat’s effect', 'the tier 2 ability’s effect']);
  }
}

console.log('an added veilweaving class row is shown until it is filled or removed');
{
  const c = new Character(blankDocument({ name: 'Weaver' }));
  const before = (c.data.akashic.classes || []).length;
  c.listAdd('akashic.classes', { name: '', mod: null, levelOverride: null, essenceCap: 0, bonusCap: 0, added: true });
  const shown = (m) => subsystemPanels.akashicPanel(m, {}).includes(`data-remove="akashic.classes|${before}"`);
  check('the blank row it adds is on the panel, with its ×', shown(c), true);
  check('and still after a save and reload', shown(new Character(JSON.parse(JSON.stringify(c.toJSON())))), true);
}

console.log('the psionic prerequisite reads the Psionics tab');
{
  const c = new Character(blankDocument({ name: 'Mind' }));
  c.set('identity.level', 3);
  const tech = { prereq: { key: 'psionics', text: 'Ability to manifest powers' } };
  check('no class: unmet', altTrainingPrereq(c, tech).state, 'unmet');
  c.set('psionics.classes', [{ name: 'Psion', stat: 'Int', powers: [] }]);
  check('a class with no levels: unmet', altTrainingPrereq(c, tech).state, 'unmet');
  c.setItem('psionics.classes', 0, 'manifesterLevelOverride', 3);
  check('a manifester level: met', [altTrainingPrereq(c, tech).state, altTrainingPrereq(c, tech).detail], ['met', 'Psion (manifester level 3).']);
}

console.log('a receptacle ticked off holds no essence');
{
  const c = new Character(blankDocument({ name: 'Weaver' }));
  c.set('akashic.otherReceptacles', [{ name: 'Totem', essence: 2, active: true }, { name: 'Belt', essence: 3, active: false }]);
  check('only the active one counts as used', c.data.akashic.calc.used, 2);
}

console.log('essence names: no fold, no hiding, no essence.x');
{
  const c = new Character(blankDocument({ name: 'Weaver' }));
  c.set('akashic.slots', [
    { slot: 'Hands', veils: [{ name: 'A', essence: 1 }] },
    { slot: 'Hands', veils: [{ name: 'B', essence: 4 }] },
    { slot: '', veils: [{ name: 'C', essence: 5 }] },
  ]);
  c.set('akashic.otherReceptacles', [{ name: 'Pool', essence: 3 }, { name: '', essence: 6 }]);
  const e = c.scope().essence;
  check('a second Hands slot goes on from hands3', [e.hands, e.hands2, e.hands3, e.hands4], [1, 0, 4, 0]);
  check('a receptacle named Pool is pool_2; the pool total stays', [e.pool_2, e.pool], [3, 0]);
  check('nothing unnamed is published', 'x' in e, false);
}

console.log('bound names: 1 when the veil is bound, under the essence names');
{
  const c = new Character(blankDocument({ name: 'Weaver' }));
  c.set('akashic.slots', [
    { slot: 'Hands', bound: true, twinveil: true, veils: [{ name: 'A', essence: 1 }, { name: 'B', essence: 2 }] },
    { slot: 'Shoulders', bound: false, veils: [{ name: 'C', essence: 3, desc: 'Arms {asura_str = 4 * bound.self}' }] },
    { slot: 'Belt', bound: true, veils: [] },
  ]);
  c.set('akashic.kheshig', [{ label: 'Weapon Veil (Kheshig)', slot: 'Hands', bound: true, veils: [{ name: 'K', essence: 2 }] }]);
  c.set('akashic.otherReceptacles', [{ name: 'Totem', essence: 2, active: true }]);
  const b = () => c.scope().bound;
  check('a bound twinned slot binds both veils', [b().hands, b().hands2], [1, 1]);
  check('an unbound slot reads 0', [b().shoulders, b().shoulders2], [0, 0]);
  check('a bound slot with no veil in it reads 0', [b().belt, b().belt2], [0, 0]);
  check('a Kheshig receptacle reads its own bind', b().weapon, 1);
  check('another receptacle holds no veil, so 0', b().totem, 0);
  check('the same names as essence, without the totals',
    Object.keys(b()), Object.keys(c.scope().essence).filter((k) => !['pool', 'temp', 'total', 'used', 'free', 'cap'].includes(k)));
  check('a formula can read it', c.renderProse('{= 2 * bound.hands}').map((s) => s.value), [2]);

  const shoulders = c.data.akashic.slots[1].veils[0];
  check('bound.self in a veil is that veil', [
    c.renderProse('{= bound.self}', c.veilScope(c.data.akashic.slots[0].veils[1])).map((s) => s.value)[0],
    c.renderProse('{= bound.self}', c.veilScope(shoulders)).map((s) => s.value)[0],
    c.renderProse('{= bound.self}', c.veilScope(c.data.akashic.kheshig[0].veils[0])).map((s) => s.value)[0],
  ], [1, 0, 1]);
  check('without a veil there is no bound.self',
    c.renderProse('{= bound.self}').map((s) => s.error !== undefined), [true]);
  check('a definition in an unbound veil reads 0', c.renderProse('{asura_str}').map((s) => s.value), [0]);
  c.setItem('akashic.slots', 1, 'bound', true);
  check('binding the slot moves both the name and the definition',
    [b().shoulders, c.renderProse('{asura_str}').map((s) => s.value)[0]], [1, 4]);
}

console.log('a chakra matches however the page wrote it');
{
  const before = veilCatalogue();
  setVeilCatalogue({ veils: [{ name: 'Bracers of Thought', slot: 'Wrists' }, { name: 'Gloves of Ash', slot: 'Hands, Wrists' }, { name: 'Crown', slot: 'Head' }] });
  check('Wrist finds the veils written for Wrists', veilsAvailable({ slot: 'Wrist' }).map((v) => v.name), ['Bracers of Thought', 'Gloves of Ash']);
  check('and Head is still not Headband', veilsAvailable({ slot: 'Headband' }).length, 0);
  setVeilCatalogue(before);
}

console.log('readied stances stay stances without the discipline pack');
{
  const before = maneuverCatalogue();
  setManeuverCatalogue({ disciplines: [{ name: 'Golden Lion', entries: [
    { level: 1, kind: 'maneuver', name: 'Roar', type: 'Boost' },
    { level: 1, kind: 'stance', name: 'Pride Stance', type: 'Stance' },
  ] }] });
  const c = new Character(blankDocument({ name: 'Warlord' }));
  c.set('maneuvers.disciplines', [{ name: 'Golden Lion', known: [], custom: [], notes: {} }]);
  c.toggleManeuver('maneuvers.disciplines.0', 'Roar', true);
  c.toggleManeuver('maneuvers.disciplines.0', 'Pride Stance', true);
  const saved = JSON.parse(JSON.stringify(c.toJSON()));
  setManeuverCatalogue({ disciplines: [] });
  const bare = new Character(saved);
  check('with no pack: one maneuver and one stance, as with it',
    [bare.data.maneuvers.calc.maneuvers, bare.data.maneuvers.calc.stances], [1, 1]);
  setManeuverCatalogue(before);
}

console.log('the essence pool cells take formulas');
{
  const c = new Character(blankDocument({ name: 'Veilweaver', level: 9 }));
  const k = () => c.data.akashic.calc;
  const reopened = () => new Character(JSON.parse(JSON.stringify(c.toJSON())));
  c.set('akashic.essence.pool', 'level + 1');
  c.set('akashic.essence.featTraits', 'floor(level / 4)');
  c.set('akashic.essence.fcb', 1);
  check('a formula in a pool cell is worked out',
    [k().typed.pool, k().typed.featTraits, k().pool, k().sources], [{ value: 10, error: null }, { value: 2, error: null }, 10, 3]);
  check('essence.pool reads the worked-out pool', c.scope().essence.pool, 10);
  check('the cells save what was typed',
    [c.toJSON().akashic.essence.pool, c.toJSON().akashic.essence.featTraits, c.toJSON().akashic.calc], ['level + 1', 'floor(level / 4)', undefined]);
  check('a reopened sheet works them out the same', [reopened().data.akashic.calc.pool, reopened().data.akashic.calc.sources], [10, 3]);
  const html = subsystemPanels.akashicPanel(c, {});
  check('the pool cell is a formula box showing what it came to',
    [html.includes('data-set="akashic.essence.pool" data-kind="expr-or-null"'), html.includes('title="level + 1 = 10. Click to edit."')], [true, true]);
  const audited = c.audit().find((r) => r.id === 'essence-featTraits');
  check('and the Formulas tab lists it', [audited?.status, audited?.value, audited?.place], ['ok', 2, 'essence:featTraits']);

  c.set('akashic.essence.fcb', 'floor(level +');
  check('a broken formula adds nothing and says why', [k().typed.fcb.value, !!k().typed.fcb.error, k().sources], [0, true, 2]);
  check('and is listed as broken', c.audit().find((r) => r.id === 'essence-fcb')?.status, 'error');

  // The pool's own totals read 0 inside the pool cells, so a cell that reads
  // them cannot climb from one recompute to the next.
  c.set('akashic.essence.pool', 'essence.pool + essence.total + essence.free + 4');
  c.recompute();
  c.recompute();
  check('a pool cell that reads the pool does not climb', [k().pool, reopened().data.akashic.calc.pool], [4, 4]);
}

console.log('a blank Pool adds up the essence sources');
{
  const c = new Character(blankDocument({ name: 'Veilweaver', level: 9 }));
  const k = () => c.data.akashic.calc;
  const reopened = () => new Character(JSON.parse(JSON.stringify(c.toJSON())));
  const panel = () => subsystemPanels.akashicPanel(c, {});
  c.set('akashic.essence.featTraits', 2);
  check('without a veilweaving class or the sphere, a blank Pool stays 0',
    [k().pool, k().weaves, k().sourcesShort, panel().includes('placeholder="auto: 0"')], [0, false, 2, true]);
  c.set('akashic.essence.featTraits', 0);
  c.set('akashic.classes.0.name', 'Vizier');
  const note = (body) => {
    const at = c.data.notes.length;
    c.listAdd('notes', { title: 'Bonus', body });
    return () => c.listRemove('notes', at);
  };
  check('no sources, no essence', [c.data.akashic.essence.pool, k().pool, k().poolAuto], [0, 0, true]);
  c.set('akashic.essence.featTraits', 2);
  c.set('akashic.essence.fcb', 'floor(level / 9)');
  check('a 0 Pool takes the sources total',
    [k().pool, k().typed.pool.value, k().sourcesShort, c.scope().essence.pool, k().total, k().free], [3, 3, 0, 3, 3, 3]);
  check('the per-day line and the Pool placeholder show it',
    [panel().includes('3 essence per day'), panel().includes('placeholder="auto: 3"'), panel().includes('≠ pool')], [true, true, false]);
  c.set('akashic.essence.pool', 5);
  check('a typed pool replaces it and is checked against the sources', [k().pool, k().poolAuto, k().sourcesShort], [5, false, -2]);
  check('and the panel flags the difference', panel().includes('≠ pool'), true);
  c.set('akashic.essence.pool', 'level - 4');
  check('so does a formula', k().pool, 5);
  c.set('akashic.essence.pool', null);
  check('a cleared Pool takes the sources again', [k().pool, k().poolAuto], [3, true]);
  check('and saves as cleared', [c.toJSON().akashic.essence.pool, reopened().data.akashic.calc.pool], [null, 3]);
  const drop = note('Extra Essence {essence.pool += 2}');
  check('a bonus to essence.pool adds to the sources total', [k().pool, k().poolForwarded, k().sourcesShort], [5, 2, 0]);
  drop();
}

console.log('a blank Radiant Dawn cell counts the Radiant Dawn maneuvers known');
{
  const before = maneuverCatalogue();
  setManeuverCatalogue({ disciplines: [{ name: 'Radiant Dawn', entries: [
    { level: 1, kind: 'maneuver', name: 'Dawn Strike', type: 'Strike' },
    { level: 1, kind: 'stance', name: 'Morning Stance', type: 'Stance' },
    { level: 2, kind: 'maneuver', name: 'Noon Strike', type: 'Strike' },
    { level: 4, kind: 'maneuver', name: 'Zenith', type: 'Boost' },
  ] }, { name: 'Golden Lion', entries: [{ level: 1, kind: 'maneuver', name: 'Roar', type: 'Boost' }] }] });
  const c = new Character(blankDocument({ name: 'Rajah', level: 9 }));
  const rd = () => c.data.akashic.calc.typed.radiantDawn.value;
  c.set('maneuvers.disciplines', [
    { name: 'radiant dawn', known: [], custom: [], notes: {} },
    { name: 'Golden Lion', known: ['Roar'], custom: [], notes: {} },
  ]);
  check('none known, no essence', [rd(), c.data.akashic.calc.radiantDawn], [0, { known: 0, highest: 0, essence: 0 }]);
  const path = 'maneuvers.disciplines.0';
  c.toggleManeuver(path, 'Dawn Strike', true);
  c.toggleManeuver(path, 'Morning Stance', true);
  check('two known, highest level 1: capped at 1', rd(), 1);
  c.toggleManeuver(path, 'Noon Strike', true);
  check('three known, highest level 2: capped at 2', rd(), 2);
  c.toggleManeuver(path, 'Zenith', true);
  check('four known, highest level 4: one each, stances too', [rd(), c.data.akashic.calc.sources], [4, 4]);
  check('other disciplines do not count', c.data.akashic.calc.radiantDawn.known, 4);
  check('the cell shows the count as its placeholder',
    subsystemPanels.akashicPanel(c, {}).includes('placeholder="auto: 4"'), true);

  c.set('akashic.essence.radiantDawn', 6);
  check('a number typed in the cell replaces the count', rd(), 6);
  c.set('akashic.essence.radiantDawn', 'floor(level / 3)');
  check('so does a formula', rd(), 3);
  c.set('akashic.essence.radiantDawn', 0);
  check('0, as a workbook leaves an empty cell, is counted', rd(), 4);
  c.set('akashic.essence.radiantDawn', null);
  check('and so is a cleared cell', rd(), 4);
  check('a reopened sheet counts them the same',
    new Character(JSON.parse(JSON.stringify(c.toJSON()))).data.akashic.calc.typed.radiantDawn.value, 4);
  setManeuverCatalogue(before);
}

console.log('maneuver names match however a pack spelled them');
{
  const before = maneuverCatalogue();
  setManeuverCatalogue({ disciplines: [
    { name: 'Golden Lion', entries: [{ level: 1, kind: 'maneuver', name: 'Roar', type: 'Boost' }] },
    { name: 'Iron Tortoise', entries: [] },
  ] });
  const c = new Character(blankDocument({ name: 'Warlord' }));
  c.set('maneuvers.disciplines', [{ name: 'golden lion', known: ['roar'], custom: [], notes: { roar: 'Loud {roar.x = 1}' } }]);
  const d = () => c.data.maneuvers.disciplines[0];
  check('a readied name an older pack spelled differently stays readied, once',
    [c.data.maneuvers.calc.maneuvers, d().entries.length, d().entries[0].known], [1, 1, true]);
  check('and its note is still read', maneuverDetails(d(), 'Roar').text, 'Loud {roar.x = 1}');
  c.setManeuverNote('maneuvers.disciplines.0', 'Roar', 'Louder');
  check('an edit writes the note it already had', Object.keys(d().notes), ['roar']);
  c.toggleManeuver('maneuvers.disciplines.0', 'Roar', false);
  check('unreadying takes it back', [d().known, c.data.maneuvers.calc.maneuvers], [[], 0]);
  const html = subsystemPanels.maneuversPanel(c, {});
  check('a discipline already trained is not offered again in another case',
    [html.includes('<option value="Golden Lion"'), html.includes('Iron Tortoise')], [false, true]);
  setManeuverCatalogue(before);
}

console.log('a deck manipulation is one thing however it is spelled');
{
  const before = deckManipulationCatalogue();
  setCardcastingTables({ manipulations: [{ name: 'Loaded Hand' }, { name: 'Wild Card' }] });
  const c = new Character(blankDocument({ name: 'Dealer' }));
  c.set('cardcasting.mods.tightHand', true);
  c.set('cardcasting.manipulations', [
    { group: 'General', name: 'Loaded-Hand', note: '', count: 1 },
    { group: 'General', name: 'loaded hand', note: '', count: 1 },
    { group: 'General', name: 'Wildcard', note: '', count: 1 },
    { group: 'General', name: '', note: '', count: 2 },
  ]);
  check('Loaded-Hand raises the Tight Hand limit', c.data.cardcasting.calc.handMax, 5);
  const manip = c.scope().deck.manip;
  check('the two spellings are one formula name, and an unnamed row is none',
    [manip.loaded_hand, 'x' in manip], [2, false]);
  check('Wildcard counts as Wild Card', hasManipulation(c, 'Wild Card'), true);
  setCardcastingTables({ manipulations: before });
}

console.log('spell points and power points are built-in drain trackers');
{
  const c = new Character(blankDocument({ name: 'Caster' }));
  c.set('identity.level', 4);
  check('no casting, no pools', [c.spellPointTracker(), c.trackers.some((t) => t.pool && t.pool !== 'hero')], [null, false]);

  c.listAdd('training.magic.classes', { name: 'Incanter', type: 'High', mod1: 'Int', classLevelsOverride: 4, levels: [] });
  const sp = () => c.spellPointTracker();
  const total = c.data.training.magic.totalSP;
  check('a spherecaster gets Spell Points, full, draining, Daily',
    [sp()?.name, sp()?.max, sp()?.max === total && total > 0, sp()?.style?.fill, sp()?.refresh],
    ['Spell Points', total, true, 'remaining', 'Daily']);
  c.set('akashic.essence.spTemp', 1);
  check('condensing spell points into essence lowers the pool',
    sp().max, c.data.training.magic.availableSP);
  check('by what it costs', total - sp().max, c.data.training.magic.spOnEssence);
  check('which the tracker holds back for its meter to draw',
    [sp().blocked?.count, sp().max + sp().blocked?.count], [c.data.training.magic.spOnEssence, total]);
  check('and does not save', 'blocked' in (c.toJSON().customTrackers.find((t) => t.pool === 'sp') || {}), false);
  c.set('akashic.essence.spTemp', 0);
  check('nothing held back once nothing is condensed', 'blocked' in sp(), false);
  c.updateTracker(sp().id, { name: 'Arcane Reserve' });
  check('renamed, it is still the pool cards spend from', [sp()?.name, sp()?.pool], ['Arcane Reserve', 'sp']);
  check('and it cannot be deleted while the character casts', [c.removeTracker(sp().id), !!sp()], [false, true]);

  c.set('psionics.classes', [{ name: 'Psion', stat: 'Int', curveTotal: c.data.psionics?.classes?.[0]?.curveTotal ?? null, manifesterLevelOverride: 4, powers: [] }]);
  c.set('psionics.bonusPoints', 6);
  const pp = () => c.trackers.find((t) => t.pool === 'pp');
  check('a psionic caster gets Power Points, the size of the pool',
    [pp()?.name, pp()?.max, pp()?.style?.fill], ['Power Points', c.data.psionics.pool, 'remaining']);
  c.updateTracker(pp().id, { current: 2 });
  check('spending on the tracker spends the Psionics pool', [c.data.psionics.spent, c.data.psionics.left], [2, c.data.psionics.pool - 2]);
  c.set('psionics.spent', 3);
  check('and spending on the Psionics tab moves the tracker', pp().current, 3);
  c.rest('day');
  check('a new day restores both', [pp().current, c.data.psionics.spent], [0, 0]);
  const saved = new Character(JSON.parse(JSON.stringify(c.toJSON())));
  check('one of each after a save and reload',
    [saved.trackers.filter((t) => t.pool === 'sp').length, saved.trackers.filter((t) => t.pool === 'pp').length], [1, 1]);
}

console.log('alternate training fills a feat level\u2019s note too');
{
  const feats = featCatalogue();
  const spheres = sphereCatalogue();
  setFeatCatalogue({ feats: [{ name: 'Unarmed Combatant', text: 'You may use Str for unarmed damage.' }, { name: 'Iron Will', text: '+2 on Will saves.' }] });
  setSphereCatalogue({ spheres: [{ name: 'Athletics', kind: 'combat', talents: [{ name: 'Wall Stunt', text: 'Run along walls.' }] }] });
  setAltTrainingTables({
    levels: [1, 3, 5], repeatFrom: 99,
    techniques: [{ name: 'Test Body', talents: { side: 'combat', sphere: 'Athletics' }, grants: {
      1: [{ feat: true, name: 'Unarmed Combatant' }],
      3: [{ talent: true, name: 'Wall Stunt' }, { feat: true, name: 'Iron Will' }],
      5: [{ feat: true, pick: { options: [] } }],
    } }],
  });
  const c = new Character(blankDocument({ name: 'Trainee' }));
  c.set('identity.level', 5);
  c.set('altTraining.technique', 'Test Body');
  check('two feat levels and a talent can be filled', c.blankTalentNotes('altTraining'), 2);
  c.setAltTrainingPick(5, 'Iron Will');
  check('a feat picked by name fills as it is typed', c.data.altTraining.rowNotes[5], '+2 on Will saves.');
  c.fillTalentNotes('altTraining');
  const notes = c.data.altTraining.rowNotes;
  check('a named feat fills', notes[1], 'You may use Str for unarmed damage.');
  check('a row with a talent and a feat gets both, each under its name',
    notes[3], 'Wall Stunt: Run along walls.\n\nIron Will: +2 on Will saves.');
  setFeatCatalogue(feats);
  setSphereCatalogue(spheres);
  setAltTrainingTables(merged.altTraining);
}

console.log('the armour worn is readable in formulas: type, enhancement, max Dex, ACP');
{
  const c = new Character(blankDocument({ name: 'Knight' }));
  const read = (name) => evaluateFormula(name, c.scope());
  check('nothing worn: type 0, no cap, no penalty', [read('ac.armor.type'), read('ac.maxDex'), read('ac.acp')], [0, 99, 0]);
  c.set('equipment.armor', { ...c.data.equipment.armor, active: true, name: 'Full Plate', acBonus: 9, enhancement: 1, maxDex: 1, acp: -6, type: 'Heavy' });
  check('heavy armour', [read('ac.armor'), read('ac.armor.enhancement'), read('ac.armor.type'), read('ac.armor.heavy'), read('ac.armor.light')], [10, 1, 3, 1, 0]);
  check('its cap and penalty', [read('ac.maxDex'), read('ac.acp')], [1, -6]);
  check('a rule written against it', read('if(ac.armor.type >= 2, 2, 0)'), 2);
  c.set('equipment.armor.type', 'light armor');
  check('a typed word is read', [read('ac.armor.type'), read('ac.armor.light')], [1, 1]);
  c.set('equipment.armor.active', false);
  check('taken off, nothing is worn', [read('ac.armor.type'), read('ac.maxDex')], [0, 99]);
}

console.log('a typo in a zone does not stop a session card spending');
{
  const c = new Character(blankDocument({ name: 'Monk' }));
  const ki = c.addTracker({ name: 'Ki', maxFormula: '4', style: { zones: [{ from: 'self.max -', to: 'self.max', color: '#aa2222', label: 'low' }] } });
  check('the zone is flagged', /zone 1/.test(c.trackers.find((t) => t.id === ki.id).error || ''), true);
  c.set('session', { cards: [{ id: 'a', title: 'Flurry', type: 'free', resource: ki.id, cost: '1' }] });
  const r = useSessionAction(c, sessionState(c).cards[0]);
  check('and the card still spends', [r || '', c.trackers.find((t) => t.id === ki.id).current], ['', 1]);
  const bad = c.addTracker({ name: 'Rage', maxFormula: 'nope +' });
  c.set('session', { cards: [{ id: 'b', title: 'Rage', type: 'free', resource: bad.id, cost: '1' }] });
  check('a max that does not work still blocks', /Not enough Rage/.test(useSessionAction(c, sessionState(c).cards[0]) || ''), true);
}

console.log('self.zone reads a draining tracker where its badge does');
{
  const c = new Character(blankDocument({ name: 'Monk' }));
  const ki = c.addTracker({ name: 'Ki', maxFormula: '10', note: 'State: {self.zone}',
    style: { fill: 'remaining', zones: [{ from: '0', to: '2', color: '#aa2222', label: 'low' }, { from: '3', to: '10', color: '#22aa22', label: 'ok' }] } });
  c.updateTracker(ki.id, { current: 9 });
  const t = c.trackers.find((x) => x.id === ki.id);
  check('9 spent of 10 leaves 1, and the note says low, as the badge does',
    [c.trackerScope(t).self.zone, c.renderProse(t.note, c.trackerScope(t)).map((x) => x.text ?? x.value).join('')], ['low', 'State: low']);
}

console.log('zones read self in the style preview and on the meters');
{
  const c = new Character(blankDocument({ name: 'Monk' }));
  const ki = c.addTracker({ name: 'Ki', maxFormula: '10' });
  const draft = { style: { zones: [{ from: '0', to: 'self.max * 0.3', color: '#aa2222', label: 'low' }] } };
  const html = trackerPanels.stylePreviewHtml(c, { editDraft: draft }, c.trackers.find((t) => t.id === ki.id));
  check('the editor’s own example works in its preview', html.includes('terr'), false);
  c.set('psionics.classes', [{ name: 'Psion', stat: 'Int', manifesterLevelOverride: 3, powers: [] }]);
  c.set('psionics.bonusPoints', 10);
  c.setMeterStyle?.('pp', { zones: [{ from: '0', to: 'self.max - 5', color: '#aa2222', label: 'low' }] });
  const pp = c.meterSpec('pp');
  check('a meter’s zone example names its own pool', evaluateFormula(pp.zoneExample, c.scope()) > 0, true);
  const pre = trackerPanels.stylePreviewHtml(c, { editDraft: { style: { zones: [{ from: '0', to: 'self.max - 5', color: '#aa2222' }] } } }, pp);
  check('and a meter preview reads self too', pre.includes('terr'), false);
}

console.log('a draining tracker above a floor: the box, the pips and the squares agree');
{
  const t = { id: 'focus', name: 'Focus', min: 2, max: 10, current: 5, style: null };
  const drain = normalizeStyle({ fill: 'remaining' });
  const pips = (html) => [(html.match(/class=\"pip /g) || []).length, (html.match(/ used /g) || []).length];
  check('the box shows 5 left of 8', [trackerPanels.trackerReading({ ...t, style: drain }).shown, trackerPanels.trackerReading({ ...t, style: drain }).range], [5, '/ 8']);
  check('eight pips, five lit', pips(trackerPanels.trackerVisual(t, drain, [])), [8, 5]);
  check('filling the other way: three spent', pips(trackerPanels.trackerVisual(t, normalizeStyle({}), [])), [8, 3]);
  const sq = trackerPanels.trackerVisual(t, normalizeStyle({ fill: 'remaining', shape: 'squares' }), []);
  check('squares: five of eight left', /5 of 8 left/.test(sq), true);
}

console.log('points a pool holds back are drawn after it, and cannot be set');
{
  const why = 'condensed into temporary essence';
  const t = { id: 'spell_points', name: 'Spell Points', min: 0, max: 6, current: 2, style: null, blocked: { count: 4, why } };
  const drain = (shape = 'pips') => normalizeStyle({ fill: 'remaining', shape });
  const count = (html, re) => (html.match(re) || []).length;
  const pips = trackerPanels.trackerVisual(t, drain(), []);
  check('ten pips: six to spend, four held back',
    [count(pips, /<button class="pip /g), count(pips, /class="pip blocked"/g)], [6, 4]);
  check('the held ones last, and spending none of the pool',
    [pips.lastIndexOf('data-pool-pip') < pips.indexOf('pip blocked'), pips.includes(`4 held back: ${why}`)], [true, true]);
  const bar = trackerPanels.trackerVisual(t, drain('bar'), []);
  check('a bar gives the pool its first 60%, the held points the rest',
    [bar.includes('data-pool-span="0.60000"'), bar.includes('class="blocked" style="left:60.000%;width:40.000%"')], [true, true]);
  check('and scales the fill into it: 4 left of 6 is 40% of the track',
    bar.includes('class="fill" style="left:0.000%;width:40.000%'), true);
  check('a preview draws them but sets nothing',
    trackerPanels.trackerVisual(t, drain('bar'), [], { interactive: false }).includes('data-pool'), false);
  const sq = trackerPanels.trackerVisual({ ...t, max: 2, current: 0 }, drain('squares'), []);
  check('squares fill their four with held points', [count(sq, /<button class="pip /g), count(sq, /pip blocked/g)], [2, 2]);
  check('held points count toward the pip limit',
    trackerPanels.trackerVisual({ ...t, max: 38 }, drain(), []), '');
  check('short of the cost: every pip held, none to spend',
    [count(trackerPanels.trackerVisual({ ...t, max: -2, current: 0 }, drain(), []), /pip blocked/g),
      trackerPanels.trackerVisual({ ...t, max: -2, current: 0 }, drain(), []).includes('<button')], [4, false]);
  const plain = { ...t };
  delete plain.blocked;
  check('without held points a bar is drawn as before',
    trackerPanels.trackerVisual(plain, drain('bar'), []).includes('data-pool-span'), false);
}

console.log('two sheet resources of one name are two trackers');
{
  const d = blankDocument({ name: 'Twins' });
  d.resources = [{ name: 'Ki', total: 3, uses: 1, refresh: 'Daily' }, { name: 'Ki', total: 5, uses: 2, refresh: 'Daily' }];
  const c = new Character(d);
  const ki = c.trackers.filter((t) => t.source === 'sheet' && t.name === 'Ki');
  check('both load, the second as ki_2', ki.map((t) => [t.id, t.max, t.current]), [['ki', 3, 1], ['ki_2', 5, 2]]);
  c.updateTracker('ki_2', { current: 4 });
  const back = new Character(JSON.parse(JSON.stringify(c.toJSON())));
  check('and each keeps its own count through a save', back.trackers.filter((t) => t.name === 'Ki').map((t) => t.current), [1, 4]);
}

console.log('a talent name matches whatever its typography');
{
  const before = sphereCatalogue();
  setSphereCatalogue({ spheres: [{ name: 'Duelist', kind: 'combat', talents: [{ name: '...And Stay Down', text: 'Bleed them.' }, { name: "Fighter's Flair", text: 'Flair.' }] }] });
  check('an ellipsis character and a closing ! still find it',
    [sphereTalent('Duelist', '…And Stay Down!')?.name, sphereTalent(null, '…and stay down')?.name], ['...And Stay Down', '...And Stay Down']);
  check('a curly apostrophe finds a straight one', sphereTalent('Duelist', 'Fighter’s Flair')?.name, "Fighter's Flair");
  setSphereCatalogue(before);
}

console.log('the typed columns a forwarded bonus settles against come from the bonus rows');
{
  const R = await import('../app/js/rules.js');
  const sorted = (o) => Object.fromEntries(Object.entries(o).sort());
  check('the save row: every non-stacking type, resistance with its ABP half', sorted(R.columnTypes(R.SAVE_BONUS_TYPES)), sorted({
    resistance: ['abpResistance', 'resistance'], alchemical: ['alchemical'], competence: ['competence'],
    enhancement: ['enhancement'], insight: ['insight'], luck: ['luck'], trait: ['trait'], morale: ['morale'],
    profane: ['profane'], racial: ['racial'], sacred: ['sacred'],
  }));
  check('the AC row: no dodge, circumstance, untyped, template, sheet or enhanced natural', sorted(R.columnTypes(R.AC_BONUS_TYPES)), sorted({
    deflection: ['abpDeflection', 'deflection'], natural: ['natural'], enhancement: ['enhancement'],
    insight: ['insight'], luck: ['luck'], morale: ['morale'], sacred: ['sacred'], profane: ['profane'], size: ['size'],
  }));
  check('and the stacking rule is the one the resolver reads', [R.stacksWithItself('temp.dodge'), R.stacksWithItself('luck')], [true, false]);
}

console.log('every "counts as" tick goes through setPoolReach');
{
  const c = new Character(blankDocument({ name: 'Reach', level: 3 }));
  c.addTrainingClass('combat', 'Monk');
  c.addTrainingClass('guile', 'Operative');
  const ci = c.data.training.combat.classes.length - 1;
  c.setPoolReach('combat', ci, 'magic', true);
  check('a martial class reaching magic is blended', [c.data.training.combat.classes[ci].blended,
    c.data.training.magic.classes.some((x) => x.name === 'Monk')], [true, true]);
  c.setPoolReach('combat', ci, 'guile', true);
  check('and reaching skill talents', !!c.data.training.combat.classes[ci].blendedSkill, true);
  const gi = c.data.training.guile.classes.length - 1;
  c.setPoolReach('guile', gi, 'magic', true);
  check('a guile class reaching magic', !!c.data.training.guile.classes[gi].blendedMagic, true);
  c.setPoolReach('combat', ci, 'magic', false);
  check('unticking splits the pair again', !!c.data.training.combat.classes[ci].blended, false);
}

console.log('a training class is added the same way on every side');
{
  const c = new Character(blankDocument({ name: 'Adder', level: 3 }));
  c.addTrainingClass('magic');
  c.addTrainingClass('combat', 'Armiger');
  const magic = c.data.training.magic.classes.at(-1);
  check('a magic class: one ladder of twenty', [magic.name, magic.levels.length, 'utilityTalent' in magic.levels[0]], ['', 20, false]);
  check('a named martial one keeps its name', c.data.training.combat.classes.at(-1).name, 'Armiger');
  const before = c.data.training.guile?.classes?.length ?? 0;
  c.addTrainingClass('guile');
  check('a guile class: two ladders', 'utilityTalent' in c.data.training.guile.classes.at(-1).levels[0], true);
  check('one more guile class', c.data.training.guile.classes.length, before + 1);
}

console.log('a guile class shows a bonus sent to its levels, as the other sides do');
{
  const { addGuileClass } = await import('../app/js/model/subsystems/guile.js');
  const c = new Character(blankDocument({ name: 'Operative', level: 5 }));
  c.listAdd('classes', { name: 'Operative', hd: 8, bab: 0.75, goodFort: false, goodRef: true, goodWill: false,
    skillRanks: 6, archetypes: '', levelsOverride: 5, systems: [] });
  addGuileClass(c, 'Operative');
  c.data.formulaNotes = 'counts as higher {class.operative.level += 2}';
  c.recompute();
  check('its class-levels field carries the gold badge', /class="fwd"[^>]*>\+2</.test(guilePanels.renderGuilePanel(c)), true);
  check('which names its destination, for the hover panel to ask about',
    guilePanels.renderGuilePanel(c).includes('class="fwd" data-fwd="class.operative.level"'), true);
}

console.log('the Cardcasting table and tab read one set of rules');
{
  const M = await import('../app/js/model.js');
  check('a card costs its number, or nothing', [M.cardCost({ cost: '3' }), M.cardCost({ cost: '' }), M.cardCost({ cost: '-2' }), M.cardCost(null)], [3, 0, 0, 0]);
  check('maximum ante is 2, +1 per 4 levels past 1st', [1, 4, 5, 9, 20].map(M.maxAnte), [2, 2, 3, 4, 6]);
  const kw = (text, o) => [...text.matchAll(M.cardKeywordPattern(o))].map((m) => [m[1].toLowerCase(), m[2] ?? null]);
  check('every keyword is read, [Deck] and [Ante] too', kw('[Draw 2] [Deck] [Ante] [Mill3] [OnMill]'), [['draw', '2'], ['deck', null], ['ante', null], ['mill', '3']]);
  check('and a trigger only when asked for', kw('[OnMill] [Exile]', { triggers: true }), [['onmill', null], ['exile', null]]);
  const c = new Character(blankDocument({ name: 'Dealer' }));
  c.data.cardcasting = { ...(c.data.cardcasting || {}), manipulations: [{ name: 'Mulligan', count: 1 }, { name: 'Read the Cards', count: 1 }, { name: 'read the cards', count: 1 }],
    table: { hand: ['a', 'b', 'c'], mana: ['m'], round: 1, redraws: 0 } };
  check('a first redraw under Mulligan keeps the number, mana drawn at initiative included', M.redrawSize(c), { size: 4, mulligan: true, next: 4 });
  c.data.cardcasting.table.redraws = 1;
  check('a second is one fewer', M.redrawSize(c).next, 3);
  check('a manipulation taken on two rows counts twice', M.manipulationCount(c, 'Read the Cards'), 2);
  check('a tracker range holds a value either way round', [M.clampTracker({ min: 0, max: 5 }, 9), M.clampTracker({ min: 5, max: 0 }, -1), M.clampTracker({ min: 0, max: 5 }, 3)], [5, 0, 3]);
}

console.log('a level box pins the same way everywhere: blank follows, 0 pins');
{
  const M = await import('../app/js/model.js');
  check('blank is not a pin, 0 is', [null, undefined, '', '  ', 0, '0', 3].map(M.isPinned), [false, false, false, false, true, true, true]);
  const c = new Character(blankDocument({ name: 'Pinned', level: 5 }));
  c.listAdd('classes', { name: 'Wizard', hd: 6, bab: 0.5, goodFort: false, goodRef: false, goodWill: true,
    skillRanks: 2, archetypes: '', levelsOverride: 5, systems: [] });
  const follow = (override) => M.levelFollowingPin(c, 'Wizard', override);
  check('a blank pin follows the class\'s levels', [follow(null).level, follow('').level], [5, 5]);
  check('a pin holds, capped at 20', [follow(3).level, follow(0).level, follow(25).base], [3, 0, 20]);
  check('a class has a level by its pin when pinned', [M.classGainsAt(c, 'Wizard', 3, 2), M.classGainsAt(c, 'Wizard', 2, 2)], [0, 1]);
}

console.log('every forward family names its keys under its own prefix');
{
  const M = await import('../app/js/model.js');
  const samples = {
    skill: { name: 'Knowledge', spec: 'arcana' }, class: 'Legendary Kineticist', speed: { type: 'Fly (average)' },
    sphere: 'Dark', vancian: { name: 'Wizard' }, manifester: { name: 'Psion' }, tracker: 'ki',
  };
  check('each key builder answers under its family\'s prefix',
    M.FORWARD_KEY_FAMILIES.filter((f) => f.keyOf).map((f) => String(f.keyOf(samples[f.prefix])).startsWith(`${f.prefix}.`)),
    M.FORWARD_KEY_FAMILIES.filter((f) => f.keyOf).map(() => true));
  check('early families are early, the rest are not',
    ['class.wizard.level', 'speed.fly', 'spheres.cl', 'sphere.dark.dc', 'vancian.wizard.cl', 'manifester.psion.level', 'skill.bluff', 'tracker.ki.max', 'spheresx'].map(M.inEarlyFamily),
    [true, true, true, true, true, true, false, false, false]);
}

console.log('the HP buttons and the quick actions take damage the one way');
{
  const fresh = () => {
    const c = new Character(blankDocument({ name: 'Hurt', level: 3 }));
    delete c.data.hp.current;          // a sheet that never stored a current figure
    return c;
  };
  const a = fresh(); const max = a.hpState.max;
  delete a.data.hp.current;
  a.applyDamage(5);
  const b = fresh();
  b.damage(5);
  check('the first damage comes off the maximum, either way', [a.hpState.current, b.hpState.current], [max - 5, max - 5]);
  b.damage(2, { nonlethal: true });
  b.heal(3);
  check('and healing takes back lethal and nonlethal alike', [b.hpState.current, b.data.hp.nonlethal], [max - 2, 0]);
}

console.log('dice text reads one way: a typeset minus, and names that are dice');
{
  const R = await import('../app/js/rules.js');
  check('a typeset minus subtracts', [R.parseDiceExpr('2d6 − 1').flat, R.parseDiceExpr('2d6 - 1').flat], [-1, -1]);
  const value = (n) => ({ 'fist.simple': '4d6', 'str.mod': 3 })[n] ?? (Number.isFinite(Number(n)) ? Number(n) : (() => { throw new Error(`unknown ${n}`); })());
  check('a name whose value is dice is spliced in; others are left alone',
    R.spliceDiceNames('2d6 + fist.simple + str.mod + nobody + d8', value), '2d6 + 4d6 + str.mod + nobody + d8');
  check('and parseDiceExpr reads it so', R.parseDiceExpr('fist.simple + 2', value), { dice: { 6: 4 }, flat: 2, notes: [], error: null });
  check('every weapon attack type has a mode', Object.keys(R.ATTACK_TYPE_MODE), ['Melee', 'Alt Melee', 'Ranged', 'Alt Ranged', 'CMB', 'Alt CMB']);
}

console.log('every catalogue matches names the same way');
{
  const M = await import('../app/js/model.js');
  const spheres = sphereCatalogue();
  setSphereCatalogue({ spheres: [{ name: 'Duelist', kind: 'combat', talents: [{ name: 'Riposte', tags: ['plan'], text: 'Strike back.' }] }] });
  check('a talent written with two tags is still found', sphereTalent('Duelist', 'Riposte (greater) [plan]')?.name, 'Riposte');
  check('and with doubled spaces', sphereTalent('Duelist', '  riposte ')?.name, 'Riposte');
  setSphereCatalogue(spheres);

  const veils = veilCatalogue();
  setVeilCatalogue({ veils: [{ name: "Seraph's Wings", text: 'Wings.' }] });
  check('a curly apostrophe finds a veil', M.veilEntry('Seraph’s  Wings')?.name, "Seraph's Wings");
  setVeilCatalogue(veils);

  const feats = featCatalogue();
  setFeatCatalogue({ feats: [{ name: "Fighter's Grit", type: 'Combat', text: 'Grit.' }] });
  check('and a feat', M.featEntry('Fighter’s   Grit')?.name, "Fighter's Grit");
  setFeatCatalogue(feats);

  check('and a maneuver', M.maneuverKey('Seraph’s  Wrath'), M.maneuverKey("seraph's wrath"));
}

console.log('a weapon talent missing its base says so in its hover card');
{
  const c = new Character(blankDocument({ name: 'Armiger' }));
  c.set('identity.level', 3);
  c.listAdd('training.combat.classes', { name: 'Armiger', type: 'Expert', classLevelsOverride: 3, levels: [] });
  c.addCustomization('Armiger');
  const list = 'training.combat.customizations.0.sets.0.talents';
  c.setItem(list, 0, 'sphere', 'Open Hand');
  c.setItem(list, 0, 'talent', 'Axe Kick');
  const pop = talentPopHtml(c, JSON.stringify({ k: 'wtalent', p: `${list}|0` }));
  check('the card names the missing base', /No Open Hand base on this weapon/.test(pop), true);
}

console.log('a veil that grants a sphere counts as its base');
{
  const before = veilCatalogue();
  setVeilCatalogue({ veils: [
    { name: 'Bands of the Asura', slot: 'Shoulders, Belt', text: 'You gain the Open Hand sphere. Unless you already have it...' },
    { name: 'Cloak of Echoes', slot: 'Shoulders', text: 'You gain the benefits of the Open Hand sphere when grappling.' },
  ] });
  const c = new Character(blankDocument({ name: 'Armiger' }));
  c.set('identity.level', 5);
  c.listAdd('training.combat.classes', { name: 'Armiger', type: 'Expert', classLevelsOverride: 5, levels: [] });
  c.addCustomization('Armiger');
  const list = 'training.combat.customizations.0.sets.0.talents';
  const row = (i) => c.data.training.combat.customizations[0].sets[0].talents[i];
  c.setItem(list, 1, 'sphere', 'Open Hand');
  c.setItem(list, 1, 'talent', 'Axe Kick');
  check('no base: marked', row(1).needsBase, true);
  c.setItem(list, 0, 'sphere', 'Veilweaving');
  c.setItem(list, 0, 'talent', 'Veilweaving Sphere (Cloak of Echoes)');
  check('a veil that only borrows the sphere is not its base', row(1).needsBase, true);
  c.setItem(list, 0, 'talent', 'Veilweaving Sphere (Bands of the Asura, Essence)');
  check('the weapon’s own veil that grants Open Hand is its base', row(1).needsBase, false);
  c.setItem(list, 0, 'talent', 'Veilweaving Sphere');
  c.set('akashic.slots', [{ slot: 'Shoulders', veils: [{ name: 'Bands of the Asura', essence: 0 }] }]);
  check('and so is one the character has shaped', row(1).needsBase, false);
  setVeilCatalogue(before);
}

console.log('session cards read formulas in their title, cost and text');
{
  const c = new Character(blankDocument({ name: 'Monk' }));
  c.set('identity.level', 6);
  const ki = c.addTracker({ name: 'Ki', maxFormula: '10' });
  const will = c.data.saves.will.total;
  c.set('session', { cards: [{ id: 'a', title: 'Burst {= level}', type: 'standard', resource: ki.id, cost: 'floor(level / 2)',
    note: 'Heals {= level * 2}. {burst.size = 3} {saves.will += 2}' }] });
  const html = sessionPanels.renderSessionBoard(c).replace(/\s+/g, ' ');
  check('the title is worked out', /<summary>Burst <span class="tok value"[^>]*>6<\/span>/.test(html), true);
  check('the cost line shows what it spends', html.includes('<small>Cost</small> <span title="floor(level / 2)">3</span> Ki'), true);
  check('a name a card defines can be read elsewhere', c.scope().burst?.size, 3);
  check('a bonus written on a card does not apply by itself', c.data.saves.will.total, will);
  check('and the Formulas tab says where it is', describeSource('sessionCard:0:note'), 'session card 1, its notes');
}

console.log('a formula can send a bonus to size');
{
  const c = new Character(blankDocument({ name: 'Grower' }));
  const cmb0 = () => c.conditionState.sizeSteps;
  c.listAdd('buffs', { name: 'Enlarge Person', on: true, note: 'Grows. {size += 1}', bonuses: [] });
  check('Enlarge Person written as a note makes the character Large', [c.sizeNow(), c.conditionState.sizeSteps], ['Large', 1]);
  c.setItem('buffs', 0, 'on', false);
  check('and only while it is on', [c.sizeNow(), cmb0()], ['Medium', 0]);
  c.listAdd('buffs', { name: 'Encompassing Light', on: true, note: '{size.effective += 1}', bonuses: [] });
  check('effective size moves the dice, not the size', [c.sizeNow(), c.conditionState.sizeSteps], ['Medium', 1]);
  c.setItem('buffs', 0, 'on', true);
  check('the two kinds add', [c.sizeNow(), c.conditionState.sizeSteps], ['Large', 2]);
  c.listAdd('buffs', { name: 'Same kind', on: true, note: '', bonuses: [{ target: 'size', value: 1 }] });
  check('a true increase from a row and one from a note do not stack', c.sizeNow(), 'Large');
}

console.log('the formula lookup finds names, values, destinations and functions');
{
  const c = new Character(blankDocument({ name: 'Looker' }));
  c.set('identity.level', 6);
  const r = formulaLookup(c, 'will');
  check('the character\u2019s own save comes first, with its value', [r.names[0].name, r.names[0].value], ['saves.will', c.data.saves.will.total]);
  check('a destination for a bonus is offered', r.targets.some((t) => t.name === 'saves.will'), true);
  check('several words narrow it', formulaLookup(c, 'ac armor').names.every((n) => /ac/i.test(n.name) && /armor/i.test(n.name)), true);
  check('a function is found by what it does', formulaLookup(c, 'round down').functions.some((f) => f.name === 'floor'), true);
  check('an empty search shows the guide', [formulaLookup(c, '').names.length, formulaLookup(c, '').guide.length > 0], [0, true]);
  check('and no match says so', /Nothing by that name/.test(formulaDrawerResults(c, 'zzzq')), true);
}

console.log('a name can sit under another name, and a name you define takes forwarded bonuses');
{
  const { renderedProse } = await import('../app/js/ui/prose.js');
  const { targetGroups } = await import('../app/js/formula-guide.js');
  const c = new Character(blankDocument({ name: 'Namer' }));
  c.set('identity.level', 8);
  const notes = 'Fist {kinetic.fist = dice(4, 6)}, maximized {kinetic.fist.maximized = 24}. Spec {infusion.spec = 1}.';
  c.set('formulaNotes', notes);
  const read = (n) => evaluateFormula(n, c.scope());

  // One name holding text with another under it: both read from the scope,
  // which is what a weapon, a tracker and every formula field read.
  check('a name and one under it both read', [read('kinetic.fist'), read('kinetic.fist.maximized')], ['4d6', 24]);
  c.listAdd('equipment.weapons', { name: 'Fist', attackType: 'Melee', dice: '{kinetic.fist}',
    special: '[[{kinetic.fist.maximized}]]' });
  const fist = () => c.data.equipment.weapons.find((w) => w.name === 'Fist');
  check('the weapon reads both', [fist().diceResolved, fist().calc.tokDmg.flat, fist().calc.errors],
    ['4d6', 24, []]);
  c.set('formulaNotes', 'Under first {kinetic.fist.maximized = 24}, then {kinetic.fist = dice(4, 6)}');
  check('in either order', [read('kinetic.fist'), read('kinetic.fist.maximized')], ['4d6', 24]);

  // A bonus sent to a name adds to it, everywhere it is read.
  c.set('formulaNotes', `${notes} Level 8: {infusion.spec += 1}. DC {spec.dc = 10 + infusion.spec}`);
  check('a bonus adds to a name', [c.inlineNames['infusion.spec'], read('infusion.spec')], [2, 2]);
  check('and no bonus reports an error', c.contributions.errors, []);
  check('a name reading it gets the total', c.inlineNames['spec.dc'], 12);
  check('the name lists where it came from', c.forwardedInto('infusion.spec').from.map((f) => f.value), [1]);
  check('the Formulas tab offers it as a destination, under where it is defined',
    targetGroups(c.forwardTargetList, 'infusion').find((g) => g.key === 'mine')?.items
      .map((it) => [it.name, it.label]), [['infusion.spec', 'the Formulas tab']]);
  check('and so does the formula lookup', formulaLookup(c, 'infusion').targets.some((t) => t.name === 'infusion.spec'), true);
  check('its tooltip lists the bonus', /Forwarded here: \+1\n\+1 from .*: \+= 1/.test(renderedProse(c, notes)), true);

  // Stacking as anywhere else; `target` and the name itself read it before bonuses.
  c.set('formulaNotes', `${notes} {infusion.spec += 2 as morale} {infusion.spec += 1 as morale} {infusion.spec -= 1}`);
  check('two of one type count once, a penalty always', c.inlineNames['infusion.spec'], 1 + 2 - 1);
  c.set('formulaNotes', `${notes} {infusion.spec += target * 2} {infusion.spec += infusion.spec}`);
  check('target and the name read the value before bonuses', c.inlineNames['infusion.spec'], 1 + 2 + 1);

  // What cannot work says so where it is written.
  c.set('formulaNotes', `${notes} {kinetic.fist += 1}`);
  check('a name holding text takes no bonus', c.contributions.errors.map((e) => e.error),
    ['"kinetic.fist" is not a number, so a bonus cannot be added to it.']);
  check('and keeps its value', c.inlineNames['kinetic.fist'], '4d6');
  c.set('formulaNotes', '{loop.a = 1} {loop.b = loop.a + 1} {loop.a += loop.b}');
  check('a bonus that reads its name back is a loop',
    c.inlineErrors.some((e) => e.name === 'loop.a' && /^Circular definition/.test(e.error)), true);
  c.set('formulaNotes', `${notes} {infusion.spek += 1}`);
  check('a misspelt name is not a destination', c.contributions.errors.map((e) => e.error),
    ['"infusion.spek" is not something a bonus can be forwarded to.']);

  // Saved and reopened, it is the same number, not one more each time.
  c.set('formulaNotes', `${notes} {infusion.spec += 1}`);
  c.recompute(); c.recompute();
  const reopened = new Character(JSON.parse(JSON.stringify(c.toJSON())));
  check('recompute and reopen settle', [c.inlineNames['infusion.spec'], reopened.inlineNames['infusion.spec']], [2, 2]);
}

console.log('a weapon\u2019s dice follow its size, and the wielder\u2019s');
{
  const W = { name: 'Longsword', attackType: 'Melee', dice: '1d8', damageAbility: 'Str', abilityMult: 1, miscDamage: 0, miscAttack: 0, enhancement: 0,
    critRange: 19, critMult: 'x2', damageType: 'S', groups: [], special: '', size: '', range: '', handedness: '', familiarity: '', ammunition: '', weight: 4, price: 15, attackOffset: 0 };
  const doc = blankDocument({ name: 'Sizer', level: 5 });
  doc.equipment.weapons.push({ ...W }, { ...W, name: 'Bastard sword', dice: '1d10', size: 'Huge' }, { ...W, name: 'Bite', dice: '2d6', asWritten: 'bite +5 (2d6)' });
  const c = new Character(doc);
  const dice = () => c.data.equipment.weapons.slice(-3).map((w) => w.diceResolved);
  check('Medium dice as written; a Huge 1d10 is 3d8; a stat-block row as printed', dice(), ['1d8', '3d8', '2d6']);
  c.set('identity.size', 'Large');
  check('a Large character\u2019s unsized weapon is a Large one; a sized one keeps its size', dice(), ['2d6', '3d8', '2d6']);
  c.set('identity.size', 'Medium');
  c.listAdd('buffs', { name: 'Enlarge Person', on: true, note: '{size += 1}', bonuses: [] });
  const html = gearPanels.renderGearPanel(c, {});
  check('a size buff shows on the Gear tab\u2019s weapon card', /bigroll dmg adj up[^>]*>2d6/.test(html), true);
}

console.log('a class-feature column or group takes its saved width with it');
{
  const c = new Character(blankDocument({ name: 'Widths', level: 3 }));
  c.listAdd('classes', { name: 'Fighter', hd: 10, bab: 1, goodFort: true, goodRef: false, goodWill: false,
    skillRanks: 2, archetypes: '', levelsOverride: null, systems: [] });
  c.addClassFeatureColumn('Fighter', 'Bonus feat');
  c.addClassFeatureColumn('Fighter', 'Bravery');
  c.setColumnWidth('progfeat-Fighter', 'Bonus feat', 180);
  c.setColumnWidth('progfeat-Fighter', 'Bravery', 120);
  const widths = () => c.data.uiPrefs.colWidths?.['progfeat-Fighter'];
  c.removeClassFeatureColumn('Fighter', c.data.progression.classFeatures.Fighter.columns.indexOf('Bravery'));
  check('a removed column drops its width and keeps the others', widths(), { 'Bonus feat': 180 });
  c.listRemove('classes', 0);
  c.removeClassFeatureGroup('Fighter');
  check('a removed group drops them all', widths(), undefined);
}

console.log('class feature groups and their columns move left and right');
{
  const c = new Character(blankDocument({ name: 'Order', level: 4 }));
  const cls = (name, hd) => ({ name, hd, bab: 1, goodFort: true, goodRef: false, goodWill: false,
    skillRanks: 2, archetypes: '', levelsOverride: null, systems: [] });
  c.listAdd('classes', cls('Fighter', 10));
  c.listAdd('classes', cls('Rogue', 8));
  [1, 2].forEach((l) => c.setProgressionClass(l, 0, 'Fighter'));
  [3, 4].forEach((l) => c.setProgressionClass(l, 0, 'Rogue'));
  c.addClassFeatureColumn('Fighter', 'Bonus feat');
  c.addClassFeatureColumn('Rogue', 'Talent');
  c.addClassFeatureColumn('Rogue', 'Sneak attack');
  c.setColumnWidth('progfeat-Fighter', 'Bonus feat', 700);
  check('unmoved, the narrowest group comes first', c.classFeatureGroupOrder(), ['Rogue', 'Fighter']);
  c.moveClassFeatureGroup(1, 0);
  check('a moved group stays where it was put', c.classFeatureGroupOrder(), ['Fighter', 'Rogue']);
  check('the whole order is saved', c.data.uiPrefs.featureGroupOrder, ['Fighter', 'Rogue']);
  c.setColumnWidth('progfeat-Fighter', 'Bonus feat', 90);
  c.setColumnWidth('progfeat-Fighter', 'Bonus feat', 900);
  check('a width change does not reorder a saved order', c.classFeatureGroupOrder(), ['Fighter', 'Rogue']);
  c.moveClassFeatureGroup(0, 0);
  c.moveClassFeatureGroup(5, 0);
  check('a move to its own place or from nowhere does nothing', c.classFeatureGroupOrder(), ['Fighter', 'Rogue']);
  c.listAdd('classes', cls('Wizard', 6));
  c.setProgressionClass(4, 1, 'Wizard');
  c.addClassFeatureColumn('Wizard', 'Bonus feat');
  check('a group added later goes after the saved ones', c.classFeatureGroupOrder(), ['Fighter', 'Rogue', 'Wizard']);
  c.moveClassFeatureGroup(0, 3);
  check('a move to the end counts the list before the move', c.classFeatureGroupOrder(), ['Rogue', 'Wizard', 'Fighter']);
  c.setProgressionClass(4, 1, null);
  c.listRemove('classes', 2);
  c.removeClassFeatureGroup('Wizard');
  check('a removed group leaves the saved order', c.data.uiPrefs.featureGroupOrder, ['Rogue', 'Fighter']);

  c.setClassFeature('Rogue', 4, 'Sneak attack', '2d6');
  c.setColumnWidth('progfeat-Rogue', 'Sneak attack', 150);
  c.moveClassFeatureColumn('Rogue', 1, 0);
  const rogue = () => c.data.progression.classFeatures.Rogue;
  check('a moved column changes places', rogue().columns, ['Sneak attack', 'Talent']);
  check('its cells and width go with it', [rogue().byLevel[4]['Sneak attack'], c.classFeatureColumnWidth('Rogue', 'Sneak attack')], ['2d6', 150]);
  c.moveClassFeatureColumn('Rogue', 0, 2);
  check('one place right is two along', rogue().columns, ['Talent', 'Sneak attack']);
  c.moveClassFeatureColumn('Rogue', 1, 9);
  c.moveClassFeatureColumn('Nobody', 0, 1);
  check('past the end or for a class with no group, nothing moves', [rogue().columns, c.data.progression.classFeatures.Nobody], [['Talent', 'Sneak attack'], undefined]);
}

console.log('a formula in a leftover cell is read on every tab, Crafting included');
{
  const c = new Character(blankDocument({ name: 'Leftovers', level: 3 }));
  c.set('crafting.sourceExtras', [{ cells: ['Armiger', '{armigerBlocks = 4}'] }]);
  c.set('extras.sourceExtras', [{ cells: ['{extraNote = 2}'] }]);
  check('both define their names', [c.scope().armigerBlocks, c.scope().extraNote], [4, 2]);
}

console.log('small ones: an empty row is not a system in use, and a picked curve stays a number');
{
  const c = new Character(blankDocument({ name: 'Rows', level: 5 }));
  c.listAdd('vancian.classes', { name: '', slotType: '', stat: '', stat2: '', spells: [] });
  c.listAdd('psionics.classes', { name: '', stat: '', stat2: '', curveTotal: 0, manifesterLevelOverride: null, powers: [] });
  c.listAdd('maneuvers.disciplines', { name: '', entries: [] });
  const used = () => { const u = c.systemTabsInUse(); return [u.vancian, u.psionics, u.maneuvers]; };
  check('an empty row each: none in use', used(), [false, false, false]);
  c.setItem('vancian.classes', 0, 'name', 'Wizard');
  c.setItem('psionics.classes', 0, 'name', 'Psion');
  c.setItem('maneuvers.disciplines', 0, 'name', 'Iron Tortoise');
  check('named: all three', used(), [true, true, true]);
  c.set('psionics.classes.0.curveTotal', '343');
  check('the curve the select wrote is kept as a number', c.data.psionics.classes[0].curveTotal, 343);
}

console.log('a caster gets the calculated pool, and anyone can add it');
{
  const c = new Character(blankDocument({ name: 'Pools', level: 1 }));
  // Hero points are everyone's pool (a campaign rule), not a caster's.
  const casting = () => c.trackers.filter((t) => t.pool && t.pool !== 'hero').map((t) => t.id);
  check('no casting class, no pool', casting().length > 0, false);
  check('both offered on the Trackers tab', c.missingSystemPools().map((p) => p.pool), ['sp', 'pp']);
  c.listAdd('training.magic.classes', { name: 'Incanter', type: 'High', talentsPerLevel: null, mod1: 'Int', mod2: null, classLevelsOverride: 0, levels: [] });
  check('a named casting class has its pool even at 0 points', casting(), ['spell_points']);
  c.addSystemPool('pp');
  check('the other added on request', casting(), ['spell_points', 'power_points']);
  check('and nothing left to offer', c.missingSystemPools(), []);
}

console.log('removals that leave an undo step');
{
  const c = new Character(blankDocument({ name: 'Undoer', level: 5 }));
  // Each: set something up, remove it, check one undo puts it back.
  const back = (label, setup, remove, read) => {
    setup();
    const before = JSON.stringify(read());
    remove();
    const removed = JSON.stringify(read());
    const undone = c.undo();
    check(`${label}: undo names it and restores it`, [removed !== before, !!undone, JSON.stringify(read())], [true, true, before]);
  };
  back('a ledger line', () => c.addWealthEntry({ amount: 500, label: 'Loot', kind: 'reward' }),
    () => c.removeWealthEntry(c.data.wealth.ledger.length - 1), () => c.data.wealth);
  c.set('buffs', [{ name: 'Bless', on: true, bonuses: [{ target: 'attack', value: 1 }] }]);
  back('a template column', () => {
    c.set('templates', [{ name: 'T', features: [{ name: 'F', type: '', text: '', tables: [{ columns: ['A', 'B'], rows: [{ cells: [1, 2] }] }] }] }]);
  }, () => c.removeTemplateTableColumn('templates.0.features.0.tables.0', 1), () => c.data.templates[0].features[0].tables[0]);
  back('a technique', () => c.set('techniques', { catalogue: [{ name: 'Kata' }], selected: 'Kata', draft: {} }),
    () => c.removeTechnique('Kata'), () => c.data.techniques.catalogue);
  back('the technique draft', () => c.set('techniques.draft', { name: 'Half-written' }),
    () => c.resetDraftTechnique(), () => c.data.techniques.draft);
}

console.log('crafting reads the cell beside a label, even a blank one');
{
  // A fresh tab: no item value, and the next label two cells over.
  const tab = { rows: [{ r: 2, cells: [null, 'Value', null, '% Discount', 0.1] }] };
  const block = importCrafting(tab);
  check('a blank value stays blank', [block.projects[0].value, block.discount], [0, 10]);
}

console.log('the technique panel is skipped the same way on the Vancian and Psionics tabs');
{
  // Whatever technique heads it, and with a note beside the levels.
  const panel = [
    { r: 2, cells: ['Notes kept', null, 'Piercing Eye Technique', null, 'Light Body'] },
    { r: 3, cells: [null, null, 'Level 1', 'Sees through walls', 'Yours'] },
    { r: 5, cells: [null, null, 'Level 3', 'Sees further'] },
    { r: 7, cells: [null, null, 'After the panel'] },
  ];
  const left = (block) => block.sourceExtras.flatMap((r) => r.cells).filter((v) => v !== null);
  const want = ['Notes kept', 'After the panel'];
  check('Vancian', left(importVancian({ rows: panel }, { primordiaTechnique: 'Light Body' })), want);
  check('Psionics', left(importPsionics({ rows: panel }, { primordiaTechnique: 'Light Body' })), want);
}

console.log('cybertech and tech augment slots -- separate from magic item slots, implantation, weights and forwarding');
{
  const c = new Character(blankDocument({ id: 'zz-tech-slots', name: 'Tech Tester', level: 8 }));
  check('default cybertech slots are seeded on load',
    c.data.equipment.cybertech.map((g) => g.slot),
    ['Brain', 'Head', 'Eyes', 'Ears', 'Body', 'Arm 1', 'Arm 2', 'Legs']);
  check('default tech augment slots are seeded on load',
    c.data.equipment.augments.map((g) => g.slot),
    ['Brain', 'Eyes', 'Ears', 'Body', 'Arms', 'Legs']);
  check('initial implantation total is 0 against min(Con, Int)',
    c.cybertechImplantation, { total: 0, limit: 10, con: 10, int: 10 });

  // Raise Con to 16 and Int to 14; limit follows the lower score (14).
  c.set('statsBuild.con.pointBuy', 16);
  c.set('statsBuild.int.pointBuy', 14);
  check('implantation limit tracks the lower of Con and Int', c.cybertechImplantation.limit, 14);

  const ac0 = c.data.defenses.ac;
  const weight0 = c.data.equipment.totalWeight;
  const value0 = c.data.equipment.totalValue;

  // Cybertech bonus, other formula, note formula, implantation, weight, cost.
  c.setItem('equipment.cybertech', 4, 'name', 'Dermal Plating');
  c.setItem('equipment.cybertech', 4, 'bonuses.0.value', 3);
  c.setItem('equipment.cybertech', 4, 'bonuses.0.type', 'Armor');
  c.setItem('equipment.cybertech', 4, 'bonuses.0.target', 'ac.total');
  c.setItem('equipment.cybertech', 4, 'others.0', 'plate {cyber.plate = 2}');
  c.setItem('equipment.cybertech', 4, 'note', 'subdermal {cyber.sub = 1}');
  c.setItem('equipment.cybertech', 4, 'implantation', 4);
  c.setItem('equipment.cybertech', 4, 'weight', 2);
  c.setItem('equipment.cybertech', 4, 'cost', 12000);

  // Formula-driven implantation value on a second cybertech slot.
  c.setItem('equipment.cybertech', 0, 'name', 'Skillslot');
  c.setItem('equipment.cybertech', 0, 'implantation', 'floor(level / 4)');
  check('implantation sums plain numbers and formulas',
    [c.cybertechImplantation.total, c.implantationCalc.get(0)],
    [6, { value: 2, error: null }]);
  check('formula implantation appears in the formula audit',
    c.audit().some((f) => f.place === 'cybertechImp:0' && f.value === 2), true);

  // Tech sphere augment bonus, other formula, note formula, weight, cost.
  c.setItem('equipment.augments', 3, 'name', 'Exo-Frame');
  c.setItem('equipment.augments', 3, 'bonuses.0.value', 2);
  c.setItem('equipment.augments', 3, 'bonuses.0.type', 'Insight');
  c.setItem('equipment.augments', 3, 'bonuses.0.target', 'ac.total');
  c.setItem('equipment.augments', 3, 'others.0', 'frame {aug.frame = 3}');
  c.setItem('equipment.augments', 3, 'note', 'rig {aug.rig = 4}');
  c.setItem('equipment.augments', 3, 'weight', 8);
  c.setItem('equipment.augments', 3, 'cost', 4000);

  // Regular magic item bonus stacks alongside cybertech and tech augments.
  c.setItem('equipment.gear', 0, 'name', 'Amulet');
  c.setItem('equipment.gear', 0, 'bonuses.0.value', 1);
  c.setItem('equipment.gear', 0, 'bonuses.0.type', 'Luck');
  c.setItem('equipment.gear', 0, 'bonuses.0.target', 'ac.total');

  check('magic item, cybertech and tech augment bonuses all apply to AC', c.data.defenses.ac, ac0 + 3 + 2 + 1);
  check('inline definitions in cybertech and augment fields resolve',
    [c.scope().cyber.plate, c.scope().cyber.sub, c.scope().aug.frame, c.scope().aug.rig],
    [2, 1, 3, 4]);
  check('source descriptions name cybertech and tech augment rows',
    [
      describeSource('cybertechBonus:4:0', c.data),
      describeSource('cybertechNote:4', c.data),
      describeSource('cybertechBonus:1:0'),
      describeSource('augmentBonus:3:0', c.data),
      describeSource('augmentNote:3', c.data),
      describeSource('augmentBonus:0:0'),
    ],
    [
      'Dermal Plating',
      'Dermal Plating, description',
      'cybertech 2, bonus 1',
      'Exo-Frame',
      'Exo-Frame, description',
      'tech augment 1, bonus 1',
    ]);
  check('weights and costs include cybertech and tech augments',
    [
      c.data.equipment.weights.cybertech,
      c.data.equipment.weights.augments,
      c.data.equipment.totalWeight,
      c.data.equipment.totalValue,
    ],
    [2, 8, weight0 + 10, value0 + 16000]);

  // Bad implantation formula reports its error cleanly.
  c.setItem('equipment.cybertech', 0, 'implantation', 'no_such_val + 1');
  check('a bad implantation formula reports its error',
    /Unknown value/.test(c.implantationCalc.get(0)?.error || ''), true);
  c.setItem('equipment.cybertech', 0, 'implantation', 2);

  // Round-trip save keeps slots and omits derived implantation calculation.
  const saved = JSON.parse(JSON.stringify(c.toJSON()));
  check('implantationCalc is not written into the saved document', saved.implantationCalc, undefined);
  const back = new Character(saved);
  check('reloaded character preserves cybertech and tech augment totals',
    [back.data.defenses.ac, back.cybertechImplantation.total],
    [c.data.defenses.ac, 6]);

  // Removing all slots stays empty across reload (does not re-seed).
  back.set('equipment.cybertech', []);
  back.set('equipment.augments', []);
  const emptyReload = new Character(JSON.parse(JSON.stringify(back.toJSON())));
  check('emptied cybertech and augment lists stay empty on reload',
    [emptyReload.data.equipment.cybertech.length, emptyReload.data.equipment.augments.length],
    [0, 0]);
}

console.log('only what the player wrote counts as a change');
{
  // Every path where two documents differ, as arrays of keys.
  const diffPaths = (a, b, path = [], out = []) => {
    if (a === b) return out;
    const ao = a && typeof a === 'object', bo = b && typeof b === 'object';
    if (!ao || !bo) { if (JSON.stringify(a) !== JSON.stringify(b)) out.push(path); return out; }
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) diffPaths(a[k], b[k], [...path, k], out);
    return out;
  };
  // Each edit, and the paths it may move besides the computed ones. Making
  // a character mythic gives it Mythic Power, a tracker of its own.
  const EDITS = [
    ['level', (c) => c.set('identity.level', (Number(c.data.identity.level) || 1) + 1), ['identity.level']],
    ['size', (c) => c.set('identity.size', 'Large'), ['identity.size']],
    ['tier', (c) => c.set('mythic.tierOverride', 5), ['mythic.tierOverride', 'customTrackers']],
    ...['str', 'dex', 'con', 'int', 'wis', 'cha'].map((k) => [k,
      (c) => c.set(`statsBuild.${k}.pointBuy`, (Number(c.data.statsBuild?.[k]?.pointBuy) || 10) + 2),
      [`statsBuild.${k}.pointBuy`]]),
    ['weapon', (c) => c.data.equipment?.weapons?.length
      && c.setItem('equipment.weapons', 0, 'enhancement', (Number(c.data.equipment.weapons[0].enhancement) || 0) + 1),
    ['equipment.weapons.0.enhancement']],
    ['buff', (c) => c.listAdd('buffs', { name: 'Test', on: true, bonuses: [],
      note: '{ac += 2} {attack += 1} {size += 1} {str.score += 4}' }), ['buffs']],
  ];
  const stray = [];
  const counts = [];
  for (const id of IDS) {
    for (const [name, edit, allowed] of EDITS) {
      const c = new Character(load(id));
      const before = JSON.parse(JSON.stringify(c.toJSON()));
      edit(c);
      const after = JSON.parse(JSON.stringify(c.toJSON()));
      for (const p of diffPaths(before, after)) {
        if (isComputedPath(p) || allowed.some((a) => p.join('.').startsWith(a))) continue;
        stray.push(`${id} ${name}: ${p.join('.')}`);
      }
      if (name === 'level') counts.push(countChanges(before, after));
    }
  }
  // A path that turns up here is either a computed value missing from
  // model/computed-paths.js or an edit with a side effect it should not have.
  check('an edit moves only itself and what the engine works out', stray.slice(0, 10), []);
  check('a level edit is one change', counts.every((n) => n === 1), true);
}

const missing = missingCharacters(REAL);
if (missing.length) {
console.log(`\n${pass} passed, ${fail} failed`);
  console.log(`\nmodel.test: the roster sweeps above ran against ${CHARACTERS_DIR}.`);
  console.log(`  The rest of the suite is written against the real characters and is skipped -- ${missingNote(missing)}`);
  process.exit(fail ? 1 : 0);
}

console.log('live recalculation moves the right numbers by the right amount');
{
  // Scores are built on the Stats tab, so edits go through the build.
  const c = new Character(load('nico'));
  const fort0 = c.data.saves.fortitude.total;

  c.setBuild('con', 'untyped', 2);
  check('Con +2 raises Fortitude by 1', c.data.saves.fortitude.total, fort0 + 1);

  c.setBuild('con', 'untyped', 4);
  check('Con +4 raises Fortitude by 2', c.data.saves.fortitude.total, fort0 + 2);

  c.setBuild('con', 'untyped', 0);
  check('back to base restores Fortitude', c.data.saves.fortitude.total, fort0);
  check('and reports no diff', c.diffFromSource(), []);
}
{
  const c = new Character(load('bryva'));
  const ac0 = c.data.defenses.ac;
  c.setBuild('dex', 'morale', 4);
  // Bryva's AC keys off Str, so Dex must not move it.
  check('Dex does not change Str-based AC', c.data.defenses.ac, ac0);
  c.setBuild('dex', 'morale', 0);

  // Her armor's Max Dex 3 caps the stat portion (the sheet's MIN(MaxDex, stat)
  // rule), so Str edits cannot move AC while the breastplate is worn…
  c.setBuild('str', 'morale', 2);
  check('armored: Str +2 is capped by Max Dex', c.data.defenses.ac, ac0);
  c.setBuild('str', 'morale', 0);

  // …but with the armor doffed the cap lifts and Str flows again.
  c.set('equipment.armor.active', false);
  const acDoffed = c.data.defenses.ac;
  check('doffing armor drops its AC bonus', acDoffed < ac0, true);
  c.setBuild('str', 'morale', 2);
  check('unarmored: Str +2 raises AC by 1', c.data.defenses.ac, acDoffed + 1);
  c.setBuild('str', 'morale', 0);
  c.set('equipment.armor.active', true);
  check('donning restores', c.data.defenses.ac, ac0);
}
{
  const c = new Character(load('angou'));
  const bab0 = c.data.attack.bab;
  const melee0 = c.data.attack.totalMelee;
  // BAB comes off the class table now, so the field that moves it is the override.
  c.set('attack.babOverride', bab0 + 1);
  check('BAB +1 raises melee attack by 1', c.data.attack.totalMelee, melee0 + 1);
  check('iteratives cap at four attacks past BAB 20', c.data.attack.iterative, '+21/+16/+11/+6');
  c.set('attack.babOverride', bab0 + 6);
  check('iteratives still cap at four attacks at BAB 26', c.data.attack.iterative, '+26/+21/+16/+11');
  c.set('attack.babOverride', null);
  check('iteratives restore', c.data.attack.iterative, '+20/+15/+10/+5');
  check('and the base is back to the classes\' own', c.data.attack.bab, bab0);
}

console.log('base attack bonus -- the class table, gestalt-style');
{
  // Each level takes the best progression among the classes present at it, and
  // the sum is floored once. Every source workbook agrees with that to the
  // point, so an import needs no override to reproduce its own BAB.
  for (const [id, bab] of [['angou', 20], ['bryva', 16], ['narockro', 10], ['nico', 11], ['saburo', 9]]) {
    const c = new Character(load(id));
    check(`${id}: computed, not pinned`, [c.data.attack.babBase, c.data.attack.babOverride, c.data.attack.bab],
      [bab, null, bab]);
  }
  const n = new Character(load('nico'));
  check('two 3/4 classes over 15 levels is 11.25, floored once', n.data.gestalt.babPerLevel, 11.25);
  const r = new Character(load('narockro'));
  check('a full class on 10 of 11 levels, 3/4 on the eleventh', r.data.gestalt.babPerLevel, 10.75);

  // A class row's own progression is a field, and the total follows it.
  const c = new Character(load('saburo'));
  c.setItem('classes', 0, 'bab', 0.5);
  check('dropping the Samurai to a half progression', c.data.attack.bab, 8);
  c.setItem('classes', 0, 'bab', 1);
  check('and back', c.data.attack.bab, 9);

  // A sheet the class table cannot explain keeps the number it came with.
  const odd = new Character({ ...load('saburo'), classes: [], attack: { ...load('saburo').attack, bab: 7 } });
  check('an unexplained BAB is pinned as an override', [odd.data.attack.babBase, odd.data.attack.babOverride, odd.data.attack.bab], [0, 7, 7]);
  const again = new Character(JSON.parse(JSON.stringify(odd.toJSON())));
  check('and stays pinned across a save', again.data.attack.bab, 7);

  // Being beaten is counted, because that is the only reason moving one of
  // these dropdowns can leave the sheet exactly as it was.
  const s = new Character(load('saburo'));
  const wizard = s.data.classes.findIndex((x) => /Wizard/.test(x.name || ''));
  check('the half-BAB Wizard is beaten at every level it runs',
    s.data.classes[wizard].gestaltBeaten.bab, s.data.classes[wizard].gestaltBeaten.levels);
  check('and the full-BAB Samurai at none', s.data.classes[0].gestaltBeaten.bab, 0);
}

console.log('hit points -- the class table, the same way');
{
  /*
   * The workbook worked the maximum out on Character Info and this sheet
   * only kept the answer, which is why hit points were the one number on the
   * page that never moved when the classes under them did. The sum is the
   * workbook's own: the best hit die on each level, the hit-point ability at
   * every level, the favoured-class points, Toughness, the mythic tiers.
   */
  for (const [id, hp] of [['angou', 550], ['bryva', 430], ['narockro', 160], ['nico', 230], ['saburo', 111]]) {
    const c = new Character(load(id));
    check(`${id}: computed, with nothing left over`,
      [c.data.hp.base, c.offsetOf('hp.total'), c.hpMax], [hp, 0, hp]);
  }

  // Fifteen levels of d8 at maximum, Con +6 on each of them, and a
  // Spheremaster's four a tier over five tiers.
  const n = new Character(load('nico'));
  check('the parts add up the way the sheet says they do',
    [n.data.gestalt.hdTotal, n.data.gestalt.hp.abilityMod, n.mythicHp], [120, 6, 20]);

  // A hit die is a field now, and the total follows it -- which was the whole
  // complaint: HD was a read-out, so nothing downstream of it could move.
  n.setItem('classes', 0, 'hd', 12);
  check('raising a hit die raises the maximum', [n.data.gestalt.hpPerLevel, n.hpMax], [12, 290]);
  n.setItem('classes', 0, 'hd', 8);
  check('and lowering it puts it back', n.hpMax, 230);

  // The other parts, each worth what the workbook's formula says.
  n.set('hp.toughness', 1);
  check('Toughness is per level', n.hpMax, 245);
  n.set('hp.fcb', 7);
  check('favoured class HP is not', n.hpMax, 252);
  n.set('hp.misc', 3);
  check('and misc is flat', n.hpMax, 255);
  n.set('hp.toughness', 0);
  n.set('hp.fcb', 0);
  n.set('hp.misc', 0);

  // Everything the parts cannot reach is an offset, the way it is on AC and
  // the saves -- never a pin over them, which would leave the parts inert.
  n.setOffset('hp.total', 70);
  check('an offset is added to the parts', [n.data.hp.total, n.data.hp.base, n.hpMax], [300, 230, 300]);
  const saved = new Character(JSON.parse(JSON.stringify(n.toJSON())));
  check('and survives a save', saved.hpMax, 300);
  check('recovered rather than stored', 'offset' in saved.toJSON().hp, false);
  n.setOffset('hp.total', 0);
  check('cleared, the class table takes it back', n.hpMax, 230);

  // A sheet whose classes cannot explain its hit points keeps them, which is
  // what every rolled-HP character depends on -- and its parts go on working,
  // which a pinned total took away from every one of them.
  const rolled = new Character({ ...load('nico'), hp: { ...load('nico').hp, total: 187 } });
  check('an unexplained total is kept, as the difference it is',
    [rolled.data.hp.base, rolled.offsetOf('hp.total'), rolled.hpMax], [230, -43, 187]);
  rolled.set('hp.toughness', 1);
  check('and every part below it still moves the maximum', rolled.hpMax, 187 + 15);
  rolled.set('hp.toughness', 0);

  // A document written while the total was pinned reads back at the same
  // maximum, with the dead field dropped.
  const pinned = new Character({
    ...load('nico'), hp: { ...load('nico').hp, total: 187, totalOverride: 187 },
  });
  check('an old pinned total survives as an offset',
    [pinned.hpMax, pinned.offsetOf('hp.total'), 'totalOverride' in pinned.toJSON().hp],
    [187, -43, false]);

  // Energy Drain is not in the base: the condition already takes five off the
  // maximum for each negative level, and twice would be twice.
  const drained = new Character(load('nico'));
  drained.set('conditions.Energy Drain', 2);
  check('negative levels come off once', drained.conditionState.adjusted.hp, 220);
  check('and leave the base alone', drained.data.hp.base, 230);
}

console.log('carry capacity follows Strength');
{
  const c = new Character(load('bryva'));
  const light0 = c.data.carry.light;
  c.setBuild('str', 'untyped', 10);
  if (!(c.data.carry.light > light0)) {
    fail++; console.log('  FAIL carry capacity did not rise with Str');
  } else pass++;
  // The heavy load is the table's figure; light and medium are a third and
  // two thirds of it, rounded down -- 33 / 66 / 100 at Str 10, not 99.
  const k = c.data.carry;
  check('light and medium are a third and two thirds of heavy',
    [k.light, k.medium], [Math.floor(k.heavy / 3), Math.floor((k.heavy * 2) / 3)]);
}

console.log('load -- the table, the worse of armour and load, quantities, coins, containers');
{
  check('Str 10 is 33 / 66 / 100', [carryTiers(10).light, carryTiers(10).medium, carryTiers(10).heavy], [33, 66, 100]);
  check('Str 30 is Str 20 four times over', carryTiers(30).heavy, 4 * carryTiers(20).heavy);
  check('a load cuts 30 to 20 and 20 to 15', [reducedSpeed(30), reducedSpeed(20), reducedSpeed(40)], [20, 15, 30]);

  const c = new Character(blankDocument({ name: 'Packmule', level: 5 }));
  c.data.equipment.armor = { ...c.data.equipment.armor, active: true, type: 'Light', name: 'Leather', acBonus: 2, maxDex: 6, acp: 0, weight: 15 };
  c.recompute();
  const str = c.data.carry.score;
  const { light, medium } = c.data.carry;
  const acAt = () => c.data.defenses.ac;
  const stealth = () => c.data.skills.find((s) => s.name === 'Stealth');
  const lightAc = acAt();
  c.listAdd('equipment.other', { slot: 'Other', name: 'Rations', qty: 1, weight: 1, cost: 0.5, note: '' });
  const rations = c.list('equipment.other').length - 1;
  c.setItem('equipment.other', rations, 'qty', medium - 15 - (light - 15) + light - 15);   // lands in the medium band
  check('a quantity multiplies the weight', c.data.carry.carried, 15 + (medium - 15));
  check('which is a medium load', c.data.carry.load, 'medium');
  check('the load caps Dexterity at +3 and has a −3 check penalty, worse than the leather',
    [armorParts(c.data).maxDex, armorParts(c.data).acp], [3, -3]);
  check('AC follows the cap when Dex is over it',
    acAt(), lightAc - Math.max(0, statMod(c.data, 'dex') - 3));
  c.set('carry.applyLoad', false);
  check('switched off, the leather alone applies', [armorParts(c.data).maxDex, armorParts(c.data).acp, acAt()], [6, 0, lightAc]);
  c.set('carry.applyLoad', true);

  // A bag of holding carries what is in it for nothing; a store is not carried.
  c.listAdd('equipment.other', { slot: 'Other', name: 'Bag of holding', qty: 1, weight: 15, cost: 2500, holds: 'weightless', note: '' });
  c.recompute();
  const bag = c.list('equipment.other').at(-1);
  check('a container is given an id', typeof bag.id, 'string');
  c.setItem('equipment.other', rations, 'inside', bag.id);
  check('rations in the bag weigh nothing; the bag weighs 15', [c.data.carry.carried, c.data.carry.load], [15 + 15, 'light']);
  c.setItem('equipment.other', rations, 'inside', 'stored');
  check('stored is not carried either', c.data.equipment.weights.stored > 0, true);

  c.set('equipment.coins', { gp: 500, sp: 120, cp: 5 });
  check('coins weigh a pound per fifty and are worth their gold', [c.data.equipment.weights.coins, c.data.equipment.coinValue], [12, 512.05]);
  // Coins go where an item can, or their weight is not tracked at all.
  const withCoins = c.data.carry.carried;
  c.set('equipment.coinsInside', bag.id);
  check('coins in the bag of holding weigh nothing',
    [c.data.equipment.weights.coins, c.data.equipment.weights.coinPounds, c.data.carry.carried], [0, 12, withCoins - 12]);
  c.set('equipment.coinsInside', 'stored');
  check('stored coins are not carried', [c.data.equipment.weights.coins, c.data.carry.carried], [0, withCoins - 12]);
  c.set('equipment.coinsInside', 'untracked');
  check('untracked coins weigh nothing and are still worth their gold',
    [c.data.equipment.weights.coins, c.data.equipment.weights.stored, c.data.equipment.coinValue], [0, c.data.equipment.weights.stored, 512.05]);
  c.setItem('equipment.other', c.list('equipment.other').length - 1, 'holds', 'counted');
  c.set('equipment.coinsInside', bag.id);
  check('in an ordinary container they weigh as usual', c.data.carry.carried, withCoins);
  c.set('equipment.coinsInside', '');
  check('on the character again', c.data.equipment.weights.coins, 12);

  // Carrying by another score: a class feature that carries by Intelligence.
  c.setBuild('int', 'untyped', 10);
  c.set('carry.ability', 'int');
  check('capacity reads the chosen score', [c.data.carry.score > str, c.data.carry.heavy], [true, carryTiers(c.data.carry.score).heavy]);

  // A sheet saved before load penalties, already past a light load, opens with
  // them off and its totals as saved.
  const old = JSON.parse(JSON.stringify(c.toJSON()));
  old.carry = { ...old.carry, ability: 'str', carried: 9999 };
  delete old.carry.applyLoad;
  delete old.carry.carriedOffset;
  old.corrections = old.corrections.filter((n) => n !== 'load-penalties');
  const savedAc = old.defenses.ac;
  const reopened = new Character(old);
  check('a heavy sheet from before opens with the penalties off, its AC as saved',
    [reopened.data.carry.applyLoad, reopened.data.defenses.ac], [false, savedAc]);
}

console.log('custom trackers');
{
  const c = new Character(load('nico'));
  const t = c.addTracker({ name: 'Luck Pool', maxFormula: 'level + int.mod', refresh: 'Daily' });
  check('tracker id slugged', t.id, 'luck_pool');
  check('tracker max computed', t.max, c.data.identity.level + c.data.abilities.int.mod);

  const before = t.max;
  c.setBuild('int', 'untyped', 2);
  check('tracker follows Int', c.trackers.find((x) => x.id === 'luck_pool').max, before + 1);

  c.addTracker({ name: 'Bad One', maxFormula: 'nonsense * 2' });
  const bad = c.trackers.find((x) => x.id === 'bad_one');
  check('bad formula does not throw', typeof bad.error, 'string');

  c.addTracker({ name: 'Luck Pool' });
  check('duplicate names get distinct ids', c.trackers.filter((x) => x.id.startsWith('luck_pool')).length, 2);

  c.removeTracker('bad_one');
  check('removed', c.trackers.some((x) => x.id === 'bad_one'), false);
}

console.log('audit view for admins/inspectors');
{
  const c = new Character(load('narockro'));
  c.addTracker({ name: 'Rage Rounds', maxFormula: 'level * 2 + con.mod', refresh: 'Daily' });
  c.addTracker({ name: 'Broken', maxFormula: 'wat + 1' });

  const audit = c.audit();
  const rage = audit.find((a) => a.id === 'rage_rounds');
  check('audit exposes exact source text', rage.formula, 'level * 2 + con.mod');
  check('audit lists what it reads', rage.reads.sort(), ['con.mod', 'level']);
  check('audit reports value', rage.value, c.data.identity.level * 2 + c.data.abilities.con.mod);
  check('audit status ok', rage.status, 'ok');

  const broken = audit.find((a) => a.id === 'broken');
  check('audit flags unknown reference', broken.unknownReferences, ['wat']);
  check('audit status error', broken.status, 'error');

  const sheetSeeded = c.trackers.filter((t) => t.source === 'sheet');
  if (sheetSeeded.length === 0) { fail++; console.log('  FAIL sheet resources were not seeded'); } else pass++;
}

console.log('ability build reproduces the Stats tab');
{
  for (const id of IDS) {
    const raw = load(id);
    const c = new Character(raw);
    for (const k of ['str', 'dex', 'con', 'int', 'wis', 'cha']) {
      check(`${id} ${k} score`, c.data.abilities[k].score, raw.abilities[k].score);
      check(`${id} ${k} temp score`, c.data.abilities[k].tempScore, raw.abilities[k].tempScore);
      check(`${id} ${k} build total matches sheet`, c.data.statsBuild[k].resolved.total, raw.statsBuild[k].sheetTotal);
    }
  }
}

console.log('point buy costs');
{
  const c = new Character(load('angou'));
  const pb = c.pointBuySummary();
  // Angou buys Str 16, Dex 10, Con 16, Int 10, Wis 16, Cha 10 -> 10+0+10+0+10+0
  check('angou per-ability cost', pb.per, { str: 10, dex: 0, con: 10, int: 0, wis: 10, cha: 0 });
  check('angou total spend', pb.total, 30);
  check('matches sheet C9', pb.total, 30);

  c.setBuild('str', 'pointBuy', 18);
  check('raising to 18 costs 17', c.pointBuySummary().per.str, 17);
  check('total follows', c.pointBuySummary().total, 37);
  c.setBuild('str', 'pointBuy', 7);
  check('dumping to 7 refunds 4', c.pointBuySummary().per.str, -4);
}
for (const id of IDS) {
  const c = new Character(load(id));
  check(`${id} point buy total is 30`, c.pointBuySummary().total, 30);
}

console.log('the +6 enhancement cap (ABP + gear)');
{
  // Narockro's Cha has ABP 4 + gear 4 = 8, which the sheet counts as 6.
  const c = new Character(load('narockro'));
  const cha = c.data.statsBuild.cha;
  check('raw enhancement', cha.resolved.rawEnhancement, 8);
  check('capped enhancement', cha.resolved.enhancement, 6);
  check('wasted reported', cha.resolved.enhancementWasted, 2);
  check('total still matches sheet', cha.resolved.total, 30);

  const before = c.data.abilities.cha.score;
  c.setBuild('cha', 'gear', 6);           // even more gear
  check('over-cap gear changes nothing', c.data.abilities.cha.score, before);

  c.setBuild('cha', 'gear', 0);           // drop gear entirely
  check('dropping gear below cap costs 2', c.data.abilities.cha.score, before - 2);
}
{
  const c = new Character(load('saburo'));
  const str = c.data.statsBuild.str;      // ABP 2 + gear 2 = 4, under the cap
  check('under cap stacks fully', str.resolved.enhancement, 4);
  const before = c.data.abilities.str.score;
  c.setBuild('str', 'gear', 6);           // 2 + 6 = 8 -> capped to 6
  check('cap applies on the way up', c.data.abilities.str.score, before + 2);
}

console.log('progression picks drive ABP / array / Level-4');
{
  const c = new Character(load('angou'));  // level 20, all picks count
  check('str ABP from picks', c.data.statsBuild.str.abp, 6);
  check('con ABP from picks', c.data.statsBuild.con.abp, 6);
  check('dex ABP from picks', c.data.statsBuild.dex.abp, 4);
  check('con array from picks', c.data.statsBuild.con.array, 6);
  check('wis level4 from picks', c.data.statsBuild.wis.level4, 5);

  const str0 = c.data.abilities.str.score;
  c.setPick('abp', 13, 'physical', 'Dex');   // was Str
  check('reassigning a prowess pick moves 2 points', c.data.abilities.str.score, str0 - 2);
  check('and grants them elsewhere', c.data.statsBuild.dex.abp, 6);

  c.setPick('abp', 13, 'physical', 'Str');
  check('reassigning back restores', c.data.abilities.str.score, str0);
}
{
  // Picks above the character's level are plans, and must not count yet.
  const c = new Character(load('nico'));   // level 15
  const int0 = c.data.abilities.int.score;
  check('nico level4 counts 3 of 5 planned', c.data.statsBuild.int.level4, 3);
  c.set('identity.level', 16);
  check('levelling to 16 banks the next increase', c.data.statsBuild.int.level4, 4);
  check('and the score rises by 1', c.data.abilities.int.score, int0 + 1);
  c.set('identity.level', 15);
  check('levelling back down reverts', c.data.abilities.int.score, int0);
}

console.log('pick slots match the template shape in every source sheet');
{
  // The UI renders a control only where a slot actually exists, so these
  // shapes must hold for the imported data or picks would be hidden.
  for (const id of IDS) {
    const p = load(id).progressionPicks;

    const mental = p.abp.filter((r) => r.mental).map((r) => r.level);
    const physical = p.abp.filter((r) => r.physical).map((r) => r.level);
    check(`${id} mental prowess levels`, mental, MENTAL_PROWESS_LEVELS.filter((l) => mental.includes(l)));
    check(`${id} no mental pick off-schedule`, mental.filter((l) => !MENTAL_PROWESS_LEVELS.includes(l)), []);
    check(`${id} no physical pick off-schedule`, physical.filter((l) => !PHYSICAL_PROWESS_LEVELS.includes(l)), []);

    for (const row of p.array) {
      const allowed = ARRAY_SLOTS[row.level] || [];
      const used = row.slots.map((s, i) => (s ? i : null)).filter((i) => i !== null);
      check(`${id} array L${row.level} uses only declared slots`,
        used.filter((i) => !allowed.includes(i)), []);
      check(`${id} array L${row.level} slot count`, allowed.length,
        row.level === 8 ? 4 : 3);
    }
  }
}

console.log('attunement is gated at level 20');
{
  const c = new Character(load('nico'));   // level 15
  check('locked below 20', c.attunementUnlocked, false);
  const before = c.data.abilities.str.score;
  c.setBuild('str', 'attunement', 2);
  check('cannot buy below 20', c.data.abilities.str.score, before);

  const a = new Character(load('angou')); // level 20
  check('unlocked at 20', a.attunementUnlocked, true);
  const str0 = a.data.abilities.str.score;
  a.setBuild('str', 'attunement', true);
  check('grants +2', a.data.abilities.str.score, str0 + 2);
  a.setBuild('str', 'attunement', 3);
  check('any truthy value is the one +2', a.data.statsBuild.str.attunement, 2);
  a.setBuild('str', 'attunement', false);
  check('clears', a.data.abilities.str.score, str0);
}

console.log('AC and save bonuses are editable, not hidden in the offset');
{
  const c = new Character(load('angou'));
  const ac0 = c.data.defenses.ac;
  const will0 = c.data.saves.will.total;

  check('AC carries the sheet offset', c.offsetOf('defenses.ac') > 0, true);
  c.setOffset('defenses.ac', c.offsetOf('defenses.ac') + 3);
  check('raising it raises AC', c.data.defenses.ac, ac0 + 3);
  c.setOffset('defenses.ac', c.offsetOf('defenses.ac') - 3);
  check('and back', c.data.defenses.ac, ac0);

  c.setOffset('saves.will.total', c.offsetOf('saves.will.total') + 2);
  check('a Will bonus moves Will', c.data.saves.will.total, will0 + 2);
  check('and nothing else', c.data.saves.fortitude.total, load('angou').saves.fortitude.total);

  // Edited offsets are recovered from the saved totals, not stored twice.
  const round = new Character(c.toJSON());
  check('survives a save/load round trip', round.data.saves.will.total, will0 + 2);
  check('offset comes back with it', round.offsetOf('saves.will.total'), c.offsetOf('saves.will.total'));

  check('a stat with no offset is refused', c.setOffset('nonsense.key', 5).offsetOf('nonsense.key'), 0);
}

console.log('permanent vs temporary bonuses');
{
  const c = new Character(load('angou'));
  const score0 = c.data.abilities.str.score;
  const temp0 = c.data.abilities.str.tempScore;

  c.setBuild('str', 'untyped', 4);
  check('untyped raises the permanent score', c.data.abilities.str.score, score0 + 4);
  check('and the temp score with it', c.data.abilities.str.tempScore, temp0 + 4);
  c.setBuild('str', 'untyped', 0);

  c.setBuild('str', 'morale', 4);
  check('morale leaves the permanent score alone', c.data.abilities.str.score, score0);
  check('but raises the temp score', c.data.abilities.str.tempScore, temp0 + 4);
  c.setBuild('str', 'morale', 0);
  check('restores', c.data.abilities.str.tempScore, temp0);
}

console.log('build edits flow through to derived stats');
{
  const c = new Character(load('bryva'));
  const fort0 = c.data.saves.fortitude.total;
  const hp0 = c.data.abilities.con.score;
  c.setBuild('con', 'inherent', 4);
  check('Con +4 via inherent raises the score', c.data.abilities.con.score, hp0 + 4);
  check('and Fortitude by 2', c.data.saves.fortitude.total, fort0 + 2);
  c.setBuild('con', 'inherent', 0);
  check('reverting restores Fortitude', c.data.saves.fortitude.total, fort0);
}

console.log('scope exposes usable names');
{
  const c = new Character(load('angou'));
  const names = c.scopeNames();
  for (const want of ['level', 'bab', 'str.mod', 'con.mod', 'wis.tempMod', 'saves.will', 'ac.total', 'attack.melee', 'mythic.tier']) {
    if (!names.includes(want)) { fail++; console.log(`  FAIL scope missing "${want}"`); } else pass++;
  }
  if (!names.some((n) => n.startsWith('skill.'))) { fail++; console.log('  FAIL no skills in scope'); } else pass++;
}

console.log('ABP levels 11 and 12 follow the level 6 and 7 picks');
{
  for (const id of IDS) {
    const p = load(id).progressionPicks.abp;
    const at = (l) => p.find((r) => r.level === l) || {};
    check(`${id} L11 mental copies L6`, at(11).mental, at(6).mental);
    check(`${id} L12 physical copies L7`, at(12).physical, at(7).physical);
  }

  const c = new Character(load('angou'));
  const wis0 = c.data.abilities.wis.score;
  const cha0 = c.data.abilities.cha.score;
  check('starts as Wis at 6 and 11', c.data.progressionPicks.abp.find((r) => r.level === 11).mental, 'Wis');

  c.setPick('abp', 6, 'mental', 'Cha');
  check('changing 6 also changes 11', c.data.progressionPicks.abp.find((r) => r.level === 11).mental, 'Cha');
  check('both picks move off Wis', c.data.statsBuild.wis.abp, 2);
  check('and onto Cha', c.data.statsBuild.cha.abp, 8);
  check('Wis loses both increments', c.data.abilities.wis.score, wis0 - 4);
  // Cha was already at ABP 4, so the extra 4 runs into the +6 cap and only 2 land.
  check('Cha gains only what the cap allows', c.data.abilities.cha.score, cha0 + 2);
  check('and the waste is reported', c.data.statsBuild.cha.resolved.enhancementWasted, 2);

  c.setPick('abp', 6, 'mental', 'Wis');
  check('reverting restores Wis', c.data.abilities.wis.score, wis0);
  check('and Cha', c.data.abilities.cha.score, cha0);

  const con0 = c.data.abilities.con.score;
  c.setPick('abp', 7, 'physical', 'Dex');
  check('changing 7 also changes 12', c.data.progressionPicks.abp.find((r) => r.level === 12).physical, 'Dex');
  check('Con loses 4', c.data.abilities.con.score, con0 - 4);
  check('Dex picks up both', c.data.statsBuild.dex.abp, 8);
  c.setPick('abp', 7, 'physical', 'Con');
  check('restored', c.data.abilities.con.score, con0);
}

console.log('the skill budget: Int follows the score, bonus points take a formula');
{
  // Int per level was typed beside the score it was supposed to equal. Every
  // source sheet stores exactly the modifier, so reading it changes no
  // character's budget -- it only stops the two ever parting.
  for (const id of IDS) {
    const c = new Character(load(id));
    check(`${id} Int per level is the Intelligence modifier`,
      c.data.skillBudget.intPerLevel, c.data.abilities.int.mod);
  }

  const c = new Character(load('angou'));
  const per0 = c.data.skillBudget.perLevel;
  const int0 = c.data.abilities.int.mod;
  c.setBuild('int', 'untyped', 4);
  check('raising Int raises the budget with it',
    [c.data.abilities.int.mod, c.data.skillBudget.intPerLevel, c.data.skillBudget.perLevel],
    [int0 + 2, int0 + 2, per0 + 2]);
  check('and the ranks available follow',
    c.data.skillBudget.available, c.data.skillBudget.perLevel * c.data.identity.level);
  c.setBuild('int', 'untyped', 0);
  check('lowering it puts the budget back', c.data.skillBudget.perLevel, per0);

  // Bonus points may be a formula, like every other number a rule decides.
  c.set('skillBudget.bonusPerLevel', 'level >= 5 ? 2 : 1');
  check('a formula resolves', c.data.skillBudget.bonusResolved, 2);
  check('and lands in the budget', c.data.skillBudget.perLevel, per0 + 2);
  check('with nothing to report', c.data.skillBudget.bonusError, null);

  c.set('skillBudget.bonusPerLevel', 'level +');
  check('a formula that will not parse counts as nothing',
    c.data.skillBudget.bonusResolved, 0);
  check('and says so rather than going quiet',
    typeof c.data.skillBudget.bonusError === 'string' && c.data.skillBudget.bonusError.length > 0, true);
  check('so the budget is the one without it', c.data.skillBudget.perLevel, per0);

  c.set('skillBudget.bonusPerLevel', 3);
  check('a plain number still works', c.data.skillBudget.bonusResolved, 3);
  check('and the raw value is what was typed', c.data.skillBudget.bonusPerLevel, 3);
  // The raw text is the character's; what it comes to is not.
  check('a formula survives the round trip',
    new Character((() => { c.set('skillBudget.bonusPerLevel', 'level / 4'); return c.toJSON(); })())
      .data.skillBudget.bonusPerLevel, 'level / 4');
}

console.log('...and a rule elsewhere can grant a skill point per level');
{
  const c = new Character(load('angou'));
  const per0 = c.data.skillBudget.perLevel;
  const level = c.data.identity.level;
  check('it is a destination a formula can name',
    c.forwardTargets().list.some((t) => t.name === 'skill.pointsPerLevel'), true);
  check('and it is called something a reader would recognise',
    c.forwardTargets().list.find((t) => t.name === 'skill.pointsPerLevel')?.label,
    'Skill points per level');

  c.data.notes = [{ title: 'Favoured class', body: 'A point a level: {skill.pointsPerLevel += 1}' }];
  c.recompute();
  check('the bonus lands', c.data.skillBudget.forwarded, 1);
  check('and raises the budget', c.data.skillBudget.perLevel, per0 + 1);
  check('every level of it', c.data.skillBudget.available, (per0 + 1) * level);
  // Beside what was typed, never folded into it -- the box has to go on saying
  // what is written in it.
  check('without touching the box the player types in', c.data.skillBudget.bonusPerLevel, 0);

  c.data.notes = [];
  c.recompute();
  check('and it goes when the rule does', c.data.skillBudget.perLevel, per0);

  /*
   * Late, not early. `applyBudget` runs long after the prose is read, so this
   * lands on the same pass -- putting it in FORWARD_STATS would buy a second
   * recompute for every character carrying one, and buy nothing with it.
   */
  check('it is a late destination', FORWARD_LATE.some(([n]) => n === 'skill.pointsPerLevel'), true);
  check('and not an early one', FORWARD_STATS.some(([n]) => n === 'skill.pointsPerLevel'), false);

  // camelCase is load-bearing: `slug()` lowercases, so no skill name -- not
  // even one somebody calls "Points Per Level" -- can shadow this.
  for (const name of ['Points Per Level', 'pointsPerLevel', 'POINTS PER LEVEL', 'Points']) {
    check(`a skill called "${name}" cannot shadow it`,
      skillForwardKey({ name }) === 'skill.pointsPerLevel', false);
  }
}

console.log('the optional array is four columns, and only the last is a new choice');
{
  // Three of the four columns are one decision raised again later. The shape
  // is in ARRAY_LINKED_LEVELS; this is that rule behaving.
  check('column 1 is chosen at 8 and raised at 12 and 16',
    [arraySourceLevel(0, 8), arraySourceLevel(0, 12), arraySourceLevel(0, 16)], [8, 8, 8]);
  check('column 2 is raised at 12 only', arraySourceLevel(1, 12), 8);
  check('column 3 is raised at 16 only', arraySourceLevel(2, 16), 8);
  check('column 4 is chosen where it sits, every time',
    [arraySourceLevel(3, 8), arraySourceLevel(3, 12), arraySourceLevel(3, 16)], [8, 12, 16]);
  check('so column 1 has two followers', arrayFollowers(0, 8), [12, 16]);
  check('and column 4 none at all', arrayFollowers(3, 8), []);

  // Every source sheet already stores exactly this -- the same ability
  // repeated down a column -- so the rule describes the data rather than
  // changing it. If this ever fails, the rule and the sheets have parted ways.
  for (const id of IDS) {
    const rows = load(id).progressionPicks.array;
    const at = (l) => rows.find((r) => r.level === l)?.slots || [];
    const drift = [];
    for (const l of ARRAY_LEVELS) {
      for (const slot of ARRAY_SLOTS[l] || []) {
        const src = arraySourceLevel(slot, l);
        if (src !== l && at(l)[slot] !== at(src)[slot]) drift.push(`L${l} col${slot + 1}`);
      }
    }
    check(`${id} the sheet's own array already follows its columns`, drift, []);
  }

  const c = new Character(load('angou'));
  const con0 = c.data.statsBuild.con.array;
  check('Con is picked in column 1, so it lands three times', con0, 6);

  c.setPick('array', 8, 0, 'Cha');
  const col1 = ARRAY_LEVELS.map((l) => c.data.progressionPicks.array.find((r) => r.level === l).slots[0]);
  check('one edit at 8 carries the whole column', col1, ['Cha', 'Cha', 'Cha']);
  check('and Con loses all three', c.data.statsBuild.con.array, 0);
  c.setPick('array', 8, 0, 'Con');
  check('reverting puts them back', c.data.statsBuild.con.array, con0);

  // The fourth column must not follow anything, or three separate picks would
  // collapse into one the moment any of them was touched.
  const before = ARRAY_LEVELS.map((l) => c.data.progressionPicks.array.find((r) => r.level === l).slots[3]);
  c.setPick('array', 8, 3, 'Str');
  const after = ARRAY_LEVELS.map((l) => c.data.progressionPicks.array.find((r) => r.level === l).slots[3]);
  check('editing column 4 at 8 leaves 12 and 16 alone', after.slice(1), before.slice(1));
  check('and changes only the level it was made at', after[0], 'Str');
}

console.log('list editing');
{
  const c = new Character(load('nico'));

  // skills
  const n0 = c.data.skills.length;
  c.listAdd('skills', {
    name: 'Underwater Basketweaving', spec: '', bonus: 0, classSkill: true,
    totalRanks: 5, ranks: {}, abilities: ['Int'], offset: 0, importedBonus: 0,
    rankSources: { bought: 5, gear: false, other: false }, ranksOffset: 0,
  });
  check('skill added', c.data.skills.length, n0 + 1);
  const added = c.data.skills[c.data.skills.length - 1];
  check('new skill total = ranks + class + Int', added.bonus, 5 + 3 + c.data.abilities.int.mod);
  c.setItem('skills', c.data.skills.length - 1, 'rankSources.bought', 10);
  check('editing ranks recalculates', c.data.skills[c.data.skills.length - 1].bonus,
    10 + 3 + c.data.abilities.int.mod);
  c.listRemove('skills', c.data.skills.length - 1);
  check('skill removed', c.data.skills.length, n0);

  // weapons
  c.listAdd('weapons', { name: 'Rapier', type: 'melee', bonus: 2, damage: '1d6', crit: '18-20/x2' });
  check('weapon added', c.data.weapons.length, 1);
  c.setItem('weapons', 0, 'bonus', 5);
  check('weapon field edited', c.data.weapons[0].bonus, 5);

  // feat groups survive normalisation and stay editable
  if (!Array.isArray(c.data.featGroups)) { fail++; console.log('  FAIL featGroups not normalised'); } else pass++;
  const g0 = c.data.featGroups.length;
  c.listAdd('featGroups', { name: 'Story Feats', entries: [] });
  check('feat group added', c.data.featGroups.length, g0 + 1);
  c.listAdd(`featGroups.${g0}.entries`, { name: 'Hero of the People', detail: 'Level 3' });
  check('feat added to new group', c.data.featGroups[g0].entries.length, 1);
  c.setItem(`featGroups.${g0}.entries`, 0, 'name', 'Renamed');
  check('feat renamed', c.data.featGroups[g0].entries[0].name, 'Renamed');

  // reordering
  c.listAdd('weapons', { name: 'Dagger', type: 'melee', bonus: 0 });
  c.listMove('weapons', 1, -1);
  check('reordered', c.data.weapons[0].name, 'Dagger');
  c.listMove('weapons', 0, -1);
  check('cannot move past the start', c.data.weapons[0].name, 'Dagger');

  // groups with dots in their names are addressable
  c.listAdd('featGroups', { name: 'Odd. Name/With Stuff', entries: [] });
  const gi = c.data.featGroups.length - 1;
  c.listAdd(`featGroups.${gi}.entries`, { name: 'Works', detail: '' });
  check('awkward group name still addressable', c.data.featGroups[gi].entries[0].name, 'Works');
}

console.log('the attack totals carry a reconciliation offset, and it is reachable');
{
  // What the workbook said its attack bonus was, against what this sheet can
  // work out from BAB and the ability in the slot. The difference is the
  // offset, and it used to have nowhere at all to show: AC and the saves each
  // had an Other column, attack had none, so an imported figure nobody could
  // account for could not be found or corrected either.
  const doc = blankDocument({ id: 'atk', name: 'Atk' });
  doc.identity.level = 15;
  doc.attack = {
    ...doc.attack,
    bab: 11,
    babOverride: 11,
    miscBonus: 0,
    totalMelee: 38,
    totalRanged: 44,
    totalCmb: 38,
    modes: {
      melee: { value: -1, stat1: 'Str', stat2: null },
      altMelee: { value: 5, stat1: 'Dex', stat2: null },
      ranged: { value: 5, stat1: 'Dex', stat2: null },
      altRanged: { value: -1, stat1: 'Str', stat2: null },
      cmb: { value: -1, stat1: 'Str', stat2: null },
      altCmb: { value: 5, stat1: 'Dex', stat2: null },
    },
  };
  // Nico's own scores, so the arithmetic below is his: Str 9 is -1 in the
  // melee slot and Dex 20 is +5 in the ranged one.
  doc.statsBuild.str = { ...doc.statsBuild.str, pointBuy: 9, sheetTotal: 9 };
  doc.statsBuild.dex = { ...doc.statsBuild.dex, pointBuy: 20, sheetTotal: 20 };
  const c = new Character(doc);
  check('the imported figure is kept', c.data.attack.totalMelee, 38);
  check('and the part it cannot account for is the offset', c.offsetOf('attack.totalMelee'), 28);
  check('each mode carries its own', [c.offsetOf('attack.totalRanged'), c.offsetOf('attack.totalCmb')], [28, 28]);
  check('every real mode has a key to file it under',
    [ATTACK_MODE_KEY.melee, ATTACK_MODE_KEY.ranged, ATTACK_MODE_KEY.cmb],
    ['attack.totalMelee', 'attack.totalRanged', 'attack.totalCmb']);
  check('and an alternate has none of its own',
    ATTACK_MODES.filter((m) => ATTACK_MODE_KEY[m]), ['melee', 'ranged', 'cmb']);

  // Clearing it puts the total back to what the visible parts come to, and the
  // alternate follows, because it is that total with one ability swapped.
  c.setOffset('attack.totalMelee', 0);
  check('cleared, melee is BAB and the ability in the slot', c.data.attack.totalMelee, 11 - 1);
  check('and the alternate follows it', attackModeTotal(c.data, 'altMelee'), 11 + 5);
  check('the other two are untouched', [c.data.attack.totalRanged, c.data.attack.totalCmb], [44, 38]);
  c.setOffset('attack.totalMelee', 28);
  check('and it can be put back', c.data.attack.totalMelee, 38);

  // A bonus forwarded here is not an offset: it is written down and visible,
  // so it must not be swallowed into one when the document is reopened.
  c.setOffset('attack.totalMelee', 0);
  c.setClassFeature(c.data.classes[0]?.name || 'Fighter', 1, 'Features', 'Aim {attack.melee += 3}');
  check('a forwarded bonus lands', c.data.attack.totalMelee, 10 + 3);
  const again = new Character(JSON.parse(JSON.stringify(c.toJSON())));
  check('and reopening leaves it forwarded, not folded into Other',
    [again.data.attack.totalMelee, again.offsetOf('attack.totalMelee')], [13, 0]);
}

console.log('what a class feature does is prose the sheet reads');
{
  /*
   * The notes under a class's ladder -- "What they do" -- are where a pack's
   * feature text lands and where a player writes a feature's rule. They used
   * to live on the Template tab, where every {…} was collected; once they
   * moved under the class, a name defined in one showed its value in the box
   * and was known nowhere else.
   */
  const c = new Character(blankDocument({ id: 'cfn', name: 'Cfn' }));
  const cls = 'Barbarian';
  const before = c.data.attack.totalMelee;
  c.addClassFeatureNote(cls, {
    name: 'Rage: the long form', type: 'Ex',
    text: 'Rage for {rage.rounds.max = 4 + 3} rounds, {attack.melee += 2} while raging.',
  });
  check('the note is a prose source, named after the feature',
    c.proseSources().some((f) => f.path === `featureNote:${cls}:Rage: the long form`), true);
  check('a name defined there is known everywhere',
    c.inlineNames['rage.rounds.max'], 7);
  check('a bonus forwarded there lands', c.data.attack.totalMelee, before + 2);
  check('the audit says where it was written, colon and all',
    describeSource(`featureNote:${cls}:Rage: the long form`), `Rage: the long form, under ${cls} features`);
  const back = new Character(JSON.parse(JSON.stringify(c.toJSON())));
  check('and it survives a reopen', [back.inlineNames['rage.rounds.max'], back.data.attack.totalMelee],
    [7, before + 2]);
  c.setClassFeatureNote(cls, c.classFeatureNotes(cls).length - 1, { text: 'Rage.' });
  check('and leaves when the text does', ['rage.rounds.max' in c.inlineNames, c.data.attack.totalMelee],
    [false, before]);

  /*
   * A note waits on the level the ladder gives its feature. The ladder spells
   * the feature the way a class table does -- with a type tag, a size that
   * grows -- and the note is named once for all of those; only the first
   * arrival gates it, and the note's own formula scales from there.
   */
  c.set('identity.level', 3);
  c.addClassFeatureColumn(cls, 'Features');
  c.setClassFeature(cls, 6, 'Features', 'Trap sense +2 (Ex), Uncanny dodge');
  c.setClassFeature(cls, 3, 'Features', 'Trap sense +1 (Ex)');
  c.setClassFeature(cls, 5, 'Features', 'Improved uncanny dodge');
  c.addClassFeatureNote(cls, {
    name: 'Trap sense', type: 'Ex',
    text: '{trap.sense = floor(level / 3)} to Reflex saves against traps: {save.ref += trap.sense}',
  });
  c.addClassFeatureNote(cls, { name: 'Uncanny dodge', text: 'Keeps Dex to AC: {ac += 1}' });
  c.addClassFeatureNote(cls, { name: 'Nothing on the ladder', text: 'A house rule: {attack.melee += 1}' });
  check('the first level naming the feature is where it arrives',
    [c.classFeatureNoteLevel(cls, 'Trap sense'), c.classFeatureNoteLevel(cls, 'Uncanny dodge'),
      c.classFeatureNoteLevel(cls, 'Nothing on the ladder')], [3, 6, null]);
  check('a scaling feature is gated once, at its first step',
    c.proseSources().find((f) => f.path === `featureNote:${cls}:Trap sense`).future, undefined);
  check('a feature not yet reached is future',
    c.proseSources().find((f) => f.path === `featureNote:${cls}:Uncanny dodge`).future, true);
  check('a note the ladder never names is not gated',
    c.proseSources().find((f) => f.path === `featureNote:${cls}:Nothing on the ladder`).future, undefined);
  const ac = () => c.data.defenses.ac;
  const acBefore = ac();
  check('a name written in a future note still reads', c.inlineNames['trap.sense'], 1);
  // The level itself moves AC (attunement arrives on the way to 6th), so the
  // bonus is read as the difference the note makes at that level, not the
  // difference the level makes.
  c.set('identity.level', 6);
  const at6 = ac();
  const dodge = c.classFeatureNotes(cls).findIndex((n) => n.name === 'Uncanny dodge');
  c.setClassFeatureNote(cls, dodge, { text: 'Keeps Dex to AC.' });
  check('reaching the level turns its bonus on', at6 - ac(), 1);
  c.setClassFeatureNote(cls, dodge, { text: 'Keeps Dex to AC: {ac += 1}' });
  check('and the scaling note has scaled with the level', c.inlineNames['trap.sense'], 2);
  c.set('identity.level', 3);
  check('stepping back turns it off again', ac(), acBefore);

  // The notes are the player's list, in the player's order, and the ladder
  // above can ask which of them a cell is about.
  const order = () => c.classFeatureNotes(cls).map((n) => n.name);
  check('four notes, in the order they were written', order().length, 4);
  c.moveClassFeatureNote(cls, 3, 0);
  check('a note dragged to the front', order()[0], 'Nothing on the ladder');
  c.moveClassFeatureNote(cls, 0, 4);
  check('and back to the end', order()[3], 'Nothing on the ladder');
  c.moveClassFeatureNote(cls, 9, 0);
  check('a move from nowhere moves nothing', order()[3], 'Nothing on the ladder');
  check('a cell names the notes it is about, in their order',
    c.classFeatureNotesInCell(cls, 'Trap sense +2 (Ex), Uncanny dodge').map((x) => x.note.name),
    ['Trap sense', 'Uncanny dodge']);
  check('and a cell about nothing written names none',
    c.classFeatureNotesInCell(cls, 'Improved uncanny dodge'), []);

  /*
   * A feature specified in parentheses -- "Metalkinesis (Death Growl)" beside
   * "Metalkinesis" -- is its own feature when a note is written up under
   * exactly that name, and reads as the general one when it is not. The
   * general cell never reads a specialised note.
   */
  c.addClassFeatureNote(cls, { name: 'Metalkinesis', text: 'Bend metal.' });
  c.addClassFeatureNote(cls, { name: 'Metalkinesis (Death Growl)', text: 'Shriek through it.' });
  c.setClassFeature(cls, 2, 'Features', 'Metalkinesis');
  c.setClassFeature(cls, 4, 'Features', 'Metalkinesis (Death Growl)');
  c.setClassFeature(cls, 7, 'Features', 'Metalkinesis (Iron Skin)');
  const about = (text) => c.classFeatureNotesInCell(cls, text).map((x) => x.note.name);
  check('a specified feature written up under its name is that note alone',
    about('Metalkinesis (Death Growl)'), ['Metalkinesis (Death Growl)']);
  check('one not written up reads as the general feature',
    about('Metalkinesis (Iron Skin)'), ['Metalkinesis']);
  check('and the general cell is about the general note only', about('Metalkinesis'), ['Metalkinesis']);
  check('each arrives where its own spelling first appears',
    [c.classFeatureNoteLevel(cls, 'Metalkinesis'), c.classFeatureNoteLevel(cls, 'Metalkinesis (Death Growl)')],
    [2, 4]);
  check('a specialised note written up alone arrives at its own cell, not the general one',
    [c.classFeatureNoteLevel(cls, 'Metalkinesis (Iron Skin)')], [7]);
  c.removeClassFeatureNote(cls, c.classFeatureNotes(cls).findIndex((n) => n.name === 'Metalkinesis (Death Growl)'));
  check('without its own note, the specified cell falls back to the general one',
    about('Metalkinesis (Death Growl)'), ['Metalkinesis']);
}

console.log('which ability an attack mode is read as running on');
{
  // A weapon's Base says "Alt Melee"; which stat that runs on is set on the
  // Overview, two slots away. Anything that has to show one ability -- the
  // colour on that dropdown -- has to pick just one of the two.
  const c = { attack: { modes: {
    melee: { stat1: 'Str', stat2: null },
    altMelee: { stat1: 'Dex', stat2: '' },
    ranged: { stat1: 'Int', stat2: 'Wis' },   // both: the primary wins
    altRanged: { stat1: null, stat2: 'Cha' }, // only the second: still that one
    cmb: { stat1: '', stat2: '' },            // neither
    altCmb: { stat1: 'Nonsense', stat2: 'Con' },
  } } };
  check('one ability named, that one', attackModeAbility(c, 'melee'), 'str');
  check('an empty second slot changes nothing', attackModeAbility(c, 'altMelee'), 'dex');
  check('two named, the primary', attackModeAbility(c, 'ranged'), 'int');
  check('named in the second slot only, that one', attackModeAbility(c, 'altRanged'), 'cha');
  check('none named, none', attackModeAbility(c, 'cmb'), '');
  check('a word that is not an ability is skipped, not shown',
    attackModeAbility(c, 'altCmb'), 'con');
  check('a mode that does not exist', attackModeAbility(c, 'nope'), '');
  check('and no attack block at all', [attackModeAbility({}, 'melee'), attackModeAbility(null, 'melee')], ['', '']);

  // Every choice the weapon's Base offers is a mode this can answer for, so
  // the dropdown cannot hold a value the colouring does not understand.
  const byLabel = {
    Melee: 'melee', 'Alt Melee': 'altMelee', Ranged: 'ranged',
    'Alt Ranged': 'altRanged', CMB: 'cmb', 'Alt CMB': 'altCmb',
  };
  check('every Base choice names a real mode',
    WEAPON_ATTACK_TYPES.map((t) => byLabel[t]).filter(Boolean).sort(), ATTACK_MODES.slice().sort());

  // On a real character, the modes the import set.
  for (const id of IDS) {
    const ch = new Character(load(id));
    check(`${id} every mode answers with an ability or nothing`,
      ATTACK_MODES.every((m) => {
        const ab = attackModeAbility(ch.data, m);
        return ab === '' || ['str', 'dex', 'con', 'int', 'wis', 'cha'].includes(ab);
      }), true);
  }
}

console.log('dragging a feat -- up its own group, or across into another');
{
  const c = new Character(blankDocument({ id: 'drag', name: 'Drag' }));
  c.data.featGroups = [
    { name: 'A', entries: [{ name: 'one', detail: '' }, { name: 'two', detail: '' }, { name: 'three', detail: '' }] },
    { name: 'B', entries: [{ name: 'four', detail: '' }] },
    { name: 'C', entries: [] },
  ];
  const A = 'featGroups.0.entries';
  const B = 'featGroups.1.entries';
  const C = 'featGroups.2.entries';
  const names = (path) => c.list(path).map((f) => f.name);

  // Within one group this is listMoveTo, and `to` counts the list as it is
  // now: dropping below "three" is 3 even though the row came from above it.
  c.listMoveInto(A, 0, A, 3);
  check('a feat dropped below the last one lands last', names(A), ['two', 'three', 'one']);
  c.listMoveInto(A, 2, A, 0);
  check('and dropped above the first, first', names(A), ['one', 'two', 'three']);
  c.listMoveInto(A, 1, A, 1);
  check('dropped where it already was, nothing moves', names(A), ['one', 'two', 'three']);

  // Across groups it leaves one list and joins the other at the point named.
  c.listMoveInto(A, 1, B, 0);
  check('it leaves the group it came from', names(A), ['one', 'three']);
  check('and arrives where it was dropped', names(B), ['two', 'four']);

  // An empty group is a place a feat can be dropped, which is the whole
  // reason its table keeps a row to drop onto.
  c.listMoveInto(B, 1, C, 0);
  check('an empty group takes one', names(C), ['four']);
  check('leaving the other with what is left', names(B), ['two']);

  // Past the end of the destination, or before its start, still lands.
  c.listMoveInto(C, 0, A, 99);
  check('a drop past the end lands last', names(A), ['one', 'three', 'four']);
  c.listMoveInto(A, 2, B, -5);
  check('and before the start, first', names(B), ['four', 'two']);

  // An index that is not there moves nothing at all.
  const before = [names(A), names(B), names(C)];
  c.listMoveInto(A, 9, B, 0);
  check('an index off the end of the source is refused', [names(A), names(B), names(C)], before);
}

console.log('level-up feats -- ten fixed slots, one per odd level');
{
  const doc = blankDocument({ id: 'lvl', name: 'Lvl' });
  doc.feats = {
    'Level Up': [{ name: 'Dodge', detail: '3' }, { name: 'Toughness', detail: '1' }, { name: 'Undated', detail: '' }],
    Class: [{ name: 'Bonus', detail: 'Fighter 1' }],
  };
  const c = new Character(doc);
  const L = `featGroups.${c.data.featGroups.findIndex((g) => g.levelUp)}.entries`;
  const K = `featGroups.${c.data.featGroups.findIndex((g) => g.name === 'Class')}.entries`;
  const rows = () => c.list(L).map((f) => `${f.detail}:${f.name}`);
  check('feats are seated by their level, the undated one in the first free slot', rows().slice(0, 3),
    ['1:Toughness', '3:Dodge', '5:Undated']);
  check('and every odd level to 19 has a slot', c.list(L).map((f) => f.detail),
    ['1', '3', '5', '7', '9', '11', '13', '15', '17', '19']);
  c.listMove(L, 0, 1);
  check('a feat moved takes the level of where it lands', rows().slice(0, 2), ['1:Dodge', '3:Toughness']);
  c.listMoveTo(L, 2, 10);
  check('dragged to the end, it is the level-19 feat', [rows()[2], rows()[9]], ['5:', '19:Undated']);
  check('nothing is added', [c.listAdd(L, { name: 'Extra' }), c.list(L).length], [null, 10]);
  c.listRemove(L, 0);
  check('nothing is removed', rows()[0], '1:Dodge');
  c.listMoveInto(L, 0, K, 0);
  c.listMoveInto(K, 0, L, 0);
  check('nothing is dragged out or in', [rows()[0], c.list(K).map((f) => f.name)], ['1:Dodge', ['Bonus']]);
  const before = c.data.featGroups.length;
  c.listRemove('featGroups', c.data.featGroups.findIndex((g) => g.levelUp));
  check('and the group itself stays', c.data.featGroups.length, before);
  check('a blank character starts with the ten slots', new Character(blankDocument({ name: 'New' })).data.featGroups
    .find((g) => g.levelUp)?.entries.length, 10);

  const over = blankDocument({ id: 'over', name: 'Over' });
  over.feats = { 'Level Up': Array.from({ length: 12 }, (_, i) => ({ name: `F${i}`, detail: '' })) };
  const o = new Character(over);
  check('more feats than slots: the extras move to Other/Flex, not lost',
    o.data.featGroups.find((g) => g.name === 'Other/Flex')?.entries.map((f) => f.name), ['F10', 'F11']);
}

console.log('tags() -- feats counted by a tag in brackets');
{
  const c = new Character(blankDocument({ id: 'tags', name: 'Tags' }));
  c.data.featGroups.push({ name: 'Other', entries: [
    { name: 'Lucky Break [Chance]' }, { name: 'Card Shark [Chance, Deck]' },
    { name: 'Heart of the Cards [Deck]' }, { name: 'Chance Encounter' },
  ] });
  c.recompute();
  const s = c.scope();
  check('each tag counted, a feat with two counted toward both, an unbracketed word not at all',
    resolvePath(s, 'tags'), { chance: 2, deck: 2 });
  check('tags() reads the count', evaluateFormula('tags("Chance") + tags("Deck")', s), 4);
  check('and is 0 for a tag nobody has', evaluateFormula('tags("Kismet")', s), 0);
}

console.log('hit points at the table');
{
  const c = new Character(load('bryva'));
  const max = c.data.hp.total;
  check('starts at full', c.hpState.current, max);
  check('and is not hurt', c.hpState.unconscious, false);

  c.damage(50);
  check('damage applied', c.hpState.current, max - 50);
  c.heal(20);
  check('healing applied', c.hpState.current, max - 30);
  c.heal(9999);
  check('healing caps at max', c.hpState.current, max);

  c.set('hp.temp', 10);
  c.damage(6);
  check('temp hp absorbs first', c.hpState.temp, 4);
  check('and current is untouched', c.hpState.current, max);
  c.damage(10);
  check('overflow carries into current', c.hpState.current, max - 6);
  check('temp exhausted', c.hpState.temp, 0);

  c.damage(9999);
  check('unconscious below zero', c.hpState.unconscious, true);
  check('dying flagged', c.hpState.dying, true);
  check('dead below negative Con', c.hpState.dead, true);

  c.rest('day');
  check('rest restores hp', c.hpState.current, max);
  check('rest clears temp', c.hpState.temp, 0);
  check('rest clears nonlethal', c.hpState.nonlethal, 0);
  // Bryva's Stuffed tracker has no refresh, so no rest moves it: it is hers.
  check('a new day resets the trackers that last a day',
    c.trackers.filter((t) => refreshKind(t.refresh)).every((t) => t.current === 0), true);
  check('and leaves one with no refresh alone', c.trackers.find((t) => t.id === 'stuffed_88')?.current, 6);

  c.damage(12, { nonlethal: true });
  check('nonlethal tracked separately', c.hpState.nonlethal, 12);
  check('and does not reduce current', c.hpState.current, max);

  check('hp is readable from formulas', c.scopeNames().includes('hp.current'), true);
}

console.log('the death threshold, and how loudly the sheet says so');
{
  const c = new Character(load('bryva'));
  // Bryva is mythic, so Hard to Kill puts death at negative twice her Con.
  const con = c.data.abilities.con.tempScore * 2;
  check('dead at negative twice Con by default, being mythic', c.hpState.deathAt, -con);
  check('and nothing is raising it', c.hpState.deathBonus, 0);

  c.set('hp.current', -1);
  check('one point under is dying, not dead', [c.hpState.dying, c.hpState.dead], [true, false]);
  check('and the warning has barely started', c.hpState.dyingFraction, 1 / con);
  c.set('hp.current', -con);
  check('at the threshold, dead', c.hpState.dead, true);
  check('and the warning is at full', c.hpState.dyingFraction, 1);

  // Death's Door and the like buy room past the threshold rather than a new
  // rule, so the bonus rides on Con and moves with it.
  c.set('hp.deathBonus', 6);
  check('a bonus pushes the threshold down', c.hpState.deathAt, -(con + 6));
  check('and the character is dying again, not dead', [c.hpState.dying, c.hpState.dead], [true, false]);
  check('the warning eases off', c.hpState.dyingFraction, con / (con + 6));
  // A rage or a bull's-strength potion is a temporary Con score, and the
  // threshold is Con's, so it follows without being told.
  c.setBuild('con', 'morale', 4);
  // Doubled, like the score it rides on.
  check('a temporary Con moves the threshold too', c.hpState.deathAt, -(con + 8 + 6));

  c.setBuild('con', 'morale', 0);
  c.set('hp.deathBonus', 0);
  c.rest('day');
  check('and rest puts it all back', [c.hpState.current, c.hpState.dying], [c.data.hp.total, false]);
}

console.log('a hit-point style saved before the meter was handed the damage keeps its look');
{
  const doc = blankDocument({ name: 'Styled', level: 5 });
  doc.meterStyles = { hp: { shape: 'bar', fill: 'spent', color: '#3b82f6', zones: [] } };
  const c = new Character(doc);
  check('a saved Fill, which drained, becomes Drain', [c.data.meterStyles.hp.fill, c.data.meterStyles.hp.color],
    ['remaining', '#3b82f6']);
  check('once, and the document says so', c.toJSON().corrections.includes('hp-meter-fill'), true);
  c.setMeterStyle('hp', { ...c.meterStyle('hp'), fill: 'spent' });
  const again = new Character(c.toJSON());
  check('a Fill chosen after it stays Fill', again.meterStyle('hp').fill, 'spent');
}

console.log('a weapon row read one column off by an older import gets its crit back');
{
  // The importer read "1d6+16 | 15 | 2" (total damage, crit range,
  // multiplier) into the crit range, multiplier and bonus crit damage.
  const shifted = { ...blankWeapon(), name: 'Katana', critRange: 1, critMult: 15, bonusCritDamage: 2 };
  const doc = blankDocument({ name: 'Shifted', level: 9 });
  doc.equipment.weapons = [
    shifted,
    { ...shifted, name: 'Wakizashi', critRange: 1, critMult: 18, bonusCritDamage: 'x3' },
    { ...blankWeapon(), name: 'Fixed by hand', critRange: 15, critMult: 2, bonusCritDamage: null },
    { ...blankWeapon(), name: 'Real bonus', critRange: 19, critMult: 'x3', bonusCritDamage: '1d6' },
  ];
  const c = new Character(doc);
  const crit = (i) => {
    const w = c.list('equipment.weapons')[i];
    return [w.critRange, w.critMult, w.bonusCritDamage];
  };
  check('the range, multiplier and bonus move back', crit(0), [15, 2, null]);
  check('the app prints the threat it should', threatText(c.list('equipment.weapons')[0].critRange,
    critMultOf(c.list('equipment.weapons')[0].critMult)), '15-20/x2');
  check('a multiplier written x3 moves back as written', crit(1), [18, 'x3', null]);
  check('a row put right by hand is left alone', crit(2), [15, 2, null]);
  check('a real bonus crit damage is left alone', crit(3), [19, 'x3', '1d6']);
  check('once, and the document says so', c.toJSON().corrections.includes('weapon-crit-shift'), true);

  // A document saved after the fix keeps whatever it holds.
  const later = JSON.parse(JSON.stringify(doc));
  later.corrections = [...c.toJSON().corrections];
  const kept = new Character(later);
  const w = kept.list('equipment.weapons')[0];
  check('a document already corrected is not touched again', [w.critRange, w.critMult, w.bonusCritDamage], [1, 15, 2]);
}

console.log('the differences from the source sheet can be cleared');
{
  // The header counts the totals that moved since the sheet opened; a level
  // gained moves most of them, and the count should be the player's to clear.
  const c = new Character(blankDocument({ name: 'Climber', level: 4 }));
  c.listAdd('classes', { name: 'Fighter', hd: 10, bab: 1, goodFort: true, goodRef: false, goodWill: false,
    skillRanks: 2, archetypes: '', levelsOverride: null, systems: [] });
  const opened = new Character(c.toJSON());
  check('a sheet opens with nothing changed', opened.diffFromSource().length, 0);
  opened.set('identity.level', 5);
  const moved = opened.diffFromSource();
  check('a level moves totals away from the source sheet', moved.length > 0, true);
  const at = (key) => (key === 'initiative' ? 'hp.initiative' : key).split('.').reduce((o, k) => o?.[k], opened.data);
  const totals = moved.map((d) => at(d.key));
  opened.acceptSourceDiffs();
  check('clearing starts the count again', opened.diffFromSource(), []);
  check('and moves nothing on the character',
    moved.map((d) => at(d.key)), totals);
  opened.set('identity.level', 6);
  check('the next change counts from there', opened.diffFromSource().length > 0, true);

  // The Magic tab's "sheet: 15": the workbook's cached casting totals, which
  // go stale with the first level. They can be let go, and that undoes.
  const doc = blankDocument({ name: 'Caster', level: 4 });
  doc.training = { ...(doc.training || {}) };
  const m = new Character(doc);
  m.addTrainingClass('magic');
  m.data.training.magic.sheet = { totalCL: 99, totalDC: 99, totalMSB: 99, totalMSD: 99, totalSP: 7, boons: 2 };
  m.recompute();
  const magic = () => combatPanels.renderMagicPanel(m);
  check('a cached total that differs is a button that lets it go',
    [magic().includes('<button class="badge err sheetfig" data-action="forget-sheet-casting"'), magic().includes('>sheet: 99 ×</button>')], [true, true]);
  m.forgetSheetCasting();
  check('let go, the five casting totals are gone and nothing else',
    m.data.training.magic.sheet, { boons: 2 });
  check('so the badges are gone', magic().includes('forget-sheet-casting'), false);
  check('and it can be taken back', [m.undo(), m.data.training.magic.sheet.totalCL], ['Stopped comparing with the Google Sheet', 99]);
}

console.log('meters -- hit points and essence, drawn the way the player asked');
{
  const c = new Character(load('angou'));

  // Nobody has restyled anything, so nothing is stored and both read as bars.
  check('a fresh sheet stores no meter styles', Object.keys(c.data.meterStyles), []);
  check('and a meter is a bar', c.meterStyle('hp').shape, 'bar');

  // Every meter is handed what has been used; hit points drain by default, so
  // the bar is what is left standing, and Fill turns it into the damage taken.
  // (It was handed what was left, so it drained under a style that said Fill.)
  check('hit points drain by default', c.meterStyle('hp').fill, 'remaining');
  c.applyDamage(30);
  check('the meter is handed the damage', c.meterSpec('hp').current, 30);
  check('and the bar shows what is left', squareLayout(c.meterSpec('hp')).lit, c.hpState.max - 30);
  c.setMeterStyle('hp', { fill: 'spent' });
  check('set to Fill, the bar shows the damage taken', squareLayout(c.meterSpec('hp')).lit, 30);
  c.setMeterStyle('hp', { fill: 'remaining' });
  check('set back to the default, nothing is stored', c.data.meterStyles.hp, undefined);
  c.applyHealing(30);

  const hpMax = c.hpState.max;
  let hp = c.meterSpec('hp');
  check('the track is the maximum', [hp.min, hp.max], [0, hpMax]);
  check('and it is full', squareLayout(hp).lit, hpMax);
  check('with nothing layered over it', hp.layers, []);
  check('and no alarm', hp.alert, 0);

  // Temporary hit points are extra track past the maximum, not a fuller bar.
  c.set('hp.temp', 20);
  hp = c.meterSpec('hp');
  check('temporary points extend the track', hp.max, hpMax + 20);
  check('and fill it', squareLayout(hp).lit, hpMax + 20);
  check('the borrowed stretch is marked', hp.layers.map((l) => [l.kind, l.from, l.to]),
    [['over', hpMax, hpMax + 20]]);

  // Nonlethal eats down from the top of what is left.
  c.set('hp.nonlethal', 30);
  hp = c.meterSpec('hp');
  check('nonlethal is marked, not subtracted', squareLayout(hp).lit, hpMax + 20);
  check('and covers the top of the fill',
    hp.layers.find((l) => l.kind === 'mark'), { kind: 'mark', from: hpMax - 10, to: hpMax + 20, label: '30 nonlethal' });
  c.set('hp.nonlethal', 9999);
  check('more nonlethal than there is stops at the bottom',
    c.meterSpec('hp').layers.find((l) => l.kind === 'mark').from, 0);
  c.set('hp.nonlethal', 0);
  c.set('hp.temp', 0);

  // Below zero the bar has nothing to fill, so the alarm carries it.
  c.set('hp.current', -1);
  check('dying raises the alarm', c.meterSpec('hp').alert > 0, true);
  check('but the fill is empty, not red', c.meterSpec('hp').alertFill, false);
  check('at the threshold the alarm is full', (c.set('hp.current', c.hpState.deathAt), c.meterSpec('hp').alert), 1);
  c.rest('day');

  // Essence: the same picture, with the spell-point capacity as its layer.
  let ess = c.meterSpec('essence');
  check('the essence track is the day\'s pool', [ess.min, ess.max, ess.current], [0, 20, 20]);
  check('with nothing borrowed', ess.layers, []);
  c.set('akashic.essence.spTemp', 4);
  ess = c.meterSpec('essence');
  check('condensed essence widens the track', ess.max, 24);
  check('and is marked as borrowed', ess.layers.map((l) => [l.kind, l.from, l.to]), [['over', 20, 24]]);
  check('the fill is still what is invested', ess.current, 20);
  check('and there is no alarm while it fits', ess.alert, 0);
  c.setItem('akashic.slots.5.veils', 0, 'essence', 30);
  check('over-investing sets the alarm off', c.meterSpec('essence').alert, 1);
  check('and it is the fill that has gone wrong', c.meterSpec('essence').alertFill, true);
  c.setItem('akashic.slots.5.veils', 0, 'essence', 6);
  c.set('akashic.essence.spTemp', 0);

  // Restyling: saved when it differs, dropped when it does not, kept on save.
  c.setMeterStyle('essence', { shape: 'pips', color: '#6ea8fe' });
  check('a restyled meter is stored', c.data.meterStyles.essence.shape, 'pips');
  check('and the meter takes it', c.meterSpec('essence').style.color, '#6ea8fe');
  c.setMeterStyle('essence', { shape: 'bar', fill: 'spent' });
  check('back to the default and it is dropped again', c.data.meterStyles.essence, undefined);
  c.setMeterStyle('nonsense', { shape: 'pips' });
  check('a meter nobody has heard of is ignored', Object.keys(c.data.meterStyles), []);

  // The power point pool is the third meter, and the one that starts drained.
  // None of the five sheets manifests, so it takes a class to have a pool.
  const pp = new Character(load('nico'));
  pp.listAdd('psionics.classes', {
    name: 'Psion', stat: 'Int', stat2: '', curveTotal: 343,
    manifesterLevelOverride: 10, powers: [],
  });
  const pool = pp.data.psionics.pool;
  check('a manifesting class fills the pool', pool > 0, true);
  check('the pool drains by default', pp.meterStyle('pp').fill, 'remaining');
  check('and its track is the pool', [pp.meterSpec('pp').min, pp.meterSpec('pp').max], [0, pool]);
  // Stored as points spent, so a full pool reads zero and a drained bar shows
  // it full -- the same arrangement a draining tracker uses.
  check('a full pool has spent nothing', pp.meterSpec('pp').current, 0);
  pp.set('psionics.spent', 7);
  check('spending seven counts seven', pp.meterSpec('pp').current, 7);
  check('drained is not worth saving for this one',
    (pp.setMeterStyle('pp', { shape: 'bar', fill: 'remaining' }), pp.data.meterStyles.pp), undefined);
  pp.setMeterStyle('pp', { shape: 'bar', fill: 'spent' });
  check('but filling is', pp.data.meterStyles.pp.fill, 'spent');

  c.setMeterStyle('hp', { shape: 'pips', zones: [{ from: '0', to: 'hp.total * 0.25', color: '#e0635f', label: 'bloodied' }] });
  const back = new Character(JSON.parse(JSON.stringify(c.toJSON())));
  check('a style survives a save', back.meterStyle('hp').shape, 'pips');
  check('and so does its zone', back.meterStyle('hp').zones[0].label, 'bloodied');
  check('whose bounds resolve against the character',
    back.meterSpec('hp').resolvedZones[0].toValue, back.data.hp.total * 0.25);
}

console.log('editing flows into derived stats');
{
  const c = new Character(load('saburo'));
  const ac0 = c.data.defenses.ac;
  c.set('defenses.miscAC', (c.data.defenses.miscAC || 0) + 3);
  check('misc AC raises AC', c.data.defenses.ac, ac0 + 3);

  // Save bases are computed from the class table now (saburo is level 9):
  // one poor-save class gives floor(9/3)=3, a good one gives 2+floor(9/2)=6.
  const savedClasses = c.data.classes;
  c.data.classes = [{ name: 'Solo', hd: 10, goodFort: false, goodRef: false, goodWill: false, skillRanks: 4 }];
  c.recompute();
  check('poor save base at 9', c.data.saves.fortitude.base, 3);
  c.data.classes[0].goodFort = true;
  c.recompute();
  check('good save base at 9', c.data.saves.fortitude.base, 6);
  c.data.classes = savedClasses;
  c.recompute();

  // switching the ability a save keys off
  const will0 = c.data.saves.will.total;
  const wisMod = c.data.abilities.wis.totalMod;
  const intMod = c.data.abilities.int.totalMod;
  c.set('saves.will.stat1', 'Int');
  check('save follows its new ability', c.data.saves.will.total, will0 - wisMod + intMod);

  // size changes AC, CMD, attacks and carry capacity together
  const ac1 = c.data.defenses.ac;
  const cmd0 = c.data.defenses.cmd;
  const melee0 = c.data.attack.totalMelee;
  const light0 = c.data.carry.light;
  c.set('identity.size', 'Large');
  check('size lowers AC', c.data.defenses.ac, ac1 - 1);
  check('size raises CMD', c.data.defenses.cmd, cmd0 + 1);
  check('and lowers melee attack, as it does AC', c.data.attack.totalMelee, melee0 - 1);
  if (!(c.data.carry.light > light0)) { fail++; console.log('  FAIL size did not change carry capacity'); } else pass++;
}

console.log('spheres training reproduces the sheet');
{
  // Talent progressions and granted flags, against every cached sheet value.
  for (const id of IDS) {
    const c = new Character(load(id));
    let mismatches = 0;
    for (const sideKey of ['combat', 'magic']) {
      for (const cls of c.data.training?.[sideKey]?.classes || []) {
        if (cls.classLevelsOverride != null) continue;
        for (const lv of cls.levels || []) {
          if (Math.floor(lv.count) !== Math.floor(lv.sheetCount)) mismatches++;
          if (lv.granted !== lv.sheetGranted) mismatches++;
        }
      }
    }
    check(`${id} talent progressions match sheet`, mismatches, 0);
  }
}
{
  // Angou's magic globals, all confirmed against his sheet's caches.
  const c = new Character(load('angou'));
  const m = c.data.training.magic;
  check('angou global CL', m.globalCL, 20);
  check('angou global DC', m.globalDC, 36);
  check('angou MSB', m.msb, 20);
  check('angou MSD', m.msd, 31);
  check('angou concentration', m.concentration, 36);
  check('angou drawbacks (x2 counts double)', m.drawbackCount, 8);
  check('angou bought off', m.boughtOffCount, 1);
  check('angou effective', m.effectiveDrawbacks, 6);
  // Five of the six on Expanded Essence Pool, the sixth as spell points at
  // his 20 levels in casting classes: row 1, 1 + 20/6 = 4, for each of his
  // two spell pools (he casts on both gestalt sides). The workbook's 12 was
  // 4 x 3, counting a Wizard block with no levels.
  check('angou tradition SP (row 1 at 20 casting levels, two pools)', m.traditionSP, 8);
  // 20 Legendary Monk and 20 Incanter levels, and the casting modifier once
  // per spell pool: his best, Wis +16, for each of the two. (The workbook
  // added each class's own, so the Incanter's Con +15.)
  check('angou class SP lines', m.classSP.map((x) => [x.name, x.sp]),
    [['Legendary Monk', 20], ['Incanter', 20], ['Wizard', 0], ['Casting modifier × 2', 32]]);
  check('angou total SP', m.totalSP, 80);

  // Bryva: the other internally-consistent workbook.
  const b = new Character(load('bryva'));
  const bm = b.data.training.magic;
  check('bryva global CL (Mid caster)', bm.globalCL, 12);
  check('bryva global DC', bm.globalDC, 23);
  check('bryva MSB', bm.msb, 16);
  check('bryva total SP', bm.totalSP, 23);
}
{
  // Editing flows: swapping a caster type moves CL (single-caster Bryva,
  // since global CL is the best across casters); drawbacks move SP.
  const b2 = new Character(load('bryva'));
  c2check: {
    check('bryva starts Mid at CL 12', b2.data.training.magic.globalCL, 12);
    b2.setItem('training.magic.classes', 0, 'type', 'High');
    check('promoting to High raises CL', b2.data.training.magic.globalCL, 16);
    check('and DC follows', b2.data.training.magic.globalDC, 25);
    b2.setItem('training.magic.classes', 0, 'type', 'Mid');
    check('restoring', b2.data.training.magic.globalCL, 12);
  }
  const c = new Character(load('angou'));

  const sp0 = c.data.training.magic.totalSP;
  c.listAdd('training.magic.tradition.boughtOff', 'Somatic Casting');
  check('buying off a drawback costs 2 effective', c.data.training.magic.effectiveDrawbacks, 4);
  check('all four left go to Expanded Essence Pool', c.data.training.magic.essenceDrawbacks, 4);
  check('so the tradition SP is gone', c.data.training.magic.totalSP, sp0 - 8);
  c.listRemove('training.magic.tradition.boughtOff', 1);
  check('restored', c.data.training.magic.totalSP, sp0);
}
{
  // Talents/level vs type mismatch: Bryva's Blacksmith casts Mid, learns High.
  const b = new Character(load('bryva'));
  const cls = b.data.training.magic.classes[0];
  check('bryva mismatch imported', [cls.type, cls.talentsPerLevel], ['Mid', 'High Caster']);
  check('talents use the talent rate', cls.totalTalents, cls.classLevels);
  check('CL uses the type rate', b.data.training.magic.globalCL, Math.floor(cls.classLevelsCurrent * 0.75));
}
{
  // Granted slots respond to the talents/level selector.
  const c = new Character(load('angou'));
  const cls = () => c.data.training.combat.classes[0];
  check('Expert grants every level', cls().levels.filter((l) => l.granted).length, 20);
  c.setItem('training.combat.classes', 0, 'talentsPerLevel', 'Proficient');
  check('Proficient grants half', cls().levels.filter((l) => l.granted).length, 10);
  check('odd levels off', cls().levels[0].granted, false);
  check('even levels on', cls().levels[1].granted, true);
  c.setItem('training.combat.classes', 0, 'talentsPerLevel', 'Expert');
}

console.log('sphere skill ranks feed the skills table');
{
  const c = new Character(load('angou'));
  const rows = c.trainingSkillRanks;
  const at = (k) => rows.find((r) => r.skill === k);
  check('Acrobatics (Light Body) = level', at('Acrobatics').current, 20);
  check('Craft (mechanical) from 5 Tech talents', at('Craft (mechanical)').current, 20);
  const mech = c.data.skills.find((s) => s.name === 'Craft' && /mechan/i.test(s.spec || ''));
  check('flows into the skill row', mech.sphereRanks, 20);
  check('and its total ranks', mech.totalRanks, 20);

  // toggling the row off removes the ranks
  const i = rows.indexOf(at('Craft (mechanical)'));
  c.setItem('training.combat.skillRanks', i, 'enabled', false);
  const mech2 = c.data.skills.find((s) => s.name === 'Craft' && /mechan/i.test(s.spec || ''));
  check('disabling removes sphere ranks', mech2.sphereRanks, 0);
  c.setItem('training.combat.skillRanks', i, 'enabled', true);
}

console.log('sphere skill ranks -- each row asks for a sphere or a named talent');
{
  // "(Base)" wants the sphere; a package or a named talent wants that talent
  // by name; and a sphere whose talents were granted without names cannot be
  // decided either way, so the player's own tick is what settles it.
  const c = new Character(load('saburo'));
  const at = (k) => c.trainingSkillRanks.find((r) => r.skill === k);
  check('Fencing (Base) is met by having the sphere', [at('Bluff').state, at('Bluff').requirement],
    ['met', 'Fencing (Base)']);
  check('Fencing (Read Foe) is not: the sphere\'s talents are named and it is not among them',
    at('Sense Motive').state, 'unmet');
  check('a technique talent still unnamed leaves the tick to decide',
    [at('Climb').state, at('Climb').enabled, at('Climb').current], ['unknown', true, 9]);
  check('the same row with the tick off pays nothing', at('Fly').current, 0);
  check('a sphere the character has no talent in cannot pay at all',
    [at('Stealth').state, at('Stealth').current], ['unmet', 0]);

  // An unmet row stays unmet however the switch is set: the requirement is the
  // rule, and the switch only speaks where the sheet cannot.
  const j = c.trainingSkillRanks.indexOf(at('Sense Motive'));
  c.setItem('training.combat.skillRanks', j, 'enabled', true);
  check('ticking an unmet row grants nothing', at('Sense Motive').current, 0);

  // Naming the talent the row wants turns it on by itself.
  c.data.training.combat.bonusTalents.push({ talent: 'Read Foe', sphere: 'Fencing', source: 'test' });
  c.recompute();
  check('naming Read Foe meets it', [at('Sense Motive').state, at('Sense Motive').current], ['met', 9]);

  // Two sources are an either/or, and one of them is enough.
  const n = new Character(load('narockro'));
  const dip = n.trainingSkillRanks.find((r) => r.skill === 'Diplomacy');
  check('Diplomacy takes Leadership or Warleader', dip.requirement, 'Leadership (Base) or Warleader (Base)');
  check('and Warleader alone satisfies it', [dip.state, dip.current], ['met', 11]);

  // A package name is matched inside the choices the player typed after it.
  const b = new Character(load('bryva'));
  b.data.training.combat.bonusTalents.push({ talent: 'Beastmastery Sphere (Ride package, +2)', sphere: 'Beastmastery', source: 'test' });
  b.recompute();
  const ride = b.trainingSkillRanks.find((r) => r.skill === 'Ride');
  check('"Beastmastery Sphere (Ride package, +2)" carries the Ride package', ride.state, 'met');
}

console.log('sphere skill ranks -- a technique names most of what it grants');
{
  // Light Body is Athletics: (leap) or (run) at 1st, Wall Stunt at 3rd, Air
  // Stunt at 5th, and the player's own pick every other level from 7th.
  const c = new Character(load('saburo'));
  const at = (k) => c.trainingSkillRanks.find((r) => r.skill === k);
  check('the technique is Light Body at level 9, five Athletics talents',
    [c.data.altTraining.technique, at('Swim').talents], ['Light Body', 5]);
  check('Acrobatics takes either package, and 1st level grants one of them',
    at('Acrobatics').state, 'met');
  check('the others wait on the picks nobody has written down', at('Swim').state, 'unknown');

  c.set('altTraining.picks.7', 'Swim package');
  check('naming one settles its own row', at('Swim').state, 'met');
  check('and leaves the rest waiting', at('Climb').state, 'unknown');

  c.set('altTraining.picks.9', 'Freerunner');
  check('with every Athletics talent named, an absent package is a plain no',
    [at('Climb').state, at('Fly').state], ['unmet', 'unmet']);
  check('and Acrobatics is still met, on the 1st-level grant alone', at('Acrobatics').state, 'met');

  c.set('altTraining.picks.1', '(run)');
  check('the choice made explicitly reads the same', at('Acrobatics').state, 'met');

  // Wall Stunt and Air Stunt are the rules', not the player's, so they count
  // as named without anyone typing them.
  const angou = new Character(load('angou'));
  const ac = angou.trainingSkillRanks.find((r) => r.skill === 'Acrobatics');
  check('Angou: ten Athletics talents, two of them named by the rules themselves',
    [ac.talents, ac.state], [10, 'met']);
}

console.log('unarmed practitioner damage');
{
  for (const id of IDS) {
    const c = new Character(load(id));
    const u = c.data.training?.combat?.unarmed;
    if (u?.sheetDice) check(`${id} unarmed matches sheet`, u.dice, u.sheetDice);
  }
  const c = new Character(load('angou'));
  const u = () => c.data.training.combat.unarmed;
  check('angou effective talents', u().effectiveTalents, 19);
  check('angou dice', u().dice, '12d8');

  // The sheet's numbers (2 and 4) read as the items being had.
  check('Talented Knuckle and the vest are toggles now', [u().talentedKnuckle, u().brawlersVest], [true, true]);
  c.set('training.combat.unarmed.brawlersVest', false);
  check('dropping the vest drops a bracket', u().dice, '12d6');
  c.set('training.combat.unarmed.brawlersVest', true);
  check('Unorthodox Unarmed Training: one feat, two picks, both taken', [u().unorthodoxFeats, u().unorthodoxSlots, u().otherSpheres], [1, 2, ['Tech', 'Berserker']]);
  // Level Up is ten fixed slots and all ten are taken, so the second one goes in a free group.
  const free = `featGroups.${c.data.featGroups.findIndex((g) => !g.levelUp)}.entries`;
  c.listAdd(free, { name: 'Unorthodox Unarmed Training', detail: '' });
  check('a second feat opens two more', [u().unorthodoxFeats, u().unorthodoxSlots], [2, 4]);
  c.listRemove(free, c.list(free).length - 1);
  // The Bands of the Asura veil: 4 Open Hand talents for each odd point of essence, only when it is shaped.
  check('no essence in the Bands, nothing added', [u().asuraEssence, u().asuraTalents], [0, 0]);
  const asuraSlot = c.data.akashic.slots.findIndex((s) => (s.veils || []).some((v) => /asura/i.test(v.name)));
  const asuraVeil = c.data.akashic.slots[asuraSlot].veils.findIndex((v) => /asura/i.test(v.name));
  const asuraAt = (essence) => {
    c.setItem(`akashic.slots.${asuraSlot}.veils`, asuraVeil, 'essence', essence);
    return [u().asuraEssence, u().asuraTalents, u().perSphere['Open Hand'], u().effectiveTalents];
  };
  check('one essence in the Bands is four Open Hand talents', asuraAt(1), [1, 4, 3 + 4, 23]);
  check('the second essence point adds no talents', asuraAt(2), [2, 4, 3 + 4, 23]);
  check('the third essence point adds four more', asuraAt(3), [3, 8, 3 + 8, 27]);
  check('the fourth essence point adds no talents', asuraAt(4), [4, 8, 3 + 8, 27]);
  c.setItem(`akashic.slots.${asuraSlot}.veils`, asuraVeil, 'essence', 0);

  c.set('training.combat.unarmed.sizeIncreases', 0);
  check('no size increases: Medium 16-19 bracket', u().dice, '2d8');
  c.set('training.combat.unarmed.stepIncreases', 1);
  check('a step increase moves one step', u().dice, '3d6');
  c.set('training.combat.unarmed.stepIncreases', 0);
  c.set('training.combat.unarmed.sizeIncreases', 5);
  check('restored', u().dice, '12d8');

  c.set('training.combat.unarmed.usesOpenHand', false);
  check('toggling Open Hand off removes its talents', u().effectiveTalents, 16);
  c.set('training.combat.unarmed.usesOpenHand', true);
}

console.log('a class progression on a real character, and the weapon that reads it');
{
  const c = new Character(load('angou'));
  const u = () => c.data.training.combat.unarmed;
  const n = () => u().native;
  const LADDER = 'training.combat.unarmed.native.ladder';

  // Associated talents are a narrower count than the practitioner table's:
  // the four unarmed spheres and whatever Unorthodox added to them, with none
  // of the virtual talents Talented Knuckle and the vest grant.
  check('associated talents exclude the virtual ones',
    [u().assocTalents < u().effectiveTalents, u().assocTalents], [true, 13]);

  // Off, nothing changes: the practitioner table still rules, which is how
  // all five imported sheets load.
  check('the toggle off leaves the sheet exactly as it was', [u().source, u().dice], ['practitioner', '12d8']);

  c.set('training.combat.unarmed.nativeProgression', true);
  check('on but with no rungs, the table is still there to fall back on',
    [u().source, u().dice, u().nativeDice], ['practitioner', '12d8', null]);

  c.set('training.combat.unarmed.native.className', 'Legendary Monk');
  for (const rung of MONK_UNARMED_LADDER) c.listAdd(LADDER, { ...rung });
  check('the class’s own levels, not the character’s', n().classLevel, 20);

  // Angou's sheet carries five size increases of its own, and those are his
  // however his base die is arrived at -- Enlarge and the rest do not care
  // which table the die came off. Zeroed here to read the ladder plainly,
  // and put back below to check they still stack.
  c.set('training.combat.unarmed.sizeIncreases', 0);
  check('rung 20 is 2d10, and 13 associated talents earn a size on top',
    [n().rung, n().baseDice, n().qualifies, n().sizeBonus, u().dice], [20, '2d10', true, 1, '4d8']);
  // The rung it read is the model's answer, so the panel states the reading
  // rather than working it out again -- and a formula is not a rung.
  c.set('identity.level', 11);
  check('a shorter class reads a lower rung', [n().classLevel, n().rung, n().baseDice], [11, 8, '1d10']);
  c.set('identity.level', 20);
  check('and the weapon carrying the 🥊 reads it',
    c.data.equipment.weapons.find((w) => w.useUnarmedDice)?.diceResolved, '4d8');
  check('the practitioner reading is kept beside it, not thrown away',
    [u().practitionerDice, u().effectiveTalents], ['2d8', 19]);

  // The threshold is the class's to name, so it is a field rather than a 3.
  c.set('training.combat.unarmed.native.threshold', 99);
  check('a threshold out of reach drops the extra size', [n().qualifies, u().dice], [false, '2d10']);
  c.set('training.combat.unarmed.native.threshold', UNARMED_NATIVE_THRESHOLD);

  // The size and step increases belong to both progressions.
  c.set('training.combat.unarmed.sizeIncreases', 1);
  check('a size increase stacks with the class’s own', u().dice, '6d8');
  c.set('training.combat.unarmed.sizeIncreases', 5);
  check('all five of his stack too, and the chain clamps rather than running off it',
    [u().dice, u().practitionerDice], ['16d6', '12d8']);
  c.set('training.combat.unarmed.sizeIncreases', 0);

  // The formula override wins over the rungs, and a broken one says why
  // rather than leaving a weapon with no dice at all.
  c.set('training.combat.unarmed.native.formula', "unarmed.classLevel >= 16 ? '2d8' : '1d8'");
  // 2d8 and one size is 3d8, the monk's Large column; "two chain steps" made
  // it 2d10.
  check('a formula beats the ladder, and is not a rung',
    [n().baseDice, u().dice, n().rung], ['2d8', '3d8', null]);
  c.set('training.combat.unarmed.native.formula', 'no_such_name + 1');
  check('a broken one is named and falls back to the table',
    [/no_such_name/.test(n().error || ''), u().source, u().dice, u().practitionerDice],
    [true, 'practitioner', '2d8', '2d8']);
  c.set('training.combat.unarmed.native.formula', '');
  check('clearing it returns to the rungs', u().dice, '4d8');

  // With no class named the progression counts character levels, which is
  // right for a single-classed sheet and visible as a hint on a gestalt one.
  c.set('training.combat.unarmed.native.className', '');
  check('with no class named it counts character levels', n().classLevel, 20);
}

console.log('a non-spheres unarmed fighter -- a class progression and no talents at all');
{
  // The whole point of the block being conjured: this character has no combat
  // training side, so before it there was no unarmed panel, no dice, and the
  // 🥊 on a weapon row had nothing to read.
  const raw = JSON.parse(readFileSync(`${CHARACTERS_DIR}/angou.json`, 'utf8'));
  delete raw.training.combat;
  const c = new Character(raw);
  const u = () => c.data.training.combat.unarmed;
  check('the block is there even with no martial side', !!u(), true);
  check('and it counts no talents, because there are none', u().assocTalents, 0);

  c.set('training.combat.unarmed.nativeProgression', true);
  c.set('training.combat.unarmed.sizeIncreases', 0);
  for (const rung of MONK_UNARMED_LADDER) c.listAdd('training.combat.unarmed.native.ladder', { ...rung });
  check('the ladder alone produces dice', [u().source, u().dice], ['native', '2d10']);
  check('no associated talents, so no extra size', u().native.qualifies, false);
  // The 🥊 is normally seeded from the workbook's cached unarmed dice, which
  // this character no longer has -- so it is ticked here as a player would.
  c.setItem('equipment.weapons', 0, 'useUnarmedDice', true);
  check('the weapon reads them', c.data.equipment.weapons[0].diceResolved, '2d10');
  check('and a formula can too', c.scope().unarmed.dice, '2d10');

  // ...while the Martial Spheres tab stays off, because a bare holder for the
  // unarmed block is not a martial side.
  check('the martial tab is not lit by it', c.systemTabsInUse().martial, false);
}

console.log('customized weapons -- parallel talent tracks with one of them live');
{
  // The armiger's own numbers, as a pack states them and nowhere else: three
  // weapons, a fourth at 11th and a fifth at 19th; one talent per weapon,
  // another at 3rd and every four levels after.
  const ARMIGER = {
    name: 'Customized weapon',
    unit: 'weapon',
    sets: { start: 3, gainsAt: '11, 19' },
    talents: { start: 1, gainsAt: '3, +4' },
  };

  // The whole class table, column for column, out of two counting rules.
  const table = [[1, 3, 1], [2, 3, 1], [3, 3, 2], [4, 3, 2], [5, 3, 2], [6, 3, 2],
    [7, 3, 3], [8, 3, 3], [9, 3, 3], [10, 3, 3], [11, 4, 4], [12, 4, 4], [13, 4, 4],
    [14, 4, 4], [15, 4, 5], [16, 4, 5], [17, 4, 5], [18, 4, 5], [19, 5, 6], [20, 5, 6]];
  check('the armiger table, from its two rules',
    table.map(([l]) => [l, trackCount(ARMIGER.sets, l), trackCount(ARMIGER.talents, l)]), table);
  check('no levels in the class is no weapons at all', trackCount(ARMIGER.sets, 0), 0);
  check('a base sphere is written as the sphere, and reads as one',
    ['Brute Sphere', 'Guardian Sphere (Patrol)', '(Base)', 'Iai Slash'].map(isBasePick),
    [true, true, true, false]);

  const b = new Character(load('bryva'));
  const cust = () => b.data.training.combat.customizations[0];
  const combat = () => b.data.training.combat;
  const block = b.addCustomization('Armiger', ARMIGER);
  check('Bryva is an armiger 16: four weapons, five talents each',
    [block.classLevels, block.setCount, block.talentCount], [16, 4, 5]);
  check('so four sets of five rows are open',
    cust().sets.map((s) => s.talents.filter((r) => r.granted).length), [5, 5, 5, 5]);

  const fill = (i, weapon, rows) => {
    b.setItem('training.combat.customizations.0.sets', i, 'weapon', weapon);
    rows.forEach(([talent, sphere], ri) => {
      const list = 'training.combat.customizations.0.sets.' + i + '.talents';
      b.setItem(list, ri, 'talent', talent);
      b.setItem(list, ri, 'sphere', sphere);
    });
  };
  // The weapon her workbook actually wrote, in the block its Item Crafting tab
  // carried beside the calculator, and a martial one to switch to.
  fill(0, 'Handwraps 1', [['Veilweaving Sphere (Hands of the Crafter)', 'Veilweaving'],
    ['Bind Hands Chakra', 'Veilweaving'], ['Capacity Increase', 'Veilweaving'],
    ['Capacity Increase', 'Veilweaving'], ['Capacity Increase', 'Veilweaving']]);
  fill(1, 'Naginata', [['Brute Sphere', 'Brute'], ['Bear Hug', 'Brute'],
    ['Powerful Throw', 'Brute'], ['Vicious Strike', 'Brute'], ['Stolen Inches', 'Scoundrel']]);

  // One weapon at a time: the live tally follows the switch, and what she owns
  // in her own right never moves.
  const own = () => combat().tallyOwn.Brute || 0;
  const live = () => combat().tally.Brute || 0;
  check('handwraps drawn: only her own Brute talent is live', [live(), own()], [1, 1]);
  b.setCustomizationActive(0, 1);
  check('naginata drawn: its four join it', [live(), own()], [5, 1]);
  check('and the Scoundrel it grants is live without being hers',
    [combat().tally.Scoundrel || 0, combat().tallyOwn.Scoundrel || 0], [1, 0]);

  // A weapon may not learn a talent of a sphere it has no base in -- unless the
  // armiger possesses that sphere herself.
  const flags = (i) => cust().sets[i].talents.map((r) => !!r.needsBase);
  check('Brute talents sit under the Brute sphere the weapon bought',
    flags(1).slice(0, 4), [false, false, false, false]);
  check('the Scoundrel talent has a base nowhere, and says so', flags(1)[4], true);
  check('the handwraps bought Veilweaving, so their talents are fine',
    flags(0), [false, false, false, false, false]);
  b.setItem('training.combat.customizations.0.sets.1.talents', 4, 'sphere', 'Duelist');
  check('Duelist is hers from her tradition, so the weapon needs no base in it',
    flags(1)[4], false);
  b.setItem('training.combat.customizations.0.sets.1.talents', 4, 'sphere', 'Scoundrel');

  // Skill ranks read what she owns, never what she is holding: the Sleight of
  // Hand row asks for Scoundrel, the naginata is granting it, and the row still
  // reads unmet.
  const sleight = () => b.trainingSkillRanks.find((r) => r.skill === 'Sleight of Hand');
  check('a weapon-granted Scoundrel sphere pays no Sleight of Hand ranks',
    [sleight().state, sleight().talents, sleight().current], ['unmet', 0, 0]);

  // Unarmed damage is a constant, and does not fold up when the weapon does.
  const u = () => combat().unarmed;
  b.set('training.combat.unarmed.usesBrute', true);
  const drawn = [u().perSphere.Brute, u().effectiveTalents];
  check('the naginata’s Brute talents reach the unarmed die', drawn[0], 5);
  b.setCustomizationActive(0, 0);
  check('and sheathing it does not shrink that die',
    [u().perSphere.Brute, u().effectiveTalents], drawn);
  check('though the sphere table it also feeds does follow the switch', live(), 1);

  // A drawback on a weapon-granted sphere buys a talent; buying it off spends it.
  const rows = (i) => cust().sets[i].talents.filter((r) => r.granted).length;
  b.setItem('training.combat.customizations.0.sets', 1, 'drawback', 'Sphere-specific drawback');
  check('a drawback opens a sixth row on that weapon alone', [rows(1), rows(0)], [6, 5]);
  b.setItem('training.combat.customizations.0.sets', 1, 'boughtOff', true);
  check('buying it off spends the row again', rows(1), 5);
  b.setItem('training.combat.customizations.0.sets', 1, 'drawback', '');
  b.setItem('training.combat.customizations.0.sets', 1, 'boughtOff', false);

  // Rows are opened and folded shut, never emptied. The fourth weapon carries
  // something; the level then comes down under it.
  fill(3, 'Trident', [['Lancer Sphere', 'Lancer']]);
  b.setCustomizationActive(0, 3);
  b.set('identity.level', 10);
  check('at armiger 10 the fourth weapon is spare and every row on it shut',
    [cust().setCount, cust().talentCount, cust().sets.length, cust().sets[3].spare],
    [3, 3, 4, true]);
  check('what was written on it is still there, greyed',
    [cust().sets[3].weapon, cust().sets[3].talents[0].talent, cust().sets[3].talents[0].granted],
    ['Trident', 'Lancer Sphere', false]);
  check('the switch comes back to a weapon that exists', cust().active, 2);
  // Her own Brute talent was taken at 14th, so at 10th it is not hers yet: a
  // tally counts only what the character has at the level she is.
  check('and a spare weapon is live for nothing, nor is a talent from 14th',
    [combat().tally.Brute || 0, combat().tally.Lancer || 0], [0, 3]);
  b.set('identity.level', 16);
  check('back at 16 the fourth weapon and the fifth rows return',
    [cust().setCount, cust().talentCount, cust().sets[3].spare], [4, 5, false]);
  check('with the naginata written as it was',
    cust().sets[1].talents.filter((r) => r.granted).map((r) => r.talent),
    ['Brute Sphere', 'Bear Hug', 'Powerful Throw', 'Vicious Strike', 'Stolen Inches']);

  // A weapon nobody ever named is not something to keep.
  b.setCustomizationRule(0, 'sets', 'start', 2);
  check('three weapons, and the empty third simply goes',
    [cust().setCount, cust().sets.length], [3, 4]);
  b.setCustomizationRule(0, 'sets', 'start', 3);

  // The spec is the character's own once it has landed, and stays editable.
  b.addCustomization('Armiger', ARMIGER);
  check('and a class grants its customizations once, however often it is added',
    combat().customizations.length, 1);
  b.removeCustomization(0);
  check('the whole track comes off again', combat().customizations.length, 0);
}

console.log('customized weapons -- what a track may learn');
{
  const ARMIGER = { sets: { start: 3, gainsAt: '11, 19' }, talents: { start: 1, gainsAt: '3, +4' } };
  const b = new Character(load('bryva'));
  const cust = () => b.data.training.combat.customizations[0];
  const block = b.addCustomization('Armiger', ARMIGER);

  // A customized weapon teaches its wielder to fight with it. A class whose
  // weapons teach magic says so, which is a fact about that class.
  check('a track learns martial spheres unless it says otherwise', block.spec.spheres, 'combat');
  check('and that is what its rows are offered', trackSpheres(block.spec), COMBAT_SPHERES);
  check('a spec naming a side that is not one lands on martial',
    normalizeTalentTracks({ spheres: 'wizardry' }).spheres, 'combat');
  check('the three sides, and what each is called',
    TRACK_SPHERE_SIDES.map((k) => trackSpheres({ spheres: k }).length),
    [COMBAT_SPHERES.length, MAGIC_SPHERES.length, COMBAT_SPHERES.length + MAGIC_SPHERES.length]);

  const list = 'training.combat.customizations.0.sets.0.talents';
  [['Brute Sphere', 'Brute'], ['Veilweaving Sphere (Hands of the Crafter)', 'Veilweaving']]
    .forEach(([talent, sphere], ri) => {
      b.setItem(list, ri, 'talent', talent);
      b.setItem(list, ri, 'sphere', sphere);
    });
  const flags = () => cust().sets[0].talents.slice(0, 2).map((r) => !!r.offList);
  check('a magical sphere on a martial track is flagged, and kept',
    [flags(), cust().sets[0].talents[1].sphere], [[false, true], 'Veilweaving']);
  check('but it is still counted where its sphere belongs, on the side it belongs to',
    b.data.training.magic.tally.Veilweaving, 1);

  b.setCustomizationRule(0, 'spheres', 'both');
  check('widened, both lists are on offer', trackSpheres(cust().spec).length,
    COMBAT_SPHERES.length + MAGIC_SPHERES.length);
  check('and nothing is off the list any more', flags(), [false, false]);
  b.setCustomizationRule(0, 'spheres', 'combat');
  check('narrowed again, the row is flagged again and still says what it said',
    [flags(), cust().sets[0].talents[1].talent],
    [[false, true], 'Veilweaving Sphere (Hands of the Crafter)']);
  b.setCustomizationRule(0, 'spheres', 'nonsense');
  check('a side that is not one changes nothing', cust().spec.spheres, 'combat');
}

console.log('movement speeds -- readable, and a place to send a bonus');
{
  const a = new Character(load('angou'));
  const at = (type) => a.data.identity.speeds.find((s) => s.type === type);
  const idx = (type) => a.data.identity.speeds.findIndex((s) => s.type === type);

  check('every rate publishes itself under its type', a.scope().speed,
    { land: 90, fly: 0, climb: 0, swim: 0 });
  check('and the names validate', a.scopeNames().filter((n) => n.startsWith('speed.')),
    ['speed.climb', 'speed.fly', 'speed.land', 'speed.swim']);
  check('a rate answers to the name it publishes', at('Land').handle, 'speed.land');
  check('"Fly (average)" is speed.fly — the manoeuvrability is a note, not the name',
    speedForwardKey({ type: 'Fly (average)' }), 'speed.fly');
  check('a rate with no type has no name, rather than a name meaning nothing',
    speedForwardKey({ type: '  ' }), null);

  // A rate may read the rates above it, which is how "equal to your land
  // speed" is written down instead of copied out.
  a.setItem('identity.speeds', idx('Fly'), 'bonus', 'speed.land / 2');
  check('a fly speed written as half the land speed', [at('Fly').bonusNum, at('Fly').final], [45, 45]);
  a.setItem('identity.speeds', idx('Land'), 'base', 60);
  check('and it follows when the land speed moves', at('Fly').final, 30);
  a.setItem('identity.speeds', idx('Land'), 'base', 90);
  // Downward it may not, and says so rather than reading one pass stale.
  a.setItem('identity.speeds', idx('Land'), 'bonus', 'speed.fly');
  check('a rate may not read the rates below it', at('Land').bonusError, 'Unknown value "speed.fly"');
  a.setItem('identity.speeds', idx('Land'), 'bonus', 0);

  // Destinations.
  const targets = () => a.forwardTargets().list.filter((t) => t.name.startsWith('speed'));
  check('every rate is a destination, plus the family',
    targets().map((t) => t.name),
    ['speed.land', 'speed.fly', 'speed.climb', 'speed.swim', 'speed']);
  check('and the family is the speeds she has, not the rows she keeps',
    targets().find((t) => t.name === 'speed').family, ['speed.land', 'speed.fly']);

  a.setItem('identity.speeds', idx('Fly'), 'bonus', 0);
  const note = (text) => {
    const at0 = a.data.notes.length;
    a.listAdd('notes', { title: 'Test', body: text });
    return () => a.listRemove('notes', at0);
  };

  let off = note('Boots of striding and springing: {speed.land += 10}');
  check('a bonus forwarded to one rate lands beside the typed one, not in it',
    [at('Land').base, at('Land').bonusNum, at('Land').forwarded, at('Land').final], [90, 0, 10, 100]);
  check('and the scope reads the total', a.scope().speed.land, 100);
  off();

  off = note('Longstrider: {speed += 10}');
  check('the family reaches the speeds she has and no others',
    a.data.identity.speeds.map((s) => s.final), [100, 0, 0, 0]);
  off();

  off = note('Wings: {speed.fly += 60}');
  check('naming a rate outright grants it — that is how a fly speed arrives',
    a.data.identity.speeds.map((s) => s.final), [90, 60, 0, 0]);
  off();

  off = note('Caltrops: {speed.land -= 20}');
  check('a penalty is the same road the other way', at('Land').final, 70);
  off();

  off = note('Fleet: {speed.land += floor(level / 4) * 5}');
  check('a forwarded bonus may be a rule rather than a number', at('Land').final, 90 + 25);
  check('and it says where it came from',
    (a.forwardedInto('speed.land')?.from || []).map((x) => [x.value, x.expr]),
    [[25, 'floor(level / 4) * 5']]);
  off();

  // The two together: a forwarded bonus that another rate is written to read.
  a.setItem('identity.speeds', idx('Fly'), 'bonus', 'speed.land / 2');
  off = note('Boots: {speed.land += 10}');
  check('a rate reading a rate that was forwarded to settles in one recompute',
    [at('Land').final, at('Fly').final], [100, 50]);
  off();
  a.setItem('identity.speeds', idx('Fly'), 'bonus', 0);

  // A condition still halves what arrives, because it arrives in the base.
  a.set('conditions.Entangled', 1);
  const csFly = a.conditionState.speeds[idx('Land')];
  check('entangled halves the rate a bonus was forwarded into',
    [csFly.final, csFly.adjusted], [90, 45]);
  a.set('conditions.Entangled', 0);
}

console.log('specialty skills');
{
  const c = new Character(load('angou'));
  const spec = c.data.specialtySkills;
  check('knowledge slot seeded', spec.knowledge, 'Kn. (local)|');
  check('free slot seeded', spec.free, 'Diplomacy|');
  const kn = c.data.skills.find((s) => s.name === 'Kn. (local)');
  check('specialty grants full ranks', kn.totalRanks, 20);
  check('flag set', kn.specialtyFlag, true);

  // moving the specialty moves the ranks
  c.set('specialtySkills.knowledge', 'Kn. (planes)|');
  const kn2 = c.data.skills.find((s) => s.name === 'Kn. (local)');
  const planes = c.data.skills.find((s) => s.name === 'Kn. (planes)');
  check('old skill loses the flag', kn2.specialtyFlag, false);
  check('new skill gains it', planes.specialtyFlag, true);
  check('new skill at full ranks', planes.totalRanks, 20);
  c.set('specialtySkills.knowledge', 'Kn. (local)|');
}

console.log('skill variants -- only Craft, Lore, Profession and Perform have one');
{
  for (const [name, kind] of [
    ['Artistry', 'text'], ['Craft', 'text'], ['Craft (Craftsman)', 'text'],
    ['Lore', 'text'], ['Profession', 'text'], ['Perform', 'perform'],
    ['Bluff', null], ['Kn. (arcana)', null], ['Acrobatics', null], ['', null],
    // Matched on a word boundary, so these are their own skills.
    ['Craftsmanship', null], ['Professional', null], ['Lorekeeper', null],
  ]) check(`${name || '(unnamed)'} slot`, skillVariantKind(name), kind);

  check('nine Perform categories', PERFORM_CATEGORIES.length, 9);
  check('each has examples', PERFORM_CATEGORIES.every(([c, ex]) => c && ex), true);

  // Players write the whole skill as often as they write only the variant.
  for (const [name, typed, want] of [
    ['Craft', 'Weapons and Armor', 'Weapons and Armor'],
    ['Craft', 'Craft (Weapons and Armor)', 'Weapons and Armor'],
    ['Craft', '(Weapons and Armor)', 'Weapons and Armor'],
    ['Craft', 'Craft: Weapons and Armor', 'Weapons and Armor'],
    ['Craft', '  Craft ( Weapons and Armor )  ', 'Weapons and Armor'],
    ['Craft (Craftsman)', 'Craft (Craftsman) (Carpentry)', 'Carpentry'],
    ['Lore', 'Lore (Mind Games & Gambling)', 'Mind Games & Gambling'],
    ['Artistry', 'Artistry (Sculpture)', 'Sculpture'],
    ['Craft', '', ''],
    ['Craft', null, ''],
    // Left alone: inner parentheses, and a word that merely starts the same.
    ['Craft', 'Bows (composite) and Arrows', 'Bows (composite) and Arrows'],
    ['Craft', 'Craftsmanship', 'Craftsmanship'],
    // A skill with no slot has no name to strip.
    ['Bluff', 'Craft (Weapons)', 'Craft (Weapons)'],
  ]) check(`clean ${JSON.stringify(typed)}`, cleanSkillVariant(name, typed), want);

  check('label composes', skillLabel('Craft', 'Weapons and Armor'), 'Craft (Weapons and Armor)');
  check('label without a variant', skillLabel('Bluff', ''), 'Bluff');

  // The sheets abbreviate a couple of the Perform categories.
  for (const [typed, want] of [
    ['String', 'String instruments'], ['wind', 'Wind instruments'],
    ['Sing', 'Sing'], ['Percussion', 'Percussion instruments'],
    // Too vague or not a category at all: left as written rather than guessed.
    ['S', null], ['instruments', null], ['Kazoo', null], ['', null], [null, null],
  ]) check(`performCategory ${JSON.stringify(typed)}`, performCategory(typed), want);

  const n = new Character(load('narockro'));
  check('an abbreviated Perform imports as the real category',
    n.data.skills.filter((s) => s.name === 'Perform' && s.spec).map((s) => s.spec),
    ['String instruments', 'Sing']);
  check('and the specialty pick follows it',
    n.data.specialtySkills.background, 'Perform|String instruments');

  // Cleaning happens on the write, and the specialty pick follows the rename.
  const c = new Character(load('bryva'));
  check('specialty starts on Craft (Weapons)', c.data.specialtySkills.background, 'Craft|Weapons');
  const i = c.data.skills.findIndex((s) => s.name === 'Craft' && s.spec === 'Weapons');
  c.setItem('skills', i, 'spec', 'Craft (Weapons and Armor)');
  check('typed-in skill name is cleaned off', c.data.skills[i].spec, 'Weapons and Armor');
  check('specialty pick follows the rename', c.data.specialtySkills.background, 'Craft|Weapons and Armor');
  check('and keeps its full ranks', c.data.skills[i].totalRanks, 16);
  check('flag still set', c.data.skills[i].specialtyFlag, true);

  c.setItem('skills', i, 'spec', '');
  check('clearing stores null', c.data.skills[i].spec, null);
  check('pick follows that too', c.data.specialtySkills.background, 'Craft|');
}

console.log('templates -- features, sub-abilities and their tables');
{
  const b = new Character(load('bryva'));
  const tp = b.data.templates[0];
  check('template extracted', !!tp, true);
  check('link kept', tp.link.startsWith('https://docs.google.com/document/'), true);
  check('approval link kept', tp.approvalLink.startsWith('https://discord.com/'), true);
  check('named after the tab it came from', [tp.tab, tp.name],
    ['Copy of Template', 'Copy of Template']);
  // The grid is read once and retired, like the other modelled tabs.
  check('raw grid retired', (b.data.sheetTabs || []).some((t) => /Template/.test(t.name)), false);

  const names = tp.features.map((f) => f.name);
  check('groups, in sheet order', names, ['Culinary Stamina', 'Omni-Cooking',
    'Burning Calories!', 'Exceptional Chef', 'Temporal Cookbook', 'Temporal Haze']);
  const cs = tp.features[0];
  check('typed Ex', cs.type, 'Ex');
  check('has description', cs.text.length > 20, true);

  // "Omni-Cooking: X" is how the sheet writes a sub-ability of Omni-Cooking.
  const omni = tp.features[1];
  check('sub-abilities gathered under their parent', omni.children.map((c) => c.name), [
    'Omni-Cooking: Precise Preparation',
    'Omni-Cooking: Ingredient Ranks',
    'Omni-Cooking: Nose-To-Tail',
  ]);
  check('a sub-ability carries its own type', omni.children[0].type, 'Ex');
  check('and its own text', omni.children[0].text.length > 20, true);
  check('groups do not nest further', omni.children.every((c) => c.children === undefined), true);

  // The second column of features is read the same way as the first, including
  // its Type: markers -- which the old block scan never looked at.
  check('right-hand column typed too', [tp.features[4].type, tp.features[5].type], ['Su', 'Su']);

  // Tables: the old scan turned each into a feature named after its first
  // header and threw the other columns away.
  const ranks = omni.children[1].tables[0];
  check('ingredient ranks table found', ranks.columns,
    ['Rank', 'Description', 'Minimum Effective Spell DC']);
  check('every row kept', ranks.rows.length, 7);
  check('and every column of them', ranks.rows[1].cells,
    ['E', 'Standard, run-of-the-mill.', 15]);
  const ingredients = omni.children[2].tables[0];
  check('nose-to-tail table found', ingredients.columns,
    ['Type', 'Ingredient 1', 'Ingredient 2', 'Additional Information']);
  check('with its eleven creature types', ingredients.rows.length, 11);
  // A table's columns are the ones the block uses, not the ones between them:
  // the school table spans L, N, Q and T because of the sheet's merged cells.
  const schools = tp.features[5].tables[0];
  check('school table spans its four real columns', schools.columns,
    ['School', 'Discipline', 'Sphere', 'Monster Abilities/Class Features']);
  check('school table rows', schools.rows.length, 20);

  // Nothing on Bryva's tab is left over, so she gets no Temporary group.
  check('no temporary group needed', tp.features.some((f) => f.temporary), false);

  b.setItem('templates.0.features', 0, 'name', 'Renamed Feature');
  check('feature editable', b.data.templates[0].features[0].name, 'Renamed Feature');
  b.setItem('templates.0.features.1.children', 0, 'type', 'Su');
  check('sub-ability editable', b.data.templates[0].features[1].children[0].type, 'Su');
  b.setItem(`templates.0.features.1.children.1.tables.0.rows`, 0, 'cells.1', 'Inedible.');
  check('table cell editable',
    b.data.templates[0].features[1].children[1].tables[0].rows[0].cells[1], 'Inedible.');

  // Everything above survives an export and a re-import: the workbook's grid
  // is retired on the way in, so the structured block is the only copy.
  const back = new Character(b.toJSON());
  const bt = back.data.templates[0];
  check('round trips through export', [
    bt.features.map((f) => f.name),
    bt.features[1].children.map((f) => f.name),
    bt.features[1].children[1].tables[0].columns,
    bt.features[1].children[1].tables[0].rows[0].cells[1],
  ], [
    ['Renamed Feature', 'Omni-Cooking', 'Burning Calories!', 'Exceptional Chef',
      'Temporal Cookbook', 'Temporal Haze'],
    ['Omni-Cooking: Precise Preparation', 'Omni-Cooking: Ingredient Ranks',
      'Omni-Cooking: Nose-To-Tail'],
    ['Rank', 'Description', 'Minimum Effective Spell DC'],
    'Inedible.',
  ]);
  // Re-importing does not re-run the sheet's "<parent>: <name>" grouping, so a
  // sub-ability the player promoted to a group of its own stays one.
  back.moveTemplateChild(0, 1, 2, 1, 2);
  const promoted = new Character(back.toJSON());
  promoted.data.templates[0].features.push(
    promoted.data.templates[0].features[1].children.pop(),
  );
  const settled = new Character(promoted.toJSON());
  check('a promoted sub-ability stays a group',
    settled.data.templates[0].features.map((f) => f.name).at(-1), 'Omni-Cooking: Nose-To-Tail');
}

console.log('templates -- an untouched template tab imports as nothing');
{
  // Four of the five sheets carry the blank template: two link labels and six
  // empty "Type:" slots. None of that is the character's, so none of it
  // arrives -- and the tab stays off until the ⚙ manager asks for it.
  for (const id of IDS.filter((x) => x !== 'bryva')) {
    const c = new Character(load(id));
    check(`${id} imports no template`, c.data.templates, []);
    check(`${id} keeps no raw Template grid`,
      (c.data.sheetTabs || []).some((t) => /Template/.test(t.name)), false);
  }
}

console.log('templates -- what cannot be placed is kept, not dropped');
{
  // A template laid out in a shape the scan does not understand: no "Type:"
  // markers at all, so there is nothing to hang the content off.
  const raw = load('bryva');
  raw.extraTabs['Copy of Template'] = {
    hidden: false,
    rows: [
      { r: 2, cells: [null, 'Template Link', 'https://example.invalid/doc'] },
      { r: 5, cells: [null, 'Grudge Table', 'Rank', 'Effect'] },
      { r: 6, cells: [null, null, 'I', 'A stern look'] },
    ],
  };
  const c = new Character(raw);
  const tp = c.data.templates[0];
  check('a template is still made', !!tp, true);
  check('the link is still read', tp.link, 'https://example.invalid/doc');
  check('one group, marked temporary', [tp.features.length, tp.features[0].temporary], [1, true]);
  check('and it is called Temporary', tp.features[0].name, 'Temporary');
  const t = tp.features[0].tables[0];
  check('every stray cell survives', t.rows.map((r) => r.cells),
    [['Grudge Table', 'Rank', 'Effect'], [null, 'I', 'A stern look']]);
  check('a temporary group is an ordinary group otherwise',
    [Array.isArray(tp.features[0].children), typeof tp.features[0].text], [true, 'string']);
  // Once its contents have been re-homed it is deleted like any other group,
  // and nothing brings it back: the grid it came from is gone.
  c.listRemove('templates.0.features', 0);
  const again = new Character(c.toJSON());
  check('deleting it sticks', again.data.templates[0].features.length, 0);

  // A table with no feature above it cannot be attached to one, so it is kept
  // the same way rather than being invented a home.
  const raw2 = load('bryva');
  raw2.extraTabs['Copy of Template'] = {
    hidden: false,
    rows: [
      { r: 5, cells: [null, 'Rank', null, null, null, 'DC'] },
      { r: 6, cells: [null, 'F', null, null, null, 1] },
      { r: 8, cells: [null, 'Real Feature', null, null, 'Type:', 'Su'] },
      { r: 9, cells: [null, 'It does a thing.'] },
    ],
  };
  const c2 = new Character(raw2);
  const f2 = c2.data.templates[0].features;
  check('the feature is read', [f2[0].name, f2[0].type, f2[0].text],
    ['Real Feature', 'Su', 'It does a thing.']);
  check('the orphan table lands in Temporary', f2[1].temporary, true);
  check('with its cells', f2[1].tables[0].rows.map((r) => r.cells),
    [['Rank', 'DC'], ['F', 1]]);
}

console.log('templates -- a sheet carrying both template tabs keeps both');
{
  const raw = load('bryva');
  raw.extraTabs.Template = {
    hidden: false,
    rows: [
      { r: 5, cells: [null, 'Second Template Ability', null, null, 'Type:', 'Sp'] },
      { r: 6, cells: [null, 'It also does a thing.'] },
    ],
  };
  const c = new Character(raw);
  check('both tabs import', c.data.templates.map((t) => t.tab), ['Template', 'Copy of Template']);
  check('and neither grid is left behind',
    (c.data.sheetTabs || []).some((t) => /Template/.test(t.name)), false);
  check('the second one is read the same way',
    [c.data.templates[0].features[0].name, c.data.templates[0].features[0].type],
    ['Second Template Ability', 'Sp']);
}

console.log('templates -- groups and sub-abilities reorder');
{
  const c = new Character(load('bryva'));
  const names = () => c.data.templates[0].features.map((f) => f.name);
  const kids = (i) => c.data.templates[0].features[i].children.map((x) => x.name);

  // A group moves among the groups. `to` counts positions before the move,
  // which is what a drop between two cards means.
  c.moveTemplateGroup(0, 5, 0);
  check('group dragged to the front', names()[0], 'Temporal Haze');
  c.moveTemplateGroup(0, 0, 6);
  check('and back to the end', names()[5], 'Temporal Haze');

  // A sub-ability reorders within its group...
  const omni = names().indexOf('Omni-Cooking');
  c.moveTemplateChild(0, omni, 2, omni, 0);
  check('sub-ability moved to the top of its group', kids(omni)[0], 'Omni-Cooking: Nose-To-Tail');
  check('without leaving the group', c.data.templates[0].features[omni].children.length, 3);

  // ...and moves to another group, where it is still a sub-ability.
  c.moveTemplateChild(0, omni, 0, 0, 0);
  check('moved out of its group', kids(omni).length, 2);
  check('and into the other one', kids(0), ['Omni-Cooking: Nose-To-Tail']);
  check('the group it left is untouched otherwise', names()[omni], 'Omni-Cooking');

  // There is no move that puts a sub-ability above the feature it hangs off:
  // the destination is a group and a position inside it, and a group index
  // that does not exist is refused rather than promoting it.
  c.moveTemplateChild(0, 0, 0, 99, 0);
  check('a group that does not exist is refused', kids(0).length, 1);
  check('nothing was promoted to a group', names().includes('Omni-Cooking: Nose-To-Tail'), false);

  // ↑ / ↓ do the same moves without a mouse, spilling into the next group at
  // either end rather than stopping dead.
  const d = new Character(load('bryva'));
  const dkids = (i) => d.data.templates[0].features[i].children.map((x) => x.name);
  d.nudgeTemplateChild(0, 1, 0, -1);
  check('↑ from the top lands in the group above', dkids(0), ['Omni-Cooking: Precise Preparation']);
  check('at the end of it', d.data.templates[0].features[0].children.length, 1);
  d.nudgeTemplateChild(0, 0, 0, 1);
  check('↓ from the bottom lands first in the group below', dkids(1)[0],
    'Omni-Cooking: Precise Preparation');
  d.nudgeTemplateChild(0, 0, 0, -1);
  check('↑ out of the first group does nothing', dkids(0), []);
}

console.log('templates -- tables are editable in both directions');
{
  const c = new Character(load('bryva'));
  const path = 'templates.0.features.1.children.1.tables.0';
  const table = () => c.data.templates[0].features[1].children[1].tables[0];

  c.addTemplateTableColumn(path, 'Notes');
  check('column added', table().columns.length, 4);
  check('every row grew with it', table().rows.every((r) => r.cells.length === 4), true);
  c.removeTemplateTableColumn(path, 1);
  check('column removed', table().columns, ['Rank', 'Minimum Effective Spell DC', 'Notes']);
  check('and the cell under it in every row', table().rows[0].cells.length, 3);
  check('the right cells went', table().rows[0].cells[0], 'F');

  // Rows are an ordinary list, so they add, move and delete like every other.
  c.listAdd(`${path}.rows`, { cells: [null, null, null] });
  check('row added', table().rows.length, 8);
  c.listMove(`${path}.rows`, 7, -1);
  check('row moved', table().rows[6].cells[0], null);
  c.listRemove(`${path}.rows`, 6);
  check('row removed', table().rows.length, 7);

  // Where a table is drawn is not always what it means: the spell-school table
  // is written beside Temporal Haze and belongs to Omni-Cooking.
  const haze = 'templates.0.features.5';
  const omni = 'templates.0.features.1';
  c.moveTemplateTable(haze, 0, omni);
  check('table moved to the ability it belongs to',
    [c.data.templates[0].features[5].tables.length,
      c.data.templates[0].features[1].tables[0].columns[0]], [0, 'School']);
  c.moveTemplateTable(omni, 0, `${omni}.children.1`);
  check('and on to a sub-ability',
    c.data.templates[0].features[1].children[1].tables.map((t) => t.columns[0]),
    ['Rank', 'School']);
  c.moveTemplateTable(omni, 0, omni);
  check('moving a table to where it already is does nothing',
    c.data.templates[0].features[1].tables.length, 0);

  // A feature can be given a table it never had, and a template can be
  // started from nothing on a character that never imported one.
  const fresh = new Character(load('angou'));
  fresh.listAdd('templates', { tab: null, name: 'Half-Dragon', link: null, approvalLink: null, features: [] });
  fresh.listAdd('templates.0.features', { name: 'Breath Weapon', type: 'Su', text: '', tables: [], children: [] });
  fresh.listAdd('templates.0.features.0.tables', { caption: '', columns: ['Level', 'Dice'], rows: [] });
  fresh.listAdd('templates.0.features.0.children', { name: 'Breath Weapon: Recharge', type: 'Su', text: '', tables: [] });
  check('a template can be built from nothing',
    [fresh.data.templates[0].features[0].name,
      fresh.data.templates[0].features[0].tables[0].columns,
      fresh.data.templates[0].features[0].children[0].name],
    ['Breath Weapon', ['Level', 'Dice'], 'Breath Weapon: Recharge']);
}

console.log('templates -- table cells merge by what is written in them');
{
  // The spans are worked out from the grid every time it is drawn; nothing
  // about a merge is stored beside the cells.
  const shape = (g) => mergeLayout(g).map((row) => row
    .map((s) => (s ? `${s.colspan}x${s.rowspan}` : '.')).join(' '));

  check('a plain grid merges nothing', shape([['A', 'B'], ['C', 'D']]),
    ['1x1 1x1', '1x1 1x1']);
  check('----- joins the cell on its left', shape([['A', '-----'], ['C', 'D']]),
    ['2x1 .', '1x1 1x1']);
  check('and keeps going', shape([['A', '-----', '-----']]), ['3x1 . .']);
  check('||||| joins the cell above', shape([['A', 'B'], ['|||||', 'D']]),
    ['1x2 1x1', '. 1x1']);
  check('a block merges both ways', shape([['A', '-----'], ['|||||', '|||||']]),
    ['2x2 .', '. .']);
  check('and either marker fills its corner', shape([['A', '-----'], ['|||||', '-----']]),
    ['2x2 .', '. .']);

  // Five is what the eye reads, but the count is not the point; three is the
  // floor so that the single "-" the sheets use for "none" stays content.
  check('the sheets\' own "-" is not a merge', shape([['A', '-'], ['B', '--']]),
    ['1x1 1x1', '1x1 1x1']);
  check('three or more is', shape([['A', '---'], ['B', '|||']]), ['2x1 .', '1x1 1x1']);

  // A marker with nothing to merge into is a cell holding dashes.
  check('a marker in the first column is content', shape([['-----', 'B']]), ['1x1 1x1']);
  check('a marker in the first row is content', shape([['|||||', 'B']]), ['1x1 1x1']);

  // A merge only grows while it stays rectangular -- an L-shaped run of
  // markers takes what it can and the rest shows as the text it is, which is
  // how a mistyped merge announces itself.
  check('an L-shape does not swallow its neighbour',
    shape([['A', '-----'], ['|||||', 'X']]), ['2x1 .', '1x1 1x1']);
  check('a merge cannot steal a claimed cell',
    shape([['A', 'B'], ['-----', '|||||']]), ['1x1 1x2', '1x1 .']);

  // The real one: Bryva's spell-school table, whose first column pairs a
  // school with the ingredients it yields.
  const c = new Character(load('bryva'));
  const school = c.data.templates[0].features[5].tables[0];
  const rows = school.rows.map((r) => [...r.cells]);
  check('imports unmerged', mergeLayout(rows)[1].every((s) => s && s.colspan === 1), true);
  // Merging the three empty cells beside "Grains, Plants" into it.
  rows[1] = [rows[1][0], '-----', '-----', '-----'];
  check('and merges once asked', shape(rows)[1], '4x1 . . .');
}

console.log('templates -- prose and tables carry inline formulas');
{
  const c = new Character(load('bryva'));
  c.setItem('templates.0.features', 0, 'text', 'Pool of {culinary.max = 2 + level}.');
  c.setItem('templates.0.features.1.children', 0, 'text', 'Bonus {omni.bonus = int.mod + 1}.');
  c.setItem('templates.0.features.1.children.1.tables.0.rows', 0, 'cells.2',
    'DC {ranks.floor = 10 + level}');
  const scope = c.scope();
  check('a feature defines a name', scope.culinary.max, 2 + c.data.identity.level);
  check('so does a sub-ability', scope.omni.bonus, scope.int.mod + 1);
  check('and so does a table cell', scope.ranks.floor, 10 + c.data.identity.level);
  const audited = c.audit().map((r) => r.formula);
  check('all three are audited', [
    audited.includes('2 + level'),
    audited.includes('int.mod + 1'),
    audited.includes('10 + level'),
  ], [true, true, true]);
}

console.log('mythic base abilities -- initiative, the death threshold, surge and power by tier');
{
  const c = new Character(blankDocument({ name: 'Hero', level: 20 }));
  const con = () => c.data.abilities.con.workingScore ?? c.data.abilities.con.tempScore;
  const init = () => c.breakdown('initiative').parts.find((p) => /Amazing Initiative/.test(p.label))?.value ?? null;
  c.set('mythic.tierOverride', 0);
  check('no tier: death at negative Con, no initiative part',
    [c.hpState.deathAt, init(), c.scope().mythic.surge, c.scope().mythic.power], [-con(), null, 0, 0]);
  c.set('mythic.tierOverride', 1);
  check('tier 1: Hard to Kill doubles the threshold, surge d6, 5 uses, still no initiative bonus',
    [c.hpState.deathAt, c.scope().hp.death, init(), c.scope().mythic.surge, c.scope().mythic.power], [-2 * con(), -2 * con(), null, 6, 5]);
  c.set('mythic.tierOverride', 2);
  check('tier 2: Amazing Initiative adds the tier', [init(), c.data.hp.initiative - (Number(c.scope().dex.tempMod) || 0)], [2, 2]);
  c.set('mythic.tierOverride', 7);
  check('tier 7: surge d10, 17 uses, +7 initiative', [c.scope().mythic.surge, c.scope().mythic.power, init()], [10, 17, 7]);
  c.set('hp.deathBonus', 5);
  check('the threshold bonus still adds on top', c.hpState.deathAt, -(2 * con() + 5));
  c.set('mythic.tierOverride', null);
  check('tier 10 by level: surge d12, 23 uses', [c.data.identity.mythicTier, c.scope().mythic.surge, c.scope().mythic.power], [10, 12, 23]);

  // Mythic Paragon: effects read the tier 2 higher; what is reached does not move.
  c.set('mythic.tierOverride', 5);
  c.set('mythic.paragon', true);
  check('paragon: formulas, initiative, power and surge read tier 7', [c.scope().mythic.tier, c.scope().mythic.baseTier, init(), c.scope().mythic.power, c.scope().mythic.surge], [7, 5, 7, 17, 10]);
  check('the tier reached stays 5', c.data.identity.mythicTier, 5);
  check('the Mythic Power tracker follows', c.trackers.find((t) => t.id === 'mythic_power')?.max, 17);
  c.set('mythic.paragon', false);
  check('off again', [c.scope().mythic.tier, init(), c.scope().mythic.power], [5, 5, 13]);
  check('and saved as a flag', new Character(c.toJSON()).data.mythic.paragon, false);
}

console.log('flowing power -- the increase, its damage, the free rounds and the day');
{
  const c = new Character(blankDocument({ name: 'Flow', level: 15 }));
  c.set('mythic.tierOverride', 5);
  // The scores with the buffs in: what the sheet shows in red.
  const str = () => c.conditionState.scores.str;
  const base = str();
  const left = () => { const t = c.trackers.find((x) => x.id === 'mythic_power'); return t.max - t.current; };
  c.set('mythic.flowing.increase', 3);
  check('without the tradition ability nothing happens', [str(), c.conditionState.buffsOn], [base, 0]);
  c.set('mythic.flowingPower', true);
  check('+3 to every score, counted as a buff', [str(), c.conditionState.scores.cha - c.data.abilities.cha.workingScore, c.conditionState.buffsOn], [base + 3, 3, 1]);
  c.set('mythic.flowing.increase', 9);
  check('capped at the tier', str(), base + 5);
  c.set('mythic.paragon', true);
  check('Paragon raises the cap', str(), base + 7);
  c.set('mythic.paragon', false);
  c.set('mythic.flowing.increase', 3);
  const max = c.hpMax;
  const cur = c.hpState.current;
  const r = c.flowingRound();
  check('a round costs the square of the increase, off real hit points and the maximum', [r.taken, c.hpState.current, c.hpMax, c.data.hp.strain], [9, cur - 9, max - 9, 9]);
  c.heal(50);
  check('healing cannot buy the strain back', c.hpState.current, max - 9);
  const uses = left();
  const fr = c.flowingFree();
  check('one use of mythic power buys half the tier in free rounds', [fr.rounds, left(), c.data.mythic.flowing.freeLeft], [2, uses - 1, 2]);
  const r2 = c.flowingRound();
  check('a free round costs nothing', [r2.free, r2.taken, c.hpMax, c.data.mythic.flowing.freeLeft], [true, 0, max - 9, 1]);
  check('a spent pool buys nothing', (() => { for (let i = left(); i > 0; i--) c.stepTracker('mythic_power', 1); return c.flowingFree().spent; })(), false);
  c.rest('day');
  check('a new day heals the strain and ends the effect', [c.hpMax, c.hpState.current, c.data.hp.strain, c.data.mythic.flowing.increase, c.data.mythic.flowing.freeLeft], [max, max, 0, 0, 0]);
}

console.log('mythic paths -- a second path, kept with the character');
{
  const c = new Character(blankDocument({ name: 'Dual', level: 20 }));
  check('no extra paths to start', c.data.mythic.paths, []);
  c.set('mythic.path', 'Champion');
  c.listAdd('mythic.paths', { path: 'Trickster', basePathAbility: 'Trickster Attack', grantedBy: 'Dual Path' });
  const back = new Character(c.toJSON());
  check('the path, its base ability and its source are saved',
    back.data.mythic.paths, [{ path: 'Trickster', basePathAbility: 'Trickster Attack', grantedBy: 'Dual Path' }]);
  check('bonus hit points per tier still follow the first path', back.data.mythic.path, 'Champion');
  check('a malformed entry is dropped on load', new Character({ ...c.toJSON(), mythic: { ...c.toJSON().mythic, paths: ['x', null, { path: 'Marshal' }] } }).data.mythic.paths,
    [{ path: 'Marshal', basePathAbility: '', grantedBy: '' }]);
}

console.log('training values reach the formula scope');
{
  const c = new Character(load('angou'));
  const scope = c.scope();
  check('caster.level', scope.caster.level, 20);
  check('caster.sp', scope.caster.sp, 80);
  check('practitioner.dc', scope.practitioner.dc, 36);
  check('unarmed.talents', scope.unarmed.talents, 19);
  const t = c.addTracker({ name: 'SP Pool', maxFormula: 'caster.sp' });
  check('tracker can read SP', t.max, 80);
}

console.log('gestalt classes drive save bases');
{
  // Import fidelity already asserts totals; here, the bases themselves.
  const c = new Character(load('angou'));
  check('angou fort base (20 good levels)', c.data.saves.fortitude.base, 12);
  check('angou ref base', c.data.saves.reflex.base, 12);
  check('angou will base', c.data.saves.will.base, 12);
  check('gestalt hp/level (best d10)', c.data.gestalt.hpPerLevel, 10);
  check('gestalt ranks/level', c.data.gestalt.ranksPerLevel, 4);

  // All-poor sanity: a lone poor-save class at 20 gives floor(20/3) = 6.
  const solo = new Character(load('angou'));
  solo.data.classes = [{ name: 'Test', hd: 8, goodFort: false, goodRef: false, goodWill: false, skillRanks: 2 }];
  solo.recompute();
  check('poor save at 20', solo.data.saves.fortitude.base, 6);
  solo.data.classes[0].goodFort = true;
  solo.recompute();
  check('good save at 20', solo.data.saves.fortitude.base, 12);

  // Class levels override.
  const b = new Character(load('bryva'));
  const armiger = b.data.classes.findIndex((x) => /Armiger/.test(x.name || ''));
  if (armiger >= 0) {
    b.setItem('classes', armiger, 'levelsOverride', 4);
    check('override caps counted levels', b.data.classes[armiger].gestaltLevels, 4);
    b.setItem('classes', armiger, 'levelsOverride', null);
  }
}

console.log('skill point budget');
{
  const c = new Character(load('angou'));
  const b = c.data.skillBudget;
  check('per level = ranks + int + bonus', b.perLevel, 8);
  check('available at 20', b.available, 160);
  check('assigned (bought only)', b.assigned, 140);
  check('remaining', b.remaining, 20);
  check('status warns on unspent', b.status, 'warning');

  // Over-assign -> error.
  const s0 = c.data.skills.findIndex((s) => (s.rankSources?.bought || 0) === 0);
  c.setItem('skills', s0, 'rankSources.bought', 25);
  check('over-assigning flags an error', c.data.skillBudget.status,
    c.data.skillBudget.assigned > c.data.skillBudget.available ? 'error' : c.data.skillBudget.status);
  c.setItem('skills', s0, 'rankSources.bought', 0);

  // Pseudo-rows no longer imported as skills.
  check('no budget pseudo-skills', c.data.skills.some((s) => /Bonus Skill|Int Bonus|Total Skill|Other Trackables|Name, Info/.test(s.name)), false);
}

console.log('formula-valued skill ranks');
{
  const c = new Character(load('nico'));
  const i = c.data.skills.findIndex((s) => s.name === 'Appraise');
  c.setItem('skills', i, 'rankSources.bought', 'level');
  check('"level" resolves', c.data.skills[i].boughtResolved, 15);
  c.setItem('skills', i, 'rankSources.bought', 'floor(level - 2)');
  check('floor(level-2) resolves', c.data.skills[i].boughtResolved, 13);
  check('counts against the budget', c.data.skillBudget.assigned >= 13, true);
  c.setItem('skills', i, 'rankSources.bought', 'wat + 1');
  check('bad formula reports', typeof c.data.skills[i].boughtError, 'string');
  check('and appears in the audit', c.audit().some((a) => a.source === 'skill' && a.status === 'error'), true);
  c.setItem('skills', i, 'rankSources.bought', 0);
}

console.log('trait slots');
{
  const c = new Character(load('angou'));
  const t = c.data.traitSlots;
  check('trait 1 category', t.trait1.category, 'Faith');
  check('trait 3 category', t.trait3.category, 'Combat');
  // "Name (effect)" is how every sheet wrote a trait; the name gets its own field.
  check('trait 3 splits into a name and an effect', [t.trait3.name, t.trait3.text],
    ['Talented Knuckle', '+2 effective Talents for purposes of Unarmed Combatant']);
  check('drawback 1 filled', t.drawback1.name, 'Umbral Unmasking');
  check('and keeps the whole effect, brackets and all',
    /^Has a monstrous Oni-like shadow\..*invisibility\)\.$/s.test(t.drawback1.text), true);
  check('major drawback', t.majorDrawback.name, 'Blatant');
  check('a drawback has no category to show', t.drawback1.category, null);
  c.set('traitSlots.trait5.text', 'New trait');
  check('slots editable', c.data.traitSlots.trait5.text, 'New trait');
  c.set('traitSlots.trait5.name', 'Fate’s Favored');
  check('and the name is a field of its own', c.data.traitSlots.trait5.name, 'Fate’s Favored');
  c.data.traitCategories.push('Akashic');
  check('custom categories stored', c.data.traitCategories.includes('Akashic'), true);

  // The other place a name hid: the drawback rows whose "category" cell was
  // never a category, and was never shown.
  const n = new Character(load('narockro'));
  check('a drawback name taken out of the category cell', n.data.traitSlots.drawback1.name, 'Pride');
  check('with its effect left where it was',
    /^When someone threatens/.test(n.data.traitSlots.drawback1.text), true);
  check('a name that is only bracketed keeps its brackets',
    n.data.traitSlots.majorDrawback.name, 'Spell Vulnerability (Divination)');
  const nb = new Character(JSON.parse(JSON.stringify(n.toJSON())));
  check('and the split does not run twice', nb.data.traitSlots.drawback1, n.data.traitSlots.drawback1);
}

console.log('granted feats -- each row names what handed it over');
{
  const c = new Character(load('narockro'));
  const g = c.data.grantedFeats;
  check('drawback feat lifted out of the trait slot', g.drawback.name, 'Lingering Performance');
  check('with the description it came with', /bardic performance/.test(g.drawback.note), true);
  check('specialty feat is the row after the marker', g.specialty.name, 'Combat Tenacity');
  check('the "Specialty" label is not itself a feat',
    [g.drawback.name, g.specialty.name, ...g.others.map((o) => o.name)].includes('Specialty'), false);
  check('oaths carry their level as the source', g.others[0].source, 'Oath 2');
  check('oath feat', g.others[0].name, 'Muscular Reflexes (+5 AoOs)');
  check('the Drawback and Oaths columns are folded in',
    c.data.featGroups.some((x) => /^(drawbacks?|oaths?)$/i.test(x.name)), false);
  check('the picked-at-a-level groups are untouched',
    c.data.featGroups.map((x) => x.name), ['Level Up', 'Class', 'Other/Flex']);
  check('no second copy left in the trait slot', c.data.traitSlots.drawbackFeat, undefined);

  // The migration runs once; a saved document keeps what it already has.
  check('stable across a save/load',
    new Character(JSON.parse(JSON.stringify(c.toJSON()))).data.grantedFeats, g);

  // Bryva's import put the feat's name in the other of the two fields.
  check('name found whichever field the sheet filled',
    new Character(load('bryva')).data.grantedFeats.drawback.name, 'Apprentice Chef');
  // Angou's sheet never named a specialty feat, so the row waits to be filled.
  check('an unnamed specialty feat is simply empty',
    new Character(load('angou')).data.grantedFeats.specialty.name, '');
}

console.log('drawback feats header is not a drawback feat');
{
  const n = new Character(load('nico'));
  const bo = n.data.training.magic.tradition.boughtOff;
  check('nico bought-off list has no header', bo.includes('Drawback Feats'), false);
  check('nico bought-off entries (three rows of feats)', bo.length, 7);
  check('and stops before the bonus-talents block', bo.some((x) => /Casting Bonus|Sphere$/.test(x)), false);
  check('trailing bare number counts double', (await import('../app/js/rules.js')).drawbackWeight('Somatic Casting 2'), 2);
}

console.log('advanced magic training');
{
  // Saburo imports with AMT already on. His Wizard dip at 2nd is a
  // High-Caster level; at his other eight levels the better gestalt side is
  // a class AMT makes a Low-Caster.
  const s = new Character(load('saburo'));   // level 9
  const m = () => s.data.training.magic;
  check('saburo imports with AMT on', m().amt, true);
  check('the Wizard level and eight Low-Caster levels', m().globalCL, 1 + Math.floor(8 * 0.5));
  check('his sheet cached 4, half of nine, leaving the Wizard level out', m().sheet.totalCL, 4);
  check('every level counts for MSB', [m().msb, m().msd], [9, 20]);
  s.set('training.magic.mythicAmt', true);
  check('mythic AMT makes them Mid-Casters', m().globalCL, 1 + Math.floor(8 * 0.75));
  check('for caster level only', m().msb, 9);
  s.set('training.magic.mythicAmt', false);
  s.set('training.magic.amt', false);
  check('without AMT only the Wizard dip counts', [m().globalCL, m().msb], [1, 1]);
  s.set('training.magic.amt', true);
  check('restored', m().globalCL, 5);
}

console.log('mythic tier, HP, tradition and stat picks');
{
  const { tierAtLevel } = await import('../app/js/rules.js');
  check('tier table: 8→1', tierAtLevel(8), 1);
  check('tier table: 13→3', tierAtLevel(13), 3);
  check('tier table: 20→10', tierAtLevel(20), 10);

  const c = new Character(load('angou'));
  check('angou tier auto from level', c.data.identity.mythicTier, 10);
  check('no override needed', c.data.mythic.tierOverride, null);
  c.set('identity.level', 16);
  check('levelling down moves the tier', c.data.identity.mythicTier, 6);
  c.set('identity.level', 20);

  const s = new Character(load('saburo'));
  check('saburo computed tier is 1', s.data.mythic.computedTier, 1);
  check('matching his sheet, so no override', s.data.mythic.tierOverride, null);
  s.set('mythic.tierOverride', 2);
  check('a GM-granted override wins', s.data.identity.mythicTier, 2);
  s.set('mythic.tierOverride', null);
  check('cleared override falls back to auto', s.data.identity.mythicTier, 1);

  /*
   * Bonus HP per tier, which is part of the maximum rather than an addition
   * to it: the workbook counted the tiers when it worked the total out, so a
   * sheet that added them again on top was counting them twice -- which is
   * why every imported character carried a zero in this field.
   *
   * Angou is a Champion at tier 10, so the path is worth 50 of his 550.
   */
  const max0 = c.hpState.max;
  check('the path fills the field in', c.mythicHp, 50);
  check('and is already inside the maximum', max0, c.data.hp.base);
  c.set('mythic.bonusHpPerTier', 7);
  check('a typed figure overrides the path', c.hpState.max, max0 + 20);
  check('and reaches the formula scope', c.scope().hp.total, max0 + 20);
  c.rest('day');
  check('rest fills to the boosted maximum', c.hpState.current, max0 + 20);
  c.set('mythic.bonusHpPerTier', null);
  check('cleared, the path takes it back', c.hpState.max, max0);

  // Tradition extracted as slots, not junk ability rows.
  const tr = c.data.mythic.tradition;
  check('mandatory drawback', tr.drawback1, 'Radiant Power');
  check('quality', tr.quality, 'When All Seems Lost');
  check('boon 1 present', /Expertise/.test(tr.boon1 || ''), true);
  check('tradition rows out of the abilities list',
    (c.data.mythic.abilities || []).some((a) => /Radiant Power|When All Seems Lost/.test(a.name || '')), false);

  const st = new Character(load('saburo'));
  check('saburo old-layout tradition', st.data.mythic.tradition.drawback1, 'Relic-Bound (Katana)');
  check('saburo quality', st.data.mythic.tradition.quality, 'Flowing Power');

  // Even-tier stat picks.
  check('angou seeded five Wis picks', c.data.mythicStatPicks.filter((p) => p.ability === 'Wis').length, 5);
  const wis0 = c.data.abilities.wis.score;
  const str0 = c.data.abilities.str.score;
  c.setMythicPick(2, 'Str');
  check('reassigning tier 2 moves 2 points off Wis', c.data.abilities.wis.score, wis0 - 2);
  check('and onto Str', c.data.abilities.str.score, str0 + 2);
  c.setMythicPick(2, 'Wis');
  check('restored', c.data.abilities.wis.score, wis0);

  // Picks above the current tier do not count.
  c.set('identity.level', 14);            // tier 4 -> only tiers 2 and 4 active
  check('only two picks active at tier 4', c.data.statsBuild.wis.mythic, 4);
  c.set('identity.level', 20);
  check('all five back at tier 10', c.data.statsBuild.wis.mythic, 10);
}

console.log('typed save and AC bonuses -- the Stats tab breakdown');
{
  const c = new Character(load('narockro'));

  // Seeded from the workbook's own names, and adding up to what it said.
  const f = c.data.saves.fortitude;
  check('ABP resistance imported', f.bonuses.abpResistance, 3);
  check('the rest of the sheet total is kept, not lost', f.bonuses.sheet, 2);
  check('save still reproduces the source exactly', f.total, load('narockro').saves.fortitude.total);
  check('AC ABP deflection imported', c.data.defenses.acBonuses.abpDeflection, 2);
  check('AC ABP natural imported', c.data.defenses.acBonuses.abpNatural, 1);
  check('AC still reproduces the source exactly', c.data.defenses.ac, load('narockro').defenses.ac);

  // A bonus type reaches the defences it should, and only those.
  const ac0 = c.data.defenses.ac;
  const touch0 = c.data.defenses.touch;
  const ff0 = c.data.defenses.flatFooted;
  c.set('defenses.acBonuses.dodge', 2);
  check('dodge raises AC', c.data.defenses.ac, ac0 + 2);
  check('and touch', c.data.defenses.touch, touch0 + 2);
  check('but not flat-footed', c.data.defenses.flatFooted, ff0);
  c.set('defenses.acBonuses.dodge', 0);

  c.set('defenses.acBonuses.natural', 4);
  check('natural armour raises AC', c.data.defenses.ac, ac0 + 4);
  check('and flat-footed', c.data.defenses.flatFooted, ff0 + 4);
  check('but not touch', c.data.defenses.touch, touch0);
  c.set('defenses.acBonuses.natural', 0);

  const will0 = c.data.saves.will.total;
  c.set('saves.will.bonuses.morale', 3);
  check('a save bonus moves that save', c.data.saves.will.total, will0 + 3);
  check('and nothing else', c.data.saves.fortitude.total, load('narockro').saves.fortitude.total);
  c.set('saves.will.bonuses.morale', 0);

  // A cell may be the rule rather than a number: Force Redirection lets Str
  // stand in for Dex, up to 3 + half BAB.
  c.set('defenses.acBonuses.untyped', 'min(str.mod - dex.mod, 3 + floor(bab / 2))');
  const str = c.data.abilities.str.totalMod;
  const dex = c.data.abilities.dex.totalMod;
  const want = Math.min(str - dex, 3 + Math.floor(c.data.attack.bab / 2));
  check('the formula resolves', c.data.defenses.acBonusesResolved.untyped, want);
  check('and reaches AC', c.data.defenses.ac, ac0 + want);
  c.setBuild('str', 'untyped', 6);          // three more points of Str mod
  check('and follows its inputs', c.data.defenses.acBonusesResolved.untyped,
    Math.min(c.data.abilities.str.totalMod - dex, 3 + Math.floor(c.data.attack.bab / 2)));
  c.setBuild('str', 'untyped', 0);

  c.set('defenses.acBonuses.untyped', 'nonsense_name');
  check('a bad formula is reported', /Unknown value/.test(c.data.defenses.acBonusErrors.untyped), true);
  check('and contributes nothing rather than breaking AC', c.data.defenses.ac, ac0);
  c.set('defenses.acBonuses.untyped', 0);
  check('cleared', c.data.defenses.ac, ac0);

  // Edited blocks survive a save/load, and are not counted twice on the way.
  c.set('saves.reflex.bonuses.luck', 2);
  const round = new Character(JSON.parse(JSON.stringify(c.toJSON())));
  check('round trips', round.data.saves.reflex.total, c.data.saves.reflex.total);
  check('with the bonus still itemised', round.data.saves.reflex.bonuses.luck, 2);
}

console.log('the mythic ladder -- ten tiers, a feat on the odd ones and an increase on the even');
{
  check('grants alternate', MYTHIC_TIERS.map(mythicTierGrant),
    ['Feat 1', 'RP Power 1', 'Feat 2', 'RP Power 2', 'Feat 3',
      'RP Power 3', 'Feat 4', 'RP Power 4', 'Feat 5', 'RP Power 5']);
  check('every even tier grants an increase',
    MYTHIC_TIERS.filter((t) => t % 2 === 0), MYTHIC_STAT_TIERS);
  check('tiers map back to the level they are reached at',
    MYTHIC_TIER_LEVEL, { 1: 8, 2: 10, 3: 12, 4: 14, 5: 15, 6: 16, 7: 17, 8: 18, 9: 19, 10: 20 });

  for (const id of IDS) {
    const c = new Character(load(id));
    check(`${id} ladder is ten rows`, c.data.mythic.abilities.length, MYTHIC_TIERS.length);
    check(`${id} keeps the sheet's own grant labels in order`,
      c.data.mythic.abilities.every((a, i) => !a.feat || a.feat === mythicTierGrant(i + 1)), true);
    check(`${id} increases live in the picks, not a second column`,
      c.data.mythic.abilities.some((a) => 'statBonus' in a), false);
  }

  // The increase a row named is what the picks hold, so the two views agree.
  const b = new Character(load('bryva'));      // RP Power rows all named Con
  check('bryva picks read the ladder', b.data.mythicStatPicks,
    [{ tier: 2, ability: 'Con' }, { tier: 4, ability: 'Con' }, { tier: 6, ability: 'Con' }]);
  check('and nothing above the current tier', b.data.mythicStatPicks.every((p) => p.tier <= 6), true);

  // Editing from either view is the same write.
  const con0 = b.data.abilities.con.score;
  const int0 = b.data.abilities.int.score;
  b.setMythicPick(4, 'Int');
  check('moving tier 4 takes 2 off Con', b.data.abilities.con.score, con0 - 2);
  check('and puts them on Int', b.data.abilities.int.score, int0 + 2);
  check('one set of picks, not two', b.data.mythicStatPicks.find((p) => p.tier === 4).ability, 'Int');
  b.setMythicPick(4, 'Con');
  check('restored', b.data.abilities.con.score, con0);

  // Each tier names its path ability and its granted feat, and says what each
  // of the two does. The effects are prose, so they read {…} like any
  // description -- and a tier the character has not reached is a plan, so a
  // bonus written there is not earned yet.
  for (const id of IDS) {
    const c = new Character(load(id));
    check(`${id} every tier has room for both effects`,
      c.data.mythic.abilities.every((a) => typeof a.effect === 'string' && typeof a.featEffect === 'string'),
      true);
  }

  const n = new Character(load('nico'));       // tier 5 of ten
  const tier = n.data.identity.mythicTier;
  check('nico is partway up the ladder', tier > 0 && tier < MYTHIC_TIERS.length, true);
  const bluff = () => n.data.skills.find((s) => s.name === 'Bluff').bonus;
  const bluffBase = bluff();

  n.setItem('mythic.abilities', tier - 1, 'effect', 'Grace {skill.bluff += 2}');
  check('a reached tier forwards what its ability does', bluff(), bluffBase + 2);
  check('and says which tier it came from',
    n.forwardedInto('skill.bluff').from[0].where, `the tier ${tier} ability’s effect`);

  n.setItem('mythic.abilities', tier - 1, 'featEffect', 'And the feat {skill.bluff += 1}');
  check('the granted feat forwards on its own', bluff(), bluffBase + 3);
  check('named apart from the ability beside it',
    n.forwardedInto('skill.bluff').from.map((f) => f.where),
    [`the tier ${tier} ability’s effect`, `the tier ${tier} feat’s effect`]);

  n.setItem('mythic.abilities', tier, 'effect', 'Someday {skill.bluff += 100}');
  check('a tier not reached yet grants nothing', bluff(), bluffBase + 3);

  // A name is not a bonus: the plan is meant to be readable ahead of time, so
  // a definition written above the tier still publishes.
  n.setItem('mythic.abilities', MYTHIC_TIERS.length - 1, 'effect', 'Ceiling {mythic_ceiling = 40}');
  check('but a name written there is still readable', n.inlineNames.mythic_ceiling, 40);

  n.setItem('mythic.abilities', tier - 1, 'effect', '');
  n.setItem('mythic.abilities', tier - 1, 'featEffect', '');
  check('and clearing them puts the number back', bluff(), bluffBase);
}

console.log('structured progression');
{
  const c = new Character(load('angou'));
  const p = c.data.progression;
  check('20 static levels', p.levels.length, 20);
  check('level 1 classes', p.levels[0].classes.includes('Legendary Kineticist')
    && p.levels[0].classes.includes('Legendary Monk'), true);
  check('computed hp/level (best d10)', p.levels[0].computed.hp, 10);
  check('computed ranks', p.levels[0].computed.ranks, 4);
  check('computed fort inc (good)', p.levels[0].computed.fort, 0.5);
  // Features are grouped per class, mapped from the sheet's column blocks.
  const kin = p.classFeatures['Legendary Kineticist'];
  check('kineticist feature group exists', !!kin, true);
  check('class-N-features renamed to Features', kin.columns.includes('Features'), true);
  check('feature text preserved', /Flurry of Blows/.test(kin.byLevel[1]?.Features || ''), true);
  const monkG = p.classFeatures['Legendary Monk'];
  check('monk group holds its block columns', monkG.columns.includes('Wild Talent (Infusion, Utility)'), true);
  check('monk wild talent migrated', /Incorporeal/.test(monkG.byLevel[1]?.['Wild Talent (Infusion, Utility)'] || ''), true);
  check('class levels listed', c.classLevelsIn('Legendary Monk').length, 20);

  // Changing a class track flows into training and gestalt.
  const monk = c.data.training.combat.classes.find((x) => x.name === 'Legendary Monk');
  const talents0 = monk.totalTalents;
  const t1 = p.levels[19].classes.indexOf('Legendary Monk');
  c.setProgressionClass(20, t1, null);
  check('dropping a class level drops a talent', c.data.training.combat.classes
    .find((x) => x.name === 'Legendary Monk').totalTalents, talents0 - 1);
  c.setProgressionClass(20, t1, 'Legendary Monk');
  check('restored', c.data.training.combat.classes
    .find((x) => x.name === 'Legendary Monk').totalTalents, talents0);

  // Track management, including deletion.
  const tracks0 = p.tracks;
  c.addProgressionTrack();
  check('tristalt: track added', c.data.progression.tracks, tracks0 + 1);
  c.setProgressionClass(1, tracks0, 'Incanter');
  check('new track assignable', c.data.progression.levels[0].classes[tracks0], 'Incanter');
  // Deleting a track never deletes feature text: groups key by class name.
  c.setClassFeature('Incanter', 1, 'Features', 'Sphere specialization');
  c.removeProgressionTrack(tracks0);
  check('track deletable', c.data.progression.tracks, tracks0);
  check('its class assignments removed', c.data.progression.levels[0].classes.length <= tracks0, true);
  check('incanter features survive track removal',
    c.data.progression.classFeatures.Incanter?.byLevel?.[1]?.Features, 'Sphere specialization');

  // Per-class feature columns.
  c.addClassFeatureColumn('Legendary Monk', 'Ki Notes');
  check('column added', c.data.progression.classFeatures['Legendary Monk'].columns.includes('Ki Notes'), true);
  c.setClassFeature('Legendary Monk', 3, 'Ki Notes', 'Extra ki');
  check('cell set', c.data.progression.classFeatures['Legendary Monk'].byLevel[3]['Ki Notes'], 'Extra ki');
  const mcols = c.data.progression.classFeatures['Legendary Monk'].columns;
  c.renameClassFeatureColumn('Legendary Monk', mcols.indexOf('Ki Notes'), 'Ki Log');
  check('rename keeps values', c.data.progression.classFeatures['Legendary Monk'].byLevel[3]['Ki Log'], 'Extra ki');
  c.removeClassFeatureColumn('Legendary Monk', c.data.progression.classFeatures['Legendary Monk'].columns.indexOf('Ki Log'));
  check('column removed', c.data.progression.classFeatures['Legendary Monk'].columns.includes('Ki Log'), false);
  check('progressionClasses lists active classes', c.progressionClasses().includes('Legendary Kineticist'), true);

  // Column widths persist and follow renames.
  c.setColumnWidth('progfeat-Legendary Monk', 'Features', 340);
  check('width saved', c.data.uiPrefs.colWidths['progfeat-Legendary Monk'].Features, 340);
  const cols2 = c.data.progression.classFeatures['Legendary Monk'].columns;
  c.renameClassFeatureColumn('Legendary Monk', cols2.indexOf('Features'), 'Level Features');
  check('width follows rename', c.data.uiPrefs.colWidths['progfeat-Legendary Monk']['Level Features'], 340);
  c.renameClassFeatureColumn('Legendary Monk',
    c.data.progression.classFeatures['Legendary Monk'].columns.indexOf('Level Features'), 'Features');
}

console.log('equipment: weapons, armor, load');
{
  const c = new Character(load('angou'));
  const e = c.data.equipment;
  const un = e.weapons.find((w) => w.name === 'Unarmed Strike');
  check('unarmed weapon imported', !!un, true);
  check('attack reproduces the sheet (34 melee + 5 enh + 1 misc)', un.attackTotal, 40);
  check('with a zero offset', un.attackOffset, 0);
  check('damage bonus = Str 14 × 1.5 + enh 5', un.damageBonus, 26);
  check('damage string', un.damageTotal, '12d8+26');
  check('linked to practitioner unarmed dice', un.useUnarmedDice, true);

  // The link is live: fewer unarmed talents -> smaller weapon dice.
  c.set('training.combat.unarmed.brawlersVest', 0);
  check('weapon dice follow the unarmed calculator',
    c.data.equipment.weapons.find((w) => w.name === 'Unarmed Strike').damageTotal.startsWith('12d6'), true);
  c.set('training.combat.unarmed.brawlersVest', 4);

  // Enhancement flows into attack and damage.
  const i = e.weapons.indexOf(un);
  c.setItem('equipment.weapons', i, 'enhancement', 6);
  const un2 = c.data.equipment.weapons[i];
  check('enhancement +1 moves attack', un2.attackTotal, 41);
  check('and damage', un2.damageBonus, 27);
  c.setItem('equipment.weapons', i, 'enhancement', 5);
}
{
  const b = new Character(load('bryva'));
  const e = b.data.equipment;
  check('two shields extracted', e.shields.length, 2);
  check('only the first counts by default', e.shields[0].active && !e.shields[1].active, true);
  check('five kitchen weapons', e.weapons.length, 5);
  const knife = e.weapons[0];
  check('knife attack matches sheet', knife.attackTotal, 29);

  // ACP flows into armor-check skills.
  const acro = b.data.skills.find((s) => s.name === 'Acrobatics');
  const bonus0 = acro.bonus;
  b.set('equipment.armor.acp', -6);   // was -3
  check('worsening ACP lowers Acrobatics', b.data.skills.find((s) => s.name === 'Acrobatics').bonus, bonus0 - 3);
  b.set('equipment.armor.acp', -3);
  check('restored', b.data.skills.find((s) => s.name === 'Acrobatics').bonus, bonus0);
}

console.log('gear -- the table is as wide as it needs to be, and every item opens out');
{
  /*
   * Three typed bonuses and four Other columns is how wide the workbook's
   * Equipment sheet happened to be, never a rule. The count is the longest
   * row in the list, so the rows are their own answer -- nothing is stored
   * to keep in step with them, and a document saved by an older build
   * reports exactly the columns it has.
   */
  const c = new Character(load('nico'));
  const gear = () => c.data.equipment.gear;
  const other = () => c.data.equipment.other;
  check('the import is three and four', [gearColumnCount(gear(), 'bonuses'), gearColumnCount(gear(), 'others')], [3, 4]);

  c.setGearColumns('equipment.gear', 'bonuses', 1);
  check('a fourth bonus lands on every row',
    [gearColumnCount(gear(), 'bonuses'), new Set(gear().map((g) => g.bonuses.length)).size], [4, 1]);
  check('and it is an empty triple, not a hole',
    gear()[0].bonuses[3], { value: null, type: null, target: null });

  // The two lists are two tables: widening one leaves the other alone.
  check('other items keep their own width', gearColumnCount(other(), 'bonuses'), 3);

  c.setGearColumns('equipment.gear', 'bonuses', -1);
  check('and dropping it takes it off every row', gearColumnCount(gear(), 'bonuses'), 3);
  // A column off every row at once is a removal like any other: Ctrl+Z puts
  // it back, and the toast says what went.
  check('dropping a column leaves the way back', c.undoStack.at(-1)?.label, 'Removed a bonus column');
  const marks = c.undoStack.length;
  c.setGearColumns('equipment.gear', 'bonuses', 1);
  check('widening is not a removal', c.undoStack.length, marks);
  c.setGearColumns('equipment.gear', 'bonuses', -1);

  // The floor: a table with no columns has nothing to fill in.
  for (let n = 0; n < 6; n++) c.setGearColumns('equipment.gear', 'others', -1);
  check('never fewer than one', gearColumnCount(gear(), 'others'), 1);

  // Whether the last column is in use is what decides if dropping it asks
  // twice, so it has to notice either box of a bonus pair.
  c.setItem('equipment.gear', 0, 'others.0', 'Resist fire 10');
  check('a written Other counts as in use', gearColumnInUse(gear(), 'others'), true);
  c.setItem('equipment.gear', 0, 'others.0', '');
  check('and an emptied one does not', gearColumnInUse(gear(), 'others'), false);
  c.setItem('equipment.gear', 0, 'bonuses.2.type', 'Enhancement');
  check('a bonus type alone is enough', gearColumnInUse(gear(), 'bonuses'), true);
  c.setItem('equipment.gear', 0, 'bonuses.2.type', null);
  c.setItem('equipment.gear', 0, 'bonuses.2.value', 2);
  check('and so is a value alone', gearColumnInUse(gear(), 'bonuses'), true);

  // The description on an item's card is prose like the rest of the sheet.
  c.setItem('equipment.other', 0, 'note', 'Adds {circlet.cha = 3} to Charisma checks.');
  check('an item description defines a name', c.scope().circlet.cha, 3);
  check('and says which item it came from',
    c.audit().find((r) => r.name === '{circlet.cha}').where, 'gear 1, description');
  const saved = new Character(JSON.parse(JSON.stringify(c.toJSON())));
  check('the widened table survives a save', gearColumnCount(saved.data.equipment.gear, 'bonuses'), 3);
  check('and so does the description', saved.scope().circlet.cha, 3);
}

console.log('gear bonuses -- an item\'s enhancement bonus to an ability fills the Gear column');
{
  const c = new Character(blankDocument({ name: 'Belted', level: 10 }));
  const str = () => c.data.abilities.str.score;
  const fwd = () => c.contributions.totals['str.score'] || 0;
  const s0 = str();
  c.setItem('equipment.gear', 0, 'name', 'Belt of Giant Strength');
  c.setItem('equipment.gear', 0, 'bonuses.0.value', 4);
  c.setItem('equipment.gear', 0, 'bonuses.0.type', 'Enhancement');
  c.setItem('equipment.gear', 0, 'bonuses.0.target', 'str.score');
  check('the score gains it', str(), s0 + 4);
  check('through the Gear column, not as a forwarded bonus', [c.data.statsBuild.str.resolved.gearItems, fwd()], [4, 0]);
  check('the Stats tab can name the item', c.gearItemBonuses('str'), [{ where: 'Belt of Giant Strength', value: 4 }]);
  check('and so does the working', c.breakdown('str').parts.find((p) => p.label === 'enhancement')?.note, 'gear 4 (Belt of Giant Strength)');
  c.setBuild('str', 'gear', 4);
  check('a typed Gear value of the same size does not stack with it', c.data.statsBuild.str.resolved.enhancement, 4);
  c.setBuild('str', 'gear', 6);
  check('a larger typed value is the one that counts', [str(), c.breakdown('str').parts.find((p) => p.label === 'enhancement')?.note],
    [s0 + 6, 'gear 6']);
  c.setBuild('str', 'gear', 0);
  c.setItem('equipment.gear', 0, 'bonuses.0.value', 8);
  check('an item above +6 counts in full', [str(), c.data.statsBuild.str.resolved.enhancement], [s0 + 8, 8]);
  // The +6 cap is on ABP and gear added together; gear above it stands alone.
  check('with ABP beside it, gear above +6 still counts in full and ABP adds nothing',
    [resolveAbility({ abp: 6 }, 8).enhancement, enhancementCapNote(resolveAbility({ abp: 6 }, 8))],
    [8, 'Gear above +6 counts on its own. ABP adds nothing to it.']);
  check('below +6 the two stack up to the cap',
    [resolveAbility({ abp: 4 }, 4).enhancement, enhancementCapNote(resolveAbility({ abp: 4 }, 4))],
    [6, 'ABP and gear stack up to +6. 2 is wasted.']);
  c.setItem('equipment.gear', 0, 'bonuses.0.value', 4);
  check('it survives a save', new Character(JSON.parse(JSON.stringify(c.toJSON()))).data.abilities.str.score, s0 + 4);
  c.setItem('equipment.gear', 0, 'bonuses.0.type', 'Morale');
  check('another type is still forwarded', [str(), fwd(), c.data.statsBuild.str.resolved.gearItems], [s0 + 4, 4, undefined]);
  c.setItem('equipment.gear', 0, 'bonuses.0.type', 'Enhancement');
  c.setItem('equipment.gear', 0, 'bonuses.0.target', '');
  check('aimed nowhere, it is gone again', [str(), c.data.statsBuild.str.resolved.gearItems], [s0, undefined]);

  // A headband of +6 to the three mental scores, as one bonus aimed at all three.
  const mental = ['int', 'wis', 'cha'];
  const m0 = mental.map((k) => c.data.abilities[k].score);
  c.setItem('equipment.gear', 1, 'name', 'Headband of Mental Prowess');
  c.setItem('equipment.gear', 1, 'bonuses.0.value', 6);
  c.setItem('equipment.gear', 1, 'bonuses.0.type', 'Enhancement');
  c.setItem('equipment.gear', 1, 'bonuses.0.target', 'int.score, wis.score, cha.score');
  check('a bonus aimed at three scores fills each one\'s Gear column',
    mental.map((k) => [c.data.abilities[k].score, c.data.statsBuild[k].resolved.gearItems, c.contributions.totals[`${k}.score`] || 0]),
    m0.map((s) => [s + 6, 6, 0]));
}

console.log('gear bonuses -- amount, type and destination, read as a forwarded bonus');
{
  /*
   * A row's bonus is three cells, and once all three are filled it is
   * `{ac.total += 2 as deflection}` written in a class feature: the same
   * resolver reads it, the same stacking settles it, the same audit lists
   * it. The amount takes a formula, since that is what the token takes.
   */
  const c = new Character(load('nico'));
  const ac = () => c.data.defenses.ac;
  const ac0 = ac();
  const level = Number(c.data.identity.level) || 0;
  c.setItem('equipment.gear', 0, 'bonuses.0.value', 2);
  c.setItem('equipment.gear', 0, 'bonuses.0.type', 'Luck');
  check('an amount and a type with nowhere to go change nothing', ac(), ac0);
  check('but the amount is still worked out for the row', c.gearBonusCalc.get('gearBonus:0:0'), { value: 2, error: null });

  c.setItem('equipment.gear', 0, 'bonuses.0.target', 'ac.total');
  check('aimed at AC, it lands', ac(), ac0 + 2);
  const entry = c.contributions.entries.find((e) => e.path === 'gearBonus:0:0');
  check('as a forwarded bonus of its type', [entry?.type, entry?.value, entry?.targets], ['luck', 2, ['ac.total']]);
  check('that says which item it came from', describeSource(entry.path), 'gear 1, bonus 1');

  // The destination answers to the same spellings a formula does.
  c.setItem('equipment.gear', 0, 'bonuses.0.target', 'AC');
  check('and the workbook’s name for it is the same place', ac(), ac0 + 2);

  // Stacking: a second luck bonus is one luck bonus.
  c.setItem('equipment.gear', 1, 'bonuses.0.value', 1);
  c.setItem('equipment.gear', 1, 'bonuses.0.type', 'Luck');
  c.setItem('equipment.gear', 1, 'bonuses.0.target', 'ac.total');
  check('two luck bonuses are the larger one', ac(), ac0 + 2);
  c.setItem('equipment.gear', 1, 'bonuses.0.type', 'Untyped');
  check('an untyped one adds', ac(), ac0 + 3);
  c.setItem('equipment.gear', 1, 'bonuses.0.type', 'Natural Armor');
  check('a two-word type is its type’s own key, the one the AC column and prose use', c.contributions.entries.find((e) => e.path === 'gearBonus:1:0').type, 'natural');

  // The amount as a formula.
  c.setItem('equipment.gear', 0, 'bonuses.0.value', 'floor(level / 4)');
  check('the amount may be a formula', ac(), ac0 + Math.floor(level / 4) + 1);
  check('and the row shows what it came to', c.gearBonusCalc.get('gearBonus:0:0'), { value: Math.floor(level / 4), error: null });
  c.setItem('equipment.gear', 0, 'bonuses.0.value', 'no_such_name * 2');
  check('a name that does not exist is reported on the amount',
    /Unknown value/.test(c.gearBonusCalc.get('gearBonus:0:0').error || ''), true);
  c.setItem('equipment.gear', 0, 'bonuses.0.value', 2);

  // A destination the sheet has not got is reported on the To cell, and the
  // bonus goes nowhere rather than somewhere surprising.
  c.setItem('equipment.gear', 1, 'bonuses.0.target', 'nowhere.at.all');
  check('a destination the sheet cannot place lands nowhere', ac(), ac0 + 2);
  check('and is reported against the cell', c.contributions.errors.some((e) => e.path === 'gearBonus:1:0' && e.target === 'nowhere.at.all'), true);

  // Aimed nowhere, a formula still shows its value: the row is being
  // written, and the number is worth seeing before the To is filled in.
  c.setItem('equipment.gear', 1, 'bonuses.0.target', '');
  c.setItem('equipment.gear', 1, 'bonuses.0.value', 'level');
  check('aimed nowhere, a formula still shows its value', c.gearBonusCalc.get('gearBonus:1:0'), { value: level, error: null });
  c.setItem('equipment.gear', 1, 'bonuses.0.value', '{level}');
  check('braces in an amount are refused rather than read as nothing',
    /Braces/.test(c.gearBonusCalc.get('gearBonus:1:0').error || ''), true);

  // Other items forward the same way, under their own family.
  c.setItem('equipment.other', 0, 'bonuses.0.value', 3);
  c.setItem('equipment.other', 0, 'bonuses.0.type', 'Luck');
  c.setItem('equipment.other', 0, 'bonuses.0.target', 'saves');
  const will = c.data.saves.will.total;
  check('an Other item forwards too', c.contributions.entries.find((e) => e.path === 'otherBonus:0:0')?.lands,
    ['saves.fortitude', 'saves.reflex', 'saves.will']);
  c.setItem('equipment.other', 0, 'bonuses.0.value', 5);
  check('and moves the number', c.data.saves.will.total, will + 2);

  // A bonus of a type ABP shares stacks with ABP up to +5, and one past +5
  // counts on its own: Nico's saves carry ABP's +5 resistance and his AC
  // ABP's +2 deflection.
  c.setItem('equipment.other', 0, 'bonuses.0.value', 0);
  const bare = c.data.saves.will.total;
  c.setItem('equipment.other', 0, 'bonuses.0.type', 'Resistance');
  c.setItem('equipment.other', 0, 'bonuses.0.value', 5);
  check('a +5 resistance bonus under ABP’s +5 resistance adds nothing', c.data.saves.will.total, bare);
  c.setItem('equipment.other', 0, 'bonuses.0.value', 7);
  check('a +7 adds the 2 past it', c.data.saves.will.total, bare + 2);
  check('and its badge says so', c.forwardedInto('saves.will').from.map((x) => [x.value, x.column, x.adds, stackingNote(x)]),
    [[7, 5, 2, '  (adds 2: resistance above +5 counts on its own, without ABP)']]);
  const acBare = ac();
  c.setItem('equipment.gear', 1, 'bonuses.0.target', 'ac.total');
  c.setItem('equipment.gear', 1, 'bonuses.0.value', 3);
  c.setItem('equipment.gear', 1, 'bonuses.0.type', 'Deflection');
  check('a ring of +3 over ABP’s +2 deflection adds all 3', ac(), acBare + 3);
  c.setItem('equipment.gear', 1, 'bonuses.0.value', 4);
  check('a ring of +4 adds 3, to +5', [ac(), stackingNote(c.forwardedInto('ac.total').from.find((x) => x.type === 'deflection'))],
    [acBare + 3, '  (adds 3: ABP and deflection stack up to +5)']);
  c.setItem('equipment.gear', 1, 'bonuses.0.target', '');
  c.setItem('equipment.other', 0, 'bonuses.0.type', 'Luck');
  c.setItem('equipment.other', 0, 'bonuses.0.value', 5);

  // What is worked out is not what is saved.
  const saved = JSON.parse(JSON.stringify(c.toJSON()));
  check('the working is not written into the document', saved.gearBonusCalc, undefined);
  check('the three cells are', saved.equipment.gear[0].bonuses[0], { value: 2, type: 'Luck', target: 'AC' });
  const back = new Character(saved);
  check('and a reopened character has the same AC', back.data.defenses.ac, ac());
  check('a filled To alone counts the column as in use', (() => {
    const d = new Character(load('nico'));
    d.setItem('equipment.gear', 0, 'bonuses.2.target', 'ac.total');
    return gearColumnInUse(d.data.equipment.gear, 'bonuses');
  })(), true);
}

console.log('initiative -- the ability it runs on, a second one, and a misc bonus');
{
  const c = new Character(load('nico'));
  const init = () => c.data.hp.initiative;
  const mod = (k) => c.data.abilities[k].totalMod;
  const init0 = init();
  check('the import still matches with the row in front of it', init0, c.imported.initiative);
  check('and reads as Dex by default', c.data.hp.initAbility, 'Dex');

  c.set('hp.initMisc', 4);
  check('a misc bonus adds', init(), init0 + 4);
  check('and is a line of the breakdown', c.breakdown('initiative').parts.some((p) => p.label === 'misc' && p.value === 4), true);
  c.set('hp.initMisc', 0);

  c.set('hp.initAbility', 'Wis');
  check('the ability can be changed', init(), init0 - mod('dex') + mod('wis'));
  c.set('hp.initAbility2', 'Int');
  check('and a second one adds its modifier', init(), init0 - mod('dex') + mod('wis') + mod('int'));
  check('the breakdown names both', c.breakdown('initiative').parts[0].label, 'Wis + Int');
  c.set('hp.initAbility', 'Dex');
  c.set('hp.initAbility2', null);
  check('back to Dex, back to where it was', init(), init0);

  const saved = JSON.parse(JSON.stringify(c.toJSON()));
  delete saved.hp.initMisc;
  delete saved.hp.initAbility;
  const back = new Character(saved);
  check('a document from before the row reads Dex and no misc', [back.data.hp.initAbility, back.data.hp.initMisc], ['Dex', 0]);
  check('and comes to the same initiative', back.data.hp.initiative, init0);
}

console.log('armour and shields take an enhancement bonus');
{
  const c = new Character(load('nico'));
  const ac = () => c.data.defenses.ac;
  c.set('equipment.armor.active', true);
  c.set('equipment.armor.acBonus', 6);
  c.set('equipment.armor.enhancement', 0);
  const ac0 = ac();
  c.set('equipment.armor.enhancement', 2);
  check('a +2 breastplate is two more AC', ac(), ac0 + 2);
  check('and ac.armor reads the whole piece', evaluateFormula('ac.armor', c.scope()), 8);
  check('and its enhancement on its own', evaluateFormula('ac.armor.enhancement', c.scope()), 2);
  c.set('equipment.armor.active', false);
  check('taken off, the enhancement goes with it', ac(), ac0 - 6);
  c.set('equipment.armor.active', true);

  c.listAdd('equipment.shields', { kind: 'Shield', name: 'Heavy steel shield', acBonus: 2, enhancement: 1, active: true });
  const rows = c.data.equipment.shields;
  const last = rows.length - 1;
  check('a shield’s enhancement adds to its own bonus', c.scope().ac[`shield${last + 1}`], 3);
  c.setItem('equipment.shields', last, 'active', false);
  check('and a stowed shield counts nothing', c.scope().ac[`shield${last + 1}`], 0);

  const saved = JSON.parse(JSON.stringify(c.toJSON()));
  check('the enhancement is saved with the piece', saved.equipment.armor.enhancement, 2);
  delete saved.equipment.armor.enhancement;
  check('and a document from before the column reads +0', new Character(saved).data.equipment.armor.enhancement, 0);
}
{
  // Carried weight reconciles and follows item weights.
  for (const id of IDS) {
    const raw = load(id);
    const c = new Character(raw);
    check(`${id} carried matches import`, c.data.carry.carried, raw.carry.carried);
  }
  const c = new Character(load('angou'));
  const carried0 = c.data.carry.carried;
  c.setItem('equipment.gear', 0, 'weight', 10);
  check('adding item weight raises carried', c.data.carry.carried, carried0 + 10);
  c.setItem('equipment.gear', 0, 'weight', 0);
  check('restored', c.data.carry.carried, carried0);
}

console.log('weapon damage/to-hit tokens');
{
  const { diceString, diceAverage, parseDiceExpr } = await import('../app/js/rules.js');
  const p = parseDiceExpr('2d6 + 13', null);
  check('dice parsed', p.dice, { 6: 2 });
  check('flat parsed', p.flat, 13);
  check('string form', diceString(p.dice, p.flat), '2d6+13');
  check('average', diceAverage(p.dice, p.flat), 20);
  check('notes kept aside', parseDiceExpr('4d6 (8d6)', null).notes, ['(8d6)']);

  const c = new Character(load('angou'));
  const i = c.data.equipment.weapons.findIndex((w) => w.name === 'Unarmed Strike');
  const w = () => c.data.equipment.weapons[i];
  check('base line: avg of 12d8+26', w().calc.baseAvg, 80);
  check('no tokens by default', w().calc.hasTokens, false);

  c.setItem('equipment.weapons', i, 'special', 'Deathgrip [[2d6+13]] and blessed {{2}}');
  check('damage tokens combine dice', w().calc.totalDmgStr, '12d8+2d6+39');
  check('total average', w().calc.totalAvg, 100);
  check('to-hit token adds', w().calc.totalAtk, 42);
  check('attack string', w().calc.totalAtkStr, '+42');

  c.setItem('equipment.weapons', i, 'special', 'Blood surge [[con.mod]]');
  check('formula token reads the sandbox', w().calc.tokDmg.flat, c.data.abilities.con.mod);
  c.setItem('equipment.weapons', i, 'special', 'Blood surge [[con.tempMod * 2]]');
  check('temp mods and maths work too', w().calc.tokDmg.flat, c.data.abilities.con.totalMod * 2);

  c.setItem('equipment.weapons', i, 'special', 'Inspired {{1d4}}');
  check('to-hit dice render in the string', w().calc.totalAtkStr, '+40+1d4');

  c.setItem('equipment.weapons', i, 'special', 'Broken [[wat + 1]]');
  check('bad token reported, not thrown', w().calc.errors.length, 1);
  check('and excluded from totals', w().calc.totalAvg, w().calc.baseAvg);
  check('and visible to the GM audit', c.audit().some((a) => a.source === 'weapon' && a.status === 'error'), true);

  // A name defined in prose, used in a weapon's tokens. Braces are prose
  // syntax and the sandbox does not know them, so the value has to be spliced
  // into the text *before* anything reads it as dice or as a formula --
  // otherwise every one of these reported "Unexpected character" and quietly
  // contributed nothing, while the same text rendered correctly in the note
  // it was written in.
  const notesWere = c.data.notes;
  c.data.notes = [{ title: 'Names', body:
    'grip {deathgrip.dmg = 13}, blast {kinetic.fist = dice(4, 8)}, small {bonus.b = 2}' }];
  c.recompute();
  check('the names resolved', [c.inlineNames['deathgrip.dmg'], c.inlineNames['kinetic.fist']], [13, '4d8']);

  c.setItem('equipment.weapons', i, 'special', 'Grip [[{deathgrip.dmg}]]');
  check('a name in a damage token', w().calc.tokDmg.flat, 13);
  check('and no error', w().calc.errors, []);

  c.setItem('equipment.weapons', i, 'special', 'Grip {{ {deathgrip.dmg} }}');
  check('a name in a to-hit token', w().calc.totalAtk, 40 + 13);
  check('which was the whole complaint', w().calc.totalAtkStr, '+53');

  c.setItem('equipment.weapons', i, 'special', 'Blast [[{kinetic.fist}]]');
  check('a name holding dice text reads as dice', w().calc.tokDmg.dice, { 8: 4 });
  check('and not as a number', w().calc.tokDmg.flat, 0);

  c.setItem('equipment.weapons', i, 'special', 'Mixed [[2d6 + {bonus.b}]]');
  check('a name mixed into an expression', [w().calc.tokDmg.dice, w().calc.tokDmg.flat], [{ 6: 2 }, 2]);

  c.setItem('equipment.weapons', i, 'special', 'Crit [[{deathgrip.dmg} Crit]]');
  check('a name in a crit-only token', w().calc.critExtra.flat, 13);
  check('and stays out of the normal total', w().calc.totalAvg, w().calc.baseAvg);

  c.setItem('equipment.weapons', i, 'special', 'Gone [[{no.such.name}]]');
  check('a name that does not resolve is reported',
    w().calc.errors, ['{no.such.name}: Unknown value "no.such.name"']);
  check('and contributes nothing', w().calc.totalAvg, w().calc.baseAvg);

  c.setItem('equipment.weapons', i, 'bonusCritDamage', '{deathgrip.dmg}');
  check('the Bonus Crit Damage column reads names too', w().calc.critExtra.flat, 13);
  c.setItem('equipment.weapons', i, 'bonusCritDamage', '');

  // The Dice field, on a weapon that uses its own dice -- Unarmed Strike
  // takes the unarmed sphere's, so its Dice field is never read.
  const diceWas = w().dice;
  const unarmedWas = w().useUnarmedDice;
  c.setItem('equipment.weapons', i, 'useUnarmedDice', false);
  c.setItem('equipment.weapons', i, 'dice', '1d8+{bonus.b}');
  check('a name inside the Dice field', w().diceResolved, '1d8+2');
  check('and it reads as dice plus a number', [w().calc.baseDmgDice, w().calc.baseDmgFlat - w().damageBonus], [{ 8: 1 }, 2]);
  c.setItem('equipment.weapons', i, 'dice', '{kinetic.fist}');
  check('a whole Dice field that is one name still works', w().diceResolved, '4d8');
  c.setItem('equipment.weapons', i, 'dice', '{bonus.b}');
  check('and a numeric one is still that many d6', w().diceResolved, '2d6');
  c.setItem('equipment.weapons', i, 'dice', diceWas);
  c.setItem('equipment.weapons', i, 'useUnarmedDice', unarmedWas);
  c.data.notes = notesWere;
  c.recompute();

  c.setItem('equipment.weapons', i, 'special', '');
  check('cleared', w().calc.hasTokens, false);

  // Criticals: the Crit tag marks what multiplies. Base damage always does;
  // untagged tokens add once; tagged tokens are crit-only and multiplied.
  check('crit mult parsed from x4', w().calc.critMultNum, 4);
  check('base crit average = avg × 4', w().calc.critAvg, 320);

  c.setItem('equipment.weapons', i, 'special', 'Burst [[2d8 Crit]] and sure strike {{4 Crit}}');
  check('crit damage token excluded from normal totals', w().calc.totalAvg, w().calc.baseAvg);
  check('and normal attack untouched', w().calc.totalAtk, 40);
  check('tagged crit dice are multiplied', w().calc.critAvg, 320 + 9 * 4);
  check('confirm bonus applies', w().calc.confirmTotal, 44);
  check('confirm string', w().calc.confirmStr, '+44');
  check('crit string shows the multiplied dice', w().calc.critStr, '(12d8+26)×4+2d8×4');

  // Mixed: untagged riders add once on a crit; tagged ones multiply.
  c.setItem('equipment.weapons', i, 'special', '[[2d6]] [[2d8 Crit]] {{2}} {{4 Crit}}');
  check('normal tokens still flow', w().calc.totalAvg, 80 + 7);
  check('crit: base ×4 + rider once + tagged ×4', w().calc.critAvg, 80 * 4 + 7 + 9 * 4);
  check('confirm stacks on the boosted attack', w().calc.confirmTotal, 42 + 4);

  // The crit string has to add up to the average printed beside it. A bare
  // "×4" could not: the multiplier takes the base and nothing else, so a row
  // reading "dmg 12d8+2d6+26 · crit ×4" gave no route to its own number and
  // read as though the rider had been dropped on a crit.
  check('every term is shown, in the order they are worked out',
    w().calc.critStr, '(12d8+26)×4+2d6+2d8×4');
  // (12d8+26)×4 = 320, +2d6 = 7, +2d8×4 = 36 — the 363 checked just above.
  check('which is the average beside it, term for term', w().calc.critAvg, 320 + 7 + 36);

  // The Mult tag: damage on every hit that multiplies with the weapon, for an
  // ability written with no "not multiplied" caveat on it. Neither of the other
  // two captures it -- untagged undercounts the crit, Crit misses the normal
  // roll -- so it is its own thing, and it behaves exactly like Misc dmg.
  c.setItem('equipment.weapons', i, 'special', 'Gauntlets [[13 Mult]]');
  check('mult damage lands on the normal roll', w().calc.totalAvg, 80 + 13);
  check('and multiplies on a crit', w().calc.critAvg, (80 + 13) * 4);
  check('the crit string keeps it with the base', w().calc.critStr, '(12d8+39)×4');
  const viaToken = w().calc.critAvg;
  c.setItem('equipment.weapons', i, 'special', '');
  c.setItem('equipment.weapons', i, 'miscDamage', 13);
  check('which is exactly what the Misc dmg column does', w().calc.critAvg, viaToken);
  c.setItem('equipment.weapons', i, 'miscDamage', 0);

  c.setItem('equipment.weapons', i, 'special', '[[2d6]] [[2d8 Crit]] [[13 Mult]]');
  check('all three kinds coexist', w().calc.totalAvg, 80 + 7 + 13);
  check('and each is multiplied or not, as tagged',
    w().calc.critAvg, (80 + 13) * 4 + 7 + 9 * 4);
  check('the string separates them', w().calc.critStr, '(12d8+39)×4+2d6+2d8×4');
  check('Mult is a damage keyword only', (() => {
    c.setItem('equipment.weapons', i, 'special', '{{4 Mult}}');
    return [w().calc.totalAtk, w().calc.atkTokens[0].mult];
  })(), [44, false]);

  // Misc dmg written as a rule rather than a number -- it used to read as 0,
  // silently, which is the worst way for a damage field to be wrong.
  c.setItem('equipment.weapons', i, 'special', '');
  c.setItem('equipment.weapons', i, 'miscDamage', 'floor(level / 4) + 1');
  check('a formula in Misc dmg resolves', w().miscDamageNum, Math.floor(20 / 4) + 1);
  check('and multiplies like the number it replaces', w().calc.critAvg, (80 + 6) * 4);
  check('and is visible to the audit',
    c.audit().some((a) => a.id === 'weapon-misc-' + i && a.status === 'ok'), true);
  c.setItem('equipment.weapons', i, 'miscDamage', 'nope + 1');
  check('a bad one is reported, not silently zero', w().miscDamageError !== null, true);
  check('and flagged in the audit',
    c.audit().find((a) => a.id === 'weapon-misc-' + i).status, 'error');
  c.setItem('equipment.weapons', i, 'miscDamage', 0);

  // The sheet's Bonus Crit Damage column stays unmultiplied (burst dice).
  c.setItem('equipment.weapons', i, 'special', '');
  c.setItem('equipment.weapons', i, 'bonusCritDamage', '1d10');
  check('bonus crit damage field folds in unmultiplied', w().calc.critAvg, 320 + 5.5);
  check('and shows in the crit string', w().calc.critStr, '(12d8+26)×4+1d10');
  c.setItem('equipment.weapons', i, 'bonusCritDamage', null);

  // Free ability multiplier beyond ×2.
  c.setItem('equipment.weapons', i, 'abilityMult', 3);
  check('×3 works', w().damageBonus, Math.floor(14 * 3) + 5);
  c.setItem('equipment.weapons', i, 'abilityMult', 1.5);
  check('restored', w().damageBonus, 26);
}

console.log('inline formulas in prose');
{
  const { tokenize, resolveDefinitions, renderTokens, formatValue } = await import('../app/js/inline.js');
  const { formatNumber } = await import('../app/js/formula-format.js');

  // Token grammar.
  const segs = tokenize('AC {= 10 + 2} and {arms.hp = 3 * con.mod} then {arms.hp} again');
  check('four segments + text', segs.filter((s) => s.kind !== 'text').length, 3);
  check('value token', segs[1].kind, 'value');
  check('define token name', segs[3].name, 'arms.hp');
  check('define token expr', segs[3].expr, '3 * con.mod');
  check('ref token', segs[5].kind, 'ref');
  check('"a + b = c" is a value, not a define', tokenize('{a + b = c}')[0].kind, 'value');
  // The same three places as the tooltip and the formula tools, so prose and
  // its working never show two different answers.
  check('formatValue rounds as the tooltip does', [formatValue(2.3333), formatNumber(2.3333)], ['2.333', '2.333']);

  // Dependency-ordered resolution, regardless of definition order.
  const base = { con: { mod: 12 }, level: 20 };
  const res = resolveDefinitions([
    { name: 'qi.max', expr: 'floor((burn.max + qi.base) / 4)', path: 'a' },
    { name: 'burn.max', expr: '18', path: 'b' },
    { name: 'qi.base', expr: 'level - 4', path: 'c' },
  ], base);
  check('chain resolves out of order', res.values['qi.max'], Math.floor((18 + 16) / 4));
  check('no errors', res.errors.length, 0);

  // A cycle is one fault naming every member, not one complaint per member:
  // whichever is visited first must not be the only one told, and the others
  // must not be left saying "unknown value" about a name that plainly exists.
  const cyc = resolveDefinitions([
    { name: 'a', expr: 'b + 1', path: 'x' }, { name: 'b', expr: 'a + 1', path: 'y' },
  ], base);
  check('cycle reported, not thrown', cyc.errors.some((e) => /Circular/.test(e.error)), true);
  check('every name in the loop is told', cyc.errors.filter((e) => e.cycle).map((e) => e.name).sort(), ['a', 'b']);
  check('and told the same thing', new Set(cyc.errors.filter((e) => e.cycle).map((e) => e.error)).size, 1);
  check('the loop is spelt out', cyc.errors[0].cycle, ['a', 'b', 'a']);
  check('no cascading unknowns', cyc.errors.some((e) => /Unknown value/.test(e.error)), false);
  check('nothing in a loop resolves', cyc.values, {});

  // Something downstream of a broken definition names it, rather than
  // reporting the name as missing when it is right there and simply not working.
  const knockOn = resolveDefinitions([
    { name: 'a', expr: 'floor(', path: 'x' }, { name: 'c', expr: 'a * 2', path: 'y' },
  ], base);
  check('the knock-on names its cause',
    knockOn.errors.find((e) => e.name === 'c').error, 'Depends on "a", which is not working.');

  // The first definition of a duplicated name wins, so that adding another
  // one later cannot quietly change what the existing one was worth -- and
  // both are flagged, so neither looks fine while the other carries the
  // warning.
  const dup = resolveDefinitions([
    { name: 'k', expr: '1', path: 'x' }, { name: 'k', expr: '2', path: 'y' },
  ], base);
  check('first definition wins', dup.values.k, 1);
  check('both definitions are flagged', dup.errors.filter((e) => e.duplicate).map((e) => e.path), ['x', 'y']);
  check('one of them is named as in force', dup.errors.filter((e) => e.duplicate && e.inForce).length, 1);
  check('the clash is reported as a whole',
    dup.duplicates, [{ name: 'k', inForce: 'x', definitions: [{ path: 'x', expr: '1' }, { path: 'y', expr: '2' }] }]);
  check('three definitions, still the first',
    resolveDefinitions([
      { name: 'k', expr: '1', path: 'x' }, { name: 'k', expr: '2', path: 'y' }, { name: 'k', expr: '3', path: 'z' },
    ], base).values.k, 1);

  const r = renderTokens('HP {= con.mod * 3} / {nope}', {}, base);
  check('value renders', r[1].value, 36);
  check('unknown ref errors inline', typeof r[3].error, 'string');
}
{
  // On a real character: Angou's Elemental Arms, written as prose.
  const c = new Character(load('angou'));
  const conMod = c.data.abilities.con.mod;   // 12
  c.setClassFeature('Legendary Kineticist', 5, 'Features',
    'Elemental Arms: AC {arms.ac = 10 + con.mod + 2}, hardness {arms.hardness = con.mod}, '
    + 'HP {arms.hp = 3 * con.mod}, dispel DC {arms.dc = 11 + con.mod}; '
    + '{arms.pairs = 1 + (level >= 11) + (level >= 14) + (level >= 17)} pairs.');
  check('arms.ac defined', c.inlineNames['arms.ac'], 10 + conMod + 2);
  check('arms.hp defined', c.inlineNames['arms.hp'], 3 * conMod);
  check('boolean arithmetic for pairs at 20', c.inlineNames['arms.pairs'], 4);

  // Names reach the formula scope: trackers, weapon tokens, other prose.
  check('scope exposes dotted inline name', c.scope().arms.hp, 3 * conMod);
  const t = c.addTracker({ name: 'Arm HP', maxFormula: 'arms.hp' });
  check('tracker reads an inline name', t.max, 3 * conMod);

  c.setClassFeature('Legendary Monk', 3, 'Features', 'Fused pool: {qi.max = floor((burn.max + qi.base) / 4)}');
  c.setClassFeature('Legendary Monk', 1, 'Features', 'Burn {burn.max = 18}, Qi {qi.base = level - 4}');
  check('cross-field chain', c.inlineNames['qi.max'], Math.floor((18 + 16) / 4));
  const seg = c.renderProse('Pool is {qi.max}').find((s) => s.kind === 'ref');
  check('reference renders the value', seg.value, 8);

  // Live: Con changes flow into every arms value (inherent column is empty).
  c.setBuild('con', 'inherent', 2);
  check('Con +2 raises arms.hp by 3', c.inlineNames['arms.hp'], 3 * (conMod + 1));
  check('and the tracker follows', c.trackers.find((x) => x.id === 'arm_hp').max, 3 * (conMod + 1));
  c.setBuild('con', 'inherent', 0);
  check('restored', c.inlineNames['arms.hp'], 3 * conMod);

  // Weapon tokens can use inline names too.
  const wi = c.data.equipment.weapons.findIndex((w) => w.name === 'Unarmed Strike');
  c.setItem('equipment.weapons', wi, 'special', 'Arm slam [[arms.hardness]]');
  check('weapon token reads inline name', c.data.equipment.weapons[wi].calc.tokDmg.flat, conMod);
  c.setItem('equipment.weapons', wi, 'special', '');

  // Errors are visible to the GM audit, never thrown.
  c.setClassFeature('Legendary Monk', 4, 'Features', 'Broken {oops = nonsense * 2}');
  const bad = c.audit().find((a) => a.source === 'inline' && a.name === '{oops}');
  check('inline error in audit', bad?.status, 'error');
  c.setClassFeature('Legendary Monk', 4, 'Features', '');

  // A definition never shadows a built-in.
  c.setClassFeature('Legendary Monk', 6, 'Features', '{level = 1}');
  check('cannot shadow level', c.scope().level, 20);
  c.setClassFeature('Legendary Monk', 6, 'Features', '');
}

console.log('dice fields referencing inline names');
{
  const c = new Character(load('angou'));
  const wi = c.data.equipment.weapons.findIndex((w) => w.name === 'Kinetic Fist');
  const w = () => c.data.equipment.weapons[wi];

  // A number-valued name -> that many d6 (kineticist blast dice).
  c.setClassFeature('Legendary Monk', 1, 'Features',
    'Kinetic Fist {kinetic.fist = floor(ceil((min(level,20)+2+4)/2)/3)} dice');
  check('name evaluates to a count', c.inlineNames['kinetic.fist'], 4);
  c.setItem('equipment.weapons', wi, 'dice', '{kinetic.fist}');
  check('dice field resolves the name as d6 count', w().diceResolved, '4d6');
  check('damage string follows', w().damageTotal.startsWith('4d6'), true);
  check('no error', w().diceError, null);

  // A dice-text name via the dice() helper.
  c.setClassFeature('Legendary Monk', 1, 'Features',
    'Kinetic Fist {kinetic.fist = dice(floor(ceil((min(level,20)+2+4)/2)/3), 8)}');
  check('dice() helper yields dice text', c.inlineNames['kinetic.fist'], '4d8');
  check('dice field takes it verbatim', w().diceResolved, '4d8');

  // Names change with level; the weapon follows.
  c.set('identity.level', 10);
  check('level 10 -> fewer dice', w().diceResolved, '2d8');
  c.set('identity.level', 20);

  // [[…]] and {= …} spellings work in the dice field too.
  c.setItem('equipment.weapons', wi, 'dice', '[[kinetic.fist]]');
  check('[[name]] accepted', w().diceResolved, '4d8');
  c.setItem('equipment.weapons', wi, 'dice', '{= dice(3, 10)}');
  check('{= expr} accepted', w().diceResolved, '3d10');

  // Unknown name -> flagged, not thrown.
  c.setItem('equipment.weapons', wi, 'dice', '{no.such.thing}');
  check('unknown name flagged', typeof w().diceError, 'string');
  c.setItem('equipment.weapons', wi, 'dice', '4d6 (8d6)');
  c.setClassFeature('Legendary Monk', 1, 'Features', '');
}

console.log('custom system tabs');
{
  const c = new Character(load('nico'));
  const n0 = c.data.sheetTabs.length;
  const tab = c.addSystemTab('Spellbook');
  check('tab added', c.data.sheetTabs.length, n0 + 1);
  check('named', tab.name, 'Spellbook');
  check('flagged custom', tab.custom, true);
  check('starts with an empty grid', tab.rows.length > 0 && tab.rows[0].cells.length > 0, true);

  const dup = c.addSystemTab('Spellbook');
  check('duplicate names disambiguated', dup.name, 'Spellbook 2');

  const idx = c.data.sheetTabs.indexOf(tab);
  c.data.uiPrefs.hiddenTabs.Spellbook = true;
  c.renameSystemTab(idx, 'Grimoire');
  check('renamed', c.data.sheetTabs[idx].name, 'Grimoire');
  check('hidden pref follows the rename', c.data.uiPrefs.hiddenTabs.Grimoire, true);
  check('old pref key gone', 'Spellbook' in c.data.uiPrefs.hiddenTabs, false);
  // Any other tab's own name, rather than one written in here -- naming a
  // specific worksheet made this break the day that worksheet became a modelled
  // system and stopped being a grid at all.
  const taken = c.data.sheetTabs.find((t, i) => i !== idx)?.name;
  c.renameSystemTab(idx, taken);
  check('rename refuses collisions', c.data.sheetTabs[idx].name, 'Grimoire');

  // Cells accept inline formulas like anywhere else.
  c.data.sheetTabs[idx].rows[0].cells[0] = 'Slots {spell.slots = 3 + int.mod}';
  c.recompute();
  check('inline name from a custom tab', c.inlineNames['spell.slots'], 3 + c.data.abilities.int.mod);

  // Columns are added and removed across every row, and lettered A, B, C...
  check('column letters run on past Z', [0, 1, 25, 26, 27, 51, 52].map(columnLetter), ['A', 'B', 'Z', 'AA', 'AB', 'AZ', 'BA']);
  const grid = () => c.data.sheetTabs[idx];
  const w0 = systemTabWidth(grid());
  grid().rows[1].cells.splice(0, 3, 'a', 'b', 'c');
  c.addSystemTabColumn(idx);
  check('a column adds a cell to every row', [systemTabWidth(grid()), grid().rows.every((r) => r.cells.length === w0 + 1)], [w0 + 1, true]);
  c.removeSystemTabColumn(idx, 1);
  check('removing one takes its cell out of every row',
    [systemTabWidth(grid()), grid().rows[1].cells.slice(0, 2), grid().rows.every((r) => r.cells.length === w0)], [w0, ['a', 'c'], true]);
  check('and undo puts it back', [c.undo(), grid().rows[1].cells.slice(0, 3)], ['Removed column B of Grimoire', ['a', 'b', 'c']]);
  const one = c.addSystemTab('Narrow', 2, 1);
  c.removeSystemTabColumn(c.data.sheetTabs.indexOf(one), 0);
  check('the last column stays', systemTabWidth(one), 1);
  c.removeSystemTab(c.data.sheetTabs.indexOf(one));
  const empty = c.addSystemTab('Empty', 0, 3);
  check('a tab with no rows offers three columns', systemTabWidth(empty), 3);
  c.addSystemTabColumn(c.data.sheetTabs.indexOf(empty));
  check('and a column added to it gives it a row of four', [empty.rows.length, systemTabWidth(empty)], [1, 4]);
  c.removeSystemTab(c.data.sheetTabs.indexOf(empty));

  c.removeSystemTab(idx);
  check('deleted', c.data.sheetTabs.some((t) => t.name === 'Grimoire'), false);
  check('pref cleaned', 'Grimoire' in c.data.uiPrefs.hiddenTabs, false);
  check('inline name gone with it', 'spell.slots' in c.inlineNames, false);
  // By name: the undo above put back a copy of the document, not these objects.
  c.removeSystemTab(c.data.sheetTabs.findIndex((t) => t.name === dup.name));
  check('back to original count', c.data.sheetTabs.length, n0);
}

console.log('techniques -- techRef, Technique List and AutoTechnique read once, the grids retired');
{
  const c = new Character(load('angou'));
  const t = c.data.techniques;
  check('the three grids are gone', c.data.sheetTabs.filter((x) => /^(techRef|Technique List|AutoTechnique)$/.test(x.name)).length, 0);
  check('every named column of techRef is a technique', t.catalogue.length, 53);
  check('the list opens on what the workbook showed', t.selected, 'Wheelbreaker');
  check('the AutoTechnique draft is Knucklebuster', t.draft.name, 'Knucklebuster');
  check('statuses read off the row under Subschool', t.catalogue.filter((x) => x.status === 'Known').length, 11);
  const w = c.techniqueByName('Wheelbreaker');
  check('prepends', [w.prepend1, w.prepend2], ['Nakano Style', '']);
  check('subschool is the Type column', w.subschool, 'Akashic');
  check('talent pairs keep their sphere', w.combatTalents.slice(0, 2), [{ sphere: 'Open Hand', talent: 'Mystic Fists' }, { sphere: 'Open Hand', talent: 'Godhand' }]);
  check('other cost', w.otherCost, 'Current Heat (Min. 5)');
  // The Technique List tab's own numbers for Wheelbreaker, as the workbook cached them.
  const v = c.techniqueView(w, 'list');
  check('Wheelbreaker complexity 6', v.stats.complexity, 6);
  check('base and total talents', [v.stats.baseText, v.stats.totalText], ['2', '6']);
  check('crafting time 7, effective 5', [v.stats.craftingTime, v.stats.effectiveTime], [7, 5]);
  check('DCs 35 / 26 / 22', [v.stats.craftDC, v.stats.decipherDC, v.stats.learnDC], [35, 26, 22]);
  check('prowess No -- it uses a magic sphere', v.stats.prowessText, 'No');
  check('effective 5: complexity less Adept Initiator', v.stats.effective, 5);
  check('total SP 5', v.stats.totalSp, 5);
  check('the context found Adept Initiator and BAB 20', c.techniqueContext(), { bab: 20, adeptInitiator: 1 });
  // And the AutoTechnique tab's, for Knucklebuster.
  const a = c.techniqueView(t.draft, 'auto');
  check('Knucklebuster complexity 5', a.stats.complexity, 5);
  check('DCs 30 / 25 / 20', [a.stats.craftDC, a.stats.decipherDC, a.stats.learnDC], [30, 25, 20]);
  check('prowess Yes -- no magic sphere', a.stats.prowessText, 'Yes (Martial Focus)');
  check('flags read: instant, versatile 0, signature', [t.draft.instantInitiation, t.draft.versatile, t.draft.signature], [true, 0, true]);
  check('effective 4: 5 + 1 + 0 - 1 - Adept Initiator', a.stats.effective, 4);
  check('the application names the character and the technique',
    a.export.split('\n').slice(0, 2), ['**Character Name:** Angou', '**What Are you Applying for:** the **Nakano Style Counter - Knucklebuster** technique']);
  check('spheres list their talents', /Combat Spheres: Boxing \(Punishing Cross, Reflecting Palm\); Open Hand \(Iron Fist\)/.test(a.export), true);
  check('a 0 Other Cost is not printed', /, 0\n/.test(a.export), false);

  // Prowess: a magic sphere turns it off and raises complexity past two distinct entries.
  const d = normalizeTechnique({ ...t.draft, magicSpheres: ['Destruction', '', '', '', ''] });
  const dv = techniqueStats(d, c.techniqueContext(), 'auto');
  check('three distinct: base 3, +1', [dv.base, dv.complexity, dv.baseText], [3, 7, '3 (+1)']);
  check('prowess off', dv.prowessText, 'No');
  // The list's own discount, when a technique does keep prowess.
  const lv = techniqueStats(normalizeTechnique(t.draft), { bab: 20, adeptInitiator: 1 }, 'list');
  check('list mode: 5 - 1 - 4 - 1 floors at 0', lv.effective, 0);
  check('the discount shows as prowess extra SP when complexity exceeds it',
    techniqueStats(normalizeTechnique({ ...t.draft, others: ['Feat', 'Wild Talent', 'Mythic Path Ability', 'X', 'Y'] }), { bab: 0, adeptInitiator: 0 }, 'list').prowessText.startsWith('Yes (Martial Focus +'), true);
  // Feat among the others counts for complexity's second term but not for base.
  const f = normalizeTechnique({ ...emptyTechnique(), name: 'F', combatSpheres: ['Boxing', '', '', '', ''], others: ['Feat', 'Wild Talents', '', '', ''] });
  const fv = techniqueStats(f, {}, 'list');
  check('base = distinct - feats', [fv.distinct, fv.feats, fv.base], [3, 1, 2]);
  check('complexity counts the feat via the distinct term', fv.complexity, 2);

  // Adding the draft to the list, and round trip.
  c.set('techniques.draft.name', 'Knucklebuster II');
  const added = c.addDraftTechnique('Design Phase');
  check('added under its own name', [added.name, added.status], ['Knucklebuster II', 'Design Phase']);
  check('the list opens on it', c.data.techniques.selected, 'Knucklebuster II');
  check('54 now', c.data.techniques.catalogue.length, 54);
  c.addDraftTechnique('Known');
  check('same name replaces, not duplicates', c.data.techniques.catalogue.filter((x) => x.name === 'Knucklebuster II').length, 1);
  const back = new Character(JSON.parse(JSON.stringify(c.toJSON())));
  check('round-trips through JSON', back.data.techniques.catalogue.length, 54);
  c.removeTechnique('Knucklebuster II');
  check('removed', c.techniqueByName('Knucklebuster II'), null);
  check('every slot on a fresh technique', [emptyTechnique().combatSpheres.length, emptyTechnique().combatTalents.length, emptyTechnique().saves.length, emptyTechnique().descriptions.length],
    [TECHNIQUE_SLOTS.spheres, TECHNIQUE_SLOTS.talents, TECHNIQUE_SLOTS.saves, TECHNIQUE_SLOTS.descriptions]);
  check('a character without the tabs has an empty block', new Character(load('saburo')).data.techniques, { catalogue: [], selected: '', draft: emptyTechnique() });
}

console.log('auto-cooking -- the iron chef dish maker, read from Bryva and cooked for anyone');
{
  const b = new Character(load('bryva'));
  check('the grid is gone', b.data.sheetTabs.some((x) => x.name === 'Auto-Cooking'), false);
  check('the dish as the workbook left it', b.data.cooking, {
    level: 16, chef: '', dishName: '',
    entrees: ['Mycoprotein', 'Red Meat'], flavors: ['Savory', 'Spicy', 'Sweet'], sides: ['Melons', 'Rice'], aroma: ['Fetid'], garnish: ['Ginger'],
  });
  const v = b.cookingView();
  check('duration floor(16/3)+1 = 6 hours', v.hours, 6);
  const text = (name) => v.effects.find((e) => e.name === name)?.text;
  // Level-only numbers match the workbook's cached values exactly.
  check('Mycoprotein +4 Will', text('Mycoprotein'), '+4 bonus to Will saves.');
  check('Red Meat +4 Fort', text('Red Meat'), '+4 bonus to Fortitude saves.');
  check('Rice text', text('Rice'), 'All numerical effects of the recipe are determined as though the iron chef were 3 class levels higher than he actually is.');
  // Where the workbook's COUNTIF ranges had broken to #REF! (and so counted 0),
  // the combos its own Combo Bonus column names apply here: Rice +3 levels, Sweet +2 on Ginger.
  check('Spicy: level + rice*3 = 19 resistance', text('Spicy'), '+19 cold and fire resistance.');
  check('Ginger: 2 + 2 (level 10+) + 2 sweet', text('Ginger'), '+6 alchemical bonus to saving throws against the nauseated and sickened conditions for the duration of the effect.');
  check('Fetid DC 10 + floor(19/2) + 16 = 35', /DC 35\)/.test(text('Fetid')), true);
  check('the post leads with the chef and level', v.export.split('\n')[0], '**Iron Chef Dish**, cooked by Nakano Bryva (iron chef level 16)');
  check('and lists the courses', v.export.split('\n')[1], 'Entrees: Mycoprotein, Red Meat · Flavors: Savory, Spicy, Sweet · Side Dishes: Melons, Rice · Aroma: Fetid · Garnish: Ginger');
  check('one bullet per ingredient', v.export.split('\n').filter((l) => l.startsWith('• ')).length, 9);

  // Anyone can cook: a dish on a character who has no tab, with a level typed in.
  const s = new Character(load('saburo'));
  check('starts empty', s.data.cooking, emptyDish());
  s.set('cooking.level', 7);
  s.set('cooking.entrees.0', 'Fish');
  s.set('cooking.sides.0', 'Carrots');
  s.set('cooking.sides.1', 'Bread');
  const sv = s.cookingView();
  check('3 hours at level 7', sv.hours, 3);
  check('Fish at 7: 1 + floor(7/5) = 2', sv.effects.find((e) => e.name === 'Fish').text, '+2 dodge AC bonus while swimming and competence bonus on Swim checks.');
  check('Carrots with a Fish entree: 2 + 0 + 2', sv.effects.find((e) => e.name === 'Carrots').text, '+4 enhancement bonus to their Wisdom score for the duration of the effect.');
  check('the chef defaults to the character', sv.chef, s.data.identity.name);
  check('blank level uses the character level', cookingDish({ ...emptyDish(), entrees: ['Fowl', ''] }, { level: 12 }).effects[0].text, '+3 bonus to Reflex saves.');
  check('an unknown ingredient is flagged, not dropped', cookingDish({ ...emptyDish(), garnish: ['Truffle'] }).effects[0].unknown, true);
  check('Grapes past 10 gain the immunity clause', /immunity to the dazzled/.test(cookingDish({ ...emptyDish(), sides: ['Grapes', ''] }, { level: 10 }).effects[0].text), true);
  check('and not below', /immunity/.test(cookingDish({ ...emptyDish(), sides: ['Grapes', ''] }, { level: 9 }).effects[0].text), false);
  check('Fetid with Sour says the immunity is off', /\(bonus applied\)\.$/.test(cookingDish({ ...emptyDish(), aroma: ['Fetid'], flavors: ['Sour', '', ''] }, { level: 5 }).effects[1].text), true);
  const back = new Character(JSON.parse(JSON.stringify(s.toJSON())));
  check('round-trips through JSON', back.data.cooking.sides, ['Carrots', 'Bread']);
}

console.log('material casting: the next whole month, counted as DATEDIF counts it');
{
  const w = { materialCasting: true, lastOffering: '2026-01-31' };
  // No 31st in February: DATEDIF counts the month from the 1st of March.
  check('a month-end offering is counted again from the 1st', wealthView(w, new Date(2026, 1, 15), 3).nextMonth, '2026-03-01');
  check('nothing to count without a date', wealthView({ materialCasting: true }, new Date(2026, 1, 15), 3).nextMonth, '');
  check('nor without the switch', wealthView({ lastOffering: '2026-01-31' }, new Date(2026, 1, 15), 3).nextMonth, '');
}

console.log('a date box\'s six-digit year is no date, and a date after today counts nothing');
{
  // A date box lets its year run to 275760; the counts read "2757" off it and came out NaN.
  check('a year that is not four digits is not a date', [isoDay('275760-05-05'), isoDay('20261-05-05'), isoDay(new Date(275760, 4, 5))], ['', '', '']);
  const owing = { materialCasting: true, oathOfOfferings: true, manaPerDay: 10, current: 100 };
  const v = wealthView({ ...owing, lastOffering: '275760-05-05' }, new Date(2026, 9, 11), 16);
  check('so nothing is counted from it, and nothing is NaN', [v.lastOffering, v.days, v.months, v.expected.total, v.after], ['', 0, 0, 0, 100]);
  const f = wealthView({ ...owing, lastOffering: '2026-12-01' }, new Date(2026, 9, 11), 16);
  check('a last offering after today is flagged and counts nothing', [f.future, f.days, f.months, f.expected.total, f.today], [true, 0, 0, 0, '2026-10-11']);
  check('today is not after today', wealthView({ ...owing, lastOffering: '2026-10-11' }, new Date(2026, 9, 11), 16).future, false);
}

console.log('wealth -- the wallet in mana, the offering owed, and the ledger');
{
  const c = new Character(load('saburo'));
  const w = c.data.wealth;
  check('read off the workbook', [w.baseline, w.current, w.oathOfOfferings, w.materialCasting, w.lastOffering, w.manaPerDay, w.sessionMana],
    [16198, 16198, true, true, '2026-08-02', 190, 0]);
  const today = new Date(2026, 7, 17);
  const v = c.wealthView(today);
  check('OoO/day is half the mana a day', v.offeringPerDay, 95);
  check('15 days since the last offering', v.days, 15);
  check('oath: days x OoO/day + floor(session mana / 2)', v.expected.oath, 1425);
  check('casting: no whole month yet', v.expected.casting, 0);
  check('mana after', v.after, 16198 - 1425);
  check('the workbook cached 13 days on the day it was exported', c.wealthView(new Date(2026, 7, 15)).expected.total, 1235);
  // Session mana and the month roll over.
  c.set('wealth.sessionMana', 301);
  check('half the session mana is owed, rounded down', c.wealthView(today).expected.oath, 1425 + 150);
  check('material casting is charged against the caster level, not the character level', [c.casterLevel, c.data.identity.level], [5, 9]);
  check('a whole month costs 10 a caster level', c.wealthView(new Date(2026, 8, 2)).expected.casting, MATERIAL_CASTING_PER_LEVEL * 5);
  check('and the day before it does not', c.wealthView(new Date(2026, 8, 1)).expected.casting, 0);
  check('the day the next month is counted', [c.wealthView(today).nextMonth, c.wealthView(new Date(2026, 8, 2)).nextMonth], ['2026-09-02', '2026-10-02']);
  c.set('wealth.sessionMana', 0);
  // The switches.
  c.set('wealth.oathOfOfferings', false);
  check('no oath, no oath part', c.wealthView(today).expected.oath, 0);
  c.set('wealth.materialCasting', false);
  check('nothing due at all', [c.wealthView(today).due, c.wealthView(today).expected.total], [false, 0]);
  c.set('wealth.oathOfOfferings', true); c.set('wealth.materialCasting', true);

  // Narockro's older block reads too; his own sheet halved the gains since the baseline instead.
  const n = new Character(load('narockro'));
  check('Narockro: baseline, current, 280 a day, no sessions cell', [n.data.wealth.baseline, n.data.wealth.current, n.data.wealth.manaPerDay, n.data.wealth.sessionMana], [38159, 38779, 280, 0]);
  check('gains since baseline', n.wealthView(today).gains, 620);
  // A wallet label with no figure, and no wallet at all.
  check('Angou: label only -> empty wallet', new Character(load('angou')).data.wealth, emptyWealth());
  check('Bryva: no block -> empty wallet', new Character(load('bryva')).data.wealth, emptyWealth());

  // The ledger, and the hooks.
  const e = c.addWealthEntry({ amount: 500, label: 'Session 12', kind: 'session', date: today });
  check('a session line', e, { date: '2026-08-17', label: 'Session 12', amount: 500, kind: 'session' });
  check('the wallet and the session mana move', [c.data.wealth.current, c.data.wealth.sessionMana], [16698, 500]);
  check('and half the reward is now owed', c.wealthView(today).expected.oath, 1425 + 250);
  c.addWealthEntry({ amount: 200, kind: 'spend', label: 'Potions', date: today });
  check('a spend comes off', c.data.wealth.current, 16498);
  check('a spend typed positive is stored negative', c.data.wealth.ledger.at(-1).amount, -200);
  const paid = c.makeOffering(today);
  check('the offering pays what is owed today', paid.amount, -(1425 + 250));
  check('after: balance = mana after, baseline follows, session mana restarts', [c.data.wealth.current, c.data.wealth.baseline, c.data.wealth.lastOffering, c.data.wealth.sessionMana],
    [16498 - 1675, 16498 - 1675, '2026-08-17', 0]);
  check('nothing owed the same day', c.wealthView(today).expected.total, 0);
  check('the ledger has all three lines', c.data.wealth.ledger.map((l) => l.kind), ['session', 'spend', 'offering']);
  c.removeWealthEntry(0);
  check('removing the session line undoes it', [c.data.wealth.current, c.data.wealth.ledger.length], [16498 - 1675 - 500, 2]);
  check('a document saved with the old "sessions" count still reads', new Character({ ...load('saburo'), wealth: { current: 10, sessions: 40 } }).data.wealth.sessionMana, 40);
  check('formulas can read the wallet', c.scope().mana.current, c.data.wealth.current);
  const back = new Character(JSON.parse(JSON.stringify(c.toJSON())));
  check('round-trips through JSON', back.data.wealth.ledger.length, 2);
  check('isoDay reads the workbook stamp and a Date alike', [isoDay('2026-08-02T00:00:00'), isoDay(new Date(2026, 7, 2, 23, 30))], ['2026-08-02', '2026-08-02']);
  check('wealthView on nothing', wealthView(null, today).expected.total, 0);
}

console.log('the tab bar -- an ordered preference, saved with the character');
{
  const c = new Character(load('angou'));
  check('the standard tabs are the standard tabs', DEFAULT_TAB_ORDER,
    ['overview', 'stats', 'lore', 'skills', 'progression', 'features', 'actions', 'altTraining', 'trackers', 'gear']);
  // The bar a character opens on is those tabs *plus its own sub-systems*, so
  // a workbook carrying maneuvers or veils does not land with them hidden in
  // the manager for someone to go and find. See `buildDefaultTabs`.
  const baseLen = DEFAULT_TAB_ORDER.length;
  check('starts on the standard tabs', c.tabOrder().slice(0, baseLen), DEFAULT_TAB_ORDER);
  check('then the systems this character actually has', c.tabOrder().slice(baseLen),
    ['martial', 'magic', 'akashic', 'techniques', 'autoTechnique']);
  check('every one of them is a system it actually uses',
    c.tabOrder().slice(baseLen).filter((k) => !c.systemTabsInUse()[k] && !c.taggedSystemTabs().has(k)), []);
  // A system it does not use stays off until it is asked for.
  check('and nothing it does not', c.tabOrder().includes('cooking'), false);
  c.showTab('crafting');
  check('show appends', c.tabOrder().at(-1), 'crafting');
  c.showTab('crafting');
  check('showing twice does not duplicate', c.tabOrder().filter((k) => k === 'crafting').length, 1);
  c.moveTab('crafting', 0);
  check('move to the front', c.tabOrder()[0], 'crafting');
  c.moveTab('crafting', 3);
  check('move before the third', c.tabOrder().slice(0, 3), ['overview', 'stats', 'crafting']);
  c.moveTab('crafting', c.tabOrder().length);
  check('move past the end goes last', c.tabOrder().at(-1), 'crafting');
  c.hideTab('crafting');
  check('hide removes', c.tabOrder().includes('crafting'), false);
  check('the preference is what is exported', c.toJSON().uiPrefs.tabOrder, c.tabOrder());
  const fresh = new Character({ ...load('saburo'), uiPrefs: {} });
  check('a document without one gets the default', fresh.tabOrder().slice(0, baseLen), DEFAULT_TAB_ORDER);
  check('with its systems after them', fresh.tabOrder().slice(baseLen), ['martial', 'magic', 'akashic']);
  // Hiding has to outrank the default, or a tab put away would come back on
  // the next load and the seeding would be a rule rather than a starting point.
  fresh.hideTab('akashic');
  const reopened = new Character(JSON.parse(JSON.stringify(fresh.toJSON())));
  check('a seeded tab that was hidden stays hidden', reopened.tabOrder().includes('akashic'), false);
  check('and the rest of the bar is untouched', reopened.tabOrder().length, fresh.tabOrder().length);
  // Reset gives back the bar an import would have made, not the bare nine.
  reopened.resetTabOrder();
  check('reset restores the systems too', reopened.tabOrder().includes('akashic'), true);

  // A worksheet's place is keyed by name, so it follows a rename and goes with a delete.
  const tab = c.addSystemTab('Spellbook');
  const idx = c.data.sheetTabs.indexOf(tab);
  c.showTab('sys:Spellbook');
  c.setTabColor('sys:Spellbook', '#6ea8fe');
  c.renameSystemTab(idx, 'Grimoire');
  check('rename carries the bar entry', c.tabOrder().includes('sys:Grimoire') && !c.tabOrder().includes('sys:Spellbook'), true);
  check('rename carries the colour too', c.tabColor('sys:Grimoire'), '#6ea8fe');
  check('and leaves none behind under the old name', c.tabColor('sys:Spellbook'), null);
  c.removeSystemTab(idx);
  check('delete drops the bar entry', c.tabOrder().includes('sys:Grimoire'), false);
  // Otherwise the next worksheet to take the name would inherit the colour.
  check('delete drops the colour', c.tabColor('sys:Grimoire'), null);
}

console.log('sub-systems in use, marked on classes, and the two views of the bar');
{
  const c = new Character(blankDocument({ name: 'Viewy' }));

  // A blank sheet uses nothing -- the two sphere tabs and Crafting included,
  // which is what the ⚙ manager's empty/in-use badges read.
  const inUse = c.systemTabsInUse();
  check('the badge list covers the sphere and crafting tabs too',
    ['martial', 'magic', 'crafting'].every((k) => k in inUse), true);
  check('a blank sheet uses nothing', Object.values(inUse).some(Boolean), false);

  // Data arriving flips a system to in use.
  c.set('training.magic.tradition.name', 'Fey Adept');
  check('a named casting tradition puts Magic Spheres in use', c.systemTabsInUse().magic, true);
  // The sides answer for themselves: a caster is not a practitioner.
  check('and leaves Martial Spheres empty', c.systemTabsInUse().martial, false);
  c.listAdd('crafting.projects', { name: 'Cloak of Resistance', value: 1000 });
  check('a crafting project puts Crafting in use', c.systemTabsInUse().crafting, true);

  // Marking a system on a class lights its tabs before any data exists.
  c.listAdd('classes', {
    name: 'Warlord', hd: 10, bab: 1, goodFort: true, goodRef: true, goodWill: false,
    skillRanks: 4, archetypes: '', levelsOverride: null, systems: [],
  });
  const ci = c.data.classes.length - 1;
  c.toggleClassSystem(ci, 'path-of-war');
  c.toggleClassSystem(ci, 'akashic');
  check('tags land on the class row', c.data.classes[ci].systems, ['path-of-war', 'akashic']);
  check('tags light their tabs', [...c.taggedSystemTabs()].sort(), ['akashic', 'maneuvers']);
  c.toggleClassSystem(ci, 'akashic');
  check('toggling again unmarks', [...c.taggedSystemTabs()], ['maneuvers']);

  // The session view seeds its bar from what is used or marked, and the two
  // views keep their orders apart from then on.
  check('starts in the build view', c.viewMode(), 'build');
  const buildOrder = c.tabOrder();
  c.setViewMode('session');
  check('the session bar carries what is in use or marked',
    ['magic', 'crafting', 'maneuvers'].every((k) => c.tabOrder().includes(k)), true);
  check('and skips the empty systems and the build machinery',
    ['martial', 'vancian', 'akashic', 'stats', 'progression'].some((k) => c.tabOrder().includes(k)), false);
  c.hideTab('lore');
  check('hiding in the session view edits the session bar', c.tabOrder().includes('lore'), false);
  c.setViewMode('build');
  check('the build bar is untouched', c.tabOrder(), buildOrder);
  c.setViewMode('session');
  check('the session bar is remembered, not re-seeded', c.tabOrder().includes('lore'), false);
  c.resetTabOrder();
  check('reset re-seeds the session bar from use', c.tabOrder().includes('lore'), true);
  check('the mode survives a round trip', new Character(c.toJSON()).viewMode(), 'session');

  // A worksheet's place on the session bar follows a rename and goes with a delete.
  const tab = c.addSystemTab('Rituals');
  const idx = c.data.sheetTabs.indexOf(tab);
  c.showTab('sys:Rituals');
  c.renameSystemTab(idx, 'Rites');
  check('rename carries the session bar entry',
    c.tabOrder().includes('sys:Rites') && !c.tabOrder().includes('sys:Rituals'), true);
  c.removeSystemTab(idx);
  check('delete drops the session bar entry', c.tabOrder().includes('sys:Rites'), false);
}

console.log('session quick actions -- damage, healing, and the night\'s rest');
{
  const c = new Character(blankDocument({ name: 'Quick', level: 5 }));
  const max = c.hpState.max;

  c.set('hp.temp', 5);
  const hit = c.applyDamage(8);
  check('temporary hit points absorb first', [hit.fromTemp, c.data.hp.temp, c.data.hp.current], [5, 0, max - 3]);
  c.applyDamage(max);
  check('damage crosses zero -- dying is watched, not clamped', c.data.hp.current < 0, true);

  c.set('hp.current', max - 10);
  c.set('hp.nonlethal', 4);
  const heal = c.applyHealing(6);
  check('healing raises current and erases nonlethal alike',
    [heal.healed, c.data.hp.current, c.data.hp.nonlethal], [6, max - 4, 0]);
  c.applyHealing(100);
  check('healing stops at the maximum', c.data.hp.current, max);

  // Rest refreshes what reads as daily and leaves other rhythms alone.
  const daily = c.addTracker({ name: 'Ki', maxFormula: '5', refresh: 'Daily' });
  const weekly = c.addTracker({ name: 'Favors', maxFormula: '3', refresh: 'per week' });
  c.updateTracker(daily.id, { current: 4 });
  c.updateTracker(weekly.id, { current: 2 });
  check('a new day refreshes the daily pool only', [c.rest('day').trackers,
    c.trackers.find((t) => t.id === daily.id).current,
    c.trackers.find((t) => t.id === weekly.id).current], [1, 0, 2]);

  // The dashboard's reminder list is ordinary list data and survives a round trip.
  c.listAdd('effects', { name: 'Studied Target', note: '+2 vs the marked foe', on: true });
  check('active-effect reminders round-trip',
    new Character(c.toJSON()).data.effects, [{ name: 'Studied Target', note: '+2 vs the marked foe', on: true }]);
}

console.log('buffs -- ticked bonuses riding the condition machinery, dials take formulas');
{
  const c = new Character(blankDocument({ name: 'Buffy', level: 6 }));
  c.listAdd('buffs', {
    name: 'Haste', on: true, attack: 1, damage: 0, ac: 1, saves: 0, skills: 0, initiative: 0, note: '',
  });
  let cs = c.conditionState;
  check('a ticked buff moves the now numbers',
    [cs.changed, cs.adjusted.melee - cs.base.melee, cs.adjusted.ac - cs.base.ac], [true, 1, 1]);
  check('and counts as on', cs.buffsOn, 1);
  c.setItem('buffs', 0, 'on', false);
  cs = c.conditionState;
  check('unticked it moves nothing', [cs.changed, cs.buffsOn], [false, 0]);

  // A dial takes a formula in the tracker sandbox and keeps up with the scope.
  c.setItem('buffs', 0, 'on', true);
  c.setItem('buffs', 0, 'attack', '1 + floor(level / 2)');
  check('a formula dial resolves against the scope', c.data.buffs[0].attackNum, 4);
  check('and lands on the roll numbers', c.conditionState.adjusted.melee - c.conditionState.base.melee, 4);
  c.setItem('buffs', 0, 'attack', 'no_such_name');
  check('a broken dial degrades to 0 with the error on the row',
    [c.data.buffs[0].attackNum, !!c.data.buffs[0].error], [0, true]);

  // Buffs and conditions add up in the same totals.
  c.setItem('buffs', 0, 'attack', 2);
  c.data.conditions = { Shaken: true };
  c.recompute();
  check('a +2 buff and shaken (−2) cancel on attacks',
    c.conditionState.adjusted.melee - c.conditionState.base.melee, 0);

  // A buff's note is prose: a {name = expr} written there is a definition the
  // whole sheet reads by name -- and it stands whether the buff is ticked.
  c.setItem('buffs', 0, 'note', '{deathgrip.dmg.max = 2 * (1 + level)}');
  check('a note definition lands in the inline names', c.inlineNames['deathgrip.dmg.max'], 14);
  c.setItem('buffs', 0, 'on', false);
  check('and stands while the buff is off', c.inlineNames['deathgrip.dmg.max'], 14);
}

console.log('energy drain -- the full scope of a negative level');
{
  const c = new Character(blankDocument({ name: 'Drained', level: 5 }));
  c.data.conditions = { 'Energy Drain': 2 };
  c.recompute();
  const cs = c.conditionState;
  check('cumulative −1 on attacks, CMB, CMD, saves, skills and ability checks',
    [cs.delta.melee, cs.delta.cmb, cs.delta.cmd, cs.delta.fortitude, cs.delta.skills, cs.delta.abilityChecks],
    [-2, -2, -2, -2, -2, -2]);
  check('−5 total hit points per level', cs.delta.hp, -10);
  const info = conditionInfo('Energy Drain');
  check('the notes carry the level-dependent, no-lost-spells and death clauses',
    info.notes.some((n) => /level-dependent/.test(n))
    && info.notes.some((n) => /no prepared spells/.test(n))
    && info.notes.some((n) => /dies/.test(n)), true);
}

console.log('maneuver notes -- the player\'s line under a readied maneuver');
{
  const c = new Character(blankDocument({ name: 'Blade', level: 5 }));
  c.listAdd('maneuvers.disciplines', { name: 'Golden Lion', known: ['Demoralizing Roar'] });
  c.setManeuverNote('maneuvers.disciplines.0', 'Demoralizing Roar', 'Allies move {5 * floor(level / 2)} ft.');
  check('the note is stored by name',
    c.data.maneuvers.disciplines[0].notes['Demoralizing Roar'], 'Allies move {5 * floor(level / 2)} ft.');
  check('and survives a round trip',
    new Character(c.toJSON()).data.maneuvers.disciplines[0].notes['Demoralizing Roar'],
    'Allies move {5 * floor(level / 2)} ft.');
  c.setManeuverNote('maneuvers.disciplines.0', 'Demoralizing Roar', '   ');
  check('an emptied note is removed, not stored blank',
    'Demoralizing Roar' in c.data.maneuvers.disciplines[0].notes, false);

  /*
   * The cells beside the description. The bundled catalogue fills in only the
   * type -- the rest is a publisher's rules text -- so on this discipline the
   * action, range, target, duration and save are the player's to write, and
   * they read {…} the way the description always has.
   */
  const disc = () => c.data.maneuvers.disciplines[0];
  check('nothing written yet', maneuverIsWritten(maneuverOwn(disc(), 'Demoralizing Roar')), false);
  c.setManeuverField('maneuvers.disciplines.0', 'Demoralizing Roar', 'action', 'Standard');
  c.setManeuverField('maneuvers.disciplines.0', 'Demoralizing Roar', 'range', '{= 5 * level} ft.');
  c.setManeuverField('maneuvers.disciplines.0', 'Demoralizing Roar', 'save', 'Will');
  check('a cell is stored under its own key',
    disc().notes['Demoralizing Roar'],
    { action: 'Standard', range: '{= 5 * level} ft.', save: 'Will' });
  check('the player wrote just those three',
    maneuverOwn(disc(), 'Demoralizing Roar'),
    {
      type: '', action: 'Standard', range: '{= 5 * level} ft.', target: '',
      duration: '', save: 'Will', dc: '', text: '',
    });
  // ...and reading it back lays the catalogue's type underneath them.
  check('the card reads them over the catalogue',
    maneuverDetails(disc(), 'Demoralizing Roar'),
    {
      type: 'Boost', action: 'Standard', range: '{= 5 * level} ft.', target: '',
      duration: '', save: 'Will', dc: '', text: '',
    });
  check('something is written now', maneuverIsWritten(maneuverOwn(disc(), 'Demoralizing Roar')), true);
  check('the cells round-trip',
    maneuverDetails(new Character(c.toJSON()).data.maneuvers.disciplines[0], 'Demoralizing Roar').range,
    '{= 5 * level} ft.');
  // Every cell is prose, so a formula in one is a formula the sheet knows about.
  check('a formula in a cell is collected',
    c.proseSources().some((f) => f.path === 'maneuver:0:range:Demoralizing Roar'), true);
  // The audit says where a formula was written, and a name with a colon in it
  // ("Lesson I: Balance") must not lose half of itself to the path separator.
  check('the audit names the cell it came from',
    describeSource('maneuver:0:range:Lesson I: Balance'), 'Lesson I: Balance, its range');
  check('and the description by its own name',
    describeSource('maneuverNote:0:Lesson I: Balance'), 'Lesson I: Balance, its description');

  // A field that is not one of the cells is refused rather than invented.
  c.setManeuverField('maneuvers.disciplines.0', 'Demoralizing Roar', 'flavour', 'loud');
  check('an unknown field writes nothing', 'flavour' in disc().notes['Demoralizing Roar'], false);

  /*
   * A description on its own is still stored as the bare string it always was,
   * so a character who never opens the other cells round-trips unchanged.
   */
  c.setManeuverNote('maneuvers.disciplines.0', 'Roar of Command', 'Allies gain {2 + int.mod}');
  check('description alone stays a plain string',
    typeof disc().notes['Roar of Command'], 'string');
  check('and still reads back as an entry',
    maneuverDetails(disc(), 'Roar of Command').text, 'Allies gain {2 + int.mod}');
  c.setManeuverField('maneuvers.disciplines.0', 'Roar of Command', 'duration', '1 round');
  check('a second cell promotes it to a record',
    disc().notes['Roar of Command'],
    { duration: '1 round', text: 'Allies gain {2 + int.mod}' });
  check('the description keeps its own source name',
    c.proseSources().some((f) => f.path === 'maneuverNote:0:Roar of Command'), true);

  // Emptying the last cell takes the whole entry with it.
  for (const f of ['action', 'range', 'save']) {
    c.setManeuverField('maneuvers.disciplines.0', 'Demoralizing Roar', f, '');
  }
  check('an entry with nothing left is dropped',
    'Demoralizing Roar' in disc().notes, false);
}

console.log('maneuvers from a pack -- the catalogue fills the cells, the sheet writes over them');
{
  /*
   * A discipline somebody wrote in the Extensions manager, carrying the cells
   * the bundled Path of War catalogue is not allowed to (its rules text is a
   * publisher's). What a player writes on their own sheet sits over the top,
   * cell by cell, and is the only thing ever saved with the character -- so a
   * corrected pack reaches every sheet, including the ones already in play.
   */
  setManeuverCatalogue({
    disciplines: [{
      name: 'Iron Tortoise',
      entries: [
        {
          level: 1, kind: 'maneuver', name: 'Shield Slam', type: 'Strike',
          action: 'Standard', range: 'Melee attack', save: 'Fortitude',
          text: 'Slams for {= level}d6.',
        },
        { level: 1, kind: 'stance', name: 'Wall of Iron', type: 'Stance' },
      ],
    }],
  });
  const c = new Character(blankDocument({ name: 'Turtle', level: 6 }));
  c.listAdd('maneuvers.disciplines', { name: 'Iron Tortoise', known: ['Shield Slam'] });
  const disc = () => c.data.maneuvers.disciplines[0];
  const entry = (n) => disc().entries.find((e) => e.name === n);

  check('the pack fills the card', maneuverDetails(disc(), 'Shield Slam'), {
    type: 'Strike', action: 'Standard', range: 'Melee attack', target: '',
    duration: '', save: 'Fortitude', dc: '', text: 'Slams for {= level}d6.',
  });
  check('and the row it was built from carries them too',
    entry('Shield Slam').action, 'Standard');
  check('but the player has written nothing',
    maneuverIsWritten(maneuverOwn(disc(), 'Shield Slam')), false);
  check('a pack formula resolves against the character',
    c.renderProse(maneuverDetails(disc(), 'Shield Slam').text)
      .map((s) => (s.kind === 'text' ? s.text : s.value)).join(''),
    'Slams for 6d6.');

  // A ruling at the table: one cell, and only that cell, becomes the player's.
  c.setManeuverField('maneuvers.disciplines.0', 'Shield Slam', 'action', 'Swift');
  check('only the cell written is stored', disc().notes['Shield Slam'], { action: 'Swift' });
  check('the card shows it over the pack',
    maneuverDetails(disc(), 'Shield Slam').action, 'Swift');
  check('the cells beside it still come from the pack',
    maneuverDetails(disc(), 'Shield Slam').range, 'Melee attack');
  check('and the character carries no copy of them',
    JSON.stringify(new Character(c.toJSON()).data.maneuvers.disciplines[0].notes),
    '{"Shield Slam":{"action":"Swift"}}');

  // Clearing it hands the cell back rather than leaving a hole.
  c.setManeuverField('maneuvers.disciplines.0', 'Shield Slam', 'action', '');
  check('clearing it falls back to the pack',
    maneuverDetails(disc(), 'Shield Slam').action, 'Standard');
  check('and the entry is gone entirely', 'Shield Slam' in disc().notes, false);

  // A pack that corrects itself reaches a sheet already in play.
  setManeuverCatalogue({
    disciplines: [{
      name: 'Iron Tortoise',
      entries: [{
        level: 1, kind: 'maneuver', name: 'Shield Slam', type: 'Strike',
        action: 'Swift', range: 'Melee attack', save: 'Fortitude',
        text: 'Slams for {= level}d8.',
      }],
    }],
  });
  c.recompute();
  check('a corrected pack corrects the sheet',
    maneuverDetails(disc(), 'Shield Slam').text, 'Slams for {= level}d8.');

  // Put the real catalogue back for whatever runs after this.
  setManeuverCatalogue(catalogue);

  // A prepared spell's note is prose data too, and survives the round trip.
  c.listAdd('vancian.prepared', {
    prepUsed: '', classLevel: 'Ora 1', name: 'Cure Light Wounds', uses: 2, used: 0,
    note: 'heals {1 + min(5, level)}d8',
  });
  check('a spell note round-trips',
    new Character(c.toJSON()).data.vancian.prepared.at(-1).note, 'heals {1 + min(5, level)}d8');
}

console.log('buff extra bonuses -- targets past the six dials');
{
  const c = new Character(blankDocument({ name: 'Shifter', level: 6 }));
  const buff = (bonuses) => {
    c.data.buffs = [{
      name: 'Test', on: true, attack: 0, damage: 0, ac: 0, saves: 0, skills: 0, initiative: 0,
      note: '', bonuses,
    }];
    c.recompute();
    return c.conditionState;
  };

  // Plain channels: CMB, CMD, one save, the display-level DC and essence.
  let cs = buff([{ target: 'cmb', value: 2 }, { target: 'cmd', value: 3 },
    { target: 'reflex', value: 4 }, { target: 'dc', value: 1 }, { target: 'essence', value: 2 }]);
  check('cmb, cmd and a single save move',
    [cs.delta.cmb, cs.delta.cmd, cs.delta.reflex, cs.delta.fortitude], [2, 3, 4, 0]);
  check('dc and essence ride as display deltas', [cs.delta.dc, cs.delta.essence, cs.changed], [1, 2, true]);
  check('a lone buff names itself, not conditions', cs.sources, 'buffs');
  c.data.conditions = { Shaken: true };
  c.recompute();
  check('with a condition too, both are named', c.conditionState.sources, 'conditions and buffs');
  c.data.buffs = [];
  c.recompute();
  check('conditions alone name conditions', c.conditionState.sources, 'conditions');
  c.data.conditions = {};

  // An ability score cascades through its modifier (blank sheet: Str 10, melee off Str).
  cs = buff([{ target: 'str', value: 4 }]);
  check('+4 Str is +2 melee and +2 CMB through the modifier',
    [cs.delta.melee, cs.delta.cmb, cs.scores.str], [2, 2, 14]);

  // Size: +1 true step larger moves the four numbers a step moves.
  cs = buff([{ target: 'size', value: 1 }]);
  check('one size larger: −1 attack and AC, +1 CMB and CMD',
    [cs.delta.melee, cs.delta.ac, cs.delta.cmb, cs.delta.cmd], [-1, -1, 1, 1]);
  check('and the dice walk one step', cs.sizeSteps, 1);

  // Within a type only the largest counts; true and effective stack together.
  c.data.buffs = [
    { name: 'A', on: true, attack: 0, damage: 0, ac: 0, saves: 0, skills: 0, initiative: 0, note: '', bonuses: [{ target: 'size', value: 1 }] },
    { name: 'B', on: true, attack: 0, damage: 0, ac: 0, saves: 0, skills: 0, initiative: 0, note: '', bonuses: [{ target: 'size', value: 2 }, { target: 'sizeEffective', value: 1 }] },
  ];
  c.recompute();
  cs = c.conditionState;
  check('two true increases take the largest, the effective stacks on top',
    [cs.delta.melee, cs.delta.cmd, cs.sizeSteps], [-2, 2, 3]);

  // An effective increase reaches the dice alone.
  cs = buff([{ target: 'sizeEffective', value: 1 }]);
  check('effective size: dice step, the four numbers stand',
    [cs.delta.melee, cs.delta.ac, cs.delta.cmb, cs.delta.cmd, cs.sizeSteps], [0, 0, 0, 0, 1]);

  // The Colossal cap binds everything: modifiers and dice both run off the
  // capped steps, so an absurd row still reads as Colossal.
  c.data.identity.size = 'Huge';
  cs = buff([{ target: 'size', value: 4 }, { target: 'sizeEffective', value: 3 }]);
  // Huge -2 to Colossal -8: the modifier's own change, which doubles past Large.
  check('a Huge character stops at Colossal in numbers and dice alike',
    [cs.delta.melee, cs.delta.ac, cs.delta.cmb, cs.delta.cmd, cs.sizeSteps], [-6, -6, 6, 6, 2]);
  c.data.identity.size = 'Medium';
  cs = buff([{ target: 'size', value: 500 }]);
  check('a +500 row is four steps from Medium, everywhere -- Colossal at -8',
    [cs.delta.melee, cs.delta.ac, cs.delta.cmb, cs.delta.cmd, cs.sizeSteps], [-8, -8, 8, 8, 4]);
  cs = buff([{ target: 'size', value: -2 }]);
  check('and down: Medium to Tiny is +2, doubled from the +1 of Small, as Size Change says',
    [cs.delta.melee, cs.delta.ac, cs.delta.cmd], [2, 2, -2]);

  // {size} reads the true size after buffs -- and only the true size: the
  // stacking and effective kinds change what a character counts as, not what
  // it is, which is the wraps' own distinction.
  cs = buff([{ target: 'size', value: 2 }, { target: 'sizeEffective', value: 1 }, { target: 'sizeStacking', value: 1 }]);
  check('a formula\'s size follows the true rows alone', c.scope().size, 'Huge');
  check('and the ladder caps it',
    (() => { c.data.buffs[0].bonuses[0].value = 20; c.recompute(); return c.scope().size; })(), 'Colossal');
  c.data.buffs[0].on = false;
  c.recompute();
  check('unticked, the size comes home', c.scope().size, 'Medium');
  c.data.identity.size = 'Medium';
  cs = buff([{ target: 'size', value: 3 }, { target: 'sizeEffective', value: 3 }]);
  check('from Medium, true and effective together stop at Colossal', cs.sizeSteps, 4);

  // Wraps of suppressed size: the item's own example. Kinetic form (Large)
  // plus enlarge person written as stacking: the wearer becomes Large in
  // fact, but is Huge for attack, AC, CMB, CMD and weapon dice -- which is
  // exactly the sheet's true-size bundle, so both steps land there.
  c.data.buffs = [
    { name: 'Kinetic Form', on: true, attack: 0, damage: 0, ac: 0, saves: 0, skills: 0, initiative: 0, note: '', bonuses: [{ target: 'size', value: 1 }] },
    { name: 'Enlarge Person (wraps)', on: true, attack: 0, damage: 0, ac: 0, saves: 0, skills: 0, initiative: 0, note: '', bonuses: [{ target: 'sizeStacking', value: 1 }] },
  ];
  c.recompute();
  cs = c.conditionState;
  check('with the wraps, the stacking row sums with the largest true one',
    [cs.delta.melee, cs.delta.ac, cs.delta.cmb, cs.delta.cmd, cs.sizeSteps], [-2, -2, 2, 2, 2]);
  check('and the cap still holds a stack of them',
    (() => { c.data.buffs[1].bonuses[0].value = 9; c.recompute(); return c.conditionState.sizeSteps; })(), 4);
  c.recompute();

  // Speed is flat feet, applied before a condition's halving.
  c.data.identity.speeds = [{ type: 'Land', base: 30, bonus: 0 }];
  cs = buff([{ target: 'speed', value: 10 }]);
  check('+10 ft on a 30 ft move', cs.speeds[0].adjusted, 40);
  c.data.conditions = { Entangled: true };
  c.recompute();
  cs = c.conditionState;
  check('the bonus goes on before entangled halves', cs.speeds[0].adjusted, 20);
  c.data.conditions = {};

  // A bonus value takes a formula, and a broken one lands on the row.
  cs = buff([{ target: 'cmd', value: '1 + floor(level / 3)' }]);
  check('a formula bonus resolves', cs.delta.cmd, 3);
  cs = buff([{ target: 'cmd', value: 'no_such' }]);
  check('a broken bonus degrades to 0 with the error kept',
    [cs.delta.cmd, !!c.data.buffs[0].bonuses[0].valueError, !!c.data.buffs[0].error], [0, true, true]);
}

console.log('size changes walk the official damage-dice chart');
{
  const step = (n, d, s, size = 'Medium') => {
    const r = stepDamageDice(n, d, s, size);
    return r ? `${r[0]}${r[1] > 1 ? `d${r[1]}` : ''}` : null;
  };
  // The enlarge/reduce table's own values.
  check('1d6 up from Medium (1d6 or less: one step)', step(1, 6, 1), '1d8');
  check('1d8 up from Medium (two steps)', step(1, 8, 1), '2d6');
  check('2d6 up from Medium (greatsword enlarged)', step(2, 6, 1), '3d6');
  check('1d4 up from Small (small size: one step)', step(1, 4, 1, 'Small'), '1d6');
  check('1d8 down from Medium (1d8 or less: one step)', step(1, 8, -1), '1d6');
  check('2d6 down from Medium (medium size: one step)', step(2, 6, -1), '1d10');
  // The FAQ's own remap examples.
  check('10d6 reads as 8d8, then two steps up', step(10, 6, 1), '12d8');
  check('5d8 reads as 6d6, then two steps up', step(5, 8, 1), '8d6');
  check('2d4 reads as 1d8', step(2, 4, 1), '2d6');
  check('3d4 reads as 2d6', step(3, 4, 1), '3d6');
  check('1d12 reads as 2d6', step(1, 12, 1), '3d6');
  check('2d10 up is 4d8 regardless of size', step(2, 10, 1, 'Small'), '4d8');
  check('2d10 down is 2d8 regardless of size', step(2, 10, -1, 'Small'), '2d8');
  // Multi-step changes read each step's own size and dice.
  check('1d6 up twice from Medium: 1d8 then 2d6', step(1, 6, 2), '2d6');
  check('the chart floors at 1', step(1, 2, -2), '1');
  check('an unknown die is left alone', stepDamageDice(2, 3, 1), null);
  // A map steps per component, and a flat 1 lands in flat.
  check('a mixed map steps each part on its own (1d8 → 2d6, 1d6 → 1d8)',
    stepDiceMap({ 8: 1, 6: 1 }, 1, 'Medium'), { dice: { 6: 2, 8: 1 }, flat: 0 });
  check('stepping down to the flat 1', stepDiceMap({ 2: 1 }, -1, 'Medium'), { dice: {}, flat: 1 });

  // And on a weapon: a size buff steps the dice in the d20 copy.
  const c = new Character(blankDocument({ name: 'Big', level: 6 }));
  c.listAdd('equipment.weapons', {
    name: 'Greatsword', attackType: 'Melee', dice: '2d6', damageAbility: 'Str', abilityMult: 1.5,
    miscDamage: 0, miscAttack: 0, enhancement: 0, critRange: 19, critMult: 'x2',
    damageType: '', groups: [], special: '', size: '', range: '', handedness: '',
    familiarity: '', ammunition: '', weight: 0, price: 0, attackOffset: 0,
  });
  c.data.buffs = [{
    name: 'Enlarge', on: true, attack: 0, damage: 0, ac: 0, saves: 0, skills: 0, initiative: 0,
    note: '', bonuses: [{ target: 'size', value: 1 }],
  }];
  c.recompute();
  const spec = rollSpec(c.data, 'weapon', 0, c.conditionState);
  const dmg = spec.rolls.find((r) => r.label === 'Damage');
  check('an enlarged greatsword rolls 3d6', dmg.formula.startsWith('3d6'), true);
}

console.log('skill misc accepts formulas and named values');
{
  const c = new Character(load('nico'));   // the vigilante
  const idx = c.data.skills.findIndex((s) => s.name === 'Bluff');
  const bluff = () => c.data.skills[idx];
  const base = bluff().bonus - (Number(bluff().offset) || 0);   // bonus without misc
  const intMod = c.data.abilities.int.mod;                      // Int 37 -> +13

  // Plain integers still work, including negatives.
  c.setItem('skills', idx, 'offset', 3);
  check('integer misc', bluff().bonus, base + 3);
  c.setItem('skills', idx, 'offset', -2);
  check('negative misc', bluff().bonus, base - 2);

  // An ability modifier by name.
  c.setItem('skills', idx, 'offset', 'int.mod');
  check('int.mod as misc', bluff().bonus, base + intMod);
  check('resolved value exposed', bluff().miscResolved, intMod);
  check('no error', bluff().miscError, null);

  // …and it follows Int live. Bluff itself is Int-keyed for Nico (Clever
  // Wordplay), so +2 Int moves the total by +2: +1 ability, +1 misc.
  c.setBuild('int', 'inherent', 2);
  check('misc follows Int', bluff().miscResolved, intMod + 1);
  check('total moves by ability + misc', bluff().bonus, base + intMod + 2);
  c.setBuild('int', 'inherent', 0);

  // A name defined in prose (Skill Familiarity social talent).
  c.setClassFeature('Vigilante', 1, 'Features',
    'Skill Familiarity: {skill_familiarity = 4 + floor(level / 5)}');
  check('name defined', c.inlineNames.skill_familiarity, 4 + Math.floor(15 / 5));
  c.setItem('skills', idx, 'offset', 'skill_familiarity');
  check('named misc', bluff().bonus, base + 7);
  c.set('identity.level', 20);
  check('named misc follows level through the name', bluff().miscResolved, 8);
  c.set('identity.level', 15);

  // Arithmetic and functions.
  c.setItem('skills', idx, 'offset', 'skill_familiarity + floor(level / 2)');
  check('compound formula', bluff().miscResolved, 7 + 7);

  // Errors are reported, never thrown, and excluded from the total.
  c.setItem('skills', idx, 'offset', 'no_such_thing');
  check('unknown name flagged', typeof bluff().miscError, 'string');
  check('and contributes nothing', bluff().bonus, base);
  check('audit lists the misc formula', c.audit().some((a) => a.id === `skill-misc-${idx}` && a.status === 'error'), true);

  // Skills cannot be read by names (no cycles between the two).
  c.setClassFeature('Vigilante', 2, 'Features', '{peek = skill.bluff}');
  check('names cannot read skill totals', c.inlineErrors.some((e) => e.name === 'peek'), true);
  c.setClassFeature('Vigilante', 2, 'Features', '');

  // Skill misc formulas that read *another* skill are also refused —
  // the misc scope is taken before skill totals exist for this cycle.
  c.setItem('skills', idx, 'offset', 'skill.diplomacy');
  check('misc reads stale-or-missing skill values as an error or 0, not a cycle',
    bluff().miscError !== undefined, true);

  c.setItem('skills', idx, 'offset', 0);
  c.setClassFeature('Vigilante', 1, 'Features', '');
  check('restored', bluff().bonus, base);
}

console.log('forwarded bonuses -- a rule written once, added everywhere it applies');
{
  const { tokenize } = await import('../app/js/inline.js');

  // Grammar. The new form has to earn its place without moving any of the old
  // ones: a definition is still a definition and a comparison is still a
  // comparison, whatever punctuation they happen to contain.
  const push = tokenize('{skill.bluff += 4}')[0];
  check('push token', push.kind, 'push');
  check('push target', push.targets, ['skill.bluff']);
  check('push expr', push.expr, '4');
  check('push sign', push.sign, 1);
  check('a penalty', tokenize('{ac.total -= 2}')[0].sign, -1);
  check('several destinations at once',
    tokenize('{skill.bluff, skill.diplomacy += level}')[0].targets, ['skill.bluff', 'skill.diplomacy']);
  check('the long spelling means the same', tokenize('{target.skill.bluff = 4}')[0].targets, ['skill.bluff']);
  check('and is still a push', tokenize('{target.skill.bluff = 4}')[0].kind, 'push');
  check('a definition is still a definition', tokenize('{qi.max = wis.mod + level}')[0].kind, 'define');
  check('">=" is not an operator here', tokenize('{= a >= 3}')[0].kind, 'value');
  check('"a + b = c" is still a value', tokenize('{a + b = c}')[0].kind, 'value');

  const c = new Character(load('nico'));   // the vigilante, and Social Grace
  const level = Number(c.data.identity.level) || 0;
  const skill = (name) => c.data.skills.find((s) => s.name === name);
  const bluffBase = skill('Bluff').bonus;
  const bluffMiscBase = skill('Bluff').miscResolved;
  const diploBase = skill('Diplomacy').bonus;
  const willBase = c.data.saves.will.total;
  const acBase = c.data.defenses.ac;
  const touchBase = c.data.defenses.touch;
  const meleeBase = c.data.attack.totalMelee;
  const initBase = c.data.hp.initiative;
  const hpBase = c.hpMax;

  // The rule as it is actually written: one sentence in the feature that
  // grants it, naming the skills it was taken for.
  c.setClassFeature('Vigilante', 1, 'Features',
    'Mythic Social Grace {skill.bluff, skill.diplomacy += if(level >= 4, 4 + if(level >= 8, level, 0), 0)}');
  const grace = 4 + level;
  check('one token, two skills', [skill('Bluff').bonus, skill('Diplomacy').bonus],
    [bluffBase + grace, diploBase + grace]);
  check('the amount is exposed on the row', skill('Bluff').forwarded, grace);
  check('and the Misc column still says what was typed', skill('Bluff').miscResolved, bluffMiscBase);
  check('the destination knows where it came from',
    c.forwardedInto('skill.bluff').from.map((f) => f.value), [grace]);
  check('and by what rule', c.forwardedInto('skill.bluff').from[0].expr,
    'if(level >= 4, 4 + if(level >= 8, level, 0), 0)');

  // It is a rule, not a number, so it moves when the character does.
  c.set('identity.level', 3);
  check('nothing below the level it starts at', skill('Bluff').forwarded, 0);
  check('and nothing shown at the destination either', c.forwardedInto('skill.bluff'), null);
  c.set('identity.level', 6);
  check('the first step', skill('Bluff').forwarded, 4);
  c.set('identity.level', level);

  // Every other kind of destination, including the ones totalled before the
  // prose that feeds them is read.
  c.setClassFeature('Vigilante', 2, 'Features',
    'Steady {saves.will += 2} {ac += 1} {attack.melee -= 1} {initiative += 3} {hp.total += level}');
  check('a save', c.data.saves.will.total, willBase + 2);
  check('AC, and the family reaches touch as well',
    [c.data.defenses.ac, c.data.defenses.touch], [acBase + 1, touchBase + 1]);
  check('an attack, downwards', c.data.attack.totalMelee, meleeBase - 1);
  check('initiative', c.data.hp.initiative, initBase + 3);
  check('max hit points', c.hpMax, hpBase + level);

  // Recomputing must be a fixed point: the second pass reuses the amounts the
  // first arrived at, so nothing climbs by repeating the sum.
  const settled = [skill('Bluff').bonus, c.data.saves.will.total, c.data.defenses.ac, c.hpMax];
  c.recompute(); c.recompute(); c.recompute();
  check('recompute settles',
    [skill('Bluff').bonus, c.data.saves.will.total, c.data.defenses.ac, c.hpMax], settled);

  // ...and so must saving and reopening. The saved document carries the moved
  // totals, so a reconciliation offset that swallowed a forwarded bonus would
  // add it again on every load and the sheet would drift a little each time.
  let again = c;
  for (let i = 0; i < 3; i++) again = new Character(again.toJSON());
  check('and so does reopening the document',
    [again.data.skills.find((s) => s.name === 'Bluff').bonus, again.data.saves.will.total,
      again.data.defenses.ac, again.hpMax], settled);

  // Two features aimed at the same number both count, and both are findable.
  c.setClassFeature('Vigilante', 3, 'Features', 'Resolve {saves.will += 1}');
  check('bonuses stack', c.data.saves.will.total, willBase + 3);
  check('and each is named', c.forwardedInto('saves.will').from.length, 2);

  // A bonus may be written in terms of a name the character defines.
  c.setClassFeature('Vigilante', 4, 'Features',
    'Familiarity {skill_familiarity = 4 + floor(level / 5)} {skill.stealth += skill_familiarity}');
  check('a bonus can read a name', c.forwardedInto('skill.stealth').total, 4 + Math.floor(level / 5));

  // Nowhere to land. Two different mistakes, told apart, and neither thrown.
  c.setClassFeature('Vigilante', 5, 'Features', '{skill.bluf += 3} {caster.level += 1}');
  const misdirected = c.formulaProblems().filter((p) => p.kind === 'misdirected');
  check('both are reported', misdirected.length, 2);
  check('a misspelt destination',
    /is not something a bonus can be forwarded to/.test(
      misdirected.find((p) => /bluf/.test(p.name)).detail), true);
  check('a readable value with nowhere to put a bonus',
    /you can read, but the sheet has nowhere to put a bonus/.test(
      misdirected.find((p) => /caster/.test(p.name)).detail), true);
  check('and neither one moves a number', skill('Bluff').forwarded, grace);

  // A formula that does not work is reported against where it is written.
  c.setClassFeature('Vigilante', 6, 'Features', '{saves.reflex += floor(}');
  check('a broken bonus is caught, not thrown',
    c.contributions.errors.some((e) => e.path === 'feature:Vigilante:6:Features'), true);

  for (const lvl of [1, 2, 3, 4, 5, 6]) c.setClassFeature('Vigilante', lvl, 'Features', '');
  check('removing the rules puts every number back',
    [skill('Bluff').bonus, c.data.saves.will.total, c.data.defenses.ac,
      c.data.attack.totalMelee, c.data.hp.initiative, c.hpMax],
    [bluffBase, willBase, acBase, meleeBase, initBase, hpBase]);
}

console.log('forwarded bonuses -- ability scores, bonus types, and the note beside a resource');
{
  const { tokenize } = await import('../app/js/inline.js');

  check('a bonus can name its type', tokenize('{str.score += 2 as size}')[0].type, 'size');
  check('and the type is not part of the expression', tokenize('{str.score += 2 as size}')[0].expr, '2');
  check('the type belongs to the whole token, not one destination',
    tokenize('{skill.bluff, skill.diplomacy += level as morale}')[0].type, 'morale');
  check('a penalty can be typed too', tokenize('{ac -= 2 as size}')[0].sign, -1);
  check('untyped is the default', tokenize('{str.score += 2}')[0].type, '');
  check('"as" outside a bonus is just text', tokenize('{= a as b}')[0].kind, 'value');

  const c = new Character(load('narockro'));   // the kineticist, and Burn
  const str = () => c.data.abilities.str.score;
  const strBase = str();
  const meleeBase = c.data.attack.totalMelee;
  const cmdBase = c.data.defenses.cmd;
  const climbBase = c.data.skills.find((s) => s.name === 'Climb').bonus;
  const carryBase = c.data.carry.heavy;

  // An ability score is not a total but the thing a dozen totals are built
  // from, so one bonus has to move all of them without naming any.
  c.setClassFeature('Legendary Kineticist', 1, 'Features', 'Overflow {str.score += 4}');
  check('the score moves', str(), strBase + 4);
  check('and so does everything built on it',
    [c.data.attack.totalMelee, c.data.defenses.cmd,
      c.data.skills.find((s) => s.name === 'Climb').bonus],
    [meleeBase + 2, cmdBase + 2, climbBase + 2]);
  check('carrying capacity included', c.data.carry.heavy > carryBase, true);
  check('the build columns still add up to what they add up to',
    c.data.statsBuild.str.resolved.total, strBase);

  // Reopening must not drift: the imported totals were saved with the bonus in
  // them, and an offset that swallowed it would leave the rule doing nothing.
  let again = c;
  for (let i = 0; i < 3; i++) again = new Character(again.toJSON());
  check('and reopening the document keeps it',
    [again.data.abilities.str.score, again.data.attack.totalMelee, again.data.defenses.cmd],
    [strBase + 4, meleeBase + 2, cmdBase + 2]);

  // Types. Two of a kind do not stack; the largest wins and the loser stays on
  // the list, because it is the reason the winner is not adding to it.
  c.setClassFeature('Legendary Kineticist', 2, 'Features',
    'Kinetic form {str.score += 2 as size} Enlarge {str.score += 4 as size} '
    + 'Rage {str.score += 4 as morale} Trait {str.score += 1}');
  check('largest of each type, and untyped all of them', str(), strBase + 4 + 4 + 4 + 1);
  const into = c.forwardedInto('str.score');
  check('every bonus is still listed', into.from.length, 5);
  check('and the superseded one says so',
    into.from.filter((f) => !f.counts).map((f) => [f.value, f.type]), [[2, 'size']]);
  check('a penalty of a type is not the same slot as a bonus of it', (() => {
    c.setClassFeature('Legendary Kineticist', 3, 'Features', '{str.score -= 1 as size}');
    const v = str();
    c.setClassFeature('Legendary Kineticist', 3, 'Features', '');
    return v;
  })(), strBase + 4 + 4 + 4 + 1 - 1);
  c.setClassFeature('Legendary Kineticist', 2, 'Features', '');

  // The note beside a resource is where a rule that scales with it belongs.
  // It may not define a name -- it is read after the trackers it reads -- but
  // a bonus is not a name.
  c.setClassFeature('Legendary Kineticist', 1, 'Features', '');
  c.addTracker({ name: 'Burn', maxFormula: '3 + con.mod' });
  c.updateTracker('burn', { note: 'Overflow {str.score += if(self.current >= 3, 2, 0) as size}' });
  c.updateTracker('burn', { current: 0 });
  check('below the threshold, nothing', str(), strBase);
  c.updateTracker('burn', { current: 5 });
  check('over it, the bonus', str(), strBase + 2);
  check('and it is named by where it was written',
    c.forwardedInto('str.score').from[0].where, 'the burn tracker’s note');
  check('a name written in a note is still not published',
    (() => {
      c.updateTracker('burn', { note: '{burn_share = 3}' });
      return c.inlineNames.burn_share;
    })(), undefined);
  c.updateTracker('burn', { note: '' });
  check('and removing it puts the score back', str(), strBase);
}

// The same slugging the model names a weapon or a group under.
const slugify = (v) => String(v || '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'x';

console.log('forwarded bonuses -- damage, and the weapons a rule applies to');
{
  const c = new Character(load('narockro'));   // three weapons: two melee, one veil
  const w = (i) => c.data.equipment.weapons[i];
  const melee = c.data.equipment.weapons
    .map((x, i) => ({ x, i }))
    .filter(({ x }) => /melee/i.test(String(x.attackType || '')))
    .map(({ i }) => i);
  check('the fixture has melee weapons to aim at', melee.length > 0, true);
  const atkBase = c.data.equipment.weapons.map((x) => x.attackTotal);
  const flatBase = c.data.equipment.weapons.map((x) => x.calc.totalDmgFlat);
  const critBase = c.data.equipment.weapons.map((x) => x.calc.critAvg);

  // Damage with no weapon named reaches every weapon; the three keywords are
  // the same three the [[…]] tokens already use.
  c.setClassFeature('Warlord', 1, 'Features', 'Everywhere {damage += 2}');
  check('every weapon takes it',
    c.data.equipment.weapons.map((x) => x.calc.totalDmgFlat),
    flatBase.map((v) => v + 2));
  check('and it is a rider, so a crit does not multiply it',
    c.data.equipment.weapons[0].calc.critAvg, critBase[0] + 2);

  c.setClassFeature('Warlord', 1, 'Features', 'Like the weapon {damage.mult += 2}');
  check('mult damage lands on every hit as well',
    c.data.equipment.weapons.map((x) => x.calc.totalDmgFlat),
    flatBase.map((v) => v + 2));
  check('but multiplies on a crit',
    c.data.equipment.weapons[0].calc.critAvg,
    critBase[0] + 2 * c.data.equipment.weapons[0].calc.critMultNum);

  c.setClassFeature('Warlord', 1, 'Features', 'Only on a crit {damage.crit += 6}');
  check('crit damage is not there on an ordinary hit',
    c.data.equipment.weapons.map((x) => x.calc.totalDmgFlat), flatBase);
  check('and is multiplied when it is',
    c.data.equipment.weapons[0].calc.critAvg,
    critBase[0] + 6 * c.data.equipment.weapons[0].calc.critMultNum);

  // Which weapons: by how they are used, by fighter group, by name.
  c.setClassFeature('Warlord', 1, 'Features', 'Weapon Focus {weapon.melee.attack += 1}');
  check('only the melee rows move',
    c.data.equipment.weapons.map((x, i) => x.attackTotal - atkBase[i]),
    atkBase.map((_, i) => (melee.includes(i) ? 1 : 0)));
  check('and a weapon shape that matches nothing today is not an error',
    (() => {
      c.setClassFeature('Warlord', 2, 'Features', '{weapon.ranged.damage += 4}');
      const bad = c.contributions.errors.length;
      c.setClassFeature('Warlord', 2, 'Features', '');
      return bad;
    })(), 0);

  const group = (w(0).groups || []).filter(Boolean)[0];
  check('the fixture weapon carries a group', !!group, true);
  c.setClassFeature('Warlord', 1, 'Features', `Group {weapon.${slugify(group)}.damage += 5}`);
  check('a group picks out the weapons in it',
    c.data.equipment.weapons.map((x) => x.calc.totalDmgFlat - flatBase[c.data.equipment.weapons.indexOf(x)]),
    c.data.equipment.weapons.map((x) => ((x.groups || []).includes(group) ? 5 : 0)));

  c.setClassFeature('Warlord', 1, 'Features', `One row {weapon.${slugify(w(1).name)}.attack += 7}`);
  check('and one weapon can be named on its own',
    c.data.equipment.weapons.map((x, i) => x.attackTotal - atkBase[i]),
    atkBase.map((_, i) => (i === 1 ? 7 : 0)));

  // A selector that names no group and no weapon is a misspelling, and says so.
  c.setClassFeature('Warlord', 1, 'Features', '{weapon.trebuchets.damage += 9}');
  check('a made-up selector is reported',
    c.contributions.errors.some((e) => /trebuchets/.test(e.error)), true);

  // The character's own attack totals reach the weapon rows: one attack must
  // not read two ways on two panels.
  c.setClassFeature('Warlord', 1, 'Features', 'Inspire {attack.melee += 3}');
  check('a character-wide melee bonus is on the weapon rows too',
    c.data.equipment.weapons.map((x, i) => x.attackTotal - atkBase[i]),
    atkBase.map((_, i) => (melee.includes(i) ? 3 : 0)));
  check('and on the Attack panel, by the same amount',
    c.data.attack.totalMelee - c.data.attack.totalRanged,
    (() => {
      c.setClassFeature('Warlord', 1, 'Features', '');
      const gap = c.data.attack.totalMelee - c.data.attack.totalRanged;
      c.setClassFeature('Warlord', 1, 'Features', 'Inspire {attack.melee += 3}');
      return gap + 3;
    })());

  c.setClassFeature('Warlord', 1, 'Features', '');
  check('and taking the rules away puts the weapons back',
    [c.data.equipment.weapons.map((x) => x.attackTotal),
      c.data.equipment.weapons.map((x) => x.calc.totalDmgFlat)],
    [atkBase, flatBase]);
}

console.log('class levels -- readable by name, and raisable by a rule');
{
  const c = new Character(load('narockro'));   // Warlord 10 / Legendary Kineticist 11 / Incanter 1
  const names = c.classNames();
  check('both lists are read, the table first',
    names.includes('Warlord') && names.includes('Legendary Kineticist'), true);

  // Readable, under the same slug a skill would use.
  const scope = c.scope();
  check('a class publishes its levels', scope.class.legendary_kineticist.level,
    c.classLevelCount('Legendary Kineticist'));
  check('gestalt classes each get their own count',
    [scope.class.warlord.level, scope.class.incanter.level],
    [c.classLevelCount('Warlord'), c.classLevelCount('Incanter')]);
  check('and the index lists them', c.scopeNames().includes('class.warlord.level'), true);
  check('a formula can read one',
    c.renderProse('{= class.warlord.level}').find((s) => s.kind === 'value').value,
    c.classLevelCount('Warlord'));

  // Raisable: "counts as two levels higher" is a rule about this number.
  const kin = () => c.classLevelCount('Legendary Kineticist');
  const kinBase = kin();
  const clBase = c.data.training.magic.globalCL;
  const talentsBase = (c.data.training.magic.classes || []).map((x) => x.totalTalents);
  c.setClassFeature('Legendary Kineticist', 1, 'Features',
    'Practiced {class.legendary_kineticist.level += 2}');
  check('the effective level moves', kin(), kinBase + 2);
  check('and reading it back agrees', c.scope().class.legendary_kineticist.level, kinBase + 2);
  check('the levels actually taken do not', c.classLevelsIn('Legendary Kineticist').length,
    c.data.progression.levels.filter((r) => (r.classes || []).includes('Legendary Kineticist')).length);
  check('nor does the talent budget',
    (c.data.training.magic.classes || []).map((x) => x.totalTalents), talentsBase);
  check('caster level follows, at the class’s own rate',
    c.data.training.magic.globalCL >= clBase, true);

  // Reopening must not drift, and the rule must be reversible.
  let again = c;
  for (let i = 0; i < 3; i++) again = new Character(again.toJSON());
  check('and reopening the document keeps it',
    again.classLevelCount('Legendary Kineticist'), kinBase + 2);

  // A class the character has no levels in takes nothing: an effective level
  // is a multiplier on a class you have, not a way to acquire one.
  c.setClassFeature('Legendary Kineticist', 2, 'Features', '{class.wizard.level += 4}');
  check('a class that is not there is reported',
    c.contributions.errors.some((e) => /class\.wizard\.level/.test(e.error)), true);
  c.setClassFeature('Legendary Kineticist', 2, 'Features', '');

  c.setClassFeature('Legendary Kineticist', 1, 'Features', '');
  check('taking the rule away puts the level back', kin(), kinBase);
  check('and the caster level with it', c.data.training.magic.globalCL, clBase);
}

console.log('weapon handles -- the short name a formula calls a weapon by');
{
  const { weaponHandle } = await import('../app/js/model.js');

  // The default is the name cut where the bookkeeping starts.
  check('a name written for the table becomes one written for a formula',
    weaponHandle("Chef's Knife (Bastard Sword) & Cutting Board"), 'chefs_knife');
  check('brackets cut it', weaponHandle('Carving Fork (Trident)'), 'carving_fork');
  check('an ampersand cuts it', weaponHandle('Mic & Cord'), 'mic');
  check('a plain name is left alone', weaponHandle('Guitar Axe'), 'guitar_axe');
  check('apostrophes go rather than becoming an underscore',
    weaponHandle("Chef's Knife").includes('_s'), false);
  check('a name that is all brackets still gets something',
    weaponHandle('(Unnamed)'), 'unnamed');
  check('and an empty one does too', weaponHandle(''), 'weapon');

  const c = new Character(load('bryva'));   // five kitchen implements, all parenthesised
  check('every weapon gets one', c.weaponHandles().length, c.data.equipment.weapons.length);
  check('and they are short enough to type', c.weaponHandles()[0], 'chefs_knife');
  check('the row carries it for the view', c.data.equipment.weapons[0].handle, 'chefs_knife');

  const flat = () => c.data.equipment.weapons.map((w) => w.calc.totalDmgFlat);
  const base = flat();
  const full = c.data.equipment.weapons[1].name.toLowerCase()
    .replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');

  c.setClassFeature('Blacksmith', 1, 'Features',
    `Short {weapon.chefs_knife.damage += 5} and long {weapon.${full}.damage += 3}`);
  check('a weapon answers to its handle, and to its whole name as well',
    flat().map((v, i) => v - base[i]), [5, 3, 0, 0, 0]);

  // The field on the row wins, and what is typed there is slugged.
  c.setItem('equipment.weapons', 0, 'id', 'Big Knife');
  check('a typed handle replaces the derived one', c.weaponHandles()[0], 'big_knife');
  check('and the old one stops matching', flat()[0] - base[0], 0);
  c.setClassFeature('Blacksmith', 1, 'Features', 'Renamed {weapon.big_knife.damage += 5}');
  check('while the new one works', flat().map((v, i) => v - base[i]), [5, 0, 0, 0, 0]);
  check('the weapon keeps the name it is called at the table',
    /Chef/.test(c.data.equipment.weapons[0].name), true);

  // Two weapons must never share a handle, or one bonus would land on both.
  c.setItem('equipment.weapons', 1, 'id', 'Big Knife');
  check('a collision is numbered rather than shared',
    c.weaponHandles().slice(0, 2), ['big_knife', 'big_knife2']);
  check('and the bonus still lands on one weapon only',
    flat().map((v, i) => v - base[i]), [5, 0, 0, 0, 0]);

  // Blanking the field falls back to the name again.
  c.setItem('equipment.weapons', 0, 'id', '');
  c.setItem('equipment.weapons', 1, 'id', '');
  check('an empty field goes back to the derived handle',
    c.weaponHandles(), ['chefs_knife', 'spatula', 'carving_fork', 'tenderizers', 'tongs']);
  c.setClassFeature('Blacksmith', 1, 'Features', '');
  check('and nothing is left behind', flat(), base);

  // Folding a weapon away is a view preference the character keeps, the way a
  // hidden skill is -- collapse the four you are not using and they stay that
  // way next time the sheet is opened.
  c.setItem('equipment.weapons', 2, 'collapsed', true);
  check('a folded weapon survives a round trip',
    new Character(c.toJSON()).data.equipment.weapons.map((w) => !!w.collapsed),
    [false, false, true, false, false]);
}

console.log('forwarded bonuses -- permanent or temporary, and the Stats tab adds up either way');
{
  const { tokenize } = await import('../app/js/inline.js');

  check('a plain type is permanent', tokenize('{str.score += 2 as size}')[0].temporary, false);
  check('temp. says when', tokenize('{str.score += 2 as temp.size}')[0].temporary, true);
  check('and keeps the whole string as its type, so the two do not share a slot',
    tokenize('{str.score += 2 as temp.size}')[0].type, 'temp.size');
  check('"as temp" on its own is untyped', tokenize('{str.score += 2 as temp}')[0].type, '');
  check('...but still temporary', tokenize('{str.score += 2 as temp}')[0].temporary, true);

  const c = new Character(load('narockro'));
  const str = () => c.data.abilities.str;
  const strBase = str().score;
  const build = () => c.data.statsBuild.str.resolved;

  // Permanent: the score itself moves, and so does everything built on it.
  c.setClassFeature('Warlord', 1, 'Features', 'Inherent {str.score += 4 as size}');
  check('a permanent bonus moves the score', str().score, strBase + 4);
  check('and the working score with it', str().tempScore, strBase + 4);
  check('the build columns are left alone', build().total, strBase);
  check('so the two must be read from the ability, not the build',
    [str().score !== build().total, str().tempScore !== build().tempTotal], [true, true]);
  check('and the split says which table it belongs in',
    str().forwarded, { permanent: 4, temporary: 0, total: 4 });

  // Temporary: only the working score moves, which is the sheet's own rule for
  // its Temporary Bonuses table.
  c.setClassFeature('Warlord', 1, 'Features', 'Overflow {str.score += 4 as temp.size}');
  check('a temporary bonus leaves the score alone', str().score, strBase);
  check('but moves the working score', str().tempScore, strBase + 4);
  check('which is what every derived number is built from',
    str().totalMod, Math.floor((strBase + 4 - 10) / 2));
  check('and it lands in the temporary half of the split',
    str().forwarded, { permanent: 0, temporary: 4, total: 4 });

  // The two are different slots, so a permanent and a temporary size bonus add
  // rather than the larger winning -- exactly as the sheet's own two Size
  // columns do.
  c.setClassFeature('Warlord', 1, 'Features',
    'Both {str.score += 4 as size} {str.score += 2 as temp.size}');
  check('permanent and temporary size are different bonuses',
    [str().score, str().tempScore], [strBase + 4, strBase + 6]);
  check('while two of the same kind are not',
    (() => {
      c.setClassFeature('Warlord', 2, 'Features', '{str.score += 1 as temp.size}');
      const v = str().tempScore;
      c.setClassFeature('Warlord', 2, 'Features', '');
      return v;
    })(), strBase + 6);

  // The view reads one of the two halves.
  check('the permanent column shows only the permanent part',
    c.forwardedInto('str.score', 'permanent').total, 4);
  check('and the temporary column only the temporary part',
    c.forwardedInto('str.score', 'temporary').total, 2);
  check('with nothing forwarded to an untouched ability',
    c.forwardedInto('dex.score', 'permanent'), null);

  c.setClassFeature('Warlord', 1, 'Features', '');
  check('and taking the rule away puts the score back',
    [str().score, str().tempScore], [strBase, strBase]);
}

console.log('forwarded bonuses -- a tracker’s range, and a level not reached yet');
{
  const c = new Character(load('nico'));   // the vigilante
  const level = Number(c.data.identity.level) || 0;
  // The sheet's own Luck pool, given the max it earns rather than a typed one.
  c.updateTracker('luck', { maxFormula: 'int.mod' });
  const luck = () => c.trackers.find((x) => x.id === 'luck');
  const base = luck().max;
  check('the pool starts at its formula', base, c.data.abilities.int.mod);

  // A class feature at a level already reached applies.
  c.setClassFeature('Vigilante', level, 'Features',
    'Improved Luck {tracker.luck.max += 1 + floor(class.vigilante.level / 4)}');
  const grant = 1 + Math.floor(c.classLevelCount('Vigilante') / 4);
  check('a feature can raise a tracker’s maximum', luck().max, base + grant);
  check('and the amount is on the tracker for the view', luck().forwardedMax, grant);
  check('the formula it was written with is untouched', luck().maxFormula, 'int.mod');
  check('the pool itself is nobody’s to push around',
    c.forwardTargets().expand('tracker.luck.current'), null);

  // ...and one written at a level not reached yet does not.
  c.setClassFeature('Vigilante', level, 'Features', '');
  c.setClassFeature('Vigilante', level + 1, 'Features',
    'Improved Luck {tracker.luck.max += 1 + floor(class.vigilante.level / 4)}');
  check('a talent taken next level is not adding to anything now', luck().max, base);
  check('and is not reported as broken either -- it is simply not earned yet',
    c.formulaProblems().length, 0);
  c.set('identity.level', level + 1);
  check('reaching the level turns it on', luck().max > base, true);
  check('and it is worked out at the level now reached',
    luck().forwardedMax, 1 + Math.floor(c.classLevelCount('Vigilante') / 4));
  c.set('identity.level', level);
  check('stepping back turns it off again', luck().max, base);

  // A future level still *reads* -- the plan is meant to be legible ahead of
  // time, and a name defined there is inert until something asks for it.
  c.setClassFeature('Vigilante', level + 1, 'Features',
    '{future_thing = 7} and a bonus {tracker.luck.max += 3}');
  check('a name written at a future level is still defined', c.inlineNames.future_thing, 7);
  check('while the bonus beside it waits', luck().max, base);

  // The minimum is a destination too, so a two-sided pool can widen.
  c.setClassFeature('Vigilante', level + 1, 'Features', '');
  c.updateTracker('luck', { minFormula: '-2' });
  const minBase = luck().min;
  c.setClassFeature('Vigilante', level, 'Features', 'Deeper {tracker.luck.min -= 3}');
  check('a minimum can be pushed down', luck().min, minBase - 3);

  c.setClassFeature('Vigilante', level, 'Features', '');
  check('and taking the rule away puts the range back', [luck().max, luck().min], [base, minBase]);
}

console.log('round-trips through JSON');
{
  const c = new Character(load('bryva'));
  c.addTracker({ name: 'Culinary Stamina', maxFormula: 'floor(level / 2) + con.mod' });
  const json = JSON.parse(JSON.stringify(c.toJSON()));
  const c2 = new Character(json);
  check('custom tracker survives', c2.trackers.some((t) => t.id === 'culinary_stamina'), true);
  check('AC survives', c2.data.defenses.ac, c.data.defenses.ac);
  check('saves survive', c2.data.saves.will.total, c.data.saves.will.total);
}

console.log('two-sided trackers -- a min below zero makes a meter that swings negative');
{
  const c = new Character(load('angou'));
  const con = c.data.abilities.con.mod;
  const wis = c.data.abilities.wis.mod;
  // Hellfire Qi: min and max of ±floor((max Burn + max Qi) / 4), with Burn
  // 3 + Con and Qi = Wis written straight into the formulas here.
  const t = c.addTracker({
    name: 'Hellfire Qi',
    maxFormula: 'floor((3 + con.mod + wis.mod) / 4)',
    minFormula: '-floor((3 + con.mod + wis.mod) / 4)',
    refresh: 'At Will',
  });
  const half = Math.floor((3 + con + wis) / 4);
  const get = () => c.trackers.find((x) => x.id === 'hellfire_qi');
  check('max evaluates', t.max, half);
  check('min mirrors it', t.min, -half);
  check('starts at 0', t.current, 0);
  check('min is in the formula scope', c.scope().tracker.hellfire_qi.min, -half);
  check('scope names list it', c.scopeNames().includes('tracker.hellfire_qi.min'), true);

  // Steps are clamped to [min, max] on both sides.
  for (let i = 0; i < half + 3; i++) c.stepTracker('hellfire_qi', -1);
  check('cannot step below min', get().current, -half);
  for (let i = 0; i < 2 * half + 5; i++) c.stepTracker('hellfire_qi', 1);
  check('cannot step above max', get().current, half);
  c.stepTracker('hellfire_qi', -2);
  check('steps move by the delta', get().current, half - 2);

  // An ordinary tracker still bottoms out at 0.
  const plain = c.addTracker({ name: 'Plain', maxFormula: '5' });
  check('no min formula means min 0', plain.min, 0);
  check('no min formula means minFormula null', plain.minFormula, null);
  c.stepTracker('plain', -3);
  check('plain trackers clamp at 0', plain.current, 0);
  c.stepTracker('plain', 9);
  check('plain trackers clamp at max', plain.current, 5);

  // A rest brings a meter back to its neutral 0 -- the rest its refresh names.
  // One that says At Will, and a tracker with no refresh at all, are the
  // player's to move: every rest used to zero every tracker.
  c.updateTracker('hellfire_qi', { current: -3 });
  check('can sit at a negative value', get().current, -3);
  c.rest('week');
  check('an At Will meter is left where it is', get().current, -3);
  check('and so is a tracker with no refresh', plain.current, 5);
  c.updateTracker('hellfire_qi', { refresh: 'Daily' });
  c.rest('day');
  check('a daily meter comes back to its neutral 0', get().current, 0);

  // Both formulas follow the character (Angou's Con already carries an
  // untyped bonus, so edits are relative to it).
  const untyped0 = Number(c.data.statsBuild.con.untyped) || 0;
  c.setBuild('con', 'untyped', untyped0 + 8);
  const half2 = Math.floor((3 + con + 4 + wis) / 4);
  check('max follows Con', get().max, half2);
  check('min follows Con', get().min, -half2);
  c.setBuild('con', 'untyped', untyped0);
  check('and back', get().max, half);

  // Both show up in the audit, separately.
  const audit = c.audit();
  check('audit has the max formula', audit.find((a) => a.id === 'hellfire_qi')?.value, half);
  const minAudit = audit.find((a) => a.id === 'hellfire_qi:min');
  check('audit has the min formula', minAudit?.formula, '-floor((3 + con.mod + wis.mod) / 4)');
  check('audit min value', minAudit?.value, -half);
  check('audit min reads', minAudit?.reads.sort(), ['con.mod', 'wis.mod']);
  check('audit min status', minAudit?.status, 'ok');

  // A min above max is flagged rather than silently accepted.
  c.addTracker({ name: 'Upside Down', maxFormula: '2', minFormula: '5' });
  check('min above max is an error', typeof c.trackers.find((x) => x.id === 'upside_down').error, 'string');
  const broken = c.addTracker({ name: 'Broken Min', maxFormula: '3', minFormula: 'nope - 1' });
  check('bad min formula reported', /min:/.test(broken.error), true);
  check('bad min formula keeps max', broken.max, 3);

  // Formulas can be edited in place.
  c.updateTracker('plain', { minFormula: '-2' });
  check('edited min applies', c.trackers.find((x) => x.id === 'plain').min, -2);
  c.updateTracker('plain', { minFormula: null });
  check('cleared min returns to 0', c.trackers.find((x) => x.id === 'plain').min, 0);
  c.updateTracker('plain', { maxFormula: 'level' });
  check('edited max applies', c.trackers.find((x) => x.id === 'plain').max, c.data.identity.level);

  // Round trip keeps the min formula and recomputes it.
  const c2 = new Character(JSON.parse(JSON.stringify(c.toJSON())));
  const t2 = c2.trackers.find((x) => x.id === 'hellfire_qi');
  check('minFormula survives JSON', t2.minFormula, '-floor((3 + con.mod + wis.mod) / 4)');
  check('min recomputed after reload', t2.min, -half);
}

console.log('sheet-seeded tracker state survives a round trip');
{
  const c = new Character(load('angou'));
  const mp = c.trackers.find((t) => t.source === 'sheet');
  c.updateTracker(mp.id, { current: 5 });
  const c2 = new Character(JSON.parse(JSON.stringify(c.toJSON())));
  check('spent count restored', c2.trackers.find((t) => t.id === mp.id).current, 5);
  check('sheet tracker min defaults to 0', c2.trackers.find((t) => t.id === mp.id).min, 0);
  check('still a sheet tracker', c2.trackers.find((t) => t.id === mp.id).source, 'sheet');
}

console.log('tracker style -- colours, fill direction and zones are data on the tracker');
{
  const c = new Character(load('angou'));
  const t = c.addTracker({
    name: 'Burn',
    maxFormula: '3 + con.mod',
    style: {
      shape: 'bar',
      fill: 'remaining',
      color: '#F07F3C',
      zones: [
        { from: '1', to: '3', color: '#6bbf7b', label: 'fine' },
        { from: 'tracker.burn.max - 2', to: 'tracker.burn.max', color: 'not-a-colour', label: 'lethal' },
        { from: 'nope + 1', to: '9', color: '#123456' },
      ],
    },
  });
  const con = c.data.abilities.con.mod;
  check('style normalised on write', t.style.color, '#f07f3c');
  check('shape kept', t.style.shape, 'bar');
  check('fill kept', t.style.fill, 'remaining');
  check('zone with junk colour gets the palette red', t.style.zones[1].color, '#e0635f');
  check('zones resolve against the character', [t.resolvedZones[1].fromValue, t.resolvedZones[1].toValue], [3 + con - 2, 3 + con]);
  check('bad zone bound is reported on the tracker', /zone 3: from: Unknown value "nope"/.test(t.error), true);
  check('good zones unaffected by the bad one', t.resolvedZones[0].error, null);
  check('remaining is in scope', c.scope().tracker.burn.remaining, 3 + con);
  c.updateTracker('burn', { current: 4 });
  check('remaining follows current', c.scope().tracker.burn.remaining, 3 + con - 4);
  check('scope names list remaining', c.scopeNames().includes('tracker.burn.remaining'), true);

  // Zone bounds follow the character like any formula.
  const untyped0 = Number(c.data.statsBuild.con.untyped) || 0;
  c.setBuild('con', 'untyped', untyped0 + 4);
  check('zone moves with Con', t.resolvedZones[1].toValue, 3 + con + 2);
  c.setBuild('con', 'untyped', untyped0);
  check('and back', t.resolvedZones[1].toValue, 3 + con);

  // Zone bounds are audited as player formulas.
  const audit = c.audit();
  const zoneFrom = audit.find((a) => a.id === 'burn:zone2:from');
  check('audit has zone bounds', zoneFrom?.formula, 'tracker.burn.max - 2');
  check('audit zone value', zoneFrom?.value, 3 + con - 2);
  check('audit zone label in name', /lethal/.test(zoneFrom?.name), true);
  check('audit flags the broken zone', audit.find((a) => a.id === 'burn:zone3:from')?.status, 'error');

  // An all-default style is stored as nothing at all.
  c.updateTracker('burn', { style: { shape: 'pips', fill: 'spent', color: '', zones: [] } });
  check('default style collapses to null', c.trackers.find((x) => x.id === 'burn').style, null);
  check('no zones -> none resolved', c.trackers.find((x) => x.id === 'burn').resolvedZones, []);
  check('error clears with the zones', c.trackers.find((x) => x.id === 'burn').error, null);

  // Round trip keeps the style, and derived zone data stays out of the file.
  c.updateTracker('burn', { style: { color: '#6ea8fe', gradientTo: '#a06fd6', zones: [{ from: '2', to: '2', color: '#ffffff', label: 'exact' }] } });
  const json = JSON.parse(JSON.stringify(c.toJSON()));
  const saved = json.customTrackers.find((x) => x.id === 'burn');
  check('style saved', [saved.style.color, saved.style.gradientTo], ['#6ea8fe', '#a06fd6']);
  check('zone formula saved', saved.style.zones[0].from, '2');
  check('resolved zones not persisted', 'resolvedZones' in saved, false);
  const c2 = new Character(json);
  const t2 = c2.trackers.find((x) => x.id === 'burn');
  check('style restored', t2.style.gradientTo, '#a06fd6');
  check('zones re-resolved on load', t2.resolvedZones[0].toValue, 2);
}

console.log('trackers keep the order they are dragged into');
{
  const doc = blankDocument({ name: 'tracker-order' });
  doc.resources = [{ name: 'Ki', total: 5, uses: 0, refresh: 'Daily' }, { name: 'Grit', total: 3, uses: 1 }];
  const c = new Character(doc);
  c.addTracker({ name: 'Burn', maxFormula: '7' });
  const ids = (m = c) => m.trackers.map((t) => t.id);
  const saved = () => JSON.parse(JSON.stringify(c.toJSON()));
  check('the sheet’s trackers come first, then the player’s', ids(), ['ki', 'grit', 'hero_points', 'burn']);
  check('a character nobody has reordered saves no order', 'trackerOrder' in saved(), false);
  c.moveTracker('burn', 0);
  check('a tracker moves to the place it is dropped', ids(), ['burn', 'ki', 'grit', 'hero_points']);
  c.moveTracker('ki', 3);
  check('dropped after a later one, it lands after it', ids(), ['burn', 'grit', 'ki', 'hero_points']);
  c.moveTracker('ki', 2);
  check('dropped where it already is, nothing moves', ids(), ['burn', 'grit', 'ki', 'hero_points']);
  c.stepTracker('grit', 1);
  check('a step is still one play action, with no order in it', c.playStack.map((e) => e.changes.map((x) => x.path.join('.'))),
    [['trackers.grit.current']]);
  const back = new Character(saved());
  check('the order is saved and read back, sheet and player trackers mixed', ids(back), ids());
  check('and each keeps its own count', back.trackers.find((t) => t.id === 'grit').current, 2);
  c.addTracker({ name: 'Focus', maxFormula: '2' });
  check('one added since goes last in the saved order', saved().trackerOrder, ['burn', 'grit', 'ki', 'hero_points', 'focus']);
  const partial = { ...saved(), trackerOrder: ['hero_points'] };
  check('a tracker the saved order does not name goes after the ones it does',
    ids(new Character(partial)), ['hero_points', 'ki', 'grit', 'burn', 'focus']);
}

console.log('zones as states -- Bryva\'s Satiety from percentages of the pool');
{
  // Bryva's sheet already tracks Culinary Stamina (15 of 17, "Stuffed (88%)"
  // kept by hand). Percentage zones on the sheet's own tracker replace that.
  const c = new Character(load('bryva'));
  const satiety = (id) => [
    { from: '0', to: `floor(tracker.${id}.max * 0.3)`, color: '#e0635f', label: 'Hungry' },
    { from: `floor(tracker.${id}.max * 0.3) + 1`, to: `floor(tracker.${id}.max * 0.7)`, color: '#6bbf7b', label: 'Sated' },
    { from: `floor(tracker.${id}.max * 0.7) + 1`, to: `tracker.${id}.max`, color: '#a06fd6', label: 'Stuffed' },
  ];
  const t = c.updateTracker('culinary_stamina', {
    style: { shape: 'bar', fill: 'remaining', color: '#f2c14e', zones: satiety('culinary_stamina') },
  });
  check('sheet tracker keeps its max', t.max, 17);
  check('zones resolve off the tracker\'s own max', t.resolvedZones.map((z) => [z.fromValue, z.toValue]), [[0, 5], [6, 11], [12, 17]]);
  check('no zone errors', t.error, null);
  const stateAt = (remaining) => zoneAt(remaining, t.resolvedZones)?.label ?? null;
  check('full pool is Stuffed', stateAt(17), 'Stuffed');
  check('the sheet\'s 15 is Stuffed (88%)', stateAt(15), 'Stuffed');
  check('empty pool is Hungry (zone from 0)', stateAt(0), 'Hungry');
  check('middle is Sated', stateAt(8), 'Sated');
  check('boundary belongs to the lower band', stateAt(5), 'Hungry');
  check('just above it is Sated', stateAt(6), 'Sated');
  // Bar bands: three contiguous bands covering the track.
  const layout = barLayout({ min: 0, max: 17, current: 2, style: t.style, resolvedZones: t.resolvedZones });
  check('three bands', layout.bands.length, 3);
  check('bands tile the track', layout.bands[0].from === 0 && layout.bands[2].to === 1
    && Math.abs(layout.bands[0].to - layout.bands[1].from) < 1e-9 && Math.abs(layout.bands[1].to - layout.bands[2].from) < 1e-9, true);
  check('audit lists the zone formulas', c.audit().filter((a) => a.id.startsWith('culinary_stamina:zone')).length, 6);
  check('audit names carry the state', c.audit().find((a) => a.id === 'culinary_stamina:zone3:to')?.name, 'Culinary Stamina zone 3 (Stuffed) to');

  // On a formula-driven pool the bands move with it -- and they are right on
  // the very first compute, because zones resolve after all ranges are set.
  const p = c.addTracker({ name: 'Stamina Pool', maxFormula: 'floor(level / 2) + con.mod', style: { zones: satiety('stamina_pool') } });
  const max = p.max;
  check('own max is fresh on first compute', p.resolvedZones[2].toValue, max);
  const untyped0 = Number(c.data.statsBuild.con.untyped) || 0;
  c.setBuild('con', 'untyped', untyped0 + 4);
  check('bands follow the new max', p.resolvedZones[2].toValue, max + 2);
  check('and the 30% line moves', p.resolvedZones[0].toValue, Math.floor((max + 2) * 0.3));
  c.setBuild('con', 'untyped', untyped0);
}

console.log('sheet trackers can be styled without touching the sheet numbers');
{
  const c = new Character(load('angou'));
  const mp = c.trackers.find((t) => t.source === 'sheet');
  check('mythic power carries only its seeded default', mp.style, normalizeStyle({ fill: 'remaining' }));
  c.updateTracker(mp.id, { current: 3, style: { color: '#7b7fe6', fill: 'remaining' } });
  check('style applied', c.trackers.find((t) => t.id === mp.id).style.color, '#7b7fe6');
  check('sheet max untouched', c.trackers.find((t) => t.id === mp.id).max, 23);
  const json = JSON.parse(JSON.stringify(c.toJSON()));
  const state = json.sheetTrackerState.find((s) => s.id === mp.id);
  check('style rides in sheetTrackerState', state.style.color, '#7b7fe6');
  check('current still there', state.current, 3);
  const c2 = new Character(json);
  const mp2 = c2.trackers.find((t) => t.id === mp.id);
  check('style restored for the sheet tracker', [mp2.style.color, mp2.style.fill], ['#7b7fe6', 'remaining']);
  check('still from the sheet', mp2.source, 'sheet');
  check('a style matching the seed saves no style key', 'style' in (JSON.parse(JSON.stringify(new Character(load('angou')).toJSON())).sheetTrackerState[0]), false);
  const bry = new Character(load('bryva'));
  bry.updateTracker('spell_points', { style: { color: '#4cc3e0' } });
  const bryState = JSON.parse(JSON.stringify(bry.toJSON())).sheetTrackerState;
  check('an unstyled sheet tracker saves its new style', bryState.find((s) => s.id === 'spell_points').style.color, '#4cc3e0');
  check('and its untouched neighbour saves none', 'style' in bryState.find((s) => s.id === 'culinary_stamina'), false);
}

console.log('Mythic Power drains by default');
{
  for (const id of IDS) {
    const raw = load(id);
    const c = new Character(raw);
    const mp = c.trackers.find((t) => t.id === 'mythic_power');
    check(`${id} mythic power drains`, mp.style?.fill, 'remaining');
    check(`${id} and the casting pools drain`, c.trackers.filter((t) => t.pool).every((t) => t.style?.fill === 'remaining'), true);
    check(`${id} nothing else is styled`, c.trackers.filter((t) => t.id !== 'mythic_power' && !t.pool && t.style), []);
    // Draining is presentation only -- the stored value is still the sheet's
    // own Uses count, and `remaining` is the drained view of it. (Saburo's
    // sheet is the one that ships with a non-zero count.)
    const uses = Number(raw.resources.find((r) => /mythic power/i.test(r.name)).uses) || 0;
    check(`${id} keeps the sheet's count`, mp.current, uses);
    check(`${id} remaining is max - spent`, c.scope().tracker.mythic_power.remaining, mp.max - uses);
  }

  // Spending still moves `current` upward; `remaining` is the drained view.
  const c = new Character(load('angou'));
  c.stepTracker('mythic_power', 3);
  check('spent three', c.trackers[0].current, 3);
  check('twenty left', c.scope().tracker.mythic_power.remaining, 20);
  c.rest('day');
  check('rest refills', c.scope().tracker.mythic_power.remaining, 23);

  // The default is a seed, not a lock: turning it off must survive a reload.
  c.updateTracker('mythic_power', { style: null });
  check('drain turned off', c.trackers[0].style, null);
  const off = JSON.parse(JSON.stringify(c.toJSON()));
  check('recorded as an explicit null', off.sheetTrackerState[0].style, null);
  check('and stays off after a reload', new Character(off).trackers[0].style, null);

  // A different style choice also sticks.
  const c2 = new Character(off);
  c2.updateTracker('mythic_power', { style: { shape: 'bar', color: '#7b7fe6' } });
  const c3 = new Character(JSON.parse(JSON.stringify(c2.toJSON())));
  check('a chosen style survives', [c3.trackers[0].style.shape, c3.trackers[0].style.fill], ['bar', 'spent']);

  // An auto-granted Mythic Power drains too.
  const bare = load('angou');
  bare.resources = [];
  bare.identity.level = 7;
  bare.identity.mythicTier = 0;
  const low = new Character(bare);
  low.set('identity.level', 8);
  check('auto-granted mythic power drains', low.trackers[0].style?.fill, 'remaining');
  check('and keeps it through a round trip',
    new Character(JSON.parse(JSON.stringify(low.toJSON()))).trackers[0].style?.fill, 'remaining');
}

console.log('Mythic Power is the one required tracker; everything else is the player\'s');
{
  // It is 3 + 2 per tier, which is what every source sheet recorded, so it
  // imports unchanged and now follows the tier.
  for (const id of IDS) {
    const raw = load(id);
    const c = new Character(raw);
    const mp = c.trackers.find((t) => t.id === 'mythic_power');
    const sheet = raw.resources.find((r) => /mythic power/i.test(r.name));
    check(`${id} mythic power matches the sheet`, mp.max, Number(sheet.total));
    check(`${id} mythic power follows the tier`, mp.maxFormula, MYTHIC_POWER_FORMULA);
  }

  const c = new Character(load('saburo'));
  const mp = () => c.trackers.find((t) => t.id === 'mythic_power');
  check('saburo tier 1 -> 5', mp().max, 5);
  c.set('identity.level', 20);
  check('levelling to 20 raises it to 23', mp().max, 23);
  c.set('identity.level', 7);
  check('below level 8 it is 0', mp().max, 0);
  check('but it is still there', !!mp(), true);
  c.set('identity.level', 9);
  check('and comes back with the tier', mp().max, 5);

  check('protected', c.isProtectedTracker('mythic_power'), true);
  check('nothing else is', c.isProtectedTracker('theory'), false);
  check('removal refused', c.removeTracker('mythic_power'), false);
  check('still there after the attempt', !!mp(), true);

  // A character with no Mythic Power in their sheet gains one when mythic.
  // (Both level and the imported tier have to say "not mythic yet", or the
  // model reads the mismatch as a GM-granted tier.)
  const bare = load('angou');
  bare.resources = [];
  bare.identity.level = 7;
  bare.identity.mythicTier = 0;
  const low = new Character(bare);
  check('no tier override inferred', low.data.mythic.tierOverride, null);
  check('not mythic yet -> no tracker', low.trackers.some((t) => t.id === 'mythic_power'), false);
  low.set('identity.level', 8);
  const gained = low.trackers.find((t) => t.id === 'mythic_power');
  check('reaching level 8 grants it', gained?.max, 5);
  check('and it is first in the list', low.trackers[0].id, 'mythic_power');
  const lowAgain = new Character(JSON.parse(JSON.stringify(low.toJSON())));
  check('it survives a round trip', lowAgain.trackers.filter((t) => t.id === 'mythic_power').length, 1);
}

console.log('sheet-seeded trackers are fully editable and removable');
{
  const c = new Character(load('bryva'));
  const ids = c.trackers.map((t) => t.id);
  check('bryva\'s sheet trackers', ids, ['mythic_power', 'spell_points', 'culinary_stamina', 'satiety', 'stuffed_88', 'hero_points']);

  // Rename and retype Spell Points -- a plain number becomes a live formula.
  const sp = c.updateTracker('spell_points', { name: 'Spell Points (SP)', maxFormula: 'caster.sp', refresh: 'Per rest' });
  check('renamed', sp.name, 'Spell Points (SP)');
  check('max now computed', sp.max, c.data.training.magic.totalSP);
  check('flagged as edited', sp.edited, true);
  check('untouched sheet trackers are not flagged', c.trackers.find((t) => t.id === 'culinary_stamina').edited, false);
  check('id is stable across a rename', c.scope().tracker.spell_points !== undefined, true);

  // The two hand-kept state rows go away; zones replace them.
  check('delete a sheet tracker', c.removeTracker('satiety'), true);
  check('and another', c.removeTracker('stuffed_88'), true);
  check('gone', c.trackers.map((t) => t.id), ['mythic_power', 'spell_points', 'culinary_stamina', 'hero_points']);

  // The import itself is untouched, so Reset still restores the sheet.
  check('resources block is pristine', c.data.resources.map((r) => r.name),
    ['Mythic Power', 'Spell Points', 'Culinary Stamina', 'Satiety', 'Stuffed (88%)']);

  const json = JSON.parse(JSON.stringify(c.toJSON()));
  const state = Object.fromEntries(json.sheetTrackerState.map((s) => [s.id, s]));
  check('edits saved as overrides', [state.spell_points.name, state.spell_points.maxFormula], ['Spell Points (SP)', 'caster.sp']);
  check('untouched tracker saves no overrides', Object.keys(state.culinary_stamina).sort(), ['current', 'id']);
  check('deletions are remembered', [state.satiety.deleted, state.stuffed_88.deleted], [true, true]);

  const c2 = new Character(json);
  check('edits restored', c2.trackers.find((t) => t.id === 'spell_points').name, 'Spell Points (SP)');
  check('formula restored', c2.trackers.find((t) => t.id === 'spell_points').max, c.data.training.magic.totalSP);
  check('still edited after reload', c2.trackers.find((t) => t.id === 'spell_points').edited, true);
  check('deleted stay deleted', c2.trackers.map((t) => t.id), ['mythic_power', 'spell_points', 'culinary_stamina', 'hero_points']);
  check('and are not resurrected by a second round trip',
    new Character(JSON.parse(JSON.stringify(c2.toJSON()))).trackers.map((t) => t.id),
    ['mythic_power', 'spell_points', 'culinary_stamina', 'hero_points']);

  // Editing a field back to the sheet's value clears the override.
  c2.updateTracker('spell_points', { name: 'Spell Points', maxFormula: '23', refresh: 'Daily' });
  check('back to the sheet -> not edited', c2.trackers.find((t) => t.id === 'spell_points').edited, false);
  const clean = JSON.parse(JSON.stringify(c2.toJSON())).sheetTrackerState.find((s) => s.id === 'spell_points');
  check('and no overrides saved', Object.keys(clean).sort(), ['current', 'id']);

  // A fresh import brings everything back.
  const fresh = new Character(load('bryva'));
  check('reset restores the sheet\'s trackers, and the hero point pool', fresh.trackers.length, 6);
}

console.log('feature-column level rules');
{
  const at = (rule) => levelRuleLevels(rule);

  // The three schedules the syntax exists for.
  check('kineticist infusions -- odd', at('odd'), [1, 3, 5, 7, 9, 11, 13, 15, 17, 19]);
  check('kineticist utility -- even', at('even'), [2, 4, 6, 8, 10, 12, 14, 16, 18, 20]);
  check('kheshig veils -- 2 and every 4 after', at('2, +4'), [2, 6, 10, 14, 18]);
  check('fighter bonus feats -- 1st and every even',
    at('1, 2, +2'), [1, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20]);

  // Terms union left to right, so a generated pattern stays extensible.
  check('an extra level bolts onto a pattern', at('2, +4, 3'), [2, 3, 6, 10, 14, 18]);
  check('several extras', at('2, +4, 3, 20'), [2, 3, 6, 10, 14, 18, 20]);
  check('a term can subtract', at('odd, -13'), [1, 3, 5, 7, 9, 11, 15, 17, 19]);
  // Terms apply strictly in order, so a subtraction only removes what is
  // already there and a later term may put it back. Subtract last.
  check('subtracting last removes the level', at('2, +4, -2'), [6, 10, 14, 18]);
  check('subtracting early is undone by a later term', at('2, -2, +4'), [2, 6, 10, 14, 18]);
  check('subtraction does not move the step anchor', at('1, -1, +4'), [1, 5, 9, 13, 17]);
  check('ranges', at('5-8'), [5, 6, 7, 8]);
  check('a range is inclusive and reversible', at('8-5'), at('5-8'));
  check('"thereafter" counts from the end of the term before', at('5-10, +3'), [5, 6, 7, 8, 9, 10, 13, 16, 19]);
  check('a bare step starts at 1', at('+5'), [1, 6, 11, 16]);
  check('single levels', at('7, 11'), [7, 11]);
  check('no rule means every level', at(''), Array.from({ length: 20 }, (_, i) => i + 1));
  check('"all" is the same', at('all'), at(''));
  check('whitespace and case do not matter', at('  ODD , -13 '), at('odd,-13'));

  // Unrecognised text falls through to the formula evaluator.
  check('formula rules parse as formulas', parseLevelRule('classLevel % 3 == 1').kind, 'formula');
  check('and select the right levels', at('classLevel % 3 == 1'), [1, 4, 7, 10, 13, 16, 19]);
  check('formulas may use charLevel', parseLevelRule('charLevel >= 5').kind, 'formula');

  // A rule nobody can read must not hide anything.
  const broken = parseLevelRule('2, +(');
  check('unreadable rules are flagged', broken.kind, 'error');
  check('and still grant every level', levelRuleLevels(broken).length, 20);
  check('with the reason kept', typeof broken.error, 'string');

  // Basis: class levels by default, character levels on request.
  check('rules count class levels by default', parseLevelRule('2, +4').basis, 'class');
  check('char: switches the basis', parseLevelRule('char: 2, +4').basis, 'char');
  check('and keeps the pattern', at('char: 2, +4'), [2, 6, 10, 14, 18]);
  check('class level 2 grants, character level 2 need not',
    [levelRuleGrants('2, +4', 2, 9), levelRuleGrants('char: 2, +4', 2, 9)], [true, false]);
  check('char: reads the character level', levelRuleGrants('char: 2, +4', 5, 6), true);

  check('level lists condense for display', summariseLevels([1, 2, 3, 7, 9, 10]), '1-3, 7, 9-10');
}

console.log('column rules gate the feature grid');
{
  const c = new Character(load('angou'));
  const cls = c.progressionClasses()[0];
  const cols = () => c.data.progression.classFeatures[cls].columns;
  const rulesOf = (col) => c.data.progression.classFeatures[cls].rules[col];
  c.addClassFeatureColumn(cls, 'Veil');
  c.setClassFeatureColumnRule(cls, cols().indexOf('Veil'), '2, +4');

  const rows = c.classFeatureRows(cls);
  check('a row knows both its levels', [rows[0].level, rows[0].classLevel], [1, 1]);
  check('granting levels follow the rule',
    rows.filter((r) => r.cells.Veil.on).map((r) => r.classLevel), [2, 6, 10, 14, 18]);
  check('an unruled column still grants everywhere',
    rows.every((r) => r.cells[cols()[0]].on), true);
  check('the one-string shorthand makes a single group',
    rulesOf('Veil').map((g) => g.rule), ['2, +4']);
  check('and it gets a colour', /^#[0-9a-f]{6}$/.test(rulesOf('Veil')[0].color), true);

  // The rule follows a rename and dies with the column.
  c.renameClassFeatureColumn(cls, cols().indexOf('Veil'), 'Veils');
  check('the rule follows a rename', rulesOf('Veils')[0].rule, '2, +4');
  check('and does not linger under the old name', rulesOf('Veil'), undefined);
  check('renamed column still gates the same levels',
    c.classFeatureRows(cls).filter((r) => r.cells.Veils.on).map((r) => r.classLevel), [2, 6, 10, 14, 18]);

  // Text on an excluded level is kept, not destroyed, and says so.
  const excluded = c.classFeatureRows(cls).find((r) => !r.cells.Veils.on).level;
  c.setClassFeature(cls, excluded, 'Veils', 'typed before the rule');
  check('text outside the rule survives',
    c.data.progression.classFeatures[cls].byLevel[excluded].Veils, 'typed before the rule');
  check('and is flagged stranded',
    c.classFeatureRows(cls).find((r) => r.level === excluded).cells.Veils.stranded, true);

  // Clearing the rule opens the column back up.
  c.setClassFeatureColumnRule(cls, cols().indexOf('Veils'), '');
  check('an empty rule unlocks every level',
    c.classFeatureRows(cls).every((r) => r.cells.Veils.on), true);
  check('and is not stored', rulesOf('Veils'), undefined);

  // Round trip.
  c.setClassFeatureColumnRule(cls, cols().indexOf('Veils'), 'odd');
  const back = new Character(JSON.parse(JSON.stringify(c.toJSON())));
  check('rules survive save and reload',
    back.data.progression.classFeatures[cls].rules.Veils[0].rule, 'odd');

  c.removeClassFeatureColumn(cls, cols().indexOf('Veils'));
  check('removing a column removes its rule', rulesOf('Veils'), undefined);
}

console.log('several named rule groups can share one column');
{
  const c = new Character(load('angou'));          // level 20, so nothing is future
  const cls = c.progressionClasses()[0];
  c.addClassFeatureColumn(cls, 'Wild Talent');
  const at = () => c.data.progression.classFeatures[cls].columns.indexOf('Wild Talent');
  c.addClassFeatureRuleGroup(cls, at(), { name: 'Infusions', rule: 'odd, -5, -9, -13' });
  c.addClassFeatureRuleGroup(cls, at(), { name: 'Utility', rule: 'even' });

  const rows = c.classFeatureRows(cls);
  const at7 = (lvl, rs = rows) => rs.find((r) => r.level === lvl).cells['Wild Talent'];
  const owners = (lvl, rs) => at7(lvl, rs).fields.map((f) => f.group?.name);
  check('two groups sit on one column', c.classFeatureRuleGroups(cls, 'Wild Talent').length, 2);
  check('odd levels belong to the first',
    [owners(1), owners(3), owners(7)], [['Infusions'], ['Infusions'], ['Infusions']]);
  check('even levels to the second',
    [owners(2), owners(4), owners(6)], [['Utility'], ['Utility'], ['Utility']]);
  check('and the subtracted levels to neither',
    [owners(5), owners(9), owners(13)], [[null], [null], [null]]);
  check('which locks them', rows.filter((r) => !at7(r.level).on).map((r) => r.level), [5, 9, 13]);
  check('one group granting means one field',
    rows.every((r) => at7(r.level).fields.length === 1), true);
  check('each group keeps its own colour',
    c.classFeatureRuleGroups(cls, 'Wild Talent').map((g) => g.color).filter((x, i, a) => a.indexOf(x) === i).length, 2);

  // Overlap: both groups grant, so the level gets a field each.
  c.addClassFeatureRuleGroup(cls, at(), { name: 'Elemental', rule: '7' });
  const rows2 = c.classFeatureRows(cls);
  check('two groups on one level give two fields', owners(7, rows2), ['Infusions', 'Elemental']);
  check('in the order the groups are declared',
    at7(7, rows2).fields.map((f) => f.key), ['Infusions', 'Elemental']);
  check('and levels only one grants keep a single field', owners(3, rows2), ['Infusions']);

  // The braced form fills both fields at once.
  c.setClassFeatureRuleGroup(cls, at(), 2, { rule: '{Metakinesis, 5, +4}' });
  const braced = c.classFeatureRuleGroups(cls, 'Wild Talent')[2];
  check('{Name, rule} splits into both fields', [braced.name, braced.rule], ['Metakinesis', '5, +4']);

  // Emptying a group drops it; dropping the last unrules the column.
  c.setClassFeatureRuleGroup(cls, at(), 2, { name: '', rule: '' });
  check('an empty group is dropped', c.classFeatureRuleGroups(cls, 'Wild Talent').length, 2);
  c.removeClassFeatureRuleGroup(cls, at(), 1);
  c.removeClassFeatureRuleGroup(cls, at(), 0);
  check('removing the last group unrules the column',
    c.data.progression.classFeatures[cls].rules['Wild Talent'], undefined);
  check('so every level is live again',
    c.classFeatureRows(cls).every((r) => r.cells['Wild Talent'].on), true);

  // Groups round-trip whole.
  c.addClassFeatureRuleGroup(cls, at(), { name: 'Infusions', rule: 'odd', color: '#6ea8fe' });
  const back = new Character(JSON.parse(JSON.stringify(c.toJSON())));
  check('name, rule and colour all survive a reload',
    back.classFeatureRuleGroups(cls, 'Wild Talent'), [{ name: 'Infusions', rule: 'odd', color: '#6ea8fe' }]);
}

console.log('two rule groups on one level each get their own field');
{
  // Bryva's Blacksmith: Smithing Insight on "even, 1" and Creation Specialist
  // on "1, 5, +5" both grant at class levels 1, 10 and 20.
  const c = new Character(load('bryva'));
  const cls = 'Blacksmith';
  const col = 'Feature Selection';
  c.addClassFeatureColumn(cls, col);
  const at = () => c.data.progression.classFeatures[cls].columns.indexOf(col);
  c.addClassFeatureRuleGroup(cls, at(), { name: 'Smithing Insight', rule: 'even, 1' });
  c.addClassFeatureRuleGroup(cls, at(), { name: 'Creation Specialist', rule: '1, 5, +5' });

  const cell = (lvl) => c.classFeatureRows(cls).find((r) => r.level === lvl).cells[col];
  const names = (lvl) => cell(lvl).fields.map((f) => f.group?.name);
  check('a shared level stacks both groups', names(1), ['Smithing Insight', 'Creation Specialist']);
  check('and so do the later overlaps', [names(10), names(20)],
    [['Smithing Insight', 'Creation Specialist'], ['Smithing Insight', 'Creation Specialist']]);
  check('a level only one grants stays single', [names(2), names(5)],
    [['Smithing Insight'], ['Creation Specialist']]);
  check('a level neither grants has no group', names(3), [null]);

  // Level 1 already carries the sheet's own text, as one string. It belongs to
  // the first group that grants, and the second field is the one still owed --
  // which is the whole point: the slot was previously invisible.
  check('the sheet\'s text lands on the first group',
    cell(1).fields[0].text.startsWith('Recipes'), true);
  check('and the second group is the one still owed',
    cell(1).fields.map((f) => f.due), [false, true]);

  // Each field is written and read independently, and counted separately.
  const owed = () => c.classFeatureDue(cls)[col];
  const before = owed();
  c.setClassFeature(cls, 1, col, 'Blended Training', 'Creation Specialist');
  check('filling the empty field of a stacked level settles just it',
    [cell(1).fields[1].due, owed()], [false, before - 1]);
  check('and leaves the first field alone', cell(1).fields[0].text.startsWith('Recipes'), true);
  check('the cell now holds one entry per group',
    Object.keys(c.data.progression.classFeatures[cls].byLevel[1][col]),
    ['Smithing Insight', 'Creation Specialist']);

  // A single-field level still stores a plain string, as every sheet does.
  c.setClassFeature(cls, 2, col, 'Vegetables', 'Smithing Insight');
  check('a level with one field stays a plain string',
    c.data.progression.classFeatures[cls].byLevel[2][col], 'Vegetables');

  // Clearing one field leaves the other, and the cell collapses back to the
  // plain string it was before a second field existed.
  const sheetText = cell(1).fields[0].text;
  c.setClassFeature(cls, 1, col, '', 'Creation Specialist');
  check('clearing one field collapses the cell back to a string',
    c.data.progression.classFeatures[cls].byLevel[1][col], sheetText);
  check('and the other still reads back under its own group',
    cell(1).fields.map((f) => f.text), [sheetText, '']);

  // Text written before a second group existed belongs to the owning group.
  const c2 = new Character(load('bryva'));
  c2.addClassFeatureColumn(cls, col);
  c2.setClassFeature(cls, 1, col, 'written first');
  c2.addClassFeatureRuleGroup(cls, at(), { name: 'Smithing Insight', rule: 'even, 1' });
  c2.addClassFeatureRuleGroup(cls, at(), { name: 'Creation Specialist', rule: '1, 5, +5' });
  const first = c2.classFeatureRows(cls).find((r) => r.level === 1).cells[col];
  check('a bare string belongs to the first group that grants',
    first.fields.map((f) => f.text), ['written first', '']);
  c2.setClassFeature(cls, 1, col, 'written second', 'Creation Specialist');
  check('and survives writing the other field',
    c2.data.progression.classFeatures[cls].byLevel[1][col],
    { 'Smithing Insight': 'written first', 'Creation Specialist': 'written second' });

  // Renaming a group carries its text, the way renaming a column does.
  c2.setClassFeatureRuleGroup(cls, at(), 1, { name: 'Creation Spec.' });
  check('a renamed group keeps its text',
    c2.data.progression.classFeatures[cls].byLevel[1][col],
    { 'Smithing Insight': 'written first', 'Creation Spec.': 'written second' });
  check('and reads back under the new name',
    c2.classFeatureRows(cls).find((r) => r.level === 1).cells[col].fields.map((f) => f.text),
    ['written first', 'written second']);

  // Removing a group strands its text rather than deleting it.
  c2.removeClassFeatureRuleGroup(cls, at(), 1);
  const orphaned = c2.classFeatureRows(cls).find((r) => r.level === 1).cells[col];
  check('a removed group leaves its text stranded',
    orphaned.fields.map((f) => [f.group?.name, f.text, f.on]),
    [['Smithing Insight', 'written first', true], ['Creation Spec.', 'written second', false]]);
  check('flagged as an orphan', orphaned.fields[1].group.orphan, true);
  check('and not counted as owed', orphaned.fields[1].due, false);

  // Round trip, with both fields filled so the map form is what gets saved.
  c.setClassFeature(cls, 1, col, 'Blended Training', 'Creation Specialist');
  const back = new Character(JSON.parse(JSON.stringify(c.toJSON())));
  check('per-group text survives a reload',
    back.classFeatureRows(cls).find((r) => r.level === 1).cells[col].fields.map((f) => f.text),
    [sheetText, 'Blended Training']);
}

console.log('unfilled slots are counted, and only once you reach them');
{
  const c = new Character(load('saburo'));         // level 9, so 10-20 are plans
  const cls = 'L. Samurai';                        // runs 1-20, so class level == character level
  c.addClassFeatureColumn(cls, 'Veil');
  const at = () => c.data.progression.classFeatures[cls].columns.indexOf('Veil');
  c.addClassFeatureRuleGroup(cls, at(), { name: 'Veils', rule: '2, +4' });
  const cell = (lvl) => {
    const x = c.classFeatureRows(cls).find((r) => r.level === lvl).cells.Veil;
    return { ...x, ...x.fields[0] };     // one group here, so one field
  };

  check('a reached, empty, granted level is due', [cell(2).due, cell(6).due], [true, true]);
  check('an unreached one is only planned',
    [cell(10).due, cell(10).planned, cell(18).planned], [false, true, true]);
  check('a level that grants nothing is neither',
    [cell(3).due, cell(3).planned, cell(3).on], [false, false, false]);
  check('the count covers only what you owe now', c.classFeatureDue(cls).Veil, 2);

  c.setClassFeature(cls, 6, 'Veil', 'Cloak of Discretion');
  check('filling one settles it', [cell(6).due, c.classFeatureDue(cls).Veil], [false, 1]);
  c.setClassFeature(cls, 2, 'Veil', '   ');
  check('whitespace does not count as filled in', [cell(2).due, c.classFeatureDue(cls).Veil], [true, 1]);

  // An unruled column never nags: it has no notion of a slot.
  check('unruled columns owe nothing',
    c.classFeatureDue(cls)[c.data.progression.classFeatures[cls].columns[0]], undefined);
}

console.log('a gap in a track moves a rule off the character levels');
{
  // Saburo's Kheshig skips character level 2, so the class's own 2nd level is
  // character level 3: "a veil at 2 and every 4 thereafter" walks 3/7/11/15/19
  // rather than 2/6/10/14/18. This is the whole reason rules count class levels.
  const c = new Character(load('saburo'));
  const cls = 'Kheshig';
  check('the track really has a gap', c.classLevelsIn(cls).includes(2), false);
  c.addClassFeatureColumn(cls, 'Veil');
  const at = () => c.data.progression.classFeatures[cls].columns.indexOf('Veil');
  c.addClassFeatureRuleGroup(cls, at(), { name: 'Veils', rule: '2, +4' });
  const granting = () => c.classFeatureRows(cls).filter((r) => r.cells.Veil.on);

  check('class levels still walk 2, 6, 10, 14, 18',
    granting().map((r) => r.classLevel), [2, 6, 10, 14, 18]);
  check('but they land on shifted character levels',
    granting().map((r) => r.level), [3, 7, 11, 15, 19]);

  c.setClassFeatureRuleGroup(cls, at(), 0, { rule: 'char: 2, +4' });
  check('char: puts them back on the character levels',
    granting().map((r) => r.level), [6, 10, 14, 18]);   // character level 2 is not a Warlord level at all
}

console.log('feature cells follow their class level when a track gains or loses one');
{
  // A cell is stored under the character level it sits on; the rule that says
  // which cells are writable counts class levels. Close the gap in Saburo's
  // Kheshig and every class level lands a row lower -- the grants move,
  // because they are computed, and the text used to stay where it was, so a
  // column written on "2, +4" came back with its veils on the rows between
  // the ones that grant them.
  const c = new Character(load('saburo'));
  const cls = 'Kheshig';
  const track = c.data.progression.levels[0].classes.indexOf(cls);
  const at = () => c.data.progression.classFeatures[cls].columns.indexOf('Veil');
  c.addClassFeatureColumn(cls, 'Veil');
  c.addClassFeatureRuleGroup(cls, at(), { name: 'Veils', rule: '2, +4' });

  // One pick per granted level, each naming the class level it was written for.
  const granting = () => c.classFeatureRows(cls).filter((r) => r.cells.Veil.on);
  for (const row of granting()) c.setClassFeature(cls, row.level, 'Veil', `veil ${row.classLevel}`);
  const written = () => c.classFeatureRows(cls)
    .flatMap((r) => r.cells.Veil.fields.filter((f) => f.text.trim())
      .map((f) => `${r.classLevel}:${f.text}`));
  const want = [2, 6, 10, 14, 18].map((n) => `${n}:veil ${n}`);

  check('the picks start on the class levels the rule grants', written(), want);
  check('which are shifted rows, because the track skips one',
    granting().map((r) => r.level), [3, 7, 11, 15, 19]);

  c.setProgressionClass(2, track, cls);
  check('closing the gap moves the grants down a row',
    granting().map((r) => r.level), [2, 6, 10, 14, 18]);
  check('and carries every pick with them', written(), want);
  check('so nothing is left stranded',
    c.classFeatureRows(cls).some((r) => r.cells.Veil.stranded), false);

  c.setProgressionClass(2, track, null);
  check('opening it again is the way back', written(), want);

  // A class that loses its last level has a class level with no row. Its cell
  // is parked rather than folded into the row that took its place.
  const last = c.classFeatureRows(cls).at(-1);
  check('the last row is the class\'s 19th level', [last.level, last.classLevel], [20, 19]);
  c.setClassFeature(cls, last.level, 'Veil', 'the last one');
  c.setProgressionClass(20, track, null);
  check('a class level the character no longer has is parked, not dropped',
    Object.keys(c.classFeatureParked(cls)), ['19']);
  check('and the picks that still have a level are untouched', written(), want);
  c.setProgressionClass(20, track, cls);
  check('the parked cell comes back with the level',
    c.classFeatureRows(cls).at(-1).cells.Veil.fields.map((f) => f.text), ['the last one']);
  check('leaving the bay empty', Object.keys(c.classFeatureParked(cls)).length, 0);

  // Whole-track edits move by the same rule.
  c.fillProgressionTrack(track, cls);
  check('filling the track keeps every pick on its class level',
    written().filter((x) => !x.startsWith('19:')), want);
}

console.log('a feature group whose class has left the progression can be deleted');
{
  const c = new Character(load('saburo'));
  const groups = () => Object.keys(c.data.progression.classFeatures);
  const track = c.data.progression.levels[1].classes.indexOf('Wizard');
  check('Wizard runs for one level of the progression', c.classLevelsIn('Wizard'), [2]);
  c.removeClassFeatureGroup('Wizard');
  check('so its group will not be deleted', groups().includes('Wizard'), true);

  c.setProgressionClass(2, track, null);
  check('taking that level away leaves the group behind',
    [c.classLevelsIn('Wizard').length, groups().includes('Wizard')], [0, true]);
  check('still showing what it holds',
    c.classFeatureRows('Wizard').some((r) => Object.values(r.cells)
      .some((cell) => cell.fields.some((f) => f.text.trim()))), true);

  c.removeClassFeatureGroup('Wizard');
  check('and now it can go', groups().includes('Wizard'), false);
  check('while the classes the progression still names stay',
    ['L. Samurai', 'Kheshig'].every((n) => groups().includes(n)), true);
  const back = new Character(JSON.parse(JSON.stringify(c.toJSON())));
  check('the delete survives a save', Object.keys(back.data.progression.classFeatures).includes('Wizard'), false);
}

console.log('imported characters gain no rules');
for (const id of IDS) {
  const c = new Character(load(id));
  const groups = Object.values(c.data.progression.classFeatures);
  check(`${id} every group has a rules map`, groups.every((g) => g.rules && typeof g.rules === 'object'), true);
  check(`${id} but no column is gated on import`,
    groups.every((g) => Object.keys(g.rules).length === 0), true);
  check(`${id} so every feature cell stays live`,
    c.progressionClasses().every((n) => c.classFeatureRows(n)
      .every((r) => Object.values(r.cells).every((x) => x.on && !x.ruled))), true);
  check(`${id} and nothing is reported as owed`,
    c.progressionClasses().every((n) => Object.keys(c.classFeatureDue(n)).length === 0), true);
}

console.log('a rule saved as a bare string still loads');
{
  const raw = load('angou');
  const c0 = new Character(raw);
  const cls = c0.progressionClasses()[0];
  const json = JSON.parse(JSON.stringify(c0.toJSON()));
  // What the first version of this feature wrote to localStorage.
  json.progression.classFeatures[cls].rules = { Features: 'odd' };
  const c = new Character(json);
  check('the string becomes one unnamed group',
    c.classFeatureRuleGroups(cls, 'Features').map((g) => [g.name, g.rule]), [['', 'odd']]);
  check('with a colour filled in', /^#[0-9a-f]{6}$/.test(c.classFeatureRuleGroups(cls, 'Features')[0].color), true);
  check('and it gates the same levels',
    c.classFeatureRows(cls).filter((r) => r.cells.Features.on).map((r) => r.classLevel),
    [1, 3, 5, 7, 9, 11, 13, 15, 17, 19]);
}

console.log('item crafting reproduces the workbook, then recalculates');
{
  // Bryva is the only character whose Item Crafting tab was filled in, so her
  // numbers are the fixed point: 5 crafting bonuses at x2 = x6, 6,000 mana of
  // progress a day (her workbook summed them to x10; the sheet adds one less
  // than each says past the first, see craftingSpeed), a 10% reduction on a half-cost item, a 200,000 ring that
  // costs 90,000 and sells at cost, and a take-10 check off Craft (Weapons).
  const c = new Character(load('bryva'));
  const cr = c.data.crafting;
  const p = cr.projects[0];
  check('the raw tab is gone', (c.data.sheetTabs || []).some((t) => t.name === 'Item Crafting'), false);
  check('speed per day', cr.calc.speedPerDay, 6000);
  check('base cost fraction', cr.calc.baseFraction, 0.5);
  check('reductions compound', cr.calc.compounding, 0.9);
  check('value : craft ratio', cr.calc.ratio, 0.45);
  check('item and value', [p.name, p.calc.value], ['Ring of Flexibility', 200000]);
  check('final crafting cost', p.calc.cost, 90000);
  check('gross profit', p.calc.gross, 110000);
  check('final sale at a 100% discount is cost', p.calc.sale, 90000);
  check('net profit', p.calc.net, 0);
  check('days to complete', [p.calc.days, p.calc.daysExact], [34, 33.33]);
  // Progress is measured against the item's base price, not what it cost to
  // make: 200,000 / 6,000 a day, never 90,000 / 6,000.
  check('days come off the base price', p.calc.basis, p.calc.value);
  c.set('crafting.timeBasis', 'cost');
  check('the crafting-cost basis is the other option', [p.calc.basis, p.calc.days], [90000, 15]);
  c.set('crafting.timeBasis', 'value');
  check('and back', [p.calc.basis, p.calc.days], [200000, 34]);
  check('check is take 10 + Craft (Weapons)', p.calc.check, 56);
  check('and names the skill it used', cr.calc.skill, 'Craft (Weapons)');

  // "+5 Rush" was a note the sheet could not add up. It is an adjustment now.
  check('the DC note became an adjustment', p.dcAdjustments.map((a) => [a.label, a.value]), [['Rush', 5]]);
  check('so the DC includes it', p.calc.dc, 15);

  // Bryva's Armiger block (M2:S9) is not modelled, but it is not lost either.
  check('unmodelled cells kept', cr.sourceExtras.length, 7);
  check('with their content', cr.sourceExtras[1].cells.slice(0, 2), ['Weapon', 'Handwraps 1']);

  // Live recalculation.
  c.setItem('crafting.speedIncreases', 3, 'enabled', false);   // Demiplane off
  check('one bonus fewer is x5', c.data.crafting.calc.speedPerDay, 5000);
  check('so the ring takes longer', p.calc.days, 40);
  c.setItem('crafting.speedIncreases', 3, 'enabled', true);

  c.set('crafting.baseCostIndex', 1);                          // a third, not a half
  check('a third of market value', c.data.crafting.calc.ratio, 0.3);
  check('costs 60,000', p.calc.cost, 60000);
  c.set('crafting.baseCostIndex', 0);
  check('back to 90,000', p.calc.cost, 90000);

  // CEILING() over binary floats: 200000 x 0.5 x 0.9 must not round to 90001.
  check('no float drift in the price', p.calc.cost, 90000);

  c.set('crafting.discount', 25);
  check('a 25% discount sells at 150,000', p.calc.sale, 150000);
  check('for 60,000 profit', p.calc.net, 60000);
  c.setItem('crafting.projects', 0, 'zeroProfit', true);
  check('zero profit sells at cost', [p.calc.sale, p.calc.net], [90000, 0]);
  check('and the post says so', p.calc.craftPost.includes('**Profit**: No Profit'), true);
  c.setItem('crafting.projects', 0, 'zeroProfit', false);
  c.setItem('crafting.projects', 0, 'discountOverride', 0);
  check('a per-project override wins', p.calc.sale, 200000);
  c.setItem('crafting.projects', 0, 'discountOverride', null);
  c.set('crafting.discount', 100);

  // Bypassed requirements are +5 DC each.
  c.listAdd('crafting.projects.0.bypassed', { label: 'Craft Wondrous Item', enabled: true });
  check('bypassing raises the DC', p.calc.dc, 20);
  check('and says why', p.calc.dcParts, ['Rush +5', 'bypass: Craft Wondrous Item +5']);
  c.listRemove('crafting.projects.0.bypassed', 0);

  // Amounts may be formulas, resolved in the trackers' sandbox and audited.
  c.listAdd('crafting.speedIncreases', { label: 'Workshop', kind: 'flat', value: 'level * 100', enabled: true });
  check('a formula amount resolves', c.data.crafting.speedIncreases.at(-1).valueNum, 1600);
  check('and feeds the speed', c.data.crafting.calc.speedPerDay, (1000 + 1600) * 6);
  const audited = c.audit().filter((r) => r.source === 'crafting');
  check('it is in the audit', audited.map((r) => [r.formula, r.value, r.status]), [['level * 100', 1600, 'ok']]);

  c.setItem('crafting.speedIncreases', c.data.crafting.speedIncreases.length - 1, 'value', 'level * bogus');
  const broken = c.audit().find((r) => r.source === 'crafting');
  check('a bad reference is flagged, not thrown', broken.status, 'error');
  check('and the speed falls back to the rest', c.data.crafting.calc.speedPerDay, 6000);
  c.listRemove('crafting.speedIncreases', c.data.crafting.speedIncreases.length - 1);

  // The generated Discord post is the sheet's own format.
  check('crafting post', p.calc.craftPost.split('\n'), [
    '**Crafting**: Ring of Flexibility',
    `**Crafter**: ${c.data.crafting.sellerName || c.data.identity.name}`,
    '**Value**: 200000 mana',
    '**Cost**: 90000 mana',
    '**Profit**: 0 mana',
    '**DC**: 15 (Rush +5)',
    '**Check**: 56',
    '**Time to Completion**: 34 (33.33) days',
    '**Resources used:** ',
    '**Notes/Description**: ',
  ]);
  check('marketplace post', p.calc.marketPost.split('\n')[0], '**Character Name:** Nakano Bryva');
}

console.log('the three modelled sub-systems replace their raw grids');
{
  // Every character's Akashic, Maneuvers and Vancian tab is read once into a
  // structured block, and the grid it came from is retired so the two cannot
  // drift apart.
  for (const id of IDS) {
    const c = new Character(load(id));
    const names = (c.data.sheetTabs || []).map((t) => t.name);
    check(`${id} keeps no raw Akashic grid`, names.includes('Akashic'), false);
    check(`${id} keeps no raw Maneuvers grid`, names.includes('Maneuvers'), false);
    check(`${id} keeps no raw Vancian grid`, names.includes('Vancian Magic'), false);
    check(`${id} has an akashic block`, !!c.data.akashic, true);
    check(`${id} has a maneuvers block`, !!c.data.maneuvers, true);
    check(`${id} has a vancian block`, !!c.data.vancian, true);
  }

  // Vancian Magic held no character data on any of these sheets: the one cell
  // that varied between them repeated identity.primordiaTechnique.
  for (const id of IDS) {
    const c = new Character(load(id));
    check(`${id} vancian imports empty`, c.data.vancian.classes.length, 0);
    check(`${id} vancian leaves no residue`, c.data.vancian.sourceExtras.length, 0);
  }
}

console.log('akashic -- veil DCs come back from base DC plus essence');
{
  const c = new Character(load('angou'));
  const a = c.data.akashic;
  check('veilweaving class read', [a.classes[0].name, a.classes[0].mod], ['Incanter', 'Con']);
  check('essence cap and bonus cap', [a.classes[0].essenceCap, a.classes[0].bonusCap], [4, 3]);
  check('total cap is computed, not stored', a.classes[0].totalCap, 7);
  check('base DC', a.baseDC, 25);
  check('steady veil DC', a.steadyVeilDC, 35);

  // The workbook's own "Used/Total" read 20/20.
  check('essence pool', a.calc.pool, 20);
  check('essence invested matches the sheet', a.calc.used, 20);
  check('nothing left over', a.calc.free, 0);

  const shaped = a.slots.filter((s) => s.veils.length);
  check('only shaped slots hold veils', shaped.length, 4);
  const hands = a.slots.find((s) => s.slot === 'Hands');
  check('twinveil holds two', [hands.twinveil, hands.veils.length], [true, 2]);
  check('and both carry their own essence', hands.veils.map((v) => v.essence), [7, 7]);
  check('DC is base + essence', hands.veils.map((v) => v.dc), [32, 32]);

  const marilith = a.slots.find((s) => s.slot === 'Shoulder').veils[0];
  check("Marilith's Aspect DC", [marilith.essence, marilith.dc], [6, 31]);

  // Pinning the base DC moves every veil with it.
  c.set('akashic.baseDCOverride', 30);
  check('a new base DC lifts every veil', a.slots.find((s) => s.slot === 'Shoulder').veils[0].dc, 36);
  c.set('akashic.baseDC', 25);

  // Essence spent is the sum across every shaped veil.
  c.setItem('akashic.slots.5.veils', 0, 'essence', 10);
  check('spending more essence is counted', c.data.akashic.calc.used, 24);
  check('and shows as over budget', c.data.akashic.calc.free, -4);
  check('and over the per-veil cap', c.data.akashic.calc.overCap.length, 1);
  c.setItem('akashic.slots.5.veils', 0, 'essence', 6);
  check('and back again', c.data.akashic.calc.used, 20);
}

console.log('akashic -- essence spent reproduces every sheet');
{
  // The workbook's own "Used/Total" cell, against what the model adds up from
  // the veils and receptacles that hold the essence.
  const sheetUsedTotal = (doc) => {
    for (const row of doc.extraTabs?.Akashic?.rows || []) {
      const i = row.cells.findIndex((v) => String(v).trim() === 'Used/Total');
      if (i >= 0) return String(row.cells[i + 1]);
    }
    return null;
  };
  for (const id of IDS) {
    const doc = load(id);
    const k = new Character(doc).data.akashic.calc;
    check(`${id} essence used/total`, `${k.used}/${k.pool}`, sheetUsedTotal(doc));
  }

  // Narockro's receptacles put an on/off tick between the name and the
  // essence, so the essence column is found by its heading rather than
  // assumed to be the next one along -- otherwise the tick reads as a point.
  const n = new Character(load('narockro')).data.akashic;
  const caged = n.otherReceptacles.find((r) => r.name === 'The Caged Sun');
  check('a ticked receptacle keeps its essence', [caged.essence, caged.active], [3, true]);
  check('and an unticked one holds none',
    n.otherReceptacles.find((r) => r.name === 'Spoils of War').essence, 0);
  check('nothing is left unclaimed', n.sourceExtras.length, 0);
}

console.log('akashic -- a veil is a name and a description, not one cell');
{
  const c = new Character(load('saburo'));
  const veil = (name) => [...c.data.akashic.slots, ...c.data.akashic.kheshig]
    .flatMap((s) => s.veils).find((v) => v.name === name);

  // The workbook had one cell per veil, so the effect was written into it in
  // brackets. The bracketed half is a description.
  check('the bracketed half becomes the description',
    veil('Citadel Banner').desc, '20-foot radius, +4 Atk/AC');
  check('a veil with no brackets has no description',
    veil('Binding of the Immortal').desc, '');
  // Only the outermost brackets split; inner ones are part of the text.
  check('inner brackets stay in the description',
    veil('Bloodburst Blade').desc,
    'Up to 3 Blood Points x 13 (Int Mod + Invested Essence x2) Damage');
  check('a multi-line description keeps its lines',
    veil('Deathgrip Gauntlets').desc.includes('\n'), true);

  // A description resolves {…} the way it did when veils were grid cells.
  const si = c.data.akashic.slots.findIndex((s) => s.veils.length);
  c.setItem(`akashic.slots.${si}.veils`, 0, 'desc', 'holds {= 2 + 3} charges');
  const seg = c.renderProse(c.data.akashic.slots[si].veils[0].desc);
  check('a description computes its formulas', seg.map((s) => s.value ?? s.text), ['holds ', 5, ' charges']);

  // A name defined in a veil is visible to the rest of the sheet.
  c.setItem(`akashic.slots.${si}.veils`, 0, 'desc', '{veil_bonus = 4} to hit');
  check('and can define a name others read',
    c.renderProse('{veil_bonus}').map((s) => s.value), [4]);
}

console.log('akashic -- invested essence is readable from a formula');
{
  const raw = load('angou');
  const c = new Character(raw);
  const e = c.scope().essence;

  // The workbook published one defined name per receptacle. The same numbers
  // have to be reachable here, or a veil that scales off its own investment
  // has nothing to read.
  for (const [key, name] of [
    ['hands', 'VeilEssenceHands'], ['hands2', 'VeilEssenceHands2'],
    ['shoulder', 'VeilEssenceShoulder'], ['shoulder2', 'VeilEssenceShoulder2'],
    ['head', 'VeilEssenceHead'], ['belt', 'VeilEssenceBelt'],
    ['weapon', 'VeilEssenceWeapon'], ['armor', 'VeilEssenceArmor'],
  ]) {
    check(`essence.${key} matches ${name}`, e[key], raw.named[name]);
  }
  check('the pool totals are there too',
    [e.pool, e.used, e.free, e.cap], [20, 20, 0, 7]);

  // A slot with nothing in it answers zero rather than failing to resolve.
  check('an empty slot reads zero', e.voice, 0);
  check('and so does its twin', e.voice2, 0);

  // Reachable from an actual formula, not just present on the scope object.
  check('a formula can read a receptacle',
    c.renderProse('{= essence.hands * 2}').map((s) => s.value), [14]);
  check('and the free pool', c.renderProse('{= essence.pool - essence.used}').map((s) => s.value), [0]);

  // A veil's own description reads its investment without naming its slot.
  const si = c.data.akashic.slots.findIndex((s) => s.slot === 'Shoulder');
  const veil = c.data.akashic.slots[si].veils[0];
  check('essence.self is the veil it is written on',
    c.renderProse('{= essence.self}', c.veilScope(veil)).map((s) => s.value), [6]);
  check('without a veil there is no self',
    c.renderProse('{= essence.self}').map((s) => s.error !== undefined), [true]);

  // ...and it works in a definition, not only in a displayed value.
  c.setItem(`akashic.slots.${si}.veils`, 0, 'desc', '{marilith_dmg = essence.self * 3} damage');
  check('a definition resolves against the veil it sits on',
    c.renderProse('{marilith_dmg}').map((s) => s.value), [18]);

  // Changing the investment moves everything that reads it.
  c.setItem(`akashic.slots.${si}.veils`, 0, 'essence', 4);
  check('and follows the essence when it changes',
    [c.scope().essence.shoulder, c.renderProse('{marilith_dmg}').map((s) => s.value)[0]], [4, 12]);
  c.setItem(`akashic.slots.${si}.veils`, 0, 'essence', 6);

  // A receptacle that is not a slot is named too.
  const n = new Character(load('narockro'));
  check('an other receptacle is named after itself',
    n.renderProse('{= essence.the_caged_sun}').map((s) => s.value), [3]);
}

console.log('akashic -- Kheshig receptacles name a slot instead of filling one');
{
  const c = new Character(load('saburo'));
  const k = c.data.akashic.kheshig;
  check('both receptacles read', k.map((r) => r.label), KHESHIG_VEILS);
  check('weapon veil slot', [k[0].slot, k[0].bound], ['Hands', true]);
  check('its veil and essence', [k[0].veils[0].name.slice(0, 16), k[0].veils[0].essence], ['Bloodburst Blade', 3]);
  check('DC is base + essence', k[0].veils[0].dc, 20);
  check('armor veil slot', k[1].slot, 'Shoulder');
}

console.log('akashic -- spell points condense into temporary essence');
{
  const c = new Character(load('angou'));
  const a = c.data.akashic;
  const sp = () => c.data.training.magic;

  check('nothing condensed to begin with', [a.calc.temp, a.calc.spSpent], [0, 0]);
  check('and the day is just the pool', [a.calc.total, a.calc.free], [20, 0]);
  const totalSP = sp().totalSP;
  check('the whole spell-point pool is castable', sp().availableSP, totalSP);

  // Two points to the essence, which lasts the day and sits on top of the pool.
  c.set('akashic.essence.spTemp', 3);
  check('three temporary essence', c.data.akashic.calc.temp, 3);
  check('costs six spell points', c.data.akashic.calc.spSpent, 6);
  check('and widens the day', [c.data.akashic.calc.total, c.data.akashic.calc.free], [23, 3]);
  check('the pool itself does not move', c.data.akashic.calc.pool, 20);

  // The points are spent whether or not the essence gets invested.
  check('spell points come off the total', sp().spOnEssence, 6);
  check('leaving that much to cast with', sp().availableSP, totalSP - 6);
  check('and the total itself is untouched', sp().totalSP, totalSP);

  // Asking for more than the character has is flagged, not clamped: the number
  // typed is kept so it can be corrected rather than silently rewritten.
  c.set('akashic.essence.spTemp', 60);
  check('over-condensing is counted', c.data.akashic.calc.spSpent, 120);
  check('and says how far short it falls', c.data.akashic.calc.spShort, 120 - totalSP);
  check('the magic side agrees', [sp().spShort, sp().availableSP], [120 - totalSP, totalSP - 120]);

  // Half an essence is not a thing, and neither is a negative one.
  c.set('akashic.essence.spTemp', 2.5);
  check('a fraction rounds down', c.data.akashic.calc.temp, 2);
  c.set('akashic.essence.spTemp', -4);
  check('and a negative reads as none', [c.data.akashic.calc.temp, c.data.akashic.calc.spSpent], [0, 0]);

  // A formula reads the day's essence the same way the panel does.
  c.set('akashic.essence.spTemp', 3);
  const e = c.scope().essence;
  check('essence.temp and essence.total', [e.temp, e.total], [3, 23]);
  check('while essence.pool stays the day\'s own', e.pool, 20);
  check('caster.spAvailable follows', c.scope().caster.spAvailable, totalSP - 6);

  // And it is the player's choice, so it survives a round trip.
  const back = new Character(JSON.parse(JSON.stringify(c.toJSON())));
  check('a saved sheet remembers what was condensed', back.data.akashic.calc.temp, 3);
  check('and it is still off the spell points',
    back.data.training.magic.availableSP, totalSP - 6);
}

console.log('maneuvers -- a catalogue of ticks, counted rather than stored');
{
  // Narockro is the only character who uses the tab; the other five carry it
  // as an untouched blank template, which must import to nothing at all.
  for (const id of IDS.filter((x) => x !== 'narockro')) {
    const c = new Character(load(id));
    check(`${id} has no disciplines`, c.data.maneuvers.disciplines.length, 0);
    check(`${id} leaves no residue`, c.data.maneuvers.sourceExtras.length, 0);
  }

  const c = new Character(load('narockro'));
  const m = c.data.maneuvers;
  check('six disciplines', m.disciplines.map((d) => d.name), [
    'Golden Lion', 'Radiant Dawn', 'Primal Fury', 'Shattered Mirror', 'Veiled Moon', 'Leaden Hyena',
  ]);
  // The maneuvers themselves come from the shared catalogue, so the character
  // stores only the names it readied.
  check('only the readied names are stored',
    m.disciplines.every((d) => Array.isArray(d.known)), true);
  check('the discipline still offers its whole list',
    m.disciplines[0].entries.length, disciplineEntries('Golden Lion').length);

  // The sheet's own header read 10/11 maneuvers and 4/4 stances.
  check('maneuvers known', m.calc.maneuvers, 10);
  check('maneuvers allowed', m.calc.possibleManeuvers, 11);
  check('stances known', m.calc.stances, 4);
  check('stances allowed', m.calc.possibleStances, 4);
  check('the build is legal', m.calc.legal, true);

  // The sheet's per-discipline counts were maneuvers and stances together.
  check('per-discipline counts reproduce the sheet',
    m.disciplines.map((d) => d.knownManeuvers + d.knownStances), [2, 7, 0, 3, 2, 0]);

  const gl = m.disciplines[0];
  check('entries carry their level and kind',
    gl.entries[0].level >= 1 && ['maneuver', 'stance'].includes(gl.entries[0].kind), true);
  check('a stance is typed as one', gl.entries.some((e) => e.kind === 'stance' && e.type === 'Stance'), true);

  // Readying one more maneuver takes the build to its allowance, and the one
  // after that past it. A maneuver is named rather than indexed, because the
  // row it sits on belongs to the catalogue.
  const spare = gl.entries.filter((e) => !e.known && e.kind !== 'stance');
  c.toggleManeuver('maneuvers.disciplines.0', spare[0].name, true);
  check('readying one is counted', c.data.maneuvers.calc.maneuvers, 11);
  check('still legal at the limit', c.data.maneuvers.calc.legal, true);
  c.toggleManeuver('maneuvers.disciplines.0', spare[1].name, true);
  check('one over is flagged', c.data.maneuvers.calc.legal, false);
  c.toggleManeuver('maneuvers.disciplines.0', spare[1].name, false);
  c.toggleManeuver('maneuvers.disciplines.0', spare[0].name, false);
  check('and unreadying puts it back', c.data.maneuvers.calc.maneuvers, 10);

  // A discipline is trained by name; its maneuvers come from the catalogue.
  c.listAdd('maneuvers.disciplines', { name: 'Silver Crane', known: [], custom: [] });
  const added = c.data.maneuvers.disciplines.at(-1);
  check('a newly trained discipline arrives fully stocked',
    added.entries.length, disciplineEntries('Silver Crane').length);
  check('with nothing readied yet', added.knownManeuvers + added.knownStances, 0);
}

console.log('maneuvers -- every one links to its page on the wiki');
{
  check('spaces become underscores',
    wikiUrl('Demoralizing Roar'), 'https://metzo.miraheze.org/wiki/Demoralizing_Roar');
  // Google Sheets autocorrected most apostrophes in the catalogue to U+2019.
  // Both spellings have to reach the same page.
  check('a curly apostrophe is straightened first',
    wikiUrl('Seraph’s Wrath'), 'https://metzo.miraheze.org/wiki/Seraph%27s_Wrath');
  check('and a plain one lands in the same place',
    wikiUrl("Seraph's Wrath"), wikiUrl('Seraph’s Wrath'));
  check('hyphens survive', wikiUrl('Iron-Breaking Palm'),
    'https://metzo.miraheze.org/wiki/Iron-Breaking_Palm');
  check('a colon is encoded', wikiUrl('Lesson I: Balance'),
    'https://metzo.miraheze.org/wiki/Lesson_I%3A_Balance');
  check('nothing to link to gives no link', [wikiUrl(''), wikiUrl('  '), wikiUrl(null)],
    [null, null, null]);

  // Nothing in the catalogue should reach the wiki as a mangled escape.
  const names = [...new Set(catalogue.disciplines.flatMap((d) => d.entries.map((e) => e.name)))];
  const mangled = names.filter((n) => /%E2%80|%C2|%EF%BF/.test(wikiUrl(n) || ''));
  check('no maneuver produces a mojibake link', mangled, []);
  check('every maneuver has one', names.filter((n) => !wikiUrl(n)), []);
}

console.log('vancian -- spell DCs pick up the casting stat the sheet never had');
{
  const c = new Character(load('nico'));
  c.listAdd('vancian.classes', {
    name: 'Hedgewitch', slotType: '', stat: 'Int', stat2: '', types: '',
    casterLevelOverride: 15, concentration: 0,
    spells: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((level) => ({ level, perDay: null, known: null })),
  });
  const v = c.data.vancian.classes[0];
  check('the stat modifier is read off the character', v.statMod, c.data.abilities.int.totalMod);
  check('DC is 10 + level + stat mod',
    v.spells.map((s) => s.dc), v.spells.map((s) => 10 + s.level + v.statMod));

  c.setItem('vancian.classes.0.spells', 3, 'perDay', 4);
  c.setItem('vancian.classes.0.spells', 4, 'perDay', 2);
  check('slots per day are totalled', c.data.vancian.classes[0].totalPerDay, 6);
}

console.log('vancian -- the shared casting table, read by header and not by order');
{
  check('every class in the tab is extracted', castingTableNames().length, 34);

  // The tab's column A is the dropdown's option list and is in a different
  // order from the ten-column blocks across row 1: A's second entry is Druid
  // while the second block is Sorcerer. Indexing blocks by that order would
  // hand 32 of the 34 classes another class's table, so a couple of rows are
  // pinned here against numbers read straight off the sheet.
  check('Cleric CL20 slots per day are the table\'s own row',
    castingTable('Cleric').perDay[19], [4, 4, 4, 4, 4, 4, 4, 4, 4, 4]);
  check('Druid did not get the Sorcerer block',
    castingTable('Druid').perDay[19], castingTable('Druid').perDay[19].map(() => 4));
  check('Occultist stops at 6th like a six-level caster',
    castingTable('Occultist').perDay[19], [null, 5, 5, 5, 5, 5, 5, null, null, null]);

  // Only two classes carry the third table -- the domain slots a cleric's
  // formula asked for, which the sheet showed by gluing " +1" onto the count.
  check('Cleric carries domain slots', castingTable('Cleric').bonus[19],
    [null, 1, 1, 1, 1, 1, 1, 1, 1, 1]);
  check('Wizard carries none', castingTable('Wizard').bonus, null);

  // The table lists a domain slot at all nine levels, but one at a level the
  // cleric cannot reach is not a slot he could ever fill.
  {
    const c = new Character(load('nico'));
    c.listAdd('vancian.classes', {
      name: 'Cleric', slotType: 'Cleric', stat: 'Wis', stat2: '',
      prep: 'prepared', source: 'divine', casterLevelOverride: 20, concentration: 0,
      spells: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((level) => ({ level, perDay: null, known: null })),
    });
    const v = c.data.vancian.classes[0];
    const unreachable = v.spells.filter((s) => s.slots === null && !s.atWill);
    check('a cleric whose stat stops short shows no slots there',
      unreachable.length > 0, true);
    check('and no domain slot beside them',
      unreachable.map((s) => s.classBonus), unreachable.map(() => null));
    check('the levels he does reach keep theirs',
      v.spells.filter((s) => s.level >= 1 && s.slots !== null).every((s) => s.classBonus === 1), true);
  }

  // Both were appended to the tab without widening the named range the sheet's
  // own HLOOKUP went through, so on the sheet they had full tables that nothing
  // could reach.
  for (const name of ['Legendary Sorceror', 'Pale Theologian']) {
    check(`${name} is reachable here`, !!castingTable(name)?.perDay, true);
  }
}

console.log('vancian -- slots per day come back from the table, the stat and the gate');
{
  /** Raise an ability to an exact score through the build's untyped column. */
  const setScore = (c, ability, target) => {
    const untyped = Number(c.data.statsBuild?.[ability]?.untyped) || 0;
    c.set(`statsBuild.${ability}.untyped`,
      untyped + (target - (Number(c.data.abilities[ability].tempScore) || 0)));
    c.recompute();
    return c.data.abilities[ability].totalMod;
  };
  const add = (c, fields) => {
    c.listAdd('vancian.classes', {
      name: '', slotType: '', stat: '', stat2: '', prep: '', source: '',
      casterLevelOverride: 0, concentration: 0,
      spells: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((level) => ({ level, perDay: null, known: null })),
      ...fields,
    });
    return c.data.vancian.classes[c.data.vancian.classes.length - 1];
  };
  const slots = (v) => v.spells.map((s) => (s.atWill ? '∞' : (s.slots === null ? '—' : s.slots)));
  const known = (v) => v.spells.map((s) => (s.knownCount === null ? '—' : s.knownCount));

  // A wizard with Int 54 off one of the sheets that arrived with this filled
  // in. Every number is the sheet's, bar 0th -- see below.
  {
    const c = new Character(load('nico'));
    check('Int 54 is a +22 modifier', setScore(c, 'int', 54), 22);
    const v = add(c, {
      name: 'Wizard', slotType: 'Wizard', stat: 'Int',
      prep: 'prepared', source: 'arcane', casterLevelOverride: 20,
    });
    check('a prepared wizard at CL20 with +22',
      slots(v), [4, 10, 10, 9, 9, 9, 9, 8, 8, 8]);
    // A spellbook is not slot-derived, so the column means nothing for them --
    // and that is what makes 0th fall through to the table's four prepared
    // cantrips rather than the unlimited the older template showed.
    check('a prepared caster has no spells-known column', known(v), Array(10).fill('—'));

    const o = add(c, {
      name: 'Occultist', slotType: 'Occultist', stat: 'Int',
      prep: 'spontaneous', source: 'occult', casterLevelOverride: 20,
    });
    check('a spontaneous occultist at CL20 with +22',
      slots(o), ['—', 11, 11, 10, 10, 10, 10, '—', '—', '—']);
    check('and its known list comes from the table',
      known(o), ['—', 5, 5, 5, 5, 5, 5, '—', '—', '—']);
  }

  // An oracle at caster level 4 with Cha 21.
  {
    const c = new Character(load('nico'));
    check('Cha 21 is a +5 modifier', setScore(c, 'cha', 21), 5);
    const v = add(c, {
      name: 'Oracle', slotType: 'Oracle', stat: 'Cha',
      prep: 'spontaneous', source: 'divine', casterLevelOverride: 4,
    });
    check('a spontaneous oracle at CL4 with +5', slots(v), ['∞', 8, 4, '—', '—', '—', '—', '—', '—', '—']);
    check('its orisons are at will', v.spells[0].atWill, true);
    check('known is the table verbatim, with no ability bonus',
      known(v), [6, 3, 1, '—', '—', '—', '—', '—', '—', '—']);
    check('bonus slots are separated from the base',
      [v.spells[1].base, v.spells[1].abilityBonus], [6, 2]);

    // The score gates the level: 10 + the spell level to cast there at all.
    const low = add(c, {
      name: 'Oracle', slotType: 'Oracle', stat: 'Str',
      prep: 'spontaneous', source: 'divine', casterLevelOverride: 4,
    });
    check('a stat too low to reach 1st level casts nothing there',
      low.spells[1].slots, null);
  }
}

console.log('vancian -- a typo in a class name costs nothing');
{
  // The sheet joined a block to the Planner by an exact string match, so one
  // mistyped character zeroed the entire block in silence. Both sides of that
  // join now forgive a slip.
  check('a substitution', closestName(';egendary druid', ['legendary druid', 'psion']), 'legendary druid');
  check('a transposition', closestName('Oracel', castingTableNames()), 'Oracle');
  check('a dropped letter', closestName('Wizrd', castingTableNames()), 'Wizard');
  check('case and spacing never count', closestName('  occULTist ', castingTableNames()), 'Occultist');
  // The table's own spelling wins, misspelling included.
  check('and it corrects toward the table', closestName('Legendary Sorcerer', castingTableNames()),
    'Legendary Sorceror');

  // Guessing wrong is worse than not guessing: a real class that simply is not
  // in the table must not be silently bent into one that is.
  check('a class the table has never heard of stays unmatched',
    closestName('Bear Whisperer', castingTableNames()), '');
  check('and an ambiguous name is refused rather than picked',
    closestName('Legendary Wizard (Mage', ['Legendary Wizard (Mage)', 'Legendary Wizard (Mag)']), '');

  const c = new Character(load('nico'));
  c.listAdd('vancian.classes', {
    name: 'Oracle', slotType: 'Oracel', stat: 'Cha', stat2: '',
    prep: 'spontaneous', source: 'divine', casterLevelOverride: 4, concentration: 0,
    spells: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((level) => ({ level, perDay: null, known: null })),
  });
  const v = c.data.vancian.classes[0];
  check('a misspelled slot type still finds its table', v.tableName, 'Oracle');
  check('and is not flagged as unknown', v.slotTypeUnknown, false);

  c.setItem('vancian.classes', 0, 'slotType', 'Bear Whisperer');
  const off = c.data.vancian.classes[0];
  check('a class off the table is flagged rather than zeroed quietly',
    [off.tableName, off.slotTypeUnknown], ['', true]);
  check('and the block is listed in the calc', c.data.vancian.calc.unknownSlotTypes,
    ['Bear Whisperer']);
}

console.log('vancian -- slots are spent at the table and come back with the day');
{
  const c = new Character(load('nico'));
  // High enough to clear the 10 + spell level gate at the levels used below.
  c.set('statsBuild.cha.untyped',
    (Number(c.data.statsBuild.cha.untyped) || 0) + (21 - c.data.abilities.cha.tempScore));
  c.listAdd('vancian.classes', {
    name: 'Oracle', slotType: 'Oracle', stat: 'Cha', stat2: '',
    prep: 'spontaneous', source: 'divine', casterLevelOverride: 8, concentration: 0,
    spells: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((level) => ({ level, perDay: null, known: null })),
  });
  const at = (lvl) => c.data.vancian.classes[0].spells[lvl];
  const slots1 = at(1).slots;
  check('the level has slots to spend', slots1 > 0, true);
  check('and none are spent yet', [at(1).used, at(1).left], [0, slots1]);

  c.setItem('vancian.classes.0.spells', 1, 'used', 2);
  check('spending two leaves two fewer', [at(1).used, at(1).left], [2, slots1 - 2]);
  check('the class total counts what is left',
    c.data.vancian.classes[0].totalLeft, c.data.vancian.classes[0].totalPerDay - 2);
  check('and the block reports what was spent', c.data.vancian.calc.spent, 2);

  // Cantrips are at will, so there is nothing there to spend.
  check('at-will levels have no pool', [at(0).atWill, at(0).left], [true, null]);

  // Overspending, or a level that shrinks under it, must not leave a negative
  // -- and must not throw away what was spent, either: the spend is the
  // player's, and only what is shown is held to what the class has now.
  c.setItem('vancian.classes.0.spells', 1, 'used', 999);
  check('spending more than exists shows the pool spent, and keeps what was written',
    [at(1).used, at(1).usedNow, at(1).left], [999, slots1, 0]);
  c.setItem('vancian.classes.0.spells', 1, 'used', 0);

  // Pinning the caster level low takes the higher spell levels away entirely.
  // What was spent out of them is shown as nothing while they are gone, and
  // is still spent when they come back: it used to be wiped, and saved so.
  c.setItem('vancian.classes.0.spells', 2, 'used', 1);
  check('a 2nd-level slot was spent', at(2).used, 1);
  c.setItem('vancian.classes', 0, 'casterLevelOverride', 1);
  check('an oracle pinned to CL1 has no 2nd-level slots', at(2).slots, null);
  check('none shown spent while there are none', [at(2).usedNow, at(2).left], [0, 0]);
  c.setItem('vancian.classes', 0, 'casterLevelOverride', 8);
  check('and the slot is still spent when they come back', at(2).usedNow, 1);

  c.vancianNewDay();
  check('a new day restores everything', c.data.vancian.calc.spent, 0);

  // Play state is the player's, so unlike the derived numbers it is saved.
  c.setItem('vancian.classes.0.spells', 1, 'used', 1);
  const saved = c.toJSON();
  check('used survives a save', saved.vancian.classes[0].spells[1].used, 1);
  check('but the subtraction does not', 'left' in saved.vancian.classes[0].spells[1], false);
  check('and it comes back on reload',
    new Character(saved).data.vancian.classes[0].spells[1].left, at(1).slots - 1);
}

console.log('vancian -- a prepared caster spends per spell, not per level');
{
  const c = new Character(load('nico'));
  c.listAdd('vancian.prepared', { prepUsed: 'Mystery Spells', classLevel: '', name: '' });
  c.listAdd('vancian.prepared', { prepUsed: '', classLevel: '2', name: 'Cure Light Wounds', uses: 3, used: 0 });
  const row = () => c.data.vancian.prepared[1];
  check('three uses committed', [row().uses, row().used, row().left], [3, 0, 3]);

  c.setItem('vancian.prepared', 1, 'used', 1);
  check('casting it once leaves two', row().left, 2);
  check('the block counts it as spent', c.data.vancian.calc.spent, 1);

  c.setItem('vancian.prepared', 1, 'used', 9);
  check('it cannot be shown cast more times than prepared', [row().usedNow, row().left], [3, 0]);
  c.setItem('vancian.prepared', 1, 'uses', 1);
  check('and preparing fewer shows the spend to match, keeping what was written',
    [row().used, row().usedNow, row().left], [9, 1, 0]);

  // A heading the player typed is not a spell and gets no pool.
  check('a section heading has nothing to spend',
    [c.data.vancian.prepared[0].uses, c.data.vancian.prepared[0].left], [0, 0]);

  c.vancianNewDay();
  check('a new day restores prepared uses too', row().left, 1);
  check('left is not saved on the list either',
    'left' in c.toJSON().vancian.prepared[1], false);
}

console.log('vancian -- casting types is two cells, not one');
{
  const c = new Character(load('nico'));
  // Alchemy renames what the block makes; the other three leave it a spell.
  for (const [source, many] of [['alchemy', 'Extracts'], ['arcane', 'Spells'],
    ['divine', 'Spells'], ['occult', 'Spells']]) {
    c.listAdd('vancian.classes', {
      name: 'X', slotType: 'Alchemist', stat: 'Int', stat2: '',
      prep: 'hybrid', source, casterLevelOverride: 10, concentration: 0,
      spells: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((level) => ({ level, perDay: null, known: null })),
    });
    const v = c.data.vancian.classes[c.data.vancian.classes.length - 1];
    check(`${source} calls them ${many}`, v.noun.many, many);
  }

  // A hybrid picks a fresh list each day and then spends a pool against it, so
  // it has a list where a prepared caster does not.
  const hybrid = c.data.vancian.classes[0];
  check('a hybrid has a list', hybrid.spells[1].knownCount !== null, true);
}

console.log('alternate training -- the ladder comes off the Planner column the import used to drop');
{
  // The template names that column "Armored Discipline Technique" whatever
  // technique the character took, and parks the technique's own name on the
  // level 2 row -- a level the ladder does not grant at, which is what tells
  // the two apart. Bryva is the only sheet that filled the rest in.
  const b = new Character(load('bryva'));
  check('bryva keeps every level she wrote', b.data.altTraining.picks, {
    1: 'Endurance, Armor Adept',
    3: 'Armor Trick',
    5: 'Heavy Armor Focus',
    7: 'Medium Armor Focus',
    9: 'Armored Casting',
    13: 'Dodge',
  });
  check('and the level 2 label is not one of them', 2 in b.data.altTraining.picks, false);

  for (const id of IDS) {
    const c = new Character(load(id));
    const levels = c.data.altTraining.calc.rows.map((r) => r.level);
    check(`${id} grants at 1/3/5 then every other level`, levels,
      [1, 3, 5, 7, 9, 11, 13, 15, 17, 19]);
    check(`${id} writes nothing outside those levels`,
      Object.keys(c.data.altTraining.picks).every((l) => levels.includes(Number(l))), true);
  }
}

console.log('blended training -- one class, one pool, two progressions');
{
  // Angou's Legendary Monk and Bryva's Blacksmith are written on both tabs
  // holding the same talents twice. They are one class with one pool.
  const a = new Character(load('angou'));
  const pairs = a.blendedClasses();
  check('angou has one blended class', pairs.map((p) => p.name), ['Legendary Monk']);
  check('owned by the combat block, mirrored on the magic one',
    [pairs[0].owner.side, pairs[0].twin.side], ['combat', 'magic']);
  check('and the mirror is pointed at the same rows',
    pairs[0].twin.cls.levels === pairs[0].owner.cls.levels, true);
  check('each half keeps its own progression',
    [pairs[0].owner.cls.type, pairs[0].twin.cls.type], ['Expert', 'High']);

  // The point of it: each talent is counted once, on the side its sphere
  // belongs to, instead of all twenty landing in both tallies.
  const combat = a.data.training.combat.tally;
  const magic = a.data.training.magic.tally;
  check('martial talents count martially', [combat.Tech, combat.Boxing, combat.Berserker], [5, 3, 2]);
  check('and not magically', [magic.Tech, magic.Boxing, magic.Berserker],
    [undefined, undefined, undefined]);
  check('magical ones count magically', [magic.Nature, magic.Veilweaving, magic.Dark], [4, 3, 3]);
  check('and not martially', [combat.Nature, combat.Veilweaving, combat.Dark],
    [undefined, undefined, undefined]);
  check('and no sphere is counted on both sides',
    Object.keys(combat).filter((s) => magic[s]), []);
  check('every talent lands somewhere exactly once',
    Object.values(combat).reduce((n, x) => n + x, 0)
      + Object.values(magic).reduce((n, x) => n + x, 0),
    // The blended pool's 20, ten Athletics from Light Body, five combat and two
    // magic bonus talents, and three of the martial tradition's four (one has
    // no sphere). Before, the pool's twenty were counted twice.
    20 + 10 + 5 + 2 + 3);

  // None of the per-side numbers move: they are still computed off the block
  // sitting on that side, which is why the pair is kept rather than merged.
  check('caster level unmoved', a.data.training.magic.globalCL, 20);
  check('spell points unmoved', a.data.training.magic.totalSP, 80);
  check('practitioner DC unmoved', a.data.training.combat.practitionerDC, 36);
  check('bryva too', [new Character(load('bryva')).blendedClasses().map((p) => p.name)],
    [['Blacksmith']]);

  // Blending and splitting from the class head.
  const n = new Character(load('nico'));
  check('nico has none', n.blendedClasses().length, 0);
  n.setBlended('magic', 0, true);
  check('blending the Hedgewitch gives it a martial block too',
    (n.data.training.combat.classes || []).map((x) => x.name), ['Hedgewitch']);
  check('and one blended group', n.blendedClasses().map((p) => p.name), ['Hedgewitch']);
  check('sharing the one pool of talents',
    n.data.training.combat.classes[0].levels === n.data.training.magic.classes[0].levels, true);
  n.setBlended('magic', 0, false);
  check('splitting drops the block it added', (n.data.training.combat.classes || []).length, 0);
  check('and the talents stay where they were',
    (n.data.training.magic.classes[0].levels || []).filter((l) => l.talent).length, 9);
  check('two blocks kept apart are not re-paired', n.blendedClasses().length, 0);
  n.setBlended('magic', 0, true);
  check('but ticking the box again does pair them', n.blendedClasses().map((p) => p.name), ['Hedgewitch']);

  // A pair that came from the workbook has a real block on each side, with its
  // own type and score. Splitting keeps both; the box then ticks back on.
  const b = new Character(load('angou'));
  const monk = b.blendedClasses()[0];
  b.setBlended(monk.owner.side, monk.owner.index, false);
  const half = b.data.training.magic.classes.find((x) => x.name === monk.name);
  check('splitting a workbook pair keeps the other half and its casting type',
    [half?.type, half?.mod1, (half?.levels || []).filter((l) => l.talent).length], ['High', 'Wis', 20]);
  b.setBlended(monk.owner.side, monk.owner.index, true);
  check('and re-blending pairs the same two blocks again',
    [b.blendedClasses().map((p) => p.name), b.data.training.magic.classes.filter((x) => x.name === monk.name).length],
    [[monk.name], 1]);
  const again = b.blendedClasses()[0];
  check('back to one shared pool', again.owner.cls.levels === again.twin.cls.levels, true);
}

console.log('blended guile training -- a pool that reaches skill talents, and a skill class that reaches out');
{
  const blankLevels = () => Array.from({ length: 20 }, (_, i) => ({ level: i + 1, talent: null, sphere: null, notes: null }));
  const fresh = () => {
    const c = new Character(blankDocument({ name: 'Blend' }));
    c.data.identity.level = 10;
    c.listAdd('training.combat.classes', {
      name: 'Champion', type: 'Expert', talentsPerLevel: 'Expert', mod1: null, mod2: null,
      classLevelsOverride: 10, levels: blankLevels(),
    });
    for (const [i, sphere] of [[0, 'Boxing'], [1, 'Study'], [2, 'Nature']]) c.set(`training.combat.classes.0.levels.${i}.sphere`, sphere);
    return c;
  };
  const tallies = (c) => [c.data.training.combat.tally, c.data.training.magic?.tally || {}, c.data.training.guile.tally];
  const champ = (c) => c.data.training.combat.classes[0];
  const rows = (c, key) => champ(c).levels.filter((lv) => lv[key]).map((lv) => lv.level);

  /* ----- a martial class that reaches skill talents ----- */
  const c = fresh();
  check('unblended, every row counts on its own side, whatever its sphere', tallies(c),
    [{ Boxing: 1, Study: 1, Nature: 1 }, {}, {}]);
  check('and the guile tab is not in use', c.systemTabsInUse().guile, false);

  c.setBlendedSkill('combat', 0, true);
  check('ticking skill changes no count of the any ladder: the class keeps its own rate',
    [champ(c).totalTalents, champ(c).totalUtility, rows(c, 'granted').length], [10, 0, 10]);
  check('the skill sphere moves to the guile side; the magic one, unreached, counts nowhere',
    tallies(c), [{ Boxing: 1 }, {}, { Study: 1 }]);
  check('as a spent talent, which buys ranks', c.data.training.guile.tallySpent, { Study: 1 });
  check('the guile side gains a row for the sphere', c.data.training.guile.spheres.map((r) => r.sphere), ['Study']);
  check('and the guile tab is in use', c.systemTabsInUse().guile, true);
  check('one blended class, reaching martial and skill',
    c.blendedClasses().map((p) => [p.name, p.kind, p.systems, p.twin]), [['Champion', 'sphere', ['combat', 'guile'], null]]);
  check('what went where, and the one that went nowhere',
    trainingPanels.poolCounts(champ(c), ['combat', 'guile']), { combat: 1, magic: 0, guile: 1, none: 1 });
  const martialHtml = combatPanels.renderMartialPanel(c);
  check('the unreached pick is marked on its row and in the ticks',
    [martialHtml.includes('side-none'), martialHtml.includes('1 not counted')], [true, true]);
  check('drawn on the martial and guile tabs, not the magic one',
    [martialHtml, combatPanels.renderMagicPanel(c), guilePanels.renderGuilePanel(c)]
      .map((html) => html.includes('Blended training')), [true, false, true]);
  check('as two ladders, stacked, with the rate kept and a rule box for [utility]',
    ['ladderstack', 'training.combat.classes|0|talentsPerLevel', 'training.combat.classes|0|utilityRule',
      'training.combat.classes|0|anyRule'].map((x) => martialHtml.includes(x)), [true, true, true, false]);

  // [utility] talents at the levels a rule names: the book's "1 a level, and a
  // bonus utility talent at 2nd and every 2 levels thereafter".
  c.set('training.combat.classes.0.utilityRule', '2, +2');
  check('a [utility] rule opens a slot at each level it names',
    [rows(c, 'utilityGranted'), champ(c).totalUtility], [[2, 4, 6, 8, 10], 5]);
  c.set('training.combat.classes.0.levels.1.utilitySphere', 'Investigation');
  c.set('training.combat.classes.0.levels.3.utilitySphere', 'Boxing');
  c.set('training.combat.classes.0.levels.4.utilitySphere', 'Investigation');
  check('a [utility] talent counts where its sphere lands; a slot not granted counts nothing',
    tallies(c), [{ Boxing: 2 }, {}, { Study: 1, Investigation: 1 }]);
  c.set('training.combat.classes.0.utilityRule', 'odd');
  check('parity works too -- and moving the rule moves which slots count', [rows(c, 'utilityGranted'), tallies(c)[2]],
    [[1, 3, 5, 7, 9], { Study: 1, Investigation: 1 }]);
  c.set('training.combat.classes.0.utilityRule', 'every other');
  check('a rule that does not parse grants nothing rather than everything',
    [champ(c).totalUtility, combatPanels.renderMartialPanel(c).includes('not a rule')], [0, true]);
  c.set('training.combat.classes.0.utilityRule', 'char: 6-10');
  check('char: counts character levels', rows(c, 'utilityGranted'), [6, 7, 8, 9, 10]);

  // A book tier: both ladders off the table, and the rate put away.
  c.set('training.combat.classes.0.utilityRule', 'even');
  c.set('training.combat.classes.0.expertise', 'Trained');
  check('a tier sizes both ladders off the table', [champ(c).totalTalents, champ(c).totalUtility], [2, 5]);
  // Trained grants its any talents at 4th and 8th and its [utility] ones on odd
  // levels, so neither Boxing pick -- the 1st-level any, the 4th-level utility --
  // is a slot it grants any more.
  check('and the rows it no longer grants stop counting', [rows(c, 'granted'), tallies(c)[0].Boxing], [[4, 8], undefined]);
  const tierHtml = combatPanels.renderMartialPanel(c);
  check('with the rate picker and the rule boxes put away',
    ['training.combat.classes|0|talentsPerLevel', 'training.combat.classes|0|utilityRule'].map((x) => tierHtml.includes(x)),
    [false, false]);

  // Custom: both ladders written out.
  c.set('training.combat.classes.0.expertise', 'Custom');
  c.set('training.combat.classes.0.anyRule', 'all, -5');
  check('custom rules for both ladders', [champ(c).totalTalents, champ(c).totalUtility, rows(c, 'granted')],
    [9, 5, [1, 2, 3, 4, 6, 7, 8, 9, 10]]);
  c.set('training.combat.classes.0.anyRule', '');
  check('an any ladder with no rule grants nothing', champ(c).totalTalents, 0);
  c.set('training.combat.classes.0.expertise', '');
  check('and back to the rate', [champ(c).totalTalents, champ(c).totalUtility], [10, 5]);

  // Unticking skill hides the [utility] ladder and keeps what was in it.
  c.setBlendedSkill('combat', 0, false);
  check('unticked: one ladder again, every row read the old way',
    [champ(c).totalUtility, rows(c, 'utilityGranted'), tallies(c)], [undefined, [], [{ Boxing: 1, Study: 1, Nature: 1 }, {}, {}]]);
  check('the [utility] picks and the pool setting are kept, not counted',
    [champ(c).levels[1].utilitySphere, champ(c).utilityRule], ['Investigation', 'even']);
  c.setBlendedSkill('combat', 0, true);
  check('and come back when it is ticked again', tallies(c)[2], { Study: 1, Investigation: 1 });

  const back = new Character(JSON.parse(JSON.stringify(c.toJSON())));
  check('it all survives saving',
    [back.data.training.combat.classes[0].blendedSkill, back.data.training.combat.classes[0].utilityRule,
      back.data.training.guile.tally],
    [true, 'even', { Study: 1, Investigation: 1 }]);

  /* ----- all three, and a pair's two halves ----- */
  c.setBlended('combat', 0, true);
  check('all three: the magic sphere now lands magically (Boxing twice: the 1st-level pick and the 4th-level [utility] one)',
    tallies(c), [{ Boxing: 2 }, { Nature: 1 }, { Study: 1, Investigation: 1 }]);
  const magicHalf = c.data.training.magic.classes.findIndex((x) => x.name === 'Champion');
  c.setBlendedSkill('magic', magicHalf, false);
  check('unticking skill on the mirror reaches the owner that carries it',
    [champ(c).blendedSkill, tallies(c)[2]], [undefined, {}]);
  c.setBlendedSkill('magic', magicHalf, true);
  check('and ticking it there lands on the owner too',
    [champ(c).blendedSkill, c.data.training.magic.classes[magicHalf].blendedSkill], [true, undefined]);
  c.data.training.magic.classes[magicHalf].utilityRule = 'odd';
  c.data.training.combat.classes[0].utilityRule = '';
  c.recompute();
  check('a pool setting found on the mirror moves to the owner',
    [champ(c).utilityRule, c.data.training.magic.classes[magicHalf].utilityRule], ['odd', undefined]);
  c.setBlended('combat', 0, false);
  check('splitting from magic keeps the skill reach', c.blendedClasses().map((p) => p.systems), [['combat', 'guile']]);

  // A pool owned on the magic side (its martial block has no rows of its own)
  // that spends [utility] talents martially is counted right on the very first
  // pass: every class is worked out before either side is tallied.
  const doc = blankDocument({ name: 'Magic owned' });
  doc.identity.level = 4;
  const hybridLevels = blankLevels();
  hybridLevels[1].utilitySphere = 'Boxing';
  doc.training = {
    ...(doc.training || {}),
    magic: { classes: [{ name: 'Hybrid', type: 'High', talentsPerLevel: 'High Caster', classLevelsOverride: 4,
      blendedSkill: true, utilityRule: 'even', levels: hybridLevels }] },
    combat: { classes: [{ name: 'Hybrid', type: 'Expert', classLevelsOverride: 4, levels: [] }] },
  };
  const h = new Character(doc);
  check('magic-owned, martial, magical and skill', h.blendedClasses().map((p) => [p.owner.side, p.systems]),
    [['magic', ['magic', 'combat', 'guile']]]);
  check('its martial [utility] talent counts on the martial side from the start', h.data.training.combat.tally, { Boxing: 1 });

  /* ----- a skill class whose ladders reach out ----- */
  const s = fresh();
  s.addGuileClass('Shifter');
  s.set('training.guile.classes.0.expertise', 'Virtuoso');
  s.set('training.guile.classes.0.classLevelsOverride', 6);
  const g = () => s.data.training.guile.classes[0];
  const anyAt = g().levels.findIndex((lv) => lv.granted);
  const anyAt2 = g().levels.findIndex((lv, i) => i > anyAt && lv.granted);
  const utilAt = g().levels.findIndex((lv) => lv.utilityGranted);
  s.set(`training.guile.classes.0.levels.${anyAt}.sphere`, 'Boxing');
  s.set(`training.guile.classes.0.levels.${anyAt2}.sphere`, 'Infiltration');
  s.set(`training.guile.classes.0.levels.${utilAt}.utilitySphere`, 'Nature');
  check('unblended, a skill class counts only its skill spheres; the rest count nowhere',
    [tallies(s)[2], trainingPanels.poolCounts(g(), ['guile']).none], [{ Infiltration: 1 }, 2]);
  check('which its block says', guilePanels.renderGuilePanel(s).includes('2 not counted'), true);

  s.setGuileBlend(0, 'combat', true);
  check('reaching martial: the martial sphere counts martially',
    [tallies(s)[0].Boxing, tallies(s)[2].Boxing], [2, undefined]);
  check('the magic sphere still counts nowhere', [tallies(s)[1].Nature, tallies(s)[2].Nature], [undefined, undefined]);
  s.setGuileBlend(0, 'magic', true);
  check('reaching magical as well: its [utility] slot lands magically', tallies(s)[1].Nature, 1);
  check('the skill sphere never leaves', tallies(s)[2].Infiltration, 1);
  check('a blended skill class is its own kind of blended class',
    s.blendedClasses().filter((p) => p.kind === 'guile').map((p) => [p.name, p.systems]),
    [['Shifter', ['guile', 'combat', 'magic']]]);
  const guileHtml = guilePanels.renderGuilePanel(s);
  check('it moves out of Skill expertise into Blended training',
    [guileHtml.includes('data-reach="guile|0|combat"'), guileHtml.includes('Also operative classes')], [true, true]);
  check('and heads the martial tab with its ladders, stacked', combatPanels.renderMartialPanel(s).includes('ladderstack'), true);
  check('which puts the martial and magic tabs in use for a character with no classes there',
    (() => { const x = fresh(); x.data.training.combat.classes = []; x.addGuileClass('Only');
      x.setGuileBlend(0, 'magic', true); return [x.systemTabsInUse().martial, x.systemTabsInUse().magic]; })(),
    [false, true]);

  // A guile class may be Custom as well, blended or not.
  s.set('training.guile.classes.0.expertise', 'Custom');
  s.set('training.guile.classes.0.anyRule', 'all');
  s.set('training.guile.classes.0.utilityRule', 'even');
  check('a custom skill class', [g().totalTalents, g().totalUtility], [6, 3]);
  s.set('training.guile.classes.0.expertise', 'Nonsense');
  const reread = new Character(JSON.parse(JSON.stringify(s.toJSON())));
  check('an expertise no picker offers is dropped on load, and grants nothing',
    [reread.data.training.guile.classes[0].expertise, reread.data.training.guile.classes[0].totalTalents], [null, 0]);
  check('while the rules written for Custom are kept for when it comes back',
    reread.data.training.guile.classes[0].utilityRule, 'even');
  s.set('training.guile.classes.0.expertise', 'Custom');
  s.setGuileBlend(0, 'combat', false);
  s.setGuileBlend(0, 'magic', false);
  check('unticking both leaves only the skill picks counting', tallies(s)[2], { Infiltration: 1 });

  /* ----- how the two ladders share the width ----- */
  const L = fresh();
  L.setBlendedSkill('combat', 0, true);
  const key = 'ladder:training.combat.classes:Champion';
  const r2 = (n) => Math.round(n * 100) / 100;
  const lay = () => trainingPanels.ladderLayout(L, key, champ(L), ['Boxing', 'Study', 'Nature']);
  check('a pool with no [utility] rule: nothing to choose between, that ladder drawn narrow',
    [lay().toggles, lay().focus, lay().utility.shrunk, lay().any.shrunk], [false, 'any', true, false]);
  check('and no switch on its headings', combatPanels.renderMartialPanel(L).includes('data-ladderfocus'), false);
  L.set('training.combat.classes.0.utilityRule', 'even');
  const normal = lay();
  check('both ladders granting: a switch, and both halves given the same shares',
    [normal.toggles, normal.focus, normal.any.talent === normal.utility.talent, normal.any.notes === normal.utility.notes],
    [true, null, true, true]);
  check('side by side, both sphere columns fit the longest pick of either -- Nature, six letters',
    [normal.any.sphere, normal.utility.sphere], [6, 6]);
  check('so the two halves are the same width', [normal.any.talent + normal.any.notes, normal.utility.talent + normal.utility.notes]
    .map(r2).reduce((a, b) => a === b), true);
  check('the notes get twice the talent name, so what the sphere column saves splits 1:2 as well',
    [normal.any.notes / normal.any.talent, normal.utility.notes / normal.utility.talent].map(r2), [2, 2]);
  check('the shares add up past what a table holds, so fixed columns keep their width',
    Math.round(normal.any.talent + normal.any.notes + normal.utility.talent + normal.utility.notes), 400);
  // In the blended panel the ladders stack, a level to a box, so there is no
  // width to share and no switch; the Guile tab's side-by-side ladders keep it.
  const blendedHtml = combatPanels.renderMartialPanel(L);
  check('the blended panel stacks them instead, with no switch to share the width',
    [blendedHtml.includes('ladderstack'), blendedHtml.includes('data-ladderfocus')], [true, false]);
  const lvls = champ(L).levels;
  check('each level draws only the ladders it grants',
    [(blendedHtml.match(/class="[^"]*utilrow/g) || []).length, (blendedHtml.match(/<tbody class="lvlbox">/g) || []).length],
    [lvls.filter((lv) => lv.utilityGranted).length, lvls.length]);
  L.data.uiPrefs.ladderFocus = { [key]: 'utility' };
  const focused = lay();
  check('focusing [utility] narrows the any ladder to a quarter of its shares and a short dropdown',
    [focused.focus, focused.any.shrunk, r2(focused.utility.talent / focused.any.talent), focused.any.sphere,
      r2(focused.utility.notes / focused.utility.talent)],
    ['utility', true, 4, 4.5, 2]);
  L.set('training.combat.classes.0.levels.1.utilitySphere', 'Homebrewed Sphere');
  check('a focused ladder fits its own picks: none on the narrowed side counts, and " *" gets room',
    lay().utility.sphere, 3 + 0.5 * ('Homebrewed Sphere'.length + 2));
  L.set('training.combat.classes.0.utilityRule', '');
  check('a focus stored for a ladder that no longer grants is ignored, not obeyed',
    [lay().toggles, lay().focus], [false, 'any']);
}

console.log('tradition essence on the Akashic tab -- the Essence Boon cell');
{
  // The tradition's own rules are in tradition-rules.test.mjs. Angou's six
  // drawbacks left: five on Expanded Essence Pool (row 5 at 20 levels in
  // casting classes, 20 essence), one as spell points (row 1, 4), each for
  // both of his spell pools.
  const c = new Character(load('angou'));
  const m = () => c.data.training.magic;
  check('his tradition: 8 spell points and 40 essence', [m().traditionSP, m().traditionEssence], [8, 40]);
  // His sheet cached 12 and 83: 4 spell points for each of three casting
  // classes, one of them a Wizard block with no levels.
  check('the workbook counted the spell points three times', [m().totalSP, m().sheet.totalSP], [80, 83]);
  check('the essence reaches the akashic tab',
    [c.data.akashic.calc.traditionBoon, c.data.akashic.calc.sources], [40, 40]);
  check('and passes the 20 his typed pool holds',
    [c.data.akashic.calc.sourcesShort, c.data.akashic.calc.pool], [20, 20]);
  {
    // The Essence Boon cell: blank is the tradition's essence, and a number or
    // a formula typed there stands instead. The workbook's own 20 never
    // counted, so it is cleared once and the pool opens where it was.
    const k = () => c.data.akashic.calc;
    check("the workbook's own figure is cleared", [c.data.akashic.essence.boon, k().boonAuto], [0, true]);
    c.set('akashic.essence.boon', 30);
    check("a typed boon stands in place of the tradition's", [k().typed.boon.value, k().sources, k().traditionBoon], [30, 30, 40]);
    const again = new Character(JSON.parse(JSON.stringify(c.toJSON())));
    check('and is kept on reopen', [again.data.akashic.essence.boon, again.data.akashic.calc.sources], [30, 30]);
    c.set('akashic.essence.boon', 'level * 2 + 1');
    check('or a formula', [k().typed.boon.value, k().sources], [c.data.identity.level * 2 + 1, c.data.identity.level * 2 + 1]);
    c.set('akashic.essence.boon', null);
    check("blank is the tradition's again", [k().typed.boon.value, k().sources], [40, 40]);
  }
  {
    // A casting class's caster level takes a formula: a prestige class that
    // advances another class's casting adds its levels there.
    const v = new Character(load('angou'));
    v.listAdd('vancian.classes', { name: 'Wizard', slotType: 'Wizard', stat: 'Int', stat2: '', casterLevelOverride: 'level - 3', concentration: null });
    const w = () => v.data.vancian.classes[v.data.vancian.classes.length - 1];
    const level = v.data.identity.level;
    check('a caster level written as a formula', [w().casterLevel, w().casterLevelBase, w().casterLevelError], [level - 3, level - 3, null]);
    v.setItem('vancian.classes', v.data.vancian.classes.length - 1, 'casterLevelOverride', 'no.such.name +');
    check('one that does not work out follows the Planner', [w().casterLevelBase, typeof w().casterLevelError], [w().plannerLevel, 'string']);
    v.setItem('vancian.classes', v.data.vancian.classes.length - 1, 'casterLevelOverride', 4);
    check('a number still pins it', [w().casterLevel, w().casterLevelError], [4, null]);
    // A formula naming this class's own caster level reads the Planner's
    // count, not its own last answer, so it does not climb as it is reread.
    const at = v.data.vancian.classes.length - 1;
    const planner = w().plannerLevel;
    const settled = () => { const seen = [w().casterLevel]; for (let n = 0; n < 3; n += 1) { v.recompute(); seen.push(w().casterLevel); } return seen; };
    v.setItem('vancian.classes', at, 'casterLevelOverride', 'min(level, vancian.wizard.cl + 2)');
    const want = Math.min(level, planner + 2);
    check('its own caster level in the box is the Planner’s count', settled(), [want, want, want, want]);
    v.setItem('vancian.classes', at, 'casterLevelOverride', 'min(level, vancian.cl + 2)');
    check('and so is every class’s, where this one is the highest', settled(), [want, want, want, want]);
  }
}

console.log('alternate training -- what a technique has granted so far, counted');
{
  // Light Body: the Athletics sphere at 1st, Wall Stunt at 3rd, Air Stunt at
  // 5th, then one Athletics talent every other level from 7th -- so ten at 20th
  // -- plus Unarmed Combatant.
  const a = new Character(load('angou'));
  const k = () => a.data.altTraining.calc.counts;
  check('angou at 20 has ten Athletics talents', k().talent, 10);
  check('and the one bonus feat', k().feat, 1);
  check('they land in the combat tally', a.data.training.combat.tally.Athletics, 10);

  // Levels not yet reached are the plan, and are not counted.
  const s = new Character(load('saburo'));
  check('saburo at 9 has five', s.data.altTraining.calc.counts.talent, 5);
  s.set('identity.level', 11);
  check('levelling to 11 grants the next one', s.data.altTraining.calc.counts.talent, 6);

  // The magic side gets its own: Keen Mind (Spheres) is Divination talents.
  const n = new Character(load('nico'));
  check('nico at 15 has eight Divination talents', n.data.altTraining.calc.counts.talent, 8);
  check('on the magic side', n.data.training.magic.tally.Divination, 8);
  check('and none on the combat side', n.data.training.combat.tally.Divination, undefined);

  // Armored Discipline grants feats and no talents at all.
  const b = new Character(load('bryva'));
  check('bryva at 16 has nine bonus feats', b.data.altTraining.calc.counts.feat, 9);
  check('and no sphere talents', b.data.altTraining.calc.counts.talent, 0);
  check('so nothing is added to either tally', b.data.altTraining.calc.talents, null);
}

console.log('alternate training -- a level reached with nothing written against it is owed');
{
  const b = new Character(load('bryva'));
  const due = () => b.data.altTraining.calc.rows.filter((r) => r.due).map((r) => r.level);
  check('bryva owes the two she skipped', due(), [11, 15]);
  check('counted on the panel', b.data.altTraining.calc.counts.due, 2);
  check('and 17 and 19 are planned, not owed', b.data.altTraining.calc.counts.planned, 2);

  b.set('altTraining.picks.11', 'Armor Adept');
  check('filling one clears it', due(), [15]);
  b.set('altTraining.picks.15', '   ');
  check('whitespace does not count as filled', due(), [15]);

  // A fixed grant is not a choice, so it is never owed -- but still takes a note.
  const fixed = b.data.altTraining.calc.rows.find((r) => r.level === 3);
  check('a fixed level offers no pick', fixed.pick, null);
  check('yet keeps what the sheet wrote there', fixed.text, 'Armor Trick');
}

console.log('alternate training -- the prerequisite is checked, and says so when it cannot be');
{
  const state = (id) => new Character(load(id)).data.altTraining.calc.prereq.state;
  check('angou has a full-BAB class, so Light Body is met', state('angou'), 'met');
  check("nico's Hedgewitch casts at Mid, so Keen Mind is met", state('nico'), 'met');
  // Bryva really does have Armored Discipline; her sheet just never imported an
  // armor proficiency, and a technique she has been using for sixteen levels is
  // not the place to start arguing.
  check('bryva has nothing to check against', state('bryva'), 'unknown');

  const a = new Character(load('angou'));
  a.set('altTraining.technique', 'Keen Mind (Vancian)');
  check('and vancian casting he does not have reads unmet',
    a.data.altTraining.calc.prereq.state, 'unmet');
  a.set('altTraining.technique', 'Piercing Eye');
  check('and manifesting he does not have reads unmet, as the Psionics tab has no class',
    a.data.altTraining.calc.prereq.state, 'unmet');
}

console.log('alternate training -- "if you already possess it" is a branch, not a footnote');
{
  const c = new Character(load('nico'));
  c.set('altTraining.technique', 'Keen Mind (Vancian)');
  const counts = () => c.data.altTraining.calc.counts;
  // Two feats (1st, 3rd) and a spell at 5th, 7th, 9th, 11th, 13th and 15th.
  check('two feats and six spells by 15th', [counts().feat, counts().spell], [2, 6]);

  c.set('altTraining.alt.1', true);
  check('already having Spell Focus swaps the feat for a spell rather than adding one',
    [counts().feat, counts().spell], [1, 7]);
  check('and the row says so',
    c.data.altTraining.calc.rows[0].grants[0].text,
    'One Divination spell added to your spells known');
}

console.log('alternate training -- the choice is one thing, the writing beside it another');
{
  const b = new Character(load('bryva'));
  b.set('altTraining.technique', 'Light Body');
  check('switching technique changes what the levels grant',
    b.data.altTraining.calc.counts.talent, 8);
  check('but keeps every line already written', b.data.altTraining.picks[9], 'Armored Casting');
  check('and a technique off the list empties the ladder, not the writing', (() => {
    b.set('altTraining.technique', 'Bear Style');
    const k = b.data.altTraining.calc;
    return [k.technique, k.unknown, k.rows[0].grants.length, b.data.altTraining.picks[9]];
  })(), [null, true, 0, 'Armored Casting']);

  const saved = new Character(load('bryva')).toJSON();
  check('a save carries the writing', saved.altTraining.picks[13], 'Dodge');
  check('and none of the ladder', 'calc' in saved.altTraining, false);
}

console.log('alternate training -- the name the rules gave, and the note beside it');
{
  /*
   * The ladder is four columns: the level, what the rules hand over, what was
   * taken for it, and a note. A level the rules settle themselves carries its
   * own name in the third, so the player is not asked to copy it across from
   * the sentence beside it.
   */
  const c = new Character(load('nico'));
  check('Keen Mind (Spheres) is the technique', c.data.altTraining.technique, 'Keen Mind (Spheres)');
  const at = (lvl) => c.data.altTraining.calc.rows.find((r) => r.level === lvl);
  check('1st names both of the things it hands over',
    at(1).auto, 'Divination sphere + Practiced Seer');
  check('3rd and 5th name the talent', [at(3).auto, at(5).auto],
    ['Detect Spellcaster', 'Fast Divinations']);
  check('a level that only offers a choice names nothing', at(7).auto, '');
  check('and the name a row shows is the rules\' until something is typed',
    [at(3).name, at(7).name], ['Detect Spellcaster', '']);
  c.set('altTraining.picks.3', 'Sense Divination');
  check('typed over, the name is the player\'s', [at(3).name, at(3).auto],
    ['Sense Divination', 'Detect Spellcaster']);

  /*
   * A grant the player chooses is a choice even where the rules name the
   * sphere it comes from. Light Body's 1st hands over two things at once: a
   * feat the rules name outright, and an Athletics package the player picks.
   * The row shows the one and asks for the other, and it is the package the
   * sphere skill rows go looking for -- so the Acrobatics row, which either
   * package satisfies, is met while the rest wait on the pick.
   */
  const s = new Character(load('saburo'));
  const light = s.data.altTraining.calc.rows.find((r) => r.level === 1);
  check('Light Body\'s 1st names its feat and asks for its package',
    [light.auto, light.pick?.label], ['Unarmed Combatant', 'Package']);
  const acro = s.trainingSkillRanks.find((r) => r.skill === 'Acrobatics');
  const swim = s.trainingSkillRanks.find((r) => r.skill === 'Swim');
  check('so the package is a choice, not a settled talent',
    [acro.state, swim.state], ['met', 'unknown']);

  // The note is its own column and takes formulas, like every other note.
  c.set('altTraining.rowNotes.5', 'Reads at {seer.range = 10 * level} ft.');
  check('a row note defines a name', c.scope().seer.range, 150);
  check('and says where it came from',
    c.audit().find((r) => r.name === '{seer.range}').where, 'Alternate Training notes, level 5');
  check('the picks are untouched by it', c.data.altTraining.picks[5], undefined);
  const kept = new Character(JSON.parse(JSON.stringify(c.toJSON())));
  check('and it survives a save', kept.scope().seer.range, 150);
}

console.log('mythic tradition -- a note beside each slot');
{
  const c = new Character(load('nico'));
  const tr = c.data.mythic.tradition;
  check('the seven slots are still seven', Object.keys(tr).filter((k) => k !== 'notes').length, 7);
  check('and the notes are a map of their own', typeof tr.notes, 'object');
  c.set('mythic.tradition.notes.boon1', 'Leaves {teeth.hp = floor(hp.total / 4)} behind.');
  check('a slot note defines a name', c.scope().teeth.hp, Math.floor(c.data.hp.total / 4));
  check('and says where it came from',
    c.audit().find((r) => r.name === '{teeth.hp}').where, 'a mythic tradition note');
  // The notes map is a sibling of the slots, not an eighth slot: anything
  // walking the tradition by key has to see seven names, not seven and a map.
  check('nothing reads the map as a slot',
    c.scopeSources?.().some?.((s) => s.location === 'mythicTradition:notes') ?? false, false);
}

console.log('feats -- every feat takes a note, and the note takes formulas');
{
  const c = new Character(load('nico'));
  const groups = c.data.featGroups || [];
  check('every entry in every group has the field',
    groups.every((g) => (g.entries || []).every((e) => e.note !== undefined)), true);
  check('and a group added now has it too', (() => {
    c.listAdd('featGroups', { name: 'Test', entries: [] });
    const gi = c.data.featGroups.length - 1;
    c.listAdd(`featGroups.${gi}.entries`, { name: 'A feat', detail: '', note: '' });
    return c.data.featGroups[gi].entries[0].note;
  })(), '');

  c.setItem('featGroups.0.entries', 0, 'note', 'Crafts at {tech.dc = 10 + level + int.mod}.');
  check('a feat note defines a name', c.scope().tech.dc, 10 + 15 + c.data.abilities.int.totalMod);
  check('and says which group it is in',
    c.audit().find((r) => r.name === '{tech.dc}').where, 'a feat’s note, group 1');

  // The granted feats have carried this column all along and were never
  // walked, so a name defined in one went nowhere.
  c.set('grantedFeats.specialty.note', 'Once per day, {villain.uses = 1 + floor(level / 5)}.');
  check('a granted feat\'s note defines one too', c.scope().villain.uses, 1 + 3);
  check('under its own label',
    c.audit().find((r) => r.name === '{villain.uses}').where, 'a granted feat’s note');
}

console.log('psionics -- five curves, chosen by what they reach at level 20');
{
  const t = psionicTables();
  check('five curves', t.curves.length, 5);
  check('the thirteen classes come along as a crib', t.classes.length, 13);
  check('and the power levels', t.powerLevels, ['Talent', '1st', '2nd', '3rd', '4th',
    '5th', '6th', '7th', '8th', '9th']);

  // A curve is named by its level-20 total, which is what the workbook's PP@20
  // dropdown offered -- so nothing keys off a class name and a homebrew
  // manifesting class needs no special handling at all.
  check('the full manifester curve', psionicCurve(343).points[19], 343);
  check('its first few levels', psionicCurve(343).points.slice(0, 5), [2, 6, 11, 17, 25]);
  check('the soulknife curve starts empty', psionicCurve(52).points.slice(0, 4), [0, 0, 0, 1]);
  check('a curve nobody has is not invented', psionicCurve(999), null);

  check('points at a level', psionicPoints(343, 10), 88);
  check('level zero manifests nothing', psionicPoints(343, 0), null);
  check('and neither does level 21', psionicPoints(343, 21), null);

  // The crib maps a known class to the curve it uses, forgiving a typo.
  check('a psion is a full manifester', psionicClassTotal('Psion'), 343);
  check('a soulknife is not', psionicClassTotal('Soulknife'), 52);
  check('case does not matter', psionicClassTotal('psion'), 343);
  check('nor does a slip', psionicClassTotal('Soulkinfe'), 52);
  check('an unknown class has no curve', psionicClassTotal('Bear Mind'), 0);
}

console.log('psionics -- the pool is the curve plus half a modifier per level');
{
  const c = new Character(load('nico'));
  c.set('statsBuild.int.untyped',
    (Number(c.data.statsBuild.int.untyped) || 0) + (24 - c.data.abilities.int.tempScore));
  check('Int 24 is a +7 modifier', c.data.abilities.int.totalMod, 7);

  const add = (fields) => {
    c.listAdd('psionics.classes', {
      name: '', stat: '', stat2: '', curveTotal: 0, manifesterLevelOverride: null, powers: [],
      ...fields,
    });
    return c.data.psionics.classes[c.data.psionics.classes.length - 1];
  };

  /*
   * The numbers off the workbook that first showed what this tab was doing: a
   * tactician at manifester level 10 with Int +7 reads 123, and a psion at 1
   * reads 5. Both come out of curve + floor(mod x level / 2).
   */
  const tac = add({
    name: 'Tactician', stat: 'Int', curveTotal: 343, manifesterLevelOverride: 10,
  });
  check('a tactician at ML10 with Int +7',
    [tac.basePoints, tac.abilityPoints, tac.points], [88, 35, 123]);

  const psi = add({ name: 'Psion', stat: 'Int', curveTotal: 343, manifesterLevelOverride: 1 });
  check('a psion at ML1 with the same stat',
    [psi.basePoints, psi.abilityPoints, psi.points], [2, 3, 5]);

  // Every manifesting class feeds one pool, and the bonus line is added to it.
  c.set('psionics.bonusPoints', 53);
  check('the pool is both classes plus the bonus', c.data.psionics.pool, 123 + 5 + 53);
  check('and nothing is spent yet', c.data.psionics.left, 181);

  // A class whose curve is not in the table contributes nothing, and says so
  // rather than quietly reading zero the way the sheet did.
  const odd = add({ name: 'Beast Mind', stat: 'Int', curveTotal: 777, manifesterLevelOverride: 5 });
  check('an unknown curve gives no points', [odd.curveKnown, odd.points], [false, 0]);
  // ...and no ability share either, or the breakdown would advertise points that
  // are not in the pool and invite adding it up by hand to a different answer.
  check('and no ability share to go with them', odd.abilityPoints, 0);
  check('and is reported', c.data.psionics.calc.unknownCurves, [777]);
  c.setItem('psionics.classes', 2, 'curveTotal', 128);
  check('picking a curve it does run on fixes it',
    [c.data.psionics.classes[2].curveKnown, c.data.psionics.classes[2].points > 0], [true, true]);

  // The second ability is floored on its own, the way the sheet's formula adds
  // the two terms -- not as half of their sum.
  c.setItem('psionics.classes', 1, 'stat2', 'Cha');
  const two = c.data.psionics.classes[1];
  const cha = c.data.abilities.cha.totalMod;
  check('two abilities each contribute their own half',
    two.abilityPoints, Math.floor((7 * 1) / 2) + Math.floor((cha * 1) / 2));
}

console.log('psionics -- points are spent out of one pool and come back with the day');
{
  const c = new Character(load('nico'));
  c.listAdd('psionics.classes', {
    name: 'Wilder', stat: 'Cha', stat2: '', curveTotal: 343,
    manifesterLevelOverride: 20, powers: [{ name: 'energy ray', level: '1st' }],
  });
  const p = () => c.data.psionics;
  const pool = p().pool;
  check('a wilder at ML20 draws the full curve', p().classes[0].basePoints, 343);
  check('and the pool is at least that', pool >= 343, true);
  check('its powers are counted', p().classes[0].powerCount, 1);

  c.set('psionics.spent', 40);
  check('spending forty leaves the rest', p().left, pool - 40);
  c.set('psionics.spent', pool + 500);
  check('the pool is never shown overdrawn', [p().spentNow, p().left], [pool, 0]);

  // A class that shrinks does not show the pool spent past its size, and does
  // not throw the spend away either: it is there when the pool comes back.
  c.set('psionics.spent', 40);
  c.setItem('psionics.classes', 0, 'manifesterLevelOverride', 1);
  check('a smaller pool shows no more spent than it holds', [p().spentNow <= p().pool, p().spent], [true, 40]);
  c.setItem('psionics.classes', 0, 'manifesterLevelOverride', 20);
  check('and the spend is back with the pool', p().left, pool - 40);

  c.psionicsNewDay();
  check('a new day restores the pool', [p().spent, p().left], [0, p().pool]);

  // The pool is readable from a formula, like invested essence is.
  c.setItem('psionics.classes', 0, 'manifesterLevelOverride', 20);
  c.set('psionics.spent', 10);
  check('pp.pool reads from a formula', c.scope().pp.pool, p().pool);
  check('pp.left too', c.scope().pp.left, p().pool - 10);

  // Only what was typed is saved; the panel's own arithmetic is not.
  const saved = c.toJSON();
  check('spent survives a save', saved.psionics.spent, 10);
  check('the pool does not', 'pool' in saved.psionics, false);
  check('nor does a class\'s point total', 'points' in saved.psionics.classes[0], false);
  check('and it all comes back on reload', new Character(saved).data.psionics.left, p().left);
}

console.log('conditions -- the catalogue answers to the workbook\'s own labels');
{
  check('Fatigue is fatigued', conditionInfo('Fatigue')?.key, 'fatigued');
  check('Grapple is grappled', conditionInfo('Grapple')?.key, 'grappled');
  check('Energy Drain counts', conditionInfo('Energy Drain')?.kind, 'count');
  check('an unknown name is null', conditionInfo('Bewildered'), null);
  check('a flag counts once however big', conditionCount(conditionInfo('Shaken'), 3), 1);
  check('negative levels count each', conditionCount(conditionInfo('Energy Drain'), 3), 3);
  check('and never below zero', conditionCount(conditionInfo('Energy Drain'), -2), 0);
  check('every sheet condition is in the catalogue', SHEET_CONDITIONS.every((k) => CONDITIONS.some((c) => c.key === k)), true);
}

console.log('conditions -- the template\'s stray Helpless + Paralyzed is cleared, a real one is kept');
{
  const c = new Character(load('bryva'));
  check('the workbook fingerprint clears', Object.values(c.data.conditions).some(Boolean), false);
  const raw = load('bryva');
  raw.conditions.Helpless = 1;
  raw.conditions.Paralyzed = 1;
  raw.conditions.Shaken = 1;
  const kept = new Character(raw);
  check('but three ticked is state, not template', kept.conditionState.active.length, 3);
  const flag = load('nico');
  flag.conditions.Blinded = true;
  check('a boolean import becomes 1', new Character(flag).data.conditions.Blinded, 1);
  const bare = load('nico');
  delete bare.conditions;
  check('a document with none gets the standard eighteen', Object.keys(new Character(bare).data.conditions).length, 18);
}

console.log('conditions -- what is ticked moves the numbers beside the base, never the base');
{
  const c = new Character(load('angou'));
  const before = { ac: c.data.defenses.ac, melee: c.data.attack.totalMelee, fort: c.data.saves.fortitude.total, ref: c.data.saves.reflex.total };
  check('nothing on, nothing changed', c.conditionState.changed, false);

  c.set('conditions.Shaken', 1);
  let s = c.conditionState;
  check('the base AC is untouched', c.data.defenses.ac, before.ac);
  check('the base melee is untouched', c.data.attack.totalMelee, before.melee);
  check('shaken is −2 to attack', s.delta.melee, -2);
  check('and −2 to saves', s.delta.fortitude, -2);
  check('but nothing to AC', s.delta.ac, 0);
  check('the adjusted melee is base − 2', s.adjusted.melee, before.melee - 2);

  c.set('conditions.Frightened', 1);
  s = c.conditionState;
  check('frightened supersedes shaken', s.superseded.map((x) => x.name), ['Shaken']);
  check('so the fear penalty is still −2, not −4', s.delta.melee, -2);
  check('shaken still shows as on', s.active.length, 2);

  c.set('conditions.Shaken', 0);
  c.set('conditions.Frightened', 0);
  c.set('conditions.Sickened', 1);
  c.set('conditions.Energy Drain', 3);
  s = c.conditionState;
  check('sickened and three negative levels stack: −2 −3 to attack', s.delta.melee, -5);
  check('and to saves', s.delta.will, -5);
  check('negative levels take 5 hp each', s.delta.hp, -15);
  check('sickened is −2 on damage', s.delta.damage, -2);
  check('adjusted hp never goes negative', new Character({ ...load('saburo'), conditions: { 'Energy Drain': 99 } }).conditionState.adjusted.hp >= 0, true);

  c.set('conditions.Energy Drain', 0);
  c.set('conditions.Sickened', 0);
  c.set('conditions.Entangled', 1);
  s = c.conditionState;
  const dexBefore = c.data.abilities.dex.totalMod;
  const dexAfter = abilityMod(c.data.abilities.dex.tempScore - 4);
  check('entangled is −4 Dex', s.scores.dex, c.data.abilities.dex.tempScore - 4);
  check('which moves the Dex modifier', s.deltas.dex, dexAfter - dexBefore);
  check('and Reflex with it, plus nothing else', s.delta.reflex, dexAfter - dexBefore);
  check('and initiative', s.delta.initiative, dexAfter - dexBefore);
  check('and −2 to attack on top', s.delta.ranged, -2 + (c.data.attack.modes.ranged.stat1?.toLowerCase().startsWith('dex') ? dexAfter - dexBefore : 0));
  check('speed halves', s.speed, 0.5);
  check('to a 5 ft. step', s.speeds[0].adjusted, Math.floor((s.speeds[0].final / 2) / 5) * 5);

  c.set('conditions.Entangled', 0);
  c.set('conditions.Paralyzed', 1);
  s = c.conditionState;
  check('paralysed sets Dex to 0', s.scores.dex, 0);
  check('and Str to 0', s.scores.str, 0);
  check('so the Dex modifier is −5', s.deltas.dex, -5 - c.data.abilities.dex.totalMod);
  // CMD adds Str as well as Dex, and paralysis sets both to 0.
  check('CMD loses the Str and Dex bonuses and takes both penalties', s.delta.cmd,
    -5 - c.data.abilities.dex.totalMod - 5 - c.data.abilities.str.totalMod);
  check('flat-footed CMD had no Dex bonus to lose, but still loses Str', s.delta.ffCmd,
    -5 - Math.min(0, c.data.abilities.dex.totalMod) - 5 - c.data.abilities.str.totalMod);
  check('melee attacks against it gain +4', s.acVsMelee, -4);
  check('it cannot move', s.speeds.every((sp) => sp.adjusted === 0), true);
  c.set('conditions.Helpless', 1);
  s = c.conditionState;
  check('helpless on top is superseded, not doubled', s.acVsMelee, -4);

  c.set('conditions.Paralyzed', 0);
  c.set('conditions.Helpless', 0);
  c.set('conditions.Blinded', 1);
  s = c.conditionState;
  const acDex = Math.min(armorParts(c.data).maxDex, statMod(c.data, c.data.defenses.acStat1, c.data.defenses.acStat2));
  check('blinded is −2 AC and loses the ability bonus to AC', s.delta.ac, -2 - Math.max(0, acDex));
  check('touch the same', s.delta.touch, -2 - Math.max(0, acDex));
  check('flat-footed had no ability bonus to lose', s.delta.flatFooted, c.data.defenses.uncannyDodge ? -2 - Math.max(0, acDex) : -2);
  // "Any penalties to a creature's AC also apply to its CMD" -- so blinded is
  // the lost Dexterity *and* its own -2, where it used to be only the Dex.
  check('CMD loses Dex and takes the AC penalty too',
    s.delta.cmd, -2 - Math.max(0, c.data.abilities.dex.totalMod));

  check('a condition added by name from the catalogue is available', c.availableConditions().some((x) => x.key === 'nauseated'), true);
  check('one the sheet has is not', c.availableConditions().some((x) => x.key === 'blinded'), false);
}

console.log('speeds -- the bonus may be a rule, and the final follows it');
{
  const c = new Character(load('angou'));
  const land = c.data.identity.speeds[0];
  check('imported: base plus bonus', land.final, land.base + land.bonus);
  c.setItem('identity.speeds', 0, 'bonus', 'floor(level / 3) * 10');
  check('a formula resolves against the level', c.data.identity.speeds[0].bonusNum, Math.floor(20 / 3) * 10);
  check('and the final follows', c.data.identity.speeds[0].final, land.base + 60);
  check('with no error', c.data.identity.speeds[0].bonusError, null);
  check('and it shows in the audit', c.audit().some((r) => r.id === 'speed-0' && r.status === 'ok' && r.value === 60), true);
  c.set('identity.level', 12);
  check('level up or down and it moves', c.data.identity.speeds[0].final, land.base + 40);
  c.setItem('identity.speeds', 0, 'bonus', 'nonsense(');
  check('a broken formula is flagged', typeof c.data.identity.speeds[0].bonusError, 'string');
  check('and counts as zero', c.data.identity.speeds[0].final, land.base);
  check('and the audit says so', c.audit().find((r) => r.id === 'speed-0')?.status, 'error');
  c.setItem('identity.speeds', 0, 'bonus', 10);
  check('a plain number is a number', c.data.identity.speeds[0].final, land.base + 10);
  const saved = JSON.parse(JSON.stringify(c.toJSON()));
  check('the formula source round-trips as written', (() => { c.setItem('identity.speeds', 0, 'bonus', 'level'); return JSON.parse(JSON.stringify(c.toJSON())).identity.speeds[0].bonus; })(), 'level');
  check('and the reload resolves it again', new Character(JSON.parse(JSON.stringify(c.toJSON()))).data.identity.speeds[0].final, land.base + 12);
  void saved;
}

console.log('race traits -- the workbook\'s sentences become name and effect, and stay editable');
{
  const c = new Character(load('bryva'));
  const rt = c.data.raceTraits;
  check('four for a tiefling', rt.length, 4);
  check('the name is split off at the colon', rt[3].name, 'Darkvision');
  check('and the effect is the rest', rt[3].text.startsWith('Tieflings can see'), true);
  const shape = new Character({ ...load('nico'), raceTraits: ['Just a sentence with no name in it. Really.', { name: 'Keen', text: 'Sharp' }, '', 'Long lead-in that runs on and on and on and on and on: nope'] });
  check('a sentence with no name keeps whole as the effect', shape.data.raceTraits[0], { name: '', text: 'Just a sentence with no name in it. Really.' });
  check('an object is kept', shape.data.raceTraits[1], { name: 'Keen', text: 'Sharp' });
  check('an empty one is dropped', shape.data.raceTraits.length, 3);
  check('a colon too far in is not a name', shape.data.raceTraits[2].name, '');
  c.listAdd('raceTraits', { name: 'Prehensile Tail', text: 'Retrieve small stowed objects as a swift action.' });
  check('one can be added', c.data.raceTraits.length, 5);
  check('and it saves as objects', JSON.parse(JSON.stringify(c.toJSON())).raceTraits[4].name, 'Prehensile Tail');
  check('a character with none has an empty list, not nothing', new Character({ ...load('angou'), raceTraits: undefined }).data.raceTraits, []);
}

console.log('languages -- slots from Int and Linguistics, plus a rule; the list against them');
{
  const c = new Character(load('saburo'));
  const sl = c.data.identity.languageSlots;
  check('one slot per point of Int bonus', sl.int, c.data.abilities.int.totalMod);
  check('one per Linguistics rank', sl.linguistics, 9);
  check('the total is their sum', sl.total, sl.int + sl.linguistics);
  check('the workbook cells are split into a list', c.data.identity.languages.includes('Undercommon'), true);
  check('with duplicates dropped', new Set(c.data.identity.languages.map((l) => l.toLowerCase())).size, c.data.identity.languages.length);
  check('and native kept apart', c.data.identity.nativeLanguages, 'Common');
  c.set('identity.languageExtra', 'floor(level / 3)');
  check('extra as a formula resolves', c.data.identity.languageSlots.extra, 3);
  check('and joins the total', c.data.identity.languageSlots.total, sl.int + sl.linguistics + 3);
  check('and is audited', c.audit().find((r) => r.id === 'languages-extra')?.status, 'ok');
  c.set('identity.languageExtra', 2);
  check('or a number', c.data.identity.languageSlots.extra, 2);
  c.listAdd('identity.languages', 'Tengu');
  check('a language added counts as known', c.data.identity.languageSlots.known, 15);
  const dumb = new Character({ ...load('bryva'), statsBuild: null });
  dumb.set('abilities.int.tempScore', 6);
  check('a negative Int bonus grants nothing, not a debt', dumb.data.identity.languageSlots.int, 0);
  const messy = new Character({ ...load('nico'), identity: { ...load('nico').identity, languages: undefined } });
  check('the pipe-separated cells still split', messy.data.identity.languages.includes('Ignan'), true);
  check('and what does not parse is kept as a row to tidy', messy.data.identity.languages.includes('+9 languages'), true);
}

console.log('proficiencies -- the workbook sentences become lists the sheet can read');
{
  const sab = new Character(load('saburo')).data.identity.proficiencies;
  check('"all simple and …" is the simple familiarity', sab.familiarities, ['Simple']);
  check('and the rest of the sentence is the weapons, one by one',
    sab.weapons.slice(0, 3).concat(sab.weapons.slice(-1)), ['double-chained kama', 'double walking stick katana', 'dual blade', 'wakizashi']);
  check('"double" in a weapon name is not the Double group', sab.groups, []);
  check('nothing on armor is an empty list, not a note', [sab.armor, sab.notes], [[], '']);

  const nar = new Character(load('narockro')).data.identity.proficiencies;
  check('"light and medium armor" is the two weights', nar.armor, ['Light', 'Medium']);
  check('"none" on shields is None', nar.shields, ['None']);
  check('an instrument in parentheses stays one entry', nar.weapons[0], 'instruments (as the rockstar gonzo class)');
  check('the trailing "and whip" is a weapon', nar.weapons.at(-1), 'whip');

  const nico = new Character(load('nico')).data.identity.proficiencies;
  check('"simple and martial weapons" is two familiarities and no weapons', [nico.familiarities, nico.weapons], [['Simple', 'Martial'], []]);
  check('a document with all three null starts blank', new Character(load('bryva')).data.identity.proficiencies,
    { familiarities: [], handedness: [], groups: [], weapons: [], armor: [], shields: [], notes: '' });

  const barb = parseProficiencyText({
    weapons: 'all simple and martial weapons, light armor, medium armor, and shields (except tower shields)',
    armor: 'light armor, medium armor', shield: 'shields (except tower shields)',
  });
  check('a bare "shields" is the three Shield Proficiency covers', barb.shields, ['Buckler', 'Light', 'Heavy']);
  check('and "except tower" keeps tower off', barb.shields.includes('Tower'), false);
  const sam = parseProficiencyText({ weapons: 'all simple and martial weapons, plus the tetsubo and all one-handed slashing weapons' });
  check('a qualified handedness is not the handedness chip', sam.handedness, []);
  check('but stays whole as a weapon entry, with the tetsubo', sam.weapons, ['tetsubo', 'one-handed slashing weapons']);
  const grp = parseProficiencyText({ weapons: 'all light weapons, the heavy blades group and all bows', armor: 'all armor', shield: 'bucklers and tower shields' });
  check('"all light weapons" is the Light handedness', grp.handedness, ['Light']);
  check('groups need "group" or "all" in front', grp.groups, ['Bows', 'Heavy Blades']);
  check('"all armor" is the three weights', grp.armor, ['Light', 'Medium', 'Heavy']);
  check('bucklers and tower shields, named', grp.shields, ['Buckler', 'Tower']);
  const odd = parseProficiencyText({ armor: 'whatever the GM allows', shield: 'see notes' });
  check('what the lists cannot say is kept as a note', odd.notes, 'Armor: whatever the GM allows\nShields: see notes');

  check('lists already saved are tidied, not reparsed',
    normalizeProficiencies({ familiarities: ['simple', 'Simple', 'bogus'], weapons: ['Katana', ''], shields: ['tower'], notes: 'x' }),
    { familiarities: ['Simple'], handedness: [], groups: [], weapons: ['Katana'], armor: [], shields: ['Tower'], notes: 'x' });

  const c = new Character(load('narockro'));
  c.toggleProficiency('shields', 'Buckler');
  check('ticking a shield kind clears None', c.data.identity.proficiencies.shields, ['Buckler']);
  c.toggleProficiency('shields', 'Heavy');
  c.toggleProficiency('shields', 'None');
  check('and None clears the kinds', c.data.identity.proficiencies.shields, ['None']);
  c.toggleProficiency('familiarities', 'Martial');
  c.toggleProficiency('groups', 'Axes');
  check('a familiarity and a group tick on', [c.data.identity.proficiencies.familiarities, c.data.identity.proficiencies.groups], [['Simple', 'Martial'], ['Axes']]);
  c.toggleProficiency('familiarities', 'Martial');
  check('and off again', c.data.identity.proficiencies.familiarities, ['Simple']);
  c.toggleProficiency('groups', 'Not A Group');
  check('an unknown value is refused', c.data.identity.proficiencies.groups, ['Axes']);
  check('the lists save as lists', JSON.parse(JSON.stringify(c.toJSON())).identity.proficiencies.groups, ['Axes']);
  c.set('altTraining.technique', 'Armored Discipline');
  check('and the alternate-training armor check reads the list', c.data.altTraining.calc.prereq.state, 'met');
  c.toggleProficiency('armor', 'Medium');
  check('and turns unmet with only light armor', c.data.altTraining.calc.prereq.state, 'unmet');
  c.toggleProficiency('armor', 'Light');
  check('and unknown with none recorded', c.data.altTraining.calc.prereq.state, 'unknown');
}

console.log('proficiencies -- a weapon on Gear is read against them');
{
  const prof = { familiarities: ['Simple'], handedness: [], groups: ['Axes'], weapons: ['guitar axe', 'katana', 'Brand'], armor: [], shields: [], notes: '' };
  const wp = (w, p = prof) => weaponProficient(p, w).state;
  check('a matching familiarity is proficient', wp({ name: 'Club', familiarity: 'Simple' }), true);
  check('a matching group is', wp({ name: 'Battleaxe', familiarity: 'Martial', groups: ['Axes'] }), true);
  check('a named weapon is, whatever its category', wp({ name: 'Guitar Axe +1', familiarity: 'Exotic' }), true);
  check('a specific entry also covers a group the fixed list does not know', wp({ name: 'Bloodvine Embrace', familiarity: 'Exotic', groups: ['Brand'] }), true);
  check('a described weapon nothing covers is not', wp({ name: 'Longsword', familiarity: 'Martial', groups: ['Heavy Blades'] }), false);
  check('handedness alone is not enough to refuse', wp({ name: 'Mic & Cord', handedness: 'Two-Handed' }), null);
  check('nor a row with no category', wp({ name: 'Thing' }), null);
  check('and nothing recorded judges nothing', wp({ name: 'Longsword', familiarity: 'Martial' }, { familiarities: [], groups: [], weapons: [], notes: '' }), null);
  // The base weapon: a named blade that is a katana.
  check('"As" reads against the specific list', wp({ name: 'Enpitsu to Keshi', familiarity: 'Exotic', baseWeapon: 'katana' }), true);
  check('and a base weapon nothing covers refuses on its own', wp({ name: 'Thing', baseWeapon: 'nodachi' }), false);
  check('and says why', weaponProficient(prof, { name: 'Enpitsu to Keshi', baseWeapon: 'Katana' }).why, 'katana on the Overview');
  // The [Enhanced] veil rule: a veilweaver is always proficient with what a veil creates.
  const veil = weaponProficient(prof, { name: 'Bloodburst Blade', familiarity: 'Exotic', groups: ['Veil', 'Heavy Blades'] });
  check('a weapon in the Veil group is proficient by the [Enhanced] rule', [veil.state, veil.source], [true, 'veil']);
  check('and so is one that names [Enhanced], with no list consulted', weaponProficient(null, { name: 'Sword [Enhanced (longsword)]', familiarity: 'Martial' }).state, true);
  // The row's own field beats everything.
  const yes = weaponProficient(prof, { name: 'Falcata', familiarity: 'Exotic', proficiency: 'yes', proficiencyNote: 'Custom Training' });
  check('Yes on the row is proficient, via its note', [yes.state, yes.source, yes.why], [true, 'override', 'proficient via Custom Training']);
  check('No on the row refuses even a veil weapon', weaponProficient(prof, { name: 'Brand', groups: ['Veil'], proficiency: 'no' }).state, false);
  const nar = new Character(load('narockro'));
  check("narockro's guitar axe is martial and unlisted, so it is flagged", nar.data.equipment.weapons[0].proficient, false);
  nar.listAdd('identity.proficiencies.weapons', 'guitar axe');
  check('until it is written in', nar.data.equipment.weapons[0].proficient, true);
  check("bryva's sheet recorded nothing, so her weapons are not judged", new Character(load('bryva')).data.equipment.weapons.every((w) => w.proficient === null), true);
  const sab = new Character(load('saburo'));
  check("saburo's veil blade is proficient by the veil rule, not refused", sab.data.equipment.weapons.map((w) => [w.proficient, w.proficiencySource]), [[true, 'veil'], [true, 'veil'], [true, 'veil']]);
  check('rows carry the three fields, blank', [sab.data.equipment.weapons[0].proficiency, sab.data.equipment.weapons[0].baseWeapon, sab.data.equipment.weapons[0].proficiencyNote], ['', '', '']);
  sab.set('equipment.weapons.0.proficiency', 'no');
  check('and the row can still say No', sab.data.equipment.weapons[0].proficient, false);
  check('which saves', JSON.parse(JSON.stringify(sab.toJSON())).equipment.weapons[0].proficiency, 'no');
}

console.log('specialty -- feat has one home, perks are a list');
{
  const c = new Character(load('bryva'));
  check('the perks are strings', c.data.identity.specialtyPerks, ['Kitchen Magic', 'Neat Freak']);
  check('the feat is the granted one', c.data.grantedFeats.specialty.name, 'Master Chef');
  const guess = load('bryva');
  guess.grantedFeats = { drawback: { name: '', note: '' }, specialty: { name: '', note: '' }, others: [] };
  guess.identity.specialtyFeat = 'Iron Stomach';
  check('the importer\'s guess fills an empty granted feat', new Character(guess).data.grantedFeats.specialty.name, 'Iron Stomach');
  guess.identity.specialtyFeat = 'Specialty Feat';
  check('but not the template\'s placeholder', new Character(guess).data.grantedFeats.specialty.name, '');
}

console.log('conditions -- the temporary score column shows the conditioned score');
{
  const c = new Character(load('saburo'));
  c.set('conditions.Entangled', 1);
  check('entangled: the score is four lower', c.conditionState.scores.dex, c.data.abilities.dex.tempScore - 4);
  check('and the stored temp score is untouched', c.data.abilities.dex.tempScore, load('saburo').abilities.dex.tempScore ?? c.data.abilities.dex.tempScore);
}

console.log('a saved document carries no value the model recomputes');
{
  for (const id of IDS) {
    const c = new Character(load(id));
    const saved = c.toJSON();

    // The DC beside every veil, the count beside every discipline and the DC
    // beside every spell level were what made these tabs heavy on the sheet.
    const veilKeys = [...saved.akashic.slots, ...saved.akashic.kheshig]
      .flatMap((s) => (s.veils || []).flatMap((v) => Object.keys(v)));
    check(`${id} saves no veil DC`, veilKeys.includes('dc'), false);
    check(`${id} saves no akashic calc`, 'calc' in saved.akashic, false);
    check(`${id} saves no computed cap`,
      saved.akashic.classes.some((x) => 'totalCap' in x), false);
    check(`${id} saves no discipline counts`,
      saved.maneuvers.disciplines.some((d) => 'knownManeuvers' in d), false);
    check(`${id} saves no maneuver calc`, 'calc' in saved.maneuvers, false);
    check(`${id} saves no vancian calc`, 'calc' in saved.vancian, false);

    // ...and reloading puts all of it straight back.
    const again = new Character(saved);
    check(`${id} veil DCs survive the round trip`,
      again.data.akashic.slots.flatMap((s) => s.veils.map((v) => v.dc)),
      c.data.akashic.slots.flatMap((s) => s.veils.map((v) => v.dc)));
    check(`${id} maneuver counts survive the round trip`,
      again.data.maneuvers.calc.maneuvers, c.data.maneuvers.calc.maneuvers);
    check(`${id} essence spend survives the round trip`,
      again.data.akashic.calc.used, c.data.akashic.calc.used);
  }
}

console.log('the three tabs weigh a fraction of the grids they replaced');
{
  const size = (o) => Buffer.byteLength(JSON.stringify(o), 'utf8');
  let raw = 0;
  let modelled = 0;
  for (const id of IDS) {
    const doc = load(id);
    for (const name of ['Akashic', 'Maneuvers', 'Vancian Magic']) {
      const t = doc.extraTabs?.[name];
      if (t) raw += size({ name, hidden: !!t.hidden, rows: t.rows.map((r) => ({ cells: r.cells })) });
    }
    const saved = new Character(doc).toJSON();
    modelled += size(saved.akashic) + size(saved.maneuvers) + size(saved.vancian);
  }
  // 126,336 bytes of grid across the six characters became 31,539.
  check('the modelled blocks are at least 70% smaller', modelled < raw * 0.3, true);
  console.log(`  ${raw.toLocaleString()} b of raw grid -> ${modelled.toLocaleString()} b modelled `
    + `(${Math.round(100 - (100 * modelled) / raw)}% smaller)`);
}
{
  // The other four sheets carry the empty template, which imports as a clean
  // calculator rather than a grid of blank cells.
  for (const id of ['angou', 'nico', 'narockro', 'saburo']) {
    const c = new Character(load(id));
    const cr = c.data.crafting;
    check(`${id} default speed`, cr.calc.speedPerDay, 1000);
    check(`${id} default ratio`, cr.calc.ratio, 0.5);
    check(`${id} nothing left unmodelled`, cr.sourceExtras.length, 0);
    check(`${id} one empty project`, cr.projects.length, 1);
    check(`${id} crafts with a Craft skill`, /^Craft/.test(cr.calc.skill || ''), true);
    check(`${id} check is take 10 + that skill`, cr.calc.checkBase, 10 + cr.calc.skillBonus);
  }
}
{
  // Round trip: the block persists, and a second load does not re-import.
  const c = new Character(load('bryva'));
  c.setItem('crafting.projects', 0, 'name', 'Ring of Flexibility II');
  c.listAdd('crafting.costReductions', { label: 'Cooperative', value: 20, enabled: true });
  const again = new Character(JSON.parse(JSON.stringify(c.toJSON())));
  check('edits survive a save', again.data.crafting.projects[0].name, 'Ring of Flexibility II');
  check('reductions still compound', again.data.crafting.calc.compounding, 0.9 * 0.8);
  check('and the tab is not re-imported', again.data.crafting.projects.length, 1);
}
{
  // A document with no Item Crafting tab still gets a usable calculator.
  const raw = load('saburo');
  delete raw.extraTabs['Item Crafting'];
  const c = new Character(raw);
  check('crafting exists anyway', c.data.crafting.calc.speedPerDay, 1000);
  check('with the standard base costs', c.data.crafting.baseCosts.length, 3);
  check('and one blank project', c.data.crafting.projects[0].name, '');
}

console.log('importing a document');
{
  // Every converted character must pass the gate the Import button uses.
  for (const id of IDS) {
    const raw = load(id);
    const v = inspectDocument(raw);
    check(`${id} imports`, [v.ok, v.error], [true, null]);
    check(`${id} summary matches the sheet`,
      [v.summary.id, v.summary.name, v.summary.level],
      [raw.id, raw.identity.name, raw.identity.level]);
    check(`${id} summary lists its classes`,
      v.summary.classes, raw.classes.map((c) => c.name).filter(Boolean));
  }
  check('the converter writes the schema the app reads', load('angou').schemaVersion, SCHEMA_VERSION);

  // What the app exports is what the app can import: the round trip that makes
  // Export/Import a pair rather than a one-way door.
  const c = new Character(load('nico'));
  c.set('identity.level', 16);
  const exported = JSON.parse(JSON.stringify(c.toJSON()));
  const v = inspectDocument(exported);
  check('an exported document imports', v.ok, true);
  check('carrying the edits with it', v.summary.level, 16);
  check('and reloads to the same state',
    new Character(exported).data.identity.level, 16);

  // Refusals, each with something to act on.
  const bad = (doc) => inspectDocument(doc);
  check('null is refused', bad(null).ok, false);
  check('an array is refused', bad([]).ok, false);
  check('a string is refused', bad('angou').ok, false);
  check('an object with no schemaVersion is refused', bad({ id: 'x' }).ok, false);
  check('and says so', /schemaVersion/.test(bad({ id: 'x' }).error), true);

  const stale = { ...load('angou'), schemaVersion: SCHEMA_VERSION - 1 };
  check('a stale schema is refused', bad(stale).ok, false);
  check('naming both versions', [
    bad(stale).error.includes(String(SCHEMA_VERSION - 1)),
    bad(stale).error.includes(String(SCHEMA_VERSION)),
  ], [true, true]);
  check('and pointing at the fix', /convert\.py/.test(bad(stale).error), true);

  const nameless = JSON.parse(JSON.stringify(load('angou')));
  delete nameless.identity.name;
  check('a document with no name is refused', bad(nameless).ok, false);

  // A document with no id of its own still gets one, from its name.
  const anonymous = JSON.parse(JSON.stringify(load('bryva')));
  delete anonymous.id;
  check('a missing id is derived from the name', bad(anonymous).summary.id, 'nakano_bryva');

  check('refusals never carry a summary', bad(stale).summary, null);
}

console.log('card casting -- the deck reads off the Cardcaster Deck tab');
{
  const c = new Character(load('nico'));
  const p = c.data.cardcasting;
  const k = p.calc;
  check('the tab is retired into the block', c.data.sheetTabs.some((t) => /cardcast/i.test(t.name)), false);
  check('the deck is enabled', p.enabled, true);
  check('the casting stat is read', p.castingStat, 'Int');
  check('and its modifier is the casting modifier', k.cam, 13);
  check('opening hand is 1 + modifier', k.openingHand, 14);
  check('54 cards, one Harrow deck', k.deckSize, 54);
  check('six suits of nine', Object.values(k.suitTally), [9, 9, 9, 9, 9, 9]);
  check('nine alignments of six', Object.values(k.alignTally).every((n) => n === 6), true);
  check('the switches: Cooldown, Mana Pool, no Graveyard', [p.cooldown, p.manaPool, p.manaGraveyard], [true, true, false]);
  check('the modifications ticked on the tab', [p.mods.deckout, p.mods.stagnantPool, p.mods.gradualRamp, p.mods.coloredMana, p.mods.singleton],
    [true, true, true, 3, false]);
  check('three colours in play', p.colors, 'RBU');
  check('worth seven drawbacks for boons', k.drawbackValue, 7);
  check('the deck is legal as imported, but for the placeholder card with no colour', k.issues, ['1 effect card has no color (Keep); Colored Mana assigns every effect one.']);
  check('the identical-effect spread is 1 to 4', [k.spreadMin, k.spreadMax], [1, 4]);
  // A fused card: the effect, and the mana it carries, split from one cell.
  const reanimate = p.cards[1];
  check('the Harrow name is the card\'s name', reanimate.name, 'Crows');
  check('and the deck knows it is a Harrow deck', p.harrow, true);
  check('a fused card keeps its effect', reanimate.effect, 'Reanimate');
  check('and its mana as letters', reanimate.mana, 'UB');
  check('and its effect colour', reanimate.color, 'B');
  const nether = p.cards.find((x) => /^Nether Blast/.test(x.effect));
  check('a bar inside the effect stays in the effect', nether.effect, 'Nether Blast (Chain Blast|Explosive Orb)');
  check('while the mana suffix comes off', nether.mana, 'RU');
  check('and so the two Nether Blasts are one effect', k.effects.find((e) => /^Nether/.test(e.effect)).count, 2);
  check('the deck manipulations count up to what the sheet said', [k.manipulationsTaken, k.manipulationsAvailable], [11, 11]);
  check('grouped as the sheet grouped them', p.manipulations.find((m) => m.name === 'Retrace').group, 'Cooldown');
  const dpe = p.manipulations.find((m) => m.name === 'Draw Power Enhancement');
  check('with the note beside the pick', [dpe.group, dpe.note, dpe.count], ['General', 'Draw 3 cards', 2]);
  check('and the sheet\'s spelling still finds the catalogue entry', deckManipulation(dpe.name)?.name, 'Drawpower Enhancement');
  check('as does Wildcard / Wild Card', deckManipulation('Wildcard')?.name, 'Wild Card');
  check('the catalogue has the wiki\'s list', deckManipulationCatalogue().length >= 30, true);
  check('every pick Nico took is known', p.manipulations.every((m) => m.calc.known), true);
  check('and none wants a switch he lacks', p.manipulations.every((m) => !m.calc.unmet.length), true);
  check('ten deck feats between the Feats tab and the tradition', k.deckFeats.length, 10);
  check('one manipulation each, and two for Card Shark', k.autoAvailable, 11);
  check('so the sheet\'s 11 is left automatic', p.manipulationsAvailable, null);
  check('Rainbow Efficiency is seen among the deck feats', k.rainbow, 1);
  check('land-attuned spheres by colour', p.colorSpheres.U, ['Illusion', 'Mana', 'Mind', 'Technomancy', 'Time']);
  check('with the attuned ones listed', p.attunedSpheres, ['Destruction', 'Warp', 'Dark', 'Death', 'Mana', 'Mind', 'Time', 'Fate']);
  check('the sideboard is read', p.sideboard.length, 5);
  check('and nothing on the tab is left unclaimed', p.sourceExtras, []);
  check('draw ranges run down the deck', [p.cards[0].calc.from, p.cards[0].calc.to, p.cards[53].calc.from], [1, 1, 54]);
  check('a card\'s frame is its cost colour', p.cards[0].calc.colors, 'B');
  // No colour of its own: the sphere's colour from the land-attuned table.
  c.setItem('cardcasting.cards', 0, 'color', '');
  check('a colourless Death card wears Black from its sphere', [c.data.cardcasting.cards[0].calc.colors, c.data.cardcasting.cards[0].calc.fromSphere], ['B', true]);
  c.setItem('cardcasting.cards', 0, 'sphere', 'Veilweaving');
  check('a veilweaving card is an artifact', c.data.cardcasting.cards[0].calc.artifact, true);
  c.setItem('cardcasting.cards', 0, 'sphere', 'Death');
  c.setItem('cardcasting.cards', 0, 'color', 'RU');
  check('two colours are kept for a Rainbow Efficiency cost', c.data.cardcasting.cards[0].calc.colors, 'RU');
  check('and count towards both colours', c.data.cardcasting.calc.colorTally.R.effects, 21);
  check('two colours is within Rainbow Efficiency', c.data.cardcasting.calc.issues.some((i) => /more than/.test(i)), false);
  c.setItem('cardcasting.cards', 0, 'color', 'RUB');
  check('three is not, without Improved', c.data.cardcasting.calc.issues.some((i) => /more than 2 colors/.test(i)), true);
  // Rainbow Efficiency's discount comes off the typed cost.
  const cost0 = c.data.cardcasting.cards[0].cost;
  const card0 = () => c.data.cardcasting.cards[0].calc;
  c.setItem('cardcasting.cards', 0, 'color', 'RU');
  c.setItem('cardcasting.cards', 0, 'cost', '3');
  check('a two-colour card costs one less than typed', [card0().cost, card0().discount], [2, 1]);
  c.setItem('cardcasting.cards', 0, 'cost', '1');
  check('to a minimum of one', [card0().cost, card0().discount], [1, 0]);
  c.setItem('cardcasting.cards', 0, 'cost', '0');
  check('an at-will card has nothing to take off', card0().cost, 0);
  c.setItem('cardcasting.cards', 0, 'cost', '5');
  c.setItem('cardcasting.cards', 0, 'color', 'RUB');
  check('a third colour is not discounted without Improved', [card0().cost, card0().rainbow], [4, 1]);
  c.setItem('cardcasting.cards', 0, 'color', 'B');
  check('and a one-colour card costs what it says', [card0().cost, card0().discount], [5, 0]);
  c.setItem('cardcasting.cards', 0, 'cost', cost0);
  // A manipulation that wants a switch the caster lacks is flagged, not refused.
  c.listAdd('cardcasting.manipulations', { group: 'General', name: 'Trimmed Deck', note: '', count: 1 });
  check('Trimmed Deck without Singleton is flagged', c.data.cardcasting.calc.issues.some((i) => /Trimmed Deck needs Singleton/.test(i)), true);
  c.listRemove('cardcasting.manipulations', c.data.cardcasting.manipulations.length - 1);
  check('and the manipulation count is in scope', c.scope().deck.feats, 10);
  check('the scope carries the deck', c.scope().deck.hand, 14);
  check('and each manipulation\'s count by name', [c.scope().deck.manip.draw_power_enhancement, c.scope().deck.manip.loaded_hand], [2, 0]);
  check('so a formula can read one', c.renderProse('{= deck.manip.fused_cards * 2}').find((s) => s.kind === 'value').value, 6);
  // A card saved before it had a name carried the Harrow name in `harrow`.
  const old = new Character(JSON.parse(JSON.stringify(load('nico'))));
  old.data.cardcasting.cards[0].harrow = 'Betrayal';
  delete old.data.cardcasting.cards[0].name;
  old.recompute();
  check('an old card\'s Harrow name becomes its name', [old.data.cardcasting.cards[0].name, old.data.cardcasting.cards[0].harrow], ['Betrayal', undefined]);

  // The checks are advisory and move with the switches and the cards.
  c.set('cardcasting.mods.singleton', true);
  check('Singleton flags the duplicates', c.data.cardcasting.calc.issues.some((i) => /^Singleton/.test(i)), true);
  check('and is one more drawback', c.data.cardcasting.calc.drawbackValue, 8);
  c.set('cardcasting.mods.singleton', false);
  c.set('cardcasting.manaGraveyard', true);
  check('Mana Graveyard on both halves is another', c.data.cardcasting.calc.drawbackValue, 8);
  check('but clashes with Stagnant Pool', c.data.cardcasting.calc.issues.some((i) => /Stagnant Pool and Mana Graveyard/.test(i)), true);
  c.set('cardcasting.manaGraveyard', false);
  c.set('cardcasting.mods.tightHand', true);
  check('Tight Hand caps the hand at 3 + Loaded Hand', c.data.cardcasting.calc.handMax, 3);
  c.set('cardcasting.mods.lifeboundDeck', true);
  check('Lifebound is HP / 3 / deck size, at least 1', c.data.cardcasting.calc.lifebound, Math.max(1, Math.floor(c.hpMax / 3 / 54)));
  c.set('cardcasting.mods.tightHand', false);
  c.set('cardcasting.mods.lifeboundDeck', false);
  c.setItem('cardcasting.cards', 0, 'qty', 20);
  check('twenty copies of one effect breaks the spread', c.data.cardcasting.calc.issues.some((i) => /spread of/.test(i)), true);
  c.setItem('cardcasting.cards', 0, 'qty', 1);
  c.setItem('cardcasting.cards', 0, 'mana', 'x/u/b');
  check('mana letters are normalised', c.data.cardcasting.cards[0].mana, 'UB');
  c.set('cardcasting.manipulationsAvailable', 'floor(level / 3) + 6');
  check('the manipulations available may be a formula', c.data.cardcasting.calc.manipulationsAvailable, 11);
  check('and is audited', c.audit().some((r) => r.id === 'deck-manipulations' && r.status === 'ok'), true);
  c.setItem('cardcasting.cards', 0, 'effect', 'Corpse Bomb — Fort DC {= 10 + floor(level/2) + int.mod}');
  const rendered = c.renderProse(c.data.cardcasting.cards[0].effect).find((s) => s.kind === 'value');
  check('a card effect resolves formulas', rendered?.value, 30);

  // What is saved is what was typed; the tallies come back on load.
  const saved = c.toJSON().cardcasting;
  check('the checks are not saved', saved.calc, undefined);
  check('nor a card\'s draw range', saved.cards[0].calc, undefined);
  const again = new Character({ ...c.toJSON(), sheetTabs: c.toJSON().sheetTabs });
  check('and a reload rebuilds them', again.data.cardcasting.calc.deckSize, 54);
  check('with the edits kept', again.data.cardcasting.manipulationsAvailable, 'floor(level / 3) + 6');

  // A caster with the drawback but no deck tab still gets the switches.
  const bare = JSON.parse(JSON.stringify(load('nico')));
  delete bare.extraTabs['Cardcaster Deck'];
  const b = new Character(bare);
  check('no tab, no cards', b.data.cardcasting.cards.length, 0);
  check('but the tradition still enables the tab', b.data.cardcasting.enabled, true);
  check('and seeds the ladder from the drawbacks', [b.data.cardcasting.cooldown, b.data.cardcasting.manaPool, b.data.cardcasting.mods.deckout], [true, true, true]);
  check('and the colours from "Colored Mana (RBU)"', b.data.cardcasting.colors, 'RBU');
  check('and the casting stat from the casting class', b.data.cardcasting.castingStat, 'Int');
  check('opening hand still reads', b.data.cardcasting.calc.openingHand, 14);

  // A character without the drawback carries an empty, disabled block.
  const a = new Character(load('angou'));
  check('Angou has no deck', [a.data.cardcasting.enabled, a.data.cardcasting.cards.length], [false, 0]);
  check('and no issues from it', a.data.cardcasting.calc.issues, []);
}

console.log('card casting -- the deck view sorts its faces');
{
  const cards = [
    { name: 'Gold', effect: 'x', cost: '3', calc: { colors: 'UB' }, tags: 'Sorcery', sphere: 'Death' },
    { name: 'Mana', effect: '', mana: 'R', cost: '', calc: { colors: 'R' }, tags: '', sphere: '' },
    { name: 'Red one', effect: 'x', cost: '1', calc: { colors: 'R' }, tags: 'Blast', sphere: 'Destruction' },
    { name: 'White', effect: 'x', cost: '2', calc: { colors: 'W' }, tags: '', sphere: 'Life' },
    { name: 'Plain', effect: 'x', cost: '0', calc: { colors: '' }, tags: 'Blast', sphere: 'Destruction' },
    { name: 'Blue', effect: 'x', cost: '2', calc: { colors: 'U' }, tags: 'Aura', sphere: 'Mind' },
  ];
  const names = (by) => deckOrder(cards, by).map((i) => cards[i].name);
  check('as entered is the order typed', names(''), ['Gold', 'Mana', 'Red one', 'White', 'Plain', 'Blue']);
  check('colour runs W U B R G, mana after the effects of its colour, gold next, colourless last', names('color'), ['White', 'Blue', 'Red one', 'Mana', 'Gold', 'Plain']);
  check('cost counts up with mana cards last', names('cost'), ['Plain', 'Red one', 'White', 'Blue', 'Gold', 'Mana']);
  check('tags alphabetically, blanks last, ties by colour', names('tags'), ['Blue', 'Red one', 'Plain', 'Gold', 'White', 'Mana']);
  check('sphere alphabetically, blanks last', names('sphere'), ['Gold', 'Red one', 'Plain', 'White', 'Blue', 'Mana']);
  check('an order the view does not offer is the typed one', names('bogus'), names(''));
  check('and so is no order at all', deckOrder([], 'color'), []);
  const c = new Character(load('nico'));
  c.set('cardcasting.deckSort', 'color');
  check('the order is kept with the deck', new Character(c.toJSON()).data.cardcasting.deckSort, 'color');
  c.set('cardcasting.deckSort', 'bogus');
  check('and an unknown one is cleaned to the typed order', c.data.cardcasting.deckSort, '');
}

console.log('card casting -- the table: an encounter played through');
{
  const c = new Character(load('nico'));
  // A fixed shuffle, so the hand is the same every run.
  let seed = 7;
  c.rng = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const t = () => c.data.cardcasting.table;
  const k = () => c.data.cardcasting.calc;

  check('no encounter to begin with', [t().active, t().deck.length], [false, 0]);
  c.tableStart();
  check('the deck is every copy, shuffled', t().deck.length + t().hand.length + t().mana.length, 54);
  check('the opening hand is 1 + Int', t().hand.length, k().openingHand);
  check('and it is round one', t().round, 1);
  check('nothing that costs is castable with no mana in play', Object.values(t().calc.castable).every((x) => x.ok === (x.need === 0)), true);
  const first = t().hand[0];
  const firstName = c.tableCard(first).name;
  const inHand = t().hand.length;

  // Nico's cards are all fused: the mana half goes to the table.
  const fused = t().hand.find((id) => c.tableCard(id).mana);
  c.tablePlay(fused, 'mana');
  check('a fused card played as mana sits on the table', [t().mana.length, t().hand.length], [1, inHand - 1]);
  check('the log says so', /played as mana/.test(t().log[t().log.length - 1]), true);
  check('under Gradual Ramp that is the one for this round', t().manaPlayed, 1);

  // Cast: with Cooldown the card goes to the discard, and Stagnant Pool taps the mana.
  const castable = t().hand.find((id) => t().calc.castable[id].ok);
  const before = t().discard.length;
  if (castable) c.tablePlay(castable, 'cast');
  check('a cast card goes to the discard under Cooldown', t().discard.length, castable ? before + 1 : before);
  check('and its mana is tapped under Stagnant Pool', castable ? t().mana.filter((m) => m.tapped).length >= 1 : true, true);

  c.tableNextRound();
  check('a new round draws one', t().round, 2);
  check('and untaps the mana', t().mana.every((m) => !m.tapped), true);
  check('and Gradual Ramp resets', t().manaPlayed, 0);

  // Ongoing effects wait in play until resolved.
  const eff = t().hand.find((id) => String(c.tableCard(id).effect).trim());
  c.tablePlay(eff, 'ongoing');
  check('an ongoing card is in play', t().play.includes(eff), true);
  c.tableResolve(eff);
  check('and resolves into the discard', [t().play.includes(eff), t().discard.includes(eff)], [false, true]);

  // Cooldown's full-round action.
  const inDiscard = t().discard.length;
  const deckBefore = t().deck.length;
  c.tableShuffleDiscard();
  check('the discard shuffles back into the deck', [t().discard.length, t().deck.length], [0, deckBefore + inDiscard]);

  // Moving by hand: anywhere to anywhere.
  const h0 = t().hand[0];
  c.tableMove(h0, 'exile');
  check('a card can be exiled by hand', t().exile.includes(h0), true);
  c.tableMove(h0, 'deckTop');
  check('and put on top of the deck', t().deck[0], h0);
  check('which Read the Cards then sees', c.tablePeek(1), [h0]);
  c.tableMove(h0, 'hand');

  // A redraw is one fewer -- Nico has no Mulligan.
  const size = t().hand.length;
  c.tableRedraw();
  check('a redraw is one card fewer', t().hand.length, size - 1);

  // The scope reads the table.
  check('the scope reads the table', [c.scope().deck.round, c.scope().deck.inHand], [2, size - 1]);

  // What is saved is the zones, not the counts.
  const saved = c.toJSON().cardcasting.table;
  check('zones are saved', Array.isArray(saved.hand) && saved.hand.length === size - 1, true);
  check('counts are not', saved.calc, undefined);
  const again = new Character(c.toJSON());
  check('and an encounter survives a reload', [again.data.cardcasting.table.active, again.data.cardcasting.table.hand.length], [true, size - 1]);

  c.tableEnd();
  check('the encounter ends with everything back in the deck', [t().active, t().deck.length, t().hand.length, t().mana.length, t().discard.length], [false, 54, 0, 0, 0]);

  // Keywords, dice, traps and the Gradual Ramp gate.
  const g = new Character(load('nico'));
  let s2 = 11;
  g.rng = () => { s2 = (s2 * 16807) % 2147483647; return s2 / 2147483647; };
  const gt = () => g.data.cardcasting.table;
  g.setItem('cardcasting.cards', 0, 'effect', 'Corpse Bomb 6d6 fire [Draw 2] [Mill 1] [Peek] [Wild] [Exile]');
  g.setItem('cardcasting.cards', 0, 'dice', '6d6+int.mod');
  g.tableStart();
  g.tableMove('0#0', 'hand');
  g.tableRoll('0#0');
  check('a roll adds the sheet\'s modifier to the dice', [gt().lastRoll.rolls.length, gt().lastRoll.flat, gt().lastRoll.total], [6, 13, gt().lastRoll.rolls.reduce((a, b) => a + b, 0) + 13]);
  const handBefore = gt().hand.length;
  const deckBefore2 = gt().deck.length;
  g.tablePlay('0#0', 'cast');
  check('[Draw 2] draws two and [Mill 1] mills one', [gt().hand.length, gt().deck.length], [handBefore - 1 + 2, deckBefore2 - 3]);
  check('[Peek] reads the top card (Read the Cards is taken)', gt().log.some((l) => /\[Peek 1\]: \w/.test(l)), true);
  check('[Wild] is skipped without Wild Card', gt().log.some((l) => /\[wild\] skipped: needs Wild Card/.test(l)), true);
  check('[Exile] is the card\'s own rule and always applies', [gt().exile.includes('0#0'), gt().discard.includes('0#0')], [true, false]);
  check('and being exiled is a trigger event', gt().log.some((l) => /exiled$/.test(l)), true);
  g.setItem('cardcasting.cards', 1, 'effect', 'Grave Rite [Banish] [OnBanish] Lose 1d6 hit points');
  g.tableMove('1#0', 'hand');
  g.tablePlay('1#0', 'cast');
  check('[Banish] is the heavier exile: the card leaves for the banished', [gt().banished.includes('1#0'), gt().exile.includes('1#0'), gt().discard.includes('1#0')], [true, false, false]);
  check('and being banished is a trigger event', /⚡ .+ \(banish\): Lose 1d6 hit points/.test(gt().lastTrigger), true);
  const fusedA = gt().hand.find((id) => g.tableCard(id).mana);
  g.tablePlay(fusedA, 'mana');
  const fusedB = gt().hand.find((id) => g.tableCard(id).mana);
  const handNow = gt().hand.length;
  g.tablePlay(fusedB, 'mana');
  check('Gradual Ramp blocks a second Mana Point card in the round', [gt().mana.length, gt().hand.length, gt().calc.manaBlocked], [1, handNow, true]);
  g.setItem('cardcasting.cards', Number(fusedB.split('#')[0]), 'tags', 'Fused, Mana Rock');
  g.tablePlay(fusedB, 'mana');
  check('but a Mana Rock may still be played', gt().mana.length, 2);
  g.tableNextRound();
  check('and the gate lifts next round', gt().calc.manaBlocked, false);
  const trap = gt().hand.find((id) => String(g.tableCard(id).effect).trim());
  g.tablePlay(trap, 'trap');
  check('a trap is face down in play (Nico has Trap Card)', [gt().play.includes(trap), gt().faceDown.includes(trap), gt().calc.trapCard], [true, true, true]);
  g.tableReveal(trap);
  check('revealed, it is still in play', [gt().play.includes(trap), gt().faceDown.includes(trap)], [true, false]);
  g.tableResolve(trap);
  check('and springs into the discard', gt().discard.includes(trap), true);

  // Nico's special cards: formulas in the text, dice from formulas, triggers, [Ante].
  const n = new Character(load('nico'));
  let s3 = 5;
  n.rng = () => { s3 = (s3 * 16807) % 2147483647; return s3 / 2147483647; };
  const nt = () => n.data.cardcasting.table;
  const IC = 'Infernal Combustion — When played, make a ranged touch attack against a target, dealing {ceil(caster.level/2)}d6 fire damage for every odd caster level you possess.\n'
    + '[OnMill] If this card is discarded from the top of your deck to the discard pile, you can make a ranged touch attack as a free action, but deal {ceil(caster.level/2)}d4 fire damage instead.\n'
    + '[OnRedraw] If this card is shuffled from the hand back into the deck, the user loses {level} HP.';
  const PD = 'Perfect Draw — [Ante] Shuffle this back into your deck and gain a number of Early Counters equal to your Maximum Ante ({= 2 + floor((level - 1) / 4)}). This card is exiled afterwards.';
  const GP = 'Grave Peril — deal {ceil(caster.level/2)}d6+{ceil(caster.level/2)} bludgeoning damage. [OnDraw] If this card is drawn with no other cards in your deck or hand, cast it for free.';
  n.setItem('cardcasting.cards', 18, 'effect', IC);
  n.setItem('cardcasting.cards', 22, 'effect', PD);
  n.setItem('cardcasting.cards', 6, 'effect', GP);
  n.setItem('cardcasting.cards', 6, 'dice', '{ceil(caster.level/2)}d6+{ceil(caster.level/2)}');
  check('bare {expr} in card text evaluates', n.renderProse(IC).find((s) => s.kind === 'value').value, 8);
  n.tableStart();
  n.tableMove('18#0', 'hand');
  n.tableRoll('18#0');
  check('dice found in the text resolve their formula first: 8d6', [nt().lastRoll.source, nt().lastRoll.rolls.length], ['8d6', 8]);
  n.tableMove('6#0', 'hand');
  n.tableRoll('6#0');
  check('a Dice field with formulas: 8d6+8', [nt().lastRoll.rolls.length, nt().lastRoll.flat], [8, 8]);
  n.tableMove('18#0', 'deckTop');
  n.tableMove('18#0', 'discard');
  check('[OnMill] fires when the card goes from the top of the deck to the discard', /⚡ Cyclone \(mill\): If this card is discarded/.test(nt().lastTrigger), true);
  n.tableMove('18#0', 'hand');
  n.tableRedraw();
  check('[OnRedraw] fires when the hand is shuffled back', /⚡ Cyclone \(redraw\): If this card is shuffled/.test(nt().log.join('\n')), true);
  n.tableMove('22#0', 'hand');
  n.tablePlay('22#0', 'cast');
  check('[Ante] shuffles Perfect Draw back with Early counters = max ante (5 at level 15)', [nt().deck.includes('22#0'), nt().counters?.early, nt().counters?.late], [true, 5, 0]);
  n.tableNextRound();
  check('a round ticks an Early counter down', nt().counters.early, 4);
  n.tableMove('22#0', 'deckTop');
  n.tableDraw(1);
  check('drawing it logs the branch and marks it drawn', [nt().counters.drawn, /\[Ante\] Snakebite drawn: Early counters \(4\)/.test(nt().log.join('\n'))], [true, true]);
  n.tablePlay('22#0', 'cast');
  check('the second cast exiles it and clears the counters', [nt().exile.includes('22#0'), nt().counters], [true, null]);
  n.tableMove('6#0', 'deckTop');
  n.tableDraw(1);
  check('[OnDraw] fires on the draw', /⚡ Fiend \(draw\)/.test(nt().lastTrigger), true);
  n.tableMove(nt().hand[0], 'discard');
  n.tableMove(nt().hand[0], 'discard');
  n.tableMove(nt().hand[0], 'discard');
  const exiledBefore = nt().exile.length;
  n.tableExileRandom(2);
  check('random exile takes from the discard', [nt().discard.length, nt().exile.length], [1, exiledBefore + 2]);
  n.tableEnd();
  check('the end of the encounter notes the exiled cards\' return', /exiled cards: half return now/.test(nt().log[nt().log.length - 1]), true);

  // Banished: exiled until spell points recover, so out of every encounter until a new day.
  n.tableStart();
  const b0 = nt().hand[0];
  n.tableMove(b0, 'banished');
  check('a card can be banished by hand', [nt().banished.includes(b0), nt().hand.includes(b0), /banished until spell points recover$/.test(nt().log[nt().log.length - 1])], [true, false, true]);
  n.tableEnd();
  check('the end of the encounter leaves it banished and says so', [nt().banished.includes(b0), nt().deck.includes(b0), /; 1 banished until spell points recover$/.test(nt().log[nt().log.length - 1])], [true, false, true]);
  n.tableStart();
  check('the next encounter is dealt without it', [[...nt().deck, ...nt().hand].includes(b0), nt().banished.includes(b0), /\(1 banished until spell points recover\)/.test(nt().log[0])], [false, true, true]);
  n.rest('encounter');
  check('the end of an encounter does not bring it back', nt().banished.includes(b0), true);
  n.rest('day');
  check('a new day, spell points regained, does', nt().banished, []);
  n.tableEnd();
  n.tableStart();
  check('and the next shuffle deals it again', [...nt().deck, ...nt().hand].includes(b0), true);
  n.tableEnd();

  // Spell points: paid from the Spell Points tracker every spherecaster carries.
  const s = new Character(load('nico'));
  s.rng = () => 0.4;
  const spT = s.spellPointTracker();
  check('a spherecaster carries a Spell Points tracker, as full as Magic Spheres says',
    [spT?.id, spT?.max], ['spell_points', s.data.training.magic.availableSP]);
  s.tableStart();
  const paid = s.data.cardcasting.table.hand.find((id) => parseInt(s.tableCard(id).cost, 10) === 1);
  s.tablePlay(paid, 'cast');
  // Nico's tradition carries Terrain Casting, so a cast pays its point as well.
  check('a 1-point card spends one from the tracker, and one more for Terrain Casting', s.spellPointTracker().current, 2);
  s.tableSpend(s.data.cardcasting.table.hand[0], 1);
  check('and a modal +1 SP spends another', s.spellPointTracker().current, 3);
  check('the log says what was spent and what is left', /1 spell point spent, \d+ left/.test(s.data.cardcasting.table.log[s.data.cardcasting.table.log.length - 1]), true);
  s.updateTracker(spT.id, { current: spT.max });
  s.tableSpend(null, 1);
  check('an empty pool cannot go negative', s.spellPointTracker().current, spT.max);
  s.updateTracker(spT.id, { current: 0 });
  // Casting rolls the card's dice by itself; Retrace casts from the discard for +1; Read the Cards buries for 1.
  s.setItem('cardcasting.cards', 6, 'dice', '{ceil(caster.level/2)}d6+{ceil(caster.level/2)}');
  s.tableMove('6#0', 'hand');
  s.tablePlay('6#0', 'cast');
  check('a cast rolls the card\'s dice on its own', /Fiend rolls 8d6\+8/.test(s.data.cardcasting.table.log.join('\n')), true);
  const spentAfterCast = s.spellPointTracker().current;
  s.tableRetrace('6#0');
  check('Retrace pays the cost plus one and leaves the card in the discard', [s.spellPointTracker().current - spentAfterCast, s.data.cardcasting.table.discard.includes('6#0')], [6, true]);
  check('and rolls again', s.data.cardcasting.table.log.filter((l) => /Fiend rolls/.test(l)).length, 2);
  const topCard = s.tablePeek(1)[0];
  const spentBeforeBury = s.spellPointTracker().current;
  s.tableBury(topCard);
  check('Read the Cards buries the top card for a spell point', [s.data.cardcasting.table.deck[s.data.cardcasting.table.deck.length - 1], s.spellPointTracker().current - spentBeforeBury], [topCard, 1]);
  // Named rolls: the first is the cast's, the others are picked, and a "(1 SP)" label spends.
  s.setItem('cardcasting.cards', 18, 'dice', '{ceil(caster.level/2)}d6; boost (1 SP): {caster.level}d6; milled: {ceil(caster.level/2)}d4');
  check('the Dice field lists named rolls', s.cardRolls(s.data.cardcasting.cards[18]).map((r) => `${r.label}:${r.sp}`), ['roll:0', 'boost (1 SP):1', 'milled:0']);
  s.tableStart();
  s.updateTracker(spT.id, { current: 0 });
  s.tableMove('18#0', 'deckTop');
  s.tableMove('18#0', 'discard');
  s.tableBoost('18#0', 'milled');
  check('a named roll can be made from the discard', [s.data.cardcasting.table.lastRoll.label, s.data.cardcasting.table.lastRoll.rolls.length], ['milled', 8]);
  s.tableBoost('18#0', 'boost (1 SP)');
  check('a boost spends its point and rolls the bigger dice', [s.spellPointTracker().current, s.data.cardcasting.table.lastRoll.rolls.length], [1, 15]);
  s.tableEnd();

  // A deck of one card, all Mana Point cards, straight to the table under Mana Pool.
  const m = new Character(load('nico'));
  m.rng = () => 0.5;
  m.data.cardcasting.cards = [{ name: 'Mana', effect: '', mana: 'R', color: '', qty: 20, cost: '', sphere: '', tags: '' }];
  m.set('cardcasting.mods.gradualRamp', false);
  m.tableStart();
  check('plain Mana Point cards drawn go straight to the table without Gradual Ramp', [m.data.cardcasting.table.mana.length, m.data.cardcasting.table.hand.length], [14, 0]);
  m.set('cardcasting.mods.tightHand', true);
  m.set('cardcasting.mods.gradualRamp', true);
  m.tableStart();
  check('Tight Hand stops the draw at 3', m.data.cardcasting.table.hand.length, 3);
  // Deckout: an empty deck stays empty.
  m.data.cardcasting.cards[0].qty = 2;
  m.tableStart();
  m.tableDraw(1);
  const dry = m.data.cardcasting.table.deck.length;
  check('a deck runs dry', dry, 0);
  m.tablePlay(m.data.cardcasting.table.hand[0], 'mana');
  m.tableMove(m.data.cardcasting.table.mana[0].id, 'discard');
  m.tableDraw(1);
  check('and Deckout keeps the discard out of it', [m.data.cardcasting.table.deck.length, /empty/.test(m.data.cardcasting.table.log[m.data.cardcasting.table.log.length - 1])], [0, true]);
  m.set('cardcasting.mods.deckout', false);
  m.tableDraw(1);
  check('without Deckout the discard shuffles back in as a free action', m.data.cardcasting.table.discard.length, 0);
}

console.log('extras & notes -- the ExtrasNotes worksheet becomes notes, approvals and extras');
{
  for (const id of IDS) {
    const c = new Character(load(id));
    check(`${id} keeps no raw ExtrasNotes grid`, (c.data.sheetTabs || []).map((t) => t.name).includes('ExtrasNotes'), false);
    check(`${id} has an extras block`, Array.isArray(c.data.extras?.approvals), true);
    check(`${id} keeps none of the template's hint lines as notes`,
      c.data.notes.some((n) => /not referenced anywhere|Go ham/.test(n.body)), false);
  }
  const angou = new Character(load('angou'));
  check('angou: two Range columns become two notes', angou.data.notes.map((n) => n.title), ['Range 1', 'Range 2']);
  check('angou: the links column is one note, a line each', angou.data.notes[0].body.split(/\n/).length, 8);
  const saburo = new Character(load('saburo'));
  check('saburo: the Approvals table becomes rows', saburo.data.extras.approvals.map((a) => a.name),
    ['Ronin custom archetype', 'Arcforge - Abnormal Interfacing feat', 'Ancestral Weapon', 'Collapse Manipulator - Dual Sphere Drawback']);
  check('saburo: with their links', saburo.data.extras.approvals[0].link, 'https://primordia.online/applications/6000120');
  check('saburo: the veils-to-consider table below is kept as extras, not lost', saburo.data.extras.sourceExtras.length > 0, true);
  const nar = new Character(load('narockro'));
  check('narockro: only hint text in the columns, so no notes; the claim tallies stay as extras', [nar.data.notes.length, nar.data.extras.sourceExtras.length > 0], [0, true]);
  // Round trip: a saved document does not re-import.
  saburo.listAdd('extras.approvals', { name: 'New thing', approvedBy: 'GM', link: '' });
  const back = new Character(JSON.parse(JSON.stringify(saburo.toJSON())));
  check('approvals round-trip and are not re-imported on top', back.data.extras.approvals.length, 5);
}

console.log('companions -- the three worksheets become blocks and the grids retire');
for (const id of IDS) {
  const c = new Character(load(id));
  const names = (c.data.sheetTabs || []).map((t) => t.name);
  for (const [tab, key] of [['Familiar', 'familiar'], ['Animal Companion', 'animalCompanion'], ['Eidolon', 'eidolon']]) {
    check(`${id} keeps no raw ${tab} grid`, names.includes(tab), false);
    check(`${id} has a ${key} block`, !!c.data[key]?.[0]?.calc, true);
  }
  // The conjured companion never had a worksheet; the block is simply there.
  check(`${id} has a conjured block too`, !!c.data.conjured?.[0]?.calc, true);
  // Nothing on any workbook's companion tabs was ever filled in, so none of
  // them counts as in use -- and the tabs stay off until asked for.
  check(`${id} starts with no companion in use`, [c.data.familiar[0].name, c.data.animalCompanion[0].masterClass, c.data.eidolon[0].masterClass, c.data.conjured[0].baseForm], ['', '', '', '']);
}

console.log('companions -- a familiar is its master, halved');
{
  const c = new Character(load('angou'));
  const f = c.data.familiar[0];
  // The worksheet's own cached numbers for Angou: HP 275, HD 20, BAB 20, Int 15,
  // saves 12, Acrobatics 20 from the master's ranks.
  check('half the master\'s hit points', f.calc.hpMax, Math.floor(c.hpMax / 2));
  check('the master\'s level and BAB', [f.calc.level, f.calc.hd, f.calc.bab], [20, 20, c.data.attack.bab]);
  check('Intelligence off the familiar table at 20th', f.calc.scores.int.total, 15);
  check('natural armour off the table at 20th', f.calc.tableNatural, 10);
  check('base saves are the master\'s, never below 2', f.calc.saves.fort.base, Math.max(2, c.data.saves.fortitude.base));
  const acro = f.skills.find((s) => s.name === 'Acrobatics');
  const masterAcro = c.data.skills.find((s) => s.name === 'Acrobatics');
  check('a skill uses the master\'s ranks when they are higher', acro.masterRanks, masterAcro.totalRanks);
  check('and the class-skill +3 once there is a rank', acro.total, masterAcro.totalRanks + 3 + f.calc.scores.dex.mod);
  // Tiny: +2 to AC and attack, -2 to CMD; attack ability is the better of Str and Dex.
  c.set('familiar.0.scores.dex.base', 16);
  check('a Tiny familiar with Dex 16 attacks with Dex', [c.data.familiar[0].calc.attackAbility, c.data.familiar[0].calc.totalAttack], ['Dex', c.data.attack.bab + 3 + 2]);
  check('AC counts Dex, size and the table\'s natural armour', c.data.familiar[0].calc.ac, 10 + 3 + 2 + 10);
  check('touch leaves the natural armour out', c.data.familiar[0].calc.touch, 10 + 3 + 2);
  check('CMD takes the size the other way', c.data.familiar[0].calc.cmd, 10 + c.data.attack.bab + 0 + 3 - 2);
  c.set('familiar.0.protector', true);
  check('a Protector at 11th has double', c.data.familiar[0].calc.hpMax, Math.floor(c.hpMax / 2) * 2);
  c.set('familiar.0.masterLevelPenalty', 3);
  check('the master-level penalty lowers the level and the table row', [c.data.familiar[0].calc.level, c.data.familiar[0].calc.scores.int.total], [17, 14]);
  c.set('familiar.0.scores.int.base', 20);
  check('a typed Intelligence pins it', c.data.familiar[0].calc.scores.int.total, 20);
}

console.log('companions -- a feat that kept its level in the note gets it back');
{
  // Every document saved before the Source column holds the importer's own
  // shape: the level, alone, in the note. It has to end up in the right box on
  // reopening, and a note anybody actually wrote has to survive untouched.
  const b = normalizeCompanion('animalCompanion', {
    feats: [
      { name: 'Weapon Focus (bite)', notes: 'Level 1' },
      { name: 'Toughness', notes: 'Level 5' },
      { name: 'Multiattack', notes: 'Bought with the 7th-level slot, see the log' },
      { name: 'Improved Natural Armor', source: 'Level 9', notes: 'Level 3' },
      { name: 'Endurance' },
    ],
    tricks: [{ name: 'Attack' }],
  });
  check('the level moves to Source', b.feats.map((f) => f.source),
    ['Level 1', 'Level 5', '', 'Level 9', '']);
  check('and is out of the note', b.feats.map((f) => f.notes),
    ['', '', 'Bought with the 7th-level slot, see the log', 'Level 3', '']);
  check('a row that already has a source keeps both', b.feats[3], {
    source: 'Level 9', name: 'Improved Natural Armor', notes: 'Level 3',
  });
  check('a trick gets the field too', b.tricks[0], { source: '', name: 'Attack', notes: '' });
  check('running it twice changes nothing more',
    normalizeCompanion('animalCompanion', b).feats, b.feats);
  // A familiar has feats and no tricks, and must not grow one.
  const fam = normalizeCompanion('familiar', { feats: [{ name: 'Alertness', notes: 'Level 1' }] });
  check('a familiar feat is migrated the same way', fam.feats[0].source, 'Level 1');
  check('and it has no tricks list to speak of', fam.tricks, undefined);
}

console.log('companions -- what the table grants, and where its rules text comes from');
{
  // The Special column is a list, and each entry is a rule with its own text.
  check('a cell naming two abilities is two of them',
    splitAbilities('Ability score increase, Multiattack'), ['Ability score increase', 'Multiattack']);
  check('one is one', splitAbilities('Evasion'), ['Evasion']);
  check('and an empty cell is none', splitAbilities('  '), []);
  check('a gain carries the names it is made of',
    new Character(load('angou')).data.animalCompanion?.[0]?.calc?.gains?.every?.((g) => Array.isArray(g.abilities)) ?? true, true);

  /*
   * The engine ships no rules text -- that prose is a publisher's. A pack
   * supplies it as a `feature` or a `note` block, which are the two kinds that
   * are a name and a paragraph, and nothing is ever copied onto a character.
   */
  const blocks = [
    { kind: 'note', name: 'Evasion', text: 'Takes no damage instead of half.', source: 'Test p.14', extName: 'Test Pack' },
    { kind: 'feature', name: 'Devotion', text: '+4 morale on Will saves against enchantment.', extName: 'Test Pack' },
    { kind: 'options', name: 'A menu', text: 'a menu is not rules text', options: [] },
    { kind: 'note', name: 'Blank', text: '   ' },
    { kind: 'note', name: '', text: 'nameless' },
  ];
  const named = namedTextFrom(blocks);
  check('only the kinds that are a name and a paragraph', named.map((n) => n.name), ['Evasion', 'Devotion']);
  check('with the pack that supplied it', named[0].pack, 'Test Pack');

  setCompanionAbilityText(named);
  check('an ability is found however the table capitalised it',
    companionAbilityText('EVASION')?.text, 'Takes no damage instead of half.');
  check('one no pack describes has none', companionAbilityText('Link'), null);
  check('and neither has nothing at all', companionAbilityText(''), null);
  // The key an ability's own note is filed under, which the panel writes into
  // `abilityNotes` -- so the two halves have to agree on it.
  check('the key is the name, folded', abilityTextKey('  Ability Score Increase '), 'ability score increase');

  // The packs arrive bundled first and local after, and somebody's own pack
  // overrides a bundled one -- so the last to describe an ability keeps it.
  // (This used to be first-in-wins, which let the bundled text win.)
  setCompanionAbilityText([
    { name: 'Evasion', text: 'bundled' }, { name: 'Evasion', text: 'mine' },
  ]);
  check('the player’s own pack, loaded after a bundled one, keeps it', companionAbilityText('Evasion').text, 'mine');
  setCompanionAbilityText([]);
  check('and no packs at all is simply no text', companionAbilityText('Evasion'), null);
}

console.log('companions -- a note the player writes about an ability is theirs and is kept');
{
  const b = normalizeCompanion('animalCompanion', {});
  check('a fresh block has the map', b.abilityNotes, {});
  const kept = normalizeCompanion('animalCompanion', { abilityNotes: { evasion: 'mine' } });
  check('and one already written survives normalising', kept.abilityNotes.evasion, 'mine');
  check('a broken one is replaced rather than trusted',
    normalizeCompanion('animalCompanion', { abilityNotes: 'not an object' }).abilityNotes, {});
  const c = new Character(load('angou'));
  c.set('familiar.0.abilityNotes.evasion', 'what it means at my table');
  check('it is set and read back like any other field',
    c.data.familiar[0].abilityNotes.evasion, 'what it means at my table');
}

console.log('companions -- an archetype replaces the table abilities its text names');
{
  // A catalogue pack keeps a familiar archetype as one page of text, the way
  // the books list it; a hand-made pack can write it as a block instead.
  const valetPage = [
    'A valet is a consummate personal servant.',
    'Valet Skills: A valet treats Craft, Perform, and Profession as class skills.',
    'Able Assistant (Ex): The master treats the valet as having Cooperative Crafting.',
    'This replaces alertness.',
    'Teammate (Ex): A valet has all the teamwork feats its master has.',
    'This replaces improved evasion.',
    'Deliver Touch Spells (Su): At 3rd level, a valet can move before and after delivering a harmless touch spell.',
    'This alters deliver touch spells.',
    'Deliver Aid (Ex): At 7th level, a valet can move before and after using aid another.',
    'This replaces speak with animals of its kind.',
  ].join('\n\n');
  const tables = { catalogues: { catalogues: [{ kind: 'archetype', entries: [
    { name: 'Valet (Familiar)', fields: [], text: valetPage, source: 'Test p. 1' },
    { name: 'Samurai Thing', fields: [['Class', 'Samurai']], text: 'Thing (Ex): This replaces challenge.' },
  ] }] } };
  const blocks = [{
    kind: 'archetype', name: 'Bodyguard', class: 'Animal Companion', extName: 'Test Pack',
    features: [
      { name: 'Tenacious Guardian', level: 3, text: 'It stays up. This replaces evasion.' },
      { name: 'Late Watch', level: 9, text: 'This replaces the 9th-level ability score increase.' },
    ],
  }, { kind: 'archetype', name: 'Ronin', class: 'Samurai', features: [{ name: 'Lone', text: 'This replaces order.' }] }];
  const found = companionArchetypesFrom(tables, blocks);
  check('a familiar page and a companion block are read; class archetypes are not',
    found.map((a) => [a.kind, a.name]), [['familiar', 'Valet'], ['animalCompanion', 'Bodyguard']]);
  const valet = found[0];
  check('each labelled paragraph is a feature, at the level its text names',
    valet.features.map((f) => [f.name, f.level]),
    [['Valet Skills', 1], ['Able Assistant', 1], ['Teammate', 1], ['Deliver Touch Spells', 3], ['Deliver Aid', 7]]);
  check('with what it replaces', valet.features[1].replaces, ['alertnes']);

  setCompanionArchetypes(found);
  check('found by name, however it is typed', companionArchetype('familiar', 'valet (familiar)')?.name, 'Valet');
  check('and only for its own kind', companionArchetype('animalCompanion', 'Valet'), null);
  check('the field suggests the pack’s names', companionArchetypeNames('familiar'), ['Valet']);

  const c = new Character(load('angou'));
  const plain = c.data.familiar[0].calc.gains.map((g) => g.abilities);
  c.set('familiar.0.archetypes', 'Valet');
  const k = c.data.familiar[0].calc;
  const at = (lv) => k.gains.find((g) => g.level === lv)?.abilities;
  check('a feature takes the place of the ability it replaces',
    at(1), ['Able Assistant', 'Teammate', 'share spells', 'empathic link', 'Valet Skills']);
  check('one with the same name is the archetype’s version', at(3), ['Deliver Touch Spells']);
  check('and one at a later level replaces that level’s ability', at(7), ['Deliver Aid']);
  check('the rest of the table stands', at(13), ['Scry on familiar']);
  check('the archetype is named on the companion', [k.archetypes, k.archetypesMissing], [['Valet'], []]);
  check('each new ability says where it came from',
    [k.abilityInfo['able assistant'].archetype, k.abilityInfo['able assistant'].replaces, k.abilityInfo['deliver touch spells'].changes],
    ['Valet', ['Alertness'], ['Deliver touch spells']]);
  check('and carries its text', k.abilityInfo['deliver aid'].text.startsWith('At 7th level'), true);

  c.set('familiar.0.masterLevelPenalty', 15);
  check('a feature waits for its level; what it replaces never comes',
    c.data.familiar[0].calc.gains.flatMap((g) => g.abilities).filter((n) => /deliver aid|speak with animals/i.test(n)), []);
  c.set('familiar.0.masterLevelPenalty', 0);

  c.set('familiar.0.archetypes', 'Valet, Homebrew Thing');
  check('a name no pack describes is reported, the rest still apply',
    [c.data.familiar[0].calc.archetypes, c.data.familiar[0].calc.archetypesMissing], [['Valet'], ['Homebrew Thing']]);
  check('two that touch different abilities do not clash', c.data.familiar[0].calc.archetypeClashes, []);

  setCompanionArchetypes([...found, { kind: 'familiar', name: 'Rival', features: [
    { name: 'Rival Sense', level: 1, text: '', replaces: ['alertnes'], alters: [] }] }]);
  c.set('familiar.0.archetypes', 'Valet, Rival');
  check('two that replace the same ability are said to clash',
    c.data.familiar[0].calc.archetypeClashes, [{ archetypes: ['Valet', 'Rival'], abilities: ['Alertness'] }]);
  setCompanionArchetypes(found);

  // By hand: a table ability renamed for an archetype no pack describes.
  c.set('familiar.0.archetypes', 'Homebrew Thing');
  c.set('familiar.0.replacedAbilities.empathic link', 'Kindred Sense');
  const h = c.data.familiar[0].calc;
  check('a table ability can be replaced by hand', h.gains[0].abilities, ['Alertness', 'improved evasion', 'share spells', 'Kindred Sense']);
  check('and remembers what it replaced', h.abilityInfo['kindred sense'], { was: 'empathic link', wasKey: 'empathic link' });
  c.set('familiar.0.replacedAbilities.empathic link', '');
  c.set('familiar.0.archetypes', '');
  check('clearing both puts the table back', c.data.familiar[0].calc.gains.map((g) => g.abilities), plain);

  // Removed and added by hand.
  c.set('familiar.0.removedAbilities.improved evasion', true);
  const r = c.data.familiar[0].calc;
  check('a table ability can be removed by hand', r.gains[0].abilities, ['Alertness', 'share spells', 'empathic link']);
  check('and is listed so it can be put back', r.abilitiesRemoved, [{ level: 1, name: 'improved evasion' }]);
  c.set('familiar.0.removedAbilities.improved evasion', false);
  check('unticking puts it back in its place', c.data.familiar[0].calc.gains[0].abilities, plain[0]);
  c.set('familiar.0.addedAbilities', [{ level: 3, name: 'Extra Sense' }, { level: 99, name: 'Far Off' }, { level: 1, name: ' ' }]);
  const ad = c.data.familiar[0].calc;
  check('an added ability goes at the end of its level',
    ad.gains.find((g) => g.level === 3).abilities, [...plain[1], 'Extra Sense']);
  check('one not reached yet, or with no name, is not there',
    ad.gains.flatMap((g) => g.abilities).some((n) => /far off/i.test(n) || !n.trim()), false);
  check('the sheet is given the rest of the rows apart',
    ad.abilitiesListed.some((r) => r.name === 'Extra Sense'), false);
  check('every saved row is read with its place, even one not reached or unnamed',
    addedAbilitiesOf(c.data.familiar[0]).map((a) => [a.index, a.level, a.name]),
    [[0, 3, 'Extra Sense'], [1, 99, 'Far Off'], [2, 1, '']]);
  check('a row read from a broken file keeps its place in the list',
    addedAbilitiesOf({ addedAbilities: [null, { name: 'B', level: 'x', notes: 5 }] }), [{ index: 1, level: 1, name: 'B', notes: '5' }]);
  c.set('familiar.0.addedAbilities', []);
  c.set('familiar.0.replacedAbilities.alertness', 'ALERTNESS');
  check('a name box holding the ability’s own name replaces nothing',
    [c.data.familiar[0].calc.gains[0].abilities[0], c.data.familiar[0].calc.abilityInfo.alertness], ['Alertness', undefined]);
  c.set('familiar.0.replacedAbilities.alertness', '');

  // A pack archetype's abilities can be replaced or removed by hand as well.
  c.set('familiar.0.archetypes', 'Valet');
  c.set('familiar.0.replacedAbilities.teammate', 'Second Pair of Hands');
  c.set('familiar.0.removedAbilities.valet skills', true);
  check('an archetype’s ability can be replaced or removed by hand',
    c.data.familiar[0].calc.gains[0].abilities, ['Able Assistant', 'Second Pair of Hands', 'share spells', 'empathic link']);
  c.set('familiar.0.replacedAbilities.teammate', '');
  c.set('familiar.0.removedAbilities.valet skills', false);
  c.set('familiar.0.archetypes', '');

  // Removing a replaced one shows it by the table's name; putting it back brings the replacement back.
  c.set('familiar.0.replacedAbilities.alertness', 'Sharp Eyes');
  c.set('familiar.0.removedAbilities.alertness', true);
  check('a replaced ability that is removed is listed by its table name',
    [c.data.familiar[0].calc.abilitiesRemoved, c.data.familiar[0].calc.gains[0].abilities.includes('Sharp Eyes')],
    [[{ level: 1, name: 'Alertness' }], false]);
  c.set('familiar.0.removedAbilities.alertness', false);
  check('putting it back brings back its replacement', c.data.familiar[0].calc.gains[0].abilities[0], 'Sharp Eyes');
  c.set('familiar.0.replacedAbilities.alertness', '');
  check('and clearing it puts the table back', c.data.familiar[0].calc.gains.map((g) => g.abilities), plain);
  check('the changes are kept on the companion only once used',
    ['replacedAbilities', 'removedAbilities', 'addedAbilities'].map((f) => f in normalizeCompanion('familiar', {})), [false, false, false]);
  const n = normalizeCompanion('familiar', { addedAbilities: [null, 1, [], { name: 'Kept', level: 2 }], removedAbilities: ['alertness'] });
  check('a saved list keeps only its rows; a broken map is dropped',
    [n.addedAbilities, 'removedAbilities' in n], [[{ name: 'Kept', level: 2 }], false]);

  // Protector named in the field is the tick.
  c.set('familiar.0.archetypes', 'Protector');
  check('a familiar named Protector has its master’s hit points from 11th', c.data.familiar[0].calc.hpMax, Math.floor(c.hpMax / 2) * 2);
  c.set('familiar.0.archetypes', '');

  // Animal companion: the archetype field is singular, and a swap can name one grant.
  c.set('animalCompanion.0.levelOverride', 12);
  c.set('animalCompanion.0.archetype', 'Bodyguard');
  const ac = c.data.animalCompanion[0].calc;
  const acAt = (lv) => ac.gains.find((g) => g.level === lv)?.abilities;
  check('the companion’s evasion is replaced', acAt(3), ['Tenacious Guardian']);
  check('only the 9th-level increase goes', [acAt(4), acAt(9)], [['Ability score increase'], ['Late Watch', 'Multiattack']]);

  // A sheet that carries the archetype (a published one) needs no pack for it.
  const doc = c.toJSON();
  doc.familiar[0].archetypes = 'Valet';
  doc.familiar[0].citedArchetypes = { valet: structuredClone(companionArchetype('familiar', 'Valet')) };
  setCompanionArchetypes([]);
  const reader = new Character(doc);
  check('a sheet carrying the archetype swaps without the pack',
    reader.data.familiar[0].calc.gains[0].abilities.slice(0, 2), ['Able Assistant', 'Teammate']);
  check('and nothing carried over to the next sheet', new Character(load('angou')).data.familiar[0].calc.archetypes, []);
  // A saved file that holds junk in these maps is read as nothing, never trusted.
  const junk = new Character(load('angou'));
  junk.data.familiar[0].replacedAbilities = 'not a map';
  junk.data.familiar[0].removedAbilities = { alertness: 'yes', __proto__: null };
  junk.data.familiar[0].addedAbilities = 'not a list';
  junk.data.familiar[0].citedArchetypes = { valet: { name: 'Valet', features: [{ name: '' }, null, { name: '__proto__', level: 1 }] } };
  junk.set('familiar.0.archetypes', 'Valet');
  check('a cited archetype with broken features adds only what has a name',
    junk.data.familiar[0].calc.gains[0].abilities.includes('__proto__'), true);
  check('and its info is an own entry, not a prototype', Object.getPrototypeOf(junk.data.familiar[0].calc.abilityInfo), Object.prototype);
  check('a removal only counts when it is ticked', junk.data.familiar[0].calc.gains[0].abilities.includes('Alertness'), true);
}

console.log('companions -- the animal companion follows its table by effective level');
{
  const c = new Character(load('angou'));
  c.set('animalCompanion.0.masterClass', 'Legendary Monk');
  const a = c.data.animalCompanion[0];
  check('level counts the class off the Planner', a.calc.level, c.classLevelCount('Legendary Monk'));
  c.set('animalCompanion.0.levelOverride', 9);
  const k = c.data.animalCompanion[0].calc;
  // The table at 9th: 8 HD, BAB +6, good +6 / poor +2, 8 ranks, 4 feats, +6 natural, +3 Str/Dex, 4 tricks.
  check('9th: HD, BAB, natural armour, Str/Dex bonus', [k.hd, k.bab, k.tableNatural, k.scores.str.lvlUp, k.scores.dex.lvlUp], [8, 6, 6, 3, 3]);
  check('9th: ranks, feats, bonus tricks', [k.ranksAllowed, k.featsAllowed, k.bonusTricks], [8, 4, 4]);
  check('good Fort and Ref, poor Will', [k.saves.fort.base, k.saves.ref.base, k.saves.will.base], [6, 6, 2]);
  check('hit points are 8 a die plus Con', k.hpMax, 8 * 8 + 0);
  c.set('animalCompanion.0.scores.con.base', 14);
  check('Con moves them by HD', c.data.animalCompanion[0].calc.hpMax, 8 * 8 + 2 * 8);
  c.setItem('animalCompanion.0.abilityIncreases', 0, 'ability', 'Con');
  check('the 4th-level +1 lands on the ability chosen', c.data.animalCompanion[0].calc.scores.con.total, 15);
  c.setItem('animalCompanion.0.abilityIncreases', 2, 'ability', 'Con');
  check('the 14th-level one waits', c.data.animalCompanion[0].calc.scores.con.total, 15);
  c.set('animalCompanion.0.levelOverride', 20);
  check('20th: 16 HD, BAB +12, +12 natural, +6 Str/Dex, and every increase in', [c.data.animalCompanion[0].calc.hd, c.data.animalCompanion[0].calc.bab, c.data.animalCompanion[0].calc.tableNatural, c.data.animalCompanion[0].calc.scores.str.lvlUp, c.data.animalCompanion[0].calc.scores.con.total], [16, 12, 12, 6, 16]);
  // Attacks: primary at full, secondary at -5, -2 with Multiattack.
  c.set('animalCompanion.0.levelOverride', 9);
  c.listAdd('animalCompanion.0.attacks', { type: 'Bite', damage: '1d8', crit: '20/×2', primary: null, bonus: 0, qualities: '' });
  c.listAdd('animalCompanion.0.attacks', { type: 'Hoof', damage: '1d4', crit: '20/×2', primary: null, bonus: 0, qualities: '' });
  const total = c.data.animalCompanion[0].calc.totalAttack;
  check('bite is primary, hoof secondary', c.data.animalCompanion[0].attacks.map((x) => x.toHit), [total, total - 5]);
  check('and the table names the damage type', c.data.animalCompanion[0].attacks.map((x) => x.damageType), ['B, P, and S', 'B']);
  c.listAdd('animalCompanion.0.feats', { name: 'Multiattack', notes: '' });
  check('Multiattack softens the secondary to -2', c.data.animalCompanion[0].attacks[1].toHit, total - 2);
  c.setItem('animalCompanion.0.attacks', 1, 'primary', 'primary');
  check('a role chosen by hand wins', c.data.animalCompanion[0].attacks[1].toHit, total);
  // Body type drives the item slots.
  c.set('animalCompanion.0.bodyType', 'Avian');
  check('an avian has ten slots and can grasp', [c.data.animalCompanion[0].calc.slots.length, c.data.animalCompanion[0].calc.canGrasp], [10, true]);
  // A Spheres companion levels by ranks instead.
  c.set('animalCompanion.0.levelOverride', null);
  c.set('animalCompanion.0.levelSource', 'handleAnimal');
  const ha = c.data.skills.find((s) => s.name === 'Handle Animal');
  check('Handle Animal ranks as the level', c.data.animalCompanion[0].calc.level, Math.min(20, ha?.totalRanks || 0));
}

console.log('companions -- the eidolon spends an evolution pool');
{
  const c = new Character(load('nico'));
  c.set('eidolon.0.levelOverride', 12);
  const k = c.data.eidolon[0].calc;
  // The table at 12th: 9 HD, BAB +9, +10 natural, +5 Str/Dex, 9 evolution points, 5 attacks, 5 feats.
  check('12th: HD, BAB, natural, Str/Dex, pool, attacks, feats', [k.hd, k.bab, k.tableNatural, k.scores.str.lvlUp, k.evoPool, k.maxAttacks, k.featsAllowed], [9, 9, 10, 5, 9, 5, 5]);
  check('skill ranks are HD × (6 + Int), the sheet\'s cell', k.ranksAllowed, 9 * 6);
  check('the increases at 5th and 10th are in, 15th is not', [c.data.eidolon[0].abilityIncreases.map((x) => x.level), k.level], [[5, 10, 15], 12]);
  c.listAdd('eidolon.0.evolutions', { name: 'Claws', cost: 1, type: '', notes: '' });
  c.listAdd('eidolon.0.evolutions', { name: 'Improved natural armor', cost: 2, type: '', notes: '' });
  check('evolutions spend the pool', [c.data.eidolon[0].calc.evoSpent, c.data.eidolon[0].calc.evoLeft], [3, 6]);
  c.set('eidolon.0.bonusEvoPoints', 2);
  check('bonus points widen it', c.data.eidolon[0].calc.evoPool, 11);
  c.set('eidolon.0.masterLevelPenalty', 1);
  check('a master-level penalty costs a level and a point', [c.data.eidolon[0].calc.level, c.data.eidolon[0].calc.evoPool], [11, 9 - 1 + 2]);
  c.set('eidolon.0.scores.str.evo', 8);
  check('an evolution bonus over the cap (2 + 2 per six levels) is flagged', [c.data.eidolon[0].calc.maxBonusPerStat, c.data.eidolon[0].calc.evoBonusOver], [4, ['Str']]);
}

console.log('companions -- readable from a formula, and only what was typed is saved');
{
  const c = new Character(load('angou'));
  c.set('eidolon.0.levelOverride', 20);
  const s = c.scope();
  check('familiar.hp and eidolon.hd read', [s.familiar.hp.total, s.eidolon.hd, s.eidolon.evoPool], [c.data.familiar[0].calc.hpMax, 15, 15]);
  check('and familiar.hp, a branch now, still reads as the total in a formula',
    evaluateAmount('familiar.hp', s).value, c.data.familiar[0].calc.hpMax);
  check('the names validate', c.scopeNames().includes('animalCompanion.str.mod'), true);
  c.set('familiar.0.notes', 'Bites for {= familiar.attack}');
  check('prose on the tab resolves', c.renderProse(c.data.familiar[0].notes).some((seg) => seg.kind !== 'text' && seg.value === c.data.familiar[0].calc.totalAttack), true);
  c.companionDamage('eidolon', 0, 30);
  check('damage comes off the current', c.data.eidolon[0].calc.hpCurrent, c.data.eidolon[0].calc.hpMax - 30);
  c.set('eidolon.0.hp.temp', 5);
  c.companionDamage('eidolon', 0, 3);
  check('temporary points go first', [c.data.eidolon[0].hp.temp, c.data.eidolon[0].calc.hpCurrent], [2, c.data.eidolon[0].calc.hpMax - 30]);
  c.companionRest('eidolon');
  check('a rest clears both', [c.data.eidolon[0].hp.damage, c.data.eidolon[0].hp.temp], [0, 0]);
  const saved = JSON.parse(JSON.stringify(c.toJSON()));
  check('no derived numbers are saved', [saved.familiar[0].calc, saved.eidolon[0].calc, saved.familiar[0].skills[0].total, saved.familiar[0].skills[0].masterRanks], [undefined, undefined, undefined, undefined]);
  const back = new Character(saved);
  check('and they come back on load', [back.data.eidolon[0].calc.hd, back.data.familiar[0].skills[0].total], [15, c.data.familiar[0].skills[0].total]);
  // A document saved before a field existed gets the default for it.
  const old = new Character({ ...saved, eidolon: { name: 'Old', levelOverride: 3 } });
  check('an older eidolon block fills in', [old.data.eidolon[0].name, old.data.eidolon[0].calc.hd, old.data.eidolon[0].skills.length > 0, old.data.eidolon[0].goodSaves.fort], ['Old', 3, true, true]);
}

console.log('a tracker can read itself: self.* in notes and zone bounds');
{
  const c = new Character(load('angou'));
  const t = c.addTracker({
    name: 'Burn',
    maxFormula: '3 + con.mod',
    note: 'Nonlethal {= self.current * level}, +{= self.current} to DCs, {= self.remaining} left ({= self.pct}% full)',
  });
  const con = c.data.abilities.con.mod;
  const level = c.data.identity.level;
  const max = 3 + con;
  check('max as before', t.max, max);

  const read = (tr) => c.renderProse(tr.note, c.trackerScope(tr))
    .map((seg) => (seg.kind === 'text' ? seg.text : seg.error ? `!${seg.error}` : String(seg.value))).join('');
  check('note reads an empty pool', read(t), `Nonlethal 0, +0 to DCs, ${max} left (0% full)`);

  c.stepTracker('burn', 4);
  const t4 = c.trackers.find((x) => x.id === 'burn');
  check('and follows the pool as it fills', read(t4),
    `Nonlethal ${4 * level}, +4 to DCs, ${max - 4} left (${(4 / max) * 100}% full)`);

  // The same numbers character-wide, under the tracker's id.
  const sc = c.scope().tracker.burn;
  check('tracker.<id>.current', sc.current, 4);
  check('tracker.<id>.remaining', sc.remaining, max - 4);
  check('tracker.<id>.spent', sc.spent, 4);
  check('tracker.<id>.pct', sc.pct, (4 / max) * 100);
  check('scope names list them', ['current', 'max', 'min', 'remaining', 'spent', 'pct']
    .every((k) => c.scopeNames().includes(`tracker.burn.${k}`)), true);
  check('self is not published character-wide', c.scopeNames().some((n) => n.startsWith('self.')), false);

  // A zone bound may name the tracker itself.
  c.updateTracker('burn', { style: { zones: [{ from: 'floor(self.max * 0.7)', to: 'self.max', color: '#e0635f', label: 'lethal' }] } });
  const z = c.trackers.find((x) => x.id === 'burn');
  check('zone bound reads self.max', [z.resolvedZones[0].fromValue, z.resolvedZones[0].toValue], [Math.floor(max * 0.7), max]);
  check('no error', z.error, null);
  check('zone label is empty below the band', c.renderProse('{= self.zone}', c.trackerScope(z))[0].value, '');
  c.updateTracker('burn', { current: max });
  const zf = c.trackers.find((x) => x.id === 'burn');
  check('and named once inside it', c.renderProse('{= self.zone}', c.trackerScope(zf))[0].value, 'lethal');

  // A min may mirror the max without repeating it.
  const meter = c.addTracker({ name: 'Swing', maxFormula: '2 + wis.mod', minFormula: '-self.max' });
  const half = 2 + c.data.abilities.wis.mod;
  check('min mirrors max', [meter.min, meter.max], [-half, half]);
  check('no error', meter.error, null);

  // self is local: an ordinary formula cannot reach it.
  const stray = c.addTracker({ name: 'Stray', maxFormula: 'self.max + 1' });
  check('self is unavailable to the max formula', /self\.max/.test(stray.error || ''), true);

  // Notes are audited like every other player formula.
  const audit = c.audit();
  const notes = audit.filter((a) => a.id.startsWith('burn:note'));
  check('every note token is audited', notes.length, 4);
  check('a note token resolves', notes[0].value, max * level);
  check('and knows what it reads', notes[0].reads.sort(), ['level', 'self.current']);
  check('a zone bound reading self is not flagged unknown',
    audit.find((a) => a.id === 'burn:zone1:to')?.status, 'ok');

  // A broken note token is reported rather than thrown.
  c.updateTracker('burn', { note: 'x {= self.nope + 1}' });
  const bad = c.audit().find((a) => a.id === 'burn:note1');
  check('bad note token flagged', bad.status, 'error');
  check('the tracker itself still works', c.trackers.find((x) => x.id === 'burn').error, null);

  // The note survives a round trip, on a sheet-seeded tracker too.
  c.updateTracker('mythic_power', { note: '{= self.remaining} surges left' });
  const c2 = new Character(JSON.parse(JSON.stringify(c.toJSON())));
  check('custom tracker note saved', c2.trackers.find((x) => x.id === 'burn').note, 'x {= self.nope + 1}');
  const mp2 = c2.trackers.find((x) => x.id === 'mythic_power');
  check('sheet tracker note saved as an override', mp2.note, '{= self.remaining} surges left');
  check('and reads correctly after reload', c2.renderProse(mp2.note, c2.trackerScope(mp2))[0].value, 23);
}

console.log('character colour');
{
  const c = new Character(load('angou'));
  check('none by default', c.data.identity.color ?? null, null);
  c.set('identity.color', '#6ea8fe');
  check('stored', c.data.identity.color, '#6ea8fe');
  const c2 = new Character(JSON.parse(JSON.stringify(c.toJSON())));
  check('survives a round trip', c2.data.identity.color, '#6ea8fe');
  check('and moves no derived number', c2.diffFromSource(), []);
}

/* A tab the converter hands over keeps only the rows that hold something, and
 * records what number each one had. For several tabs that number is the whole
 * meaning: a blank worksheet row is what separates one Template feature from
 * the next, and what ends a column of notes on ExtrasNotes. These check that
 * the number survives the trip into `sheetTabs`, because for a while it did
 * not -- three importers each kept a private copy of the converter's grid to
 * work around it, and a fourth would have had to do the same. */
console.log('sheet tabs keep their row numbers');
{
  const doc = blankDocument({ name: 'Row Numbers' });
  doc.extraTabs = {
    'Combat Training': {
      rows: [
        { r: 1, cells: ['Stance', 'Iron Tortoise'] },
        // Worksheet rows 2 to 4 are blank, so the converter dropped them.
        { r: 5, cells: ['Boost', 'Broken Blade'] },
      ],
    },
  };
  const c = new Character(doc);
  const kept = (c.data.sheetTabs || []).find((t) => t.name === 'Combat Training');
  check('the tab survives as a grid', kept?.rows?.length, 2);
  check('each row keeps its sheet position', kept?.rows?.map((x) => x.r), [1, 5]);
  check('so the blank rows come back', positionedRows(kept).length, 5);
  check('with the last row where the sheet had it', positionedRows(kept)[4]?.cells[1], 'Broken Blade');

  // Saving and reopening has to keep them, or the first reload reads a packed
  // grid the converter never produced.
  const again = new Character(JSON.parse(JSON.stringify(c.toJSON())));
  const back = (again.data.sheetTabs || []).find((t) => t.name === 'Combat Training');
  check('and a round trip keeps them', back?.rows?.map((x) => x.r), [1, 5]);
}

console.log('a row typed into the grid editor has no number of its own');
{
  // The grid editor adds rows carrying no `r`, and they sit beside rows that
  // have one. Neither may land on top of the other.
  const mixed = { rows: [{ r: 1, cells: ['a'] }, { cells: ['added'] }, { r: 2, cells: ['b'] }] };
  const placed = positionedRows(mixed).map((x) => x.cells[0] ?? null);
  check('every row is placed', placed.filter((x) => x !== null).length, 3);
  check('in the order they were given', placed, ['a', 'added', 'b']);
}

console.log('a blank worksheet row ends a column of notes');
{
  const doc = blankDocument({ name: 'Extras Gaps' });
  doc.extraTabs = {
    ExtrasNotes: {
      rows: [
        { r: 1, cells: ['Range 1'] },
        { r: 2, cells: ['first line'] },
        { r: 3, cells: ['second line'] },
        // Worksheet row 4 is blank, which is where the column ends.
        { r: 5, cells: ['a note about something else'] },
      ],
    },
  };
  const note = (new Character(doc).data.notes || []).find((n) => n.title === 'Range 1');
  check('the column stops at the gap', note?.body, 'first line\nsecond line');
}

console.log('spheres of guile -- two talent ladders, and DCs read off a skill');
{
  // The printed Skill Talents by Expertise Tier table, all sixty rows of it.
  // Two columns per tier, gained in addition to each other, and the two do
  // not keep step -- which is the whole reason this system needed a table of
  // its own rather than another rate in TALENT_RATES.
  const TIER_TABLE = {
    Virtuoso: [[1, 0], [2, 1], [3, 1], [3, 2], [4, 2], [5, 3], [6, 3], [6, 4], [7, 4], [8, 5],
      [9, 5], [9, 6], [10, 6], [11, 7], [12, 7], [12, 8], [13, 8], [14, 9], [15, 9], [15, 10]],
    Journeyman: [[0, 1], [1, 1], [1, 2], [2, 2], [2, 3], [3, 3], [3, 4], [4, 4], [4, 5], [5, 5],
      [5, 6], [6, 6], [6, 7], [7, 7], [7, 8], [8, 8], [8, 9], [9, 9], [9, 10], [10, 10]],
    Trained: [[0, 1], [0, 1], [0, 2], [1, 2], [1, 3], [1, 3], [1, 4], [2, 4], [2, 5], [2, 5],
      [2, 6], [3, 6], [3, 7], [3, 7], [3, 8], [4, 8], [4, 9], [4, 9], [4, 10], [5, 10]],
  };
  const wrong = [];
  for (const [tier, rows] of Object.entries(TIER_TABLE)) {
    rows.forEach(([any, utility], i) => {
      const got = expertiseTalents(tier, i + 1);
      if (got.any !== any || got.utility !== utility) wrong.push(`${tier} ${i + 1}`);
    });
  }
  check('every row of the expertise table', wrong, []);
  check('and no tier at all is no talents', expertiseTalents(null, 20), { any: 0, utility: 0 });

  // A live operative. Nothing imports a guile side -- no workbook ever had
  // the tab -- so it is conjured empty on load and grows from what is typed.
  const doc = blankDocument({ name: 'Operative', level: 9 });
  const m = new Character(doc);
  check('a blank sheet gets an empty guile side', !!m.data.training.guile, true);
  check('and it is not "in use" until something is typed', m.systemTabsInUse().guile, false);

  const g = m.data.training.guile;
  g.classes.push({ ...blankGuileClass('Envoy'), expertise: 'Virtuoso', classLevelsOverride: 9 });
  g.operativeMod = 'Cha';
  m.recompute();
  const cls = g.classes[0];
  check('a Virtuoso 9 has seven free talents and four utility ones',
    [cls.totalTalents, cls.totalUtility], [7, 4]);
  check('granted on their own rungs',
    [cls.levels.filter((l) => l.granted).map((l) => l.level),
      cls.levels.filter((l) => l.utilityGranted).map((l) => l.level)],
    [[1, 2, 3, 5, 6, 7, 9], [2, 4, 6, 8]]);
  check('the tab now counts as in use', m.systemTabsInUse().guile, true);

  // Spend them. A base pick is a talent spent like any other -- taking the
  // sphere is what the first one buys.
  const put = (level, sphere, talent, util = false) => {
    const lv = cls.levels[level - 1];
    if (util) Object.assign(lv, { utilitySphere: sphere, utilityTalent: talent });
    else Object.assign(lv, { sphere, talent });
  };
  put(1, 'Bluster', 'Bluster Sphere (Base)');
  put(2, 'Bluster', 'Piercing Wit');
  put(3, 'Bluster', 'Never Gets Old');
  put(2, 'Bluster', 'Fascinating Bluster', true);
  put(5, 'Study', 'Study Sphere (Base)');
  put(6, 'Study', 'Flawless Recall');
  m.recompute();
  check('both ladders feed the same tally', g.tally, { Bluster: 4, Study: 2 });
  check('and a row appears for each sphere', g.spheres.map((r) => r.sphere), ['Bluster', 'Study']);

  // The associated skill is a choice, so nothing pays out until it is made.
  const row = (name) => g.sphereRows.find((r) => r.sphere === name);
  check('no skill chosen is no ranks',
    [row('Bluster').ranksGranted, row('Bluster').skillIndex], [0, -1]);

  g.spheres.find((r) => r.sphere === 'Bluster').skill = 'Bluff';
  g.spheres.find((r) => r.sphere === 'Study').skill = 'Kn. (local)';
  m.recompute();
  const cha = m.data.abilities.cha.totalMod;
  check('5 ranks a talent, capped at Hit Dice',
    [row('Bluster').ranksGranted, row('Study').ranksGranted], [9, 9]);
  check('which land in the Skills tab where they were sent',
    [m.data.skills.find((s) => s.name === 'Bluff').sphereRanks,
      m.data.skills.find((s) => s.name === 'Kn. (local)').sphereRanks], [9, 9]);
  check('the DC is 10 + half the ranks + the operative modifier',
    row('Bluster').dc, 10 + 4 + cha);
  check('and the ranges come off the same ranks',
    [row('Bluster').close, row('Bluster').medium, row('Bluster').long], [45, 190, 760]);
  check('guileRanges agrees on its own', guileRanges(9), { close: 45, medium: 190, long: 760 });

  // Readable from a formula, per sphere -- there is no one number to read.
  const scope = m.scope();
  check('and readable from a formula', scope.sphere.bluster.dc, 10 + 4 + cha);
  check('with the operative under its own name',
    [scope.operative.mod, scope.operative.leverage], [cha, 4]);

  // Two spheres on one skill: the ranks do not stack, the overlap is worth a
  // competence bonus of half the character's level instead.
  g.spheres.find((r) => r.sphere === 'Study').skill = 'Bluff';
  m.recompute();
  const bluff = m.data.skills.find((s) => s.name === 'Bluff');
  check('sharing a skill pays it once', bluff.sphereRanks, 9);
  check('and the overlap pays half a level in competence instead', bluff.competence, 4);
  check('which the skill total actually carries', bluff.bonus, 9 + 4);
  check('one sphere is shown paying and the rest as sharing',
    g.sphereRows.map((r) => [r.paysRanks, r.duplicate, r.competence]),
    [[true, true, 4], [false, true, 0]]);
  check('and the skill they left is empty again',
    m.data.skills.find((s) => s.name === 'Kn. (local)').sphereRanks, 0);

  // A bonus talent handed over by a base sphere or a drawback is not a talent
  // spent, so it buys no ranks -- a counting rule with no counterpart on
  // either of the other two sides.
  g.spheres.find((r) => r.sphere === 'Study').skill = 'Kn. (local)';
  g.bonusTalents.push({ talent: 'Verbal Trap', sphere: 'Bluster', source: 'Alternate start', free: true });
  m.recompute();
  check('a free talent is known', g.tally.Bluster, 5);
  check('but not spent', g.tallySpent.Bluster, 4);
  check('so the ranks do not move', row('Bluster').ranksGranted, 9);
  g.bonusTalents[0].free = false;
  m.recompute();
  check('untick it and it counts', g.tallySpent.Bluster, 5);

  // Two talents on one row, and setTalentEntry has to be told which. It used
  // to write `row.talent` whatever it was called from, so typing a utility
  // talent landed in the free pick beside it and overwrote it.
  const slots = 'training.guile.classes.0.levels';
  m.setTalentEntry(slots, 1, 'Piercing Wit', { sphere: 'sphere', notes: 'notes' });
  m.setTalentEntry(slots, 1, 'Fascinating Bluster',
    { talent: 'utilityTalent', sphere: 'utilitySphere', notes: 'utilityNotes' });
  check('each slot keeps its own talent',
    [cls.levels[1].talent, cls.levels[1].utilityTalent],
    ['Piercing Wit', 'Fascinating Bluster']);
  check('and the write is reported under the column it landed in',
    m.setTalentEntry(slots, 3, 'Breath Control',
      { talent: 'utilityTalent', sphere: 'utilitySphere' })
      && [cls.levels[3].utilityTalent, cls.levels[3].talent],
    ['Breath Control', null]);
  // (What the *catalogue* fills in beside a talent has to land in the named
  // columns too; that half needs a sphere catalogue and is checked in
  // tests/extensions.test.mjs, where one is registered.)
  // Put the row back the way the checks below expect it.
  Object.assign(cls.levels[3], { talent: null, sphere: null, notes: null });
  Object.assign(cls.levels[3], { utilityTalent: null, utilitySphere: null, utilityNotes: null });
  Object.assign(cls.levels[1], { talent: 'Piercing Wit', sphere: 'Bluster' });
  Object.assign(cls.levels[1], { utilityTalent: 'Fascinating Bluster', utilitySphere: 'Bluster' });
  m.recompute();

  // The pools.
  check('leverage is 1 + a third of the Hit Dice', g.leverage.pool, 4);
  check('unlocked by every sphere but Vocation', g.leverage.spheres, ['Bluster', 'Study']);
  check('no plan talents is no plan pool', g.plans.pool, 0);
  g.planBonus = 2;
  g.utilityPlanBonus = 1;
  m.recompute();
  check('and 1 + the non-utility ones once there are',
    [g.plans.pool, g.plans.utilityPool], [3, 1]);

  // A saved sheet carries only what was typed, and comes back the same.
  const saved = m.toJSON();
  const sg = saved.training.guile;
  check('saves no tally, rows or pools',
    ['tally', 'tallySpent', 'sphereRows', 'plans', 'leverage', 'operativeAbilityMod']
      .filter((k) => k in sg), []);
  check('nor a class ladder it can recount',
    Object.keys(sg.classes[0]).filter((k) => k !== 'name' && k !== 'expertise'
      && k !== 'classLevelsOverride' && k !== 'levels'), []);
  check('nor a level slot flag', 'granted' in sg.classes[0].levels[0], false);
  check('nor a sphere row it derives', 'ranksGranted' in sg.spheres[0], false);
  check('but keeps every choice', [sg.classes[0].expertise, sg.operativeMod,
    sg.spheres.map((r) => r.skill)], ['Virtuoso', 'Cha', ['Bluff', 'Kn. (local)']]);

  const back = new Character(JSON.parse(JSON.stringify(saved)));
  check('a round trip keeps the ladder and the DCs',
    [back.data.training.guile.classes[0].totalTalents,
      back.data.training.guile.sphereRows.find((r) => r.sphere === 'Bluster').dc],
    [7, 10 + 4 + cha]);

  // A sphere pointed at a skill row that is not there reads as no ranks
  // rather than quietly picking a neighbour.
  back.data.training.guile.spheres.find((r) => r.sphere === 'Bluster').skill = 'Bluffing';
  back.recompute();
  const lost = back.data.training.guile.sphereRows.find((r) => r.sphere === 'Bluster');
  check('a skill the sheet has not got is marked, not guessed',
    [lost.skillIndex, lost.ranksGranted, lost.ranks], [-1, 0, 0]);
}

console.log('spheres of guile -- the associated skills the book prints');
{
  check('the six spheres divided into packages',
    GUILE_SPHERES.filter((s) => guilePackages(s).length),
    ['Artifice', 'Faction', 'Herbalism', 'Navigation', 'Performance', 'Survivalism']);
  check('Performance names one Perform skill per package',
    guilePackages('Performance').map((p) => guileSkillHint('Performance', p)),
    ['Perform (act or comedy)', 'Perform (dance)',
      'Perform (keyboard, percussion, string, or wind)', 'Perform (comedy, oratory, or sing)']);
  check('a sphere with no packages answers with its own skill',
    [guileSkillHint('Investigation'), guileSkillHint('Subterfuge'), guileSkillHint('Spellhacking')],
    ['Sense Motive', 'Disguise', 'Use Magic Device']);
  check('and Vocation, which has neither', guileSkillHint('Vocation'), '');
  check('leverage pools by Hit Dice',
    [1, 2, 3, 6, 9, 20].map(leveragePool), [1, 1, 2, 3, 4, 7]);
}

console.log('undo -- one step back from a row that should not have gone');
{
  const c = new Character(load(IDS[0]));
  const weapons = () => c.list('equipment.weapons');

  check('nothing to undo on a document nobody has touched', c.undoLabel, null);
  check('and undoing it changes nothing', c.undo(), null);

  c.listAdd('equipment.weapons', { name: 'Test Halberd', dice: '1d10' });
  c.listAdd('equipment.weapons', { name: 'Test Sling', dice: '1d4' });
  const before = weapons().length;
  const ac = c.data.defenses.ac;

  c.listRemove('equipment.weapons', before - 2);
  check('the row is gone', weapons().length, before - 1);
  check('and the offer names it', c.undoLabel, 'Removed Test Halberd');
  check('undo says what it put back', c.undo(), 'Removed Test Halberd');
  check('the row is back', weapons().length, before);
  check('in its own place', weapons()[before - 2].name, 'Test Halberd');
  check('the stack is spent', c.undoLabel, null);
  check('and the rest of the sheet is where it was', c.data.defenses.ac, ac);

  // Restored *into* the same object: panels and the element hold `model.data`
  // across a render, and swapping it would leave them on the old document.
  const data = c.data;
  c.listRemove('equipment.weapons', before - 1);
  c.undo();
  check('model.data keeps its identity', c.data === data, true);

  // Several steps, taken back newest first.
  c.listRemove('equipment.weapons', before - 1);
  c.listRemove('equipment.weapons', before - 2);
  check('two deep', weapons().length, before - 2);
  check('newest first', c.undo(), 'Removed Test Halberd');
  check('then the one before it', c.undo(), 'Removed Test Sling');
  check('both back', weapons().length, before);

  // Bounded: the oldest falls off rather than the stack growing without end.
  for (let i = 0; i < UNDO_DEPTH + 5; i += 1) {
    c.listAdd('equipment.weapons', { name: `Filler ${i}` });
    c.listRemove('equipment.weapons', weapons().length - 1);
  }
  check('never deeper than its limit', c.undoStack.length, UNDO_DEPTH);

  // A removal that cannot happen must not leave a step behind it, or Ctrl+Z
  // would appear to work and put the document back unchanged.
  c.clearUndo();
  c.listRemove('equipment.weapons', 999);
  check('an out-of-range remove marks nothing', c.undoLabel, null);
  check('a protected tracker refuses', c.removeTracker('mythic_power'), false);
  check('and marks nothing either', c.undoLabel, null);

  // A tracker lives outside `equipment`, and the entry is the whole document,
  // so where a thing lives is not something this has to know.
  c.addTracker({ name: 'Test Pool', max: 3 });
  const n = c.trackers.length;
  c.removeTracker(c.trackers[n - 1].id);
  check('the tracker is gone', c.trackers.length, n - 1);
  check('named on the way out', c.undoLabel, 'Removed Test Pool');
  c.undo();
  check('and comes back', c.trackers.length, n);
}

console.log('veilweaving sphere -- a tradition opens a class list without the class');
{
  const c = new Character(load(IDS[0]));
  const talents = () => {
    c.data.training = c.data.training || {};
    c.data.training.magic = c.data.training.magic || {};
    c.data.training.magic.bonusTalents = c.data.training.magic.bonusTalents || [];
    return c.data.training.magic.bonusTalents;
  };
  const say = (talent) => {
    const list = talents();
    list.push({ sphere: 'Veilweaving', talent });
    c.recompute();
    const got = c.data.akashic?.calc?.traditions ?? [];
    list.pop();
    c.recompute();
    return got;
  };

  check('the three the book prints', VEIL_TRADITIONS, ['Daevic', 'Guru', 'Vizier']);
  check('a sphere veilweaver with no tradition has none', say('Shape Additional Veil'), []);
  check("Daevic's Tradition opens the daevic list", say("Daevic's Tradition"), ['Daevic']);
  check("Guru's", say("Guru's Tradition"), ['Guru']);
  check("Vizier's", say("Vizier's Tradition"), ['Vizier']);

  // The cell is the player's own text and carries two kinds of bracket: the
  // talent's own `(tradition)` tag, and what they took it for.
  check('the tag written out', say("Guru's Tradition (tradition)"), ['Guru']);
  check('the tag and what it was taken for',
    say("Vizier's Tradition (tradition) (Wrath)"), ['Vizier']);
  check('what it was taken for alone', say("Daevic's Tradition (Wrath)"), ['Daevic']);
  check('the curly apostrophe a phone types', say('Vizier’s Tradition'), ['Vizier']);
  check('however it was capitalised', say("vizier's TRADITION"), ['Vizier']);

  // Anchored to the whole name, so a talent that mentions a tradition is not
  // one. The first of these is what a substring match gets wrong.
  check('a note pointing at one is not one',
    say("Shape Additional Veil (see Daevic's Tradition)"), []);
  check('and neither is a veil named after a class',
    say('Shape Additional Veil (Vizier of the Ninth Gate)'), []);

  // A talent of the same name under another sphere is a different talent.
  {
    const list = talents();
    list.push({ sphere: 'Mind', talent: "Guru's Tradition" });
    c.recompute();
    check('and only the Veilweaving sphere grants one', c.data.akashic.calc.traditions, []);
    list.pop();
    c.recompute();
  }

  // Derived, so it must not reach a saved document -- see AKASHIC_DERIVED.
  talents().push({ sphere: 'Veilweaving', talent: "Guru's Tradition" });
  c.recompute();
  check('it narrows while it is live', c.data.akashic.calc.traditions, ['Guru']);
  check('and is stripped on the way out', 'calc' in (c.toJSON().akashic || {}), false);
  talents().pop();
  c.recompute();
}

console.log('veilweaving sphere -- the tag, so a pack can add a fourth tradition');
{
  // The three are printed, but the sphere tags them the way it tags its
  // `(essence)` and `(bind)` talents -- so what is read is the tag, and a pack
  // carrying a tradition the book never printed needs no code to work.
  setSphereCatalogue({
    spheres: [{
      name: 'Veilweaving',
      kind: 'magic',
      talents: [
        {
          name: 'Akashic Heritage',
          tags: ['tradition'],
          text: 'You gain knowledge of every veil on the nexus veil list.',
        },
        {
          name: "Zodiac's Tradition",
          tags: ['tradition'],
          text: 'You gain knowledge of every veil on the zodiac veil list.',
        },
        { name: 'Shape Additional Veil', tags: [], text: 'You may shape an additional veil.' },
      ],
    }],
  });
  const c = new Character(load(IDS[0]));
  const talents = () => {
    c.data.training = c.data.training || {};
    c.data.training.magic = c.data.training.magic || {};
    c.data.training.magic.bonusTalents = c.data.training.magic.bonusTalents || [];
    return c.data.training.magic.bonusTalents;
  };
  const say = (talent) => {
    const list = talents();
    list.push({ sphere: 'Veilweaving', talent });
    c.recompute();
    const got = c.data.akashic?.calc?.traditions ?? [];
    list.pop();
    c.recompute();
    return got;
  };

  check('a pack tradition named for its class', say("Zodiac's Tradition"), ['Zodiac']);
  // Named something else entirely: the tag says it is one, and its own rules
  // text -- the sentence the book uses -- says which list it opens.
  check('and one that is not', say('Akashic Heritage'), ['Nexus']);
  check('an untagged talent from the same pack is still not one',
    say('Shape Additional Veil'), []);

  setSphereCatalogue({ spheres: [] });
}

console.log('row labels -- what a toast calls the thing that just went');
{
  check('a name', rowLabel({ name: 'Cloak of Resistance' }), 'Cloak of Resistance');
  check('a label, where there is no name', rowLabel({ label: 'Second wind' }), 'Second wind');
  check('the first field with anything in it',
    rowLabel({ name: '', title: 'Untitled', text: 'body' }), 'Untitled');
  check('whitespace is not a name', rowLabel({ name: '   ' }, 'row'), 'row');
  check('a bare string is its own label', rowLabel('Wild Talent'), 'Wild Talent');
  check('nothing at all falls back', rowLabel({}, 'weapon'), 'weapon');
  check('and so does nothing', rowLabel(null, 'weapon'), 'weapon');
  check('a long one is cut to fit a sentence', rowLabel({ name: 'x'.repeat(80) }).length, 40);
}

console.log('a question in prose -- the fifth inline form');
{
  const { tokenize, plainTokens, renderTokens, collectUses } = await import('../app/js/inline.js');
  const one = (text) => tokenize(text)[0];

  const list = one('{?Deathgrip | Spend nothing, 0 | 1 HP, 2 | 1 + invested, 2 * (1 + 3)}');
  check('a list of answers', [list.kind, list.label, list.free], ['query', 'Deathgrip', false]);
  check('each answer is a label and an expression',
    list.options.map((o) => [o.label, o.expr]),
    [['Spend nothing', '0'], ['1 HP', '2'], ['1 + invested', '2 * (1 + 3)']]);
  check('the first answer is the one the sheet reads', list.expr, '0');

  // Roll20 offers both shapes, and so does this: the difference is the comma.
  const free = one('{?Extra damage | 0}');
  check('no comma and one answer is a free number', [free.free, free.expr], [true, '0']);
  check('nothing after the label still opens on something',
    [one('{?Bonus}').free, one('{?Bonus}').expr], [true, '0']);
  const bare = one('{?Attack die | 0 | 2 | 4}');
  check('several answers with no commas are their own labels',
    [bare.free, bare.options.map((o) => o.label)], [false, ['0', '2', '4']]);

  check('the four older forms are untouched',
    ['{= 1 + 2}', '{name = 4}', '{skill.bluff += 4}', '{name}'].map((t) => one(t).kind),
    ['value', 'define', 'push', 'ref']);
  check('a question reads as its first answer',
    plainTokens(renderTokens('deals {?Blood | none, 0 | 1 HP, 2} extra', {}, {})),
    'deals 0 extra');
  // Every answer is checked, not just the one that is usually taken -- the
  // unpicked answer is exactly the one whose broken name would go unnoticed.
  check('every answer is watched for a missing name',
    collectUses([{ path: 'p', text: '{?Q | a, str.mod | b, con.mod}' }]).map((u) => u.name),
    ['str.mod', 'con.mod']);
}

console.log('a question on a weapon -- the sheet takes the first answer');
{
  const doc = blankDocument({ name: 'Gauntlet', level: 11 });
  delete doc.statsBuild;
  doc.abilities.str = { ...doc.abilities.str, score: 18, tempScore: 18 };
  doc.attack.bab = 11;
  const gauntlet = {
    name: 'Deathgrip Gauntlets', attackType: 'Melee', dice: '1d3', damageAbility: 'Str',
    abilityMult: 1, miscDamage: 0, miscAttack: 0, enhancement: 1, critRange: 20, critMult: 'x2',
    damageType: 'B', groups: [], size: '', range: '', handedness: '', familiarity: '',
    ammunition: '', weight: 2, price: 0, attackOffset: 0,
    special: '[[{?Deathgrip | Spend nothing, 0 | 1 HP, 2 | 1 + invested, 2 * (1 + 3)} Mult]]',
  };
  doc.equipment.weapons.push({ ...gauntlet });
  const w = new Character(doc).data.equipment.weapons[0];
  // 1d3 + Str 4 + enhancement 1, and nothing from the question: its first
  // answer is 0, which is the ability not being used.
  check('the printed total is still a number', w.calc.totalDmgStr, '1d3+5');
  check('and nothing is broken about it', w.calc.errors, []);
  check('the question rides in the pool the multiplier takes',
    w.calc.tokMultDmg.queries.map((q) => q.label), ['Deathgrip']);
  check('with every answer worked out',
    w.calc.tokMultDmg.queries[0].answers.map((a) => a.text), ['0', '2', '8']);

  // The keywords are read after the answers are spliced in, so a label that
  // happens to say "multiply" is prose and not the Mult keyword.
  const proseKeyword = { ...gauntlet, special: '[[{?Multiply your blood | none, 0 | some, 4}]]' };
  const w2 = new Character({ ...doc, equipment: { ...doc.equipment, weapons: [proseKeyword] } })
    .data.equipment.weapons[0];
  check('a label is not a keyword',
    [w2.calc.tokMultDmg.queries.length, w2.calc.tokDmg.queries.length], [0, 1]);

  // A question survives to the roll by keeping the whole expression it sits
  // in, and only the two token properties are carried that way. The plain
  // columns are read as one number each, so they refuse it out loud rather
  // than splicing the first answer and losing the rest.
  const refused = /can only be asked in a/;
  const only = (w) => new Character({ ...doc, equipment: { ...doc.equipment, weapons: [w] } })
    .data.equipment.weapons[0];
  const q = '{?Size | small, 1 | large, 2}';
  check('a question in the Dice field is refused out loud',
    refused.test(only({ ...gauntlet, dice: q, special: '' }).diceError || ''), true);
  check('and in Misc dmg',
    refused.test(only({ ...gauntlet, miscDamage: q, special: '' }).miscDamageError || ''), true);
  check('and in Bonus crit damage',
    refused.test(only({ ...gauntlet, bonusCritDamage: q, special: '' })
      .calc.errors.concat(only({ ...gauntlet, bonusCritDamage: q, special: '' }).bonusCritError || '')
      .join(' ') || ''), true);

  // The arithmetic *around* a question has to survive with it. This was wrong
  // once: the sheet doubled its own total and handed the table an undoubled
  // question, which is the one outcome worse than not supporting it.
  const doubled = only({ ...gauntlet, special: '[[{?Blood|}*2 Mult]]' });
  check('a question keeps the expression it was written in',
    doubled.calc.tokMultDmg.terms.length, 1);
  check('and the sheet still reads its first answer', doubled.calc.totalDmgStr, '1d3+5');
  check('the pool remembers what the term already stands for',
    doubled.calc.tokMultDmg.termFlat, 0);
}

/*
 * The Other column takes a formula. A number is recovered on load as the
 * saved total less the visible parts, as it always was; a rule cannot be, so
 * its text rides on the document and is worked out again each pass.
 */
console.log('\nthe Other column -- a number, or a rule the sheet keeps as one');
{
  const control = (level) => {
    const k = new Character(blankDocument({ name: 'Control' }));
    k.set('identity.level', level);
    return k;
  };
  const c = new Character(blankDocument({ name: 'Offset' }));
  c.set('identity.level', 8);
  const will = (m = c) => m.data.saves.will.total;
  check('nothing in Other to begin with',
    [c.offsetSource('saves.will.total'), c.offsetOf('saves.will.total')], [0, 0]);

  c.setOffset('saves.will.total', 'floor(level / 4)');
  check('a formula in Other is worked out', [c.offsetOf('saves.will.total'), will()], [2, will(control(8)) + 2]);
  check('and kept as the text it was typed', c.offsetSource('saves.will.total'), 'floor(level / 4)');
  check('on the document, under the stat it belongs to',
    c.data.otherFormulas, { 'saves.will.total': 'floor(level / 4)' });
  c.set('identity.level', 12);
  check('it follows the level', [c.offsetOf('saves.will.total'), will()], [3, will(control(12)) + 3]);
  const row = c.audit().find((r) => r.id === 'other-saves.will.total');
  check('and the audit lists it', [row?.name, row?.status, row?.value, row?.formula],
    ['Will: Other', 'ok', 3, 'floor(level / 4)']);

  // Round trip: the rule survives a save, and is not counted twice on the
  // way back in -- the saved total already holds it, and the offset is the
  // rule rather than a measurement of that total.
  const again = new Character(JSON.parse(JSON.stringify(c.toJSON())));
  check('reopened, it is still a rule', again.offsetSource('saves.will.total'), 'floor(level / 4)');
  check('and the total is what it was, not that plus the rule again',
    [will(again), again.offsetOf('saves.will.total')], [will(), 3]);
  check('so nothing reads as drifted', again.diffFromSource(), []);
  // A document whose level moved between the save and the load: the rule is
  // read against the level it finds, not the number it came to before.
  const doc = JSON.parse(JSON.stringify(c.toJSON()));
  doc.identity.level = 16;
  const later = new Character(doc);
  check('and a rule reopened at a new level is read at that level',
    [later.offsetOf('saves.will.total'), will(later)], [4, will(control(16)) + 4]);

  // A rule that cannot be read is worth nothing and says so.
  c.setOffset('saves.will.total', 'level +');
  check('a broken rule adds nothing and carries its error',
    [c.offsetOf('saves.will.total'), will(), typeof c.offsetError('saves.will.total')],
    [0, will(control(12)), 'string']);
  check('and the audit flags it', c.audit().find((r) => r.id === 'other-saves.will.total')?.status, 'error');

  // Back to a number, typed as a field types it -- text -- and the document
  // has nothing extra to say.
  c.setOffset('saves.will.total', '4');
  check('a number typed into the field is a number',
    [c.offsetSource('saves.will.total'), will(), c.data.otherFormulas], [4, will(control(12)) + 4, undefined]);
  check('and nothing is left in the audit', c.audit().some((r) => r.id.startsWith('other-')), false);
  c.setOffset('saves.will.total', '');
  check('cleared is zero', [c.offsetSource('saves.will.total'), will()], [0, will(control(12))]);

  // Hit points carry the same field, on a different footing (not a DERIVED
  // stat), and take the same rule.
  const hp = (m = c) => m.data.hp.total;
  const hpBase = (m = c) => Number(m.data.hp.base) || 0;
  // A blank sheet's hit points are all Other: nothing in the class table
  // reaches them, so the template's figure is the offset. A rule written
  // there replaces that figure, as a number typed there would.
  check('a blank sheet keeps its hit points in Other', hp(), hpBase() + c.offsetOf('hp.total'));
  c.setOffset('hp.total', 'level * 2');
  check('hit points take a rule in Other too', [c.offsetOf('hp.total'), hp()], [24, hpBase() + 24]);
  const hpAgain = new Character(JSON.parse(JSON.stringify(c.toJSON())));
  check('and keep it across a save without doubling',
    [hpAgain.offsetSource('hp.total'), hp(hpAgain), hpAgain.diffFromSource()], ['level * 2', hp(), []]);
  check('named for the reader', c.audit().find((r) => r.id === 'other-hp.total')?.name, 'Hit points: Other');
}

/*
 * The sphere tables' bonus columns -- CL+ and DC+ on the magic side, BAB+
 * and DC+ on the martial, Rank+ and DC+ on the guile -- take a rule as well
 * as a number, the way the speed bonus does.
 */
console.log('\nthe sphere tables -- a bonus column that takes a rule');
{
  const c = new Character(blankDocument({ name: 'Spheres' }));
  c.set('identity.level', 8);
// A casting class with levels: a caster-level bonus waits until casting is unlocked.
  c.listAdd('training.magic.classes', { name: 'Incanter', type: 'High', classLevelsOverride: 8, levels: [] });
  c.listAdd('training.magic.sphereBonuses', { sphere: 'Dark', clBonus: 0, dcBonus: 0 });
  c.listAdd('training.combat.sphereBonuses', { sphere: 'Athletics', rankBonus: 0, dcBonus: 0 });
  c.addGuileSphere('Study');
  const magic = () => c.data.training.magic.sphereRows.find((r) => r.sphere === 'Dark');
  const combat = () => c.data.training.combat.sphereRows.find((r) => r.sphere === 'Athletics');
  const guile = () => c.data.training.guile.sphereRows.find((r) => r.sphere === 'Study');
  const globalCL = () => c.data.training.magic.globalCL;
  const globalDC = () => c.data.training.magic.globalDC;
  const pracDC = () => c.data.training.combat.practitionerDC;

  // Magic: CL+ and DC+.
  c.setItem('training.magic.sphereBonuses', 0, 'clBonus', 'floor(level / 4)');
  check('a CL+ written as a rule', [magic().clBonusNum, magic().cl, magic().dc],
    [2, globalCL() + 2, globalDC() + 1]);
  c.setItem('training.magic.sphereBonuses', 0, 'dcBonus', 'level / 2');
  check('and a DC+', [magic().dcBonusNum, magic().dc], [4, globalDC() + 1 + 4]);
  c.set('identity.level', 12);
  check('both follow the level', [magic().clBonusNum, magic().dcBonusNum], [3, 6]);
  check('the rule is what is stored', c.data.training.magic.sphereBonuses[0].clBonus, 'floor(level / 4)');

  // Martial: BAB+ (stored as rankBonus) and DC+.
  const bab = Number(c.data.attack.bab) || 0;
  c.setItem('training.combat.sphereBonuses', 0, 'rankBonus', 'level / 3');
  c.setItem('training.combat.sphereBonuses', 0, 'dcBonus', 'floor(level / 6)');
  check('a BAB+ and DC+ written as rules',
    [combat().rankBonusNum, combat().attack, combat().dcBonusNum, combat().dc],
    [4, Math.min(bab + 4, 12), 2, pracDC() + 2]);

  // Guile: Rank+ resolves before the skills (it feeds them); DC+ after.
  c.setItem('training.guile.spheres', 0, 'skill', 'Perception');
  const dcBefore = guile().dc;
  c.setItem('training.guile.spheres', 0, 'rankBonus', 'level / 4');
  c.setItem('training.guile.spheres', 0, 'dcBonus', 'level / 6');
  check('a Rank+ and DC+ written as rules',
    [guile().rankBonusNum, guile().dcBonusNum, guile().dc], [3, 2, dcBefore + 2]);

  // The audit lists every one of them.
  const audit = c.audit();
  check('the audit lists them', ['sphere-magic-dark-clBonus', 'sphere-magic-dark-dcBonus',
    'sphere-combat-athletics-rankBonus', 'sphere-combat-athletics-dcBonus', 'sphere-guile-0-rankBonus',
    'sphere-guile-0-dcBonus'].map((id) => audit.find((r) => r.id === id)?.status), Array(6).fill('ok'));
  check('by the column they sit in',
    [audit.find((r) => r.id === 'sphere-magic-dark-clBonus')?.name,
      audit.find((r) => r.id === 'sphere-combat-athletics-rankBonus')?.name,
      audit.find((r) => r.id === 'sphere-guile-0-rankBonus')?.name],
    ['Dark CL+', 'Athletics BAB+', 'Study Rank+']);

  // A rule that cannot be read adds nothing and says so.
  c.setItem('training.magic.sphereBonuses', 0, 'clBonus', 'nope');
  check('a broken rule is worth nothing and carries its error',
    [magic().clBonusNum, magic().cl, typeof magic().clBonusError], [0, globalCL(), 'string']);
  check('and the audit flags it', c.audit().find((r) => r.id === 'sphere-magic-dark-clBonus')?.status, 'error');
  c.setItem('training.magic.sphereBonuses', 0, 'clBonus', 1);
  check('a number is still a number', [magic().clBonusNum, magic().clBonusError, magic().cl], [1, null, globalCL() + 1]);

  // Saved and reopened: the rules survive, and the guile side saves only
  // what was typed.
  const doc = JSON.parse(JSON.stringify(c.toJSON()));
  check('the guile row saves the rule and not its working',
    doc.training.guile.spheres[0], {
      sphere: 'Study', package: '', skill: 'Perception', rankBonus: 'level / 4', dcBonus: 'level / 6',
    });
  const again = new Character(doc);
  const g2 = again.data.training.guile.sphereRows.find((r) => r.sphere === 'Study');
  check('and reopened, every rule still reads',
    [again.data.training.magic.sphereRows.find((r) => r.sphere === 'Dark').dcBonusNum,
      again.data.training.combat.sphereRows.find((r) => r.sphere === 'Athletics').rankBonusNum,
      g2.rankBonusNum, g2.dcBonusNum],
    [6, 4, 3, 2]);
  check('with nothing drifted', again.diffFromSource(), []);
}

/*
 * The same numbers are destinations: a rule written in prose can send a
 * bonus to a sphere's caster level, attack bonus, ranks or DC, and it lands
 * beside the typed bonus in the same column.
 */
console.log('\nthe sphere tables -- a place to send a bonus');
{
  const c = new Character(blankDocument({ name: 'Spheres' }));
  c.set('identity.level', 8);
// A casting class with levels: a caster-level bonus waits until casting is unlocked.
  c.listAdd('training.magic.classes', { name: 'Incanter', type: 'High', classLevelsOverride: 8, levels: [] });
  c.listAdd('training.magic.sphereBonuses', { sphere: 'Sphere', clBonus: 0, dcBonus: 0, sheetValue: 'Sphere CL / DC' });
  c.listAdd('training.magic.sphereBonuses', { sphere: 'Dark', clBonus: 1, dcBonus: 0 });
  c.listAdd('training.combat.sphereBonuses', { sphere: 'Athletics', rankBonus: 0, dcBonus: 0 });
  c.addGuileSphere('Study');
  c.setItem('training.guile.spheres', 0, 'skill', 'Perception');
  const magic = () => c.data.training.magic.sphereRows.find((r) => r.sphere === 'Dark');
  const combat = () => c.data.training.combat.sphereRows.find((r) => r.sphere === 'Athletics');
  const guile = () => c.data.training.guile.sphereRows.find((r) => r.sphere === 'Study');

  // Readable first: the numbers publish under the sphere's slugged name.
  check('a magic sphere publishes its caster level and DC',
    [c.scope().sphere.dark.cl, c.scope().sphere.dark.dc, c.scope().sphere.dark.talents],
    [magic().cl, magic().dc, 0]);
  check('a combat sphere its attack bonus and DC',
    [c.scope().sphere.athletics.bab, c.scope().sphere.athletics.dc], [combat().attack, combat().dc]);
  check('the skill spheres are still there beside them', c.scope().sphere.study.dc, guile().dc);
  check('and the workbook\'s header row publishes nothing', c.scope().sphere.sphere, undefined);
  check('the names validate', ['sphere.dark.cl', 'sphere.athletics.bab', 'sphere.study.ranks']
    .filter((n) => !new NameIndex(c.scopeNames()).has(n)), []);

  // Destinations: every sphere on the tables, which is the whole catalogue,
  // and never the workbook's header row.
  const names = c.forwardTargets().list.filter((t) => t.name.startsWith('sphere.')).map((t) => t.name);
  check('every column is a destination',
    ['sphere.dark.cl', 'sphere.dark.dc', 'sphere.athletics.bab', 'sphere.athletics.dc',
      'sphere.study.ranks', 'sphere.study.dc', 'sphere.alteration.cl', 'sphere.alchemy.bab']
      .filter((n) => !names.includes(n)), []);
  check('and the header row is not', names.some((n) => n.startsWith('sphere.sphere.')), false);
  check('labelled by the sphere', c.forwardTargets().list.find((t) => t.name === 'sphere.dark.cl')?.label,
    'Dark: caster level');

  const before = {
    cl: magic().cl, mdc: magic().dc, attack: combat().attack, cdc: combat().dc, gdc: guile().dc,
  };
  const note = (text) => {
    const at = c.data.notes.length;
    c.listAdd('notes', { title: 'Test', body: text });
    return () => c.listRemove('notes', at);
  };

  // Magic: a CL bonus is worth half of itself to the DC, as a typed one is.
  let drop = note('Dark focus {sphere.dark.cl += 2} and {sphere.dark.dc += 1}.');
  check('a forwarded CL lands beside the typed one', [magic().clForwarded, magic().clBonusNum, magic().cl],
    [2, 1, before.cl + 2]);
  check('and carries half of itself into the DC, with the DC bonus on top',
    [magic().dcForwarded, magic().dc], [1, before.mdc + 1 + 1]);
  check('the column still says what was typed in it', c.data.training.magic.sphereBonuses[1].clBonus, 1);
  check('and the badge knows where it came from, by the note\'s title',
    c.forwardedInto('sphere.dark.cl')?.from?.[0]?.where, 'Test, on Lore');
  drop();
  check('gone when the note goes', [magic().cl, magic().dc], [before.cl, before.mdc]);

  // Combat.
  drop = note('Athletic focus {sphere.athletics.bab += 3} and {sphere.athletics.dc += 2}.');
  check('a combat sphere takes an attack bonus and a DC bonus',
    [combat().babForwarded, combat().attack, combat().dcForwarded, combat().dc],
    [3, before.attack + 3, 2, before.cdc + 2]);
  drop();

  // Guile: the DC lands after the skills; the ranks land before them and
  // so cost a second pass, which the sheet takes.
  drop = note('Studious {sphere.study.dc += 2}.');
  check('a skill sphere takes a DC bonus', [guile().dcForwarded, guile().dc], [2, before.gdc + 2]);
  drop();
  drop = note('Studious {sphere.study.ranks += 4}.');
  check('a rank bonus is early, and read on the second pass', guile().ranksForwarded, 4);
  // With no talents in the sphere the ranks are owed nothing, so the bonus
  // is held rather than paid -- the same line the typed Rank+ draws.
  check('and is held until the sphere has a talent to pay on', guile().ranksGranted, 0);
  drop();

  // Saved and reopened with a bonus in play: forwarded, not absorbed.
  drop = note('Dark focus {sphere.dark.cl += 2}.');
  const again = new Character(JSON.parse(JSON.stringify(c.toJSON())));
  const dark = again.data.training.magic.sphereRows.find((r) => r.sphere === 'Dark');
  check('reopened, the bonus is still forwarded rather than absorbed',
    [dark.clForwarded, dark.cl, dark.clBonus], [2, before.cl + 2, 1]);
  check('and the saved row carries nothing of the working',
    Object.keys(JSON.parse(JSON.stringify(again.toJSON())).training.guile.spheres[0]).sort(),
    ['dcBonus', 'package', 'rankBonus', 'skill', 'sphere']);
  drop();
}

/*
 * The three casting systems' own levels are destinations too, each under
 * its own prefix: spheres.cl, vancian.<class>.cl, manifester.<class>.level.
 * A caster-level bonus moves the caster level and what is built on it, and
 * never the slots or power points, which are keyed to levels of the class.
 */
console.log('\ncaster levels -- spheres.*, vancian.* and manifester.* take a bonus');
{
  const c = new Character(blankDocument({ name: 'Casters' }));
  c.set('identity.level', 8);
// A casting class with levels: a caster-level bonus waits until casting is unlocked.
  c.listAdd('training.magic.classes', { name: 'Incanter', type: 'High', classLevelsOverride: 8, levels: [] });
  c.set('training.magic.clBonus', 1);
  c.listAdd('training.magic.sphereBonuses', { sphere: 'Dark', clBonus: 0, dcBonus: 0 });
  c.listAdd('vancian.classes', {
    name: 'Hedgewitch', slotType: 'Wizard', stat: 'Int', stat2: '', prep: '', source: '',
    casterLevelOverride: 5, concentration: 0,
    spells: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((level) => ({ level, perDay: null, known: null })),
  });
  c.listAdd('psionics.classes', {
    name: 'Psion', stat: 'Int', stat2: '', curveTotal: 343, manifesterLevelOverride: 6, powers: [],
  });
  const m = () => c.data.training.magic;
  const dark = () => m().sphereRows.find((r) => r.sphere === 'Dark');
  const hedge = () => c.data.vancian.classes[0];
  const psion = () => c.data.psionics.classes[0];
  const before = {
    cl: m().globalCL, dc: m().globalDC, msb: m().msb, msd: m().msd, conc: m().concentration,
    dark: dark().cl, slots: hedge().totalPerDay, pp: psion().points,
  };

  const names = c.forwardTargets().list.map((t) => t.name);
  check('each system offers its own names',
    ['spheres.cl', 'spheres.dc', 'spheres.msb', 'spheres.msd', 'vancian.hedgewitch.cl', 'vancian.cl',
      'manifester.psion.level', 'manifester.level'].filter((n) => !names.includes(n)), []);
  check('and reads under them',
    [c.scope().spheres.cl, c.scope().vancian.hedgewitch.cl, c.scope().vancian.cl,
      c.scope().manifester.psion.level, c.scope().manifester.level],
    [before.cl, 5, 5, 6, 6]);
  check('a system the character has not got is not offered',
    new Character(blankDocument({ name: 'Plain' })).forwardTargets().list
      .some((t) => /^(vancian|manifester)\./.test(t.name)), false);

  const note = (text) => {
    const at = c.data.notes.length;
    c.listAdd('notes', { title: 'Test', body: text });
    return () => c.listRemove('notes', at);
  };

  // Spheres: worked out before the prose, so it takes the second pass.
  let drop = note('Orange prism {spheres.cl += 2}, and {spheres.msb += 1}.');
  check('a Spheres CL bonus lands beside the typed one',
    [m().clForwarded, m().clBonus, m().globalCL], [2, 1, before.cl + 2]);
  check('and carries into the DC and every sphere',
    [m().globalDC, dark().cl],
    [before.dc + Math.floor((before.cl + 2) / 2) - Math.floor(before.cl / 2), before.dark + 2]);
  check('MSB takes one too, and MSD and concentration follow it',
    [m().msb, m().msd, m().concentration], [before.msb + 1, before.msd + 1, before.conc + 1]);
  check('the scope reads the new number', [c.scope().spheres.cl, c.scope().caster.level],
    [before.cl + 2, before.cl + 2]);
  const again = new Character(JSON.parse(JSON.stringify(c.toJSON())));
  check('reopened, forwarded rather than absorbed',
    [again.data.training.magic.globalCL, again.data.training.magic.clBonus], [before.cl + 2, 1]);
  drop();
  check('gone when the note goes', [m().globalCL, dark().cl], [before.cl, before.dark]);

  // Vancian: caster level only, never the slots.
  drop = note('Ioun stone {vancian.hedgewitch.cl += 1}.');
  check('a Vancian CL bonus raises the caster level',
    [hedge().casterLevel, hedge().casterLevelBase, hedge().casterLevelForwarded], [6, 5, 1]);
  check('and not the slots', hedge().totalPerDay, before.slots);
  check('the badge knows where it came from',
    c.forwardedInto('vancian.hedgewitch.cl')?.from?.[0]?.value, 1);
  drop();
  drop = note('{vancian.cl += 2}');
  check('vancian.cl is every Vancian class', hedge().casterLevel, 7);
  drop();

  // Manifester: manifester level only, never the power points.
  drop = note('{manifester.level += 2}');
  check('a manifester level bonus raises the ML',
    [psion().manifesterLevel, psion().manifesterLevelBase], [8, 6]);
  check('and not the power points', psion().points, before.pp);
  drop();

  check('the saved document carries none of the working',
    [Object.keys(JSON.parse(JSON.stringify(c.toJSON())).vancian.classes[0])
      .filter((k) => /casterLevel(Base|Forwarded)/.test(k)),
    Object.keys(JSON.parse(JSON.stringify(c.toJSON())).psionics.classes[0])
      .filter((k) => /manifesterLevel(Base|Forwarded)/.test(k)),
    Object.keys(JSON.parse(JSON.stringify(c.toJSON())).training.magic)
      .filter((k) => /Forwarded$/.test(k))], [[], [], []]);
}

/*
 * The sphere tables list the whole catalogue, worked out, whether or not
 * the document stores a row -- a character built here rather than imported
 * has none. A sphere with a talent in it, from any source, is on the table;
 * the rest fold away; and the first edit to one writes its row.
 */
console.log('\nthe sphere tables -- every sphere, and only the trained ones in front');
{
  const c = new Character(blankDocument({ name: 'Fresh' }));
  const magicRows = () => c.data.training.magic.sphereRows;
  const combatRows = () => c.data.training.combat.sphereRows;
  check('nothing is stored on a fresh sheet',
    [c.data.training.magic.sphereBonuses, c.data.training.combat.sphereBonuses], [[], []]);
  check('but every sphere is on the table, in catalogue order',
    [magicRows().length >= MAGIC_SPHERES.length, magicRows().slice(0, 3).map((r) => r.sphere),
      combatRows().length >= COMBAT_SPHERES.length, combatRows()[0].sphere],
    [true, MAGIC_SPHERES.slice(0, 3), true, COMBAT_SPHERES[0]]);
  const dark = () => magicRows().find((r) => r.sphere === 'Dark');
  check('and worked out', [dark().cl, dark().dc, dark().talents],
    [c.data.training.magic.globalCL, c.data.training.magic.globalDC, 0]);
  check('readable and targetable without a row',
    [c.scope().sphere.dark.cl, c.forwardTargets().list.some((t) => t.name === 'sphere.alteration.cl')],
    [dark().cl, true]);

  // A talent from a class level puts the sphere in front -- a level the class
  // has, which with an empty Planner is the level count it is given.
  c.listAdd('training.magic.classes', {
    name: 'Incanter', type: 'High', classLevelsOverride: 1, levels: [{ level: 1, talent: 'Dark Sphere', sphere: 'Dark' }],
  });
  check('a class talent counts', dark().talents, 1);
  const magicHtml = combatPanels.renderMagicPanel(c);
  const start = magicHtml.indexOf('<h3>Sphere CL / DC');
  const foldAt = magicHtml.indexOf('<details', start);
  check('the panel rendered its table and its fold', [start > 0, foldAt > start], [true, true]);
  const table = magicHtml.slice(start, foldAt);
  const folded = magicHtml.slice(foldAt);
  check('and the table shows it, with the rest folded',
    [table.includes('<td>Dark</td>'), table.includes('<td>Alteration</td>'), folded.includes('<td>Alteration</td>')],
    [true, false, true]);

  // The first edit to a sphere writes its row; a later one finds it.
  c.setSphereBonus('magic', 'Weather', 'clBonus', 'floor(level / 4)');
  check('an edit writes the one row', c.data.training.magic.sphereBonuses,
    [{ sphere: 'Weather', clBonus: 'floor(level / 4)', dcBonus: 0 }]);
  c.setSphereBonus('magic', 'Weather', 'dcBonus', 2);
  check('and the next finds it', c.data.training.magic.sphereBonuses.length, 1);
  const weather = () => magicRows().find((r) => r.sphere === 'Weather');
  check('the row reads the edit', [weather().clBonus, weather().dcBonusNum], ['floor(level / 4)', 2]);
  c.setSphereBonus('combat', 'Athletics', 'rankBonus', 1);
  check('the combat side names its column', c.data.training.combat.sphereBonuses,
    [{ sphere: 'Athletics', rankBonus: 1, dcBonus: 0 }]);
  c.setSphereBonus('combat', 'Athletics', 'clBonus', 1);
  check('and refuses the other side\'s', c.data.training.combat.sphereBonuses[0].clBonus, undefined);

  // The guile tab folds the catalogue the same way, and Add names the sphere.
  const guileHtml = guilePanels.renderGuilePanel(c);
  check('the guile tab offers the rest of its catalogue',
    guileHtml.includes('data-action="add-guile-sphere" data-sphere="Study"'), true);
  c.addGuileSphere('Study');
  check('and adds the one named', c.data.training.guile.spheres.map((r) => r.sphere), ['Study']);
}

/*
 * A class gains talents the way its own system grants them, so each tab's
 * Talents / level offers that system's three rates and no other's; and the
 * guile block carries the operative modifier where the other two carry the
 * class's casting score or practitioner modifier.
 */
console.log('\ntalents per level -- each system\'s own three rates');
{
  const c = new Character(blankDocument({ name: 'Rates' }));
  const blankLevels = () => Array.from({ length: 20 }, (_, i) => ({ level: i + 1, talent: null, sphere: null, notes: null }));
  c.listAdd('training.magic.classes', { name: 'Incanter', type: null, talentsPerLevel: null, mod1: null, mod2: null, levels: blankLevels() });
  c.listAdd('training.combat.classes', { name: 'Armiger', type: null, talentsPerLevel: 'Mid-Caster', mod1: null, mod2: null, levels: blankLevels() });
  c.addGuileClass('Operative');
  const options = (html, path) => {
    const at = html.indexOf(`data-item="${path}"`);
    const open = html.lastIndexOf('<select', at);
    const close = html.indexOf('</select>', at);
    return [...html.slice(open, close).matchAll(/<option value="([^"]*)"/g)].map((m) => m[1]).filter(Boolean);
  };
  check('the magic tab offers the caster rates',
    options(combatPanels.renderMagicPanel(c), 'training.magic.classes|0|talentsPerLevel'),
    ['High Caster', 'Mid-Caster', 'Low Caster']);
  check('the martial tab the practitioner rates, keeping a stray value rather than blanking it',
    options(combatPanels.renderMartialPanel(c), 'training.combat.classes|0|talentsPerLevel'),
    ['Expert', 'Adept', 'Proficient', 'Mid-Caster']);
  const guile = guilePanels.renderGuilePanel(c);
  const tier = guile.indexOf('Expertise tier');
  const operative = guile.indexOf('Operative modifier', tier);
  const levels = guile.indexOf('Class levels', tier);
  check('the guile block puts the operative modifier between the tier and the levels',
    [tier > 0, operative > tier, levels > operative], [true, true, true]);
  check('and it is the one setting, bound to the character', guile.includes('data-set="training.guile.operativeMod"'), true);
}

  console.log('\na card as a Roll20 message: its dice worked out, its cost and effect as notes');
{
  const c = new Character(blankDocument({ name: 'Dealer', level: 15 }));
  c.data.cardcasting.enabled = true;
  c.data.cardcasting.castingStat = 'Int';
  c.data.cardcasting.cards = [
    { name: 'Big Sky', qty: 2, cost: '1', color: 'R', mana: 'RU', sphere: 'Destruction', tags: 'blast',
      effect: 'Fire Blast (Chain Blast) — Reflex DC {= 10 + floor(level/2) + int.mod}',
      dice: 'damage: {1+floor(level/2)}d6+level; boost (1 SP): 15d6; aside: see the sphere' },
    { name: 'Betrayal', qty: 1, cost: '1', color: 'B', mana: '', sphere: 'Death', tags: '', effect: 'Corpse Bomb (Exhausting)', dice: '' },
    { name: 'Desert', qty: 1, cost: '1', color: 'R', mana: '', sphere: 'Destruction', tags: '', effect: 'Fire Blast (Chain Blast) — Reflex DC {= 10 + floor(level/2) + int.mod}', dice: '' },
    { name: 'Long', qty: 1, cost: '2', color: 'U', mana: '', sphere: 'Mind', tags: '', effect: 'A'.repeat(90) + '\nsecond line', dice: '' },
  ];
  c.recompute();
  const intMod = c.data.abilities.int.mod;
  const spec = c.cardRollSpec('cardcasting.cards|0');
  check('a short effect joins the name, formulas resolved', spec.name, `Big Sky: Fire Blast (Chain Blast) — Reflex DC ${17 + intMod}`);
  check('each dice entry is a roll with plain dice', spec.rolls, [
    { label: 'damage', formula: '8d6+15' }, { label: 'boost (1 SP)', formula: '15d6' },
  ]);
  check('an entry that is not dice travels as a note, before the cost', spec.notes[0], { label: 'aside', text: 'see the sphere' });
  check('cost with its colour, sphere with its tags, the mana a fused card carries',
    spec.notes.slice(1), [{ label: 'Cost', text: '1 SP (Red)' }, { label: 'Sphere', text: 'Destruction, blast' }, { label: 'Mana', text: 'RU' }]);
  check('an instance on the table names the same card', c.cardRollSpec('0#1').name, spec.name);
  check('a card with no dice is notes alone', [c.cardRollSpec('cardcasting.cards|1').rolls, c.cardRollSpec('cardcasting.cards|1').notes.length], [[], 2]);
  const long = c.cardRollSpec('cardcasting.cards|3');
  check('a long effect is a note of its own, and the name stays the card\'s', [long.name, long.notes.at(-1).label, long.notes.at(-1).text.startsWith('AAAA')], ['Long', 'Effect', true]);
  c.data.cardcasting.cards[3].effect = 'A talent copied verbatim. '.repeat(100);
  c.recompute();
  check('a talent copied verbatim travels whole', c.cardRollSpec('cardcasting.cards|3').notes.at(-1).text.length, 'A talent copied verbatim. '.repeat(100).trim().length);
  check('nothing for a reference that names no card', [c.cardRollSpec('9#0'), c.cardRollSpec('cardcasting.cards|9'), c.cardRollSpec('weapon|0')], [null, null, null]);
  check('the face\'s preview reads the same entries, with the one that is not dice saying why',
    c.cardRollFormulas(c.data.cardcasting.cards[0]).map((r) => [r.label, r.formula, !!r.error]),
    [['damage', '8d6+15', false], ['boost (1 SP)', '15d6', false], ['aside', '', true]]);
  check('a card with no Dice field rolls the first dice in its text', c.cardRollFormulas({ effect: 'Deals 3d8+2 and [Draw 1]' }).map((r) => r.formula), ['3d8+2']);
  check('a die stepped by level — Mana Siphon\'s spell-point drain — is dice the field rolls',
    c.cardRollFormulas({ dice: 'siphon: {step("1", floor(level/5))}' }).map((r) => [r.label, r.formula]), [['siphon', '1d4']]);
  check('and before the fifth level the flat 1 it drains is still a roll, not "no dice"',
    c.cardRollFormulas({ dice: 'siphon: {step("1", 0)}' }).map((r) => [r.formula, r.error]), [['1', '']]);

  check('the cards that share an effect are the card\'s siblings', c.cardSiblings('cardcasting.cards', 0), [2]);
  check('a card whose effect is unique has none', c.cardSiblings('cardcasting.cards', 1), []);
  check('and the dice go to them, and to nobody else', [c.shareCardDice('cardcasting.cards', 0), c.data.cardcasting.cards[2].dice, c.data.cardcasting.cards[1].dice],
    [1, c.data.cardcasting.cards[0].dice, '']);
  check('the switch for copying on cast rides with the character', new Character({ ...c.toJSON(), cardcasting: { ...c.toJSON().cardcasting, copyOnCast: true } }).data.cardcasting.copyOnCast, true);
}

console.log('\nTerrain Casting: every cast pays a point, a step, a blight, or a Drawback Freedom use');
{
  const c = new Character(blankDocument({ name: 'Dealer', level: 9 }));
  c.data.training.magic.tradition = { ...(c.data.training.magic.tradition || {}), drawbacks: ['Terrain Casting'], boughtOff: [] };
  c.data.cardcasting.enabled = true;
  c.data.cardcasting.cards = [
    { name: 'Bolt', qty: 3, cost: '1', color: 'R', mana: '', sphere: 'Destruction', effect: 'Fire Blast', dice: '', casting: 'standard action' },
    { name: 'Glow', qty: 3, cost: '0', color: 'W', mana: '', sphere: 'Light', effect: 'Glow', dice: '', casting: 'standard action' },
  ];
  c.addTracker({ name: 'Spell Points', maxFormula: '20' });
  c.recompute();
  const cards = c.data.cardcasting.cards;
  const t = () => c.data.cardcasting.table;
  const sp = () => Number(c.spellPointTracker().current) || 0;
  const log = () => t().log.join('\n');
  const inHand = (id) => { if (!t().hand.includes(id)) { t().hand.push(id); t().deck = t().deck.filter((x) => x !== id); } };
  check('the drawback is read off the tradition', c.terrainCasting(), true);
  check('a costed card defaults to the point, an at-will one to the step', [c.terrainDefault(cards[0]), c.terrainDefault(cards[1])], ['sp', 'step']);
  check('the step walks the casting-time ladder', [stepCastingTime('standard action'), stepCastingTime('Swift Action'), stepCastingTime('10 minutes'), stepCastingTime('')], ['full-round action', 'immediate action', null, null]);
  c.tableStart();
  inHand('0#0'); inHand('1#0');
  check('the cast check counts the terrain point in the cost', [c.castCheck('0#0').need, c.castCheck('0#0').terrain, c.castCheck('1#0').need, c.castCheck('1#0').terrain], [2, 'sp', 0, 'step']);
  const before = sp();
  c.tablePlay('0#0', 'cast');
  check('a cast pays the card and the terrain point, and says so', [sp() - before, /Terrain Casting: one more spell point/.test(log())], [2, true]);
  const b2 = sp();
  c.tablePlay('1#0', 'cast');
  check('an at-will card pays nothing and is cast a step slower', [sp() - b2, /cast as a full-round action rather than a standard action/.test(log())], [0, true]);
  inHand('0#1');
  const b3 = sp();
  c.tablePlay('0#1', 'cast', { terrain: 'blight' });
  check('blight costs nothing now and is written down for the map', [sp() - b3, /blighted \(dead magic for you/.test(log())], [1, true]);
  const html = subsystemPanels.cardcastingPanel(c, { deckView: 'table', openCards: new Set(), castPick: t().hand[0] || null });
  check('the table says the drawback is in force', /Terrain Casting: every cast pays one spell point more/.test(html), true);
  check('and the tradition panel does too', /Terrain Casting is active/.test(combatPanels.renderMagicPanel(c)), true);
  // Drawback Freedom (Terrain Casting) as a mythic path ability -- here the
  // pick of an Extra Mythic Path Ability -- switches the drawback off.
  c.data.mythic.abilities[0] = { ...c.data.mythic.abilities[0], name: 'Extra Mythic Path Ability', featChoice: 'Drawback Freedom (Terrain Casting)' };
  c.recompute();
  inHand('0#2');
  const b4 = sp();
  c.tablePlay('0#2', 'cast');
  check('with Drawback Freedom for it, nothing pays the drawback', [c.terrainFreedom(), c.terrainDefault(cards[0]), c.castCheck('0#2').need, sp() - b4],
    ['Drawback Freedom (Terrain Casting), a mythic path ability', null, 1, 1]);
  check('and both panels say the ability ignores it', [/ignores it: no cast pays it/.test(subsystemPanels.cardcastingPanel(c, { deckView: 'table', openCards: new Set() })), /ignores it/.test(combatPanels.renderMagicPanel(c))], [true, true]);
  check('a copy taken for another drawback does not', (c.data.mythic.abilities[0].featChoice = 'Drawback Freedom (Card Casting)', c.recompute(), c.terrainFreedom()), '');
  c.data.training.magic.tradition.boughtOff = ['Terrain Casting'];
  c.recompute();
  check('bought off, the drawback is gone', [c.terrainCasting(), c.terrainDefault(cards[0]), c.castCheck('0#0').need], [false, null, 1]);
}

console.log('\na card moves between the deck and the sideboard, or is copied across; a subtitle names what it does');
{
  const c = new Character(blankDocument({ name: 'Dealer', level: 5 }));
  c.data.cardcasting.enabled = true;
  c.data.cardcasting.cards = [
    { name: 'Big Sky', subtitle: 'Explosive Orb (Fire Blast)', qty: 2, cost: '1', color: 'R', mana: '', sphere: 'Destruction', effect: 'Fire Blast (Explosive Orb) — a short effect', dice: '' },
    { name: 'Desert', qty: 1, cost: '1', color: 'R', mana: '', sphere: 'Destruction', effect: 'Fire Blast', dice: '' },
  ];
  c.data.cardcasting.sideboard = [{ name: 'Spare', cost: '2', color: 'U', mana: '', sphere: 'Mind', effect: 'Suggestion', dice: '' }];
  c.recompute();
  const deck = () => c.data.cardcasting.cards.map((x) => x.name);
  const side = () => c.data.cardcasting.sideboard.map((x) => x.name);
  check('a subtitle is the name\'s second half in the Roll20 text, and the effect a note of its own',
    [c.cardRollSpec('cardcasting.cards|0').name, c.cardRollSpec('cardcasting.cards|0').notes.some((n) => n.label === 'Effect')], ['Big Sky: Explosive Orb (Fire Blast)', true]);
  check('without one, a short effect still joins the name', c.cardRollSpec('cardcasting.cards|1').name, 'Desert: Fire Blast');
  check('to the sideboard', [c.moveCard('cardcasting.cards', 1, 'cardcasting.sideboard').ok, deck(), side()], [true, ['Big Sky'], ['Spare', 'Desert']]);
  check('back to the deck, with a copy to play', [c.moveCard('cardcasting.sideboard', 0, 'cardcasting.cards').ok, deck(), side(), c.data.cardcasting.cards[1].qty], [true, ['Big Sky', 'Spare'], ['Desert'], 1]);
  check('a copy leaves the original where it is, and carries no worked-out fields', [c.moveCard('cardcasting.cards', 0, 'cardcasting.sideboard', { copy: true }).ok, deck(), side(), 'calc' in c.data.cardcasting.sideboard[1]], [true, ['Big Sky', 'Spare'], ['Desert', 'Big Sky'], true]);
  check('and the copy is its own card', c.data.cardcasting.sideboard[1] !== c.data.cardcasting.cards[0] && c.data.cardcasting.sideboard[1].subtitle, 'Explosive Orb (Fire Blast)');
  check('the same list, or no such card, is refused', [c.moveCard('cardcasting.cards', 0, 'cardcasting.cards').ok, c.moveCard('cardcasting.cards', 9, 'cardcasting.sideboard').ok, c.moveCard('weapons', 0, 'cardcasting.sideboard').ok], [false, false, false]);
  c.tableStart();
  const held = c.moveCard('cardcasting.cards', 0, 'cardcasting.sideboard');
  check('while the deck is in play nothing leaves it, and the reason is given', [held.ok, /end the encounter/i.test(held.why), deck()], [false, true, ['Big Sky', 'Spare']]);
  check('but a copy, and a card joining the deck, are fine', [c.moveCard('cardcasting.cards', 0, 'cardcasting.sideboard', { copy: true }).ok, c.moveCard('cardcasting.sideboard', 0, 'cardcasting.cards').ok, deck()], [true, true, ['Big Sky', 'Spare', 'Desert']]);
  const html = subsystemPanels.cardcastingPanel(c, { deckView: 'deck', openCards: new Set() });
  check('the face edits the subtitle and offers the move and the copy', [html.includes('data-item="cardcasting.cards|0|subtitle"'), html.includes('data-card-move="cardcasting.cards|0|cardcasting.sideboard|move" disabled'), html.includes('data-card-move="cardcasting.cards|0|cardcasting.sideboard|copy"'), html.includes('data-card-move="cardcasting.sideboard|0|cardcasting.cards|move" ')], [true, true, true, true]);
  c.data.cardcasting.table.hand = ['0#0'];
  check('and the small face shows the subtitle under the name', subsystemPanels.cardcastingPanel(c, { deckView: 'table', openCards: new Set() }).includes('<div class="bar sub subtitle"><span>Explosive Orb (Fire Blast)</span></div>'), true);
  c.tableEnd();
}

console.log('\nthe decklist: each card under its subtitle with its copies, and the magic talents the cards are');
{
  const c = new Character(blankDocument({ name: 'Dealer', level: 5 }));
  c.data.cardcasting.enabled = true;
  c.listAdd('training.magic.bonusTalents', { sphere: 'Destruction', talent: 'Fire Blast' });
  c.listAdd('training.magic.bonusTalents', { sphere: 'Destruction', talent: 'Explosive Orb' });
  c.listAdd('training.magic.bonusTalents', { sphere: 'Destruction', talent: 'Frost Blast' });
  c.data.cardcasting.cards = [
    { name: 'Big Sky', subtitle: 'Explosive Orb (Fire Blast)', qty: 2, cost: '1', color: 'R', effect: 'x', sphere: 'Destruction' },
    { name: 'Sun', subtitle: 'Explosive Orb (Fire Blast)', qty: 1, cost: '1', color: 'R', effect: 'x', sphere: 'Destruction' },
    { name: 'Fire Blast', qty: 3, cost: '1', color: 'R', effect: 'x', sphere: 'Destruction' },
    { name: 'Desert', qty: 1, cost: '2', color: 'RU', effect: 'x', sphere: 'Mind' },
    { name: '', qty: 4, cost: '', mana: 'R', effect: '' },
  ];
  c.recompute();
  const l = c.deckList();
  check('the counts: every copy, effects apart from Mana Points', [l.total, l.effects, l.mana], [11, 7, 4]);
  check('one line per subtitle, or name, with the copies summed', l.lines.map((x) => [x.label, x.qty, x.costs[0]]),
    [['Explosive Orb (Fire Blast)', 3, '1R'], ['Fire Blast', 3, '1R'], ['Desert', 1, '2RU']]);
  check('the magic talents tallied by the cards whose subtitle or name says them', l.talents.map((t) => [t.name, t.cards]),
    [['Fire Blast', 6], ['Explosive Orb', 3], ['Frost Blast', 0]]);
  check('a card naming no talent of theirs is listed as such', l.unmatched, [{ label: 'Desert', qty: 1 }]);
  check('the text to post', l.text.split('\n'), [
    'Dealer: 11 cards (7 effects, 4 Mana Points)',
    '3× Explosive Orb (Fire Blast) · 1R · Destruction', '3× Fire Blast · 1R · Destruction', '1× Desert · 2RU · Mind',
    'Mana Points: 4× R', '', 'Talents', '6× Fire Blast (Destruction)', '3× Explosive Orb (Destruction)',
    'No card: Frost Blast', 'No talent of theirs: Desert (1)']);
  check('"Blast" alone is not Fire Blast', (c.data.cardcasting.cards[3].subtitle = 'Blast', c.recompute(), c.deckList().unmatched.map((x) => x.label)), ['Blast']);
  const html = subsystemPanels.cardcastingPanel(c, { openCards: new Set(), openPosts: new Map() });
  check('the deck panel carries the list in a Copy box', /data-post="decklist"/.test(html) && /data-copy="decklist"/.test(html), true);
  check('every face\'s colour field holds its pips, the Mana Point card wearing its mana\'s', [(html.match(/class="colorcell filled" style="--n:2"/g) || []).length, (html.match(/class="colorcell"/g) || []).length], [5, 0]);
}

console.log('\nan ongoing card carries who it is affecting while it is in play');
{
  const c = new Character(blankDocument({ name: 'Dealer', level: 5 }));
  c.data.cardcasting.enabled = true;
  c.data.cardcasting.cards = [{ name: 'Slow', qty: 3, cost: '1', color: 'U', mana: '', sphere: 'Time', effect: 'Slow', dice: '' }];
  c.recompute();
  const t = () => c.data.cardcasting.table;
  c.tableStart();
  const id = t().hand[0];
  c.tablePlay(id, 'ongoing');
  check('the card is in play', t().play.includes(id), true);
  c.tableTargets(id, '  the ogre and both guards ');
  check('the targets are written beside it, trimmed', t().targets[id], 'the ogre and both guards');
  check('undo takes it back as one step, named for the card', [c.undo(), id in t().targets], ['Slow targets', false]);
  c.tableTargets(id, 'the ogre and both guards');
  const tab = subsystemPanels.cardcastingPanel(c, { deckView: 'table', openCards: new Set() });
  check('the tab draws a field to type them in', tab.includes(`data-table-targets="${id}"`) && tab.includes('value="the ogre and both guards"'), true);
  const screen = subsystemPanels.cardTableView(c, { openCards: new Set() }, 'table');
  check('the shared screen reads them, with no field', screen.includes('<small>targets</small> the ogre and both guards') && !screen.includes('data-table-targets'), true);
  c.tableTargets(id, '');
  check('blank clears them', id in t().targets, false);
  c.tableTargets(id, 'the ogre');
  c.tableMove(id, 'discard');
  check('and they go with the card when it leaves play', [t().play.includes(id), id in t().targets], [false, false]);
  check('a card not in play takes none', [c.tableTargets(t().hand[0] || '9#9', 'x'), Object.keys(t().targets).length], [c, 0]);
  check('an encounter starts with none', (c.tableEnd(), c.tableStart(), t().targets), {});
  c.tableEnd();
}

console.log('the Dice picker joins what it adds to what is there');
{
  check('a roll into an empty field', appendDiceText('', '{1+floor(caster.level/2)}d6'), '{1+floor(caster.level/2)}d6');
  check('a bonus onto a roll', appendDiceText('8d6', '+int.mod'), '8d6+int.mod');
  check('a bonus into an empty field loses its plus', appendDiceText('', '+int.mod'), 'int.mod');
  check('a second roll opens a new entry', appendDiceText('8d6+int.mod', '; boost (1 SP): '), '8d6+int.mod; boost (1 SP): ');
  check('a new entry into an empty field starts the field', appendDiceText('', '; boost (1 SP): '), 'boost (1 SP): ');
  check('a roll after an open label fills it', appendDiceText('damage: 8d6; boost (1 SP):', '15d6'), 'damage: 8d6; boost (1 SP): 15d6');
  check('a roll after a finished roll becomes a second one', appendDiceText('8d6', '{caster.level}d6'), '8d6; {caster.level}d6');
}

console.log('\na card\'s stat line: save, DC, range, target and damage types, each taking a formula');
{
  const c = new Character(blankDocument({ name: 'Dealer', level: 15 }));
  c.data.cardcasting.enabled = true;
  c.data.cardcasting.castingStat = 'Int';
  c.data.cardcasting.cards = [
    { name: 'Big Sky', qty: 2, cost: '1', color: 'R', sphere: 'Destruction', effect: 'Fire Blast', dice: '8d6',
      save: 'Ref', dc: '10 + floor(level/2) + int.mod', range: 'close', target: 'burst', duration: '{level} rounds', casting: 'standard action', damage: 'fire, cold' },
    { name: 'Desert', qty: 1, cost: '1', color: 'R', sphere: 'Destruction', effect: 'Fire Blast', dice: '' },
    { name: 'Touch', qty: 1, cost: '1', color: 'B', effect: 'Corpse Bomb', dc: '24', range: 'melee', target: '{= 2 + 3} targets', damage: 'negative energy' },
    { name: 'Far', qty: 1, cost: '1', color: 'U', effect: 'Push', dc: 'no.such.name', range: '{= 10 * level}', save: 'none' },
    { name: 'Plain', qty: 1, cost: '1', color: 'G', effect: 'Nothing special' },
  ];
  c.recompute();
  const cards = c.data.cardcasting.cards;
  const intMod = c.data.abilities.int.mod;
  const cl = c.scope().caster.level;
  const big = c.cardStats(cards[0]);
  check('a bare formula in the DC works out to a number', [big.dc, big.dcError], [String(17 + intMod), '']);
  check('a range word is feet for the caster level', [big.range, big.rangeFeet], ['close', 25 + 5 * Math.floor(cl / 2)]);
  check('damage types split on commas', big.damage, ['fire', 'cold']);
  check('the line as read: save and DC together, the range with its feet', c.cardStatLines(cards[0]),
    [['Save', `Reflex DC ${17 + intMod}`], ['Range', `close (${25 + 5 * Math.floor(cl / 2)} ft)`], ['Target', 'burst'], ['Duration', '15 rounds'], ['Casting time', 'standard action'], ['Damage type', 'fire, cold']]);
  check('and the Roll20 message carries it after the cost', c.cardRollSpec('cardcasting.cards|0').notes.map((n) => n.label),
    ['Cost', 'Save', 'Range', 'Target', 'Duration', 'Casting time', 'Damage type', 'Sphere']);
  const touch = c.cardStats(cards[2]);
  check('a number is a number, melee has no feet, an inline formula resolves in any field',
    [touch.dc, touch.rangeFeet, touch.target], ['24', null, '5 targets']);
  check('a DC alone is its own line', c.cardStatLines(cards[2])[0], ['DC', '24']);
  const far = c.cardStats(cards[3]);
  check('a DC that does not work out keeps its text and says why', [far.dc, far.dcError !== ''], ['no.such.name', true]);
  check('a range worked out to a number is feet', [far.rangeFeet, c.cardStatLines(cards[3]).find(([l]) => l === 'Range')], [150, ['Range', '150 ft']]);
  check('"none" is a save line of its own', c.cardStatLines(cards[3])[0], ['Save', 'none']);
  check('a card with none of it has nothing to say', [c.cardStats(cards[4]).any, c.cardStatLines(cards[4]), c.cardStats({}).any], [false, [], false]);
  check('every card carries the seven fields as text once read', CARD_STAT_FIELDS.map((f) => cards[4][f]), ['', '', '', '', '', '', '']);
  c.shareCardDice('cardcasting.cards', 0);
  check('"alike" hands the stat line on with the dice', CARD_STAT_FIELDS.map((f) => cards[1][f]),
    ['Ref', '10 + floor(level/2) + int.mod', 'close', 'burst', '{level} rounds', 'standard action', 'fire, cold']);
  check('and leaves a card with another effect alone', cards[2].save, '');
  const html = subsystemPanels.cardcastingPanel(c, { deckView: 'deck', openCards: new Set() });
  check('the face edits each field, with a pick list behind it',
    ['save', 'dc', 'range', 'target', 'duration', 'casting', 'damage'].map((f) => html.includes(`data-item="cardcasting.cards|0|${f}" data-kind="text" list="card-`)), [true, true, true, true, true, true, true]);
  check('and previews what differs from what was typed', [html.includes(`DC ${17 + intMod}</span>`), html.includes('Range close = ')], [true, true]);
  check('the pick lists are declared once', ['card-saves', 'card-dcs', 'card-ranges', 'card-targets', 'card-durations', 'card-casting-times', 'card-damage'].map((id) => html.split(`<datalist id="${id}"`).length - 1), [1, 1, 1, 1, 1, 1, 1]);
}

console.log('the damage type picker adds a word to the list once');
{
  check('a word into an empty field', appendListText('', 'fire'), 'fire');
  check('a second word joins with a comma', appendListText('fire', 'cold'), 'fire, cold');
  check('a word already there is not added twice', appendListText('fire, cold', 'Fire'), 'fire, cold');
  check('a trailing comma is tidied first', appendListText('fire, ', 'acid'), 'fire, acid');
}

console.log('\na card cast in a mode: that mode rolls, and the points put into it are spent');
{
  const c = new Character(blankDocument({ name: 'Dealer', level: 9 }));
  c.data.cardcasting.enabled = true;
  c.data.cardcasting.cards = [
    { name: 'Bolt', qty: 3, cost: '1', color: 'R', mana: '', effect: 'Fire Blast', sphere: 'Destruction', tags: '',
      dice: '0 SP: 5d6; boost (1 SP): 7d6; big (3 SP): 11d6' },
  ];
  const sp = c.addTracker({ name: 'Spell Points', maxFormula: '20' });
  c.recompute();
  let seed = 3;
  c.rng = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  c.tableStart();
  const t = () => c.data.cardcasting.table;
  const left = () => { const x = c.trackers.find((k) => k.id === sp.id); return x.max - x.current; };
  const before = left();
  c.tablePlay(t().hand[0], 'cast', { which: 'boost (1 SP)', sp: 1 });
  check('the picked mode is what rolled', [t().lastRoll.label, t().lastRoll.rolls.length], ['boost (1 SP)', 7]);
  check('the cost and the points on top both came off the tracker', before - left(), 2);
  check('and the log says what the extra was for', t().log.some((l) => /Bolt: boost \(1 SP\)/.test(l)), true);
  c.tablePlay(t().hand[0], 'cast', { which: 'BIG (3 SP)', sp: 3 });
  check('a mode is matched by name, whatever the case', t().lastRoll.rolls.length, 11);
  c.tableDraw(1);
  c.tablePlay(t().hand[0], 'cast');
  check('no mode picked: the first entry, as before', [t().lastRoll.label, t().lastRoll.rolls.length], ['0 SP', 5]);
  const spec = c.cardRollSpec('cardcasting.cards|0', 'boost (1 SP)');
  check('the Roll20 text for a mode is that roll alone, with the card\'s notes', [spec.rolls, spec.notes.length > 0], [[{ label: 'boost (1 SP)', formula: '7d6' }], true]);
  check('and with no mode, every roll', c.cardRollSpec('cardcasting.cards|0').rolls.length, 3);
}

console.log('Land-Attuned Magic: a Mana Point card pays two points on an attuned sphere');
{
  const c = new Character(blankDocument({ name: 'Dealer', level: 9 }));
  const p = c.data.cardcasting;
  p.enabled = true;
  p.manaPool = true;
  p.attunedSpheres = ['Destruction'];
  p.cards = [
    { name: 'Bolt', qty: 2, cost: '4', color: 'R', mana: '', effect: 'Fire Blast', sphere: 'Destruction', tags: '', dice: '' },
    { name: 'Hex', qty: 2, cost: '4', color: 'B', mana: '', effect: 'Curse', sphere: 'Death', tags: '', dice: '' },
    { name: 'Ember', qty: 4, cost: '', color: '', mana: 'R', effect: '', sphere: '', tags: '', dice: '' },
  ];
  c.recompute();
  check('without the feat the rule is off, and says why', [p.calc.landAttuned, p.calc.landAttunedWhy], [false, 'Land-Attuned Magic is not among the feats']);
  c.data.training.magic.tradition.boughtOff = ['Land-Attuned Magic [Deck]'];
  c.recompute();
  check('with it among the deck feats it still wants the tradition', p.calc.landAttunedWhy, 'Land-Attuned Magic wants Terrain Casting or Area Bound in the tradition');
  // Area Bound rather than Terrain Casting, so the costs here are the feat's alone.
  c.data.training.magic.tradition.drawbacks = ['Area Bound'];
  c.recompute();
  check('and then it is in force', p.calc.landAttuned, true);
  c.tableStart();
  const t = c.data.cardcasting.table;
  // Two mana in play, by hand, and the two effect cards in hand.
  t.hand = ['0#0', '1#0'];
  t.deck = t.deck.filter((id) => !['0#0', '1#0', '2#0', '2#1'].includes(id));
  t.mana = [{ id: '2#0', tapped: false }, { id: '2#1', tapped: false }];
  c.recompute();
  const bolt = c.data.cardcasting.table.calc.castable['0#0'];
  const hex = c.data.cardcasting.table.calc.castable['1#0'];
  check('an attuned card needs half the mana cards for its cost', [bolt.ok, bolt.need, bolt.spend, bolt.worth, bolt.why], [true, 4, 2, 2, 'attuned: each mana card pays two']);
  check('a card of another sphere still needs one per point', [hex.ok, hex.spend, hex.why], [false, 4, 'needs 4 mana in play, has 2']);
  p.mods.stagnantPool = true;
  c.recompute();
  c.tablePlay('0#0', 'cast');
  check('casting it under Stagnant Pool taps two cards for four points', c.data.cardcasting.table.mana.filter((m) => m.tapped).length, 2);
  check('and the log says so', c.data.cardcasting.table.log.some((l) => /cast for 4.*2 mana tapped \(attuned: two points each\)/.test(l)), true);
  // A sphere is matched however it is spaced or capitalised, as every other name is.
  p.attunedSpheres = ['  destruction '];
  c.recompute();
  check('an attuned sphere ticked in other spelling still matches', c.cardAttuned(c.data.cardcasting.cards[0]), true);
}

console.log('a monster block\'s prose is read like any note');
{
  const c = new Character(blankDocument({ name: 'Wyrmling', level: 4 }));
  c.data.monster = {
    ...emptyMonster(),
    senses: 'darkvision 60 ft. {skill.perception += 4}',
    specialAttacks: 'breath weapon (DC {breath.dc = 10 + 2})',
    tactics: 'opens with it {= breath.dc}',
  };
  c.recompute();
  const perception = c.data.skills.find((s) => s.name === 'Perception');
  check('a bonus in its senses lands', perception.forwarded, 4);
  check('a name defined in its special attacks reads elsewhere', c.inlineNames.breath?.dc ?? c.inlineNames['breath.dc'], 12);
  check('and the source is named as the field', describeSource('monster:senses'), 'the stat block’s senses');
  delete c.data.monster;
  c.recompute();
  check('without a block, nothing is read', c.data.skills.find((s) => s.name === 'Perception').forwarded, 0);
}

console.log('caster levels are separate until one is marked to count toward another');
{
  const c = new Character(blankDocument({ name: 'Theurge', level: 10 }));
  c.listAdd('vancian.classes', { name: 'Wizard', slotType: '', stat: 'Int', stat2: '', types: '', casterLevelOverride: 5, concentration: 0 });
  c.listAdd('psionics.classes', { name: 'Psion', stat: 'Int', stat2: '', curveTotal: 343, manifesterLevelOverride: 3, powers: [] });
  const levels = () => [c.data.vancian.classes[0].casterLevel, c.data.psionics.classes[0].manifesterLevel];
  check('each caster level the character has, by the name a bonus goes to',
    c.casterLevelSources().map((s) => [s.name, s.label]),
    [['vancian.wizard.cl', 'Wizard caster level'], ['manifester.psion.level', 'Psion manifester level']]);
  check('separate by default', levels(), [5, 3]);
  c.toggleCountsToward('vancian.wizard.cl', 'manifester.psion.level');
  check('the wizard\'s levels count toward the psion\'s, and not the other way', levels(), [5, 8]);
  c.toggleCountsToward('manifester.psion.level', 'vancian.wizard.cl');
  check('marked both ways, each counts its own levels once', levels(), [8, 8]);
  const reopened = new Character(JSON.parse(JSON.stringify(c.toJSON())));
  check('the marks are saved and read back', [reopened.data.vancian.classes[0].casterLevel, reopened.data.psionics.classes[0].manifesterLevel], [8, 8]);
  check('the mark is listed as where the bonus comes from',
    c.contributions.entries.filter((e) => e.path.startsWith('transparency:')).map((e) => describeSource(e.path)),
    ['the Wizard caster level, marked to count toward this', 'the Psion manifester level, marked to count toward this']);
  c.toggleCountsToward('vancian.wizard.cl', 'manifester.psion.level');
  c.toggleCountsToward('manifester.psion.level', 'vancian.wizard.cl');
  check('taken off, they are separate again, and nothing is left saved', [levels(), 'countsToward' in c.data.vancian.classes[0]], [[5, 3], false]);
  c.toggleCountsToward('vancian.wizard.cl', 'vancian.wizard.cl');
  check('a level cannot count toward itself', 'countsToward' in c.data.vancian.classes[0], false);
}

console.log('every sub-system is one row: what it saves, whether it is in use, what a day gives back');
{
  const rows = subsystems();
  const tabs = new Set(rows.filter((s) => s.inUse).map((s) => s.tab));
  check('every tab a game system names has an in-use test',
    GAME_SYSTEMS.flatMap((s) => s.tabs).filter((t) => !tabs.has(t)), []);
  check('a block with worked-out fields names where it lives',
    rows.filter((s) => s.derived && !s.key).map((s) => s.tab), []);
  const c = new Character(blankDocument({ name: 'Rows', level: 5 }));
  check('the in-use map is the table, in its order',
    Object.keys(c.systemTabsInUse()), rows.filter((s) => s.inUse).map((s) => s.tab));
}

console.log('one walk over every feat on the character');
{
  const d = {
    featGroups: [{ name: 'Level Up', entries: [{ name: 'Adept Initiator' }, { name: '' }] }, { name: 'Other', entries: [{ name: 'Lucky Break [Chance]' }] }],
    grantedFeats: { drawback: { name: 'Card Shark [Deck]' }, specialty: null, others: [{ name: 'Toughness' }] },
  };
  check('the groups and the granted feats', featNames(d), ['Adept Initiator', '', 'Lucky Break [Chance]', 'Card Shark [Deck]', 'Toughness']);
  check('the groups alone', featNames(d, { granted: false }), ['Adept Initiator', '', 'Lucky Break [Chance]']);
  check('a document not yet normalised, its feats keyed by group', featNames({ feats: { General: [{ name: 'Dodge' }] } }), ['Dodge']);
  const c = new Character(blankDocument({ name: 'Feats', level: 3 }));
  c.data.featGroups[0].entries[0].name = 'Weapon Focus';
  c.data.grantedFeats = { others: [{ name: 'Weapon Focus (dagger)' }] };
  check('featCount counts both', c.featCount(/^weapon focus/i), 2);
}
console.log('\nMulti-Headed Play: a squad member brings its own deck, and casts on its own numbers');
{
  const c = new Character(blankDocument({ name: 'Nico', level: 15 }));
  const p = c.data.cardcasting;
  Object.assign(p, { enabled: true, manaPool: true, cooldown: true, colors: 'RBU', castingStat: 'Int' });
  p.mods.coloredMana = 3;
  p.mods.stagnantPool = true;
  c.addCompanion('conjured');
  const cc = c.data.conjured.at(-1);
  Object.assign(cc, { name: 'Lira', archetypes: { mage: true }, talents: [{ name: 'Magical Companion' }], levelSource: 'override', levelOverride: 12 });
  cc.tradition = { name: 'Fey', drawbacks: ['Card Casting', 'Cooldown', 'Mana Pool', 'Stagnant Pool', 'Colored Mana (WG)', 'Verbal Casting'], boons: [] };
  p.cards = [
    { name: 'Bolt', qty: 20, cost: '1', color: 'R', mana: '', effect: 'Fire Blast', sphere: 'Destruction', tags: '', dice: '{1+floor(caster.level/2)}d6+caster.mod' },
    { name: 'Mend', qty: 10, cost: '1', color: 'W', mana: '', effect: 'Cure', sphere: 'Life', tags: '', dice: '{caster.level}d8+caster.mod', owner: cc.id },
    { name: 'Bloom', qty: 10, cost: '1', color: 'G', mana: '', effect: 'Grow', sphere: 'Enhancement', tags: '', dice: '', owner: cc.id },
    { name: 'Leaf', qty: 4, cost: '', color: '', mana: 'G', effect: '', sphere: '', tags: '', dice: '', owner: cc.id },
    { name: 'Ghost', qty: 1, cost: '1', color: 'B', mana: '', effect: 'Haunt', sphere: 'Death', tags: '', dice: '', owner: 'nobody' },
  ];
  c.recompute();
  let k = p.calc;
  const lira = k.squad.find((m) => m.id === cc.id);
  check('the companion is a squad member: Card Casting, the same switches, its own colours', [lira.ok, lira.why, lira.colors, lira.casts, lira.cl], [true, '', 'WG', true, cc.calc.casting.cl]);
  check('its deck is checked on its own, and two colours is not a Colored Mana the rule allows', [lira.deck.deckSize, lira.deck.effectCards, lira.deck.issues], [24, 20, ['Colored Mana names 2 colors; the rule wants three or five.']]);
  check('the character\'s own figures are the character\'s deck alone', [k.deckSize, k.colorsInPlay], [21, 'RBU']);
  check('a card owned by nobody on the sheet is the character\'s, and said so', [c.cardOwner(p.cards[4]), k.issues.some((i) => /no longer on the sheet/.test(i))], ['', true]);
  check('the combined deck is everything', [k.combined.deckSize, k.combined.colors, k.combined.members], [45, 'RBUWG', 1]);

  cc.tradition.drawbacks = ['Card Casting', 'Cooldown', 'Colored Mana (WG)'];
  c.recompute();
  check('a switch missing keeps the decks apart', [p.calc.squad.at(-1).ok, p.calc.squad.at(-1).why], [false, 'switches differ: Mana Pool missing, Stagnant Pool missing']);
  cc.tradition.drawbacks = ['Card Casting', 'Cooldown', 'Mana Pool', 'Stagnant Pool', 'Colored Mana (WG)'];
  c.recompute();
  k = p.calc;

  let seed = 7;
  c.rng = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  check('before the member is at the table only the character\'s cards shuffle', c.tableInstances().length, 21);
  c.tableSquad(cc.id, true);
  check('at the table, its cards come too', [c.tableInstances().length, p.table.squad], [45, [cc.id]]);
  c.tableStart();
  const t = p.table;
  const mend = [...t.deck, ...t.hand].find((id) => id.startsWith('1#'));
  c.tableMove(mend, 'hand');
  const leaf = [...t.deck, ...t.hand].find((id) => id.startsWith('3#'));
  c.tableMove(leaf, 'mana');
  const pool = () => { const x = c.trackers.find((tr) => tr.pool === `sp:${cc.id}`); return x.max - x.current; };
  const mine = () => { const x = c.trackers.find((tr) => tr.pool === 'sp'); return x ? x.max - x.current : null; };
  const before = [pool(), mine()];
  const ownCl = c.scope().caster.level;
  check('a member\'s card previews on the character\'s level and modifier, who casts by default', c.cardRollFormulas(c.tableCard(mend)).map((r) => r.formula), [`${ownCl ? `${ownCl}d8` : '0'}${k.cam ? `+${k.cam}` : ''}`]);
  check('and as the member would cast it, on the member\'s', c.cardRollFormulas(c.tableCard(mend), cc.id).map((r) => r.formula), [`${lira.cl}d8${lira.mod ? `+${lira.mod}` : ''}`]);
  c.tablePlay(mend, 'cast');
  check('cast with no caster named, the character casts a borrowed card: the member\'s pool is untouched, no name in the log', [pool() === before[0], t.lastRoll.whoName, t.log.some((l) => /^R1: Mend cast for 1/.test(l))],
    [true, '', true]);
  const spec = c.cardRollSpec(mend, null, cc.id);
  check('the Roll20 text names a member casting', spec.notes.find((n) => n.label === 'Cast by').text, `Lira (CL ${lira.cl})`);
  check('and not the character', c.cardRollSpec(mend).notes.some((n) => n.label === 'Cast by'), false);

  // The member casting, when the chooser says so: its numbers, its pool, its name.
  const bloom = [...t.deck, ...t.hand].find((id) => id.startsWith('2#'));
  c.tableMove(bloom, 'hand');
  c.tablePlay(bloom, 'cast', { who: cc.id });
  check('a member casts when named: its points, its name in the log', [before[0] - pool(), mine() === before[1], t.log.some((l) => /^R1: Lira: Bloom cast for 1/.test(l))], [1, true, true]);

  // Land-Attuned Magic is the character's: a member casting gets no double.
  p.attunedSpheres = ['Life'];
  c.data.training.magic.tradition.boughtOff = ['Land-Attuned Magic [Deck]'];
  c.data.training.magic.tradition.drawbacks = ['Terrain Casting'];
  c.recompute();
  const mend2 = [...t.deck].find((id) => id.startsWith('1#'));
  c.tableMove(mend2, 'hand');
  check('attuned mana pays double for the character but not for the member', [c.castCheck(mend2, '').worth, c.castCheck(mend2, cc.id).worth, c.castCheck(mend2).caster], [2, 1, '']);

  c.tableSquad(cc.id, false);
  check('when the member leaves, every card of its goes with it', [t.hand.some((id) => c.cardOwner(c.tableCard(id)) === cc.id), t.deck.some((id) => c.cardOwner(c.tableCard(id)) === cc.id), t.mana.length, t.log.at(-1).startsWith('R1: Lira leaves')], [false, false, 0, true]);
  c.tableSquad(cc.id, true);
  check('and comes back shuffled in when it returns', [t.deck.filter((id) => c.cardOwner(c.tableCard(id)) === cc.id).length > 0, t.log.at(-1)], [true, 'R1: Lira joins: 24 cards shuffled in']);

  // Rainbow Efficiency is read per deck: the member's own feat discounts the
  // member's cards, the character's feat the character's.
  cc.feats = [{ source: '1 HD', name: 'Rainbow Efficiency', notes: '' }];
  p.cards.push(
    { name: 'Dawn', qty: 1, cost: '3', color: 'WG', mana: '', effect: 'Bless', sphere: 'Life', tags: '', dice: '', owner: cc.id },
    { name: 'Dusk', qty: 1, cost: '2', color: 'RB', mana: '', effect: 'Curse', sphere: 'Death', tags: '', dice: '', owner: '' },
    { name: 'Ruby', qty: 1, cost: '', color: '', mana: 'R', effect: '', sphere: '', tags: '', dice: '', owner: '' },
    { name: 'Onyx', qty: 1, cost: '', color: '', mana: 'B', effect: '', sphere: '', tags: '', dice: '', owner: '' },
    { name: 'Alloy', qty: 1, cost: '', color: '', mana: 'RB', effect: '', sphere: '', tags: '', dice: '', owner: '' },
  );
  c.recompute();
  const dawn = () => p.cards.find((x) => x.name === 'Dawn').calc;
  const dusk = () => p.cards.find((x) => x.name === 'Dusk').calc;
  check('the member\'s two-colour card is discounted by its own feat', [p.calc.squad.find((m) => m.id === cc.id).rainbow, dawn().cost, dawn().discount], [1, 2, 1]);
  check('the character\'s is not, without the feat, and is flagged', [dusk().cost, dusk().rainbow, p.calc.issues.some((i) => /more than 1 color/.test(i))], [2, 0, true]);
  c.data.training.magic.tradition.boughtOff = ['Rainbow Efficiency [Deck]'];
  c.recompute();
  check('with the feat the character\'s card costs one less', [dusk().cost, dusk().discount, dusk().rainbow], [1, 1, 1]);
  p.cards.find((x) => x.name === 'Dusk').color = 'RBU';
  p.cards.find((x) => x.name === 'Dusk').cost = '5';
  c.recompute();
  check('a third colour takes nothing more off without Improved', dusk().cost, 4);
  c.data.training.magic.tradition.boughtOff = ['Rainbow Efficiency [Deck]', 'Rainbow Efficiency, Improved [Deck]'];
  c.recompute();
  check('Improved takes one more off per colour past the second', [dusk().cost, dusk().rainbow], [3, 2]);
  p.cards.find((x) => x.name === 'Dusk').cost = '2';
  c.recompute();
  check('to a minimum of one less than the colours', dusk().cost, 2);
  // At the table: mana of each colour, and under Improved one card a colour.
  // Terrain Casting's toll is set aside so the cost read is the card's own.
  p.cards.find((x) => x.name === 'Dusk').color = 'RB';
  c.data.training.magic.tradition.drawbacks = [];
  c.recompute();
  c.tableEnd();
  c.tableStart();
  const find = (name) => [...t.deck, ...t.hand, ...t.mana.map((m) => m.id)].find((id) => c.tableCard(id).name === name);
  const duskId = find('Dusk');
  c.tableMove(duskId, 'hand');
  for (const id of [...t.mana.map((m) => m.id)]) c.tableMove(id, 'deck');
  c.tableMove(find('Alloy'), 'mana');
  check('one two-colour Mana Point card is not a card for each colour under Improved', [c.castCheck(duskId).ok, c.castCheck(duskId).why], [false, 'needs a Mana Point card for each color (RB), one color a card']);
  c.tableMove(find('Ruby'), 'mana');
  check('a card for each colour is', [c.castCheck(duskId).ok, c.castCheck(duskId).need, c.castCheck(duskId).why], [true, 1, 'Rainbow Efficiency: 1 off']);
  c.data.training.magic.tradition.boughtOff = ['Rainbow Efficiency [Deck]'];
  c.recompute();
  c.tableMove(find('Ruby'), 'deck');
  check('without Improved the two-colour card covers both colours', [c.castCheck(duskId).ok, c.castCheck(duskId).why], [true, 'Rainbow Efficiency: 1 off']);
  check('the Roll20 text says what is paid and why', c.cardRollSpec(duskId).notes.find((n) => n.label === 'Cost').text, '1 SP (2 less 1 for Rainbow Efficiency) (Red/Black)');

  // Manipulations are per member: its own picks against its own deck feats,
  // checked against its own switches, usable at the table while it is there.
  cc.feats = [{ source: '1 HD', name: 'Rainbow Efficiency [Deck]', notes: '' }, { source: '3 HD', name: 'Card Shark [Deck]', notes: '' }];
  c.listAdd('cardcasting.manipulations', { group: 'General', name: 'Mulligan', note: '', count: 1, owner: cc.id });
  c.listAdd('cardcasting.manipulations', { group: 'General', name: 'Trimmed Deck', note: '', count: 1, owner: cc.id });
  const member = () => p.calc.squad.find((m) => m.id === cc.id);
  check('a member\'s picks count against its own deck feats, and two for Card Shark', [member().manipulationsTaken, member().manipulationsAvailable, member().manipulationsLeft], [2, 3, 1]);
  cc.feats = [{ source: '3 HD', name: 'Card Shark', notes: '' }];
  c.recompute();
  check('Card Shark counts two whether or not it is tagged [Deck]', member().manipulationsAvailable, 2);
  cc.feats = [{ source: '3 HD', name: 'Card Shark', notes: '' }, { source: '5 HD', name: 'Card Shark [Deck]', notes: '' }, { source: '7 HD', name: 'Card Shark', notes: '' }];
  c.recompute();
  check('and two more each further time it is taken', member().manipulationsAvailable, 6);
  cc.feats = [{ source: '1 HD', name: 'Rainbow Efficiency [Deck]', notes: '' }, { source: '3 HD', name: 'Card Shark [Deck]', notes: '' }];
  c.recompute();
  check('and not against the character\'s', p.calc.manipulationsTaken, 0);
  check('a pick wanting a switch the member lacks is the member\'s issue', [p.manipulations.at(-1).calc.unmet, member().deck.issues.some((i) => /Trimmed Deck needs Singleton/.test(i)), p.calc.issues.some((i) => /Trimmed Deck/.test(i))], [['singleton'], true, false]);
  check('the member\'s Mulligan is usable at the table while it is present', [hasManipulation(c, 'Mulligan'), hasManipulation(c, 'Mulligan', ''), hasManipulation(c, 'Mulligan', cc.id)], [true, false, true]);
  c.tableSquad(cc.id, false);
  check('and not once it has left', hasManipulation(c, 'Mulligan'), false);
  check('the scope reads the character\'s picks alone', c.scope().deck.manip.mulligan, undefined);
  c.listAdd('cardcasting.manipulations', { group: 'General', name: 'Mulligan', note: '', count: 1, owner: '' });
  check('the character\'s own Mulligan counts, present member or not', [hasManipulation(c, 'Mulligan'), c.scope().deck.manip.mulligan], [true, 1]);
  // Each copy of a pick is given on its own: one Fused Cards to the member, two kept.
  c.listAdd('cardcasting.manipulations', { group: 'General', name: 'Fused Cards', note: '', count: 3, owner: '' });
  const fused = () => p.manipulations.map((m, i) => ({ m, i })).filter(({ m }) => m.name === 'Fused Cards');
  c.moveManipulationPick(fused()[0].i, cc.id);
  check('moving one copy splits the row: two stay, one goes', fused().map(({ m }) => [m.owner, m.count]), [['', 2], [cc.id, 1]]);
  c.moveManipulationPick(fused()[0].i, cc.id);
  check('a second copy joins the member\'s row', fused().map(({ m }) => [m.owner, m.count]), [['', 1], [cc.id, 2]]);
  c.moveManipulationPick(fused()[1].i, '');
  check('and one back again', fused().map(({ m }) => [m.owner, m.count]), [['', 2], [cc.id, 1]]);
  c.moveManipulationPick(fused()[1].i, '');
  check('the last copy of a row joins the owner\'s row and the row goes', fused().map(({ m }) => [m.owner, m.count]), [['', 3]]);
  check('the member\'s count follows its copies', member().manipulationsTaken, 2);

  // A GM holding the member may act on its cards alone, and casts as it.
  c.tableSquad(cc.id, true);
  const mendId = [...t.deck, ...t.hand, ...t.discard].find((id) => id.startsWith('1#'));
  const boltId = [...t.deck, ...t.hand, ...t.discard].find((id) => id.startsWith('0#'));
  check('the GM may play, move, roll and resolve the member\'s cards', ['play', 'move', 'roll', 'resolve', 'targets', 'pick'].map((a) => remoteAllowed(c, cc.id, a, mendId)), [true, true, true, true, true, true]);
  check('and not the character\'s, nor drive the round, peek, or spend the character\'s points', [remoteAllowed(c, cc.id, 'play', boltId), remoteAllowed(c, cc.id, 'next', mendId), remoteAllowed(c, cc.id, 'start', ''), remoteAllowed(c, cc.id, 'peek', mendId), remoteAllowed(c, cc.id, 'sp', mendId), remoteAllowed(c, cc.id, 'exileRandom', mendId), remoteAllowed(c, '', 'play', mendId), remoteAllowed(c, cc.id, 'play', 'no#such')], [false, false, false, false, false, false, false, false]);
  check('a GM\'s cast is the member\'s cast', remotePlayArg('cast?mode=big&sp=1', cc.id), `cast?mode=big&sp=1&who=${cc.id}`);
  check('even with no argument, and whoever the page named', [remotePlayArg('', cc.id), remotePlayArg('ongoing?who=', cc.id)], [`cast?who=${cc.id}`, `ongoing?who=${cc.id}`]);
}
console.log('a bonus with a limit: {dest += amount up to limit}');
{
  const c = new Character(blankDocument({ id: 'zz-upto', name: 'Up to', level: 10 }));
  for (let i = 0; i < 4; i += 1) c.set(`progression.levels.${i}.classes`, ['Wizard']);
  c.listAdd('vancian.classes', { name: 'Wizard', slotType: 'Wizard', stat: 'Int', stat2: '', casterLevelOverride: null, concentration: null });
  const wizard = () => c.data.vancian.classes.at(-1);
  const note = (text) => { c.set('formulaNotes', text); return c.contributions.entries.at(-1); };
  const settled = (get) => { const seen = [get()]; c.recompute(); c.recompute(); seen.push(get()); return seen; };

  // Magical Knack: +2 caster level, never above the character's level.
  note('{vancian.wizard.cl += 2 up to level}');
  check('room under the limit: the whole bonus, and it holds still', settled(() => wizard().casterLevel), [6, 6]);
  check('the slots still read the class level', wizard().casterLevelBase, 4);
  for (let i = 4; i < 9; i += 1) c.set(`progression.levels.${i}.classes`, ['Wizard']);
  check('one short of the limit: one of the two', settled(() => wizard().casterLevel), [10, 10]);
  c.set('progression.levels.9.classes', ['Wizard']);
  check('at the limit: nothing', [wizard().casterLevel, c.contributions.entries.at(-1).value], [10, 0]);
  for (let i = 4; i < 10; i += 1) c.set(`progression.levels.${i}.classes`, []);

  // The limit is any formula, on any stat with a value before bonuses.
  const ac = c.data.defenses.ac;
  note(`{ac += 5 up to ${ac} + int.mod + 2}`);
  check('a limit worked out from other values', settled(() => c.data.defenses.ac), [ac + 2, ac + 2]);
  const str = c.data.abilities.str.score;
  note(`{str.score += 6 as enhancement up to ${str + 4}}`);
  check('with a type before the limit', [c.data.abilities.str.score, c.contributions.entries.at(-1).type], [str + 4, 'enhancement']);
  note(`{str.score += 6 up to ${str + 4} as temp.size}`);
  check('or after it', [c.contributions.entries.at(-1).type, c.contributions.entries.at(-1).temporary], ['temp.size', true]);
  const hp = c.scope().hp.total;
  note(`{hp.total += 50 up to ${hp + 7}}`);
  check('hit points', c.scope().hp.total, hp + 7);
  note(`{ac += 3 up to ${ac - 4}}`);
  check('already past the limit: nothing, and nothing taken off', c.data.defenses.ac, ac);
  note(`{ac += -2 up to ${ac + 10}}`);
  check('a penalty written as a negative amount passes through', c.data.defenses.ac, ac - 2);

  // Printed back as it was written, not as the formula it stands for.
  const e = note('{vancian.wizard.cl += 2 up to level}');
  check('listed as written', [e.said, e.limit], ['2 up to level', 'level']);
  check('and so in the breakdown', c.forwardedInto('vancian.wizard.cl').from[0].expr, '2 up to level');

  // A skill is only totalled after bonuses, so it has nothing to hold to a limit.
  const bad = note('{skill.perception += 2 up to 10}');
  const why = bad.error || Object.values(bad.failed || {})[0] || '';
  check('a stat totalled after bonuses says so in the bonus\'s words',
    [/^"up to" needs the value before bonuses, and a skill is only totalled after them/.test(why), c.data.skills.find((s) => s.name === 'Perception').forwarded], [true, 0]);
  const off = note('{ac -= 2 up to 5}');
  check('taking off "up to" something is not a formula', [typeof off.error, c.data.defenses.ac], ['string', ac]);
  c.set('formulaNotes', '');
}

console.log('an AC bonus by its type: {ac.natural += 2} reaches the armour classes that type counts for');
{
  const c = new Character(blankDocument({ id: 'zz-acpart', name: 'AC', level: 3 }));
  const d = () => c.data.defenses;
  const at = () => [d().ac, d().touch, d().flatFooted, d().cmd];
  const base = at();
  const note = (text) => { c.set('formulaNotes', text); return c.contributions.entries.at(-1); };
  const moved = () => at().map((v, i) => v - base[i]);

  let e = note('{ac.natural += 2}');
  check('natural armor: AC and flat-footed, not touch or CMD', [moved(), e.type, e.error], [[2, 0, 2, 0], 'natural', null]);
  check('written the other way, the same', (note('{ac += 2 as natural}'), moved()), [2, 0, 2, 0]);
  check('armor', (note('{ac.armor += 4}'), moved()), [4, 0, 4, 0]);
  check('shield', (note('{ac.shield += 2}'), moved()), [2, 0, 2, 0]);
  check('deflection reaches all four', (note('{ac.deflection += 1}'), moved()), [1, 1, 1, 1]);
  check('dodge is lost flat-footed', (note('{ac.dodge += 1}'), moved()), [1, 1, 0, 1]);
  check('and so it is as a typed bonus to every armour class, which CMD counts too', (note('{ac += 1 as dodge}'), moved()), [1, 1, 0, 1]);
  check('a deflection bonus to every armour class counts for CMD', (note('{ac += 2 as deflection}'), moved()), [2, 2, 2, 2]);
  check('named beside it, CMD still takes it once', (note('{ac, ac.cmd += 2 as deflection}'), moved()), [2, 2, 2, 2]);
  check('written in capitals, the same', (note('{AC += 2 as Deflection}'), moved()), [2, 2, 2, 2]);
  {
    // A gear row's bonus to AC is sent the same way: a ring of protection.
    c.set('formulaNotes', '');
    c.listAdd('equipment.gear', { name: 'Ring of Protection +2', bonuses: [{ target: 'ac', value: 2, type: 'Deflection' }] });
    check('a ring of protection on a gear row raises CMD', moved(), [2, 2, 2, 2]);
    c.set('equipment.gear', c.data.equipment.gear.slice(0, -1));
    check('and goes with the ring', moved(), [0, 0, 0, 0]);
  }
  check('an armor bonus to every armour class still does not', (note('{ac += 4 as armor}'), moved()), [4, 0, 4, 0]);
  check('an untyped bonus to every armour class is as it was', (note('{ac += 1}'), moved()), [1, 1, 1, 0]);
  check('an armour class named on its own takes what it is sent', (note('{ac.touch += 2 as natural}'), moved()), [0, 2, 0, 0]);

  e = note('{ac.natural += 1 as enhancement}');
  check('an enhancement bonus to natural armor is the amulet\u2019s kind', [moved(), e.type], [[1, 0, 1, 0], 'enhancedNatural']);
  check('and has a name of its own', (note('{ac.enhancedNatural += 1}'), moved()), [1, 0, 1, 0]);

  note('{ac.natural += 2} {ac.natural += 3}');
  check('two natural armor bonuses do not stack', moved(), [3, 0, 3, 0]);
  note('{ac.dodge += 1} {ac.dodge += 1}');
  check('two dodge bonuses do', moved(), [2, 2, 0, 2]);
  note('{ac.natural += 2 up to ' + (base[0] + 1) + '}');
  check('with a limit, measured on each armour class it reaches', moved(), [1, 0, 1, 0]);
  check('offered as places to send a bonus',
    ['ac.natural', 'ac.deflection', 'ac.dodge', 'ac.armor', 'ac.enhancedNatural'].every((n) => c.forwardTargets().list.some((t) => t.name === n)), true);

  // A sheet saved while a natural armor bonus to "every armour class" reached
  // touch AC opens with touch put right, and nothing hidden to make up for it.
  note('{ac += 2 as natural} {ac += 1 as deflection}');
  const now = at();
  const old = JSON.parse(JSON.stringify(c.toJSON()));
  old.corrections = old.corrections.filter((x) => x !== 'typed-ac-reach');
  old.defenses.touch += 2;
  old.defenses.cmd -= 1;
  const o = new Character(old);
  check('an older sheet loses the natural armor on touch AC and gains the deflection on CMD',
    [[o.data.defenses.ac, o.data.defenses.touch, o.data.defenses.flatFooted, o.data.defenses.cmd], o.offsets['defenses.touch']], [now, 0]);
  check('with nothing hidden in CMD either', o.offsets['defenses.cmd'], 0);
  const again = new Character(JSON.parse(JSON.stringify(o.toJSON())));
  check('and stays so', [again.data.defenses.touch, again.data.defenses.cmd, again.offsets['defenses.touch'], again.offsets['defenses.cmd']], [now[1], now[3], 0, 0]);
  c.set('formulaNotes', '');
}

console.log('maneuvers -- known and readied are two ticks, and the counts allowed come from sources');
{
  const c = new Character(blankDocument({ name: 'Initiator', level: 6 }));
  const P = 'maneuvers.disciplines.0';
  c.set('maneuvers.disciplines', [{
    name: 'Homebrew Way', known: ['Strike One', 'Strike Two', 'Guard Stance'],
    custom: [
      { level: 1, kind: 'maneuver', name: 'Strike One', type: 'Strike' }, { level: 1, kind: 'maneuver', name: 'Strike Two', type: 'Strike' },
      { level: 1, kind: 'maneuver', name: 'Strike Three', type: 'Strike' }, { level: 1, kind: 'stance', name: 'Guard Stance', type: 'Stance' },
    ],
    notes: {},
  }]);
  const d = () => c.data.maneuvers.disciplines[0];
  const k = () => c.data.maneuvers.calc;
  const flags = (name) => { const e = d().entries.find((x) => x.name === name); return [e.known, e.readied]; };

  // A discipline from before the second tick: one tick meant both.
  check('everything known on an older discipline is readied', [d().knownManeuvers, d().readiedManeuvers, d().knownStances, 'readied' in d()], [2, 2, 1, false]);
  const will = () => c.data.saves.will.total;
  const base = will();
  c.setManeuverNote(P, 'Strike One', '{saves.will += 2}');
  c.setManeuverNote(P, 'Guard Stance', '{saves.will += 1}');
  check('and its bonuses apply as they did', will() - base, 3);

  c.readyManeuver(P, 'Strike One', false);
  check('unreadying one writes the list, the rest staying readied', [d().readied, flags('Strike One'), flags('Strike Two')], [['Strike Two'], [true, false], [true, true]]);
  check('known and not readied: its bonus waits; the stance\u2019s goes by known', will() - base, 1);
  c.readyManeuver(P, 'Strike One', true);
  check('readied again', [flags('Strike One'), will() - base], [[true, true], 3]);

  c.toggleManeuver(P, 'Strike Three', true);
  check('a maneuver newly known is not readied yet', [flags('Strike Three'), d().knownManeuvers, d().readiedManeuvers], [[true, false], 3, 2]);
  c.readyManeuver(P, 'Never Heard Of It', true);
  check('one that is not known cannot be readied', d().readied.includes('Never Heard Of It'), false);
  c.toggleManeuver(P, 'Strike One', false);
  check('forgetting one unreadies it', [flags('Strike One'), d().readied.includes('Strike One'), will() - base], [[false, false], false, 1]);
  c.readyManeuver(P, 'Guard Stance', true);
  check('a stance is known, never on the readied list', [flags('Guard Stance'), d().readiedManeuvers, d().readied], [[true, true], 1, ['Strike Two']]);
  c.undoPlay();
  c.undoPlay();
  check('each tick is undone like any other', flags('Strike One'), [true, true]);

  // How many are allowed: a row per source, each a number or a formula.
  check('no sources: the totals typed on the tab, and no limit on readied',
    [k().possibleManeuvers, k().possibleReadied, k().possibleStances, k().over], [0, 0, 0, { known: true, stances: true, readied: false }]);
  c.listAdd('maneuvers.sources', { name: 'Warder', known: 'level', readied: 4, stances: 2 });
  c.listAdd('maneuvers.sources', { name: 'Feat', known: 1, readied: 0, stances: 0 });
  check('the sources add up', [k().possibleManeuvers, k().possibleReadied, k().possibleStances], [7, 4, 2]);
  check('a formula shows what it came to', [c.data.maneuvers.sources[0].knownNum, c.data.maneuvers.sources[0].knownError], [6, null]);
  c.set('maneuvers.possibleManeuvers', 2);
  c.set('maneuvers.possibleReadied', 1);
  check('with the tab\u2019s own boxes as the rest', [k().possibleManeuvers, k().possibleReadied, k().legal], [9, 5, true]);
  c.set('maneuvers.possibleManeuvers', 'level - 4');
  check('the last row takes a formula too', [k().possibleManeuvers, k().other.known], [9, { value: 2, error: null }]);
  c.set('maneuvers.possibleStances', 'no.such.name +');
  check('one that does not work out counts for nothing and says so', [k().possibleStances, typeof k().other.stances.error], [2, 'string']);
  c.set('maneuvers.possibleStances', 0);
  c.set('maneuvers.possibleManeuvers', 2);
  c.set('maneuvers.possibleReadied', 0);
  c.setItem('maneuvers.sources', 0, 'readied', 1);
  check('more readied than allowed is over the limit', [k().readied, k().possibleReadied, k().over.readied, k().legal], [2, 1, true, false]);
  c.setItem('maneuvers.sources', 0, 'readied', 'no.such.name +');
  check('a count that does not work out counts for nothing and says so',
    [k().possibleReadied, typeof c.data.maneuvers.sources[0].readiedError], [0, 'string']);
  c.setItem('maneuvers.sources', 0, 'readied', 4);

  const saved = JSON.parse(JSON.stringify(c.toJSON()));
  check('saved: the ticks and the rows, none of the working',
    [saved.maneuvers.disciplines[0].readied.length, saved.maneuvers.sources.map((s) => Object.keys(s).sort().join()), 'entries' in saved.maneuvers.disciplines[0]],
    [2, ['known,name,readied,stances', 'known,name,readied,stances'], false]);
  const again = new Character(saved);
  check('and reopened the same', [again.data.maneuvers.calc.readied, again.data.maneuvers.calc.possibleManeuvers, again.data.saves.will.total], [k().readied, k().possibleManeuvers, will()]);
}

console.log('spells per day take bonuses: {vancian.<class>.slots.<level> += …}');
{
  const c = new Character(blankDocument({ id: 'zz-slots', name: 'Slots', level: 10 }));
  for (let i = 0; i < 10; i += 1) c.set(`progression.levels.${i}.classes`, ['Wizard']);
  c.set('statsBuild.int.pointBuy', 18);
  c.listAdd('vancian.classes', {
    name: 'Wizard', slotType: 'Wizard', stat: 'Int', stat2: '', prep: 'prepared', source: 'arcane', casterLevelOverride: null, concentration: null,
    spells: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((level) => ({ level, perDay: null, known: null })),
  });
  const w = () => c.data.vancian.classes.at(-1);
  const at = (level) => w().spells.find((s) => s.level === level);
  const note = (text) => { c.set('formulaNotes', text); return c.contributions.entries.at(-1); };
  const plain = w().spells.map((s) => s.slots);
  const first = at(1);
  check('a wizard 10 has 1st-level slots from the table and the stat', [first.base > 0, first.slots, first.slotsForwarded], [true, first.base + first.abilityBonus, 0]);

  // A ring of wizardry doubles the table's 1st-level slots, not the stat's.
  const ring = note('Ring of Wizardry I {vancian.wizard.slots.1 += target.base}');
  check('a bonus reading the table\u2019s slots doubles them', [at(1).slots, at(1).slotsForwarded, ring.error], [plain[1] + first.base, first.base, null]);
  c.recompute(); c.recompute();
  check('and holds still', at(1).slots, plain[1] + first.base);
  check('the other levels are as they were', w().spells.filter((s) => s.level !== 1).map((s) => s.slots), plain.filter((_, i) => i !== 1));
  check('the day\u2019s total counts it', w().totalPerDay, plain.reduce((t, n) => t + (n || 0), 0) + first.base);
  check('target alone is the slots before bonuses', (note('{vancian.wizard.slots.2 += target}'), at(2).slots), plain[2] * 2);

  note('{vancian.wizard.slots += 1}');
  const reached = plain.map((n, i) => (n === null || at(i).atWill ? n : n + 1));
  check('every level the class casts at once', w().spells.map((s) => s.slots), reached);
  check('a level it cannot cast yet gets none', [plain[9], at(9).slots, at(9).slotsForwarded], [null, null, 0]);

  note('{vancian.wizard.slots.3 -= 20}');
  check('never below none', at(3).slots, 0);
  note('{vancian.wizard.slots.1 += 2 up to 5}');
  check('with a limit', at(1).slots, Math.max(plain[1], 5));

  c.setItem(`vancian.classes.${c.data.vancian.classes.length - 1}.spells`, 1, 'perDay', 3);
  note('{vancian.wizard.slots.1 += 4}');
  check('a number typed over the slots is the whole answer', [at(1).slots, at(1).slotsForwarded], [3, 0]);
  c.setItem(`vancian.classes.${c.data.vancian.classes.length - 1}.spells`, 1, 'perDay', null);
  check('cleared, the bonus counts again', at(1).slots, plain[1] + 4);

  const names = c.forwardTargets().list.map((t) => t.name);
  check('the slots are offered as places to send a bonus',
    [names.includes('vancian.wizard.slots.1'), names.includes('vancian.wizard.slots'), names.includes('vancian.wizard.cl')], [true, true, true]);
  const again = new Character(JSON.parse(JSON.stringify(c.toJSON())));
  check('and survive a save and reload', again.data.vancian.classes.at(-1).spells.find((s) => s.level === 1).slots, plain[1] + 4);
  c.set('formulaNotes', '');
}

console.log('a character begun here has the ABP deflection bonus in its CMD');
{
  const made = (level) => new Character(blankDocument({ id: 'zz-cmd', name: 'CMD', level }));
  const c = made(10);
  check('CMD matches touch AC, with nothing hidden',
    [c.data.defenses.cmd, c.data.defenses.touch, c.offsets['defenses.cmd']], [12, 12, 0]);
  check('and at 20th', [made(20).data.defenses.cmd, made(20).offsets['defenses.cmd']], [15, 0]);
  check('nothing to add below the first deflection bonus', [made(3).data.defenses.cmd, made(3).offsets['defenses.cmd']], [10, 0]);

  // One begun before the fix was saved with a CMD of 10 and the difference hidden.
  const old = JSON.parse(JSON.stringify(c.toJSON()));
  old.corrections = old.corrections.filter((x) => x !== 'blank-cmd-deflection');
  old.defenses.cmd -= 2;
  old.defenses.ffCmd -= 2;
  const o = new Character(old);
  check('an older one opens with the bonus counted', [o.data.defenses.cmd, o.offsets['defenses.cmd']], [12, 0]);
  const again = new Character(JSON.parse(JSON.stringify(o.toJSON())));
  check('and stays there', [again.data.defenses.cmd, again.offsets['defenses.cmd']], [12, 0]);

  // Leveled since: the missing bonus is the one from the level it was made at.
  const grown = structuredClone(old);
  grown.identity.level = 20;
  const g = new Character(grown);
  check('one made at 10th and now 20th', [g.data.defenses.cmd, g.offsets['defenses.cmd']], [15, 0]);

  // A workbook's CMD keeps whatever its own sheet added or took off.
  const book = structuredClone(old);
  book.source = { ...book.source, kind: 'workbook' };
  check('a converted workbook is left alone', new Character(book).offsets['defenses.cmd'], -2);
  // And a difference that is no deflection bonus is not this.
  const odd = structuredClone(old);
  odd.defenses.cmd -= 5;
  check('nor is a difference the ladder never gives', new Character(odd).offsets['defenses.cmd'], -7);
}

console.log('AC penalties reach CMD, and flat-footed CMD loses a dodge bonus wherever it came from');
{
  const c = new Character(blankDocument({ id: 'zz-acpen', name: 'Pen', level: 3 }));
  const d = () => c.data.defenses;
  const at = () => [d().ac, d().touch, d().flatFooted, d().cmd, d().ffCmd];
  const base = at();
  const note = (text) => { c.set('formulaNotes', text); return c.contributions.entries.at(-1); };
  const moved = () => at().map((v, i) => v - base[i]);

  check('a penalty to every armour class reaches CMD too', (note('{ac -= 2}'), moved()), [-2, -2, -2, -2, -2]);
  check('whatever its type', (note('{ac -= 1 as natural}'), moved()), [-1, 0, -1, -1, -1]);
  check('an untyped bonus still does not', (note('{ac += 2}'), moved()), [2, 2, 2, 0, 0]);
  check('a penalty to one armour class stays there', (note('{ac.touch -= 2}'), moved()), [0, -2, 0, 0, 0]);

  check('a dodge bonus from a formula is lost from flat-footed CMD', (note('{ac += 2 as dodge}'), moved()), [2, 2, 0, 2, 0]);
  check('by its own name too', (note('{ac.dodge += 1}'), moved()), [1, 1, 0, 1, 0]);
  check('a deflection bonus is kept', (note('{ac.deflection += 1}'), moved()), [1, 1, 1, 1, 1]);
  note('{ac.dodge += 1}');
  c.set('defenses.uncannyDodge', true);
  check('uncanny dodge keeps the dodge bonus on flat-footed CMD', moved()[4], 1);
  c.set('defenses.uncannyDodge', false);
  {
    c.set('formulaNotes', '');
    c.listAdd('equipment.gear', { name: 'Ring of Evasion', bonuses: [{ target: 'ac', value: 1, type: 'Dodge' }] });
    check('and so with a gear row\u2019s dodge bonus', moved(), [1, 1, 0, 1, 0]);
    c.set('equipment.gear', c.data.equipment.gear.slice(0, -1));
  }

  // A sheet saved before a penalty reached CMD opens with CMD put right.
  note('{ac -= 2}');
  const now = at();
  const old = JSON.parse(JSON.stringify(c.toJSON()));
  old.corrections = old.corrections.filter((x) => x !== 'ac-penalty-cmd');
  old.defenses.cmd += 2;
  const o = new Character(old);
  check('an older sheet takes the penalty on CMD, with nothing put in Other',
    [o.data.defenses.cmd, o.data.defenses.ffCmd, o.offsets['defenses.cmd']], [now[3], now[4], 0]);
  const again = new Character(JSON.parse(JSON.stringify(o.toJSON())));
  check('and stays so', [again.data.defenses.cmd, again.offsets['defenses.cmd']], [now[3], 0]);

  // A companion's "every armour class" follows the type as the character's does.
  c.set('formulaNotes', '');
  const b = c.data.animalCompanion?.[0];
  if (b) {
    b.name = 'Rex';
    c.recompute();
    const lands = (text) => note(text).lands.map((k) => k.split('.').pop()).sort();
    check('a natural armor bonus to a companion\u2019s armour classes skips touch', lands('{animalCompanion.ac += 2 as natural}'), ['flatFooted', 'total']);
    check('a dodge bonus skips flat-footed', lands('{animalCompanion.ac += 1 as dodge}'), ['total', 'touch']);
    check('an untyped one reaches all three', lands('{animalCompanion.ac += 1}'), ['flatFooted', 'total', 'touch']);
  } else {
    check('a blank character has an animal companion row to test with', !!b, true);
  }
  c.set('formulaNotes', '');
}

console.log('a character begun here starts with no hit points nothing granted');
{
  const c = new Character(blankDocument({ id: 'zz-hp', name: 'HP', level: 10 }));
  check('none in Other, none in the total', [c.offsets['hp.total'], c.data.hp.total], [0, 0]);

  // One begun before was given 6 a level, and still has them in Other.
  const old = (other, kind = 'blank') => {
    const doc = JSON.parse(JSON.stringify(c.toJSON()));
    doc.corrections = doc.corrections.filter((x) => x !== 'blank-hp-other');
    doc.source = { ...doc.source, kind };
    doc.hp.total += other;
    return new Character(doc);
  };
  const o = old(60);
  check('an older one opens with them cleared', [o.offsets['hp.total'], o.data.hp.total], [0, 0]);
  {
    const doc = JSON.parse(JSON.stringify(c.toJSON()));
    doc.corrections = doc.corrections.filter((x) => x !== 'blank-hp-other');
    doc.hp.total += 60;
    doc.hp.current = 52;
    check('and current hit points come down with them: 8 down before, 8 down after', new Character(doc).data.hp.current, -8);
  }
  const again = new Character(JSON.parse(JSON.stringify(o.toJSON())));
  check('and stays so', [again.offsets['hp.total'], again.data.hp.total], [0, 0]);
  check('one made at a lower level and leveled since', old(12).offsets['hp.total'], 0);
  check('an amount the player took off is theirs', old(-520).offsets['hp.total'], -520);
  check('and so is one that is no number of sixes', old(25).offsets['hp.total'], 25);
  check('a converted workbook keeps what its sheet added', old(60, 'workbook').offsets['hp.total'], 60);
  const typed = new Character(JSON.parse(JSON.stringify(o.toJSON())));
  typed.setOffset('hp.total', 18);
  const kept = new Character(JSON.parse(JSON.stringify(typed.toJSON())));
  check('an amount added after is kept, sixes or not', [typed.hpState.max, kept.offsets['hp.total'], kept.hpState.max], [18, 18, 18]);
}

console.log('a magic sphere may have a caster level of its own');
{
  const c = new Character(blankDocument({ id: 'zz-spherecl', name: 'Shifter', level: 8 }));
  c.set('classes', [{ name: 'Shifter' }]);
  c.listAdd('training.magic.classes', { name: 'Shifter', type: 'Mid', classLevelsOverride: 8, levels: [] });
  const m = () => c.data.training.magic;
  const row = (name) => m().sphereRows.find((r) => r.sphere === name);
  const global = [m().globalCL, m().globalDC];
  check('a mid-caster of 8 levels casts at 6', global[0], 6);
  c.setSphereBonus('magic', 'Alteration', 'clBase', 8);
  check('a caster level written for a sphere stands in for it', [row('Alteration').cl, row('Alteration').dc], [8, global[1] + 1]);
  check('and for that sphere alone', [row('Dark').cl, row('Dark').dc, m().globalCL], [global[0], global[1], global[0]]);
  c.setSphereBonus('magic', 'Alteration', 'clBase', 'class.shifter.level');
  check('a formula too', [row('Alteration').cl, row('Alteration').clBaseNum, row('Alteration').clBaseError], [8, 8, null]);
  c.setSphereBonus('magic', 'Alteration', 'clBonus', 1);
  c.set('formulaNotes', '{sphere.alteration.cl += 2}');
  check('bonuses to the sphere still add', [row('Alteration').cl, row('Alteration').dc], [11, global[1] + 1 + 1]);
  c.set('formulaNotes', '');
  c.setSphereBonus('magic', 'Alteration', 'clBonus', 0);
  check('formulas read it', c.scope().sphere.alteration.cl, 8);
  check('the Formulas tab lists it', c.audit().find((r) => r.id === 'sphere-magic-alteration-clBase')?.name, 'Alteration CL =');
  c.setSphereBonus('magic', 'Alteration', 'clBase', 'no.such.name +');
  check('one that does not work out is left out and says so', [row('Alteration').cl, typeof row('Alteration').clBaseError], [global[0], 'string']);
  c.setSphereBonus('magic', 'Alteration', 'clBase', 8);
  const again = new Character(JSON.parse(JSON.stringify(c.toJSON())));
  check('it is kept in the file', again.data.training.magic.sphereRows.find((r) => r.sphere === 'Alteration').cl, 8);
  c.setSphereBonus('magic', 'Alteration', 'clBase', '');
  check('blank follows the character again', [row('Alteration').cl, row('Alteration').clBaseNum], [global[0], null]);
  c.setSphereBonus('magic', 'Alteration', 'clBase', 0);
  check('and so does 0', row('Alteration').cl, global[0]);
}

console.log('groups of skills are destinations: Knowledge skills, and skills with no ranks');
{
  const c = new Character(blankDocument({ id: 'zz-skillgroups', name: 'Groups', level: 5 }));
  c.set('skills', [
    { name: 'Knowledge', spec: 'Arcana', abilities: ['Int'], rankSources: { bought: 2, gear: false, other: false }, ranksOffset: 0 },
    { name: 'Knowledge', spec: 'Nature', abilities: ['Int'], rankSources: { bought: 0, gear: false, other: false }, ranksOffset: 0 },
    { name: 'Climb', abilities: ['Str'], rankSources: { bought: 0, gear: false, other: false }, ranksOffset: 0 },
    { name: 'Stealth', abilities: ['Dex'], rankSources: { bought: 3, gear: false, other: false }, ranksOffset: 0 },
  ]);
  const bonus = () => c.data.skills.map((s) => s.bonus);
  const base = bonus();
  const moved = () => bonus().map((v, i) => v - base[i]);
  check('the test skills have the ranks given', c.data.skills.map((s) => s.totalRanks), [2, 0, 0, 3]);
  c.set('formulaNotes', '{skill.knowledge += 2}');
  check('a bonus to every Knowledge skill', moved(), [2, 2, 0, 0]);
  c.set('formulaNotes', '{skill.untrained += 1}');
  check('a bonus to every skill with no ranks', moved(), [0, 1, 1, 0]);
  c.setItem('skills', 2, 'rankSources.bought', 1);
  check('which a skill leaves when it gains a rank', [c.data.skills[2].totalRanks, c.data.skills[2].bonus - base[2] - 1 - (c.data.skills[2].classSkill ? 3 : 0)], [1, 0]);
  c.setItem('skills', 2, 'rankSources.bought', 0);
  check('and joins again without one', moved(), [0, 1, 1, 0]);
  const names = c.forwardTargets().list.filter((t) => /^skill\.(knowledge|untrained)$/.test(t.name)).map((t) => [t.name, t.label, t.family.length]);
  check('both are listed with what they reach', names, [['skill.knowledge', 'Every Knowledge skill', 2], ['skill.untrained', 'Every skill with no ranks', 2]]);
  c.set('formulaNotes', '');
}

console.log('a bonus type of the player\u2019s own, on a gear row and on a buff');
{
  const { bonusTypeCell } = await import('../app/js/ui/rows.js');
  const { isCustomBonusType, CUSTOM_BONUS_TYPE, GEAR_BONUS_TYPES } = await import('../app/js/rules.js');
  const c = new Character(blankDocument({ id: 'zz-owntype', name: 'Types', level: 5 }));
  const str = () => c.data.abilities.str.tempScore;
  const base = str();
  c.listAdd('equipment.gear', { name: 'A', bonuses: [{ target: 'str.temp', value: 2, type: 'Bloodrage' }] });
  c.listAdd('equipment.gear', { name: 'B', bonuses: [{ target: 'str.temp', value: 4, type: 'bloodrage' }] });
  check('two gear bonuses of one custom type do not stack', str() - base, 4);
  const last = c.data.equipment.gear.length - 1;
  c.setItem('equipment.gear', last, 'bonuses.0.type', 'Fury');
  check('two of different custom types do', str() - base, 6);

  check('the picker has every type the sheet knows', ['Racial', 'Trait'].every((t) => GEAR_BONUS_TYPES.includes(t)), true);

  const buff = (o) => ({ name: '', on: true, type: '', rounds: '', attack: 0, damage: 0, ac: 0, saves: 0, skills: 0, initiative: 0, note: '', bonuses: [], ...o });
  c.data.buffs = [buff({ name: 'One', type: 'Fury', attack: 2 }), buff({ name: 'Two', type: 'fury', attack: 3 }), buff({ name: 'Three', type: 'Zeal', attack: 1 })];
  c.recompute();
  check('buffs of one custom type take the largest, another type adds', c.conditionState.delta.melee, 3 + 1);

  check('a type the table knows is not custom, by key or by name', [isCustomBonusType('morale'), isCustomBonusType('Natural Armor'), isCustomBonusType(''), isCustomBonusType('Fury')],
    [false, false, false, true]);
  const options = [['morale', 'Morale'], ['luck', 'Luck']];
  const picker = bonusTypeCell('buffs', 0, 'type', 'morale', options, 'Untyped');
  check('a known type is a picker that ends in Custom', [picker.startsWith('<select'), picker.includes(`value="${CUSTOM_BONUS_TYPE}"`)], [true, true]);
  const own = bonusTypeCell('buffs', 0, 'type', 'Fury <b>', options, 'Untyped');
  check('a custom one is text to rename, escaped', [own.startsWith('<input type="text"'), own.includes('value="Fury &lt;b&gt;"'), own.includes('data-item="buffs|0|type"')], [true, true, true]);
}

console.log('a manifesting class may count another class\u2019s levels, as a casting class does');
{
  const c = new Character(blankDocument({ id: 'zz-prc', name: 'Prestige', level: 10 }));
  c.set('classes', [{ name: 'Psion', levelsOverride: 6 }, { name: 'Cerebremancer', levelsOverride: 4 }]);
  c.listAdd('psionics.classes', { name: 'Psion', stat: 'Int', stat2: '', curveTotal: 343, manifesterLevelOverride: null, powers: [] });
  const p = () => c.data.psionics.classes[0];
  const own = [p().manifesterLevel, p().basePoints];
  check('alone, six levels of the class', own[0], 6);
  c.setItem('psionics.classes', 0, 'manifesterLevelOverride', 'class.psion.level + class.cerebremancer.level');
  check('with the other class counted, ten: level and power points', [p().manifesterLevel, p().manifesterLevelError, p().basePoints > own[1]], [10, null, true]);
  c.setItem('psionics.classes', 0, 'manifesterLevelOverride', 'manifester.psion.level + 2');
  check('its own level in the box is the Planner\u2019s, so it does not climb', [p().manifesterLevel, new Character(JSON.parse(JSON.stringify(c.toJSON()))).data.psionics.classes[0].manifesterLevel], [8, 8]);
  check('the Formulas tab lists it', c.audit().find((r) => r.id === 'psionic-0-manifester-level')?.name, 'Psion manifester level');
  c.setItem('psionics.classes', 0, 'manifesterLevelOverride', 'no.such.name +');
  check('one that does not work out follows the Planner and says so', [p().manifesterLevel, typeof p().manifesterLevelError], [6, 'string']);
  c.setItem('psionics.classes', 0, 'manifesterLevelOverride', 4);
  check('a number still pins it', p().manifesterLevel, 4);
}

console.log('a spell or power list put in order');
{
  const c = new Character(blankDocument({ id: 'zz-sort', name: 'Sorted', level: 10 }));
  c.set('vancian.prepared', [
    { prepUsed: '', classLevel: 'Wiz 3', name: 'Fireball', used: 1 },
    { prepUsed: '', classLevel: 'Wiz 1', name: 'Shield' },
    { prepUsed: '', classLevel: 'Clr 1', name: 'Bless' },
    { prepUsed: 'Scrolls', classLevel: '', name: '' },
    { prepUsed: '', classLevel: 'Wiz 2', name: 'Web' },
    { prepUsed: '', classLevel: 'Wiz 10', name: 'Zenith' },
    { prepUsed: '', classLevel: '', name: 'Alarm' },
  ]);
  const names = () => c.data.vancian.prepared.map((r) => r.name || `[${r.prepUsed}]`);
  check('by level, then class, then name, each side of a heading on its own',
    [c.sortCastingList('vancian.prepared', 'level'), names()], [true, ['Bless', 'Shield', 'Fireball', '[Scrolls]', 'Alarm', 'Web', 'Zenith']]);
  check('a row keeps what it had spent', c.data.vancian.prepared.find((r) => r.name === 'Fireball').used, 1);
  check('already in order, nothing moves', c.sortCastingList('vancian.prepared', 'level'), false);
  check('by name', [c.sortCastingList('vancian.prepared', 'name'), names()], [true, ['Bless', 'Fireball', 'Shield', '[Scrolls]', 'Alarm', 'Web', 'Zenith']]);
  check('Undo takes it back', [c.undo(), names().slice(0, 3)], ['Sorted by name', ['Bless', 'Shield', 'Fireball']]);
  check('an unknown order is refused', c.sortCastingList('vancian.prepared', 'school'), false);

  c.listAdd('psionics.classes', { name: 'Psion', stat: 'Int', stat2: '', curveTotal: 343, manifesterLevelOverride: 10, powers: [
    { name: 'Energy Ray', level: '1' }, { name: 'Detect Psionics', level: '0' }, { name: 'Body Adjustment', level: '3' }, { name: 'Astral Construct', level: '1' },
  ] });
  c.sortCastingList('psionics.classes.0.powers', 'level');
  check('powers by level, then name', c.data.psionics.classes[0].powers.map((w) => w.name), ['Detect Psionics', 'Astral Construct', 'Energy Ray', 'Body Adjustment']);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
