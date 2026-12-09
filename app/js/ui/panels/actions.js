import { esc } from '../html.js';
import { D20_ICON } from '../roll.js';
import { proseText, removeControl } from '../rows.js';
import { renderedProse } from '../prose.js';
import { hasTokens } from '../../inline.js';
import { ROLL_FORMATS, DEFAULT_ROLL_FORMAT, rollText } from '../../roll20.js';
import { ACTION_TYPES, sessionState, actionBudget, sessionShortcuts } from '../../model/session.js';
import { editableSession, choiceParent } from '../../model/session-layout.js';
import { actionFeatures, effectiveAction, linkedFeature } from '../../model/action-features.js';
import { sessionRolls, sessionRollSpec } from '../../model/session-rolls.js';
import { routineEditor } from '../session-chains.js';
import { blankBuff, BUFF_LASTS, BUFF_UNITS, buffNamed } from '../../model/trackers.js';
import { asOneUndo } from '../../model/undo.js';
import {
  ACTION_PRESETS, ATTACK_BASES, SAVE_TYPES, SAVE_EFFECTS, MOD_MODES, MODIFIER_PRESETS,
  blocksOf, ensureCardBlocks, blankAttackBlock, blankSaveBlock, blankEffectBlock,
  blankDetailsBlock, blankModifier, createPresetAction,
} from '../../model/action-blocks.js';
import { renderActionLimits, cardTypeTag, cardHandle, renderRollSummary, renderRoutineLine } from '../action-shared.js';

/**
 * Clickable modifier pills rendered on both the Session board and the Builder's
 * live card preview. Clicking toggles a modifier or picks a choice without
 * spending an action.
 */
export function renderModifierPills(card, index) {
  const mods = (Array.isArray(card?.modifiers) ? card.modifiers : []).filter((m) => m.mode === 'toggle' || m.mode === 'choice');
  if (!mods.length) return '';
  return `<div class="act2-pills" role="group" aria-label="Action modifiers">
    ${mods.map((m) => {
      if (m.mode === 'toggle') {
        return `<button class="act2-pill" data-act2-mod-toggle="${index}|${esc(m.id)}" aria-pressed="${!!m.on}" title="Toggle ${esc(m.label)}">${esc(m.label || 'Modifier')}</button>`;
      }
      const opts = Array.isArray(m.options) ? m.options : [];
      const sel = Math.max(0, Math.min(opts.length - 1, Number(m.selected) || 0));
      return `<label class="act2-pill-choice"><span>${esc(m.label || 'Choice')}</span>
        <select data-act2-mod-choice="${index}|${esc(m.id)}" aria-label="${esc(m.label || 'Choice')}">
          ${opts.map((o, oi) => `<option value="${oi}" ${oi === sel ? 'selected' : ''}>${esc(o.label || `Option ${oi}`)}</option>`).join('')}
        </select></label>`;
    }).join('')}
  </div>`;
}

/** Render multi-attack-block summaries cleanly when an action stacks > 1 attack block. */
export function renderStackedAttacks(values, index, title) {
  const list = values.attacks || [];
  if (list.length <= 1) return '';
  return `<div class="act2-stacked-attacks">
    ${list.map((a, bi) => `<div class="act2-atk-row">
      <strong>${esc(a.label || `Attack ${bi + 1}`)}</strong>
      <span>${a.attackSummary ? esc(a.attackSummary) : ''}</span>
      <span>${a.damage ? `${esc(a.damage)}${a.damageType ? ` ${esc(a.damageType)}` : ''}` : ''}</span>
      ${a.critText ? `<span class="session-crit-tag">${esc(a.critText)}</span>` : ''}
      <button class="d20" data-roll="session|${index}:block:${bi}" data-rollwhat="${esc(a.label || title)}" aria-label="Copy ${esc(a.label || `Attack ${bi + 1}`)} for Roll20" title="Copy this attack for Roll20" ${values.errors.length ? 'disabled' : ''}>${D20_ICON}</button>
    </div>`).join('')}
    <button class="d20 session-copy-all" data-roll="session|${index}:all" data-rollwhat="${esc(title)}" aria-label="Copy all attacks for ${esc(title)}" title="Copy every attack block for Roll20" ${values.errors.length ? 'disabled' : ''}>${D20_ICON} Copy all (${list.length} blocks)</button>
  </div>`;
}

const CRIT_MULTS = [['', 'None'], ['x2', 'x2'], ['x3', 'x3'], ['x4', 'x4'], ['x5', 'x5']];
const TYPE_LABELS = { standard: 'Standard', move: 'Move', swift: 'Swift', immediate: 'Immediate', aoo: 'AoO', full: 'Full round', free: 'Free' };
const KIND_GROUPS = [['attack', 'Attacks'], ['class feature', 'Class features'], ['ability', 'Abilities'], ['maneuver', 'Maneuvers'], ['veil', 'Veils']];

const optList = (pairs, val) => {
  const cur = String(val ?? '');
  const list = pairs.some(([k]) => k === cur) ? pairs : [...pairs, [cur, cur]];
  return list.map(([k, l]) => `<option value="${esc(k)}" ${k === cur ? 'selected' : ''}>${esc(l)}</option>`).join('');
};

/** Master-detail Actions builder panel. */
export function renderActionsPanel(model, ctx = {}) {
  const state = sessionState(model);
  const budget = actionBudget(model, state);
  const shortcuts = sessionShortcuts(model);
  const weapons = shortcuts.filter((s) => s.kind === 'attack');
  const filter = String(ctx.act2Filter || '').trim().toLowerCase();
  const previewFmt = ctx.act2Format || DEFAULT_ROLL_FORMAT;

  // Determine which card is selected in the right pane.
  let selIndex = typeof ctx.act2Selected === 'number' && state.cards[ctx.act2Selected] ? ctx.act2Selected : -1;
  if (selIndex < 0) {
    const openKey = Object.keys(state.folded).find((k) => k.startsWith('editor:') && state.folded[k] === false);
    if (openKey) {
      const idx = Number(openKey.slice(7));
      if (state.cards[idx]) selIndex = idx;
    }
  }
  if (selIndex < 0 && state.cards.length) selIndex = 0;

  const totalActions = state.cards.filter((c) => c.kind !== 'choice').length;
  const visibleActions = state.cards.filter((c) => c.kind !== 'choice' && !c.hidden && !choiceParent(state, c)?.hidden).length;

  const cardRowSummary = (rawCard, i) => {
    const card = effectiveAction(model, rawCard);
    const title = proseText(model, card.title || (card.kind === 'choice' ? 'Choice group' : 'Untitled action'));
    if (filter && !title.toLowerCase().includes(filter)) return '';
    const isSel = i === selIndex;
    const hidden = !!rawCard.hidden;
    let meta = '';
    if (card.kind === 'choice') {
      const n = state.cards.filter((c) => c.kind !== 'choice' && choiceParent(state, c) === card).length;
      meta = `Group · ${n} choice${n === 1 ? '' : 's'}`;
    } else {
      const v = sessionRolls(model, card);
      const parts = [
        v.attacks?.length > 1 ? `${v.attacks.length} attacks` : v.attackSummary,
        v.damage ? `${v.damage}${v.damageType ? ` ${v.damageType}` : ''}` : '',
        v.save,
      ].filter(Boolean);
      meta = parts.join(' · ') || 'No rolls';
    }
    const parent = choiceParent(state, rawCard);
    return `<div class="act2-item ${isSel ? 'selected' : ''} ${hidden ? 'action-hidden' : ''} ${parent ? 'act2-item-child' : ''}" data-session-drop="${i}">
      ${cardHandle(i, title)}
      <button class="act2-item-btn" data-view data-act2-select="${i}" aria-current="${isSel ? 'true' : 'false'}">
        <span class="act2-item-title">${esc(title)}</span>
        <small class="act2-item-meta">${esc(meta)}</small>
      </button>
      <label class="act2-eye" title="${hidden ? 'Hidden from session board — click to show' : 'Shown on session board — click to hide'}">
        <input type="checkbox" data-action-visible="${i}" ${hidden ? '' : 'checked'} aria-label="Show ${esc(title)} on session board">
      </label>
    </div>`;
  };

  // Left pane: actions grouped by action type.
  const leftPane = `<aside class="act2-list" aria-label="Actions list">
    <div class="act2-list-tools">
      <input type="search" data-view data-act2-filter="1" value="${esc(ctx.act2Filter || '')}" placeholder="Filter actions…" aria-label="Filter actions">
      <div class="act2-new-row">
        <select data-act2-preset-add aria-label="New action from preset">
          <option value="" disabled selected>+ New action…</option>
          ${ACTION_PRESETS.map(([k, l]) => `<option value="${k}">${esc(l)}</option>`).join('')}
        </select>
        <button data-session-command="add-choice" data-kind="standard" title="Create a choice group">+ Group</button>
      </div>
    </div>
    <div class="act2-groups">
      ${ACTION_TYPES.map(([key, label]) => {
        const top = state.cards.map((c, i) => ({ c, i })).filter(({ c }) => c.type === key && !choiceParent(state, c));
        const ordered = [];
        for (const item of top) {
          ordered.push(item);
          if (item.c.kind === 'choice') {
            for (const [ci, child] of state.cards.entries()) {
              if (child.kind !== 'choice' && choiceParent(state, child) === item.c) ordered.push({ c: child, i: ci });
            }
          }
        }
        const rowsHtml = ordered.map(({ c, i }) => cardRowSummary(c, i)).filter(Boolean).join('');
        const count = ordered.filter(({ c }) => c.kind !== 'choice').length;
        const limit = budget[key] ? (budget[key].unlimited ? ' · ∞' : ` · ${budget[key].max}/t`) : '';
        return `<details class="act2-group" data-session-fold="act2:${key}" ${state.folded[`act2:${key}`] ? '' : 'open'}>
          <summary data-session-type-drop="${key}"><span>${label}</span><small>${count}${limit}</small></summary>
          <div class="act2-group-rows" data-session-type-drop="${key}">
            ${rowsHtml || '<p class="act2-empty-row">None</p>'}
          </div>
        </details>`;
      }).join('')}
    </div>
  </aside>`;

  // Right pane: focused editor + live preview for selected card.
  const renderDetail = () => {
    if (selIndex < 0 || !state.cards[selIndex]) {
      return `<div class="act2-empty-detail">
        <h4>Build your first action</h4>
        <p class="hint">Pick a starting template below. You can add or remove Attack, Save, Cost, Details, and Modifier blocks at any time.</p>
        <div class="act2-preset-grid">
          ${ACTION_PRESETS.map(([k, l]) => `<button class="primary" data-act2-preset-btn="${k}">+ ${esc(l)}</button>`).join('')}
        </div>
      </div>`;
    }
    const rawCard = state.cards[selIndex];
    const card = effectiveAction(model, rawCard);
    const title = proseText(model, card.title || 'Untitled action');
    const types = (sel) => ACTION_TYPES.map(([k, l]) => `<option value="${k}" ${sel === k ? 'selected' : ''}>${l}</option>`).join('');

    if (card.kind === 'choice') {
      const members = state.cards.map((c, i) => ({ c, i })).filter(({ c }) => c.kind !== 'choice' && choiceParent(state, c) === card);
      return `<div class="act2-detail-body">
        <div class="act2-detail-head">
          <label class="act2-title-field"><span>Group name</span><input data-session-field="cards.${selIndex}.title" value="${esc(card.title || '')}"></label>
          <label><span>Action type</span><select data-session-field="cards.${selIndex}.type">${types(card.type)}</select></label>
          <label><span>Width</span><select data-session-field="cards.${selIndex}.width"><option value="">Automatic</option>${[1, 2, 3].map((n) => `<option value="${n}" ${Number(card.width) === n ? 'selected' : ''}>${n} col</option>`).join('')}</select></label>
        </div>
        <div class="act2-detail-bar">
          <label class="session-check"><input type="checkbox" data-action-visible="${selIndex}" ${rawCard.hidden ? '' : 'checked'}> Show on session board</label>
          <span class="act2-bar-btns">
            <button data-session-command="group-add" data-index="${selIndex}">+ Add choice</button>
            <button data-session-command="remove" data-index="${selIndex}">Ungroup (keep actions)</button>
          </span>
        </div>
        <section class="act2-block">
          <header><h4>Choices in this group (${members.length})</h4></header>
          ${members.length
            ? `<div class="act2-group-members">${members.map(({ c, i }) => `<button data-view data-act2-select="${i}">${esc(effectiveAction(model, c).title || 'Untitled action')}</button>`).join('')}</div>`
            : '<p class="hint">Click + Add choice, or assign actions to this group from their editor.</p>'}
        </section>
        ${routineEditor(model, card, `card:${selIndex}`, { fold: `sec:${selIndex}:routine`, open: true })}
      </div>`;
    }

    const blocks = blocksOf(model, card);
    const modifiers = Array.isArray(card.modifiers) ? card.modifiers : [];
    const values = sessionRolls(model, card);
    const spec = sessionRollSpec(model, `${selIndex}:all`);
    const previewText = spec ? rollText(spec, previewFmt) : '';
    const sourceOptions = () => {
      const fit = shortcuts.filter((s) => !s.actionType || s.actionType === card.type || s.key === card.source);
      const missing = card.source && !shortcuts.some((s) => s.key === card.source);
      return `<option value="">None (custom)</option>
        ${missing ? `<option value="${esc(card.source)}" selected>Missing (${esc(card.source)})</option>` : ''}
        ${KIND_GROUPS.map(([kind, name]) => {
          const rows = fit.filter((s) => s.kind === kind);
          return rows.length ? `<optgroup label="${name}">${rows.map((s) => `<option value="${esc(s.key)}" ${card.source === s.key ? 'selected' : ''}>${esc(s.title)}${s.detail ? ` (${esc(s.detail)})` : ''}</option>`).join('')}</optgroup>` : '';
        }).join('')}`;
    };

    // Live Preview Card + Live Roll20 Preview
    const facts = [['range', 'Range'], ['targets', 'Targets'], ['save', 'Save'], ['duration', 'Duration']]
      .filter(([k]) => values[k])
      .map(([k, l]) => `<span><small>${l}</small> ${renderedProse(model, String(values[k]))}</span>`);
    const eff = values.effects;
    const costReadouts = eff
      ? eff.costs.map((c) => `<span><small>Cost</small> ${c.amount} ${esc(c.tracker.name)}</span>`)
      : (card.resource ? [`<span><small>Cost</small> ${esc(card.cost ?? '1')} ${esc(model.trackers.find((t) => t.id === card.resource)?.name || 'missing')}</span>`] : []);
    const gainReadouts = eff ? [
      ...eff.gains.map((g) => `<span><small>Gain</small> ${g.amount} ${esc(g.tracker.name)}</span>`),
      eff.heal ? `<span><small>Heal</small> ${eff.heal}</span>` : '',
      eff.tempHp ? `<span><small>Temp HP</small> ${eff.tempHp}</span>` : '',
      ...eff.buffs.map((bf) => `<span><small>${bf.off ? 'End' : 'Buff'}</small> ${esc(bf.name)}</span>`),
    ].filter(Boolean) : [];
    const subLine = [...facts, ...costReadouts, ...gainReadouts].join(' · ');

    const livePreview = `<div class="act2-preview">
      <div class="act2-preview-card">
        <div class="act2-preview-label">Live board card preview</div>
        <article class="session-option" data-type="${esc(card.type || '')}">
          <div class="session-card-head">${cardTypeTag(card)}
            <div class="act2-preview-title"><strong>${hasTokens(card.title || '') ? renderedProse(model, card.title) : esc(title)}</strong>
              ${subLine ? `<small class="session-card-facts">${subLine}</small>` : ''}</div>
          </div>
          ${renderModifierPills(card, selIndex)}
          ${values.attacks?.length > 1 ? renderStackedAttacks(values, selIndex, title) : renderRollSummary(values, selIndex, title)}
          ${renderRoutineLine(model, card, selIndex, title)}
          ${values.errors.map((e) => `<p class="session-roll-error" role="alert">${esc(e)}</p>`).join('')}
        </article>
      </div>
      <div class="act2-preview-r20">
        <div class="act2-preview-r20-head">
          <span class="act2-preview-label">Live Roll20 output</span>
          <span class="act2-r20-fmts">
            ${ROLL_FORMATS.map(([k, l]) => `<button data-view data-act2-fmt="${k}" aria-pressed="${previewFmt === k}">${esc(l === 'Pathfinder Community sheet' ? 'PF Community' : l)}</button>`).join('')}
          </span>
        </div>
        <pre class="act2-r20-code">${esc(previewText || (values.errors.length ? 'Fix formula errors to generate Roll20 output.' : 'Add an Attack, Save, or Details block to generate Roll20 output.'))}</pre>
        <div class="act2-r20-foot">
          <button class="d20 session-copy-all primary" data-roll="session|${selIndex}:all" data-rollwhat="${esc(title)}" ${!spec ? 'disabled' : ''}>${D20_ICON} Copy for Roll20</button>
          ${values.spec?.queries?.length ? `<small class="hint">${values.spec.queries.length} Roll20 prompt${values.spec.queries.length === 1 ? '' : 's'}</small>` : ''}
        </div>
      </div>
    </div>`;

    // Render each composable block
    const renderBlock = (b, bi) => {
      const ref = `${selIndex}|${bi}`;
      const moveBtns = `<button data-act2-block-move="${ref}|-1" ${bi === 0 ? 'disabled' : ''} aria-label="Move block up" title="Move up">↑</button>
        <button data-act2-block-move="${ref}|1" ${bi === blocks.length - 1 ? 'disabled' : ''} aria-label="Move block down" title="Move down">↓</button>
        ${removeControl(`data-act2-block-remove="${ref}"`, { what: `${b.kind} block`, tiny: true })}`;

      if (b.kind === 'attack') {
        const isWeapon = b.base === 'weapon';
        const riders = Array.isArray(b.riders) ? b.riders : [];
        return `<section class="act2-block" data-block-kind="attack">
          <header><h4>Attack &amp; damage${b.label ? ` · ${esc(b.label)}` : ''}</h4><span class="act2-block-tools">${moveBtns}</span></header>
          <div class="session-settings-grid">
            <label>Label (optional) <input data-act2-bfield="${ref}|label" value="${esc(b.label || '')}" placeholder="e.g. Primary bite, Fire blast"></label>
            <label>Attack source <select data-act2-bfield="${ref}|base">${optList(ATTACK_BASES, b.base || 'custom')}</select></label>
            ${isWeapon
              ? `<label>Weapon <select data-act2-bfield="${ref}|source" data-search><option value="">Choose a weapon…</option>${weapons.map((w) => `<option value="${esc(w.key)}" ${b.source === w.key ? 'selected' : ''}>${esc(w.title)}</option>`).join('')}</select></label>`
              : `<label>${b.base === 'custom' ? 'Attack bonus or formula' : 'Extra attack bonus / formula'} <input class="fbox" data-act2-bfield="${ref}|attackFormula" value="${esc(b.attackFormula || '')}" placeholder="${b.base === 'custom' ? 'e.g. bab + dex.mod' : 'e.g. +1 or 0'}"></label>`}
            <label>Damage roll <input class="fbox" data-act2-bfield="${ref}|damageFormula" value="${esc(b.damageFormula || '')}" placeholder="${isWeapon ? 'Leave blank for weapon damage' : 'e.g. {ceil(level / 2)}d6 + con.mod'}"></label>
            <label>Damage type <input class="fbox" data-act2-bfield="${ref}|damageType" value="${esc(b.damageType || '')}" placeholder="e.g. fire, bludgeoning"></label>
            <label>Crit range <input class="fbox" data-act2-bfield="${ref}|critRange" value="${esc(b.critRange || '')}" placeholder="${isWeapon ? 'Weapon default' : 'e.g. 20 or 19'}"></label>
            <label>Crit multiplier <select data-act2-bfield="${ref}|critMult">${optList(CRIT_MULTS, b.critMult || '')}</select></label>
            <label>Attack set <select data-act2-bfield="${ref}|attackSet"><option value="">Normal (iteratives on full round)</option><option value="one" ${b.attackSet === 'one' ? 'selected' : ''}>Single attack</option><option value="full" ${b.attackSet === 'full' ? 'selected' : ''}>Full attack (iteratives)</option><option value="top" ${b.attackSet === 'top' ? 'selected' : ''}>Highest bonus only (flurry)</option></select></label>
            <label>Extra attacks <input class="fbox" data-act2-bfield="${ref}|extraAttacks" value="${esc(b.extraAttacks || '')}" placeholder="e.g. 1, or 2 @ -5"></label>
            <label>Attack modifier <input class="fbox" data-act2-bfield="${ref}|attackModifier" value="${esc(b.attackModifier || '')}" placeholder="e.g. -2"></label>
          </div>
          <div class="act2-sublist">
            <div class="act2-sublist-head"><span>Damage riders (unmultiplied on crit)</span><button data-act2-rider-add="${ref}">+ Rider</button></div>
            ${riders.map((r, ri) => `<div class="act2-subrow">
              <input data-act2-rider="${ref}|${ri}|label" value="${esc(r.label || '')}" placeholder="Label (e.g. Sneak, Flaming)">
              <input class="fbox" data-act2-rider="${ref}|${ri}|damage" value="${esc(r.damage || '')}" placeholder="e.g. 2d6 or kinetic.fist">
              ${removeControl(`data-act2-rider-remove="${ref}|${ri}"`, { what: 'damage rider', tiny: true })}
            </div>`).join('')}
          </div>
        </section>`;
      }

      if (b.kind === 'save') {
        return `<section class="act2-block" data-block-kind="save">
          <header><h4>Save / check</h4><span class="act2-block-tools">${moveBtns}</span></header>
          <div class="session-settings-grid">
            <label>Saving throw <select data-act2-bfield="${ref}|saveType">${optList(SAVE_TYPES, b.saveType || '')}</select></label>
            ${b.saveType === 'Custom' ? `<label>Custom save text <input class="fbox" data-act2-bfield="${ref}|customSave" value="${esc(b.customSave || '')}" placeholder="e.g. Reflex DC 18 half"></label>` : ''}
            ${b.saveType && b.saveType !== 'Custom' ? `
              <label>DC formula <input class="fbox" data-act2-bfield="${ref}|dcFormula" value="${esc(b.dcFormula || '')}" placeholder="e.g. 10 + floor(level / 2) + con.mod"></label>
              <label>Effect <select data-act2-bfield="${ref}|effect">${optList(SAVE_EFFECTS, b.effect || '')}</select></label>
              <label>Spell resistance <select data-act2-bfield="${ref}|sr"><option value="">—</option><option value="yes" ${b.sr === 'yes' ? 'selected' : ''}>Yes</option><option value="no" ${b.sr === 'no' ? 'selected' : ''}>No</option></select></label>
            ` : ''}
            <label>Check roll label (optional) <input data-act2-bfield="${ref}|checkLabel" value="${esc(b.checkLabel || '')}" placeholder="e.g. Concentration, CL check"></label>
            <label>Check bonus / formula <input class="fbox" data-act2-bfield="${ref}|checkFormula" value="${esc(b.checkFormula || '')}" placeholder="e.g. caster.level + 2"></label>
          </div>
        </section>`;
      }

      if (b.kind === 'effect') {
        const costsList = Array.isArray(b.costs) ? b.costs : [];
        const gainsList = Array.isArray(b.gains) ? b.gains : [];
        const buffsList = Array.isArray(b.buffs) ? b.buffs : [];
        const buffNames = [...new Set((model.data.buffs || []).map((x) => String(x?.name || '').trim()))].filter((n) => buffNamed(model, n));
        return `<section class="act2-block" data-block-kind="effect">
          <header><h4>Cost &amp; effect</h4><span class="act2-block-tools">${moveBtns}</span></header>
          <div class="act2-sublist">
            <div class="act2-sublist-head"><span>Resource costs</span><button data-act2-eff-add="${ref}|costs">+ Cost</button></div>
            ${costsList.map((c, ci) => `<div class="act2-subrow">
              <select data-act2-eff="${ref}|costs|${ci}|resource"><option value="">Choose tracker…</option>
                ${model.trackers.map((t) => `<option value="${esc(t.id)}" ${c.resource === t.id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select>
              <input class="fbox" data-act2-eff="${ref}|costs|${ci}|amount" value="${esc(String(c.amount ?? '1'))}" placeholder="Amount or formula">
              ${removeControl(`data-act2-eff-remove="${ref}|costs|${ci}"`, { what: 'resource cost', tiny: true })}
            </div>`).join('')}
          </div>
          <div class="act2-sublist">
            <div class="act2-sublist-head"><span>Resource gains</span><button data-act2-eff-add="${ref}|gains">+ Gain</button></div>
            ${gainsList.map((g, gi) => `<div class="act2-subrow">
              <select data-act2-eff="${ref}|gains|${gi}|resource"><option value="">Choose tracker…</option>
                ${model.trackers.map((t) => `<option value="${esc(t.id)}" ${g.resource === t.id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select>
              <input class="fbox" data-act2-eff="${ref}|gains|${gi}|amount" value="${esc(String(g.amount ?? '1'))}" placeholder="Amount or formula">
              ${removeControl(`data-act2-eff-remove="${ref}|gains|${gi}"`, { what: 'resource gain', tiny: true })}
            </div>`).join('')}
          </div>
          <div class="session-settings-grid">
            <label>Healing (formula) <input class="fbox" data-act2-bfield="${ref}|heal" value="${esc(b.heal || '')}" placeholder="e.g. level + con.mod"></label>
            <label>Temporary HP (formula) <input class="fbox" data-act2-bfield="${ref}|tempHp" value="${esc(b.tempHp || '')}" placeholder="e.g. level * 2"></label>
          </div>
          <div class="act2-sublist">
            <div class="act2-sublist-head"><span>Switch buffs on Use</span><button data-act2-eff-add="${ref}|buffs">+ Buff</button></div>
            ${buffsList.map((bf, bfi) => {
              const found = bf.name ? buffNamed(model, bf.name) : null;
              const bIdx = found ? (model.data.buffs || []).indexOf(found) : -1;
              return `<div class="act2-subrow">
                <select data-act2-eff="${ref}|buffs|${bfi}|name">
                  <option value="">Choose buff…</option>
                  ${buffNames.map((n) => `<option value="${esc(n)}" ${bf.name === n ? 'selected' : ''}>${esc(n)}</option>`).join('')}
                  <option value="__new__">+ New buff</option>
                </select>
                <select data-act2-eff="${ref}|buffs|${bfi}|off">
                  <option value="" ${!bf.off ? 'selected' : ''}>Turn on</option>
                  <option value="off" ${bf.off ? 'selected' : ''}>Turn off</option>
                </select>
                ${bIdx >= 0 && !bf.off ? `<select data-item="buffs|${bIdx}|lasts" aria-label="Buff lasts">${BUFF_LASTS.map(([k, l]) => `<option value="${k}" ${(found.lasts || '') === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>` : ''}
                ${bIdx >= 0 && !bf.off && (found.lasts === 'time' || found.lasts === 'after') ? `<input class="fbox" data-item="buffs|${bIdx}|duration" value="${esc(String(found.duration ?? ''))}" placeholder="Duration" style="max-width:6rem"><select data-item="buffs|${bIdx}|unit" aria-label="Duration unit">${BUFF_UNITS.map(([k, l]) => `<option value="${k}" ${(found.unit || 'rounds') === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>` : ''}
                ${removeControl(`data-act2-eff-remove="${ref}|buffs|${bfi}"`, { what: 'buff switch', tiny: true })}
              </div>`;
            }).join('')}
          </div>
        </section>`;
      }

      if (b.kind === 'details') {
        return `<section class="act2-block" data-block-kind="details">
          <header><h4>Details &amp; notes</h4><span class="act2-block-tools">${moveBtns}</span></header>
          <div class="session-settings-grid">
            <label>Range <input class="fbox" data-act2-bfield="${ref}|range" value="${esc(b.range || '')}" placeholder="e.g. 30 ft."></label>
            <label>Targets / area <input class="fbox" data-act2-bfield="${ref}|targets" value="${esc(b.targets || '')}" placeholder="e.g. One creature"></label>
            <label>Duration <input class="fbox" data-act2-bfield="${ref}|duration" value="${esc(b.duration || '')}" placeholder="e.g. Instantaneous"></label>
          </div>
          <label class="act2-note-label">Notes <textarea class="fbox" data-act2-bfield="${ref}|note" placeholder="Inline formulas such as {caster.dc} work here.">${esc(b.note || '')}</textarea></label>
          <label class="session-check"><input type="checkbox" data-act2-bfield="${ref}|postNotes" ${b.postNotes !== false ? 'checked' : ''}> Include notes in Roll20 posts</label>
        </section>`;
      }
      return '';
    };

    // Modifiers / Toggles section
    const renderModifierRow = (m, mi) => {
      const mRef = `${selIndex}|${mi}`;
      const isChoice = m.mode === 'choice';
      const opts = Array.isArray(m.options) ? m.options : [];
      return `<div class="act2-mod-card">
        <div class="act2-mod-head">
          <input data-act2-mfield="${mRef}|label" value="${esc(m.label || '')}" placeholder="Modifier name" aria-label="Modifier name">
          <select data-act2-mfield="${mRef}|mode" aria-label="Modifier mode">${optList(MOD_MODES, m.mode || 'toggle')}</select>
          ${removeControl(`data-act2-mod-remove="${mRef}"`, { what: `modifier ${m.label || ''}`, tiny: true })}
        </div>
        ${isChoice ? `<div class="act2-sublist">
          <div class="act2-sublist-head"><span>Choices</span><button data-act2-mopt-add="${mRef}">+ Option</button></div>
          ${opts.map((o, oi) => `<div class="act2-subrow act2-opt-row">
            <input data-act2-mopt="${mRef}|${oi}|label" value="${esc(o.label || '')}" placeholder="Option label">
            <input class="fbox" data-act2-mopt="${mRef}|${oi}|attack" value="${esc(o.attack || '')}" placeholder="Atk">
            <input class="fbox" data-act2-mopt="${mRef}|${oi}|damage" value="${esc(o.damage || '')}" placeholder="Dmg">
            <input class="fbox" data-act2-mopt="${mRef}|${oi}|extraDamage" value="${esc(o.extraDamage || '')}" placeholder="Rider">
            <input class="fbox" data-act2-mopt="${mRef}|${oi}|costDelta" value="${esc(o.costDelta || '')}" placeholder="Cost Δ">
            <input class="fbox" data-act2-mopt="${mRef}|${oi}|dcDelta" value="${esc(o.dcDelta || '')}" placeholder="DC Δ">
            ${removeControl(`data-act2-mopt-remove="${mRef}|${oi}"`, { what: 'choice option', tiny: true })}
          </div>`).join('')}
        </div>` : `<div class="session-settings-grid act2-mod-grid">
          <label>Attack Δ <input class="fbox" data-act2-mfield="${mRef}|attack" value="${esc(m.attack || '')}" placeholder="e.g. -3 or +1"></label>
          <label>Damage Δ (mult) <input class="fbox" data-act2-mfield="${mRef}|damage" value="${esc(m.damage || '')}" placeholder="e.g. +6 or +1"></label>
          <label>Extra damage (rider) <input class="fbox" data-act2-mfield="${mRef}|extraDamage" value="${esc(m.extraDamage || '')}" placeholder="e.g. 2d6"></label>
          ${m.mode === 'toggle' ? `
            <label>Cost Δ <input class="fbox" data-act2-mfield="${mRef}|costDelta" value="${esc(m.costDelta || '')}" placeholder="e.g. +1 or -1"></label>
            <label>Save DC Δ <input class="fbox" data-act2-mfield="${mRef}|dcDelta" value="${esc(m.dcDelta || '')}" placeholder="e.g. +2"></label>
            <label>Range override <input class="fbox" data-act2-mfield="${mRef}|range" value="${esc(m.range || '')}" placeholder="e.g. 120 ft."></label>
            <label>Extra save <input class="fbox" data-act2-mfield="${mRef}|save" value="${esc(m.save || '')}" placeholder="e.g. Reflex DC 18"></label>
            <label>Extra note <input class="fbox" data-act2-mfield="${mRef}|note" value="${esc(m.note || '')}" placeholder="Appended to notes"></label>
          ` : ''}
        </div>`}
      </div>`;
    };

    return `<div class="act2-detail-body">
      ${livePreview}
      <div class="act2-detail-head">
        <label class="act2-title-field"><span>Action name</span><input class="fbox" data-session-field="cards.${selIndex}.title" value="${esc(card.title || '')}" aria-label="Action name"></label>
        <label><span>Action type</span><select data-session-field="cards.${selIndex}.type">${types(card.type)}</select></label>
        <label><span>Link feature (optional)</span><select data-session-field="cards.${selIndex}.source" data-search>${sourceOptions()}</select></label>
      </div>
      <div class="act2-detail-bar">
        <label class="session-check"><input type="checkbox" data-action-visible="${selIndex}" ${rawCard.hidden ? '' : 'checked'}> Show on session board</label>
        <label class="act2-inline-select"><span>Group</span><select data-session-membership="${selIndex}"><option value="">Standalone</option>${state.cards.filter((g) => g.kind === 'choice' && g.type === card.type).map((g) => `<option value="${esc(g.id)}" ${choiceParent(state, card) === g ? 'selected' : ''}>${esc(g.title || 'Choice group')}</option>`).join('')}</select></label>
        <label class="act2-inline-select"><span>Width</span><select data-session-field="cards.${selIndex}.width"><option value="">Auto</option>${[1, 2, 3].map((n) => `<option value="${n}" ${Number(card.width) === n ? 'selected' : ''}>${n} col</option>`).join('')}</select></label>
        <span class="act2-bar-btns">
          <button data-session-command="duplicate" data-index="${selIndex}">Duplicate</button>
          <button data-session-command="remove" data-index="${selIndex}">Remove</button>
        </span>
      </div>

      <div class="act2-blocks">
        ${blocks.map(renderBlock).join('') || '<p class="hint">No blocks yet. Add Attack, Save, Cost &amp; Effect, or Details below.</p>'}
        <div class="act2-add-bar">
          <span>+ Add block:</span>
          <button data-act2-block-add="${selIndex}|attack">+ Attack &amp; damage</button>
          <button data-act2-block-add="${selIndex}|save">+ Save / check</button>
          <button data-act2-block-add="${selIndex}|effect">+ Cost &amp; effect</button>
          <button data-act2-block-add="${selIndex}|details">+ Details &amp; notes</button>
        </div>
      </div>

      <section class="act2-block act2-mods">
        <header>
          <h4>Modifiers &amp; toggles (${modifiers.length})</h4>
          <span class="act2-block-tools">
            <select data-act2-mod-preset="${selIndex}" aria-label="Add modifier preset">
              <option value="" disabled selected>+ Preset modifier…</option>
              <option value="powerAttack">Power Attack (toggle)</option>
              <option value="pointBlank">Point-Blank Shot (toggle)</option>
              <option value="flanking">Flanking (toggle)</option>
              <option value="sneak">Sneak Attack (toggle)</option>
              <option value="extendedRange">Extended Range (toggle)</option>
              <option value="gatherPower">Gather Power (choice)</option>
            </select>
            <button data-act2-mod-add="${selIndex}">+ Custom modifier</button>
          </span>
        </header>
        <p class="hint">Card toggles and choices appear as clickable pills on the Session board. Roll20 prompts compile into <code>?{…}</code> queries automatically.</p>
        ${modifiers.map(renderModifierRow).join('')}
      </section>

      ${routineEditor(model, card, linkedFeature(model, card) ? `feature:${(model.data.progression?.actionFeatures || []).indexOf(linkedFeature(model, card))}` : `card:${selIndex}`, { fold: `sec:${selIndex}:routine`, open: (card.steps || []).length > 0 })}
    </div>`;
  };

  const legacyFeatures = actionFeatures(model)
    .map((f, i) => ({ f, i }))
    .filter(({ f }) => !state.cards.some((c) => c.source === `class-feature:${f.id}`));

  return `<div class="grid"><section class="panel span2 actions-builder act2-root" aria-label="Actions builder">
    <header class="actions-head">
      <div>
        <h3>Actions <span class="badge">${totalActions}</span>${totalActions ? ` <span class="hint">${visibleActions} on session board</span>` : ''}</h3>
        <p class="hint">Build actions and Roll20 macros here. Enabled actions appear on the session board.</p>
      </div>
      ${model.viewMode() === 'session' ? '<div class="act2-head-controls"><button data-session-command="back-to-board">Back to session board</button></div>' : ''}
    </header>
    ${renderActionLimits(state, budget, { showOverrides: false, foldKey: 'limits', heading: 'Action limits per turn' })}
    ${legacyFeatures.length ? `<details class="session-settings" data-session-fold="legacy" ${state.folded.legacy === false ? 'open' : ''}>
      <summary>Unpinned class features from Progression (${legacyFeatures.length})</summary>
      <div class="actions-legacy">${legacyFeatures.map(({ f, i }) => `<div class="actions-legacy-row">
        <span><strong>${esc(f.title || 'Class feature')}</strong> <small>${esc(f.className || '')} · ${esc(TYPE_LABELS[f.type] || f.type || 'Standard')}</small></span>
        <span><button data-action-adopt="${i}">Move to Actions</button> <button data-action-drop-legacy="${i}">Remove</button></span>
      </div>`).join('')}</div>
    </details>` : ''}
    <div class="act2-workspace">
      ${leftPane}
      <div class="act2-detail">${renderDetail()}</div>
    </div>
  </section></div>`;
}

/** Bindings for the Actions builder and board modifier pills. */
export function bindActionsBuilder(root, model, render, view) {
  const commit = (label, fn) => {
    const state = editableSession(model);
    if (label) model.markUndo(label);
    fn(state);
    model.set('session', state);
    render();
  };

  // Select card in left rail
  root.querySelectorAll('[data-act2-select]').forEach((el) => el.addEventListener('click', () => {
    if (view) view.act2Selected = Number(el.dataset.act2Select);
    render();
  }));

  // Filter input
  const filterEl = root.querySelector('[data-act2-filter]');
  if (filterEl) {
    filterEl.addEventListener('input', () => {
      if (view) view.act2Filter = filterEl.value;
      render();
    });
  }

  // Preview Roll20 format switcher
  root.querySelectorAll('[data-act2-fmt]').forEach((el) => el.addEventListener('click', () => {
    if (view) view.act2Format = el.dataset.act2Fmt;
    render();
  }));

  // Create preset action (from select or empty-state buttons)
  const addPreset = (preset) => {
    if (!preset) return;
    const type = preset === 'full' ? 'full' : 'standard';
    const card = createPresetAction(preset, type, model);
    commit(`Added ${card.title}`, (state) => {
      state.cards.push(card);
      state.folded[`act2:${card.type}`] = false;
      if (view) view.act2Selected = state.cards.length - 1;
    });
  };
  root.querySelectorAll('[data-act2-preset-add]').forEach((el) => el.addEventListener('change', () => addPreset(el.value)));
  root.querySelectorAll('[data-act2-preset-btn]').forEach((el) => el.addEventListener('click', () => addPreset(el.dataset.act2PresetBtn)));

  // Add / move / remove blocks
  root.querySelectorAll('[data-act2-block-add]').forEach((el) => el.addEventListener('click', () => {
    const [ci, kind] = el.dataset.act2BlockAdd.split('|');
    const make = { attack: blankAttackBlock, save: blankSaveBlock, effect: blankEffectBlock, details: blankDetailsBlock }[kind];
    if (!make) return;
    commit(`Added ${kind} block`, (state) => {
      const card = ensureCardBlocks(model, state.cards[Number(ci)]);
      card.blocks.push(make());
    });
  }));
  root.querySelectorAll('[data-act2-block-remove]').forEach((el) => el.addEventListener('click', () => {
    const [ci, bi] = el.dataset.act2BlockRemove.split('|').map(Number);
    commit('Removed action block', (state) => {
      const card = ensureCardBlocks(model, state.cards[ci]);
      card.blocks.splice(bi, 1);
    });
  }));
  root.querySelectorAll('[data-act2-block-move]').forEach((el) => el.addEventListener('click', () => {
    const [ci, bi, dir] = el.dataset.act2BlockMove.split('|').map(Number);
    commit('Reordered action block', (state) => {
      const card = ensureCardBlocks(model, state.cards[ci]);
      const to = bi + dir;
      if (to < 0 || to >= card.blocks.length) return;
      const [moved] = card.blocks.splice(bi, 1);
      card.blocks.splice(to, 0, moved);
    });
  }));

  // Block fields
  root.querySelectorAll('[data-act2-bfield]').forEach((el) => el.addEventListener('change', () => {
    const [ci, bi, field] = el.dataset.act2Bfield.split('|');
    commit('Edited action block', (state) => {
      const card = ensureCardBlocks(model, state.cards[Number(ci)]);
      const b = card.blocks[Number(bi)];
      if (!b) return;
      b[field] = el.type === 'checkbox' ? el.checked : el.value;
    });
  }));

  // Attack damage riders
  root.querySelectorAll('[data-act2-rider-add]').forEach((el) => el.addEventListener('click', () => {
    const [ci, bi] = el.dataset.act2RiderAdd.split('|').map(Number);
    commit('Added damage rider', (state) => {
      const b = ensureCardBlocks(model, state.cards[ci]).blocks[bi];
      (b.riders ||= []).push({ id: crypto.randomUUID(), label: '', damage: '' });
    });
  }));
  root.querySelectorAll('[data-act2-rider]').forEach((el) => el.addEventListener('change', () => {
    const [ci, bi, ri, field] = el.dataset.act2Rider.split('|');
    commit('Edited damage rider', (state) => {
      const r = ensureCardBlocks(model, state.cards[Number(ci)]).blocks[Number(bi)]?.riders?.[Number(ri)];
      if (r) r[field] = el.value;
    });
  }));
  root.querySelectorAll('[data-act2-rider-remove]').forEach((el) => el.addEventListener('click', () => {
    const [ci, bi, ri] = el.dataset.act2RiderRemove.split('|').map(Number);
    commit('Removed damage rider', (state) => {
      ensureCardBlocks(model, state.cards[ci]).blocks[bi]?.riders?.splice(ri, 1);
    });
  }));

  // Effect sub-lists (costs, gains, buffs)
  root.querySelectorAll('[data-act2-eff-add]').forEach((el) => el.addEventListener('click', () => {
    const [ci, bi, listKey] = el.dataset.act2EffAdd.split('|');
    commit(`Added ${listKey.slice(0, -1)}`, (state) => {
      const b = ensureCardBlocks(model, state.cards[Number(ci)]).blocks[Number(bi)];
      (b[listKey] ||= []).push(listKey === 'buffs' ? { name: '', off: false } : { id: crypto.randomUUID(), resource: '', amount: '1' });
    });
  }));
  root.querySelectorAll('[data-act2-eff]').forEach((el) => el.addEventListener('change', () => {
    const [ci, bi, listKey, ri, field] = el.dataset.act2Eff.split('|');
    if (listKey === 'buffs' && field === 'name' && el.value === '__new__') {
      asOneUndo(model, 'Added action buff', () => {
        const cardTitle = String(sessionState(model).cards[Number(ci)]?.title || 'New buff').trim() || 'New buff';
        const taken = new Set((model.data.buffs || []).map((b) => String(b?.name || '').trim()));
        let name = cardTitle;
        for (let n = 2; taken.has(name); n++) name = `${cardTitle} ${n}`;
        model.listAdd('buffs', blankBuff({ name, on: false }));
        const state = editableSession(model);
        const row = ensureCardBlocks(model, state.cards[Number(ci)]).blocks[Number(bi)]?.buffs?.[Number(ri)];
        if (row) row.name = name;
        model.set('session', state);
      });
      render();
      return;
    }
    commit('Edited action effect', (state) => {
      const row = ensureCardBlocks(model, state.cards[Number(ci)]).blocks[Number(bi)]?.[listKey]?.[Number(ri)];
      if (!row) return;
      row[field] = field === 'off' ? el.value === 'off' : el.value;
    });
  }));
  root.querySelectorAll('[data-act2-eff-remove]').forEach((el) => el.addEventListener('click', () => {
    const [ci, bi, listKey, ri] = el.dataset.act2EffRemove.split('|');
    commit('Removed action effect', (state) => {
      ensureCardBlocks(model, state.cards[Number(ci)]).blocks[Number(bi)]?.[listKey]?.splice(Number(ri), 1);
    });
  }));

  // Modifiers (add, preset, edit, remove, choice options)
  root.querySelectorAll('[data-act2-mod-add]').forEach((el) => el.addEventListener('click', () => {
    const ci = Number(el.dataset.act2ModAdd);
    commit('Added modifier', (state) => {
      ensureCardBlocks(model, state.cards[ci]).modifiers.push(blankModifier());
    });
  }));
  root.querySelectorAll('[data-act2-mod-preset]').forEach((el) => el.addEventListener('change', () => {
    const ci = Number(el.dataset.act2ModPreset);
    const make = MODIFIER_PRESETS[el.value];
    if (!make) return;
    commit('Added modifier preset', (state) => {
      ensureCardBlocks(model, state.cards[ci]).modifiers.push(make());
    });
  }));
  root.querySelectorAll('[data-act2-mfield]').forEach((el) => el.addEventListener('change', () => {
    const [ci, mi, field] = el.dataset.act2Mfield.split('|');
    commit('Edited modifier', (state) => {
      const m = ensureCardBlocks(model, state.cards[Number(ci)]).modifiers[Number(mi)];
      if (m) m[field] = el.value;
    });
  }));
  root.querySelectorAll('[data-act2-mod-remove]').forEach((el) => el.addEventListener('click', () => {
    const [ci, mi] = el.dataset.act2ModRemove.split('|').map(Number);
    commit('Removed modifier', (state) => {
      ensureCardBlocks(model, state.cards[ci]).modifiers.splice(mi, 1);
    });
  }));
  root.querySelectorAll('[data-act2-mopt-add]').forEach((el) => el.addEventListener('click', () => {
    const [ci, mi] = el.dataset.act2MoptAdd.split('|').map(Number);
    commit('Added modifier option', (state) => {
      const m = ensureCardBlocks(model, state.cards[ci]).modifiers[mi];
      (m.options ||= []).push({ label: `Option ${m.options.length}`, attack: '0', damage: '0', extraDamage: '', costDelta: '0', dcDelta: '0', range: '', save: '', note: '' });
    });
  }));
  root.querySelectorAll('[data-act2-mopt]').forEach((el) => el.addEventListener('change', () => {
    const [ci, mi, oi, field] = el.dataset.act2Mopt.split('|');
    commit('Edited modifier option', (state) => {
      const o = ensureCardBlocks(model, state.cards[Number(ci)]).modifiers[Number(mi)]?.options?.[Number(oi)];
      if (o) o[field] = el.value;
    });
  }));
  root.querySelectorAll('[data-act2-mopt-remove]').forEach((el) => el.addEventListener('click', () => {
    const [ci, mi, oi] = el.dataset.act2MoptRemove.split('|').map(Number);
    commit('Removed modifier option', (state) => {
      ensureCardBlocks(model, state.cards[ci]).modifiers[mi]?.options?.splice(oi, 1);
    });
  }));

  // Live toggle/choice pills (works on BOTH the Session board and the Builder preview!)
  root.querySelectorAll('[data-act2-mod-toggle]').forEach((el) => el.addEventListener('click', () => {
    const [ci, modId] = el.dataset.act2ModToggle.split('|');
    const state = editableSession(model);
    const mod = (state.cards[Number(ci)]?.modifiers || []).find((m) => m.id === modId);
    if (!mod) return;
    mod.on = !mod.on;
    model.set('session', state);
    render();
  }));
  root.querySelectorAll('[data-act2-mod-choice]').forEach((el) => el.addEventListener('change', () => {
    const [ci, modId] = el.dataset.act2ModChoice.split('|');
    const state = editableSession(model);
    const mod = (state.cards[Number(ci)]?.modifiers || []).find((m) => m.id === modId);
    if (!mod) return;
    mod.selected = Number(el.value) || 0;
    model.set('session', state);
    render();
  }));
}
