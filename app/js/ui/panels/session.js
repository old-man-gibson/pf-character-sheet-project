import { esc } from '../html.js';
import { choiceParent } from '../../model/session-layout.js';
import { effectiveAction } from '../../model/action-features.js';
import { previewChainUse } from '../../model/session-chains.js';
import { pendingChains } from '../session-chains.js';
import { ACTION_TYPES, ACTION_POOLS, sessionState, actionBudget, sessionShortcuts } from '../../model/session.js';
import {
  cardHandle, cardTypeTag, cardWidth, cardView, renderRollSummary, renderRoutineLine,
  renderActionLimits, bindSessionActions,
} from '../action-shared.js';
import { renderModifierPills, renderStackedAttacks } from './actions.js';

const button = (command, text, attrs = '') => `<button data-session-command="${command}" ${attrs}>${text}</button>`;

export function renderSessionBoard(model) {
  const state = sessionState(model), budget = actionBudget(model, state), shortcuts = sessionShortcuts(model);
  const editButton = (index, title) => `<button class="session-edit" data-session-command="edit-on-tab" data-index="${index}" aria-label="Edit ${esc(title)} on Actions tab" title="Edit on Actions tab">Edit</button>`;

  const cardHtml = (rawCard, index) => {
    if (rawCard.hidden) return '';
    const card = effectiveAction(model, rawCard);
    if (card.kind === 'choice') {
      const members = state.cards.map((c, i) => ({ c, i }))
        .filter(({ c }) => c.kind !== 'choice' && !c.hidden && choiceParent(state, c) === card);
      const chosen = members.find(({ c }) => c.id === card.selectedId) || members[0];
      return `<article class="session-choice session-width-${cardWidth(card)}" data-session-drop="${index}">
        <header>${cardHandle(index, card.title || 'Choice group')}<strong>${esc(card.title || 'Choice group')}</strong>
          <small>${state.folded[`choices:${card.id}`] && chosen ? `${esc(effectiveAction(model, chosen.c).title || 'Untitled action')} · ` : ''}${members.length} choice${members.length === 1 ? '' : 's'}</small>
          ${editButton(index, card.title || 'Choice group')}</header>
        ${members.length
          ? `<details class="session-choice-picker" data-session-fold="choices:${esc(card.id)}" ${state.folded[`choices:${card.id}`] ? '' : 'open'}>
              <summary>Choices</summary>
              <div class="session-choice-buttons" role="group" aria-label="Choose an option in ${esc(card.title || 'Choice group')}">${members.map(({ c, i }) => `<button data-session-choice="${index}" data-choice-index="${i}" aria-pressed="${chosen.i === i}">${esc(effectiveAction(model, c).title || 'Untitled action')}</button>`).join('')}</div>
            </details>${cardHtml(chosen.c, chosen.i)}`
          : '<p class="hint">Add choices to this group on the Actions tab.</p>'}
        <div class="session-choice-drop" data-session-group-drop="${index}">Drop an action into this group</div>
      </article>`;
    }
    const { source, title, shownTitle, values, subtitle, body } = cardView(model, card, shortcuts);
    const plan = previewChainUse(model, card);
    const missing = card.source && !source;
    const reason = missing ? 'Source missing or renamed; edit this action before using it' : plan.error;
    const status = reason || (card.type === 'move' && !budget.move.remaining ? 'Uses a standard action' : card.type === 'full' ? 'Standard + movement' : card.type === 'immediate' && !state.onTurn ? 'Reserves next turn’s swift' : '');
    return `<article class="session-option session-width-${cardWidth(card, values.attackCount)} ${reason ? 'unavailable' : ''}" data-session-drop="${index}" data-type="${esc(card.type || '')}">
      <div class="session-card-head">${cardHandle(index, title)}${cardTypeTag(card)}
        <details class="${body ? '' : 'session-card-plain'}" data-session-fold="card:${index}" ${state.folded[`card:${index}`] === false ? 'open' : ''}>
          <summary>${shownTitle}${subtitle ? `<small class="session-card-facts">${subtitle}</small>` : ''}</summary>
          ${body}
        </details>
      </div>
      ${renderModifierPills(card, index)}
      ${values.attacks?.length > 1 ? renderStackedAttacks(values, index, title) : renderRollSummary(values, index, title)}
      ${renderRoutineLine(model, card, index, title)}
      ${values.errors.map(error => `<p class="session-roll-error" role="alert">${esc(error)}</p>`).join('')}
      <div class="session-option-use">${button('use', 'Use', `class="primary" data-index="${index}" ${reason ? 'disabled' : ''}`)}
        <small>${esc(status)}</small>${editButton(index, title)}</div>
    </article>`;
  };

  const hasVisibleCards = state.cards.some(c => !c.hidden && (!choiceParent(state, c) || !choiceParent(state, c).hidden));

  return `<section class="session-board" aria-label="Session action board">
    <header class="session-heading">
      <div><span class="session-eyebrow">YOUR NEXT MOVE</span><h2>Turn ${Number(state.turn) || 1} <small>${state.onTurn ? 'Your turn' : 'Between turns'}</small></h2></div>
      <div>${state.onTurn ? button('end', 'End turn', state.pendingFollowups?.length ? 'disabled' : '') : ''}
        ${button('next', state.onTurn ? 'Next turn' : 'Start my turn', state.pendingFollowups?.length ? 'disabled' : '')}
        ${button('combat-end', 'End combat', 'title="Start the turns over and end the buffs that last until combat ends."')}
        ${button('manage', 'Edit actions', 'title="Open the Actions tab to build or edit actions."')}</div>
    </header>
    ${pendingChains(model)}
    <div class="session-budget">${ACTION_POOLS.map(([key, label]) => {
      const spent = Math.max(0, Math.floor(Number(state.spent[key]) || 0));
      const unlimited = budget[key].unlimited;
      const figure = unlimited
        ? `∞<small>${spent ? ` · ${spent} used` : ' unlimited'}</small>`
        : `${budget[key].remaining}<small> / ${budget[key].max}</small>`;
      return `<div class="session-pool ${!unlimited && !budget[key].remaining ? 'spent' : ''}" data-type="${key}">
        <span>${label}</span><strong>${figure}</strong>
        <div>${button('spend', '−', `data-kind="${key}" aria-label="Spend one ${label}" ${previewChainUse(model, { type: key }).error ? 'disabled' : ''}`)}${button('restore', '+', `data-kind="${key}" aria-label="Restore one ${label}"`)}</div>
        ${budget[key].error ? `<small role="alert">${esc(budget[key].error)}</small>` : ''}</div>`;
    }).join('')}</div>
    <p class="session-rule">${state.pendingSwift ? `${state.pendingSwift} swift reserved for your next turn. ` : ''}Movement can use an unused standard. Immediate shares your swift on your turn. − spends with these rules; + restores only that counter.</p>
    ${renderActionLimits(state, budget, { showOverrides: true, foldKey: 'settings', heading: 'Action limits & manual adjustments' })}
    ${hasVisibleCards ? '' : `<p class="hint actions-empty">No actions on the board yet. ${button('manage', 'Build actions')}</p>`}
    <div class="session-groups">${ACTION_TYPES.map(([key, label]) => {
      const cards = state.cards.map((c, i) => ({ c, i })).filter(({ c }) => c.type === key && !c.hidden && !choiceParent(state, c));
      const poolSummary = budget[key] ? (budget[key].unlimited ? ' · ∞' : ` · ${budget[key].remaining} left`) : '';
      return `<details class="session-group" data-session-fold="${key}" ${state.folded[key] ? '' : 'open'}>
        <summary data-session-type-drop="${key}"><span>${label}</span><small>${cards.length} action${cards.length === 1 ? '' : 's'}${poolSummary}</small></summary>
        <div class="session-options" data-session-type-drop="${key}">${cards.map(({ c, i }) => cardHtml(c, i)).join('')}<div class="session-type-drop">Drop here to place an action at the end</div></div>
      </details>`;
    }).join('')}</div>
    <p class="hint">Drag by ⠿ to reorder or move actions between types. Use spends the action and resource. Edit opens the Actions tab.</p>
  </section>`;
}

export function bindSessionBoard(root, model, render, opts = {}) {
  bindSessionActions(root, model, render, opts);
}
