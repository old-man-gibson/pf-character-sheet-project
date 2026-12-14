/**
 * The Character class -- the live character model.
 *
 * Responsibilities:
 *   1. Hold the imported character data.
 *   2. Recompute derived stats whenever an input changes.
 *   3. Expose a flat, read-only scope that player-authored formulas evaluate
 *      against (see scope.js).
 *
 * ## Reconciliation
 *
 * The source spreadsheets compute many totals through Google-only formulas
 * (ARRAYFORMULA/FILTER) that do not survive an .xlsx export, and through gear
 * and Automatic Bonus Progression tables spread over several tabs. Rather than
 * guess at those, the model computes each derived stat from the parts it can
 * see and stores the difference against the sheet's own value as an `offset`.
 *
 * offset = sheetValue - computedFromVisibleParts
 *
 * So on import every number matches the Google Sheet exactly, and when you
 * raise Con by 2 the Fortitude save still moves by exactly +1. The offset is
 * visible and editable in the UI, which keeps the "where did this number come
 * from" question answerable instead of hidden in a formula. See reconcile.js.
 *
 * ## Where the work lives
 *
 * The domain passes are modules under `model/`, each taking the model as its
 * first argument. This class keeps the state, the order the passes run in, and
 * a one-line delegation per method, so `model.tablePlay(id)` still means what
 * it always did while the eight hundred lines behind it live with the rest of
 * the cardcasting rules. A `#name` delegation is still private: the stub is
 * the class's, the body is the module's.
 */

import {
  BLANK_HP_PER_LEVEL, DERIVED, FORWARD_BY_DERIVED, abilityMod, abpDefence, armorParts,
  flatFootedCmd, isClassSkill, iterativeAttacks, savedBefore, skillTotal, statMod,
} from '../rules.js';
import { freeBackgroundSkills, occupationSkills, specialtyInPlay } from './campaign.js';
import {
  addAbilityColumn, applyMythic, attunementUnlocked, pointBuySummary, pointBuyTable, refreshAbilities,
  removeAbilityColumn, setBuild, setMythicPick, setPick,
} from './abilities.js';
import { breakdown } from './breakdown.js';
import { shapeLevelUpFeats } from './feats.js';
import { normalise, toDocument } from './document.js';
import { migrateDocument } from './migrations.js';
import {
  addSystemTab, addSystemTabColumn, hideTab, listAdd, listAt, listMove, listMoveInto, listMoveTo, listRemove, sortCastingList,
  moveTab, removeSystemTab, removeSystemTabColumn, renameSkill, renameSystemTab, resetTabOrder, sessionDefaultTabs,
  setItem, setTabColor, setTabName, setTabOrder, setValue, setViewMode, showTab, systemTabsInUse,
  tabColor, tabName, tabOrder,
  taggedSystemTabs, toggleClassSystem, toggleProficiency, viewMode,
} from './edit.js';
import { emit, subscribe } from './events.js';
import {
  markUndo, undo, undoLabel, undoLast, undoPlay, clearUndo, playAction, playActions, clearPlayActions,
  redoLabel, redoLast, undoState, adoptUndoState,
} from './undo.js';
import {
  addClassFeatureColumn, addClassFeatureColumnOptions, addClassFeatureNote,
  addClassFeatureRuleGroup, addAligned, addAlignedGain, addProgressionTrack, alignedSteps, applyGestalt, classFeatureColumnOptions,
  classFeatureColumnOptionsChosen, classFeatureDue, classFeatureNoteLevel, classFeatureNotes,
  classFeatureNotesInCell, classFeatureNoteSuggestions, addClassFeatureNoteFromPack, classFeatureParked, moveClassFeatureNote,
  classFeatureColumnWidth, classFeatureGroupOrder, moveClassFeatureColumn, moveClassFeatureGroup,
  blockClassName, classFeatureRows,
  classFeatureRuleGroups, classLevelAt, classLevelCount, classLevelsIn, classNames,
  featureGroup, fillProgressionTrack, grantingGroups, plannerHasClass, progressionClasses,
  removeClassFeatureColumn, removeClassFeatureColumnOptions, removeClassFeatureNote,
  removeAligned, removeAlignedGain, removeClassFeatureGroup, removeClassFeatureRuleGroup, removeProgressionTrack,
  renameClassFeatureColumn, setAligned, setAlignedGain, setAlignedPick,
  setClassFeature, setClassFeatureColumnOptions, setClassFeatureColumnRule, setClassFeatureNote,
  setClassFeatureRuleGroup, setColumnWidth, setProgressionClass,
} from './progression.js';
import {
  acceptSourceDiffs, audit, diffFromSource, forgetSheetCasting, formulaProblems, offsetError, offsetOf,
  offsetSource, orphans, reconcile, resolveOffsets, setOffset,
} from './reconcile.js';
import {
  characterScope, forwardTargets, forwarded, forwardedInto, forwardedLostFlatFooted, forwardedSplit, forwardsEarly, gearItemBonuses,
  proseSources, renderProse, resolveInlineNames, scopeNames, secondPass, trackerScope,
} from './scope.js';
import {
  addCustomization, applyBudget, blendedClasses, casterLevel, checkCustomizationBases, customizationFor,
  ownClassLevels, pairBlended, recomputeCustomizations, recomputeSphereRows, recomputeTraining,
  setTalentEntry, blankTalentNotes, fillTalentNotes, setAltTrainingPick, altTrainingLookup,
  removeCustomization, setBlended, setBlendedSkill, setCustomizationActive, setGuileBlend, setPoolReach, setCustomizationRule, setSphereBonus,
  setCustomizationSpec, sphereRanksBySkill, sphereTalentKnowledge, sphereTally,
} from './spheres.js';
import { blankNotes, fillNotes, fillShownNotes } from './note-fill.js';
import {
  addGuileClass, addGuileSphere, guileRanksBySkill, recomputeGuile, recomputeGuileSpheres,
} from './subsystems/guile.js';
import {
  recomputeEquipment, recomputeUnarmed, setGearColumns, weaponHandles,
} from './stats/attacks.js';
import {
  addDefenceColumn, applyDamage, applyHealing, applyNonlethal, availableConditions, conditionState, flowingFree,
  flowingRound, grantTempHp, healDamage, hpMax, hpState, meterSpec, meterStyle, mythicHp, removeDefenceColumn,
  resolveAcBonuses, resolveDefenceBonuses, resolveDefenceText, setMeterStyle, sizeNow, takeDamage,
} from './stats/defenses.js';
import { rest } from './rest.js';
import { addTrainingClass } from './training.js';
import { resolveSaveBonuses } from './stats/saves.js';
import {
  addWealthEntry, foldWalletIntoPurse, makeOffering, removeWealthEntry, wealthView, wealthViewOf,
} from './stats/wealth.js';
import { essenceScope, recomputeAkashic, veilScope } from './subsystems/akashic.js';
import {
  cardAttuned, cardOwner, cardRef, cardRollFormulas, cardRollSpec, cardRolls, cardSiblings, cardStatLines, cardStats, castCheck, casterFor, casterInfo,
  terrainCasting, terrainDefault, terrainFreedom, moveCard, moveManipulationPick, tableTargets, deckList,
  deckSquad, drawCards, hasDeckFeat, hasManipulation, manaPlayCheck,
  recomputeCardcasting, recomputeTable, rollFor, shareCardDice, shuffle, spellPointTracker, spendSP,
  tableBoost, tableBury, tableCard, tableDraw, tableEnd, tableExileRandom, tableInstances,
  tableKeywords, tableLog, tableMove, tableName, tableNextRound, tablePeek, tablePlay,
  tableRedraw, tableResolve, tableRetrace, tableReveal, tableRoll, tableSettle,
  tableShuffleDiscard, tableSpend, tableSquad, tableStart, tableTap, tableTrigger,
} from './subsystems/cardcasting.js';
import {
  addCompanion, applyMinionPreset, companionDamage, companionHeal, companionMaster, companionOpenSlot, companionRest,
  recomputeCompanions,
} from './subsystems/companions.js';
import { addMinionFromBlock } from './subsystems/minion-block.js';
import { cookingView } from './subsystems/cooking.js';
import { craftSkills, recomputeCrafting } from './subsystems/crafting.js';
import {
  readyManeuver, recomputeManeuvers, setManeuverField, setManeuverNote, toggleManeuver,
} from './subsystems/maneuvers.js';
import { altTrainingPrereq, altTrainingTalents, recomputeAltTraining } from './subsystems/alt-training.js';
import { psionicsNewDay, recomputePsionics } from './subsystems/psionics.js';
import {
  addDraftTechnique, draftFromTechnique, mergeTechniquesFrom, removeTechnique,
  resetDraftTechnique, selectTechnique, techniqueByName, techniqueContext, techniqueTalents,
  techniqueView,
} from './subsystems/techniques.js';
import { recomputeVancian, vancianNewDay } from './subsystems/vancian.js';
import {
  addTemplateTableColumn, moveTemplateChild, moveTemplateGroup, moveTemplateTable,
  nudgeTemplateChild, removeTemplateTableColumn,
} from './templates.js';
import {
  addSystemPool, addTracker, ensureMythicPower, isProtectedTracker, loadTrackers, missingSystemPools, moveTracker,
  recomputeBuffs, recomputeTrackers, removeTracker, seedTrackers, stepTracker, tierNow, updateTracker,
  endedText, tickBuffRounds, switchBuff,
} from './trackers.js';
import { endCombat } from './session.js';
import { featCount, recomputeLanguages, recomputeSpeeds } from './traits.js';
import { applyCarry } from './stats/carry.js';
import { logPlay, playLog } from './play-log.js';
import { casterLevelSources, toggleCountsToward } from './transparency.js';
import {
  closeWizard, setWizardStep, startWizard, toggleWizardSystem, wizardState, wizardSteps, wizardSystems,
} from './wizard.js';
import { evaluateAmount, getPath, isFormulaText, safe, setPath, skillForwardKey, skillKey } from './util.js';

/** A number of hit points as an action takes it: whole, and never below none. */
const points = (n) => Math.max(0, Math.floor(Number(n) || 0));

/** What playing a card is called, by how it was played. */
const PLAY_MODES = {
  cast: (name) => `Cast ${name}`,
  ongoing: (name) => `${name} (ongoing)`,
  trap: (name) => `Set ${name}`,
  mana: (name) => `${name} as mana`,
};

export class Character {
  /** @param {object} data  a document produced by tools/convert.py */
  constructor(data) {
    this.data = migrateDocument(structuredClone(data));
    this.listeners = new Set();

    // Values as the Google Sheet had them, kept for reconciliation and for the
    // "differs from source sheet" indicator.
    this.imported = {};
    for (const d of DERIVED) this.imported[d.key] = Number(getPath(this.data, d.key) ?? 0);
    this.imported['initiative'] = Number(this.data.hp?.initiative ?? 0);
    this.imported['hp.total'] = Number(this.data.hp?.total);
    this.imported['defenses.ffCmd'] = Number(this.data.defenses?.ffCmd ?? 0);

    this.offsets = {};
    this.ffCmdExtra = 0;
    // A document saved before bonuses read the ability scores with their
    // bonuses in (see recompute) holds totals worked out the old way, so its
    // offsets are measured the old way and the sheet is worked out again
    // after. Measured the new way, the offset would take the difference and
    // the total would never move.
    this.oldBonusOrder = savedBefore(data, 'bonus-order');
    // A document saved while the casting tradition's essence always stood in
    // the Essence Boon cell may hold a number there that never counted (a
    // workbook's own figure). The first time the tradition's essence is
    // worked out, that number is cleared (see recomputeAkashic), so the pool
    // opens where it was. A formula there was typed to be used, and is kept.
    this.oldBoonCell = savedBefore(data, 'essence-boon-cell');
    // A document saved while a blank Expanded Essence Pool box meant "up to 5
    // for a character who weaves veils" keeps that split: the first training
    // pass writes it into the box (see recomputeTraining), once the sphere
    // tally it depends on is known.
    this.oldEssenceSplit = savedBefore(data, 'tradition-essence-split');
    // A document saved while a typed bonus to "all armour classes" reached
    // all three (a natural armor bonus on touch AC) holds totals worked out
    // that way, so its offsets are measured that way and the sheet is worked
    // out again after, as for the bonus order above.
    this.oldAcReach = savedBefore(data, 'typed-ac-reach');
    // The same for a penalty to every armour class, which now reaches CMD,
    // and a typed bonus to a companion's armour classes.
    this.oldAcPenalty = savedBefore(data, 'ac-penalty-cmd');
    // A character begun here above 7th level was written with a CMD of 10,
    // without the ABP deflection bonus its touch AC had, so the difference
    // has sat in the CMD's hidden adjustment ever since (see the end of this
    // constructor).
    const blankCmd = data?.source?.kind === 'blank' && savedBefore(data, 'blank-cmd-deflection');
    // The same character was given 6 hit points a level that nothing granted,
    // and they have sat in the hit points' Other box since.
    const blankHp = data?.source?.kind === 'blank' && savedBefore(data, 'blank-hp-other');
    this.#normalise();
    this.trackers = this.#loadTrackers();
    this.#reconcile();
    this.recompute();
    // Forwarded bonuses are written in prose, so the first reconcile could not
    // see them -- and a document saved by this sheet has them in every total
    // it saved. Left there, the offset would swallow the bonus on load and the
    // sheet would add it again, so a +2 to Will would climb by 2 every time
    // the document was reopened. Now that the bonuses are known, measure once
    // more with them in the picture.
    if (this.#forwardsEarly()) {
      // ...except where the first measurement already balanced. An offset is
      // what the workbook added that this sheet cannot see; if there was
      // nothing to explain before the bonuses were counted, there is nothing
      // to explain now either, and the difference the second measurement finds
      // is the bonus itself. That is the case for a document saved before a
      // rule was written -- or before the sheet could read where it was
      // written -- and swallowing it would mean the rule never showed up at
      // all. Where the workbook *did* add something the two are genuinely
      // indistinguishable, and the second reading stands.
      //
      // Only where the stat's own sum did not move, though. A bonus forwarded
      // *at* a stat leaves its parts alone, so the first reading is a fair
      // measurement of what the workbook hid; one that lands on an ability
      // score and cascades in changes the parts themselves, so the first
      // reading was taken from stale inputs and balancing there is a
      // coincidence of magnitudes rather than evidence of anything. That
      // coincidence is easy to hit -- a −2 offset against a +2 cascade -- and
      // it cost the character the bonus on every reopen.
      const balanced = new Set(Object.entries(this.offsets)
        .filter(([, v]) => !v).map(([k]) => k));
      const bareBefore = { ...this.bare };
      this.#reconcile();
      for (const key of balanced) {
        if (this.bare[key] === bareBefore[key]) this.offsets[key] = 0;
      }
      this.recompute();
    }
    this.oldBoonCell = false;
    if (blankCmd) this.#dropBlankCmdDeflection();
    if (blankHp) this.#dropBlankHitPoints();
    if (this.oldAcReach) {
      this.oldAcReach = false;
      if ((this.contributions?.entries || []).some((e) => e.type && e.targets.some((t) => String(t).toLowerCase() === 'ac'))) this.recompute();
    }
    if (this.oldAcPenalty) {
      this.oldAcPenalty = false;
      const moved = (e) => (e.sign < 0 && e.targets.some((t) => String(t).toLowerCase() === 'ac'))
        || (e.type && e.targets.some((t) => /\.ac$/i.test(String(t))));
      if ((this.contributions?.entries || []).some(moved)) this.recompute();
    }
    if (this.oldBonusOrder) {
      this.oldBonusOrder = false;
      if (this.#forwardsEarly()) this.recompute();
    }
  }

  /**
   * Clear the hit points a begun-here character was started with: 6 a level,
   * in the Other box. What is cleared is an amount that could be that
   * leftover -- above nothing, and a whole number of sixes. A negative
   * amount, or any other figure, is the player's own and is left alone.
   */
  #dropBlankHitPoints() {
    const other = this.offsets['hp.total'];
    if (typeof other !== 'number' || other <= 0 || other % BLANK_HP_PER_LEVEL !== 0) return;
    this.offsets['hp.total'] = 0;
    // Current hit points come down with the maximum, so a character at full
    // is still at full and a wounded one is no more or less wounded.
    const hp = this.data.hp;
    if (hp && Number.isFinite(Number(hp.current)) && hp.current !== null && hp.current !== '') hp.current = Number(hp.current) - other;
    this.recompute();
  }

  /**
   * Take the missing deflection bonus out of a begun-here character's hidden
   * CMD adjustment. Nothing on such a sheet writes to that adjustment (a
   * typed one is the Misc box), so one that is exactly a deflection bonus
   * the ABP ladder gives, taken off, is that bonus and nothing else.
   */
  #dropBlankCmdDeflection() {
    const off = this.offsets['defenses.cmd'];
    if (typeof off !== 'number' || off >= 0) return;
    const given = new Set(Array.from({ length: 40 }, (_, l) => abpDefence(l + 1).abpDeflection));
    if (!given.has(-off)) return;
    this.offsets['defenses.cmd'] = 0;
    this.recompute();
  }

  /**
   * Recompute every derived value. Cheap enough to run on each keystroke.
   *
   * Twice, when a forwarded bonus asks for it. A `{saves.will += 2}` is
   * written in prose, and prose is read late -- long after the saves and AC it
   * may be aimed at have been totalled -- so the sheet is worked out, the
   * bonuses are read off it, and it is worked out again with them in hand.
   *
   * A third time only where a bonus to an ability score sits beside a bonus
   * to another early stat, and never a fourth. A bonus to an ability score
   * keeps the amount the first pass gave it. The second pass is then worked
   * out with those alone, and every other bonus aimed at an early stat is
   * read off it, so that `{ac += cha.mod}` reads the Charisma its bonuses
   * arrive at; the third pass has them all and keeps their amounts. With no
   * ability-score bonus the second pass keeps every early amount and is the
   * last. Either way no bonus reads a sheet with itself in, so none can chase
   * its own destination round a loop. A bonus aimed only at something
   * totalled after them -- a skill, a companion -- is worked out again on
   * each later pass, so that it reads the early stats with their bonuses in.
   * A character with no forwarded bonuses, or none aimed earlier than the
   * skills, costs exactly what it always did.
   */
  recompute() {
    this.contributions = null;
    // With a coin for money the purse is where it is kept.
    foldWalletIntoPurse(this.data);
    // A token for this recalculation. What a recalculation reads but never
    // writes -- the Planner's rows and the Classes table's names -- is checked
    // once per token by what caches it (plannerIndex in progression.js), not
    // on every lookup. Put back as it was after, so a recompute run inside
    // another leaves the outer one checking again.
    const outer = this.recomputing;
    this.recomputing = {};
    try {
      this.#computePass();
      if (this.#forwardsEarly()) {
        this.#computePass();
        if (this.contributions?.unsettled) this.#computePass();
      }
    } finally {
      this.recomputing = outer;
    }
    this.#emit({ type: 'recompute' });
    return this;
  }

  #computePass() {
    const c = this.data;
    // The level-up feats read their levels off their slots; see feats.js.
    shapeLevelUpFeats(c);
    this.#applyMythic();
    this.#refreshAbilities();
    // An offset written as a formula is worked out here, once per pass and
    // before anything that reads one: the hit points under applyGestalt,
    // and the derived stats below.
    this.#resolveOffsets();
    this.#applyGestalt();
    this.#resolveDefenceBonuses();
    // The load, before the AC and skills it caps; see stats/carry.js.
    applyCarry(this);

    for (const d of DERIVED) {
      // The reconciliation offset and the forwarded bonus are both flat
      // additions and are deliberately kept apart: the offset is what the
      // source workbook added and this sheet cannot see, while the forwarded
      // amount is a rule the player wrote down and can point at.
      const value = safe(() => d.compute(c), 0) + this.offsetOf(d.key)
        + this.#forwarded(FORWARD_BY_DERIVED[d.key]);
      if (d.key === 'initiative') c.hp.initiative = value;
      else setPath(c, d.key, value);
    }
    // A dodge bonus that reached CMD from a formula or a gear row is lost
    // flat-footed like one in the Dodge column, unless uncanny dodge keeps it.
    c.defenses.ffCmd = flatFootedCmd(c, this.ffCmdExtra
      + (c.defenses.uncannyDodge ? 0 : forwardedLostFlatFooted(this, 'ac.cmd')));

    c.attack.iterative = iterativeAttacks(c.attack.bab);

    this.#recomputeSpeeds();
    // A guile class blended into the sphere sides spends talents there, so its
    // ladders are known before either side is counted.
    this.#recomputeTraining();
    this.#recomputeGuile();

    // Skills: total ranks from their sources, then the bonus.
    // totalRanks = MIN(level, bought + (specialty+gear+other)*level + spheres)
    const level = Number(c.identity.level) || 0;
    // The specialty skills count only with the Specialty in play; background
    // skills (a campaign rule) replace them with background skills picked
    // for free ranks, which take no typed ranks of their own.
    const specialtyKeys = specialtyInPlay(c)
      ? new Set(Object.values(c.specialtySkills || {}).filter(Boolean)) : new Set();
    const freeBackground = freeBackgroundSkills(c);
    // An occupation's picked skills (a campaign rule) are class skills.
    const occupation = occupationSkills(c);
    const sphereRanksBySkill = this.#sphereRanksBySkill();
    // Skill spheres pay into a skill the operative chose rather than one a
    // table named, so their ranks are worked out against the martial side's
    // map: where the two land on the same row they do not stack, and the
    // overlap pays a competence bonus instead. See subsystems/guile.js.
    const guileRanks = this.#guileRanksBySkill(sphereRanksBySkill);

    // Ranks are computed before prose is evaluated, because a bonus can read
    // them via `target.ranks` ("on skills with which you are untrained").
    // No rank input is written in prose, so this ordering is safe. Computed
    // after, the first rank bought in a skill would keep the untrained
    // penalty until the next recompute.
    c.skills.forEach((s, i) => {
      const src = s.rankSources || { bought: 0, gear: false, other: false };
      const specialty = specialtyKeys.has(skillKey(s));
      const free = freeBackground.has(skillKey(s));
      const spheres = guileRanks.ranks.has(i) ? guileRanks.ranks.get(i)
        : sphereRanksBySkill.has(i) ? sphereRanksBySkill.get(i)
          : (Number(s.importedSphereRanks) || 0);

      // Bought ranks accept a plain number or a level-derived formula
      // ("level", "floor(level - 2)"), evaluated in the same sandbox as
      // the trackers.
      const r = evaluateAmount(src.bought, { level });
      // A formula buys no fewer than no ranks; a number stands as typed.
      const typed = isFormulaText(src.bought) ? Math.max(0, r.value) : r.value;
      const bought = free ? 0 : typed;
      s.boughtError = r.error;
      s.boughtResolved = bought;

      const flags = (specialty || free ? 1 : 0) + (src.gear ? 1 : 0) + (src.other ? 1 : 0);
      const capped = Math.min(level, bought + flags * level + spheres);
      if (s.ranksOffset === undefined) {
        s.ranksOffset = (Number(s.totalRanks) || 0) - capped;
      }
      s.specialtyFlag = specialty;
      // Written only when true, so a sheet that never uses background skills
      // saves exactly what it did.
      if (free) s.backgroundFree = true;
      else delete s.backgroundFree;
      if (occupation.has(skillKey(s))) s.occupationSkill = true;
      else delete s.occupationSkill;
      s.sphereRanks = spheres;
      s.totalRanks = capped + s.ranksOffset;
    });

    // What a formula may read of the sub-systems worked out below -- the
    // sphere tables, veils and essence, maneuvers, the Vancian and manifester
    // levels, power points, the deck, the companions -- is worked out once
    // here, before the prose is read, and again after it with what the prose
    // forwards to them. Worked out only after, a formula read the previous
    // recompute's figures, and on opening a sheet none at all: a bonus written
    // in terms of `pp.pool` was measured into the offset as the sheet opened
    // and added again on the first edit, so it climbed by its own size every
    // session. A bonus now reads this pass's figure from before any bonus
    // applies, which is what a bonus reads everywhere else on the sheet.
    //
    // On the second pass the bonuses aimed at the companions, the skills and
    // the rest of what is totalled after the early stats are worked out again
    // (see resolveInlineNames). The companions are the one such thing already
    // worked out by now, so they are worked out without their own bonuses
    // first -- a bonus reading the creature it lands on must not count itself
    // -- and with them straight after, before anything else reads them.
    const again = this.contributions ? secondPass(this) : {};
    this.#recomputeReadable({ bareCompanions: !!again.companions });

    // Inline names ({skill_familiarity = …}) resolve before skill misc so a
    // misc formula can read them. Their scope has no skill totals yet, which
    // is intended: skills may read names, names may not read skills, so no
    // cycle can form between the two.
    this.#resolveInlineNames({ late: !!again.late });
    if (again.companions) {
      this.#recomputeCompanions();
      if (again.names) this.#resolveInlineNames();
    }
    // The defence boxes are both a source of forwarded bonuses and a
    // destination for them, so they settle here: after the prose has been
    // read, and before the skills, which may read `dr.fire` or `immune.sleep`
    // the way they read anything else.
    this.#resolveDefenceText();
    // Each skill's total feeds the scope, so it is built here, and only when
    // a Misc is written as a formula.
    const miscScope = c.skills.some((s) => isFormulaText(s.offset)) ? this.scope() : null;

    c.skills.forEach((s, i) => {
      const primary = (s.abilities || [])[0];
      const am = statMod(c, primary, null);
      const computed = skillTotal({
        ranks: s.totalRanks,
        classSkill: isClassSkill(s),
        abilityMod: am,
        misc: 0,
        acp: s.armorPenalty ? armorParts(c).acp : 0,
      });
      if (s.importedBonus === undefined) {
        s.importedBonus = Number(s.bonus) || 0;
        s.offset = s.importedBonus - computed;
      }

      // Misc accepts an integer or a formula ("int.mod", "skill_familiarity",
      // "floor(level/2)") reading abilities, level and inline names.
      const { value: misc, error: miscError } = evaluateAmount(s.offset, miscScope);
      s.miscError = miscError;
      s.miscResolved = misc;
      // A bonus forwarded here from somewhere else on the sheet is kept beside
      // the Misc the player typed, never folded into it: the column has to go
      // on saying what was written in it, and the row has to go on adding up.
      s.forwarded = this.#forwarded(skillForwardKey(s));
      // Half the character's level, where two skill spheres (or a skill
      // sphere and a combat one) both associate themselves with this row and
      // so cannot both pay it ranks. Kept beside Misc rather than folded into
      // it for the same reason `forwarded` is: the column has to go on saying
      // what was typed in it.
      s.competence = guileRanks.competence.get(i) || 0;
      // An occupation skill that was a class skill already: +1 competence,
      // which does not stack with the sphere one.
      if (s.occupationSkill && s.classSkill) s.occupationBonus = 1;
      else delete s.occupationBonus;
      s.bonus = computed + misc + s.forwarded + Math.max(s.competence, s.occupationBonus || 0);
      s.abilityMod = am;
    });

    this.#applyBudget();
    this.#recomputeLanguages();
    this.#recomputeSphereRows();
    // After the skills, like the sphere rows above it and for the same
    // reason: every guile save DC and range is read off the ranks the loop
    // has just settled.
    this.#recomputeGuileSpheres();
    this.#recomputeEquipment();
    this.#recomputeCrafting();
    // Maneuvers first: a blank Radiant Dawn essence cell counts them.
    this.#recomputeManeuvers();
    this.#recomputeAkashic();
    this.#recomputeVancian();
    this.#recomputePsionics();
    this.#recomputeCardcasting();
    // Last of the systems: its prerequisite check reads the casting types the
    // training pass works out and the casting classes the Vancian one names.
    this.#recomputeAltTraining();
    this.#recomputeCompanions();
    this.#recomputeTrackers();
    // After the trackers and sub-systems, so a buff's formula can read them
    // ("1 + essence.shoulder" follows the essence as it is re-invested).
    this.#recomputeBuffs();
  }

  /**
   * The sub-systems a formula may read, before the prose (see #computePass),
   * in the order they read one another. Each is worked out again after the
   * prose, so what they show carries the bonuses it forwards. `bareCompanions`
   * leaves the companions without theirs.
   */
  #recomputeReadable({ bareCompanions = false } = {}) {
    this.#recomputeSphereRows();
    this.#recomputeGuileSpheres();
    this.#recomputeManeuvers();
    this.#recomputeAkashic();
    this.#recomputeVancian();
    this.#recomputePsionics();
    this.#recomputeCardcasting();
    this.#recomputeCompanions({ bare: bareCompanions });
  }

  /* ---------------- delegations ---------------- */
  //
  // Below here the class is an index. Each entry hands the model to the
  // function that does the work, in the file named above its group -- so
  // `model.tablePlay(id)` still means what it always did, and the rules behind
  // it live with the rest of the cardcasting rules. A `#name` stub is still
  // private: the class owns the name, the module owns the body.

  // events.js
  subscribe(...a) { return subscribe(this, ...a); }
  #emit(...a) { return emit(this, ...a); }

  // breakdown.js
  breakdown(...a) { return breakdown(this, ...a); }

  // reconcile.js
  #reconcile(...a) { return reconcile(this, ...a); }
  offsetOf(...a) { return offsetOf(this, ...a); }
  offsetSource(...a) { return offsetSource(this, ...a); }
  offsetError(...a) { return offsetError(this, ...a); }
  #resolveOffsets(...a) { return resolveOffsets(this, ...a); }
  setOffset(...a) { return setOffset(this, ...a); }
  diffFromSource(...a) { return diffFromSource(this, ...a); }
  acceptSourceDiffs(...a) { return acceptSourceDiffs(this, ...a); }
  forgetSheetCasting(...a) { return forgetSheetCasting(this, ...a); }
  audit(...a) { return audit(this, ...a); }
  orphans(...a) { return orphans(this, ...a); }
  formulaProblems(...a) { return formulaProblems(this, ...a); }

  // document.js
  #normalise(...a) { return normalise(this, ...a); }
  toJSON(...a) { return toDocument(this, ...a); }

  // edit.js
  set(...a) { return setValue(this, ...a); }
  /* Taking back the last structural change. `markUndo` is called by the
     operations themselves, before they touch anything; see model/undo.js. */
  markUndo(...a) { return markUndo(this, ...a); }

  undo(...a) { return undo(this, ...a); }

  undoLast(...a) { return undoLast(this, ...a); }

  clearUndo(...a) { return clearUndo(this, ...a); }

  get undoLabel() { return undoLabel(this); }

  /* Doing again what was undone, and the stacks kept across a reload. */
  redoLast(...a) { return redoLast(this, ...a); }

  get redoLabel() { return redoLabel(this); }

  undoState(...a) { return undoState(this, ...a); }

  adoptUndoState(...a) { return adoptUndoState(this, ...a); }

  /* Taking back one thing done at the table, and only that. The actions below
     run through `play`, each under the name its Undo button offers it back
     by ("Undo 5 damage"); see playAction in model/undo.js. */
  play(...a) { return playAction(this, ...a); }

  undoPlay(...a) { return undoPlay(this, ...a); }

  get playActions() { return playActions(this); }

  clearPlayActions(...a) { return clearPlayActions(this, ...a); }

  /* The play log: what happened, kept on the document; see model/play-log.js. */
  get playLog() { return playLog(this); }

  addLogNote(text) {
    const entry = logPlay(this, text, 'note');
    if (entry) this.#emit({ type: 'log' });
    return entry;
  }

  list(...a) { return listAt(this, ...a); }
  listAdd(...a) { return listAdd(this, ...a); }
  listRemove(...a) { return listRemove(this, ...a); }
  toggleProficiency(...a) { return toggleProficiency(this, ...a); }
  listMove(...a) { return listMove(this, ...a); }
  listMoveTo(...a) { return listMoveTo(this, ...a); }
  listMoveInto(...a) { return listMoveInto(this, ...a); }
  setItem(...a) { return setItem(this, ...a); }
  #renameSkill(...a) { return renameSkill(this, ...a); }
  addSystemTab(...a) { return addSystemTab(this, ...a); }
  renameSystemTab(...a) { return renameSystemTab(this, ...a); }
  removeSystemTab(...a) { return removeSystemTab(this, ...a); }
  addSystemTabColumn(...a) { return addSystemTabColumn(this, ...a); }
  removeSystemTabColumn(...a) { return removeSystemTabColumn(this, ...a); }
  viewMode(...a) { return viewMode(this, ...a); }
  setViewMode(...a) { return setViewMode(this, ...a); }
  systemTabsInUse(...a) { return systemTabsInUse(this, ...a); }
  taggedSystemTabs(...a) { return taggedSystemTabs(this, ...a); }
  toggleClassSystem(...a) { return toggleClassSystem(this, ...a); }
  sessionDefaultTabs(...a) { return sessionDefaultTabs(this, ...a); }
  tabOrder(...a) { return tabOrder(this, ...a); }
  setTabOrder(...a) { return setTabOrder(this, ...a); }
  resetTabOrder(...a) { return resetTabOrder(this, ...a); }
  showTab(...a) { return showTab(this, ...a); }
  hideTab(...a) { return hideTab(this, ...a); }
  moveTab(...a) { return moveTab(this, ...a); }
  tabColor(...a) { return tabColor(this, ...a); }
  setTabColor(...a) { return setTabColor(this, ...a); }
  tabName(...a) { return tabName(this, ...a); }
  setTabName(...a) { return setTabName(this, ...a); }

  // wizard.js
  wizardState(...a) { return wizardState(this, ...a); }
  wizardSteps(...a) { return wizardSteps(this, ...a); }
  wizardSystems(...a) { return wizardSystems(this, ...a); }
  startWizard(...a) { return startWizard(this, ...a); }
  closeWizard(...a) { return closeWizard(this, ...a); }
  setWizardStep(...a) { return setWizardStep(this, ...a); }
  toggleWizardSystem(...a) { return toggleWizardSystem(this, ...a); }

  // abilities.js
  #applyMythic(...a) { return applyMythic(this, ...a); }
  #refreshAbilities(...a) { return refreshAbilities(this, ...a); }
  get pointBuyTable() { return pointBuyTable(this); }
  pointBuySummary(...a) { return pointBuySummary(this, ...a); }
  get attunementUnlocked() { return attunementUnlocked(this); }
  setBuild(...a) { return setBuild(this, ...a); }
  addAbilityColumn(...a) { return addAbilityColumn(this, ...a); }
  removeAbilityColumn(...a) { return removeAbilityColumn(this, ...a); }
  addDefenceColumn(...a) { return addDefenceColumn(this, ...a); }
  removeDefenceColumn(...a) { return removeDefenceColumn(this, ...a); }
  setPick(...a) { return setPick(this, ...a); }
  setMythicPick(...a) { return setMythicPick(this, ...a); }

  // progression.js
  setProgressionClass(...a) { return setProgressionClass(this, ...a); }
  fillProgressionTrack(...a) { return fillProgressionTrack(this, ...a); }
  addProgressionTrack(...a) { return addProgressionTrack(this, ...a); }
  removeProgressionTrack(...a) { return removeProgressionTrack(this, ...a); }
  progressionClasses(...a) { return progressionClasses(this, ...a); }
  classNames(...a) { return classNames(this, ...a); }
  classLevelsIn(...a) { return classLevelsIn(this, ...a); }
  classLevelCount(...a) { return classLevelCount(this, ...a); }
  blockClassName(...a) { return blockClassName(this, ...a); }
  alignedSteps(...a) { return alignedSteps(this, ...a); }
  addAligned(...a) { return addAligned(this, ...a); }
  removeAligned(...a) { return removeAligned(this, ...a); }
  setAligned(...a) { return setAligned(this, ...a); }
  setAlignedPick(...a) { return setAlignedPick(this, ...a); }
  addAlignedGain(...a) { return addAlignedGain(this, ...a); }
  setAlignedGain(...a) { return setAlignedGain(this, ...a); }
  removeAlignedGain(...a) { return removeAlignedGain(this, ...a); }
  #featureGroup(...a) { return featureGroup(this, ...a); }
  #classLevelAt(...a) { return classLevelAt(this, ...a); }
  #grantingGroups(...a) { return grantingGroups(this, ...a); }
  setClassFeature(...a) { return setClassFeature(this, ...a); }
  addClassFeatureColumn(...a) { return addClassFeatureColumn(this, ...a); }
  renameClassFeatureColumn(...a) { return renameClassFeatureColumn(this, ...a); }
  classFeatureRuleGroups(...a) { return classFeatureRuleGroups(this, ...a); }
  addClassFeatureRuleGroup(...a) { return addClassFeatureRuleGroup(this, ...a); }
  setClassFeatureRuleGroup(...a) { return setClassFeatureRuleGroup(this, ...a); }
  removeClassFeatureRuleGroup(...a) { return removeClassFeatureRuleGroup(this, ...a); }
  classFeatureNotes(...a) { return classFeatureNotes(this, ...a); }
  classFeatureNoteLevel(...a) { return classFeatureNoteLevel(this, ...a); }
  classFeatureNotesInCell(...a) { return classFeatureNotesInCell(this, ...a); }
  classFeatureNoteSuggestions(...a) { return classFeatureNoteSuggestions(this, ...a); }
  addClassFeatureNoteFromPack(...a) { return addClassFeatureNoteFromPack(this, ...a); }
  moveClassFeatureNote(...a) { return moveClassFeatureNote(this, ...a); }
  addClassFeatureNote(...a) { return addClassFeatureNote(this, ...a); }
  setClassFeatureNote(...a) { return setClassFeatureNote(this, ...a); }
  removeClassFeatureNote(...a) { return removeClassFeatureNote(this, ...a); }
  setClassFeatureColumnOptions(...a) { return setClassFeatureColumnOptions(this, ...a); }
  classFeatureColumnOptions(...a) { return classFeatureColumnOptions(this, ...a); }
  classFeatureColumnOptionsChosen(...a) { return classFeatureColumnOptionsChosen(this, ...a); }
  addClassFeatureColumnOptions(...a) { return addClassFeatureColumnOptions(this, ...a); }
  removeClassFeatureColumnOptions(...a) { return removeClassFeatureColumnOptions(this, ...a); }
  setClassFeatureColumnRule(...a) { return setClassFeatureColumnRule(this, ...a); }
  classFeatureRows(...a) { return classFeatureRows(this, ...a); }
  classFeatureDue(...a) { return classFeatureDue(this, ...a); }

  classFeatureParked(...a) { return classFeatureParked(this, ...a); }

  removeClassFeatureGroup(...a) { return removeClassFeatureGroup(this, ...a); }
  classFeatureGroupOrder(...a) { return classFeatureGroupOrder(this, ...a); }
  moveClassFeatureGroup(...a) { return moveClassFeatureGroup(this, ...a); }
  moveClassFeatureColumn(...a) { return moveClassFeatureColumn(this, ...a); }
  classFeatureColumnWidth(...a) { return classFeatureColumnWidth(this, ...a); }
  setColumnWidth(...a) { return setColumnWidth(this, ...a); }
  removeClassFeatureColumn(...a) { return removeClassFeatureColumn(this, ...a); }
  #applyGestalt(...a) { return applyGestalt(this, ...a); }
  #plannerHasClass(...a) { return plannerHasClass(this, ...a); }

  // scope.js
  scope(...a) { return characterScope(this, ...a); }
  scopeNames(...a) { return scopeNames(this, ...a); }
  forwardTargets(...a) { return forwardTargets(this, ...a); }
  #forwarded(...a) { return forwarded(this, ...a); }
  #forwardedSplit(...a) { return forwardedSplit(this, ...a); }
  forwardedInto(...a) { return forwardedInto(this, ...a); }
  gearItemBonuses(...a) { return gearItemBonuses(this, ...a); }
  #resolveInlineNames(...a) { return resolveInlineNames(this, ...a); }
  proseSources(...a) { return proseSources(this, ...a); }
  renderProse(...a) { return renderProse(this, ...a); }
  trackerScope(...a) { return trackerScope(this, ...a); }
  #forwardsEarly(...a) { return forwardsEarly(this, ...a); }

  // trackers.js
  #seedTrackers(...a) { return seedTrackers(this, ...a); }
  #tierNow(...a) { return tierNow(this, ...a); }
  #loadTrackers(...a) { return loadTrackers(this, ...a); }
  #ensureMythicPower(...a) { return ensureMythicPower(this, ...a); }
  #recomputeTrackers(...a) { return recomputeTrackers(this, ...a); }
  addTracker(...a) { return addTracker(this, ...a); }
  stepTracker(...a) { return stepTracker(this, ...a); }
  updateTracker(...a) { return updateTracker(this, ...a); }
  isProtectedTracker(...a) { return isProtectedTracker(this, ...a); }
  removeTracker(...a) { return removeTracker(this, ...a); }
  moveTracker(...a) { return moveTracker(this, ...a); }
  addSystemPool(...a) { return addSystemPool(this, ...a); }
  missingSystemPools(...a) { return missingSystemPools(this, ...a); }
  #recomputeBuffs(...a) { return recomputeBuffs(this, ...a); }

  // traits.js
  #recomputeSpeeds(...a) { return recomputeSpeeds(this, ...a); }
  #recomputeLanguages(...a) { return recomputeLanguages(this, ...a); }
  featCount(...a) { return featCount(this, ...a); }
  casterLevelSources(...a) { return casterLevelSources(this, ...a); }
  toggleCountsToward(...a) { return toggleCountsToward(this, ...a); }

  // templates.js
  moveTemplateGroup(...a) { return moveTemplateGroup(this, ...a); }
  moveTemplateChild(...a) { return moveTemplateChild(this, ...a); }
  nudgeTemplateChild(...a) { return nudgeTemplateChild(this, ...a); }
  moveTemplateTable(...a) { return moveTemplateTable(this, ...a); }
  addTemplateTableColumn(...a) { return addTemplateTableColumn(this, ...a); }
  removeTemplateTableColumn(...a) { return removeTemplateTableColumn(this, ...a); }

  // spheres.js
  #applyBudget(...a) { return applyBudget(this, ...a); }
  #ownClassLevels(...a) { return ownClassLevels(this, ...a); }
  #recomputeCustomizations(...a) { return recomputeCustomizations(this, ...a); }
  #checkCustomizationBases(...a) { return checkCustomizationBases(this, ...a); }
  addCustomization(...a) { return addCustomization(this, ...a); }
  customizationFor(...a) { return customizationFor(this, ...a); }
  setCustomizationSpec(...a) { return setCustomizationSpec(this, ...a); }
  removeCustomization(...a) { return removeCustomization(this, ...a); }
  setCustomizationRule(...a) { return setCustomizationRule(this, ...a); }
  setCustomizationActive(...a) { return setCustomizationActive(this, ...a); }
  setSphereBonus(...a) { return setSphereBonus(this, ...a); }
  #sphereTally(...a) { return sphereTally(this, ...a); }
  #pairBlended(...a) { return pairBlended(this, ...a); }
  setBlended(...a) { return setBlended(this, ...a); }
  setBlendedSkill(...a) { return setBlendedSkill(this, ...a); }
  setGuileBlend(...a) { return setGuileBlend(this, ...a); }
  setPoolReach(...a) { return setPoolReach(this, ...a); }
  setTalentEntry(...a) { return setTalentEntry(this, ...a); }
  blankTalentNotes(...a) { return blankTalentNotes(this, ...a); }
  fillTalentNotes(...a) { return fillTalentNotes(this, ...a); }
  blankNotes(...a) { return blankNotes(this, ...a); }
  fillNotes(...a) { return fillNotes(this, ...a); }
  fillShownNotes(...a) { return fillShownNotes(this, ...a); }
  setAltTrainingPick(...a) { return setAltTrainingPick(this, ...a); }
  altTrainingLookup(...a) { return altTrainingLookup(this, ...a); }
  blendedClasses(...a) { return blendedClasses(this, ...a); }
  #recomputeTraining(...a) { return recomputeTraining(this, ...a); }
  #sphereTalentKnowledge(...a) { return sphereTalentKnowledge(this, ...a); }
  #sphereRanksBySkill(...a) { return sphereRanksBySkill(this, ...a); }
  #recomputeSphereRows(...a) { return recomputeSphereRows(this, ...a); }

  // subsystems/guile.js
  #recomputeGuile(...a) { return recomputeGuile(this, ...a); }
  #guileRanksBySkill(...a) { return guileRanksBySkill(this, ...a); }
  #recomputeGuileSpheres(...a) { return recomputeGuileSpheres(this, ...a); }
  addGuileClass(...a) { return addGuileClass(this, ...a); }
  addTrainingClass(...a) { return addTrainingClass(this, ...a); }
  addGuileSphere(...a) { return addGuileSphere(this, ...a); }

  // stats/saves.js
  #resolveSaveBonuses(...a) { return resolveSaveBonuses(this, ...a); }

  // stats/defenses.js
  #resolveDefenceBonuses(...a) { return resolveDefenceBonuses(this, ...a); }
  #resolveDefenceText(...a) { return resolveDefenceText(this, ...a); }
  #resolveAcBonuses(...a) { return resolveAcBonuses(this, ...a); }
  sizeNow(...a) { return sizeNow(this, ...a); }
  get conditionState() { return conditionState(this); }
  availableConditions(...a) { return availableConditions(this, ...a); }
  get mythicHp() { return mythicHp(this); }
  get hpMax() { return hpMax(this); }
  get hpState() { return hpState(this); }
  damage(n, o) { return this.play(`${points(n)}${o?.nonlethal ? ' nonlethal' : ''} damage`, () => takeDamage(this, n, o)); }
  heal(n) { return this.play(`heal ${points(n)}`, () => healDamage(this, n)); }
  rest(...a) { return this.play((r) => r?.label, () => rest(this, ...a)); }
  flowingRound() { return this.play((r) => (r.free ? 'Flowing Power, free round' : r.taken ? `Flowing Power, ${r.taken} damage` : null), () => flowingRound(this)); }
  flowingFree() { return this.play((r) => r.spent && `Flowing Power, ${r.rounds} free round${r.rounds === 1 ? '' : 's'}`, () => flowingFree(this)); }
  applyDamage(...a) { return this.play((r) => r.taken && `${r.taken} damage`, () => applyDamage(this, ...a)); }
  applyNonlethal(...a) { return this.play((r) => r.taken && `${r.taken} nonlethal damage`, () => applyNonlethal(this, ...a)); }
  grantTempHp(...a) { return this.play((r) => r.granted && `${r.granted} temporary hit points`, () => grantTempHp(this, ...a)); }
  applyHealing(...a) { return this.play((r) => r.healed && `heal ${r.healed}`, () => applyHealing(this, ...a)); }

  /* A round off every ticked buff with rounds left; see tickBuffRounds. */
  buffRound() { return this.play((r) => r.ticked && ['Next round', endedText(r.ended)].filter(Boolean).join(', '), () => tickBuffRounds(this)); }
  /* `rounds` of time off every counting buff, named for the button pressed ("10 minutes pass"). */
  passTime(rounds, label) { return this.play((r) => r.ticked && [label, endedText(r.ended)].filter(Boolean).join(', '), () => tickBuffRounds(this, rounds)); }
  /* The tick box on a buff; see switchBuff. */
  switchBuff(i, on) {
    const b = (this.data.buffs || [])[i];
    return this.play(`${String(b?.name || '').trim() || 'buff'} ${on ? 'on' : 'off'}`, () => switchBuff(this, b, on));
  }
  /* An edit to how long a buff lasts. A buff that is on starts over with the new duration. */
  setBuffDuration(i, field, value) {
    this.setItem('buffs', i, field, value);
    const b = (this.data.buffs || [])[i];
    if (b && field === 'lasts' && !value) { b.rounds = ''; delete b.held; }
    if (b?.on) switchBuff(this, b, true);
  }
  endCombat() { return endCombat(this); }
  meterStyle(...a) { return meterStyle(this, ...a); }
  setMeterStyle(...a) { return setMeterStyle(this, ...a); }
  meterSpec(...a) { return meterSpec(this, ...a); }

  // stats/attacks.js
  weaponHandles(...a) { return weaponHandles(this, ...a); }
  setGearColumns(...a) { return setGearColumns(this, ...a); }
  #recomputeEquipment(...a) { return recomputeEquipment(this, ...a); }
  #recomputeUnarmed(...a) { return recomputeUnarmed(this, ...a); }

  // stats/wealth.js
  get casterLevel() { return casterLevel(this); }
  wealthView(...a) { return wealthViewOf(this, ...a); }
  addWealthEntry(...a) { return addWealthEntry(this, ...a); }
  removeWealthEntry(...a) { return removeWealthEntry(this, ...a); }
  makeOffering(...a) { return makeOffering(this, ...a); }

  // subsystems/akashic.js
  #recomputeAkashic(...a) { return recomputeAkashic(this, ...a); }
  #essenceScope(...a) { return essenceScope(this, ...a); }
  veilScope(...a) { return veilScope(this, ...a); }

  // subsystems/cardcasting.js
  #recomputeCardcasting(...a) { return recomputeCardcasting(this, ...a); }
  #recomputeTable(...a) { return recomputeTable(this, ...a); }
  #hasDeckFeat(...a) { return hasDeckFeat(this, ...a); }
  #hasManipulation(...a) { return hasManipulation(this, ...a); }
  #manaPlayCheck(...a) { return manaPlayCheck(this, ...a); }
  tableInstances(...a) { return tableInstances(this, ...a); }
  tableCard(...a) { return tableCard(this, ...a); }
  castCheck(...a) { return castCheck(this, ...a); }
  #shuffle(...a) { return shuffle(this, ...a); }
  #tableLog(...a) { return tableLog(this, ...a); }
  #tableName(...a) { return tableName(this, ...a); }
  #tableDraw(...a) { return drawCards(this, ...a); }
  tableStart(...a) { return this.play('Start encounter', () => tableStart(this, ...a)); }
  tableRedraw(...a) { return this.play('Redraw hand', () => tableRedraw(this, ...a)); }
  tableNextRound(...a) { return this.play('Next round', () => tableNextRound(this, ...a)); }
  tableDraw(...a) { return this.play('Draw a card', () => tableDraw(this, ...a)); }
  tablePlay(id, mode = 'cast', opts = {}) { return this.play(PLAY_MODES[mode]?.(tableName(this, id)) ?? `Play ${tableName(this, id)}`, () => tablePlay(this, id, mode, opts)); }
  tableRetrace(id) { return this.play(`Retrace ${tableName(this, id)}`, () => tableRetrace(this, id)); }
  tableBury(id) { return this.play(`Bury ${tableName(this, id)}`, () => tableBury(this, id)); }
  #rollFor(...a) { return rollFor(this, ...a); }
  #tableKeywords(...a) { return tableKeywords(this, ...a); }
  #tableTrigger(...a) { return tableTrigger(this, ...a); }
  #tableSettle(...a) { return tableSettle(this, ...a); }
  tableResolve(id) { return this.play(`Resolve ${tableName(this, id)}`, () => tableResolve(this, id)); }
  spellPointTracker(...a) { return spellPointTracker(this, ...a); }
  #spendSP(...a) { return spendSP(this, ...a); }
  tableSpend(id, n = 1) { return this.play(`${n} SP${id ? ` on ${tableName(this, id)}` : ''}`, () => tableSpend(this, id, n)); }
  tableReveal(id) { return this.play(`Reveal ${tableName(this, id)}`, () => tableReveal(this, id)); }
  cardRolls(...a) { return cardRolls(this, ...a); }
  cardRef(...a) { return cardRef(this, ...a); }
  cardAttuned(...a) { return cardAttuned(this, ...a); }
  cardOwner(...a) { return cardOwner(this, ...a); }
  casterFor(...a) { return casterFor(this, ...a); }
  casterInfo(...a) { return casterInfo(this, ...a); }
  deckSquad(...a) { return deckSquad(this, ...a); }
  tableSquad(id, present = null) {
    const who = (this.data.cardcasting?.calc?.squad || []).find((m) => m.id === String(id))?.name || 'companion';
    const joining = present === null ? !(this.data.cardcasting?.table?.squad || []).includes(String(id)) : !!present;
    return this.play(`${who} ${joining ? 'joins' : 'leaves'} the table`, () => tableSquad(this, id, present));
  }
  cardRollFormulas(...a) { return cardRollFormulas(this, ...a); }
  cardStats(...a) { return cardStats(this, ...a); }
  cardStatLines(...a) { return cardStatLines(this, ...a); }
  terrainCasting() { return terrainCasting(this); }
  terrainDefault(card) { return terrainDefault(this, card); }
  terrainFreedom() { return terrainFreedom(this); }
  moveCard(...a) { return moveCard(this, ...a); }
  deckList(...a) { return deckList(this, ...a); }
  moveManipulationPick(...a) { return moveManipulationPick(this, ...a); }
  tableTargets(id, text) { return this.play(`${tableName(this, id)} targets`, () => tableTargets(this, id, text)); }
  cardRollSpec(...a) { return cardRollSpec(this, ...a); }
  cardSiblings(...a) { return cardSiblings(this, ...a); }
  shareCardDice(...a) { return shareCardDice(this, ...a); }
  tableRoll(...a) { return tableRoll(this, ...a); }
  tableBoost(id, which) { return this.play(`Boost ${tableName(this, id)}`, () => tableBoost(this, id, which)); }
  tableMove(id, to) { return this.play(`${tableName(this, id)} to ${to}`, () => tableMove(this, id, to)); }
  tableExileRandom(...a) { return this.play('Exile at random', () => tableExileRandom(this, ...a)); }
  tableTap(id, ...a) { return this.play(`Tap ${tableName(this, id)}`, () => tableTap(this, id, ...a)); }
  tableShuffleDiscard(...a) { return this.play('Shuffle discard in', () => tableShuffleDiscard(this, ...a)); }
  tablePeek(...a) { return tablePeek(this, ...a); }
  tableEnd(...a) { return this.play('End encounter: cards', () => tableEnd(this, ...a)); }

  // subsystems/maneuvers.js
  #recomputeManeuvers(...a) { return recomputeManeuvers(this, ...a); }
  toggleManeuver(path, name, known) { return this.play(`${name} ${known ? 'known' : 'no longer known'}`, () => toggleManeuver(this, path, name, known)); }
  readyManeuver(path, name, ready) { return this.play(`${name} ${ready ? 'readied' : 'unreadied'}`, () => readyManeuver(this, path, name, ready)); }
  setManeuverNote(...a) { return setManeuverNote(this, ...a); }
  setManeuverField(...a) { return setManeuverField(this, ...a); }

  sortCastingList(...a) { return sortCastingList(this, ...a); }

  // subsystems/psionics.js
  #recomputePsionics(...a) { return recomputePsionics(this, ...a); }
  psionicsNewDay(...a) { return this.play('New day: power points', () => psionicsNewDay(this, ...a)); }

  // subsystems/vancian.js
  #recomputeVancian(...a) { return recomputeVancian(this, ...a); }
  vancianNewDay(...a) { return this.play('New day: spell slots', () => vancianNewDay(this, ...a)); }

  // subsystems/cooking.js
  cookingView(...a) { return cookingView(this, ...a); }

  // subsystems/crafting.js
  craftSkills(...a) { return craftSkills(this, ...a); }
  #recomputeCrafting(...a) { return recomputeCrafting(this, ...a); }

  // subsystems/techniques.js
  techniqueContext(...a) { return techniqueContext(this, ...a); }
  techniqueByName(...a) { return techniqueByName(this, ...a); }
  techniqueView(...a) { return techniqueView(this, ...a); }
  selectTechnique(...a) { return selectTechnique(this, ...a); }
  addDraftTechnique(...a) { return addDraftTechnique(this, ...a); }
  resetDraftTechnique(...a) { return resetDraftTechnique(this, ...a); }
  draftFromTechnique(...a) { return draftFromTechnique(this, ...a); }
  mergeTechniquesFrom(...a) { return mergeTechniquesFrom(this, ...a); }
  removeTechnique(...a) { return removeTechnique(this, ...a); }
  #techniqueTalents(...a) { return techniqueTalents(this, ...a); }

  // subsystems/alt-training.js
  #altTrainingPrereq(...a) { return altTrainingPrereq(this, ...a); }
  #recomputeAltTraining(...a) { return recomputeAltTraining(this, ...a); }
  #altTrainingTalents(...a) { return altTrainingTalents(this, ...a); }

  // subsystems/companions.js
  #companionMaster(...a) { return companionMaster(this, ...a); }
  #recomputeCompanions(...a) { return recomputeCompanions(this, ...a); }
  addCompanion(...a) { return addCompanion(this, ...a); }
  // edit.js setItem: the row a write past a list's end grows it by.
  openSlotRow(...a) { return companionOpenSlot(this, ...a); }
  applyMinionPreset(...a) { return applyMinionPreset(this, ...a); }
  // subsystems/minion-block.js
  addMinionFromBlock(...a) { return addMinionFromBlock(this, ...a); }
  companionDamage(kind, i, n) { return this.play(`${this.#companionName(kind, i)}: ${points(n)} damage`, () => companionDamage(this, kind, i, n)); }
  companionHeal(kind, i, n) { return this.play(`${this.#companionName(kind, i)}: heal ${points(n)}`, () => companionHeal(this, kind, i, n)); }
  companionRest(kind, i) { return this.play(`${this.#companionName(kind, i)}: rest`, () => companionRest(this, kind, i)); }
  #companionName(kind, i) { return this.data[kind]?.[Number(i) || 0]?.name || kind; }
}
