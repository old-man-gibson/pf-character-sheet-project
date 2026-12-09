/**
 * ui/action-shared.js -- shared card face, Action limits, and event bindings
 * used by both the Actions tab builder and the Session action board.
 */
import { esc } from './html.js';
import { D20_ICON } from './roll.js';
import { sessionRolls } from '../model/session-rolls.js';
import { renderedProse } from './prose.js';
import { proseText } from './rows.js';
import { hasTokens } from '../inline.js';
import { evaluateFormula } from '../formula.js';
import {
  editableSession, choiceParent, moveSessionCard, removeSessionCard, duplicateSessionCard,
} from '../model/session-layout.js';
import { bindSessionDrag } from './session-drag.js';
import { actionFeatures, linkedFeature, effectiveAction } from '../model/action-features.js';
import { stepsOf, unfold, routineBranches } from '../model/session-chains.js';
import {
  ACTION_TYPES, ACTION_POOLS, sessionState, useSessionAction,
  advanceTurn, endCombat, sessionShortcuts, cardGains,
} from '../model/session.js';
import { asOneUndo } from '../model/undo.js';

export const TYPE_LABELS = {
  standard: 'Standard', move: 'Move', swift: 'Swift',
  immediate: 'Immediate', aoo: 'AoO', full: 'Full round', free: 'Free',
};

const input = (field, value, attrs = '') => `<input data-session-field="${field}" value="${esc(String(value ?? ''))}" ${attrs}>`;
const fbox = (field, value, attrs = '') => `<input class="fbox" data-session-field="${field}" value="${esc(String(value ?? ''))}" ${attrs}>`;

/** Drag handle shared between the Actions tab and the Session board. */
export const cardHandle = (index, title) => `<button class="session-drag" data-session-drag="${index}" aria-label="Drag ${esc(title)}" title="Drag to reorder or move to another action type">⠿</button>`;

/** Action-type tag shared between the Actions tab and the Session board. */
export const cardTypeTag = (card) => `<span class="session-type-tag" data-type="${esc(card.type || '')}" title="${esc(ACTION_TYPES.find(([k]) => k === card.type)?.[1] || card.type || '')}">${esc(TYPE_LABELS[card.type] || card.type || '')}</span>`;

/** Automatic card column span (1–3), overridable per card. */
export const cardWidth = (card, attackCount = 0) => {
  const steps = stepsOf(card).length;
  return Math.max(1, Math.min(3, Number(card.width) || (steps > 1 ? 3 : (steps || card.kind === 'choice' || attackCount > 4) ? 2 : 1)));
};

/** Roll summary row with Roll20 copy buttons, shared by Actions tab and Session board. */
export function renderRollSummary(values, index, title) {
  if (!values.attack && !values.damage && !values.hasPost) return '';
  const copy = (part, label) => `<button class="d20" data-roll="session|${index}:${part}" data-rollwhat="${esc(title)}" aria-label="Copy ${label} roll for ${esc(title)}" title="Copy ${label} roll for Roll20" ${values.errors.length ? 'disabled' : ''}>${D20_ICON}</button>`;
  const dmgSuffix = values.damageType ? ` ${esc(values.damageType)}` : '';
  const critBadge = values.critText ? `<span class="session-crit-tag" title="Critical threat">${esc(values.critText)}</span>` : '';
  return `<div class="session-roll-values">
    ${values.attack ? `<span><small>Attack</small><strong title="${esc(values.attack)}">${esc(values.attackSummary)}</strong>${critBadge}${copy('attack', 'attack')}</span>` : ''}
    ${values.damage ? `<span><small>Damage</small><strong>${esc(values.damage)}${dmgSuffix}</strong>${copy('damage', 'damage')}</span>` : ''}
    ${values.spec.rolls.length > 1
    ? `<button class="d20 session-copy-all" data-roll="session|${index}:all" data-rollwhat="${esc(title)}" aria-label="Copy all rolls for ${esc(title)}" title="Copy every roll on this card for Roll20" ${values.errors.length ? 'disabled' : ''}>${D20_ICON} All rolls</button>`
    : (!values.attack && !values.damage && values.hasPost
      ? `<button class="d20 session-copy-all" data-roll="session|${index}:all" data-rollwhat="${esc(title)}" aria-label="Copy ${esc(title)} for Roll20" title="Copy this action for Roll20" ${values.errors.length ? 'disabled' : ''}>${D20_ICON} Copy for Roll20</button>`
      : '')}
  </div>`;
}

/** Routine readout and Roll20 routine copy button, shared by Actions tab and Session board. */
export function renderRoutineLine(model, card, index, title) {
  if (!stepsOf(card).length) return '';
  const run = unfold(model, card), rows = routineBranches(model, card);
  if (run.parts.length < 2 && !rows.length && !run.error) return '';
  const then = run.parts.slice(1).map(p => esc(p.title || 'Untitled step')).join(' → ');
  const after = rows.map(r => `${esc(r.label)}: ${esc(r.buttons.map(b => b.label).join(', '))}`).join(' · ');
  return `<div class="session-routine-line">${then ? `<span><small>Then</small> ${then}</span>` : ''}${after ? `<span>${after}</span>` : ''}
    ${run.error ? `<p class="session-roll-error" role="alert">${esc(run.error)}</p>` : ''}
    <button class="d20 session-copy-all" data-roll="session|${index}:routine" data-rollwhat="${esc(title)}" aria-label="Copy the routine for ${esc(title)}" title="Copy every step of this routine for Roll20, with its branches as buttons" ${run.error ? 'disabled' : ''}>${D20_ICON} Routine</button></div>`;
}

/** Build a card's resolved display metadata (title, subtitle, body, cost, gains, rolls). */
export function cardView(model, card, shortcuts) {
  const source = card.source ? shortcuts.find(x => x.key === card.source) : null;
  const rawTitle = card.title || source?.title || 'Untitled action';
  const title = proseText(model, rawTitle);
  const shownTitle = hasTokens(rawTitle) ? renderedProse(model, rawTitle) : esc(rawTitle);
  const costSrc = String(card.cost ?? '1');
  let costNow = null;
  try { costNow = Math.floor(Number(evaluateFormula(costSrc, model.scope()))); } catch { costNow = null; }
  const costShown = Number.isFinite(costNow)
    ? (String(costNow) === costSrc.trim() ? esc(costSrc) : `<span title="${esc(costSrc)}">${costNow}</span>`)
    : `<span class="tok err" title="${esc(costSrc)}">${esc(costSrc)}</span>`;
  const tracker = model.trackers.find(t => t.id === card.resource);
  const values = sessionRolls(model, card);
  const facts = [['range', 'Range'], ['targets', 'Targets'], ['save', 'Save'], ['duration', 'Duration']]
    .filter(([key]) => values[key])
    .map(([key, label]) => `<span><small>${label}</small> ${renderedProse(model, String(values[key]))}</span>`);
  let gain = null;
  try { gain = cardGains(model, card); } catch { gain = null; }
  const eff = values.effects;
  const costParts = eff
    ? eff.costs.map(c => `<span><small>Cost</small> ${c.amount} ${esc(c.tracker.name)}</span>`)
    : (card.resource ? [`<span><small>Cost</small> ${costShown} ${esc(tracker?.name || 'missing resource')}</span>`] : []);
  const gainParts = eff ? [
    ...eff.gains.map(g => `<span><small>Gain</small> ${g.amount} ${esc(g.tracker.name)}</span>`),
    eff.heal ? `<span><small>Heal</small> ${eff.heal}</span>` : '',
    eff.tempHp ? `<span><small>Temp HP</small> ${eff.tempHp}</span>` : '',
    ...eff.buffs.map(bf => `<span><small>${bf.off ? 'End' : 'Buff'}</small> ${esc(bf.name)}</span>`),
  ].filter(Boolean) : [
    gain?.resource ? `<span><small>Gain</small> ${gain.resource.amount} ${esc(gain.resource.tracker.name)}</span>` : '',
    gain?.heal ? `<span><small>Heal</small> ${gain.heal}</span>` : '',
    gain?.temp ? `<span><small>Temp HP</small> ${gain.temp}</span>` : '',
  ].filter(Boolean);
  const subtitle = [
    source?.detail ? `<span>${esc(source.detail)}</span>` : '',
    ...facts,
    ...costParts,
    ...gainParts,
  ].filter(Boolean).join(' · ');
  const cardNote = values.note ?? card.note;
  const body = [
    source && (source.title !== title || (source.actionType && source.actionType !== card.type))
      ? `<p class="session-source">Linked ${esc(source.kind)}${source.title !== title ? ` · ${esc(source.title)}` : ''}${source.actionType && source.actionType !== card.type ? ` <em>(normally a ${esc((ACTION_TYPES.find(([k]) => k === source.actionType)?.[1] || source.actionType).toLowerCase())} action)</em>` : ''}</p>` : '',
    source?.note && !linkedFeature(model, card) ? `<div class="session-description">${renderedProse(model, source.note)}</div>` : '',
    cardNote ? `<div class="session-description">${renderedProse(model, cardNote)}</div>` : '',
  ].join('');
  return { source, title, shownTitle, costShown, tracker, values, gain, subtitle, body };
}

/**
 * Shared Action limits fold: editable on both the Actions tab (limits + Unlimited)
 * and the Session board (limits + Unlimited + manual spent overrides).
 */
export function renderActionLimits(state, budget, { showOverrides = false, foldKey = 'settings', heading = 'Action limits & manual adjustments' } = {}) {
  return `<details class="session-settings" data-session-fold="${esc(foldKey)}" ${state.folded[foldKey] === false ? 'open' : ''}>
    <summary>${esc(heading)}</summary>
    <div class="session-settings-grid">${ACTION_POOLS.map(([key, label]) => {
      const unlimited = !!state.unlimited?.[key];
      const shownMax = budget[key].unlimited ? '∞' : String(budget[key].max);
      return `<div class="session-limit-cell">
        <label>${label} maximum <small class="session-limit-now">(${esc(shownMax)})</small>
          ${fbox(`maxima.${key}`, state.maxima[key] ?? '1', `placeholder="1 or unlimited" ${unlimited ? 'disabled' : ''}`)}
          <span class="hint">Formula, number, or unlimited · target: actions.${key}</span>
        </label>
        <label class="session-check"><input type="checkbox" data-session-field="unlimited.${key}" ${unlimited ? 'checked' : ''}> Unlimited</label>
        ${budget[key].error ? `<small class="session-field-error" role="alert">${esc(budget[key].error)}</small>` : ''}
        ${showOverrides ? `<label>${label} spent (manual override) ${input(`spent.${key}`, state.spent[key] || 0, 'type="number" min="0"')}</label>` : ''}
      </div>`;
    }).join('')}
      ${showOverrides ? `<label>Swift reserved for next turn ${input('pendingSwift', state.pendingSwift, 'type="number" min="0"')}</label>` : ''}
    </div>
    <p class="hint">Combat Reflexes: set the AoO maximum to <code>1 + max(0, dex.mod)</code>, or add <code>{actions.aoo += max(0, dex.mod)}</code> in the feat’s notes. Check Unlimited or enter <code>unlimited</code> for uncapped actions.${showOverrides ? ' Spent overrides and + change only the chosen counter.' : ''}</p>
  </details>`;
}

/** Shared event bindings for both the Actions tab and the Session board. */
export function bindSessionActions(root, model, render, { openTab = null, view = null } = {}) {
  const update = state => { model.set('session', state); render(); };
  bindSessionDrag(root, model, render);

  const addChoice = (type, group) => {
    const next = editableSession(model), id = crypto.randomUUID(), parent = next.cards[group];
    const idx = next.cards.length;
    next.folded[`act2:${type || parent.type}`] = false;
    next.cards.push(type
      ? { id, kind: 'choice', title: 'New choice group', type }
      : { id, title: 'New choice', type: parent.type, groupId: parent.id, cost: '1', blocks: [], modifiers: [] });
    if (!type) parent.selectedId = id;
    if (view) view.act2Selected = idx;
    model.markUndo('Added action choice');
    update(next);
  };

  root.querySelectorAll('[data-session-command]').forEach(el => el.addEventListener('click', () => {
    const state = sessionState(model), key = el.dataset.kind, i = Number(el.dataset.index);
    const command = el.dataset.sessionCommand;
    if (command === 'use') { useSessionAction(model, state.cards[i]); render(); return; }
    if (command === 'spend') { useSessionAction(model, { type: key }); render(); return; }
    if (command === 'next' || command === 'end') { advanceTurn(model, command === 'next'); render(); return; }
    if (command === 'combat-end') { endCombat(model); render(); return; }
    if (command === 'remove') {
      removeSessionCard(model, i);
      if (view && view.act2Selected >= sessionState(model).cards.length) {
        view.act2Selected = Math.max(0, sessionState(model).cards.length - 1);
      }
      render(); return;
    }
    if (command === 'duplicate') {
      const at = duplicateSessionCard(model, i);
      if (view && at >= 0) view.act2Selected = at;
      render(); return;
    }
    if (command === 'add-choice') { addChoice(key); return; }
    if (command === 'manage') { if (openTab) openTab('actions'); return; }
    if (command === 'back-to-board') { if (openTab) openTab('overview'); return; }
    if (command === 'edit-on-tab') {
      const next = editableSession(model);
      const c = next.cards[i];
      if (c?.type) next.folded[`act2:${c.type}`] = false;
      if (view) view.act2Selected = i;
      model.set('session', next);
      if (openTab) openTab('actions');
      else render();
      return;
    }
    if (command === 'up' || command === 'down') {
      const card = state.cards[i], parent = choiceParent(state, card);
      const indices = state.cards.map((c, n) => c.type === card.type && choiceParent(state, c) === parent ? n : -1).filter(n => n >= 0);
      const j = indices[indices.indexOf(i) + (command === 'up' ? -1 : 1)];
      if (j !== undefined) moveSessionCard(model, i, { type: card.type, groupId: parent?.id || '', target: j, after: command === 'down' });
      render(); return;
    }
    if (command === 'side') { state.folded.side = state.folded.side === key ? '' : key; update(state); return; }
    if (command === 'group-add') { addChoice(null, i); return; }
    if (command === 'restore') {
      const name = ACTION_TYPES.find(([k]) => k === key)?.[1]?.toLowerCase() || key;
      model.play(`${name} given back`, () => {
        state.spent[key] = Math.max(0, (Number(state.spent[key]) || 0) - 1);
        model.set('session', state);
      });
      render(); return;
    }
    model.markUndo(`Session: ${command}`);
    if (command === 'unlink') {
      const source = sessionShortcuts(model).find(s => s.key === state.cards[i].source);
      const card = effectiveAction(model, state.cards[i]);
      state.cards[i] = { ...card, source: '', note: [...new Set([source?.note, card.note].filter(Boolean))].join('\n') };
    }
    update(state);
  }));

  root.querySelectorAll('[data-action-visible]').forEach(el => el.addEventListener('change', () => {
    const i = Number(el.dataset.actionVisible);
    const state = editableSession(model);
    if (!state.cards[i]) return;
    model.markUndo(el.checked ? 'Shown action on board' : 'Hidden action on board');
    if (el.checked) delete state.cards[i].hidden;
    else state.cards[i].hidden = true;
    update(state);
  }));

  root.querySelectorAll('[data-action-adopt]').forEach(el => el.addEventListener('click', () => {
    const idx = Number(el.dataset.actionAdopt);
    const list = actionFeatures(model);
    const feat = list[idx];
    if (!feat) return;
    asOneUndo(model, 'Moved class feature to Actions', () => {
      const state = editableSession(model);
      const id = crypto.randomUUID();
      const { className, ...rest } = structuredClone(feat);
      const card = { ...rest, id, type: feat.type || 'standard' };
      const oldTarget = `feature:${feat.id}`;
      const newTarget = `card:${id}`;
      const rewrite = steps => (Array.isArray(steps) ? steps.map(s => (s.target === oldTarget ? { ...s, target: newTarget } : s)) : steps);
      card.steps = rewrite(card.steps);
      state.cards.forEach(c => { if (Array.isArray(c.steps)) c.steps = rewrite(c.steps); });
      state.cards.push(card);
      state.folded[`act2:${card.type}`] = false;
      if (view) view.act2Selected = state.cards.length - 1;
      model.set('session', state);
      model.set('progression.actionFeatures', list.filter((_, n) => n !== idx));
    });
    render();
  }));

  root.querySelectorAll('[data-action-drop-legacy]').forEach(el => el.addEventListener('click', () => {
    const idx = Number(el.dataset.actionDropLegacy);
    model.markUndo('Removed class feature action');
    model.set('progression.actionFeatures', actionFeatures(model).filter((_, n) => n !== idx));
    render();
  }));

  root.querySelectorAll('[data-session-field]').forEach(el => el.addEventListener('change', () => {
    const field = el.dataset.sessionField;
    const typeChange = field.match(/^cards\.(\d+)\.type$/);
    if (typeChange) { moveSessionCard(model, Number(typeChange[1]), { type: el.value }); render(); return; }
    const sourceChange = field.match(/^cards\.(\d+)\.source$/);
    if (sourceChange) {
      const i = Number(sourceChange[1]);
      const state = editableSession(model);
      const card = state.cards[i];
      if (!card) return;
      const nextSource = el.value;
      const src = nextSource ? sessionShortcuts(model).find(s => s.key === nextSource) : null;
      model.markUndo('Linked action source');
      card.source = nextSource;
      if (src && (!card.title || card.title === 'New action' || card.title === 'New option' || card.title === 'New choice')) {
        card.title = src.title;
      }
      update(state);
      return;
    }
    const unlimitedChange = field.match(/^unlimited\.([a-z]+)$/);
    if (unlimitedChange) {
      const key = unlimitedChange[1];
      const state = structuredClone(sessionState(model));
      model.markUndo(`Unlimited ${key}`);
      if (el.checked) state.unlimited[key] = true;
      else delete state.unlimited[key];
      update(state);
      return;
    }
    const featureField = field.match(/^cards\.(\d+)\.([a-zA-Z]+)$/);
    const feature = featureField && linkedFeature(model, sessionState(model).cards[Number(featureField[1])]);
    if (feature && featureField[2] !== 'width') {
      model.set(`progression.actionFeatures.${actionFeatures(model).indexOf(feature)}.${featureField[2]}`, el.value);
      render();
      return;
    }
    model.set(`session.${field}`, el.type === 'number' ? Math.max(0, Number(el.value) || 0) : el.value);
    render();
  }));

  root.querySelectorAll('[data-session-choice]').forEach(el => el.addEventListener('click', () => {
    const state = editableSession(model);
    const index = Number(el.dataset.choiceIndex);
    state.cards[Number(el.dataset.sessionChoice)].selectedId = state.cards[index].id;
    state.folded[`card:${index}`] = false;
    update(state);
    root.querySelector(`[data-session-choice="${el.dataset.sessionChoice}"][data-choice-index="${index}"]`)?.focus({ preventScroll: true });
  }));

  root.querySelectorAll('[data-session-membership]').forEach(el => el.addEventListener('change', () => {
    const i = Number(el.dataset.sessionMembership);
    moveSessionCard(model, i, { type: sessionState(model).cards[i].type, groupId: el.value });
    render();
  }));

  root.querySelectorAll('[data-session-fold]').forEach(el => el.addEventListener('toggle', () => {
    if (!el.isConnected) return;
    const key = el.dataset.sessionFold, state = sessionState(model);
    const defaultClosed = key === 'settings' || key === 'limits' || key === 'legacy' || key.startsWith('card:') || key.startsWith('sec:');
    const wasOpen = defaultClosed ? state.folded[key] === false : !state.folded[key];
    if (wasOpen === el.open) return;
    state.folded[key] = !el.open;
    model.set('session', state);
  }));
}
