/**
 * ui/panels/combat.js -- Spheres of Power and Might, and the templates.
 *
 * The Martial Spheres and Magic Spheres tabs: what each class trains in, the
 * talents it takes per level, the traditions and their drawbacks, the
 * sphere-specific skill ranks, and the unarmed damage that falls out of a
 * practitioner's progression. One module for both because they are one
 * subsystem drawn twice -- the same builders, a side key apart -- and because
 * a class that trains both ways heads either tab. The Templates tab is here
 * too -- a race or template's features and their tables, which is the same
 * shape of data even though it is not combat.
 *
 * Bodies keep the indentation they had as methods, because the markup they
 * return is whitespace-sensitive; see ui/panels/gear.js for the reasoning.
 */
import { esc, nameDatalist } from '../html.js';
import {
  collapsible, addButton, exprField, exprLine, foldButton, itemCheck, itemSelect, itemText, line, lineHtml,
  proseList, removeAction, removeButton, removeControl, rowTools,
} from '../rows.js';
import { itemArea, prose } from '../prose.js';
import { forwardedBadge } from '../badges.js';
import { countsTowardLine } from '../counts-toward.js';
import { fillNotesButton, noteField, noteFillAttrs, talentCell, talentLegend } from '../talents.js';
import { rollButton } from '../roll.js';
import {
  TEMPLATE_TYPES, getPath, templatesAvailable, sphereClassNames, sphereForwardKey, sphereNames, trackSphereNames, trackTalentSide, TRAINING_SIDES, sideSphereNames,
} from '../../model.js';
import {
  COMBAT_SPHERES, MAGIC_BONUS_BOXES, SP_PER_TEMP_ESSENCE, TALENT_RATE_OPTIONS, TRACK_SPHERE_LABELS, TRACK_SPHERE_NOUNS, TRACK_SPHERE_SIDES, fmt, mergeLayout, parseLadderRule,
} from '../../rules.js';
import { abilitySelect, check, field, linkField, roField, select, text } from '../fields.js';
import {
  abilityField, blendTicks, blendedSection, bonusTalentTable, classLevelsField, singleLadderTable, traditionTable,
} from './training.js';
import { classSelect, templateGroups } from '../class-select.js';
import { runtime as extensionRuntime } from '../../extension-runtime.js';
import { templateMissingSimpleClass } from '../../extensions.js';
import { campaignRules } from '../../model/campaign.js';
import { EXTRA_TRADITIONS, blankTradition, idleTraditions, traditionFold } from '../../model/traditions.js';

/** What a template feature's type means, on the dropdown that sets it. */
const TEMPLATE_TYPE_HINTS = {
  Ex: 'Extraordinary: not magical, works in an antimagic field',
  Su: 'Supernatural: magical, but no spell resistance or concentration',
  Sp: 'Spell-like: works like a spell, subject to spell resistance',
};

/** A table starts as two named columns and a row, which is enough to type into. */
const NEW_TEMPLATE_TABLE = () => ({
  caption: '', columns: ['', ''], rows: [{ cells: [null, null] }],
});

  /**
   * Each side reads top to bottom as one story: the classes and what they
   * learned, the talents that came from elsewhere, then the numbers that fall
   * out of both. The first two are full width because their tables are; the
   * rest share a row of their own, which is why they sit in a `.sidepanels`
   * band rather than in the page grid. In the page grid a side with three
   * panels left the fourth column of the shared four empty, and a side with
   * four squeezed all of them into a quarter each.
   *
   * The two sides were one tab and are now two, because they are two
   * subsystems and most characters play only one of them: a caster should not
   * have to scroll past an empty set of martial tables to reach her spheres.
   * What they still share is the blended classes, which belong to neither and
   * so head both.
   */
/*
 * Whether a side is in use is the model's question (trainingSideInUse), and
 * it decides whether the tab is on the bar. Once the tab is shown it is drawn
 * whole, with its "+ Add class", whether or not the document has stored the
 * side yet: adding a class writes it.
 */
export function renderMartialPanel(model) {
    const t = model.data.training || {};
    const side = t.combat || {};
    const wrap = (key, html) => collapsible(model, key, html);
    // The full-width groups sit in a strip: folded, they shrink to their
    // headers and pile up in a row of pills instead of holding a row apiece
    // open. See `.foldstrip`.
    const groups = [
      blendedSection(model, wrap, 'combat'),
      wrap('combat-training', trainingSide(model, 'combat', side)),
      (side.customizations || []).length
        ? wrap('customized-weapons', customizationPanel(model, side.customizations)) : '',
      wrap('combat-bonus', bonusTalentPanel(model, 'combat', side)),
    ].filter(Boolean).join('');
    return `<div class="grid">
      <div class="foldstrip">${groups}</div>
      <div class="band sidepanels">
        ${wrap('combat-tradition', combatTraditionPanel(model, side))}
        ${wrap('sphere-skills', sphereSkillPanel(model))}
        ${wrap('combat-spheres', sphereBonusPanel(model, 'combat', side))}
      </div>
    </div>`;
  }

export function renderMagicPanel(model) {
    const t = model.data.training || {};
    const magic = t.magic || {};
    const wrap = (key, html) => collapsible(model, key, html);
    const groups = [
      blendedSection(model, wrap, 'magic'),
      wrap('magic-training', trainingSide(model, 'magic', magic)),
      wrap('magic-bonus', bonusTalentPanel(model, 'magic', magic)),
    ].filter(Boolean).join('');
    return `<div class="grid">
      <div class="foldstrip">${groups}</div>
      <div class="band sidepanels">
        ${wrap('magic-tradition', magicTraditionPanel(model, magic))}
        ${(magic.traditionResults || []).filter((r) => r.extra >= 0)
    .map((r) => wrap(traditionFold(r.extra), extraTraditionPanel(model, magic, r))).join('')}
        ${wrap('magic-globals', magicGlobalsPanel(model, magic))}
        ${wrap('magic-spheres', sphereBonusPanel(model, 'magic', magic))}
      </div>
    </div>`;
  }

function trainingSide(model, sideKey, side) {
    const about = TRAINING_SIDES[sideKey];
    const { title, types } = about;
    const spheres = sideSphereNames(sideKey);
    // A class gains talents the way its own system grants them: a caster is
    // Low, Mid or High and a practitioner Proficient, Adept or Expert. The
    // one list used to offer all nine rates, guile's included, on every tab.
    const tplOptions = TALENT_RATE_OPTIONS[sideKey];
    const list = `training.${sideKey}.classes`;
    // A blended class trains both ways off one pool of talents; it has a group
    // of its own above, and appears here only as the note that says so.
    const inBlend = (x) => x.blended || x.blendedSkill;
    const classes = (side.classes || []).filter((x) => !x.extended && !inBlend(x));
    const extended = (side.classes || []).filter((x) => x.extended && !inBlend(x));
    const blended = (side.classes || []).filter(inBlend);

    return `<section class="panel span2">
      <h3>${title}</h3>
      ${classes.map((cls, rawIndex) => {
        const ci = (side.classes || []).indexOf(cls);
        return `<div class="trainclass">
        <div class="trainhead">
          <label class="fld classpick"><span>Class</span>
            ${classSelect(model, list, ci, 'name', cls.name, { more: templateGroups(model, sphereClassNames(sideKey), { system: 'training', side: sideKey }) })}</label>
          <label class="fld ratepick"><span>${about.typeLabel}</span>
            ${itemSelect(list, ci, 'type', cls.type, types)}</label>
          <label class="fld ratepick"><span>Talents / level</span>
            ${itemSelect(list, ci, 'talentsPerLevel', cls.talentsPerLevel, tplOptions)}</label>
          ${abilityField(model, list, ci, 'mod1', cls.mod1, about.modLabel)}
          ${abilityField(model, list, ci, 'mod2', cls.mod2, '2nd score')}
          ${classLevelsField(model, list, ci, cls, `talents: ${cls.totalTalents ?? 0}`)}
          ${blendTicks([sideKey], sideKey, ci, null, !!String(cls.name || '').trim())}
          ${removeButton(list, ci, { what: 'class' })}
        </div>
        ${singleLadderTable(model, `${list}.${ci}.levels`, cls, spheres)}
      </div>`;
      }).join('')}
      ${extended.length ? `<p class="hint">Also counted as ${about.role} classes:
        ${extended.map((x) => esc(x.name)).join(', ')} (extended-level page).</p>` : ''}
      ${blended.length ? `<p class="hint">Also counted as ${about.role} classes:
        ${blended.map((x) => esc(x.name)).join(', ')}. They are blended. Their talents are
        listed once under <strong>Blended training</strong> and counted here by sphere.</p>` : ''}
      <div style="margin-top:8px">
        <button class="primary" data-action="add-training-class" data-side="${sideKey}">+ Add class</button>
        ${sideKey !== 'combat' ? '' : `<button data-action="add-customization"
          title="For a class whose talents are split across several tracks with one active at a time, such as an armiger's customized weapons.">+ Customized weapons</button>`}
        ${fillNotesButton(model, sideKey)}
      </div>
      ${talentLegend()}
      <p class="hint">
        A level's talent fields unlock when that level grants a talent, based on the class's
        levels in the Planner and the Talents/level rate. Type sets ${about.levelNoun}
        separately, for classes where the two differ. Set Class levels to override the Planner.
      </p>
    </section>`;
  }

  /**
   * Customized weapons: several talent tracks side by side, one of them drawn.
   *
   * Laid out across rather than down because choosing between them is the
   * whole point of the feature -- an armiger picks up the naginata *instead
   * of* the handwraps -- and because it is how the workbook wrote it, two
   * columns of a spare tab headed Weapon.
   *
   * The two counting rules sit in the head as the class table words them, so
   * what the sheet is doing is on the page: three weapons, another at 11th and
   * 19th; one talent each, another at 3rd and every 4 levels after.
   */
function customizationPanel(model, blocks) {
    return `<section class="panel span2">
      <h3>Customized weapons <span class="badge">${blocks.length}</span></h3>
      ${blocks.map((block, bi) => {
    const list = `training.combat.customizations.${bi}.sets`;
    // A "then at" that is not a level rule grants nothing, as a talent
    // ladder's does, and says so the same way.
    const rule = (key, label) => {
      const { error } = parseLadderRule(block.spec?.[key]?.gainsAt);
      return `<label class="fld${error ? ' bad' : ''}"${error ? ` title="${esc(error)}"` : ''}><span>${esc(label)}</span>
        <span class="pair">
          <input type="number" min="0" value="${esc(block.spec?.[key]?.start ?? 1)}" style="width:3.2rem"
            data-custrule="${bi}|${key}|start" aria-label="${esc(label)} to begin with">
          <span class="hint">then at</span>
          <input type="text" value="${esc(block.spec?.[key]?.gainsAt ?? '')}" style="width:6.5rem"
            data-custrule="${bi}|${key}|gainsAt" placeholder="11, 19"
            aria-label="Levels ${esc(label.toLowerCase())} goes up at">
          ${error ? '<span class="hint bad">not a rule; grants nothing</span>' : ''}
        </span></label>`;
    };
    // What one track is called, so a class that customizes something other
    // than weapons reads as itself: the pack's `unit` names the rows and the
    // count beside them.
    const unit = block.spec?.unit || 'weapon';
    const Unit = unit.charAt(0).toUpperCase() + unit.slice(1);
    // Which sphere lists this track learns from. Martial by default -- a
    // customized weapon teaches its wielder to fight with it -- and widened by
    // the archetype that says so, which is why it is a field here and not a
    // rule in the engine.
    const spheres = trackSphereNames(block.spec);
    return `<div class="trainclass">
        <div class="trainhead">
          <label class="fld"><span>Class</span>
            ${classSelect(model, 'training.combat.customizations', bi, 'className', block.className, { more: templateGroups(model, sphereClassNames('combat'), { system: 'training', side: 'combat' }) })}</label>
          <label class="fld"><span>Level</span>
            ${exprField(`data-item="training.combat.customizations|${bi}|levelOverride"`, block.levelOverride ?? '', {
    kind: 'expr-or-null',
    width: '4.2rem',
    value: block.classLevels,
    error: block.levelError,
    placeholder: String(block.levelAuto ?? 0),
    title: 'Blank uses this class’s levels. Or enter a number or a formula, e.g. level or max(1, level - 6).',
  })}</label>
          ${rule('sets', `${Unit}s`)}
          ${rule('talents', 'Talents each')}
          <label class="fld"><span>Spheres</span>
            <select data-custspheres="${bi}"
              title="What a ${esc(unit)} may teach. Martial unless an archetype widens it.">
              ${TRACK_SPHERE_SIDES.map((k) => `<option value="${k}"${
    (block.spec?.spheres || 'combat') === k ? ' selected' : ''}>${esc(TRACK_SPHERE_LABELS[k])}</option>`).join('')}
            </select></label>
          <label class="fld"><span>Grants</span>
            <span class="pair">${roField(`${block.setCount} × ${block.talentCount}`,
    `${block.className || 'This class'} ${block.classLevels}: ${block.setCount} customized weapon(s), `
    + `${block.talentCount} talent(s) on each`, 'style="width:4.2rem"')}
              <span class="hint">at level ${block.classLevels}</span></span></label>
          ${removeControl(`data-remove-customization="${bi}"`, { what: `these ${unit}s` })}
        </div>
        ${block.spec?.text ? `<p class="hint">${esc(block.spec.text)}</p>` : ''}
        <div class="weaponsets">
          ${(block.sets || []).map((set, si) => weaponSet(model, block, bi, si, set, list, spheres, Unit)).join('')}
        </div>
      </div>`;
  }).join('')}
      <div style="margin-top:8px">
        <button class="primary" data-action="add-customization">+ Add customized weapons</button>
      </div>
      <p class="hint">
        Only the drawn weapon's talents are active. They count toward the sphere tables and
        badges, and change when you draw another weapon. They never grant bonus skill ranks or
        meet a prerequisite. A customized weapon grants no skill retraining, and its talents may
        not qualify for feats. Constant benefits are not affected. Unarmed damage counts every
        weapon's talents, drawn or stowed. A talent needs its sphere's base on the same weapon,
        unless the character has that sphere separately. The <strong>Spheres</strong> setting
        above sets which spheres a weapon may teach; the default is martial unless an archetype
        widens it. A sphere outside that list is marked in gold, usually because an archetype
        has not been added yet.
      </p>
    </section>`;
  }

  /** One weapon: what it is, what it teaches, and whether it is in hand. */
function weaponSet(model, block, bi, si, set, list, spheres, Unit = 'Weapon') {
    const rows = set.talents || [];
    const talents = `${list}.${si}.talents`;
    const live = !set.spare && si === block.active;
    return `<div class="weaponset${live ? ' drawn' : ''}${set.spare ? ' spare' : ''}">
      <div class="weaponhead">
        <label class="chk" title="${set.spare ? 'Beyond what this level customizes.' : `Draw this ${esc(Unit.toLowerCase())}. Its talents become active and the others stop.`}">
          <input type="radio" name="cust-${bi}" data-custactive="${bi}|${si}"
            ${live ? 'checked' : ''}${set.spare ? ' disabled' : ''}>
          <span>${live ? 'Drawn' : set.spare ? 'Spare' : 'Stowed'}</span></label>
        ${itemText(list, si, 'weapon', set.weapon, `${Unit} ${si + 1}`, true)}
      </div>
      <table class="talents weapontalents">
        <colgroup><col class="talent"><col class="sphere"><col class="fold"></colgroup>
        <tbody>${rows.map((row, ri) => {
    const on = row.granted !== false;
    const state = on ? 'slot-on' : 'slot-off';
    const side = on && row.sphere ? trackTalentSide(row.sphere) : null;
    const bonus = on && ri >= block.talentCount;
    // The talent's note opens under its row. Shut until the player opens it,
    // and kept per row; a dot on the arrow says there is something in it.
    const noteKey = `wnote:${talents}|${ri}`;
    const said = model.data?.uiPrefs?.collapsed?.[noteKey];
    const open = on && said === false;
    const hasNote = !!String(row.notes ?? '').trim();
    const named = on && !!String(row.talent ?? '').trim();
    return `<tr>
          <td class="${state}${row.needsBase ? ' needsbase' : ''}"${named
      ? ` data-tpop="${esc(JSON.stringify({ k: 'wtalent', p: `${talents}|${ri}` }))}"` : ''}${row.needsBase
      ? ` title="${esc(`No ${row.sphere} base on this weapon, and the character does not have one. A customized weapon needs the base sphere before its talents.`)}"`
      : bonus ? ' title="The extra talent this weapon\'s drawback bought"' : ''}>
            ${talentCell(model, `data-item="${talents}|${ri}|talent"${on ? ' placeholder="Talent…"' : ' disabled'}`, row.talent, row.sphere,
    on ? { sphere: 'sphere', notes: 'notes' } : null)}</td>
          <td class="${state}${side ? ` side-${side}` : ''}${row.offList ? ' offlist' : ''}"${row.offList
      ? ` title="${esc(`${row.sphere} is not a sphere this ${Unit.toLowerCase()} can learn; it teaches `
        + `${TRACK_SPHERE_NOUNS[block.spec?.spheres || 'combat']} spheres. `
        + 'Widen it above, or add the archetype that does.')}"` : ''}>
            ${on ? itemSelect(talents, ri, 'sphere', row.sphere, spheres)
      : '<select disabled><option></option></select>'}</td>
          <td class="tools">${on ? foldButton(model, noteKey, {
    open,
    cls: `disclose catfold${hasNote ? ' hasnote' : ''}`,
    title: open ? 'Hide the note' : hasNote ? 'Show the note' : 'Add a note',
  }) : ''}</td>
        </tr>${open ? `<tr class="wnote"><td colspan="3">${noteField(model,
    `data-item="${talents}|${ri}|notes" placeholder="What this talent does…"`, String(row.notes ?? ''))}</td></tr>` : ''}`;
  }).join('')}</tbody>
      </table>
      <div class="listrow weapondrawback">
        ${itemText(list, si, 'drawback', set.drawback, 'Drawback…', true)}
        ${itemCheck(list, si, 'boughtOff', set.boughtOff, 'off', 'Bought off. This removes the talent the drawback granted.')}
      </div>
    </div>`;
  }

  /* ----- traditions ----- */


function combatTraditionPanel(model, t) {
    const list = 'training.combat.tradition.entries';
    return `<section class="panel wide">
      <h3>Martial tradition</h3>
      <label class="fld"><span>Tradition</span>
        ${text('training.combat.tradition.name', t.tradition?.name)}</label>
      ${traditionTable(model, list, t.tradition?.entries || [], sphereNames(COMBAT_SPHERES, 'combat'))}
      ${line('Practitioner base DC', t.practitionerDC)}
    </section>`;
  }

  /**
   * Talents from anywhere but a class's own ladder — a feat, an item, a
   * template. Its own group under the class blocks rather than a corner of the
   * tradition panel: a tradition grants talents because of what the character
   * is, and these arrive for unrelated reasons, so the rows want a Source and
   * the width to write it in.
   */
function bonusTalentPanel(model, sideKey, side) {
    const list = `training.${sideKey}.bonusTalents`;
    const rows = side.bonusTalents || [];
    return `<section class="panel span2">
      <h3>Bonus ${TRAINING_SIDES[sideKey].talentNoun} talents
        ${rows.length ? `<span class="badge">${rows.length}</span>` : ''}</h3>
      ${bonusTalentTable(model, list, rows, sideSphereNames(sideKey))}
    </section>`;
  }


function magicTraditionPanel(model, m) {
    const tr = m.tradition || {};
    const r = m.traditionResults?.[0] || m;
    const path = 'training.magic.tradition';
    const perClass = campaignRules(model.data).traditionPerClass;
    const extras = (m.traditionResults || []).filter((x) => x.extra >= 0);
    const idle = idleTraditions(model.data);
    return `<section class="panel wide">
      <h3>Casting tradition</h3>
      <label class="fld"><span>Tradition</span>${text(`${path}.name`, tr.name)}</label>
      ${extras.length ? line('Classes', r.covers?.length ? r.covers.join(', ') : 'None') : ''}
      ${traditionLists(model, path, tr, r)}
      ${model.terrainCasting() ? (model.terrainFreedom()
    ? `<p class="hint standing"><b>Terrain Casting is on the tradition, and ${esc(model.terrainFreedom())} ignores it.</b> No sphere effect pays it.</p>`
    : `<p class="hint standing"><b>Terrain Casting is active.</b> Every sphere talent or ability costs one more spell point,
        one casting-time step, or blights your square and the eight around it (dead magic for you for about a year).
        The card table charges it on each cast; elsewhere, apply it yourself.
        Drawback Freedom (Terrain Casting), as a mythic path ability or a feat, turns it off.</p>`) : ''}
      <div class="switches">
        ${check('training.magic.amt', m.amt, 'Advanced Magic Training')}
        ${check('training.magic.mythicAmt', m.mythicAmt, 'Mythic AMT')}
        ${m.amtAlone ? `<label class="chk"><span>Casting ability</span>${abilitySelect('training.magic.amtAbility', m.amtAbility)}</label>` : ''}
      </div>
      ${traditionSplit(r, tr, path, { amt: m.mythicAmt ? 'mythic' : !!m.amt })}
      ${perClass ? `<div style="margin-top:8px">${addButton(EXTRA_TRADITIONS, 'Add tradition', blankTradition())}</div>
      <p class="hint">A casting class may have its own tradition. Its drawbacks give spell points to that class.
        This tradition covers the other casting classes.</p>` : ''}
      ${idle ? `<p class="hint">${idle} more tradition${idle === 1 ? ' is' : 's are'} saved but not counted.
        The Tradition per class campaign rule is off.</p>` : ''}
    </section>`;
  }

  /** An extra casting tradition (campaign rule `traditionPerClass`), for the class it names. */
function extraTraditionPanel(model, m, r) {
    const tr = m.extraTraditions?.[r.extra] || {};
    const path = `${EXTRA_TRADITIONS}.${r.extra}`;
    const n = r.extra + 2;
    const named = String(tr.className ?? '').trim();
    const casters = [...new Set((m.classes || []).map((x) => String(x?.name ?? '').trim()).filter(Boolean))];
    const waiting = {
      pick: 'Pick the casting class this tradition is for.',
      taken: `${named} already has a tradition.`,
      none: `${named} has no casting level yet.`,
    }[r.waiting];
    return `<section class="panel wide">
      <h3>Casting tradition ${n}</h3>
      <div class="pair">
        <label class="fld"><span>Tradition</span>${text(`${path}.name`, tr.name)}</label>
        <label class="fld"><span>Class</span>${select(`${path}.className`, tr.className, casters, '—',
    { attrs: `aria-label="Class for casting tradition ${n}"` })}</label>
      </div>
      ${waiting ? `<p class="hint">${esc(waiting)}</p>` : ''}
      ${traditionLists(model, path, tr, r)}
      ${traditionSplit(r, tr, path, { n })}
      <div style="margin-top:8px">${removeButton(EXTRA_TRADITIONS, r.extra, { text: 'Remove tradition', what: `casting tradition ${n}` })}</div>
    </section>`;
  }

  /** A tradition's drawbacks and boons, and how many drawbacks are left. */
function traditionLists(model, path, tr, r) {
    const dlist = `${path}.drawbacks`;
    const blist = `${path}.boughtOff`;
    const textList = (lst, items) => proseList(model, lst, items, 'drawback');
    return `<h4 class="subhead">Drawbacks <span class="badge">${r.drawbackCount ?? 0} total</span></h4>
      ${textList(dlist, tr.drawbacks || [])}
      <div>${addButton(dlist, 'Add drawback', '')}</div>
      <p class="hint">Write “… x2” on a drawback taken twice. It then counts double.
        Formulas work here too, for example “Expensive Locus ({locus = 22500} mana)”.</p>

      <h4 class="subhead">Boons <span class="badge">${r.boughtOffCount ?? 0}</span></h4>
      ${textList(blist, tr.boughtOff || [])}
      <div>${addButton(blist, 'Add boon', '')}</div>
      <p class="hint">Each boon costs 2 drawbacks. A drawback feat taken as a boon goes here too.</p>

      <div class="statline" style="margin-top:8px"><span class="label">Drawbacks left</span>
        <span class="value">${r.drawbackCount ?? 0} − 2×${r.boughtOffCount ?? 0} = ${r.effectiveDrawbacks ?? 0}</span></div>`;
  }

  /**
   * A tradition's drawbacks left, invested side by side. Spell points take
   * what Expanded Essence Pool does not, each side up to the table's fifth
   * row, and any more stay uninvested. Each side reads its own row at its own
   * levels, once per spell pool. `n` numbers an extra tradition; `amt` is
   * Advanced Magic Training ('mythic' for the mythic feat), which only the
   * first tradition reads.
   */
function traditionSplit(r, tr, path, { amt = false, n = 0 } = {}) {
    const reads = r.traditionLevels || {};
    const pools = (list) => (list?.length ? list : [0]).join(' + ');
    const levelsTip = [
      amt === 'mythic' ? 'Mythic AMT counts every level in other classes, for spell points and essence.'
        : amt ? 'Advanced Magic Training counts levels in other classes for spell points, and half of them for essence.'
          : 'Levels in casting classes, each character level counted once.',
      reads.sp?.length > 1 ? 'Each spell pool is counted on its own, one per gestalt side.' : '',
    ].filter(Boolean).join(' ');
    const which = n ? `, tradition ${n}` : '';
    return `<div class="tablewrap" style="margin-top:8px"><table class="build compact boonsplit">
        <thead><tr><th></th><th scope="col" class="num">As spell points</th><th scope="col" class="num">As essence</th></tr></thead>
        <tbody>
          <tr><th scope="row">Drawbacks</th>
            <td class="num">${r.spDrawbacks ?? 0}</td>
            <td class="num">${exprField(`data-set="${path}.essenceDrawbacks" aria-label="Drawbacks on Expanded Essence Pool${which}"`,
    tr.essenceDrawbacks ?? '', {
      kind: 'expr-or-null',
      width: '4.2rem',
      value: r.essenceDrawbacksNum,
      error: r.essenceDrawbacksError,
      placeholder: '0',
      title: 'Drawbacks on Expanded Essence Pool, 0 to 5. Enter a number or a formula.',
    })}</td></tr>
          <tr><th scope="row" title="${esc(levelsTip)}">Levels counted</th>
            <td class="num">${pools(reads.sp)}</td><td class="num">${pools(reads.essence)}</td></tr>
          <tr><th scope="row">Gives</th>
            <td class="num total">${r.traditionSP ?? 0}</td><td class="num total">${r.traditionEssence ?? 0}</td></tr>
        </tbody></table></div>
      ${r.unusedDrawbacks ? line('Uninvested boons', r.unusedDrawbacks) : ''}
      <p class="hint">Drawbacks left go to spell points unless some are typed under essence.</p>
      <p class="hint">Drawbacks give spell points, or essence on Expanded Essence Pool, by this table:
        1 → 1 + 1 per 6 levels, 2 → 1 + 1 per 3 levels, 3 → 1 per odd level,
        4 → 1 + 1 per 1.5 levels, 5 → 1 per level. Each side takes up to 5 drawbacks, and the rest
        stay uninvested. Levels are levels in casting classes.
        A gestalt character with a casting class on both sides has two spell pools and gets the
        spell points and essence for each.
        Advanced Magic Training counts other classes as casting classes. Their levels count for
        spell points, and half of them for essence (all of them with Mythic AMT).
        Essence appears on the Akashic tab as the Essence Boon.</p>`;
  }


function magicGlobalsPanel(model, m) {
    // The Google Sheet's own totals, kept from the import. They go stale with
    // the first level the sheet gains, so the mark is also the way to stop
    // comparing with them (undoable).
    const hint = (mine, sheet) => (sheet && mine !== sheet
      ? `<button class="badge err sheetfig" data-action="forget-sheet-casting"
          title="${esc(`The imported workbook had ${sheet}. Press to stop comparing the casting numbers with the workbook's.`)}">sheet: ${esc(sheet)} ×</button>` : '');
    const s = m.sheet || {};
    const labels = Object.fromEntries(MAGIC_BONUS_BOXES);
    const bonusLine = (key) => exprLine(labels[key], `training.magic.${key}`, m[key], {
      value: m[`${key}Num`], error: m[`${key}Error`],
    });
    return `<section class="panel">
      <h3>Casting numbers</h3>
      <div class="statline"><span class="label">Caster level</span>
        <span class="value big">${m.globalCL} ${hint(m.globalCL, s.totalCL)}${forwardedBadge(model, 'spheres.cl', {
    waiting: m.castingUnlocked === false ? 'no casting class has a level yet' : '' })}</span></div>
      ${bonusLine('clBonus')}
      ${countsTowardLine(model, 'spheres.cl')}
      ${m.clWaiting ? `<p class="hint">No casting class has a level yet, so ${fmt(m.clWaiting)} caster level
        is not applied until one does.</p>` : ''}
      ${(m.classes || []).filter((x) => x.levelWaiting).map((x) => `<p class="hint">${fmt(x.levelWaiting)}
        ${esc(x.name)} level${Math.abs(x.levelWaiting) === 1 ? '' : 's'} forwarded. They apply once the character has a
        level of ${esc(x.name)}.</p>`).join('')}
      <div class="statline"><span class="label">Global DC</span>
        <span class="value big">${m.globalDC} ${hint(m.globalDC, s.totalDC)}${forwardedBadge(model, 'spheres.dc')}</span></div>
      ${bonusLine('dcBonus')}
      <div class="statline"><span class="label">MSB</span><span class="value">${m.msb} ${hint(m.msb, s.totalMSB)}${forwardedBadge(model, 'spheres.msb')}</span></div>
      ${bonusLine('msbBonus')}
      <div class="statline"><span class="label">MSD</span><span class="value">${m.msd} ${hint(m.msd, s.totalMSD)}${forwardedBadge(model, 'spheres.msd')}</span></div>
      ${bonusLine('msdBonus')}
      ${lineHtml('Concentration', `<span class="rollpair">d20+${m.concentration}${
        rollButton(model, 'concentration', 'magic', 'a concentration check')}</span>`)}

      <h4 class="subhead">Spell points</h4>
      ${(m.classSP || []).map((x) => line(`${x.name}`, x.sp)).join('')}
      ${bonusLine('bonusSP')}
      ${(m.traditionResults || []).length > 1
    ? m.traditionResults.map((r) => {
      const name = String((r.extra < 0 ? m.tradition : m.extraTraditions?.[r.extra])?.name ?? '').trim();
      return line(`${name || `Tradition ${r.extra + 2}`} SP`, r.traditionSP);
    }).join('')
    : line('Tradition SP', m.traditionSP ?? 0)}
      <div class="statline"><span class="label">Total SP</span>
        <span class="value big">${m.totalSP} ${hint(m.totalSP, s.totalSP)}${forwardedBadge(model, 'spheres.sp')}</span></div>
      ${m.spOnEssence ? `
      <div class="statline"><span class="label">Condensed to essence
        <span class="badge">${m.spOnEssence / SP_PER_TEMP_ESSENCE} temp essence</span></span>
        <span class="value">−${m.spOnEssence}</span></div>
      <div class="statline"><span class="label">Available to cast with</span>
        <span class="value big${m.spShort ? ' bad' : ''}">${m.availableSP}</span></div>
      <p class="hint${m.spShort ? ' warn' : ''}">
        ${m.spShort
    ? `Condensing this much essence costs ${m.spOnEssence} points, but there are only ${m.totalSP} (${m.spShort} short). Change it on the Akashic tab.`
    : `${SP_PER_TEMP_ESSENCE} spell points make 1 temporary essence, set on the Akashic tab.`}
      </p>` : ''}
      <p class="hint">Each casting class gives its levels. The casting modifier is added once per spell pool.</p>
    </section>`;
  }

  /* ----- sphere bonuses / skill ranks / unarmed ----- */


function sphereBonusPanel(model, sideKey, side) {
    // Every sphere the catalogue knows is a row (see sphereTableNames), and
    // every row is worked out. The ones in the table are the character's:
    // a talent in the sphere from any source -- a class level, the
    // tradition, a bonus talent, a customized weapon, a technique -- or a
    // bonus typed or forwarded into it. The rest fold under All spheres.
    const rows = side.sphereRows || [];
    const active = rows.filter((r) => r.talents > 0 || r.rankBonus || r.dcBonus || r.clBonus || r.clBase
      || r.clForwarded || r.babForwarded || r.dcForwarded);
    const isMagic = sideKey === 'magic';
    const [[rankField, rankLabel]] = TRAINING_SIDES[sideKey].sphereColumns;
    // A number, or a rule: the model resolves it into `<field>Num` and flags
    // a bad one in `<field>Error`, so the cell shows the answer and the
    // source on a click, like every other formula field. A bonus forwarded
    // here from prose is the badge beside it, under the sphere's own name --
    // sphere.dark.cl, sphere.athletics.bab -- never folded into the field.
    // The cell is addressed by side, sphere and column: the document keeps
    // a row only where something was typed, and the first edit writes it.
    const bonus = (r, field, example, into) => exprField(
      `data-sphere-bonus="${esc(`${sideKey}|${r.sphere}|${field}`)}"`, r[field], {
        width: '4rem',
        value: r[`${field}Num`],
        error: r[`${field}Error`],
        title: `A number or a formula, e.g. ${example}`,
      },
    ) + forwardedBadge(model, sphereForwardKey(r.sphere) ? `${sphereForwardKey(r.sphere)}.${into}` : '', {
      waiting: into === 'cl' && r.clWaiting ? 'no casting class has a level yet' : '' });
    // A magic sphere's own caster level, blank while it follows the character's.
    const own = (r) => exprField(`data-sphere-bonus="${esc(`magic|${r.sphere}|clBase`)}"`, r.clBase || '', {
      width: '4rem',
      placeholder: side.globalCL ?? '',
      value: r.clBaseNum,
      error: r.clBaseError,
      title: 'A number or a formula, e.g. class.shifter.level. Blank uses the character\u2019s caster level.',
    });
    // A DC the sphere works out from skill ranks (Alchemy, Beastmastery), one
    // line each under its name.
    const skillDCs = (r) => (r.skillDCs || []).map((d) => `<div class="hint" title="${
      esc(`This DC uses ranks in ${d.skill} in place of BAB.`)}">${esc(d.label)}: DC ${d.dc}</div>`).join('');
    const render = (r) => `<tr>
        <td>${esc(r.sphere)}${skillDCs(r)}</td>
        <td class="num">${r.talents || ''}</td>
        ${isMagic ? `<td class="num">${own(r)}</td>` : ''}
        <td class="num">${bonus(r, rankField, 'floor(level / 4)', TRAINING_SIDES[sideKey].rankInto)}</td>
        <td class="num">${bonus(r, 'dcBonus', 'floor(level / 6)', 'dc')}</td>
        <td class="num total">${isMagic ? `${r.cl} / ${r.dc}` : `${fmt(r.attack)} / ${r.dc}`}</td>
      </tr>`;
    return `<section class="panel">
      <h3>Sphere ${TRAINING_SIDES[sideKey].totalLabel}</h3>
      <div class="tablewrap"><table>
        <thead><tr><th>Sphere</th><th class="num">Talents</th>
          ${/* BAB+, not Rank+: the column adds to the sphere's attack bonus,
                which is BAB for every combat sphere. The skill spheres' Rank+
                is on the Guile tab, where ranks are the thing being added to. */''}
          ${isMagic ? '<th class="num" title="This sphere\u2019s caster level in place of the character\u2019s. CL+ still adds to it.">CL =</th>' : ''}
          <th class="num" title="${esc(isMagic
    ? 'A bonus to this sphere’s caster level only'
    : 'A bonus to this sphere’s BAB only')}">${
  rankLabel}</th>
          <th class="num" title="A bonus to this sphere’s save DC only">DC+</th>
          <th class="num">${TRAINING_SIDES[sideKey].totalLabel}</th></tr></thead>
        <tbody>${active.length ? active.map(render).join('')
    : `<tr><td colspan="${isMagic ? 6 : 5}" class="hint">No spheres yet. A talent from a class level, the tradition or a bonus talent adds its sphere here.</td></tr>`}</tbody>
      </table></div>
      <details style="margin-top:6px"><summary class="hint" style="cursor:pointer">All spheres (${rows.length - active.length})</summary>
        <div class="tablewrap"><table><tbody>${rows.filter((r) => !active.includes(r)).map(render).join('')}</tbody></table></div>
      </details>
      ${!isMagic ? '<p class="hint">Alchemy formulae and poison, and Beastmastery (handle animal) and (ride) talents, use skill ranks in place of BAB for their DC.</p>' : ''}
    </section>`;
  }

  /**
   * Bonus skill ranks, for the skills that have any coming.
   *
   * The block is seventeen rows of which a character has two or three: the
   * rest ask for a sphere they have no talent in, or for a package they did
   * not take, and a row that can only ever read zero is not information. What
   * is left is the rows their talents can reach -- shown whether or not the
   * switch is on, because the switch is the point of them -- and a character
   * with none of those is told so in a sentence instead of in a table of
   * noughts.
   *
   * **From** is what the row wants. Where the sheet can see the talent it says
   * so and the row is automatic; where the sphere still holds talents nobody
   * has written down -- a Primordia technique's picks from 7th level, most
   * often -- the row is marked and the switch decides, because a talent this
   * sheet cannot see is not a talent the character does not have. Naming them
   * on the Primordia tab settles those rows one way or the other.
   */
function sphereSkillPanel(model) {
    const list = 'training.combat.skillRanks';
    // The index is the row's place in the stored list, which the filter must
    // not renumber: it is what every field on the row binds to.
    const rows = (model.trainingSkillRanks || [])
      .map((r, i) => ({ ...r, i }))
      .filter((r) => r.state !== 'unmet' || r.current > 0);
    if (!rows.length) {
      return `<section class="panel">
        <h3>Bonus skill ranks from spheres</h3>
        <p class="empty">This character has no talents that grant bonus ranks.</p>
      </section>`;
    }
    const anyUnsure = rows.some((r) => r.state === 'unknown');
    return `<section class="panel">
      <h3>Bonus skill ranks from spheres</h3>
      <div class="tablewrap"><table class="sphereranks">
        <thead><tr><th></th><th>Skill</th>
          <th class="num">Talents</th><th class="num">Ranks</th></tr></thead>
        <tbody>${rows.map((r) => `<tr class="${r.current ? 'trained' : 'untrained'}">
          <td class="mid">${itemCheck(list, r.i, 'enabled', r.enabled)}</td>
          <td>${esc(r.skill)}
            <div class="req${r.state === 'unknown' ? ' unsure' : ''}"
              title="${esc(r.state === 'met'
    ? `${r.requirement}: found on this character.`
    : `${r.requirement}: the sphere is here, but some of its talents are not named yet. Name them on the Alternate Training tab; until then, the tick beside it decides.`)}">${esc(r.requirement)}</div></td>
          <td class="num">${r.talents || ''}</td>
          <td class="num total">${r.current || ''}</td>
        </tr>`).join('')}</tbody>
      </table></div>
      <p class="hint">
        5 ranks per talent in the associated sphere, up to your level. These go to the Spheres
        column of the Skills tab. A row appears only when the character has its requirement: the
        sphere for a <em>Base</em> row, or the named package or talent.
        ${anyUnsure ? 'A <span class="req unsure">dotted</span> requirement cannot be confirmed yet because '
    + 'the sphere has unnamed talents, usually a technique\'s picks from 7th level. Name them on the '
    + '<strong>Alternate Training</strong> tab; until then, the tick decides.' : ''}
      </p>
    </section>`;
  }


  /* ----- templates -----

   *
   * A template is a list of features, each a title, a type and its text, and
   * each able to carry sub-abilities and tables -- which is how the source
   * sheets are written: Omni-Cooking has four blocks under it and two of them
   * are tables. Groups reorder by dragging, and so do sub-abilities, which can
   * also be dragged into another group. What a sub-ability cannot do is leave
   * its group for the top level: it hangs off the feature above it.
   */

/** A template with nothing on it, and an ability with nothing in it. */
export const BLANK_TEMPLATE = {
  tab: null, name: 'Template', link: null, approvalLink: null, features: [],
};
const BLANK_ABILITY = { name: '', type: null, text: '', tables: [], children: [] };

/**
 * Where a template is kept. The character's own are named by their place in
 * `templates`; a companion's by its whole path (`eidolon.0.templates.1`).
 * Every binding, grip and drop on a template card carries one or the other.
 */
const tpath = (ti) => (typeof ti === 'number' ? `templates.${ti}` : String(ti));

/**
 * One template as a panel: its name, links and abilities. `list` and `index`
 * say which list its remove button takes it from; `extra` is markup drawn
 * under the heading. The name box suggests the packs' creature templates,
 * and a template with no abilities takes the text of the one it is named
 * (the `templates` scope in model/note-fill.js).
 */
export function templateSection(model, ctx, ti, tp, { list = 'templates', index = ti, extra = '' } = {}) {
    const at = tpath(ti);
    const features = tp.features || [];
    const names = templatesAvailable().length ? `templates:${at}` : '';
    const missingSimple = list === 'templates' && templateMissingSimpleClass(model, tp, extensionRuntime.blocks());
    return `<section class="panel span2${missingSimple ? ' tmpl-orphan' : ''}">
        <h3>
          ${text(`${at}.name`, tp.name ?? tp.tab ?? 'Template', 'Template name', { list: names, attrs: noteFillAttrs(`templates|${list}`, index) })}${
  names ? nameDatalist(names, 'templates') : ''}
          ${tp.tab ? `<span class="badge">from “${esc(tp.tab)}”</span>` : ''}
          ${removeButton(list, index, { what: 'template' })}
        </h3>
        ${missingSimple ? '<p class="hint warn tmpl-missing">No matching simple class applied.</p>' : ''}
        ${extra}
        <div class="fieldgrid two">
          ${field('Template link', linkField(text(`${at}.link`, tp.link, 'https://…'), tp.link))}
          ${field('Approval link', linkField(text(`${at}.approvalLink`, tp.approvalLink, 'https://…'), tp.approvalLink))}
        </div>
        <div class="tmpl" data-tmpl="${esc(ti)}">
          ${features.map((f, fi) => templateGroup(ctx, model, ti, fi, f, features.length)).join('')}
        </div>
        <div style="margin-top:8px">
          ${addButton(`${at}.features`, 'Add ability', BLANK_ABILITY)}
        </div>
      </section>`;
  }

/** Searchable picker of template blocks from enabled packs, or '' when none exist. */
function packTemplatePicker() {
  const blocks = extensionRuntime.blocks().filter((b) => b.kind === 'template');
  if (!blocks.length) return '';
  const groups = new Map();
  for (const b of blocks) {
    const label = String(b.group || b.extName || 'Pack templates').trim();
    if (!groups.has(label)) groups.set(label, []);
    groups.get(label).push(b);
  }
  const opts = [...groups.entries()].map(([label, list]) => `<optgroup label="${esc(label)}">${
    list.map((b) => `<option value="${esc(`${b.extId}|${b.index}`)}"${b.text ? ` title="${esc(b.text)}"` : ''}>${esc(b.name)}</option>`).join('')
  }</optgroup>`).join('');
  return `<select data-action="add-template-block" data-search aria-label="Add template from pack">
    <option value="">Add template from pack…</option>${opts}
  </select>`;
}

export function renderTemplatePanel(model, ctx) {
    const templates = model.data.templates || [];
    const blankTemplate = BLANK_TEMPLATE;
    const picker = packTemplatePicker();
    if (!templates.length) {
      return `<div class="grid"><section class="panel span2">
        <h3>Template</h3>
        <p class="hint">A template's features live here. Each has a name, a type
          (extraordinary, supernatural or spell-like), its text, and any tables or
          sub-abilities it grants.</p>
        <div class="pair" style="margin-top:8px">${addButton('templates', 'Add template', blankTemplate)}${picker}</div>
      </section></div>`;
    }
    return `<div class="grid">${templates.map((tp, ti) => templateSection(model, ctx, ti, tp)).join('')}
      ${/* A character may have more than one template. */''}
      <div class="addgroup pair">${addButton('templates', 'Add template', blankTemplate)}${picker}</div>
    </div>`;
  }

  /** One template feature: the group head, its tables and its sub-abilities. */
function templateGroup(ctx, model, ti, fi, f, total) {
    const list = `${tpath(ti)}.features`;
    const path = `${list}.${fi}`;
    const kids = f.children || [];
    return `<article class="feature tgroup${f.temporary ? ' temporary' : ''}" data-tdrop="${esc(ti)}|${fi}|-1">
      <div class="featurehead">
        ${grip(ti, fi, -1, 'Drag to reorder this ability')}
        ${itemText(list, fi, 'name', f.name, 'Ability name')}
        ${itemSelect(list, fi, 'type', f.type, TEMPLATE_TYPES.map((t) => [t, t, TEMPLATE_TYPE_HINTS[t]]))}
        <span class="tools">
          <button data-move="${list}|${fi}|-1" title="Move up" aria-label="Move up" ${fi === 0 ? 'disabled' : ''}>↑</button>
          <button data-move="${list}|${fi}|1" title="Move down" aria-label="Move down" ${fi === total - 1 ? 'disabled' : ''}>↓</button>
          ${removeButton(list, fi, { what: 'ability' })}
        </span>
      </div>
      ${f.temporary ? `<p class="hint pending">Temporary. The import could not place these cells
        under a feature. Move their contents into their own abilities, then delete this when it
        is empty.</p>` : ''}
      ${itemArea(model, list, fi, 'text', f.text, 4)}
      ${templateTables(model, ctx, ti, path, f)}
      ${kids.length ? `<div class="tkids">
        ${kids.map((c, ci) => templateChild(ctx, model, ti, fi, ci, c, {
    first: fi === 0 && ci === 0,
    last: fi === total - 1 && ci === kids.length - 1,
  })).join('')}
      </div>` : ''}
      <div class="tadd">
        ${addButton(`${path}.children`, 'Sub-ability', { name: '', type: null, text: '', tables: [] })}
        ${addButton(`${path}.tables`, 'Table', NEW_TEMPLATE_TABLE())}
      </div>
    </article>`;
  }

  /**
   * A sub-ability: the same card, indented, and never above its group head.
   *
   * Its ↑ / ↓ carry on into the neighbouring ability rather than stopping at
   * the ends of their own group, so a sub-ability can be moved between groups
   * without a mouse. They are only disabled where there is no ability left to
   * move into.
   */
function templateChild(ctx, model, ti, fi, ci, c, { first, last }) {
    const list = `${tpath(ti)}.features.${fi}.children`;
    const path = `${list}.${ci}`;
    return `<article class="feature tchild" data-tdrop="${esc(ti)}|${fi}|${ci}">
      <div class="featurehead">
        ${grip(ti, fi, ci, 'Drag to reorder, or into another ability')}
        ${itemText(list, ci, 'name', c.name, 'Sub-ability name')}
        ${itemSelect(list, ci, 'type', c.type, TEMPLATE_TYPES.map((t) => [t, t, TEMPLATE_TYPE_HINTS[t]]))}
        <span class="tools">
          <button data-tnudge="${esc(ti)}|${fi}|${ci}|-1" title="Move up (into the ability above, at the top)"
            aria-label="Move up" ${first ? 'disabled' : ''}>↑</button>
          <button data-tnudge="${esc(ti)}|${fi}|${ci}|1" title="Move down (into the ability below, at the bottom)"
            aria-label="Move down" ${last ? 'disabled' : ''}>↓</button>
          ${removeButton(list, ci, { what: 'sub-ability' })}
        </span>
      </div>
      ${itemArea(model, list, ci, 'text', c.text, 3)}
      ${templateTables(model, ctx, ti, path, c)}
      <div class="tadd">${addButton(`${path}.tables`, 'Table', NEW_TEMPLATE_TABLE())}</div>
    </article>`;
  }


function grip(ti, fi, ci, title) {
    return `<span class="grip" data-tgrip="${esc(ti)}|${fi}|${ci}" title="${esc(title)}"
      role="button" tabindex="-1" aria-hidden="true">⠿</span>`;
  }

  /**
   * The abilities of a template, as somewhere a table can be moved to.
   *
   * Where a table is drawn on the sheet says which feature it is under, and
   * that is not always what it means -- Bryva's spell-school table is written
   * beside Temporal Haze and belongs to Omni-Cooking.
   */
function templateHomes(model, ti) {
    const out = [];
    const at = tpath(ti);
    (getPath(model.data, at)?.features || []).forEach((f, fi) => {
      const label = (n, fallback) => (String(n || '').trim() || fallback);
      out.push([`${at}.features.${fi}`, label(f.name, `Ability ${fi + 1}`)]);
      (f.children || []).forEach((c, ci) => {
        out.push([`${at}.features.${fi}.children.${ci}`,
          `↳ ${label(c.name, `Sub-ability ${ci + 1}`)}`]);
      });
    });
    return out;
  }

  /**
   * The tables a feature carries.
   *
   * Every cell is a growing prose field rather than a one-line input: these
   * hold rules text ("consumer gains 2 temporary hit points per 1 by which the
   * dish beats the cooking DC"), and they resolve {…} like any other prose.
   *
   * Cells merge by what is written in them -- `-----` joins the cell to its
   * left, `|||||` the cell above -- and a merged cell is not drawn, so the
   * **Cells** toggle shows the grid as it is stored when a merge needs undoing
   * or adjusting. See `mergeLayout` in rules.js for how the spans are worked
   * out; nothing about them is stored.
   */
function templateTables(model, ctx, ti, path, f) {
    const homes = templateHomes(model, ti).filter(([p]) => p !== path);
    return (f.tables || []).map((t, bi) => {
      const table = `${path}.tables.${bi}`;
      const rows = `${table}.rows`;
      const width = (t.columns || []).length;
      const raw = ctx.showCells.has(table);
      const grid = (t.rows || []).map((row) => Array.from({ length: width },
        (_, ci) => row.cells?.[ci] ?? null));
      const body = raw ? null : mergeLayout(grid);
      const head = raw ? null : mergeLayout([t.columns || []])[0];
      const span = (s) => (s.colspan > 1 ? ` colspan="${s.colspan}"` : '')
        + (s.rowspan > 1 ? ` rowspan="${s.rowspan}"` : '');
      return `<div class="ttable">
        <div class="ttablehead">
          ${text(`${table}.caption`, t.caption, 'Table caption (optional)')}
          ${homes.length ? `<select data-tmove="${path}|${bi}" title="Move this table to another ability">
            <option value="">Move to…</option>
            ${homes.map(([p, label]) => `<option value="${p}">${esc(label)}</option>`).join('')}
          </select>` : ''}
          <button data-view data-cells="${table}" aria-pressed="${raw}"
            title="Show every cell as stored, including merge markers.">Cells</button>
          <button data-action="add-template-column" data-path="${table}">+ Column</button>
          ${removeButton(`${path}.tables`, bi, { what: 'table', text: 'Remove table' })}
        </div>
        ${raw ? `<p class="hint">Every cell, as stored. Type <code>-----</code> in a cell to
          merge it into the one on its left. Type <code>|||||</code> to merge it into the one
          above. Clear it again to split them.</p>` : ''}
        <div class="tablewrap"><table class="tmpltable${raw ? ' raw' : ''}">
          <thead><tr>
            ${(t.columns || []).map((c, ci) => (head && !head[ci] ? '' : `<th${head ? span(head[ci]) : ''}>
              <span class="colhead">
                ${text(`${table}.columns.${ci}`, c, `Column ${ci + 1}`)}
                ${removeAction('remove-template-column', { path: table, col: ci }, { what: 'column' })}
              </span>
            </th>`)).join('')}
            <th class="tools"></th>
          </tr></thead>
          <tbody>
            ${(t.rows || []).map((row, ri) => `<tr>
              ${Array.from({ length: width }, (_, ci) => (body && !body[ri][ci] ? '' : `<td${
  body ? span(body[ri][ci]) : ''}>${
  prose(model, `data-item="${rows}|${ri}|cells.${ci}"`, row.cells?.[ci], 1, 'grow')}</td>`)).join('')}
              ${rowTools(rows, ri)}
            </tr>`).join('')}
          </tbody>
        </table></div>
        <div class="tadd">
          ${addButton(rows, 'Row', { cells: Array.from({ length: width }, () => null) })}
        </div>
      </div>`;
    }).join('');
  }
