/**
 * ui/panels/overview.js -- the first tab, in both of its forms.
 *
 * In the build view the Overview is the whole character on one page: who they
 * are, the numbers a table asks for, the classes those numbers come out of,
 * what defends them and what they attack with. In the session view the same
 * tab is a dashboard of cards -- the readings that come up in play, arranged
 * the way the player arranged them, with the build machinery a click away.
 *
 * The classes and hit-points panels live here too, because both views show
 * them and neither has a tab of its own.
 *
 * Bodies keep the indentation they had as methods, because the markup they
 * return is whitespace-sensitive; see ui/panels/gear.js for the reasoning.
 */
import { esc, nameDatalist, portraitFrame } from '../html.js';
import { runtime as extensionRuntime } from '../../extension-runtime.js';
import { archetypesForClassRow } from '../../extensions.js';
import { renderSessionBoard } from './session.js';
import { sessionState } from '../../model/session.js';
import { field } from '../fields.js';
import { effectiveMythicTier, hitDieGain } from '../../rules.js';
import { minus, signed } from '../format.js';
import { collapsible, collapsibleSub, foldButton, isCollapsed, isOpen, stepGrid } from '../rows.js';
import { prose, renderedProse } from '../prose.js';
import { foldingNote } from '../talents.js';
import { proseText } from '../rows.js';
import { forwardedBadge, sheetBonusCell, sheetBonusField, sheetBonusHead, sheetBonusHint } from '../badges.js';
import { rollButton } from '../roll.js';
import { weaponNow } from '../weapon-now.js';
import { speedTable } from '../speeds.js';
import {
  guileTalentRows, ownTalentRows, plannedLevels, trackTalentSide, trainingSideInUse,
} from '../../model.js';
import {
  formulaMeta, meterStyleButton, meterStyleEditor, meterVisual, powerPointStepper, trackerLine,
} from './trackers.js';
import { slotSpend } from './subsystems.js';

/**
 * The session dashboard's building blocks, in their default order. The blocks
 * are fixed; which of them show, and in what order, is the player's
 * (`uiPrefs.dashCards`) -- and until they arrange it themselves, the caster
 * cards come and go with the systems the character actually uses.
 */
const DASH_CARDS = [
  ['conditions', 'Conditions'],
  ['buffs', 'Buffs'],
  ['resources', 'Resources'],
  ['vancian', 'Spells & slots'],
  ['psionics', 'Power points'],
  ['spheres', 'Casting numbers'],
  ['veils', 'Veils shaped'],
  ['maneuvers', 'Readied maneuvers'],
  ['talents', 'Talents'],
  ['offense', 'Offense'],
  ['defense', 'Defense'],
  ['abilities', 'Ability checks'],
  ['speed', 'Movement'],
  ['skills', 'Key skills'],
  ['effects', 'Active effects'],
  ['quick', 'Quick actions'],
  ['log', 'Play log'],
];

const DASH_CARD_LABELS = new Map(DASH_CARDS);

/** The base attack progressions a class can run, as the rules name them. */
// Characters, not entities: the dropdown escapes its labels like every other.
const BAB_RATES = [[1, 'full'], [0.75, '¾'], [0.5, '½'], [0, 'none']];

/** The hit dice a class can have, as the workbook's own HD Size column listed them. */
const HIT_DICE = [4, 6, 8, 10, 12];

/**
 * One of the class table's two progression dropdowns.
 *
 * HD and BAB are the same control asking two questions, so they are built by
 * the same function: a fixed list of what the rules allow, plus whatever the
 * row already holds if a pack or an import put something else there -- which
 * is how a d20 hit die or a 2/3 progression survives being looked at.
 */
function progressionSelect(i, field, value, choices, label, format = String, beaten = null) {
  const now = Number(value) || 0;
  const known = choices.some(([v]) => v === now);
  const opts = known ? choices : [...choices, [now, format(now)]];
  // Marked when another class present at the same levels is doing better,
  // because that is when changing this dropdown moves nothing on the sheet.
  const lost = beaten?.count || 0;
  const all = lost > 0 && lost === beaten.levels;
  const where = beaten?.levels === 1 ? 'its only level'
    : all ? `all ${lost} of its levels`
      : `${lost} of its ${beaten?.levels} levels`;
  const why = lost
    ? `Another class has a better ${beaten.noun} at ${where}, so this one${
      all ? ' has no effect' : ' only counts at the other levels'}.`
    : '';
  return itemSelect('classes', i, field, now, opts, null, null, {
    kind: 'number', attrs: `aria-label="${esc(label)}" class="${all ? 'beaten' : ''}"${why ? ` title="${esc(why)}"` : ''}`,
  });
}

/**
 * A class row's Archetypes cell: the text naming its archetypes, which
 * suggests the ones the active packs offer for the class as it is typed in
 * (`#fillDatalist`). A name typed or picked there that is one of them is
 * added as from Extension blocks (`data-archcell`, `typeArchetypes`). With
 * none to offer it is the plain text box it always was.
 */
function archetypeCell(model, x, i) {
  if (!archetypesForClassRow(model, extensionRuntime.blocks(), i).length) {
    return itemText('classes', i, 'archetypes', x.archetypes);
  }
  const id = `archetypes:classes|${i}`;
  return `${itemText('classes', i, 'archetypes', x.archetypes, '', { list: id, attrs: 'data-archcell' })}${
    nameDatalist(id, 'archetypes', { classes: [x.name] })}`;
}
import { loadLine, weaponsPanel, wealthPanel } from './gear.js';
import { playLogPanel } from '../play-log.js';
import {
  ABILITIES, ABILITY_LABELS, ALT_ATTACK_OF, ATTACK_MODES, ATTACK_MODE_KEY,
  ATTACK_MODE_LABELS, BONUS_TYPES, BUFF_MOD_KEYS, BUFF_TARGETS, BUFF_TURN_KEYS, CONDITIONS, CONDITION_CATS, GAME_SYSTEMS,
  SIZE_MODIFIERS, WEAPON_GROUPS, WEAPON_FAMILIARITY, WEAPON_HANDEDNESS,
  ARMOR_PROFICIENCIES, SHIELD_PROFICIENCIES, attackModeTotal, castingNoun,
  conditionInfo, conditionTotals, fmt, prepStyle, skillConditionDelta, skillLabel, statModDelta,
} from '../../rules.js';
import { hasTokens } from '../../inline.js';
import { abilityCollapse, abilityHarm, blankClassRow, maneuverDcText, maneuverDetails } from '../../model.js';
import { colorControl } from '../color-control.js';
import { TONGUES, tonguesBox } from '../tongues-box.js';
import { BUFF_LASTS, BUFF_UNITS, buffCounting, timeLeftText } from '../../model/trackers.js';
import { AGE_CATEGORIES, campaignRules, isAntihero, levelProgress, specialtyInPlay, traitPlan } from '../../model/campaign.js';
import { abilitySelect, area, check, num, autoNum, roField, roValue, select, text } from '../fields.js';
import {
  addButton, bigStat, bonusTypeCell, editLine, exprField, grip, itemCheck, itemExpr, itemNum, itemSelect,
  itemText, line, lineHtml, movedInline, movedSub, movedTitle, movedValue, removeAction, removeButton,
  removeControl, rowRemove, rowTools, workingTitle,
} from '../rows.js';
import {
  TRAIT_CATEGORIES,
} from '../../rules.js';

  /**
   * The Overview, top to bottom: who the character is, the numbers a table
   * asks for, the classes those numbers come out of, then what defends them
   * and what they attack with -- each of those a supergroup of the panels that
   * belong together -- and last the things that change less often: conditions,
   * the wallet, traits.
   */
export function renderOverviewPanel(model, ctx) {
    const c = model.data;
    const d = c.defenses;
    const s = c.saves;
    const cs = model.conditionState;

    return `<div class="grid overview">
      <section class="panel span2">
        <h3>At a glance
          ${cs.active.length ? `<span class="badge err">${cs.active.length} condition${cs.active.length === 1 ? '' : 's'} on</span>` : ''}
        </h3>
        <div class="bigstats">
          ${bigStat('HP', { html: movedInline(cs, 'hp', model.hpMax, String, model) }, c.hp.ability ? `${c.hp.ability} based` : '')}
          ${/* Touch, flat-footed and flat-footed CMD move with a condition or a
                buff exactly as the headline above them does, and used to be
                printed raw -- so a −2 to AC showed on the big number and the
                two beneath it went on reporting the character undebuffed. */''}
          ${bigStat('AC', { html: movedInline(cs, 'ac', d.ac, String, model) },
    { html: `touch ${movedSub(cs, 'touch', d.touch, String)} &middot; FF ${movedSub(cs, 'flatFooted', d.flatFooted, String)}` })}
          ${bigStat('CMD', { html: movedInline(cs, 'cmd', d.cmd, String, model) },
    { html: `FF ${movedSub(cs, 'ffCmd', d.ffCmd, String)}` })}
          ${bigStat('Init', { html: movedInline(cs, 'initiative', c.hp.initiative, fmt, model) }, c.hp.initAbility || '', '',
    rollButton(model, 'initiative', 'self', 'initiative', cs))}
          ${bigStat('Fort', { html: movedInline(cs, 'fortitude', s.fortitude.total, fmt, model) }, s.fortitude.stat1 || '')}
          ${bigStat('Ref', { html: movedInline(cs, 'reflex', s.reflex.total, fmt, model) }, s.reflex.stat1 || '')}
          ${bigStat('Will', { html: movedInline(cs, 'will', s.will.total, fmt, model) }, s.will.stat1 || '')}
          ${bigStat('BAB', fmt(c.attack.bab), c.attack.iterative || '')}
          ${(() => {
    // The wallet, beside the numbers a table asks for: what is on hand, and
    // what is left once the offering owed today is paid.
    const w = model.wealthView();
    const n = (x) => Number(x || 0).toLocaleString('en-US');
    return bigStat(w.currency, n(w.onHand), w.due && w.expected.total
      ? `after offering ${n(w.after)}` : (w.due ? 'nothing owed' : 'on hand'));
  })()}
        </div>
      </section>

      <div class="band lead">
        ${detailsPanel(model, ctx)}
        ${abilityScoresPanel(model)}
      </div>
      <div class="band">
        ${/* Background skills (a campaign rule) replace the Specialty. */''}
        ${specialtyInPlay(model.data) ? specialtyPanel(model) : ''}
        ${languagesPanel(model)}
      </div>

      ${classesPanel(model, ctx)}

      ${supergroup(model, 'defenses', 'Defenses', 'defenses', `
          ${hitPointsPanel(ctx, model)}
          ${acPanel(model)}
          <div class="band">
            ${savesPanel(model)}
            ${initiativePanel(model)}
          </div>`)}

      ${supergroup(model, 'offenses', 'Offenses', 'offenses', `
          ${attackPanel(model)}
          ${speedPanel(model)}
          ${proficienciesPanel(model)}`)}

      <div class="band lead">
        ${conditionsPanel(model)}
        ${carryPanel(model)}
      </div>
      ${/*
           * Wealth is capped at 54rem -- a ledger reads worse the wider it gets --
           * which on a laptop left 495px of empty grid beside it, and Buffs is a
           * short row of chips directly above. Paired, so the gap holds the thing
           * that was going to be under it anyway. Where the two do not fit side
           * by side the band stacks them (see `.band`).
           */''}
      <div class="band">
        ${collapsible(model, 'wealth', wealthPanel(model, ctx))}
        ${collapsible(model, 'buffs', buffsPanel(model, ctx))}
      </div>
      ${traitsPanel(model, ctx)}
    </div>`;
  }

  /* ---------------- the session dashboard ---------------- */

  /**
   * The Overview as it reads mid-session: cards answering what a table
   * actually asks -- what is on me, what can I spend, what do I roll, what
   * is running -- with the full machinery one Expand (the same panels the
   * build view shows) or one Build-view click away. Expand states persist
   * in uiPrefs.collapsed under dash:* keys, where true means open.
   */
export function renderDashboardPanel(model, ctx) {
    const open = (key) => isOpen(model, `dash:${key}`, false);
    const e = model.data.equipment || {};
    const render = {
      conditions: () => dashConditionsCard(model, ctx),
      buffs: () => buffsPanel(model, ctx),
      resources: () => dashResourcesCard(model),
      vancian: () => dashVancianCard(model),
      psionics: () => dashPsionicsCard(model),
      spheres: () => dashSpheresCard(model),
      veils: () => dashVeilsCard(model),
      maneuvers: () => dashManeuversCard(model),
      talents: () => dashTalentsCard(model),
      offense: () => dashOffenseCard(model, ctx, open('offense'))
        + (open('offense') ? `${attackPanel(model)}${weaponsPanel(model, e)}` : ''),
      defense: () => dashDefenseCard(model, open('defense'))
        + (open('defense') ? `${acPanel(model)}${savesPanel(model)}` : ''),
      abilities: () => dashAbilitiesCard(model),
      speed: () => dashSpeedCard(model),
      skills: () => dashSkillsCard(model, open('skills')),
      effects: () => dashEffectsCard(model),
      quick: () => dashQuickCard(model, ctx),
      log: () => playLogPanel(model, ctx, { span: false }),
    };
    const ids = dashCardIds(model);
    const support = new Set(['quick', 'resources', 'conditions', 'buffs', 'effects', 'vancian', 'psionics', 'spheres', 'log']);
    // The side panel shows one of two lists and stays on screen beside the
    // cards. '' is its resting state: Status beside the board on a wide
    // screen, a closed bar under it on a narrow one.
    const side = ['status', 'reference'].includes(sessionState(model).folded.side) ? sessionState(model).folded.side : '';
    return `<div class="dashboard session-dashboard">
      <div class="dashtools span2">
        <button class="linkish" data-action="dash-arrange" aria-expanded="${ctx.dashArrange}">
          ${ctx.dashArrange ? 'Done arranging' : 'Arrange cards'}</button>
      </div>
      ${ctx.dashArrange ? dashArrangePanel(model) : ''}
      <div class="session-workspace">
        ${renderSessionBoard(model)}
        <aside class="session-side" data-side="${side}" aria-label="Status and character reference">
          <div class="session-side-tabs" role="group" aria-label="Side panel">
            ${[['status', 'Status'], ['reference', 'Reference']].map(([key, label]) => `<button data-session-command="side" data-kind="${key}" aria-pressed="${side === key}">${label}</button>`).join('')}
          </div>
          <div class="session-side-body">
            <div class="session-support" aria-label="Health, resources and effects">
              ${ids.filter(id => support.has(id)).map(id => render[id]?.() || '').join('')}
            </div>
            <div class="session-reference" aria-label="Character reference">
              ${ids.filter(id => !support.has(id)).map(id => render[id]?.() || '').join('')}
            </div>
          </div>
        </aside>
      </div>
    </div>`;
  }

  /**
   * The dashboard's default composition: the standing cards, plus the caster
   * cards for whatever the character actually uses -- Vancian slots, the
   * psionic pool, the Spheres casting numbers. The reference lists (veils,
   * readied maneuvers, talents) wait in the arranger, because which of those
   * belongs on a player's overview is a playstyle call, not a data one.
   *
   * `quick` leads. Damage, Heal and Rest are the controls pressed every round
   * of every fight, and they were tenth -- a thousand pixels down, under
   * Movement and Active effects, on the one view whose whole reason for
   * existing is what a table asks for mid-fight. The strip above shows hit
   * points and cannot change them, so this is the only place they move.
   *
   * A default, not a rule: `Arrange cards` has always been able to disagree,
   * and a player who has already arranged theirs keeps the order they chose.
   */
function dashDefaultCards(model) {
    const inUse = model.systemTabsInUse();
    const tagged = model.taggedSystemTabs();
    const on = (id) => inUse[id] || tagged.has(id);
    const out = ['quick', 'resources', 'conditions', 'buffs'];
    if (on('vancian')) out.push('vancian');
    if (on('psionics')) out.push('psionics');
    // Keyed by tab: the old single combat tab is two now, and asking for it
    // meant the casting card was never added for anyone.
    if (on('magic') && model.data.training?.magic) out.push('spheres');
    out.push('offense', 'defense', 'abilities', 'speed', 'skills', 'effects', 'log');
    return out;
  }

  /** The cards to show, in order: the player's arrangement, else the automatic one. */
export function dashCardIds(model) {
    const saved = model.data.uiPrefs?.dashCards;
    if (!Array.isArray(saved)) return dashDefaultCards(model);
    const known = new Set(DASH_CARD_LABELS.keys());
    return saved.filter((id) => known.has(id));
  }

  /**
   * The arranger: every building block, the shown ones in order with move and
   * hide, the rest one click from joining. The first edit pins the automatic
   * arrangement into uiPrefs.dashCards; Reset hands it back to automatic.
   */
function dashArrangePanel(model) {
    const visible = dashCardIds(model);
    const custom = Array.isArray(model.data.uiPrefs?.dashCards);
    const hidden = DASH_CARDS.filter(([id]) => !visible.includes(id));
    const row = (id, i) => `<div class="item statline">
      <span class="label">${esc(DASH_CARD_LABELS.get(id) || id)}</span>
      <span class="value pair">
        <button data-action="dash-card-move" data-id="${id}" data-dir="-1" ${i === 0 ? 'disabled' : ''} aria-label="Move ${esc(DASH_CARD_LABELS.get(id))} up">↑</button>
        <button data-action="dash-card-move" data-id="${id}" data-dir="1" ${i === visible.length - 1 ? 'disabled' : ''} aria-label="Move ${esc(DASH_CARD_LABELS.get(id))} down">↓</button>
        <button data-action="dash-card-hide" data-id="${id}" ${visible.length === 1 ? 'disabled' : ''}>Hide</button>
      </span>
    </div>`;
    const offRow = ([id, label]) => `<div class="item statline">
      <span class="label">${esc(label)}</span>
      <span class="value"><button data-action="dash-card-show" data-id="${id}">Show</button></span>
    </div>`;
    return `<section class="panel span2">
      <h3>Your overview ${custom ? '<span class="badge player">arranged by you</span>' : '<span class="badge">automatic</span>'}
        ${custom ? '<button style="margin-left:auto" data-action="dash-cards-reset" title="Return to the automatic card arrangement.">Reset to automatic</button>' : ''}
      </h3>
      <p class="hint">
        Choose which cards show and in what order. On automatic, caster cards show for the
        systems the character uses. Your first change here turns off automatic. Lists such as
        veils, readied maneuvers and talents are under More to add.
      </p>
      <div class="rowlist">${visible.map(row).join('')}</div>
      ${hidden.length ? `<h4 class="subhead" style="margin-top:10px">More to add</h4>
      <div class="rowlist">${hidden.map(offRow).join('')}</div>` : ''}
    </section>`;
  }

  /** The card's corner control: one click between the summary and the full read. */
function dashExpand(key, openNow) {
    return foldButton(null, `dash:${key}`, {
      open: openNow, cls: 'linkish', attrs: 'style="margin-left:auto"', title: '', text: openNow ? 'Collapse' : 'Expand',
    });
  }

  /** What is on the character right now, as chips; everything else one pick away. */
function dashConditionsCard(model, ctx) {
    const conds = model.data.conditions || {};
    const cs = model.conditionState;
    const chip = (name) => {
      const info = conditionInfo(name);
      const label = info?.label || name;
      const title = info ? info.rule : '';
      if (info?.kind === 'count') {
        return `<span class="pill cond-pill" title="${esc(title)}">${esc(label)}
          ${num(`conditions.${name}`, Number(conds[name]) || 0, `min="0" style="width:3rem" aria-label="${esc(label)} count"`)}
        </span>`;
      }
      return `<span class="pill cond-pill" title="${esc(title)}">${esc(label)}
        <button data-action="dash-cond-off" data-name="${esc(name)}" aria-label="Take ${esc(label)} off">×</button></span>`;
    };
    const active = Object.keys(conds).filter((n) => Number(conds[n]) > 0)
      .sort((a, b) => a.localeCompare(b));
    return `<section class="panel span2">
      <h3>Conditions ${cs.active.length ? `<span class="badge err">${cs.active.length} on</span>` : ''}
        <button class="linkish" style="margin-left:auto" data-action="dash-cond-picker"
          aria-expanded="${ctx.condPickerOpen}">${ctx.condPickerOpen ? 'Close' : '+ Add condition'}</button>
      </h3>
      <div class="pills dashconds">
        ${active.map(chip).join('') || '<span class="empty">None.</span>'}
      </div>
      ${dashCondNumbers(model)}
      ${dashCondPicker(model, ctx, model, ctx)}
      ${cs.notes.length ? `<ul class="condnotes">${cs.notes.map((n) => `<li>${esc(n[0].toUpperCase() + n.slice(1))}.</li>`).join('')}</ul>` : ''}
    </section>`;
  }

  /**
   * What the ticked conditions add up to, one tag per number they move --
   * conditions alone, so a buff's bonus never reads as a penalty here. An
   * ability score shows where it lands (floored at 0: a penalty past the
   * score empties it, no further).
   */
function dashCondNumbers(model) {
    const cs = model.conditionState;
    if (!cs.active.length) return '';
    const t = conditionTotals(cs.active);
    const bits = [];
    const labels = [['attack', 'Attack'], ['melee', 'Melee'], ['ranged', 'Ranged'], ['damage', 'Damage'],
      ['ac', 'AC'], ['cmb', 'CMB'], ['cmd', 'CMD'], ['saves', 'Saves'],
      ['fortitude', 'Fort'], ['reflex', 'Ref'], ['will', 'Will'], ['dc', 'Save DCs'],
      ['skills', 'Skills'], ['abilityChecks', 'Ability checks'], ['initiative', 'Init'],
      ['hp', 'HP'], ['essence', 'Essence'], ['speedFt', 'Speed (ft)']];
    for (const [key, label] of labels) {
      if (t.mods[key]) bits.push(`${label} ${fmt(t.mods[key])}`);
    }
    for (const key of ABILITIES) {
      const base = Number(model.data.abilities[key]?.workingScore ?? model.data.abilities[key]?.tempScore) || 0;
      let score = base + (t.ability[key] || 0);
      if (t.abilitySet[key] !== undefined) score = Math.min(score, t.abilitySet[key]);
      score = Math.max(0, score);
      if (score !== base) bits.push(`${ABILITY_LABELS[key]} ${base} → ${score}`);
    }
    for (const [key, v] of Object.entries(t.skillsBy || {})) if (v) bits.push(`${ABILITY_LABELS[key] || key} skills ${fmt(v)}`);
    for (const [key, v] of Object.entries(t.skillMods || {})) if (v) bits.push(`${key[0].toUpperCase()}${key.slice(1)} ${fmt(v)}`);
    if (t.losesDex) bits.push('no Dex to AC');
    if (t.speed === 0) bits.push('no move');
    else if (t.speed < 1) bits.push('half speed');
    if (t.acVsMelee) bits.push(`AC vs melee ${fmt(t.acVsMelee)}`);
    if (t.acVsRanged) bits.push(`AC vs ranged ${fmt(t.acVsRanged)}`);
    if (!bits.length) return '';
    return `<div class="condnums">${bits.map((b) => `<span class="tag">${esc(b)}</span>`).join('')}</div>`;
  }

  /**
   * The catalogue as short shelves rather than one long dropdown: a column per
   * kind of trouble, a button per condition. A click puts it on already
   * ticked; Energy Drain climbs a level per click; what is on shows pressed.
   */
function dashCondPicker(model, ctx) {
    if (!ctx.condPickerOpen) return '';
    const conds = model.data.conditions || {};
    const onNow = (info) => Object.entries(conds)
      .some(([n, v]) => Number(v) > 0 && conditionInfo(n)?.key === info.key);
    const btn = (info) => {
      const on = onNow(info);
      const count = info.kind === 'count';
      return `<button data-action="dash-cond-on" data-name="${esc(info.label)}"
        aria-pressed="${on}" ${on && !count ? 'disabled' : ''}
        title="${esc(info.rule)}">${esc(info.label)}${count && on ? ' +1' : ''}</button>`;
    };
    const cats = CONDITION_CATS.map((cat) => `<div class="condcat">
      <h4>${esc(cat)}</h4>
      ${CONDITIONS.filter((x) => x.cat === cat).map(btn).join('')}
    </div>`);
    // Whatever the workbook listed that the catalogue does not know.
    const custom = Object.keys(conds).filter((n) => !conditionInfo(n) && !(Number(conds[n]) > 0));
    if (custom.length) {
      cats.push(`<div class="condcat"><h4>From the sheet</h4>
        ${custom.map((n) => `<button data-action="dash-cond-on" data-name="${esc(n)}">${esc(n)}</button>`).join('')}
      </div>`);
    }
    return `<div class="condcats">${cats.join('')}</div>`;
  }

  /**
   * Buffs: named, tickable bonuses that ride the condition machinery, so a
   * ticked buff moves every "now" figure exactly as a ticked condition does.
   * Each dial takes a number or a formula -- a Citadel banner's
   * "1 + essence.shoulder" keeps up as essence moves. Shown on the session
   * dashboard and on the build Overview alike.
   */
function buffsPanel(model, ctx) {
    const buffs = model.data.buffs || [];
    const cs = model.conditionState;
    const list = 'buffs';
    // The bonus types a buff can be; Untyped is the blank choice.
    const typeOptions = Object.entries(BONUS_TYPES).filter(([k]) => k !== 'untyped').map(([k, t]) => [k, t.name]);
    const typeName = (b) => BONUS_TYPES[b.type]?.name?.toLowerCase() || String(b.type || '').trim().toLowerCase();
    const roundsLeft = (b) => Math.max(0, Math.floor(Number(b.rounds) || 0));
    const counting = buffs.some(buffCounting);
    // End combat shows while a ticked buff waits on it.
    const inCombat = buffs.some((b) => b?.on && (b.lasts === 'combat' || b.held));
    const timed = (b) => b.lasts === 'time' || b.lasts === 'after';
    const lastsBadge = (b) => {
      const left = roundsLeft(b);
      // A buff counted in rounds reads in rounds; one in minutes or hours in those.
      const text = timed(b) && b.unit !== 'rounds' ? timeLeftText(left) : `${left} round${left === 1 ? '' : 's'}`;
      if (b.on && b.held) return `<span class="badge" title="The time starts when combat ends.">${esc(text)} after combat</span>`;
      if (left) return `<span class="badge" title="Time left. The buff turns off when it runs out.">${esc(text)}</span>`;
      if (b.on && b.lasts === 'combat') return '<span class="badge" title="End combat turns this buff off.">until combat ends</span>';
      return '';
    };
    // Collapsed, a buff is one line: tick, name, what it comes to. Opened, each
    // dial is a full-width formula field with its working, because the formulas
    // worth writing -- nested if(…) off hit points and essence -- need room.
    const targetLabels = new Map(BUFF_TARGETS);
    const summary = (b) => {
      const bits = BUFF_MOD_KEYS
        .map(([key, label]) => { const v = Number(b[`${key}Num`]) || 0; return v ? `${fmt(v)} ${label}` : ''; })
        .filter(Boolean);
      for (const row of b.bonuses || []) {
        const v = Number(row?.valueNum) || 0;
        if (!v) continue;
        bits.push(row.target === 'size' ? `${signed(v)} true size`
          : row.target === 'sizeEffective' ? `${signed(v)} effective size`
            : row.target === 'sizeStacking' ? `${signed(v)} size (stacks)`
              : `${fmt(v)} ${targetLabels.get(row.target) || row.target}`);
      }
      const typed = bits.length;
      // What it gives each turn is not a bonus, so it sits outside the type.
      const turn = [b.turnHealNum ? `heal ${b.turnHealNum}` : '', b.turnTempHpNum ? `${b.turnTempHpNum} temporary hit points` : '']
        .filter(Boolean).join(', ');
      const out = bits.join(' · ') || (turn ? '' : 'no numbers yet');
      return [typeName(b) && typed ? `${out} (${typeName(b)})` : out, turn && `${turn} each turn`].filter(Boolean).join(' · ');
    };
    const dial = (b, i, [key, label]) => `<label class="fld"><span>${label}</span>
      ${itemExpr(list, i, key, b, { width: '100%', placeholder: '0, or a formula' })}</label>`;
    // The cards never move: the editor is its own full-width block under the
    // grid, tied to the open card by the shared highlight.
    const row = (b, i) => {
      const open = ctx.openBuff === i;
      const stacking = cs.buffStacking?.[i] || [];
      return `<div class="buffcard${b.on ? '' : ' off'}${b.error ? ' invalid' : ''}${open ? ' open' : ''}">
        <div class="buffhead">
          ${itemCheck(list, i, 'on', b.on !== false)}
          <span class="bname">${esc(b.name || 'Unnamed buff')}</span>
          <span class="bsum hint" style="margin:0">${esc(summary(b))}</span>
          ${lastsBadge(b)}
          ${stacking.length ? '<span class="badge">does not stack</span>' : ''}
          ${b.error ? `<span class="badge err" title="${esc(b.error)}">formula problem</span>` : ''}
          <span class="pair" style="margin-left:auto">
            <button data-action="buff-open" data-index="${i}" aria-expanded="${open}"
              title="${open ? 'Close the editor.' : 'Edit this buff.'}">${open ? '▾ Close' : '▸ Edit'}</button>
            ${removeButton('buffs', i, { what: 'buff' })}
          </span>
        </div>
        ${stacking.length ? `<ul class="bstack">${stacking.map((s) => `<li>${esc(s)}</li>`).join('')}</ul>` : ''}
      </div>`;
    };
    const editing = buffs[ctx.openBuff] ? ctx.openBuff : null;
    const editor = editing === null ? '' : (() => {
      const b = buffs[editing];
      const i = editing;
      const bonusRow = (row, j) => `<span class="buffbonus">
        ${itemSelect(list, i, `bonuses.${j}.target`, row.target, BUFF_TARGETS, null, null, { attrs: 'data-search aria-label="What this bonus moves"' })}
        ${exprField(`data-item="${list}|${i}|bonuses.${j}.value"`, row.value, {
    width: '5.5rem', value: row.valueNum, error: row.valueError, title: 'A number or a formula, e.g. 1 + essence.shoulder',
  })}
        ${removeAction('buff-bonus-remove', { index: i, j }, { what: 'this bonus' })}
      </span>`;
      return `<div class="buffeditor">
        <div class="fieldgrid">
          <label class="fld"><span>Buff</span>${itemText(list, i, 'name', b.name, 'Citadel banner')}</label>
          <label class="fld"><span>Bonus type</span>${bonusTypeCell(list, i, 'type', b.type, typeOptions, 'Untyped',
    'title="Typed bonuses do not stack with another of the same type: only the largest counts. Untyped, dodge and circumstance stack."')}</label>
          <label class="fld"><span>Lasts</span>${itemSelect(list, i, 'lasts', b.lasts || '', BUFF_LASTS.filter(([k]) => k), BUFF_LASTS[0][1])}</label>
          ${timed(b) ? `<label class="fld"><span>Duration</span>${itemExpr(list, i, 'duration', b, { width: '100%', placeholder: 'e.g. level' })}</label>
          <label class="fld"><span>Unit</span>${itemSelect(list, i, 'unit', b.unit || 'rounds', BUFF_UNITS.map(([k, label]) => [k, label]), null)}</label>` : ''}
          <label class="fld"><span>Rounds left</span>${itemNum(list, i, 'rounds', b.rounds)}</label>
          ${BUFF_MOD_KEYS.map((k) => dial(b, i, k)).join('')}
          ${BUFF_TURN_KEYS.map((k) => dial(b, i, k)).join('')}
          <label class="fld"><span>Each turn at</span>${itemSelect(list, i, 'turnAt', b.turnAt === 'end' ? 'end' : 'start', [['start', 'Start of turn'], ['end', 'End of turn']], null)}</label>
        </div>
        ${BUFF_MOD_KEYS.filter(([key]) => typeof b[key] === 'string' && b[key].trim() !== '')
    .map(([key, label]) => formulaMeta(model, label.toLowerCase(), b[key])).join('')}
        <div class="buffbonuses">
          ${(b.bonuses || []).map(bonusRow).join('')}
          <button data-action="buff-bonus-add" data-index="${i}">+ Add bonus</button>
        </div>
        <p class="hint">The bonus type applies to every number on this buff. Within a type, only the
          largest bonus counts, including the sheet's own bonuses on saves, AC and ability scores
          (such as a cloak of resistance or worn armor). Penalties always count.</p>
        <p class="hint">Turning the buff on starts its duration. Rounds left drops by one on Next turn
          or Next round, and the buff turns off when it runs out. A minute is 10 rounds and an hour
          is 600. A card's routine can turn a buff on or off.</p>
        <p class="hint">Each-turn healing and temporary hit points apply on Next turn or End turn.
          The temporary hit points are also granted when the buff turns on and removed when it ends.</p>
        <p class="hint">Extra bonuses cover stats the dials do not. An ability score bonus also
          changes everything based on that modifier. <em>Size</em> has three types, which stack
          with each other; within one type only the largest counts. <em>True</em> changes the size
          itself: attack, AC, CMB, CMD and weapon damage dice. <em>Effective</em> ("treated as
          larger") changes only the damage dice. <em>Stacking</em> is for items that let size
          effects stack; it adds to the other types and works like <em>True</em>. Size cannot go
          past Colossal or below Fine. Sneak attack and similar dice do not change, and neither
          does reach. Values accept formulas.</p>
        <label class="fld" style="margin-top:6px"><span>Note</span>
          ${prose(model, `data-item="${list}|${i}|note"`, b.note, 2, 'grow', null, {
    inactive: !b.on,
    inactiveTitle: 'This buff is off, so its bonus does not apply. Tick the buff to turn it on.',
  })}</label>
        <p class="hint">The note accepts {…} formulas. A <em>definition</em> such as
          <code>{deathgrip.dmg.max = 2 * (1 + essence.shoulder) * if(hp.current / hp.total &lt; 0.5, 2, 1)}</code>
          can be read anywhere on the sheet and applies whether or not the buff is ticked; use if(…)
          to make it conditional. A <em>bonus</em> such as <code>{skill.stealth += 4}</code> applies
          only while the buff is ticked. It shows
          ${b.on ? 'in gold while the buff is on' : '<span class="tok push off">grayed</span> while it is off'}.</p>
      </div>`;
    })();
    /*
     * Flowing Power (mythic tradition): the increase chosen this round, the
     * round's cost, and the free rounds a use of mythic power buys. Here with
     * the buffs because that is what it is while it is on.
     */
    const flowing = model.data.mythic?.flowingPower ? (() => {
      const f = model.data.mythic.flowing || {};
      const tier = effectiveMythicTier(model.data);
      const n = Math.max(0, Math.min(tier, Math.floor(Number(f.increase) || 0)));
      const free = Number(f.freeLeft) || 0;
      const strain = Number(model.data.hp?.strain) || 0;
      const perFree = Math.max(1, Math.floor(tier / 2));
      return `<div class="flowing">
        <strong>Flowing Power</strong>
        <label class="minifield">Increase ${num('mythic.flowing.increase', f.increase, `min="0" max="${tier}" style="width:4rem" title="Up to your mythic tier (${tier})"`)}</label>
        <span class="d">+${n} to every ability score${n ? `, ${n * n} damage a round` : ''}.</span>
        <button data-action="flowing-round" ${n ? '' : 'disabled'}
          title="${free ? 'End the round. This round is free, so it deals no damage.' : `End the round and take ${n * n} damage as strain, which only a New day rest heals.`}">End round${free ? ' (free)' : n ? ` −${n * n}` : ''}</button>
        <button data-action="flowing-free" title="Spend one use of mythic power for ${perFree} round${perFree === 1 ? '' : 's'} without damage today">Free rounds: ${free}</button>
        ${strain ? `<span class="d">Strain ${strain}: lowers maximum hit points until a New day rest.</span>` : ''}
      </div>`;
    })() : '';
    return `<section class="panel span2">
      <h3>Buffs ${cs.buffsOn ? `<span class="badge ok">${cs.buffsOn} on</span>` : ''}
        <span class="pair" style="margin-left:auto">
          ${counting ? `<button data-action="buff-round"
            title="End the round. Every ticked buff with rounds left loses one.">Next round</button>
          ${[[10, '1 min', '1 minute passes'], [100, '10 min', '10 minutes pass'], [600, '1 hour', '1 hour passes']].map(([rounds, text, label]) => `<button data-action="buff-time" data-rounds="${rounds}" data-label="${label}"
            title="${label}. Every ticked buff with time left loses that much.">${text}</button>`).join('')}` : ''}
          ${inCombat ? `<button data-action="buff-combat-end"
            title="Start the turns over and end the buffs that last until combat ends.">End combat</button>` : ''}
          <button data-action="buff-add">+ Add buff</button>
        </span>
      </h3>
      ${flowing}
      <div class="bufflist">
        ${buffs.map(row).join('') || '<p class="empty">No buffs yet.</p>'}
      </div>
      ${editor}
      <p class="hint">Ticked buffs apply like conditions: attacks, AC, saves, skills, initiative
        and damage show their <em>now</em> value with the buff included. Every dial accepts a
        number or a formula.</p>
    </section>`;
  }

  /** Every tracker as one row: name, its own meter, and the − n + controls. */
function dashResourcesCard(model) {
    const trackers = model.trackers;
    // Collapsed, the card is two columns of name and − n / max +, without the meters.
    const full = isOpen(model, 'dash:resources', true);
    return `<section class="panel span2">
      <h3>Resources
        <span class="pair" style="margin-left:auto">
          ${foldButton(null, 'dash:resources', { open: full, cls: 'linkish', title: '', text: full ? 'Collapse' : 'Expand' })}
          <button data-view class="linkish" data-action="goto-trackers"
            title="Open the Trackers tab to add or edit trackers.">+ New tracker</button>
        </span>
      </h3>
      <div class="dashtrackers${full ? '' : ' compact'}">
        ${trackers.map((t) => trackerLine(t, { movable: true })).join('') || '<p class="empty">No trackers yet. Add one on the Trackers tab.</p>'}
      </div>
    </section>`;
  }

  /** The attack numbers and every weapon's line; Expand brings the full panels up. */
function dashOffenseCard(model, ctx, openNow) {
    const c = model.data;
    const cs = model.conditionState;
    const weapons = c.equipment?.weapons || [];
    // Moved numbers replace the base in place, coloured by direction, with the
    // base in the tooltip -- the same read as AC and the saves, everywhere, and
    // the same breakdown on hover the Defense card opens.
    const stat = (label, value, nowKey, kind, ref, rollLabel) => {
      const shown = `<strong>${movedInline(cs, nowKey, value, fmt, model)}</strong>`;
      // Three cells -- name, figure, die -- so the grid lines them up in columns.
      return `<span class="dashstat"><span class="k">${esc(label)}</span><span class="n">${shown}</span><span class="r">${rollButton(model, kind, ref, rollLabel, cs)}</span></span>`;
    };
    const wrow = (w, i) => {
      // As the buffs of the moment leave it, the same reading the Gear tab's
      // weapon card shows (ui/weapon-now.js).
      const now = weaponNow(c, w, cs);
      return `<div class="statline">
      <span class="label">${esc(String(w.name || '').trim() || `Weapon ${i + 1}`)}</span>
      <span class="value rollpair">${movedValue(esc(now.atk), now.atkDelta, { title: now.atkTitle, keep: true })}
        ${movedValue(esc(now.dmg), now.dmgMoved, { tag: 'span', cls: 'dashdmg', title: now.dmgTitle, keep: true })}
        ${rollButton(model, 'weapon', i, `an attack with ${String(w.name || '').trim() || 'this weapon'} (full, single or Vital Strike)`, cs)}</span>
    </div>`;
    };
    return `<section class="panel">
      <h3>Offense ${dashExpand('offense', openNow)}</h3>
      <div class="dashstats dashstats-grid">
        ${stat('Melee', c.attack.totalMelee, 'melee', 'mode', 'melee', 'a melee attack')}
        ${stat('Ranged', c.attack.totalRanged, 'ranged', 'mode', 'ranged', 'a ranged attack')}
        ${stat('CMB', c.attack.totalCmb, 'cmb', 'mode', 'cmb', 'a combat maneuver')}
        ${stat('Init', c.hp.initiative, 'initiative', 'initiative', 'self', 'initiative')}
      </div>
      <div class="rowlist" style="margin-top:6px">
        ${weapons.map(wrow).join('') || '<p class="empty">No weapons yet. Expand to add one.</p>'}
      </div>
      ${(() => {
    // The full-attack line names the weapon whose damage rides along; with
    // no weapons it falls back to the bare melee iterative chain.
    const pick = Number(ctx.draft.fullAttackWeapon);
    const chosen = Number.isInteger(pick) && weapons[pick] ? pick : (weapons.length ? 0 : null);
    const wname = (w, i) => String(w.name || '').trim() || `Weapon ${i + 1}`;
    const control = weapons.length > 1
      ? `<select data-draft="fullAttackWeapon" aria-label="Weapon for the full attack">
          ${weapons.map((w, i) => `<option value="${i}"${i === chosen ? ' selected' : ''}>${esc(wname(w, i))}</option>`).join('')}
        </select>`
      : weapons.length === 1 ? `<span class="dim">${esc(wname(weapons[0], 0))}</span>` : '';
    const roll = chosen !== null
      ? rollButton(model, 'weapon', chosen, `an attack with ${wname(weapons[chosen], chosen)} (full, single or Vital Strike)`, cs)
      : rollButton(model, 'mode', 'melee', 'a full-round melee attack with every iterative', cs);
    return lineHtml('Full attack', `${control}
      <span class="dim">${esc(c.attack.iterative || '—')}</span> ${roll}`);
  })()}
      ${cs.changed && cs.delta.damage
    ? `<p class="hint">${fmt(cs.delta.damage)} on damage rolls from ${cs.sources}.</p>` : ''}
    </section>`;
  }

  /** AC, CMD and the saves at a glance, adjusted; Expand brings the breakdowns up. */
function dashDefenseCard(model, openNow) {
    const d = model.data.defenses;
    const s = model.data.saves;
    const cs = model.conditionState;
    // The same working the build Overview shows, on the card a table reads
    // mid-fight: "why is my AC 50" is asked oftener here than anywhere.
    const shown = (key, base, format = String) => `<strong>${movedInline(cs, key, base, format, model)}</strong>`;
    // A save wears the hue of the ability behind it, as the ability checks do.
    const save = (key, label, ability) => `<div class="statline">
        <span class="label"><span class="abmark" data-ab="${ability}">${label}</span></span>
        <span class="value">${shown(key, s[key].total, fmt)}${rollButton(model, 'save', key, `a ${label} save`, cs)}</span>
      </div>`;
    const moved = (key, base) => movedSub(cs, key, base, String);
    return `<section class="panel">
      <h3>Defense ${dashExpand('defense', openNow)}</h3>
      <div class="dashcols dashcols-2">
        ${lineHtml('AC', `${shown('ac', d.ac)} <span class="dim">touch ${moved('touch', d.touch)} · FF ${moved('flatFooted', d.flatFooted)}</span>`)}
        ${lineHtml('CMD', `${shown('cmd', d.cmd)} <span class="dim">FF ${moved('ffCmd', d.ffCmd)}</span>`)}
      </div>
      <div class="dashcols dashcols-3">
        ${save('fortitude', 'Fort', 'con')}
        ${save('reflex', 'Ref', 'dex')}
        ${save('will', 'Will', 'wis')}
      </div>
      <p class="hint">Expand to see armor and save bonuses by type.</p>
    </section>`;
  }

  /**
   * Movement, as a table asks for it: how far, and how far with a run-up.
   *
   * Every rate the character actually has, with whatever a condition has done
   * to it, and beside each the two multiples anyone reaches for mid-fight. A
   * rate at zero is not a rate -- it is a row waiting to be filled in, and the
   * card says that once rather than printing four noughts.
   */
function dashSpeedCard(model) {
    const cs = model.conditionState;
    const rows = (model.data.identity?.speeds || [])
      .map((sp, i) => ({ sp, adj: (cs.speeds || [])[i] }))
      .filter(({ sp }) => (Number(sp.final) || 0) > 0);
    const line = ({ sp, adj }) => {
      const moved = cs.changed && adj && adj.adjusted !== adj.final;
      const now = adj ? adj.adjusted : Number(sp.final) || 0;
      const value = movedValue(`${now} ft.`, moved ? adj.adjusted - adj.final : 0, {
        base: `${adj?.final} ft.`, sources: cs.sources, keep: true,
      });
      return lineHtml(sp.type || 'Movement',
        `${value} <span class="dim">×2 ${now * 2} · run ${now * 4}</span>`, true);
    };
    return `<section class="panel">
      <h3>Movement</h3>
      ${rows.length ? rows.map(line).join('')
    : '<p class="empty">No movement rates yet. Add them in the Speed panel on the build view’s Overview.</p>'}
      ${rows.length ? '<p class="hint">×2 is a double move and the charge distance. Run is ×4, or ×3 in heavy armor or under a heavy load.</p>' : ''}
    </section>`;
  }

  /** The skills that come up, best first; Expand lists every trained one. */
function dashSkillsCard(model, openNow) {
    const cs = model.conditionState;
    const all = (model.data.skills || []).map((s, i) => ({ s, i })).filter(({ s }) => !s.hidden);
    const byBonus = (a, b) => (Number(b.s.bonus) || 0) - (Number(a.s.bonus) || 0);
    const trained = all.filter(({ s }) => (Number(s.totalRanks) || 0) > 0).sort(byBonus);
    const pool = trained.length ? trained : [...all].sort(byBonus);
    const rows = openNow ? pool : pool.slice(0, 6);
    // The same delta the d20 copy applies: the flat skill-check penalty plus
    // whatever the skill's own ability lost or gained.
    const row = ({ s, i }) => {
      const delta = cs.changed
        ? skillConditionDelta(cs, s) : 0;
      const shown = movedValue(fmt((Number(s.bonus) || 0) + delta), delta, { base: fmt(s.bonus), sources: cs.sources });
      return `<div class="statline">
      <span class="label">${esc(skillLabel(s.name, s.spec) || s.name || '—')}</span>
      <span class="value rollpair">${shown}${rollButton(model, 'skill', i, `a ${skillLabel(s.name, s.spec) || 'skill'} check`, cs)}</span>
    </div>`;
    };
    return `<section class="panel">
      <h3>Key skills ${dashExpand('skills', openNow)}</h3>
      <div class="rowlist">${rows.map(row).join('') || '<p class="empty">No skills yet.</p>'}</div>
      <p class="hint">${trained.length} trained · ${openNow ? 'all shown'
    : `top ${Math.min(6, pool.length)} by bonus`}. Spend ranks on the Skills tab.</p>
    </section>`;
  }

  /** Player-written reminders of what is running. They move no numbers. */
function dashEffectsCard(model) {
    const effects = model.data.effects || [];
    const row = (x, i) => `<div class="effectrow${x.on === false ? ' off' : ''}">
      <div class="pair">
        ${itemCheck('effects', i, 'on', x.on !== false)}
        ${itemText('effects', i, 'name', x.name, 'Watching the north door')}
        ${removeButton('effects', i, { what: 'effect' })}
      </div>
      ${itemText('effects', i, 'note', x.note, 'Note')}
    </div>`;
    return `<section class="panel">
      <h3>Active effects</h3>
      <div class="effectlist">${effects.map(row).join('') || '<p class="empty">No active effects.</p>'}</div>
      <div style="margin-top:8px">${addButton('effects', 'Add effect', { name: '', note: '', on: true })}</div>
      <p class="hint">These are reminders only and change no numbers. Put bonuses in
        <strong>Buffs</strong> instead.</p>
    </section>`;
  }

/**
 * The three rests, as the Quick actions card and the hit-point panel both
 * offer them. Each brings back what lasts that long and takes in the shorter
 * ones (model/rest.js), and each is one step of undo.
 */
function restButtons() {
  return `<button data-action="rest-encounter"
      title="Reset trackers that refresh after an encounter.">End encounter</button>
    <button data-action="rest-day"
      title="Restore hit points, clear temporary hit points and nonlethal damage, and reset daily and encounter trackers, spell slots, power points, temporary essence and companion hit points.">New day</button>
    <button data-action="rest-week"
      title="A new day, plus reset weekly trackers.">New week</button>`;
}

/**
 * Quick actions: the four buttons a table presses every round, and the one
 * reading they are all about.
 *
 * Hit points were a sentence at the bottom of this card -- the same numbers
 * the strip carries, in words, under the buttons that move them. So the meter
 * is here, the same one the build Overview draws, with the four figures that
 * matter beside it: what is left, what the maximum is right now (negative
 * levels take both), the temporary points on top, and how far below zero
 * death is. And temporary hit points can be *granted* here, which is the one
 * thing that happens in a fight and could only be done from the build view.
 */
function dashQuickCard(model, ctx) {
    const hp = model.hpState;
    const maxNow = hp.max;
    const curNow = hp.current;
    const status = hp.dead ? 'dead' : hp.dying ? 'dying' : hp.unconscious ? 'unconscious' : null;
    const fig = (label, value, title, cls = '') => `<span class="dashhpfig${cls ? ` ${cls}` : ''}"
      title="${esc(title)}"><span class="k">${esc(label)}</span><span class="v">${value}</span></span>`;
    return `<section class="panel span2">
      <h3>Quick actions
        ${status ? `<span class="badge err">${status}</span>` : ''}
        ${hp.temp ? `<span class="badge">+${hp.temp} temp</span>` : ''}
        ${hp.nonlethal ? `<span class="badge${hp.nonlethal >= hp.effective ? ' err' : ''}">${hp.nonlethal} nonlethal</span>` : ''}
      </h3>
      ${meterVisual(model.meterSpec('hp'))}
      <div class="dashhp">
        ${fig('HP', `<strong class="${curNow < maxNow ? 'bad' : ''}">${curNow}</strong>/${maxNow}`,
    hp.shift ? `Base ${hp.baseCurrent}/${hp.baseMax}. Negative levels and buffs change both current and maximum hit points.` : 'Current over maximum')}
        ${fig('Temp', hp.temp || '—', hp.tempGranted
    ? `${hp.typedTemp} of your own and ${hp.tempGrantLeft} of ${hp.tempGranted} granted by a rule. Damage uses these first.`
    : `Temporary hit points. Damage uses these first. ${campaignRules(model.data).tempHpStack ? 'They stack with other sources.' : 'They do not stack; the highest applies.'}`)}
        ${fig('Nonlethal', hp.nonlethal || '—', 'You fall unconscious when nonlethal damage equals your current hit points.')}
        ${fig('Dead at', minus(hp.deathAt), `−(Con ${hp.conScore}${hp.deathBonus ? ` + ${hp.deathBonus}` : ''}). You fall unconscious at 0.`,
    hp.dying ? 'bad' : '')}
      </div>
      <div class="pair" style="flex-wrap:wrap">
        <input type="number" min="0" data-draft="quickHp" value="${esc(ctx.draft.quickHp ?? '')}"
          placeholder="Amount" style="width:5.5rem" aria-label="Hit points to apply">
        <button data-action="quick-damage"
          title="Take damage. Temporary hit points are used first.">Damage</button>
        <button data-action="quick-nonlethal"
          title="Take nonlethal damage. It does not lower current hit points, and temporary hit points do not absorb it.">Nonlethal</button>
        <button data-action="quick-heal"
          title="Heal up to maximum hit points. Healing also removes the same amount of nonlethal damage.">Heal</button>
        <button data-action="quick-temp"
          title="Gain temporary hit points. ${campaignRules(model.data).tempHpStack ? 'They stack with other sources.' : 'They do not stack; you keep the higher amount.'}">+ Temp</button>
        <span class="dashsep" aria-hidden="true"></span>
        ${restButtons()}
      </div>
      <p class="hint">Enter an amount, then press a button.</p>
    </section>`;
  }

  /**
   * Vancian, as the table spends it: a row per casting class with its slot
   * pips (spontaneous and hybrid casters), then the prepared list with its
   * squares -- the same paths the Vancian tab writes, so the two views are one
   * pool. Tables, DCs and known lists stay on the tab.
   */
function dashVancianCard(model) {
    const v = model.data.vancian;
    const classes = v?.classes || [];
    if (!classes.length) {
      return `<section class="panel"><h3>Spells &amp; slots</h3>
        <p class="empty">No casting classes yet. Add one on the Vancian tab.</p></section>`;
    }
    const classRow = (c, ci) => {
      const base = `vancian.classes.${ci}`;
      const spends = prepStyle(c.prep).slots === 'pool';
      const noun = c.noun || castingNoun(c.source);
      const levels = (c.spells || []).map((s, si) => {
        if (!s.slots || s.atWill) return '';
        return `<span class="dashslot"><span class="dim">L${s.level}</span>${spends
          ? slotSpend({ pool: `slots:${base}.spells|${si}`, total: s.slots, left: s.left, name: `${noun.one} level ${s.level}` })
          : `<span class="pool">${s.slots}/day</span>`}</span>`;
      }).filter(Boolean).join('');
      return `<div class="dashcaster">
        <span class="tname">${esc(c.name || 'Casting class')} <span class="dim">CL ${c.casterLevel ?? 0}</span></span>
        <span class="dashslots">${levels || '<span class="empty">no slots at this level</span>'}</span>
        ${rollButton(model, 'concentration', `vancian:${ci}`, `${c.name || 'this class'} concentration`)}
      </div>`;
    };
    const prepared = (v.prepared || []).map((r, i) => ({ r, i })).filter(({ r }) => r.name);
    // Spell rows pack into columns, and every row's squares start at the same
    // left edge -- pip one top-left, filling rightward, whatever the count.
    const prow = ({ r, i }) => `<div class="dashspell">
      <span class="sname" title="${esc(r.note ? `${r.name}: ${proseText(model, r.note)}` : r.name)}">${esc(r.name)}${r.classLevel ? ` <span class="dim">${esc(r.classLevel)}</span>` : ''}</span>
      <span class="suses">${slotSpend({ pool: `slots:vancian.prepared|${i}`, total: r.uses, left: r.left, shape: 'squares', name: r.name })
        || '<span class="dim">—</span>'}</span>
    </div>`;
    return `<section class="panel span2">
      <h3>Spells &amp; slots
        ${v.calc?.spent ? `<span class="badge">${v.calc.spent} spent today</span>` : ''}
        <button style="margin-left:auto" data-action="vancian-new-day"
          title="Restore all spent slots.">New day</button>
      </h3>
      ${classes.map(classRow).join('')}
      ${prepared.length ? `<div class="dashspells">${prepared.map(prow).join('')}</div>` : ''}
      <p class="hint">Click a pip to spend a slot, or a square to cast a prepared spell. Tables,
        DCs and spell lists are on the Vancian tab.</p>
    </section>`;
  }

  /** The day's power points, spendable in place; the tab holds the powers. */
function dashPsionicsCard(model) {
    const p = model.data.psionics;
    const pool = Number(p?.pool) || 0;
    if (!p || (!pool && !(p.classes || []).length)) {
      return `<section class="panel"><h3>Power points</h3>
        <p class="empty">No manifesting classes yet. Add one on the Psionics tab.</p></section>`;
    }
    const left = Number(p.left) || 0;
    return `<section class="panel">
      <h3>Power points <span class="badge">${left} of ${pool}</span>
        <button class="linkish" style="margin-left:auto" data-action="psionics-new-day"
          title="Restore the whole pool.">New day</button>
      </h3>
      ${meterVisual(model.meterSpec('pp'), { pool: 'pp' })}
      <div class="tracker-controls" style="margin-top:6px">
        ${powerPointStepper(left, pool)}
      </div>
    </section>`;
  }

  /** A DC as it stands right now: buffed values replace the base, base in the tooltip. */
function dcShown(model, base) {
    const cs = model.conditionState;
    const d = cs.changed ? (cs.delta.dc || 0) : 0;
    return movedValue(d ? `${(Number(base) || 0) + d}` : `${base ?? 0}`, d, { base: `${base ?? 0}`, sources: cs.sources });
  }

  /**
   * The six abilities with their check d20s -- Strength to force a door, an
   * Intelligence check to recall. Scores and modifiers show what conditions
   * and buffs leave them at, the same read as everywhere else.
   */
function dashAbilitiesCard(model) {
    const c = model.data;
    const cs = model.conditionState;
    const row = (k) => {
      const a = c.abilities[k] || {};
      const baseScore = Number(a.workingScore ?? a.tempScore) || 0;
      const score = cs.changed ? (cs.scores[k] ?? baseScore) : baseScore;
      // The same sum the d20 copy rolls: the ability's own movement plus the
      // flat penalty on ability checks (a negative level's, say).
      const delta = cs.changed ? (cs.deltas[k] || 0) + (cs.delta.abilityChecks || 0) : 0;
      const mod = (Number(a.totalMod) || 0) + delta;
      const movedScore = score !== baseScore;
      return `<div class="statline">
        <span class="label"><span class="abmark" data-ab="${k}">${ABILITY_LABELS[k]}</span>
          <span class="dim">${movedValue(`${score}`, movedScore ? score - baseScore : 0, { base: `${baseScore}`, sources: cs.sources })}</span></span>
        <span class="value rollpair">${movedValue(delta ? fmt(mod) : fmt(a.totalMod), delta, {
    base: fmt(a.totalMod), sources: cs.sources,
  })}${rollButton(model, 'ability', k, `a ${ABILITY_LABELS[k]} check`, cs)}</span>
      </div>`;
    };
    return `<section class="panel">
      <h3>Ability checks</h3>
      <div class="rowlist dashabilities">${ABILITIES.map(row).join('')}</div>
    </section>`;
  }

  /**
   * The Spheres figures a round actually asks for, with the concentration
   * d20: the casting numbers for a caster, the practitioner DC for a
   * practitioner, both for both -- each only where that side is in use, so a
   * pure caster is not shown a practitioner DC nor a martial stat block a
   * caster level of 0.
   */
function dashSpheresCard(model) {
    const t = model.data.training || {};
    const m = trainingSideInUse(model, 'magic') ? t.magic : null;
    const combat = trainingSideInUse(model, 'combat') ? t.combat : null;
    if (!m && !combat) {
      return `<section class="panel"><h3>Sphere numbers</h3>
        <p class="empty">No sphere training. Add it on the Magic or Martial Spheres tab.</p></section>`;
    }
    return `<section class="panel">
      <h3>${m ? 'Casting numbers' : 'Sphere numbers'}</h3>
      ${m ? `${line('Caster level', m.globalCL ?? 0)}
      ${lineHtml('Concentration', `<span class="rollpair">${fmt(m.concentration ?? 0)}${
        rollButton(model, 'concentration', 'magic', 'a concentration check')}</span>`, true)}
      ${line('MSB / MSD', `${fmt(m.msb ?? 0)} / ${m.msd ?? 0}`)}
      ${lineHtml('Save DC', dcShown(model, m.globalDC), true)}
      ${line('Spell points', `${m.availableSP ?? m.totalSP ?? 0} of ${m.totalSP ?? 0}`)}` : ''}
      ${combat ? lineHtml('Practitioner DC', dcShown(model, combat.practitionerDC), true) : ''}
      ${m ? `<p class="hint">Spend points on their tracker in Resources. Talents are on the Magic
        Spheres tab.</p>` : ''}
    </section>`;
  }

  /** Every shaped veil at a glance: slot, essence invested, save DC -- buffed values in place. */
function dashVeilsCard(model) {
    const a = model.data.akashic;
    const cs = model.conditionState;
    const holders = [...(a?.slots || []), ...(a?.kheshig || [])];
    const shaped = holders.flatMap((s) => (s.veils || []).map((v) => ({ slot: s.slot, v })));
    const dEss = cs.changed ? (cs.delta.essence || 0) : 0;
    const free = Number(a?.calc?.free) || 0;
    const total = Number(a?.calc?.total) || 0;
    const pool = movedValue(`${free + dEss} free of ${total + dEss}`, dEss, {
      title: `${movedTitle(`${free} free of ${total}`, cs.sources)}. Invest essence on the Akashic tab.`,
    });
    return `<section class="panel">
      <h3>Veils shaped ${shaped.length ? `<span class="badge">${shaped.length}</span>` : ''}</h3>
      ${total || dEss ? lineHtml('Essence', pool, true) : ''}
      <div class="rowlist">${shaped.map(({ slot, v }) => `<div class="statline">
        <span class="label" title="${esc(v.name || '')}">${esc(v.name || '—')} <span class="dim">${esc(slot || '')}</span></span>
        <span class="value">${Number(v.essence) ? `${v.essence} essence · ` : ''}DC ${dcShown(model, v.dc)}</span>
      </div>`).join('') || '<p class="empty">No veils shaped. Shape veils on the Akashic tab.</p>'}</div>
    </section>`;
  }

  /**
   * What is readied, by discipline, each under what the player wrote about it
   * on the Maneuvers tab ({…} formulas resolve). The ticks themselves live on
   * the tab.
   *
   * Two lines under a name at most: the header cells run together as one, and
   * the description gets its own. A card that reprinted the whole entry would
   * be the tab again, and the point of the tab is that it is somewhere else.
   */
function dashManeuversCard(model) {
    const m = model.data.maneuvers;
    const disciplines = (m?.disciplines || [])
      .map((d) => ({ ...d, readied: (d.entries || []).filter((e) => e.readied) }))
      .filter((d) => d.readied.length);
    const shown = (text) => (hasTokens(text) ? renderedProse(model, text) : esc(text));
    const row = (d, e) => {
      const entry = maneuverDetails(d, e.name, e);
      // A save of "None" is a cell the player answered, not a fact worth a
      // line here; a DC without one still is, typed or worked out.
      const dc = maneuverDcText(m, entry, e.level);
      const save = [entry.save === 'None' ? '' : entry.save, dc ? `DC ${dc}` : '']
        .filter(Boolean).join(' ');
      const head = ['action', 'range', 'target', 'duration']
        .map((k) => entry[k].trim()).concat(save).filter(Boolean);
      return `<div class="statline">
        <span class="label" title="${esc(e.name)}${entry.type || e.type ? ` (${esc(entry.type || e.type)})` : ''}">${esc(e.name)}</span>
        <span class="value dim">${e.kind === 'stance' ? 'stance' : `L${e.level ?? '—'}`}</span>
      </div>
      ${head.length ? `<div class="dashtalent mnote">${head.map(shown).join(' · ')}</div>` : ''}
      ${entry.text ? `<div class="dashtalent mnote" title="${esc(entry.text)}">${shown(entry.text)}</div>` : ''}`;
    };
    return `<section class="panel">
      <h3>Readied maneuvers</h3>
      ${disciplines.map((d) => `
        <h4 class="subhead">${esc(d.name)}</h4>
        <div class="rowlist">${d.readied.map((e) => row(d, e)).join('')}</div>`).join('')
    || '<p class="empty">Nothing readied. Ready maneuvers on the Maneuvers tab.</p>'}
    </section>`;
  }

  /**
   * The sphere talents, one clamped line each, grouped by side -- a reference
   * the table can scan without opening the training grids.
   */
function dashTalentsCard(model) {
    const t = model.data.training || {};
    // The hover is the line's whole text as it reads, formulas worked out.
    const line = (text) => `<div class="dashtalent" title="${esc(proseText(model, text))}">${hasTokens(text)
      ? renderedProse(model, text) : esc(text)}</div>`;
    // The talents the character has now, filed under the kind they count as:
    // the same rows the sphere tallies count (a slot the class grants, at a
    // level reached; a blended pool's talent on the side its sphere belongs
    // to), plus the drawn customized weapon's.
    const byKind = { combat: [], magic: [], guile: [] };
    const put = (key, talent) => {
      const v = String(talent || '').trim();
      if (v) byKind[key].push(v);
    };
    for (const key of ['combat', 'magic']) {
      for (const row of ownTalentRows(model, t[key], { sideKey: key })) put(key, row.talent);
    }
    for (const row of guileTalentRows(t.guile, t)) put('guile', row.talent);
    for (const block of t.combat?.customizations || []) {
      const set = (block.sets || [])[Number(block.active) || 0];
      if (!set || set.spare) continue;
      for (const row of set.talents || []) if (row.granted !== false) put(trackTalentSide(row.sphere), row.talent);
    }
    const side = (key, label) => {
      const texts = byKind[key];
      if (!texts.length) return '';
      return `<h4 class="subhead">${label} <span class="badge">${texts.length}</span></h4>
        ${texts.map(line).join('')}`;
    };
    const body = `${side('combat', 'Combat')}${side('magic', 'Magic')}${side('guile', 'Skill')}`;
    return `<section class="panel">
      <h3>Talents</h3>
      ${body || '<p class="empty">No talents yet. Add them on the Martial, Magic or Guile Spheres tab.</p>'}
      ${body ? '<p class="hint">Hover over a line to see its full text.</p>' : ''}
    </section>`;
  }


  /**
   * The sub-system cards a stat block borrows: for every system the creature
   * actually uses -- or a class row marks -- the same card the session
   * dashboard shows, so a monster given the Vancian tab prints its slots and
   * a Path of War monster its readied maneuvers, off the one set of pips.
   *
   * Only the reference cards. The standing ones (conditions, resources,
   * offense…) are the block's own lines, printed once.
   */
export function dashSystemCards(model) {
    const inUse = model.systemTabsInUse();
    const tagged = model.taggedSystemTabs();
    const on = (id) => inUse[id] || tagged.has(id);
    const out = [];
    if (on('vancian')) out.push(dashVancianCard(model));
    if (on('psionics')) out.push(dashPsionicsCard(model));
    if (on('magic') || on('martial')) out.push(dashSpheresCard(model), dashTalentsCard(model));
    else if (on('guile')) out.push(dashTalentsCard(model));
    if (on('akashic')) out.push(dashVeilsCard(model));
    if (on('maneuvers')) out.push(dashManeuversCard(model));
    return out.join('');
  }

function detailsPanel(model, ctx) {
    const c = model.data;
    const rules = campaignRules(c);
    return `<section class="panel details">
      <h3>Details</h3>
      ${/* The `col*` classes are how many of six columns each field takes once
            the panel is a phone's width, and they do nothing at any other --
            the rules for them live inside the container query, so this grid is
            still `auto-fit` on a desktop and untouched by them. A level is two
            characters and a size is one word; a row each spent 1,064px on
            sixteen fields holding a line of text between them.

            The order is the one that tiles: each line adds to exactly six, so
            nothing is left half a line and no field is squeezed under its own
            longest value. Three drove it -- `Gargantuan` and `Chaotic Neutral`
            do not fit a sixth-of-a-panel box (a select cannot even be scrolled
            to read the rest), and the two mythic fields are one thing asked
            twice, so they start a line together rather than wherever the
            packing left off. */''}
      <div class="fieldgrid">
        ${field('Character name', text('identity.name', c.identity.name), 'col6')}
        ${field('Player', text('identity.player', c.identity.player), 'col3')}
        ${field('Race', text('identity.race', c.identity.race), 'col3')}
        ${field('Variant', text('identity.variant', c.identity.variant), 'col3')}
        ${field('Deity', text('identity.deity', c.identity.deity), 'col3')}
        ${field('Size', select('identity.size', c.identity.size, Object.keys(SIZE_MODIFIERS)), 'col3')}
        ${field('Alignment', text('identity.alignment', c.identity.alignment), 'col3')}
        ${/* Without hero points (a campaign rule) the level pairs with Gender
              instead, so the phone's rows still come out whole. */''}
        ${/* The campaign's lowest and highest levels bound the box; one typed
              outside them is kept and flagged, as the GM may have reasons. */''}
        ${field('Level', num('identity.level', c.identity.level, `min="${rules.minLevel}" max="${rules.maxLevel}"${(() => {
    const lvl = Number(c.identity.level) || 0;
    if (lvl > rules.maxLevel) return ` class="over" title="Above the campaign's highest level of ${rules.maxLevel}."`;
    if (lvl < rules.minLevel) return ` class="over" title="Below the campaign's lowest level of ${rules.minLevel}."`;
    return '';
  })()}`), rules.heroPoints ? 'col2' : 'col3')}
        ${/* An antihero (where the campaign offers it) has given the points up
              for a feat: the box says so in place of the counter. */''}
        ${rules.heroPoints ? field('Hero points', `<span class="pair">
          ${isAntihero(c) ? '<span class="value" title="Hero points traded for a bonus feat on the Feats &amp; Mythic tab.">none: antihero</span>' : `
          ${num('identity.heroPoints.current', c.identity.heroPoints?.current ?? 0)}
          <span>/</span>${num('identity.heroPoints.max', c.identity.heroPoints?.max ?? 3)}`}
          ${rules.antiheroes ? check('identity.antihero', c.identity.antihero === true, 'Antihero',
    'Give up hero points for a bonus feat. The campaign rules offer it.') : ''}</span>`, 'col4') : ''}
        ${field('Gender', text('identity.gender', c.identity.gender), 'col3')}
        ${field('Age', text('identity.age', c.identity.age), 'col3')}
        ${field('Age category', select('identity.ageCategory', c.identity.ageCategory, AGE_CATEGORIES), 'col3')}
        ${field('Height', text('identity.height', c.identity.height), 'col3')}
        ${field('Weight', text('identity.weight', c.identity.weight), 'col3')}
        ${/* Mythic off (a campaign rule) takes the whole row with it. */''}
        ${rules.mythic ? `${field('Mythic path', text('identity.mythicPath', c.identity.mythicPath), 'col3')}
        ${rules.mythicTier === 'awarded'
    ? field('Mythic tier (awarded)', `<span class="value" title="The tier awarded by the GM, set on the Feats &amp; Mythic tab.">${esc(c.identity.mythicTier ?? 0)}</span>`, 'col3')
    : field('Mythic tier (auto)', `<span class="value" title="${rules.mythicTier === 'trials'
      ? 'From trials. Use Tier up on the Feats &amp; Mythic tab.' : 'From level. Override it on the Feats &amp; Mythic tab.'}">${esc(c.identity.mythicTier ?? 0)}</span>`, 'col3')}` : ''}
        ${/* The last row: a nickname in the first column, and the portrait's
              link across the rest -- a URL still wants more than a column. */''}
        <div class="portraitrow">
          ${field('Nickname', text('identity.nickname', c.identity.nickname), 'col2')}
          ${field('Portrait URL', text('identity.image', c.identity.image, 'https://…'), 'portraiturl')}
        </div>
      </div>
      ${portraitFrameRow(c.identity)}
      ${levelProgressRow(model, ctx)}
      ${characterColorRow(c.identity.color)}
    </section>`;
  }

/**
 * Which part of the portrait shows in its square, once there is a picture:
 * the point kept in view and how far in. The header's picture follows the
 * sliders as they move (sheet-element, `data-frame`).
 */
function portraitFrameRow(i) {
    if (!String(i.image ?? '').trim()) return '';
    const f = portraitFrame(i.imageFrame);
    const slider = (key, label, min, max, step) => `<label class="pair">${label}
        <input type="range" min="${min}" max="${max}" step="${step}" value="${f[key]}" data-set="identity.imageFrame.${key}"
          data-kind="number" data-frame="${key}" aria-label="Portrait ${label.toLowerCase()}"></label>`;
    return `<div class="tstyle-row portraitframe">
      <span class="tlabel">Portrait framing</span>
      ${slider('x', 'Horizontal', 0, 100, 1)}
      ${slider('y', 'Vertical', 0, 100, 1)}
      ${slider('zoom', 'Zoom', 100, 400, 5)}
      <span class="hint">Sets which part of the picture fills the square.</span>
    </div>`;
  }

  /**
   * How far the character is toward the next level, when the campaign earns
   * levels by XP or milestones: the count, a bar from this level's mark to
   * the next, and -- once the next level is earned -- a button that takes it.
   * The level never moves on its own: it drives a great deal, and the button
   * is one undoable step that also goes in the play log. XP has an Add box
   * for an award at the table, since a running total is not what a GM reads
   * out.
   */
function levelProgressRow(model, ctx) {
    const p = levelProgress(model.data);
    if (!p) return '';
    const xp = p.mode === 'xp';
    const n = (v) => Number(v).toLocaleString('en-US');
    const span = p.need === null ? 0 : p.need - p.from;
    const done = p.unset ? 0 : p.need === null ? 1 : span > 0 ? Math.min(1, Math.max(0, (p.have - p.from) / span)) : (p.ready ? 1 : 0);
    const said = p.next === null ? `Level ${p.level} is the campaign's highest level.`
      : p.unset ? `Level ${p.next} has no XP requirement. Set one in Campaign rules on the ⚙ tab.`
      : p.ready ? `Level ${p.next} is earned.`
        : xp ? `${n(p.short)} XP to level ${p.next} (${n(p.need)} total).${p.have < p.from
          ? ` Level ${p.level} needs ${n(p.from)} XP; the level was set before the XP.` : ''}`
          : `${p.short} more milestone${p.short === 1 ? '' : 's'} to level ${p.next}.`;
    return `<div class="levelprogress">
      <label class="fld"><span>${xp ? 'Experience points' : 'Milestones toward the next level'}</span>
        <input type="number" min="0" value="${esc(p.have)}" data-set="identity.${xp ? 'xp' : 'milestones'}" data-kind="number"
          aria-label="${xp ? 'Experience points' : 'Milestones'}" style="width:${xp ? '8rem' : '4.5rem'}"></label>
      ${xp ? `<span class="pair xpaward"><input type="number" data-draft="xpAward" value="${esc(ctx?.draft?.xpAward ?? '')}"
          placeholder="+ XP" aria-label="XP to add" style="width:6rem">
        <button data-action="xp-award" title="Add this to the XP total. You can undo it.">Add</button></span>` : ''}
      <div class="lpline">
        <div class="lpbar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(done * 100)}"
          title="${esc(said)}"><div style="width:${(done * 100).toFixed(1)}%"></div></div>
        <span class="hint">${esc(said)}</span>
        ${p.ready ? `<button class="levelup" data-action="level-up" title="Go up to level ${p.next}. You can undo it.">Level up to ${p.next}</button>` : ''}
      </div>
    </div>`;
  }

  /**
   * The character's own colour.
   *
   * It is applied as the sheet's accent, which is the one colour every
   * unstyled thing already reads -- panel headings, pips, the marks on
   * formula fields -- so choosing it here colours the character everywhere
   * without a second setting. Blank keeps the theme's own gold.
   */
function characterColorRow(value) {
    return `<div class="tstyle-row charcolor">
      <span class="tlabel">Character color</span>
      ${colorControl('character', value, { label: 'Character color' })}
      <span class="hint">Sets the sheet’s accent color and the default color for trackers and meters.</span>
    </div>`;
  }

  /**
   * A labelled band of panels, foldable down to its label.
   *
   * Defenses and Offenses are the two tallest things on the Overview and the
   * two a player is least often here to edit -- on a phone they are most of
   * the scrolling between the top of the tab and everything under them. The
   * fold uses the same key store and the same button as every panel's own, so
   * a band left shut stays shut and travels with the character.
   */
function supergroup(model, key, title, bodyClass, body) {
    const shut = isCollapsed(model, `sg-${key}`);
    return `<div class="supergroup span2${shut ? ' collapsed' : ''}" aria-label="${esc(title)}">
        <div class="supergroup-title">${esc(title)} ${foldButton(model, `sg-${key}`)}</div>
        ${shut ? '' : `<div class="supergroup-body band ${bodyClass}">${body}</div>`}
      </div>`;
  }

  /**
   * The specialty: what the character did before, the feat it grants and its
   * perks. The feat is the same field as the Granted feats row on Feats &
   * Mythic -- one home, seen from two places.
   *
   * Two perks, always. A specialty grants the pair; there is no order to them
   * and neither is optional, so the row carries no arrows and no cross -- and
   * nothing offers to add a third. A document that arrived with more shows
   * them all rather than hiding what it holds.
   */
function specialtyPanel(model) {
    const c = model.data;
    const perks = c.identity.specialtyPerks || [];
    const slots = Math.max(2, perks.length);
    return `<section class="panel">
      <h3>Specialty</h3>
      <div class="fieldgrid two">
        ${field('Specialty', text('identity.specialty', c.identity.specialty, 'Chef, Gambling Villain…'))}
        ${field('Specialty feat', text('grantedFeats.specialty.name', c.grantedFeats?.specialty?.name, 'Which feat?'))}
      </div>
      <div class="perkfields">
        ${Array.from({ length: slots }, (_, i) => `<label class="fld">
          <span>Perk ${i + 1}</span>
          ${prose(model, `data-item="identity.specialtyPerks|${i}|self"`, perks[i] ?? '', 1, 'grow')}
        </label>`).join('')}
      </div>
      <p class="hint">The specialty feat is also listed under <strong>Granted feats</strong>
        on Feats &amp; Mythic. The three specialty skills are chosen on the Skills tab.</p>
    </section>`;
  }

  /**
   * Languages, against the slots the character has for them.
   *
   * One slot per point of Int bonus and one per Linguistics rank are the
   * rules; anything else that grants some is a number or a formula in Extra,
   * so a "+1 per two levels" stays true as the character levels.
   *
   * The list is edited once and read constantly, so folded down the panel is
   * the thing that gets read: every language the character speaks on one line,
   * in a box, ready to be copied into a post. Opened it is the fields again,
   * and the order is the player's -- a chip can be dragged past its
   * neighbours by the grip, which is what keeps the trade tongues at the front
   * and the dead ones at the back.
   *
   * Under either is the button for saying a line in one of them and reading
   * one somebody else said (ui/tongues-box.js). It is there folded or open
   * because it is used at the table, which is when the panel is folded.
   */
function languagesPanel(model) {
    const c = model.data;
    const i = c.identity;
    const slots = i.languageSlots || { int: 0, linguistics: 0, extra: 0, total: 0, known: 0 };
    const langs = i.languages || [];
    const spare = slots.total - slots.known;
    const shut = !!c.uiPrefs?.collapsed?.languages;
    const spoken = [...String(i.nativeLanguages || '').split(/[,;]/), ...langs]
      .map((s) => String(s).trim()).filter(Boolean);
    const head = `<h3>Languages
        <span class="badge${spare < 0 ? ' err' : ''}" title="Languages known / slots from Int, Linguistics and Extra.">${slots.known} / ${slots.total}</span>
        ${foldButton(null, 'languages', {
    open: !shut, cls: 'disclose', title: shut ? 'Open the list to edit it' : 'Fold it down to one line',
  })}
      </h3>`;
    if (shut) {
      /*
       * A textarea rather than an input, because an input is one line by
       * definition: a character with a good Int bonus and ranks in Linguistics
       * speaks more languages than fit across a third of a row, and the rest
       * of them scrolled out of sight with nothing to say they were there.
       *
       * It is still a form control rather than a div, because the Copy button
       * beside it reads `.value`, and because a field is what you can click
       * into and select all of. `#bindReadOnlyBoxes` sizes it to its content
       * after every render, so the box is as tall as the list and never grows
       * a scrollbar of its own.
       */
      return `<section class="panel collapsed">
        ${head}
        <div class="langcopy">
          <textarea class="ro" data-post="languages" readonly rows="1" spellcheck="false"
            placeholder="No languages yet." aria-label="Every language spoken">${esc(spoken.join(', '))}</textarea>
          <button data-view data-copy="languages" title="Copy the list.">Copy</button>
        </div>
        ${tonguesBox(model)}
      </section>`;
    }
    return `<section class="panel">
      ${head}
      <div class="fieldgrid">
        ${field('Native', text('identity.nativeLanguages', i.nativeLanguages, 'Common'))}
        ${field('From Int', `<span class="value" title="One per point of Intelligence bonus">${slots.int}</span>`)}
        ${field('From Linguistics', `<span class="value" title="One per Linguistics rank">${slots.linguistics}</span>`)}
        ${field('Extra slots', exprField('data-set="identity.languageExtra"', i.languageExtra, {
          width: '100%',
          value: typeof i.languageExtra === 'string' && i.languageExtra.trim() ? slots.extra : null,
          error: slots.extraError,
          title: 'A number or a formula, e.g. floor(level / 2)',
        }))}
        ${field('Any other language', select('identity.tongues', i.tongues, TONGUES, 'Not understood'))}
      </div>
      <div class="langlist">
        ${langs.map((l, li) => `<span class="lang" data-rowdrop="identity.languages|${li}" data-rowaxis="x">
          ${grip()}
          ${itemText('identity.languages', li, 'self', l, 'Language')}
          ${removeButton('identity.languages', li, { what: 'language', tiny: true })}
        </span>`).join('')}
      </div>
      <div class="pair" style="margin-top:8px">
        ${addButton('identity.languages', 'Add language', '')}
        <span class="hint">${spare > 0 ? `${spare} slot${spare === 1 ? '' : 's'} free`
    : spare < 0 ? `${-spare} over the limit` : 'all slots used'}</span>
      </div>
      <p class="hint">Native languages are free. You get one slot per point of Int bonus and one per
        Linguistics rank. <strong>Extra</strong> takes a number or a formula for slots a race
        or a trait adds. <strong>Any other language</strong> is for magic that does the understanding:
        it decides what <strong>Speak and understand</strong> will translate, and takes no slot.</p>
      ${tonguesBox(model)}
    </section>`;
  }


/**
 * Damage and drain beside a score: what each comes to, and what a score
 * worn to nothing means. Drawn under the score's row so the grid keeps its
 * columns.
 */
function harmMark(k, a) {
    // The working score and modifier beside it already carry both; this says why.
    const { damage, drain } = abilityHarm(a);
    if (!damage && !drain) return '';
    const bits = [damage ? `${damage} damage (${minus(-Math.floor(damage / 2))} mod)` : '', drain ? `${drain} drain` : ''].filter(Boolean);
    const collapse = abilityCollapse(k, a);
    return `<span class="abharm${collapse ? ' bad' : ''}">${esc(bits.join(', '))}${collapse ? `; ${esc(collapse)}` : ''}</span>`;
  }

/** The six damage and drain boxes, folded away until something is in them. */
function abilityHarmTable(model) {
    const c = model.data;
    const any = ABILITIES.some((k) => { const h = abilityHarm(c.abilities[k]); return h.damage || h.drain; });
    const body = `<div class="tablewrap"><table class="abdmg">
      <thead><tr><th></th>${ABILITIES.map((k) => `<th class="num">${ABILITY_LABELS[k]}</th>`).join('')}</tr></thead>
      <tbody>
        <tr><th scope="row" title="Every 2 points of damage give −1 to the modifier. A New day heals 1 point of each.">Damage</th>
          ${ABILITIES.map((k) => `<td>${num(`abilities.${k}.damage`, c.abilities[k]?.damage, `min="0" aria-label="${ABILITY_LABELS[k]} damage"`)}</td>`).join('')}</tr>
        <tr><th scope="row" title="Lowers the score itself. Rest does not heal it.">Drain</th>
          ${ABILITIES.map((k) => `<td>${num(`abilities.${k}.drain`, c.abilities[k]?.drain, `min="0" aria-label="${ABILITY_LABELS[k]} drain"`)}</td>`).join('')}</tr>
      </tbody></table></div>`;
    return collapsibleSub(model, 'ability-harm', 'Damage &amp; drain', body, '', !any);
  }

function abilityScoresPanel(model) {
    const c = model.data;
    const cs = model.conditionState;
    const built = !!c.statsBuild;
    return `<section class="panel">
      <h3>Ability scores</h3>
      <div class="ability-head">
        <span>&nbsp;</span><span>Score</span><span>Mod</span>
        <span class="h-temp">Temp</span><span class="h-temp">Mod</span><span>Roll</span>
      </div>
      <div class="abilities">
        ${ABILITIES.map((k) => {
          const a = c.abilities[k];
          const moved = cs.changed && cs.deltas[k];
          // Both scores carry their whole working: the permanent one is ten
          // columns on a tab most players never open, and the temporary one
          // is that plus five more.
          const tip = (key, extra = '') => esc(workingTitle(model.breakdown(key), extra));
          // And the key the hover panel opens from -- on the read-outs only.
          // A panel standing under a field you are typing in covers the next
          // field, and a score typed in by hand has no working worth opening.
          const bd = (key, extra = '') => ` data-bd="${esc(key)}"${extra ? ` data-bdx="${esc(extra)}"` : ''}`;
          return `<div class="ability">
            <span class="ab abmark" data-ab="${k}">${ABILITY_LABELS[k]}</span>
            ${built
              ? `<span class="mod working" title="${tip(k)}"${bd(k)}>${a.score}</span>`
              : `<input type="number" value="${a.score}" data-set="abilities.${k}.score" aria-label="${ABILITY_LABELS[k]} score" title="${tip(k)}">`}
            <span class="mod">${fmt(a.mod)}</span>
            ${moved
              ? movedValue(`${cs.scores[k]}`, cs.scores[k] - (a.workingScore ?? a.tempScore), {
                tag: 'span',
                cls: 'mod temp-score working',
                title: workingTitle(model.breakdown(`${k}.temp`), `${a.workingScore ?? a.tempScore} before conditions`),
                attrs: bd(`${k}.temp`, `${a.workingScore ?? a.tempScore} before conditions`).trim(),
              })
              : built
                ? `<span class="mod temp-score working${abilityHarm(a).drain ? ' harmed' : ''}" title="${tip(`${k}.temp`)}"${bd(`${k}.temp`)}>${a.workingScore ?? a.tempScore}</span>`
                : `<input class="temp-score" type="number" value="${a.tempScore}" data-set="abilities.${k}.tempScore" aria-label="${ABILITY_LABELS[k]} temporary score" title="${tip(`${k}.temp`)}">`}
            ${movedValue(fmt(a.totalMod + (moved ? cs.deltas[k] : 0)), moved ? cs.deltas[k] : 0, {
    tag: 'span', cls: 'mod temp temp-mod', title: moved ? `${fmt(a.totalMod)} before conditions` : '', keep: true,
  })}
            ${rollButton(model, 'ability', k, `a ${ABILITY_LABELS[k]} check`, cs)}
            ${harmMark(k, a)}
          </div>`;
        }).join('')}
      </div>
      ${abilityHarmTable(model)}
      ${built ? `<p class="hint" style="margin-top:8px">
        Scores are built from point buy, race, ABP and other sources.
        Edit them on the <strong>Stats</strong> tab.
      </p>` : ''}
      ${cs.changed && ABILITIES.some((k) => cs.deltas[k]) ? `<p class="hint warn">
        Scores and modifiers in red include the ticked conditions.
      </p>` : ''}
    </section>`;
  }


function acPanel(model) {
    const d = model.data.defenses;
    const cs = model.conditionState;
    const cell = (key, base) => `<td class="num total">${movedInline(cs, key, base, String, model)}</td>`;
    return `<section class="panel fit">
      <h3>Armor class</h3>
      <div class="tablewrap"><table class="defense fitcols">
        <thead><tr><th></th><th class="num">Total</th>
          <th class="num" title="Your own flat bonus">Misc</th>
          ${sheetBonusHead()}</tr></thead>
        <tbody>
          <tr><td>Armor Class</td>${cell('ac', d.ac)}
            <td class="num">${num('defenses.miscAC', d.miscAC, 'style="width:3.6rem"')}</td>
            ${sheetBonusCell(model, 'defenses.ac')}</tr>
          <tr><td>Touch</td>${cell('touch', d.touch)}
            <td class="num" title="Misc AC does not apply to touch AC.">—</td>
            ${sheetBonusCell(model, 'defenses.touch')}</tr>
          <tr><td>Flat-footed</td>${cell('flatFooted', d.flatFooted)}
            <td class="num">${roField(d.miscAC || 0, 'The Misc AC above. It applies to flat-footed AC.', 'style="width:3.6rem"')}</td>
            ${sheetBonusCell(model, 'defenses.flatFooted')}</tr>
          <tr><td title="10 + BAB + Str + Dex + special size modifier, plus circumstance, deflection, dodge, insight, luck, morale, sacred and profane AC bonuses and all AC penalties.">CMD</td>${cell('cmd', d.cmd)}
            <td class="num">${num('defenses.miscCMD', d.miscCMD, 'style="width:3.6rem"')}</td>
            ${sheetBonusCell(model, 'defenses.cmd')}</tr>
        </tbody>
      </table></div>
      ${cs.acVsMelee || cs.acVsRanged ? `<p class="hint warn">
        ${cs.acVsMelee ? `${fmt(cs.acVsMelee)} AC against melee` : ''}${cs.acVsMelee && cs.acVsRanged ? ', ' : ''}${
          cs.acVsRanged ? `${fmt(cs.acVsRanged)} AC against ranged` : ''} from conditions, in addition to the numbers above.
      </p>` : ''}
      <div class="statline"><span class="label">AC ability</span>
        <span class="value pair slots">${abilitySelect('defenses.acStat1', d.acStat1)}
          <span class="hint">+</span>${abilitySelect('defenses.acStat2', d.acStat2)}</span></div>
      <div class="statline"><span class="label">Uncanny dodge</span>
        <span class="value">${check('defenses.uncannyDodge', d.uncannyDodge)}</span></div>
      <div class="defboxes">
      ${defenceBox(model, 'spellResistance', 'Spell resistance', 'Yes (17), or {= 11 + level}')}
      ${defenceBox(model, 'dr', 'DR', '5/magic')}
      ${defenceBox(model, 'resistance', 'Resistance', 'fire 10, cold 5')}
      ${defenceBox(model, 'weakness', 'Vulnerability', 'sonic 5')}
      ${defenceBox(model, 'immunities', 'Immunities', 'sleep, paralysis')}
      </div>
      <p class="hint">These five boxes accept <code>{…}</code> formulas. Each part is a bonus
        target: <code>{dr.magic += 2}</code>, <code>{resistance.fire += 5}</code>,
        <code>{immune.sleep += 1}</code>, <code>{defenses.sr += 2}</code>. A bonus to a part the box
        does not have adds that part, so a misspelled name adds a new part instead of an error.</p>
      ${sheetBonusHint('Deflection, natural armor, insight and the rest')}
    </section>`;
  }

  /**
   * The name each defence box is parsed under, and the destination that
   * reaches every part of it at once. Immunities have no family total:
   * an immunity is a switch, not an amount, so there is nothing to add to.
   */
  const DEFENCE_BOXES = {
    spellResistance: { family: null, dest: 'defenses.sr', parts: 'sr' },
    dr: { family: 'dr', dest: 'defenses.dr', parts: 'dr' },
    resistance: { family: 'resistance', dest: 'defenses.resistance', parts: 'resistance' },
    weakness: { family: 'weakness', dest: 'defenses.weakness', parts: 'weakness' },
    immunities: { family: 'immune', dest: null, parts: 'immunities' },
  };

/**
 * One of the five defence boxes: what was typed, and what it comes to.
 *
 * The box itself is prose, so a DR that follows half your level is written
 * as the rule it is. Underneath, whenever a bonus has reached it from
 * somewhere else on the sheet, is the line as it now stands -- because the
 * box has to go on saying what was written in it (the same reason a skill's
 * Misc column is never folded into), and because "18/magic" appearing in a
 * box holding "5/magic" would be the sheet lying about what the player typed.
 *
 * The tooltip on that line names every rule that moved it, part by part, so
 * the number is followed back rather than guessed at.
 */
function defenceBox(model, key, label, example) {
    const d = model.data.defenses;
    const spec = DEFENCE_BOXES[key];
    const calc = d.calc || {};
    const parts = key === 'spellResistance' ? [] : (calc[spec.parts] || []);
    const moved = key === 'spellResistance'
      ? !!calc.sr?.bonus
      : parts.some((p) => p.bonus || p.granted);
    const now = key === 'spellResistance' ? calc.sr?.text
      : key === 'dr' ? calc.drText
        : key === 'resistance' ? calc.resistanceText
          : key === 'weakness' ? calc.weaknessText : calc.immunitiesText;
    // One badge for the box, gathered across the family destination and
    // every named part, saying the line as it now stands; its panel has one
    // row a rule, each naming the part it went to.
    const names = [spec.dest, ...parts.map((p) => p.key)];
    return `<div class="statline defbox">
      <span class="label" title="${esc(`For example: ${example}`)}">${esc(label)}</span>
      <span class="value">${prose(model, `data-set="defenses.${key}"`, d[key], 1, 'grow')}
        ${moved ? forwardedBadge(model, names, { shown: now || '—' }) : ''}</span></div>`;
  }


function savesPanel(model) {
    const s = model.data.saves;
    const cs = model.conditionState;
    return `<section class="panel fit">
      <h3>Saving throws</h3>
      <div class="tablewrap"><table class="saves stacked fitcols" data-fold="shut">
        <thead><tr><th>Save</th><th class="num">Total</th>
          <th class="num" title="From the Classes table (gestalt)">Base</th>
          <th>Ability</th><th title="A second ability that adds its modifier">2nd</th>
          ${sheetBonusHead()}</tr></thead>
        <tbody>${[['fortitude', 'Fortitude'], ['reflex', 'Reflex'], ['will', 'Will']].map(([k, label]) => `
          <tr>
            <td data-stack="name">${label}</td>
            <td class="num total" data-stack="head"><span class="rollpair">${movedInline(cs, k, s[k].total, fmt, model)}${
  rollButton(model, 'save', k, `a ${label} save`, cs)}</span></td>
            <td class="num" data-label="Base" title="From the Classes table">${s[k].base}</td>
            <td data-label="Ability">${abilitySelect(`saves.${k}.stat1`, s[k].stat1)}</td>
            <td data-label="2nd ability">${abilitySelect(`saves.${k}.stat2`, s[k].stat2)}</td>
            ${sheetBonusCell(model, `saves.${k}.total`)}
          </tr>`).join('')}</tbody>
      </table></div>
      <p class="hint">Base saves come from the Classes table.</p>
      ${sheetBonusHint('Resistance bonuses, ABP and traits')}
    </section>`;
  }


/**
 * Initiative, as a row of its own: the ability it runs on, a second one
 * where a rule adds it, a Misc box, and the Other column every reconciled
 * number carries. It had a big number on the Overview and nothing to edit
 * behind it -- the ability came from the import and the rest was offset.
 */
function initiativePanel(model) {
    const c = model.data;
    const cs = model.conditionState;
    return `<section class="panel fit">
      <h3>Initiative</h3>
      <div class="tablewrap"><table class="saves stacked fitcols" data-fold="shut">
        <thead><tr><th></th><th class="num">Total</th>
          <th>Ability</th><th title="A second ability that adds its modifier">2nd</th>
          <th class="num" title="Your own bonus, such as from a trait, feat or familiar.">Misc</th>
          ${sheetBonusHead()}</tr></thead>
        <tbody>
          <tr>
            <td data-stack="name">Initiative</td>
            <td class="num total" data-stack="head"><span class="rollpair">${movedInline(cs, 'initiative', c.hp.initiative, fmt, model)}${
  rollButton(model, 'initiative', 'self', 'initiative', cs)}</span></td>
            <td data-label="Ability">${abilitySelect('hp.initAbility', c.hp.initAbility || 'Dex')}</td>
            <td data-label="2nd ability">${abilitySelect('hp.initAbility2', c.hp.initAbility2)}</td>
            <td class="num" data-label="Misc">${num('hp.initMisc', c.hp.initMisc, 'style="width:3.6rem"')}</td>
            ${sheetBonusCell(model, 'initiative')}
          </tr>
        </tbody>
      </table></div>
      ${sheetBonusHint('Improved Initiative, a trait, a familiar’s Alertness')}
    </section>`;
  }


function attackPanel(model) {
    const c = model.data;
    const cs = model.conditionState;
    return `<section class="panel fit">
      <h3>Attack</h3>
      ${lineHtml('Melee', `${movedInline(cs, 'melee', c.attack.totalMelee, fmt, model)}${
        rollButton(model, 'mode', 'melee', 'a melee attack', cs)}`, true)}
      ${lineHtml('Ranged', `${movedInline(cs, 'ranged', c.attack.totalRanged, fmt, model)}${
        rollButton(model, 'mode', 'ranged', 'a ranged attack', cs)}`, true)}
      ${lineHtml('CMB', `${movedInline(cs, 'cmb', c.attack.totalCmb, fmt, model)}${
        rollButton(model, 'mode', 'cmb', 'a combat maneuver', cs)}`, true)}
      ${line('Iteratives', c.attack.iterative)}
      ${(() => {
    // BAB comes off the class table now, gestalt-style, so the field is a
    // read-out with an override behind it -- the same arrangement as a class's
    // Levels, and for the same reason.
    const base = Number(c.attack.babBase) || 0;
    const over = c.attack.babOverride == null ? null : Number(c.attack.babOverride);
    const why = over == null
      ? `From the Classes table: the best BAB progression among the classes on each level, summed and floored. Type a number to override it.`
      : `Pinned at ${over}. The Classes table comes to ${base}; clear the box to go back to that.`;
    return lineHtml('Base attack bonus', autoNum('data-set="attack.babOverride"', over, {
      auto: true, placeholder: base, width: '4.2rem', title: why, label: 'Base attack bonus',
    }));
  })()}
      ${editLine('Misc attack bonus', 'attack.miscBonus', c.attack.miscBonus)}
      ${cs.changed && cs.delta.damage ? `<p class="hint warn">${fmt(cs.delta.damage)} on weapon damage rolls from ${cs.sources}.</p>` : ''}
      <div class="tablewrap" style="margin-top:8px"><table class="attackmodes fitcols">
        <thead><tr><th>Mode</th>
          <th class="num" title="An alternate uses the same attack with a different ability.">Total</th>
          ${sheetBonusHead()}
          <th>Ability</th><th title="A second ability that adds its modifier">2nd</th></tr></thead>
        <tbody>${ATTACK_MODES.map((k) => {
          const alt = ALT_ATTACK_OF[k];
          const shut = !!model.data.uiPrefs?.collapsed?.[`atk:${alt || k}`];
          // An alternate is folded into the attack it is an alternate of: the
          // caret is on that row and says what is under it, so a sheet with
          // nothing but a finesse swap does not carry six rows to say three.
          if (alt && shut) return '';
          const total = attackModeTotal(c, k) ?? 0;
          const delta = cs.changed && cs.delta[k] ? cs.delta[k] : 0;
          const altOf = ATTACK_MODES.find((m) => ALT_ATTACK_OF[m] === k);
          const altTotal = altOf ? attackModeTotal(c, altOf) ?? 0 : 0;
          const altStat = altOf ? (c.attack.modes[altOf]?.stat1 || '—') : '';
          const caret = altOf ? foldButton(model, `atk:${k}`, {
            open: !shut,
            cls: 'disclose',
            title: shut ? `Show the alternate (${altStat}, ${fmt(altTotal)})` : 'Hide the alternate',
          }) : '';
          // An alternate is the base attack with one ability swapped, so it
          // is already carrying the base's Other -- editing it here would be
          // editing the same number twice. The number is shown all the same,
          // read-only, so the row adds up in front of the reader.
          const other = alt
            ? `<td class="num" data-label="Other">${roValue(model.offsetOf(ATTACK_MODE_KEY[alt]),
              `Shares ${ATTACK_MODE_LABELS[alt]}'s. An alternate is that attack with a different ability.`)}</td>`
            : sheetBonusCell(model, ATTACK_MODE_KEY[k]);
          return `
          ${/* Not a stacked table, deliberately. Folded to a name and a total it
                would say exactly what the three big stat lines above it already
                say, and every row here carries a disclosure of its own for its
                alternate -- a second caret beside that one reads as a bug. It
                keeps its 188px of scroll. */''}
          <tr class="${alt ? 'altrow' : ''}"><td>${caret}${ATTACK_MODE_LABELS[k]}</td>
            ${/* Only a real mode has a working of its own: an alternate is the
                  same attack with another ability in the slot, and shares its
                  BAB, misc, size and reconciliation. */''}
            <td class="num total"><span class="rollpair">${movedInline(cs, k, total, fmt, alt ? null : model)}${
  rollButton(model, 'mode', k, `${ATTACK_MODE_LABELS[k].toLowerCase()} attacks`, cs)}</span></td>
            ${other}
            <td>${abilitySelect(`attack.modes.${k}.stat1`, c.attack.modes[k]?.stat1)}</td>
            <td>${abilitySelect(`attack.modes.${k}.stat2`, c.attack.modes[k]?.stat2)}</td>
          </tr>`;
        }).join('')}</tbody>
      </table></div>
      <p class="hint">Base attack bonus comes from the Classes table. An <strong>alternate</strong>
        is the same attack with a different ability, such as Dex for a finesse weapon or Wis for a
        monk's unarmed strike. It shares the same BAB, misc and size bonuses.</p>
      ${sheetBonusHint('a weapon’s enhancement, a size bonus, anything a talent added')}
    </section>`;
  }

  /**
   * Movement, with the bonus as a formula field.
   *
   * The bonus is where class features land -- fast movement, a boots-of-
   * striding enhancement -- and those are rules, so the field takes one:
   * `floor(level / 3) * 10` stays right as the character levels. The final
   * column is the model's, so it moves the moment either field does.
   */
function speedPanel(model) {
    const c = model.data;
    const cs = model.conditionState;
    const speeds = c.identity.speeds || [];
    return `<section class="panel fit">
      <h3>Speed</h3>
      ${speedTable('identity.speeds', speeds, speeds.map((sp) => ({
    bonus: sp.bonusNum, error: sp.bonusError, handle: sp.handle, final: sp.final,
    loadSlowed: sp.loadSlowed,
  })), {
    named: true,
    exampleFor: ' for fast movement',
    // What conditions and buffs do to the rate, where they move it.
    final: (i, w) => {
      const adj = cs.speeds[i];
      const moved = cs.changed && adj && adj.adjusted !== adj.final
        ? movedValue(`${adj.adjusted} ft.`, adj.adjusted - adj.final, { base: `${adj.final} ft.`, sources: cs.sources })
        : null;
      if (!w.loadSlowed) return moved;
      return `${moved ?? `${Number(w.final) || 0} ft.`} <span class="badge" title="Reduced by a medium or heavy load.">load</span>`;
    },
    badge: (handle) => forwardedBadge(model, handle),
  })}
      <p class="hint">Bonus accepts a formula, such as <code>floor(level / 3) * 10</code> for
        fast movement. Each rate is named by its type: formulas read <code>speed.land</code>, and a
        feature adds to it with <code>{speed.land += 10}</code>, or to every speed with
        <code>{speed += 10}</code>. A rate can read the rates above it, not below.</p>
    </section>`;
  }

  /**
   * Weapon and armor proficiencies, as the lists a class hands them out in.
   *
   * The weapon side is the same four terms the Gear weapon rows carry --
   * familiarity, handedness, weapon group, and the weapon itself -- so a row
   * there can be read against this and say when it is not covered. Armor is
   * its weights and shields their kinds; the chips are toggles, and specific
   * weapons are typed in like languages.
   */
function proficienciesPanel(model) {
    const p = model.data.identity.proficiencies || {};
    const chips = (list, options, title = '') => `<div class="chips" role="group"${title ? ` aria-label="${esc(title)}"` : ''}>
      ${options.map((o) => `<button class="chip-toggle" data-action="prof-toggle" data-list="${list}"
        data-value="${esc(o)}" aria-pressed="${(p[list] || []).includes(o)}">${esc(o)}</button>`).join('')}
    </div>`;
    const row = (label, body, hint = '') => `<div class="profrow">
      <span class="tlabel"${hint ? ` title="${esc(hint)}"` : ''}>${esc(label)}</span>${body}</div>`;
    const weapons = p.weapons || [];
    const named = weapons.filter((w) => String(w).trim());
    // The named weapons are a list a race or a class hands over once and then
    // nobody edits again, and it is the longest thing in the panel. Folded
    // away it is a sentence; opened it is the fields it was.
    const wkey = 'prof-weapons';
    const wshut = !!model.data.uiPrefs?.collapsed?.[wkey];
    const summary = [
      ...(p.familiarities || []).map((f) => `${f.toLowerCase()} weapons`),
      ...(p.handedness || []).map((h) => `${h.toLowerCase()} weapons`),
      ...(p.groups || []).map((g) => `${g.toLowerCase()} group`),
      ...named,
    ];
    return `<section class="panel proficiencies">
      <h3>Proficiencies</h3>
      <div class="profgrid">
        <div class="profcol">
          <h4>Weapons</h4>
          ${row('Familiarities', chips('familiarities', WEAPON_FAMILIARITY, 'Weapon familiarities'), 'Simple, martial and exotic weapons.')}
          ${row('Handedness', chips('handedness', WEAPON_HANDEDNESS, 'Weapon handedness'), 'Such as all light weapons or all one-handed weapons.')}
          ${row('Weapon groups', chips('groups', WEAPON_GROUPS.filter((g) => g !== 'Veil'), 'Weapon groups'), 'The fighter weapon groups')}
        </div>
        <div class="profcol">
          <h4>Armor</h4>
          ${row('Armor', chips('armor', ARMOR_PROFICIENCIES, 'Armor proficiencies'), 'Light, medium and heavy armor. Some systems also have an unarmored proficiency.')}
          <h4>Shields</h4>
          ${row('Shields', chips('shields', SHIELD_PROFICIENCIES, 'Shield proficiencies'), 'Ticking None clears the other kinds, and ticking a kind clears None.')}
          <label class="fld" style="margin-top:8px"><span>Notes
            <span class="hint">(anything the lists do not cover)</span></span>
            ${area('identity.proficiencies.notes', p.notes, 2)}</label>
        </div>
      </div>
      <!-- The named weapons take the whole panel rather than half of it: a
           race's list runs to a dozen, and a dozen chips in a half-width
           column is a dozen rows. -->
      <div class="profrow profwide">
        <span class="tlabel">
          ${foldButton(model, wkey, {
    open: !wshut, cls: 'foldchip', title: 'Individual weapons, such as a race\'s or class\'s weapon list.',
    text: `${wshut ? '▸' : '▾'} Specific weapons${named.length ? `<span class="badge">${named.length}</span>` : ''}`,
  })}
        </span>
        <div class="profweaponbody">
          ${wshut
    ? `<span class="profnamed" title="Click the caret to edit them">${named.length
      ? esc(named.join(', ')) : 'none named'}</span>`
    : `<div class="langlist proflist">
            ${weapons.map((w, i) => `<span class="lang">
              ${itemText('identity.proficiencies.weapons', i, 'self', w, 'Weapon')}
              ${removeButton('identity.proficiencies.weapons', i, { what: 'weapon proficiency', tiny: true })}
            </span>`).join('')}
            ${addButton('identity.proficiencies.weapons', 'Add weapon', '')}
          </div>`}
        </div>
      </div>
      <p class="hint">${summary.length
    ? `Proficient with ${esc(summary.join(', '))}. `
    : 'No weapon proficiencies recorded. '}Weapons on the Equipment tab are checked against these by
        familiarity, handedness, group, name and <strong>As</strong> (the base weapon), and marked when
        not covered. Veil weapons follow the [Enhanced] rule. A weapon's own <strong>Proficient</strong>
        field overrides this. A nonproficient weapon takes −4 to hit; its card can turn the −4 off if
        Misc already includes it.</p>
    </section>`;
  }


function carryPanel(model) {
    const c = model.data;
    const abilities = ABILITIES.map((k) => [k, ABILITY_LABELS[k] || k]);
    return `<section class="panel">
      <h3>Carrying capacity</h3>
      <div class="statline"><span class="label">Carrying score</span>
        <span class="value">${select('carry.ability', c.carry?.ability || 'str', abilities, null,
    { attrs: 'title="The ability used for carrying capacity. Usually Strength."' })}</span></div>
      ${['light', 'medium', 'heavy', 'offGround', 'pushDrag'].map((k) => line(
        k === 'offGround' ? 'Off ground' : k === 'pushDrag' ? 'Push / drag' : k[0].toUpperCase() + k.slice(1),
        c.carry?.[k] != null ? `${c.carry[k]} lbs` : '—',
      )).join('')}
      ${line('Currently carried', `${c.carry?.carried ?? 0} lbs`)}
      ${loadLine(c)}
      ${editLine('Ant Haul multiplier', 'carry.antHaul', c.carry?.antHaul ?? 1)}
      ${editLine('Carry score bonus', 'carry.strBonus', c.carry?.strBonus ?? 0)}
      <div class="statline"><span class="label">Quadruped</span>
        <span class="value">${check('carry.quadruped', c.carry?.quadruped)}</span></div>
      <div class="statline"><span class="label">Apply load penalties</span>
        <span class="value">${check('carry.applyLoad', c.carry?.applyLoad !== false, '',
    'A medium or heavy load caps Dex to AC, has a check penalty, and cuts land speed. Untick for a table that does not track encumbrance.')}</span></div>
    </section>`;
  }

  /* ---------------- classes (gestalt) ---------------- */

  /**
   * The class table, and the levels each class actually runs for.
   *
   * Levels is a read-out before it is a field: the number is how often the
   * Planner features that class at or below the character's own level, which
   * is what every other tab means by "class level". Left alone it stays that
   * count and moves when the Planner does; a number typed in pins it instead,
   * and clearing the box hands it back.
   *
   * The gestalt summary under the table is for a character running more than
   * one class track. On a single track there is no best-of to take, so the
   * same three numbers are said without the gestalt language.
   */
function classesPanel(model, ctx) {
    const c = model.data;
    const g = c.gestalt || { saves: {} };
    const sv = (k) => g.saves?.[k] || {};
    const level = Number(c.identity.level) || 0;
    // Gestalt off (a campaign rule): one class a level, each its own progression.
    const core = !campaignRules(c).gestalt;
    const gestalt = !core && (c.progression?.tracks ?? 1) > 1;
    // Classes the Planner gives no level to, with gestalt off.
    const idle = core ? (c.classes || []).filter((x) => x.name && !x.gestaltLevels).map((x) => x.name) : [];
    const aligns = model.alignedSteps().filter((s) => s.class);
    // The sub-system picker: a row of toggles under the class it belongs to.
    // Marking a system badges its tabs in the ⚙ manager and puts them on the
    // session view's bar before anything is typed into them.
    const sysButton = (x, i) => {
      const n = (x.systems || []).length;
      const open = ctx.openClassSystems === i;
      return `<button data-action="class-systems" data-index="${i}" aria-expanded="${open}"
        title="Choose the sub-systems this class uses. Their tabs are marked on the ⚙ tab and shown in session view.">
        ${open ? '▾' : '▸'} ${n || '—'}</button>`;
    };
    const sysPicker = (x, i) => {
      if (ctx.openClassSystems !== i) return '';
      const on = new Set(x.systems || []);
      const known = new Set(GAME_SYSTEMS.map((s) => s.id));
      const extra = [...on].filter((id) => !known.has(id));
      return `<tr class="syspicker"><td colspan="11">
        <p class="hint" style="margin:2px 0 6px">
          The sub-systems ${esc(x.name || 'this class')} uses. Their tabs are marked on the ⚙ tab
          and shown on the session view's bar.
        </p>
        <div class="pair" style="flex-wrap:wrap">
          ${GAME_SYSTEMS.map((s) => `<button data-action="class-system-toggle" data-index="${i}"
            data-system="${s.id}" aria-pressed="${on.has(s.id)}">${esc(s.label)}</button>`).join('')}
          ${extra.map((id) => `<button data-action="class-system-toggle" data-index="${i}"
            data-system="${esc(id)}" aria-pressed="true"
            title="A system from an extension pack that has no tab in this app.">${esc(id)}</button>`).join('')}
        </div>
      </td></tr>`;
    };
    return `<section class="panel span2">
      <h3>Classes</h3>
      <div class="tablewrap squeeze"><table class="classes stacked cardrows">
        <colgroup><col class="cls"><col class="lvl"><col class="hd"><col class="bab">
          <col class="save"><col class="save"><col class="save">
          <col class="ranks"><col class="arch"><col class="sys"><col class="tools"></colgroup>
        <thead><tr>
          <th>Class</th>
          <th class="num" title="The number of levels in this class, from the Planner. Saves, hit points, BAB and casting use it. Type a number to override it.">Levels</th>
          <th class="num">HD</th>
          <th title="Base attack progression. The character's BAB uses the best one at each level.">BAB</th>
          <th class="mid" title="Good Fortitude">Fort</th><th class="mid" title="Good Reflex">Ref</th><th class="mid" title="Good Will">Will</th>
          <th class="num" title="Skill ranks per level">Ranks</th>
          <th>Archetypes</th>
          <th title="The sub-systems this class uses.">Systems</th><th></th>
        </tr></thead>
        <tbody>${c.classes.map((x, i) => {
          const over = x.levelsOverride == null ? null : Number(x.levelsOverride);
          // What the box goes back to when cleared: the Planner's rows, or
          // every level when the Planner never names the class.
          const planned = plannedLevels(model, x.name, level).filter(Boolean).length;
          const auto = planned || level;
          const from = planned
            ? `the Planner lists it on ${planned} of ${level} level${level === 1 ? '' : 's'}`
            : `the Planner does not list it, so it counts every level (${level})`;
          // Levels a prestige class adds as an aligned class, which count for
          // class features and not here.
          const aligned = aligns.filter((s) => s.class === x.name && s.level <= level);
          const from2 = [...new Set(aligned.map((s) => s.prestige))];
          const extra = aligned.length
            ? ` ${from2.join(' and ')} add${from2.length === 1 ? 's' : ''} ${aligned.length} aligned level${aligned.length === 1 ? '' : 's'} for class features.`
            : '';
          const why = over == null
            ? `${from[0].toUpperCase()}${from.slice(1)}. Type a number to override it.${extra}`
            : `Set to ${over}. If cleared, ${from}.${extra}`;
          return `<tr>
          <td data-stack="name">${itemText('classes', i, 'name', x.name)}</td>
          <td class="num" data-label="Levels" data-inline="spec">${autoNum(`data-item="classes|${i}|levelsOverride"`, over, {
    auto: true, placeholder: auto, title: why, label: `Levels of ${x.name || 'this class'}`,
  })}</td>
          <td class="num" data-label="Hit die" data-inline="spec">${progressionSelect(i, 'hd', x.hd,
    HIT_DICE.map((d) => [d, `d${d}`]), `Hit die for ${x.name || 'this class'}`, (d) => `d${d}`,
    { count: x.gestaltBeaten?.hd, levels: x.gestaltBeaten?.levels, noun: 'hit die' })}</td>
          ${/* The progression, not a bonus: what the class adds to BAB per level.
              Kept as the fraction the rules state it in, because that is what
              the gestalt sum adds up and floors. */ ''}
          <td data-label="BAB" data-inline="spec">${progressionSelect(i, 'bab', x.bab, BAB_RATES,
    `BAB progression for ${x.name || 'this class'}`, String,
    { count: x.gestaltBeaten?.bab, levels: x.gestaltBeaten?.levels, noun: 'progression' })}</td>
          <td class="mid" data-label="Good Fort" data-inline="save">${itemCheck('classes', i, 'goodFort', x.goodFort)}</td>
          <td class="mid" data-label="Good Ref" data-inline="save">${itemCheck('classes', i, 'goodRef', x.goodRef)}</td>
          <td class="mid" data-label="Good Will" data-inline="save">${itemCheck('classes', i, 'goodWill', x.goodWill)}</td>
          ${/* Ranks is the fourth of the four numbers a class advances at, and
                sits after the saves only because that is the column order. The
                card puts it back with the other three; see `data-inline` in the
                stylesheet, which groups by `order` rather than by markup so the
                table's columns are left alone. */''}
          <td class="num" data-label="Ranks" data-inline="spec">${itemNum('classes', i, 'skillRanks', x.skillRanks)}</td>
          <td data-label="Archetypes">${(Array.isArray(x.archetypeStack) && x.archetypeStack.length) ? `<span class="pills">${x.archetypeStack.map((a) => `
            <span class="pill" title="${esc(`${a.name}: an archetype from an extension pack.${a.removedCells?.length ? ` Replaced ${[...new Set(a.removedCells.map((r) => r.name))].join(', ')}.` : ''}${a.touches?.length ? ` Changes: ${a.touches.join(', ')}.` : ''} × removes it and restores the class's features.`)}">
              ${esc(a.name)}${removeAction('arch-remove', { class: x.name, name: a.name }, { what: a.name })}
            </span>`).join('')}</span>` : ''}${archetypeCell(model, x, i)}</td>
          <td class="mid" data-label="Systems">${sysButton(x, i)}</td>
          ${rowTools('classes', i)}
        </tr>${sysPicker(x, i)}`;
        }).join('')}</tbody>
      </table></div>
      <div style="margin-top:8px">${addButton('classes', 'Add class', blankClassRow())}</div>
      <div class="fieldgrid" style="margin-top:8px">
        <div class="statline"><span class="label">Save bases${gestalt ? ' (gestalt)' : ''}</span>
          <span class="value">Fort ${sv('fortitude').base ?? 0} &middot;
            Ref ${sv('reflex').base ?? 0} &middot; Will ${sv('will').base ?? 0}</span></div>
        <div class="statline"><span class="label">Base attack bonus${gestalt ? ' (gestalt)' : ''}</span>
          <span class="value" title="${esc(`${g.babPerLevel ?? 0} per level, ${core ? 'each class rounded down separately' : 'summed and rounded down once'}${
    c.attack?.babOverride == null ? '' : `. Set to ${c.attack.babOverride} on the Attack panel`}.`)}"
            >+${esc(g.bab ?? 0)}${c.attack?.babOverride == null ? '' : ` <span class="badge">pinned +${esc(c.attack.babOverride)}</span>`}</span></div>
        <div class="statline"><span class="label">HP / level${gestalt ? ' (best HD)' : ''}</span>
          <span class="value">d${g.hpPerLevel || 0}</span></div>
        <div class="statline"><span class="label">Hit points from these classes</span>
          <span class="value" title="${esc(`${g.hdTotal ?? 0} from hit dice over ${level} level${level === 1 ? '' : 's'}, before Con, favored class, Toughness and mythic tiers.`)}"
            >${g.hdTotal ?? 0} &rarr; ${g.hp?.base ?? 0} total</span></div>
        ${core ? `<div class="statline"><span class="label">Skill ranks from classes</span>
          <span class="value" title="Each class's ranks per level, times its levels.">${g.ranksTotal || 0}</span></div>`
    : `<div class="statline"><span class="label">Skill ranks / level${gestalt ? ' (best)' : ''}</span>
          <span class="value">${g.ranksPerLevel || 0}</span></div>`}
      </div>
      <p class="hint">
        ${gestalt ? `Gestalt: each level uses the best progression among the classes at that level,
        from the Planner. Good saves give +2 once plus &frac12; per level. Poor saves give &#8531; per level.`
    : core ? `One class per level, from the Planner's first track. Each class's good saves give +2 plus
        &frac12; per level and poor saves &#8531; per level, and each class's base attack bonus is rounded
        down separately.${idle.length ? ` <strong>${esc(idle.join(', '))}</strong>
        ${idle.length === 1 ? 'has' : 'have'} no levels: add ${idle.length === 1 ? 'it' : 'them'} to the Planner's first track, or type a level count here.` : ''}`
      : `Good saves give +2 once plus &frac12; per level. Poor saves give &#8531; per level.`}
        The Saves, Attack and Hit points panels use these bases.${gestalt
    ? ` A hit die or progression that another class already beats has no effect; hover over it
        to see why.` : ''}
      </p>
    </section>`;
  }


  /* ----- the import offset, as a field -----

   * The four builders are in ui/badges.js, where the panel modules can reach
   * them; what they need from here is the model, so that is what is passed.
   */







/**
 * One of the three typed parts of the hit-point total, which takes a formula
 * as readily as a number: a favoured-class bonus is "one per level you took
 * it", and written out it stops going stale at the next level-up.
 */
function hpPart(c, key, title, width = '5.4rem') {
  const raw = c.hp[key];
  return exprField(`data-set="hp.${key}"`, raw ?? 0, {
    width,
    value: typeof raw === 'string' && raw.trim() ? c.hp[`${key}Resolved`] : null,
    error: c.hp[`${key}Error`],
    title,
  });
}

/**
 * Where the maximum came from, and the fields that decide it.
 *
 * The workbook worked hit points out on Character Info and this sheet only
 * kept the answer, so the four inputs it kept alongside -- the ability, the
 * favoured-class points, Toughness, the miscellany -- were imported and then
 * never shown. They are the difference between a total that moves with the
 * classes and one that does not, so they are fields, and the sum is spelled
 * out above them in the order the parts are added.
 *
 * The maximum itself is a read-out with an override behind it, the same
 * arrangement as the base attack bonus and a class's Levels: type a number to
 * pin it, clear the box to hand it back to the class table.
 */
function hpBuild(model) {
  const c = model.data;
  const g = c.gestalt?.hp || {};
  const level = Number(c.identity?.level) || 0;
  const base = Number(c.hp.base) || 0;
  const other = model.offsetOf('hp.total');
  const abilityMod = Number(g.abilityMod) || 0;
  const shut = !!c.uiPrefs?.collapsed?.['hp:build'];
  // How the dice count (campaign rules): which die each level, and how much of it.
  const rules = campaignRules(c);
  const dice = c.gestalt?.dice || [];
  const counted = { max: '', average: ', averaged after 1st', rolled: ', rolled after 1st' }[rules.hitPoints];

  // Only the parts that are doing something, so a plain character reads as
  // "dice plus Con" rather than as a form with four zeroes in it. A part that
  // takes hit points away is parenthesised rather than signed, because the
  // pluses between the terms are already doing that job.
  const term = (n) => (n < 0 ? `(${String(n).replace('-', '−')})` : String(n));
  const fcb = Number(c.hp.fcbResolved ?? c.hp.fcb) || 0;
  const tough = Number(c.hp.toughnessResolved ?? c.hp.toughness) || 0;
  const misc = Number(c.hp.miscResolved ?? c.hp.misc) || 0;
  const parts = [
    [term(c.gestalt?.hdTotal ?? 0), `hit dice over ${level} level${level === 1 ? '' : 's'}${counted}`],
    abilityMod ? [term(abilityMod * level), `${c.hp.ability || 'ability'}${
      c.hp.ability2 ? ` + ${c.hp.ability2}` : ''} ${fmt(abilityMod)} × ${level}`] : null,
    // The three typed parts as they resolved, since any of them may have been
    // written as a rule rather than a number.
    fcb ? [term(fcb), 'favored class'] : null,
    tough ? [term(tough * level), `Toughness ${fmt(tough)} × ${level}`] : null,
    model.mythicHp ? [term(model.mythicHp),
      `${c.mythic?.path || 'mythic'} tier ${c.identity?.mythicTier || 0}`] : null,
    misc ? [term(misc), 'misc'] : null,
    other ? [term(other), 'other: what the source sheet added that this sheet cannot read'] : null,
  ].filter(Boolean);

  const why = `${rules.gestalt ? 'The best hit die on each level' : 'The hit die of the class taken at each level'}${
    counted ? ` (${counted.slice(2)})` : ''} from the Classes table, plus every part below,`
    + ' including Other.';

  /*
   * The two ability slots are one field, the way the saves table and the AC row
   * already say it: "the ability, and a second one that adds its modifier". As
   * two full-width fields they were two rows of a narrow panel spent on three
   * letters each, and the second one read as a thing of its own rather than as
   * the other half of the first.
   */
  const abilityPair = field('HP ability',
    `<span class="pair slots">${abilitySelect('hp.ability', c.hp.ability)}
      <span class="hint">+</span>${abilitySelect('hp.ability2', c.hp.ability2)}</span>`);

  return `<div class="fieldgrid two">
        ${/* A read-out, not a box. It used to take a number that was *pinned*
              over the total, which froze every part below it -- and since an
              imported sheet whose classes cannot reach its own total is pinned
              from the moment it lands, that was most characters: raising
              Toughness moved nothing and the panel did not say why. The
              difference lives in Other now, and everything stays live. */''}
        ${field('Maximum', `<span class="value working" title="${esc(workingTitle(model.breakdown('hp'), why))}"
          data-bd="hp" data-bdx="${esc(why)}">${model.hpMax}</span>`)}
        ${abilityPair}
      </div>
      <p class="hint">${parts.map(([n, label]) => `<span title="${esc(label)}">${n}</span>`).join(' + ')}
        = <strong>${base + other}</strong>
        ${foldButton(null, 'hp:build', {
    open: !shut, cls: 'foldchip', title: shut ? 'Show the parts to edit them.' : 'Hide the parts.',
    text: shut ? '▸ More options' : '▾ Close',
  })}</p>
      ${shut ? '' : `${/* Three short figures across, then Misc on a row of its
            own: the first two hold a number or a small rule, while Misc is
            where everything the table gave you lands and is the one most
            likely to be written out longhand. A 5.4rem box is no place for
            `if(level >= 10, con.mod * 2, con.mod)`. */''}
      <div class="fieldgrid tight">
        ${field('Favored class HP', hpPart(c, 'fcb', 'A number or a formula, e.g. class.fighter.level'))}
        ${field('Toughness / level', hpPart(c, 'toughness', 'A number or a formula, e.g. if(level >= 10, 2, 1)'))}
        ${field('Mythic bonus', `<span class="value" title="${esc(`${
    c.mythic?.path || 'No path'}, ${c.identity?.mythicTier || 0} tier${
    (c.identity?.mythicTier || 0) === 1 ? '' : 's'}. Set the per-tier amount on the Features tab.`)}"
          >${fmt(model.mythicHp)}</span>`)}
        ${field('Other', `<span title="${esc('The difference between the imported total and the parts above, '
            + 'such as rolled hit points or a bonus from the GM. You can also add your own number or '
            + 'formula here.')}">${
  sheetBonusField(model, 'hp.total', '5.4rem')}</span>`)}
      </div>
      <div class="fieldgrid" style="margin-top:8px">
        ${field('Misc', hpPart(c, 'misc', 'A number or a formula, e.g. con.mod * 2', '100%'), 'wide')}
      </div>`}
      ${/* Rolled hit points (a campaign rule): a box per level after the
            first, blank counting the average, which the box shows. A fold of
            its own, open, so the rolls are there at a level-up whether or
            not the parts above are. */''}
      ${rules.hitPoints === 'rolled' && level > 1 ? collapsibleSub(model, 'hp:rolls', 'Rolled each level', `
      ${stepGrid('hp.rolls', c.hp.rolls, 2, level, (l) => hitDieGain(dice[l - 1], l, 'average'),
    (l) => `Hit points rolled at level ${l}, on a d${dice[l - 1] || 0}`)}
      <p class="hint">1st level gets the full die. A blank level, or a roll above the die, counts as
        the average shown in its box.</p>`) : ''}
      ${rules.hitPoints !== 'max' && other ? `<p class="hint warn">Other holds ${term(other)}. An imported
        sheet with rolled hit points puts the difference there. Hit points are now ${rules.hitPoints === 'rolled' ? 'rolled' : 'averaged'}
        here too, so clear Other if that is what it holds.</p>` : ''}`;
}

function hitPointsPanel(ctx, model) {
    const hp = model.hpState;
    const status = hp.dead ? 'dead' : hp.dying ? 'dying' : hp.unconscious ? 'unconscious' : null;
    return `<section class="panel hitpoints">
      <h3>Hit points
        ${hp.temp > 0 ? `<span class="badge">+${hp.temp} temp</span>` : ''}
        ${hp.nonlethal > 0 ? `<span class="badge${hp.nonlethal >= hp.effective ? ' err' : ''}">${hp.nonlethal} nonlethal</span>` : ''}
        ${meterStyleButton(ctx, 'hp')}
      </h3>
      ${meterVisual(model.meterSpec('hp'))}
      ${meterStyleEditor(model, ctx, 'hp')}
      <div class="hprow">
        ${num('hp.current', hp.baseCurrent)}<span class="hpsep">/</span>
        <span class="value" title="Maximum hit points from the Classes table, plus forwarded bonuses.">${hp.baseMax}</span>
        ${hp.temp > 0 ? `<span class="hptemp" title="Temporary hit points, used first.">+${hp.temp}</span>` : ''}
        ${hp.shift ? `<span class="hint" title="Each negative level lowers current and maximum hit points by 5, and a buff to the maximum raises both. The box values return when these end."
          >now ${hp.current}/${hp.max}</span>` : ''}
      </div>
      ${hpBuild(model)}
      ${model.forwardedInto('hp.total')
        ? `<div class="fieldgrid two">${field('Forwarded',
          `<span class="value">${forwardedBadge(model, 'hp.total')}</span>`)}</div>` : ''}
      <div class="fieldgrid two">
        ${field('Temporary', `${num('hp.temp', hp.typedTemp)}${
          hp.tempGranted ? forwardedBadge(model, 'hp.temp', {
            shown: `+${hp.tempGrantLeft}`,
            note: `${hp.tempGranted} temporary hit point${hp.tempGranted === 1 ? '' : 's'} forwarded here${
              hp.tempGranted === hp.tempGrantLeft ? '' : `, ${hp.tempGranted - hp.tempGrantLeft} of them already spent`
            }. Damage uses the box first, then these.`,
          }) : ''}`)}
        ${field('Nonlethal', num('hp.nonlethal', hp.nonlethal))}
      </div>
      <div class="fieldgrid two">
        ${field('Death threshold +', `${exprField('data-set="hp.deathBonus"', model.data.hp.deathBonus ?? 0, {
          width: '5.4rem',
          value: typeof model.data.hp.deathBonus === 'string' && model.data.hp.deathBonus.trim()
            ? model.data.hp.deathBonusResolved : null,
          error: model.data.hp.deathBonusError,
          title: 'A number or a formula, e.g. con.mod or floor(level / 2)',
        })}${forwardedBadge(model, 'hp.deathBonus')}`)}
        ${field('Dead at', `<span class="value${hp.dying ? ' bad' : ''}">${minus(hp.deathAt)}</span>`)}
      </div>
      ${status ? `<p class="hint warn">${status === 'dead' ? `Dead: at or below ${minus(hp.deathAt)}.`
        : status === 'dying' ? `Dying: ${hp.current - hp.deathAt} point${hp.current - hp.deathAt === 1 ? '' : 's'} from death at ${signed(hp.deathAt)}.`
          : hp.nonlethal >= hp.effective && hp.current > 0 ? 'Unconscious: nonlethal damage equals or exceeds current hit points.'
            : 'Unconscious.'}</p>` : ''}
      <div class="hpactions">
        <input type="number" value="0" data-hp-amount aria-label="Amount" min="0">
        <button data-hp="damage" class="danger">Damage</button>
        <button data-hp="nonlethal">Nonlethal</button>
        <button data-hp="heal">Heal</button>
      </div>
      <div class="hpactions">${restButtons()}</div>
      <p class="hint">Damage uses temporary hit points first. You die at
        −(${hp.hardToKill ? '2 × Con' : 'Con'} ${hp.deathBonus ? `+ ${hp.deathBonus} ` : ''}).${hp.hardToKill ? ' The doubling is from Hard to Kill at 1st mythic tier.' : ''}
        Use Death threshold + for effects such as Death's Door. End encounter, New day and New week
        each restore what lasts that long, including shorter rests, and can be undone.</p>
    </section>`;
  }

  /**
   * Conditions, as switches -- and one counter.
   *
   * All but negative levels are on or off, so a number box for each was
   * asking the player to type a 1. Each is a toggle that names what it costs;
   * the one that counts keeps its field. What they add up to is read out
   * beside the stats they move (as "now +N"), so the base stays what the
   * sheet says and the penalties are still in plain view.
   */
function conditionsPanel(model) {
    const conditions = model.data.conditions || {};
    const cs = model.conditionState;
    const names = Object.keys(conditions).sort((a, b) => a.localeCompare(b));
    const superseded = new Set(cs.superseded.map((x) => x.name));

    const short = (info) => {
      if (!info) return '';
      const bits = [];
      const m = info.mods || {};
      if (m.attack) bits.push(`${fmt(m.attack)} atk`);
      if (m.melee) bits.push(`${fmt(m.melee)} melee`);
      if (m.ac) bits.push(`${fmt(m.ac)} AC`);
      if (m.saves) bits.push(`${fmt(m.saves)} saves`);
      if (m.skills) bits.push(`${fmt(m.skills)} skills`);
      if (m.initiative) bits.push(`${fmt(m.initiative)} init`);
      if (m.hp) bits.push(`${fmt(m.hp)} hp`);
      for (const [k, v] of Object.entries(info.ability || {})) bits.push(`${fmt(v)} ${ABILITY_LABELS[k]}`);
      for (const [k, v] of Object.entries(info.abilitySet || {})) bits.push(`${ABILITY_LABELS[k]} ${v}`);
      const by = Object.entries(info.skillsBy || {});
      if (by.length) bits.push(`${fmt(by[0][1])} ${by.map(([k]) => ABILITY_LABELS[k] || k).join('/')} skills`);
      for (const [k, v] of Object.entries(info.skill || {})) bits.push(`${fmt(v)} ${k[0].toUpperCase()}${k.slice(1)}`);
      if (info.losesDex) bits.push('no Dex to AC');
      if (info.speed === 0) bits.push('no move');
      else if (info.speed !== undefined && info.speed < 1) bits.push('half speed');
      if (info.acVsMelee) bits.push(`${fmt(info.acVsMelee)} AC vs melee`);
      if (info.acVsRanged) bits.push(`${fmt(info.acVsRanged)} AC vs ranged`);
      return info.kind === 'count' ? `${bits.join(', ')} each` : bits.join(', ');
    };

    const chip = (name) => {
      const info = conditionInfo(name);
      const value = Number(conditions[name]) || 0;
      const on = value > 0;
      const beaten = superseded.has(name);
      const title = info ? `${info.rule}${info.notes?.length ? ` ${info.notes.map((n) => `${n[0].toUpperCase()}${n.slice(1)}.`).join(' ')}` : ''}` : '';
      const label = info?.label || name;
      if (info?.kind === 'count') {
        return `<label class="cond count${on ? ' on' : ''}" title="${esc(title)}">
          <span class="cname">${esc(label)}</span>
          <span class="ceffect">${esc(short(info))}</span>
          ${num(`conditions.${name}`, value, 'min="0" style="width:3.2rem" aria-label="Negative levels"')}
        </label>`;
      }
      return `<label class="cond${on ? ' on' : ''}${beaten ? ' beaten' : ''}" title="${esc(beaten ? `${title} (Replaced by a worse condition of the same kind.)` : title)}">
        <input type="checkbox" ${on ? 'checked' : ''} data-set="conditions.${esc(name)}" data-kind="flag" aria-label="${esc(label)}">
        <span class="cname">${esc(label)}</span>
        <span class="ceffect">${esc(short(info) || (info ? 'no numbers' : ''))}</span>
        ${removeControl(`data-remove-condition="${esc(name)}"`, { what: label, title: 'Remove this condition from the list', tiny: true })}
      </label>`;
    };

    const spare = model.availableConditions();
    return `<section class="panel span2 conditions">
      <h3>Conditions ${cs.active.length ? `<span class="badge err">${cs.active.length} on</span>` : ''}</h3>
      <div class="condgrid">${names.map(chip).join('')}</div>
      <div class="pair" style="margin-top:8px; flex-wrap:wrap">
        <select data-draft="condition" aria-label="Condition to add">
          <option value="">Add a condition…</option>
          ${spare.map((x) => `<option value="${esc(x.label)}">${esc(x.label)}</option>`).join('')}
        </select>
        <button data-action="add-condition">Add</button>
      </div>
      ${cs.active.length ? `<div class="condsummary">
        <strong>In effect:</strong>
        ${cs.counted.map(({ name, info, count }) => `<span class="tag">${esc(info.label || name)}${count > 1 ? ` ×${count}` : ''}</span>`).join('')}
        ${cs.superseded.length ? `<span class="hint">(${cs.superseded.map(({ info, name }) => esc(info.label || name)).join(', ')} superseded)</span>` : ''}
        ${cs.notes.length ? `<ul class="hint">${cs.notes.map((n) => `<li>${esc(n[0].toUpperCase() + n.slice(1))}.</li>`).join('')}</ul>` : ''}
      </div>` : ''}
      <p class="hint">A ticked condition shows its effect on attacks, AC, saves, initiative, speed
        and ability modifiers as a <em>now</em> value beside the base. Shaken, frightened and
        panicked do not stack, and neither do fatigued and exhausted; the worse one applies.</p>
    </section>`;
  }


function traitsPanel(model, ctx) {
    const c = model.data;
    const slots = c.traitSlots || {};
    const categories = [...TRAIT_CATEGORIES, ...(c.traitCategories || [])];
    const filled = (key) => !!(slots[key]?.name || slots[key]?.text || slots[key]?.category);

    // Which slots the campaign's rules give: so many picked freely, so many
    // more for a drawback each. A slot past those shows only while it holds
    // something, and so does a drawback that buys nothing.
    const plan = traitPlan(c).filter((s) => !(s.closed || s.spare) || filled(s.key));
    const labelOf = (key) => plan.find((s) => s.key === key)?.label || key;
    const standard = plan.filter((s) => s.standard).map((s) => s.key);
    const picked = standard.filter(filled).length;
    const row = (def) => {
      const v = slots[def.key] || {};
      const locked = (def.requires && !filled(def.requires)) || def.closed;
      const isDrawback = def.kind !== 'trait';
      // The standard picks are owed; an empty one says so.
      const owed = standard.includes(def.key) && !filled(def.key);
      const wants = def.closed ? '' : locked ? `Take ${labelOf(def.requires)} first`
        : owed ? 'Pick a trait' : '';
      const under = def.requires ? `needs ${labelOf(def.requires)}`
        : def.closed ? 'more than the campaign gives' : def.spare ? 'gives no trait' : '';
      return `<tr class="${locked ? 'lockedslot' : ''}${owed ? ' needsfill' : ''}"${owed ? ' title="Empty trait slot."' : ''}>
        <td data-stack="head">${esc(def.label)}${under ? `<div class="hint">${esc(under)}</div>` : ''}</td>
        <td data-label="Category">${isDrawback ? '<span class="hint">—</span>'
          : select(`traitSlots.${def.key}.category`, v.category, categories)}</td>
        <td data-stack="name">${text(`traitSlots.${def.key}.name`, v.name, wants || (isDrawback ? 'Drawback' : 'Trait'))}</td>
        <td data-label="Trait / effect">${foldingNote(model, `data-set="traitSlots.${def.key}.text"`, v.text,
    `traitSlots.${def.key}.text`, { name: v.name })}</td>
      </tr>`;
    };

    const race = c.raceTraits || [];
    // Two panels side by side in a band, each folding on its own like every
    // other panel on the Overview, rather than two lists inside one panel.
    const traitsHtml = `<section class="panel traitspanel">
      <h3>Traits &amp; drawbacks
        <span class="badge${picked < standard.length ? ' err' : ' ok'}">${picked} of ${standard.length} picked</span>
      </h3>
          <div class="tablewrap squeeze"><table class="traits stacked">
            <colgroup><col class="slot"><col class="cat"><col class="tname"><col class="effect"></colgroup>
            <thead><tr><th>Slot</th><th>Category</th><th>Name</th><th>Trait / effect</th></tr></thead>
            <tbody>
              ${plan.map(row).join('')}
              ${(slots.additional || []).map((x, i) => `<tr>
                <td data-stack="head">Additional</td>
                <td data-label="Category">${itemSelect('traitSlots.additional', i, 'category', x.category, categories)}</td>
                <td data-stack="name">${itemText('traitSlots.additional', i, 'name', x.name, 'Trait')}</td>
                <td data-label="Trait / effect"><div class="pair" style="flex-wrap:nowrap;align-items:flex-start">
                  <div style="flex:1 1 auto;min-width:0">${foldingNote(model, `data-item="traitSlots.additional|${i}|text"`, x.text,
    `traitSlots.additional|${i}|text`, { name: x.name })}</div>
                  ${removeButton('traitSlots.additional', i, { what: 'trait slot' })}
                </div></td>
              </tr>`).join('')}
            </tbody>
          </table></div>
          <div style="margin-top:8px" class="pair">
            ${addButton('traitSlots.additional', 'Add additional trait', { category: null, name: '', text: '' })}
            <input data-draft="traitCategory" placeholder="New category (e.g. Akashic)"
              value="${esc(ctx.draft.traitCategory || '')}" style="width:14rem;max-width:100%">
            <button data-action="add-trait-category">Add category</button>
          </div>
          <p class="hint">
            ${standard.length ? `${standard.length === 1 ? 'Trait 1 is the standard pick' : `Traits 1–${standard.length} are the standard picks`}. ` : ''}${
  plan.filter((s) => s.unlocks).map((s) => `${esc(s.label)} unlocks ${esc(labelOf(s.unlocks))}. `).join('')}A Major Drawback gives a Drawback Feat, listed under <strong>Granted feats</strong>
            on the Feats &amp; Mythic tab. You can add categories to the standard list.
          </p>
    </section>`;
    const raceHtml = `<section class="panel racepanel">
      <h3>Race traits
        <span class="badge">${race.filter((t) => String(t.name || '').trim() || String(t.text || '').trim()).length}${race.some((t) => !String(t.name || '').trim() && !String(t.text || '').trim()) ? ` of ${race.length}` : ''}</span>
        ${c.identity.race ? `<span class="hint">${esc(c.identity.race)}${c.identity.variant ? ` (${esc(c.identity.variant)})` : ''}</span>` : ''}
      </h3>
          <div class="tablewrap"><table class="racetraits stacked">
            <thead><tr><th>Trait</th><th>Effect</th><th></th></tr></thead>
            <tbody>${race.map((t, i) => `<tr${String(t.name || '').trim() || String(t.text || '').trim() ? '' : ' class="needsfill" title="Empty race trait slot."'}>
              <td data-stack="name">${itemText('raceTraits', i, 'name', t.name, 'Darkvision')}${Array.isArray(t.replaced) && t.replaced.length
    ? ` <span class="badge player" title="${esc(`Alternate racial trait that replaced ${t.replaced.map((r) => r.name).join(' and ')}. Removing it does not restore them; add them again from the race's pack.`)}">alt</span>` : ''}</td>
              <td data-label="Effect">${foldingNote(model, `data-item="raceTraits|${i}|text"`, t.text, `raceTraits|${i}|text`, { name: t.name })}</td>
              ${rowRemove('raceTraits', i, { what: 'race trait' })}
            </tr>`).join('')}
            ${race.length ? '' : '<tr><td colspan="3" class="empty">No race traits yet.</td></tr>'}
            </tbody>
          </table></div>
          <div style="margin-top:8px">${addButton('raceTraits', 'Add race trait', { name: '', text: '' })}</div>
          <p class="hint">Traits the race grants. Add alternate racial traits here in place of the
            traits they replace.</p>
    </section>`;
    return `<div class="band lead">
      ${collapsible(model, 'traits', traitsHtml)}
      ${collapsible(model, 'race-traits', raceHtml)}
    </div>`;
  }
