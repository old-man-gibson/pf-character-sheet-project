import { esc } from '../html.js';
import { D20_ICON } from '../roll.js';
import { sessionRolls } from '../../model/session-rolls.js';
import { renderedProse } from '../prose.js';
import { proseText } from '../rows.js';
import { hasTokens } from '../../inline.js';
import { evaluateFormula } from '../../formula.js';
import { editableSession, choiceParent, moveSessionCard, removeSessionCard } from '../../model/session-layout.js';
import { bindSessionDrag } from '../session-drag.js';
import { actionFeatures, linkedFeature, effectiveAction } from '../../model/action-features.js';
import { previewChainUse, stepsOf, unfold, routineBranches } from '../../model/session-chains.js';
import { routineEditor, pendingChains } from '../session-chains.js';
import { campaignRules } from '../../model/campaign.js';
import { ACTION_TYPES, ACTION_POOLS, sessionState, actionBudget, useSessionAction,
  advanceTurn, endCombat, sessionShortcuts, cardGains } from '../../model/session.js';

const button = (command, text, attrs = '') => `<button data-session-command="${command}" ${attrs}>${text}</button>`;
const input = (field, value, attrs = '') => `<input data-session-field="${field}" value="${esc(String(value ?? ''))}" ${attrs}>`;

export function renderSessionBoard(model) {
  const state = sessionState(model), budget = actionBudget(model, state), shortcuts = sessionShortcuts(model);
  const types = (selected) => ACTION_TYPES.map(([key, label]) => `<option value="${key}" ${selected === key ? 'selected' : ''}>${label}</option>`).join('');
  const handle = (index, title) => `<button class="session-drag" data-session-drag="${index}" aria-label="Drag ${esc(title)}" title="Drag to reorder or move to another action type">⠿</button>`;
  // Automatic width: one column, two for a choice group, a routine step or
  // more than four attacks (so the attack line does not wrap into a
  // paragraph), three for several steps.
  const width = (card, attackCount = 0) => { const steps = stepsOf(card).length; return Math.max(1,Math.min(3,Number(card.width) || (steps>1?3:(steps || card.kind==='choice' || attackCount>4)?2:1))); };
  // The picker's choices by kind, each kind a group the search list can name.
  const KIND_GROUPS = [['attack', 'Attacks'], ['class feature', 'Class features'], ['ability', 'Abilities'], ['maneuver', 'Maneuvers'], ['veil', 'Veils']];
  const shortcutOptions = (type) => {
    const fit = shortcuts.filter(s => !s.actionType || s.actionType === type);
    return KIND_GROUPS.map(([kind, name]) => {
      const rows = fit.filter(s => s.kind === kind);
      return rows.length ? `<optgroup label="${name}">${rows.map(s => `<option value="${esc(s.key)}">${esc(s.title)}${s.detail ? ` (${esc(s.detail)})` : ''}</option>`).join('')}</optgroup>` : '';
    }).join('');
  };
  const typeLabel = { standard: 'Standard', move: 'Move', swift: 'Swift', immediate: 'Immediate', aoo: 'AoO', full: 'Full round', free: 'Free' };
  const typeTag = card => `<span class="session-type-tag" data-type="${esc(card.type || '')}" title="${esc(ACTION_TYPES.find(([k]) => k === card.type)?.[1] || card.type || '')}">${esc(typeLabel[card.type] || card.type || '')}</span>`;
  // "Attack: …" errors belong under the field they name as well as at the foot of the card.
  const FIELD_ERRORS = [['attackFormula', 'Attack'], ['damageFormula', 'Damage'], ['extraAttacks', 'Extra attacks'], ['attackModifier', 'Attack modifier'], ['extraDamage', 'Extra damage']];
  const fieldError = (values, key) => {
    const prefix = FIELD_ERRORS.find(([k]) => k === key)?.[1];
    const message = prefix && values.errors.find(e => e.startsWith(`${prefix}:`));
    return message ? `<small class="session-field-error" role="alert">${esc(message.slice(prefix.length + 1).trim())}</small>` : '';
  };
  // A routine reads on the closed card: what runs with it, what it offers
  // after, and one copy of the lot.
  const routineLine = (card, index, title) => {
    if (!stepsOf(card).length) return '';
    const run = unfold(model, card), rows = routineBranches(model, card);
    if (run.parts.length < 2 && !rows.length && !run.error) return '';
    const then = run.parts.slice(1).map(p => esc(p.title || 'Untitled step')).join(' → ');
    const after = rows.map(r => `${esc(r.label)}: ${esc(r.buttons.map(b => b.label).join(', '))}`).join(' · ');
    return `<div class="session-routine-line">${then ? `<span><small>Then</small> ${then}</span>` : ''}${after ? `<span>${after}</span>` : ''}
      ${run.error ? `<p class="session-roll-error" role="alert">${esc(run.error)}</p>` : ''}
      <button class="d20 session-copy-all" data-roll="session|${index}:routine" data-rollwhat="${esc(title)}" aria-label="Copy the routine for ${esc(title)}" title="Copy every step of this routine for Roll20, with its branches as buttons" ${run.error ? 'disabled' : ''}>${D20_ICON} Routine</button></div>`;
  };
  const widthPicker = (card,index) => `<label>Card width<select data-session-field="cards.${index}.width"><option value="">Automatic</option>${[1,2,3].map(n=>`<option value="${n}" ${Number(card.width)===n?'selected':''}>${n} column${n===1?'':'s'}</option>`).join('')}</select></label>`;
  // A card is edited in place, one at a time per card: Edit swaps the card's
  // face for its editor, which takes the full width of the board.
  const editing = index => state.folded[`editor:${index}`] === false;
  const editButton = (index, title) => `<button class="session-edit" data-session-command="edit" data-index="${index}" aria-expanded="${editing(index)}" aria-label="${editing(index) ? 'Finish editing' : 'Edit'} ${esc(title)}">${editing(index) ? 'Done' : 'Edit'}</button>`;
  // The editor is a short list of sections, each closed on a line that says
  // what it holds, so a card shows what it does before any field is opened.
  const foldOf = (index, name) => ({ fold: `sec:${index}:${name}`, open: state.folded[`sec:${index}:${name}`] === false });
  const section = (index, name, label, readout, body, force = false) => { const f = foldOf(index, name); return `<details class="session-sec" data-session-fold="${f.fold}" ${f.open || force ? 'open' : ''}><summary>${label} <small>${readout}</small></summary>${body}</details>`; };
  const cardHtml = (card, index) => {
    card = effectiveAction(model,card);
    if (card.kind === 'choice') {
      const members = state.cards.map((c, i) => ({c, i})).filter(({c}) => c.kind !== 'choice' && choiceParent(state, c) === card);
      const chosen = members.find(({c}) => c.id === card.selectedId) || members[0];
      return `<article class="session-choice session-width-${width(card)}" data-session-drop="${index}">
        <header>${handle(index, card.title || 'Choice group')}<strong>${esc(card.title || 'Choice group')}</strong><small>${state.folded[`choices:${card.id}`] && chosen ? `${esc(effectiveAction(model,chosen.c).title || 'Untitled option')} · ` : ''}${members.length} choices</small>${editButton(index, card.title || 'Choice group')}</header>
        ${members.length ? `<details class="session-choice-picker" data-session-fold="choices:${esc(card.id)}" ${state.folded[`choices:${card.id}`] ? '' : 'open'}><summary>Choices</summary><div class="session-choice-buttons" role="group" aria-label="Choose an option in ${esc(card.title || 'Choice group')}">${members.map(({c,i}) => `<button data-session-choice="${index}" data-choice-index="${i}" aria-pressed="${chosen.i === i}">${esc(effectiveAction(model,c).title || 'Untitled option')}</button>`).join('')}</div></details>${cardHtml(chosen.c, chosen.i)}` : '<p class="hint">Drag options here, or choose this group in an option’s editor.</p>'}
        <div class="session-choice-drop" data-session-group-drop="${index}">Drop an option into this group</div>
        ${editing(index) ? `<div class="session-editor">
          <div class="session-settings-grid"><label>Group title ${input(`cards.${index}.title`, card.title)}</label>
          <label>Action <select data-session-field="cards.${index}.type">${types(card.type)}</select></label>
          ${widthPicker(card,index)}</div>
          ${routineEditor(model,card,`card:${index}`,foldOf(index,'routine'))}
          <div class="session-editor-foot">${button('up','Move earlier',`data-index="${index}"`)} ${button('down','Move later',`data-index="${index}"`)}
          ${button('group-add','+ Custom choice',`data-index="${index}"`)}
          ${button('remove','Ungroup (keep options)',`data-index="${index}"`)}</div>
        </div>` : ''}
      </article>`;
    }
    const source = card.source ? shortcuts.find(x => x.key === card.source) : null;
    // The title reads {…} like the notes beside it: drawn worked out, and as
    // plain text wherever it goes into an attribute.
    const rawTitle = card.title || source?.title || 'Untitled option';
    const title = proseText(model, rawTitle);
    const shownTitle = hasTokens(rawTitle) ? renderedProse(model, rawTitle) : esc(rawTitle);
    // The cost as it will be spent, with the formula behind it on hover.
    const costSrc = String(card.cost ?? '1');
    let costNow = null;
    try { costNow = Math.floor(Number(evaluateFormula(costSrc, model.scope()))); } catch { costNow = null; }
    const costShown = Number.isFinite(costNow)
      ? (String(costNow) === costSrc.trim() ? esc(costSrc) : `<span title="${esc(costSrc)}">${costNow}</span>`)
      : `<span class="tok err" title="${esc(costSrc)}">${esc(costSrc)}</span>`;
    const plan = previewChainUse(model,card);
    const missing = card.source && !source;
    const reason = missing ? 'Source missing or renamed; edit this shortcut before using it' : plan.error;
    const tracker = model.trackers.find(t => t.id === card.resource);
    const edit = `cards.${index}`;
    const values = sessionRolls(model, card);
    const copy = (part, label) => `<button class="d20" data-roll="session|${index}:${part}" data-rollwhat="${esc(title)}" aria-label="Copy ${label} roll for ${esc(title)}" title="Copy ${label} roll for Roll20" ${values.errors.length ? 'disabled' : ''}>${D20_ICON}</button>`;
    const rollSummary = `<div class="session-roll-values">
      ${values.attack ? `<span><small>Attack</small><strong title="${esc(values.attack)}">${esc(values.attackSummary)}</strong>${copy('attack', 'attack')}</span>` : ''}
      ${values.damage ? `<span><small>Damage</small><strong>${esc(values.damage)}</strong>${copy('damage', 'damage')}</span>` : ''}
      ${values.spec.rolls.length > 1 ? `<button class="d20 session-copy-all" data-roll="session|${index}:all" data-rollwhat="${esc(title)}" aria-label="Copy all rolls for ${esc(title)}" title="Copy every roll on this card for Roll20" ${values.errors.length ? 'disabled' : ''}>${D20_ICON} All rolls</button>` : ''}
      </div>`;
    // One muted line under the title: what it is, its facts, and what it costs.
    const facts = [['range','Range'],['targets','Targets'],['save','Save'],['duration','Duration']].filter(([key]) => values[key])
      .map(([key,label]) => `<span><small>${label}</small> ${renderedProse(model, String(values[key]))}</span>`);
    // What a Use gives, as it will be given. A broken amount is the card's
    // reason for being unavailable, so it is not repeated here.
    let gain = null;
    try { gain = cardGains(model, card); } catch { gain = null; }
    const gainTracker = model.trackers.find(t => t.id === card.gain);
    const subtitle = [
      source?.detail ? `<span>${esc(source.detail)}</span>` : '',
      ...facts,
      card.resource ? `<span><small>Cost</small> ${costShown} ${esc(tracker?.name || 'missing resource')}</span>` : '',
      gain?.resource ? `<span><small>Gain</small> ${gain.resource.amount} ${esc(gain.resource.tracker.name)}</span>` : '',
      gain?.heal ? `<span><small>Heal</small> ${gain.heal}</span>` : '',
      gain?.temp ? `<span><small>Temp HP</small> ${gain.temp}</span>` : '',
    ].filter(Boolean).join(' · ');
    // What the title unfolds. A card with none of it has no arrow to press.
    const body = [
      source && (source.title !== title || (source.actionType && source.actionType !== card.type)) ? `<p class="session-source">Linked ${esc(source.kind)}${source.title !== title ? ` · ${esc(source.title)}` : ''}${source.actionType && source.actionType !== card.type ? ` <em>(normally a ${esc((ACTION_TYPES.find(([k]) => k === source.actionType)?.[1] || source.actionType).toLowerCase())} action)</em>` : ''}</p>` : '',
      source?.note && !linkedFeature(model,card) ? `<div class="session-description">${renderedProse(model, source.note)}</div>` : '',
      card.note ? `<div class="session-description">${renderedProse(model, card.note)}</div>` : '',
    ].join('');
    // The Use row says only what is out of the ordinary.
    const status = reason || (card.type === 'move' && !budget.move.remaining ? 'Uses a standard action' : card.type === 'full' ? 'Standard + movement' : card.type === 'immediate' && !state.onTurn ? 'Reserves next turn’s swift' : '');
    return `<article class="session-option session-width-${width(card, values.attackCount)} ${reason ? 'unavailable' : ''}" data-session-drop="${index}" data-type="${esc(card.type || '')}">
      <div class="session-card-head">${handle(index, title)}${typeTag(card)}
      <details class="${body ? '' : 'session-card-plain'}" data-session-fold="card:${index}" ${state.folded[`card:${index}`] === false ? 'open' : ''}>
        <summary>${shownTitle}${subtitle ? `<small class="session-card-facts">${subtitle}</small>` : ''}</summary>
        ${body}
      </details></div>
      ${editing(index) ? `<div class="session-editor">
          <div class="session-settings-grid">
            <label>Title ${input(`${edit}.title`, card.title, 'aria-label="Option title"')}</label>
            <label>Action <select data-session-field="${edit}.type">${types(card.type)}</select></label>
          </div>
          ${linkedFeature(model,card)?'<p class="hint">Rolls, costs, notes and the routine below edit the linked class feature in Progression.</p>':''}
          ${section(index, 'rolls', 'Rolls', esc([values.attack && `Attack ${values.attackSummary}`, values.damage && `Damage ${values.damage}`].filter(Boolean).join(' · ') || 'None'), `
            <div class="session-settings-grid">
              <label>Attack bonus or formula ${input(`${edit}.attackFormula`, card.attackFormula, 'placeholder="e.g. attack.melee or bab + dex.mod"')}${fieldError(values, 'attackFormula')}</label>
              <label>Damage roll ${input(`${edit}.damageFormula`, card.damageFormula, 'placeholder="e.g. 2d6 + str.mod"')}${fieldError(values, 'damageFormula')}</label>
              <label>Extra attacks (count, or count @ modifier) ${input(`${edit}.extraAttacks`, card.extraAttacks, 'placeholder="e.g. 3, or 1 @ -2, 2 @ -6"')}${fieldError(values, 'extraAttacks')}</label>
              <label>Attack modifier on every attack ${input(`${edit}.attackModifier`, card.attackModifier, 'placeholder="e.g. -2"')}${fieldError(values, 'attackModifier')}</label>
              <label>Extra damage on each hit ${input(`${edit}.extraDamage`, card.extraDamage, 'placeholder="e.g. 4d6 or kinetic.fist.simple"')}${fieldError(values, 'extraDamage')}</label>
              <label>Attack set <select data-session-field="${edit}.attackSet"><option value="">Normal (iteratives on a full round)</option><option value="top" ${card.attackSet === 'top' ? 'selected' : ''}>Highest bonus only (flurry)</option></select></label>
            </div>
            <details class="session-help"><summary>How the roll fields work</summary>
              <p class="hint">Leave a field blank to follow the linked source. Attack takes a number or a formula. <code>attack.melee</code> and <code>attack.ranged</code> include current conditions. Custom rolls add nothing else on their own. Damage takes dice plus a formula, such as <code>2d6 + str.mod</code> or <code>{floor(level / 2)}d6</code>. It also takes values defined as dice text. An override of either field omits the linked weapon’s critical rolls.</p>
              <p class="hint">Extra attacks repeat the card’s highest attack. Each group uses its own modifier, for example <code>1 @ -2, 2 @ -max(0, 4 - essence.shoulders)</code>. Counts and modifiers can be formulas. The attack modifier applies to every attack and crit confirmation. Extra damage is added to the Damage roll. It is added once, unmultiplied, to the crit damage. <em>Highest bonus only</em> drops the reduced-bonus iteratives, as a flurry requires.</p>
            </details>`, values.errors.length > 0)}
          ${section(index, 'details', 'Details', esc([...[['range','Range'],['targets','Targets'],['save','Save'],['duration','Duration']].filter(([key]) => values[key]).map(([, label]) => label), card.note && 'Notes'].filter(Boolean).join(' · ') || 'None'), `
            <div class="session-settings-grid">
              ${[['range', 'Range'], ['targets', 'Targets / area'], ['save', 'Save / DC'], ['duration', 'Duration']].map(([key,label]) => `<label>${label} ${input(`${edit}.${key}`, card[key], `placeholder="${esc(String(values[key] || ''))}"`)}</label>`).join('')}
            </div>
            <label>Notes <textarea data-session-field="${edit}.note" placeholder="Inline values such as {caster.dc} work here">${esc(card.note || '')}</textarea></label>`)}
          ${section(index, 'cost', 'Cost', card.resource ? `${costShown} ${esc(tracker?.name || 'missing resource')}` : 'None', `
            <div class="session-settings-grid">
              <label>Resource <select data-session-field="${edit}.resource"><option value="">No resource cost</option>
                ${card.resource && !tracker ? `<option value="${esc(card.resource)}" selected>Missing resource; choose another</option>` : ''}
                ${model.trackers.map(t => `<option value="${esc(t.id)}" ${card.resource === t.id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select></label>
              <label>Cost (number or formula) ${input(`${edit}.cost`, card.cost ?? '1')}</label>
            </div>
            <p class="hint">Using adds this cost to the resource’s spent / accumulated amount.</p>`)}
          ${section(index, 'gain', 'Gain', esc([gain?.resource && `${gain.resource.amount} ${gain.resource.tracker.name}`, gain?.heal && `Heal ${gain.heal}`, gain?.temp && `Temp HP ${gain.temp}`].filter(Boolean).join(' · ') || 'None'), `
            <div class="session-settings-grid">
              <label>Resource <select data-session-field="${edit}.gain"><option value="">No resource gained</option>
                ${card.gain && !gainTracker ? `<option value="${esc(card.gain)}" selected>Missing resource; choose another</option>` : ''}
                ${model.trackers.map(t => `<option value="${esc(t.id)}" ${card.gain === t.id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select></label>
              <label>Amount (number or formula) ${input(`${edit}.gainAmount`, card.gainAmount ?? '1')}</label>
              <label>Healing (number or formula) ${input(`${edit}.heal`, card.heal)}</label>
              <label>Temporary hit points (number or formula) ${input(`${edit}.tempHp`, card.tempHp)}</label>
            </div>
            <p class="hint">${campaignRules(model.data).tempHpStack ? 'Temporary hit points stack with other sources.' : 'Temporary hit points do not stack.'}</p>`)}
          ${routineEditor(model,card,linkedFeature(model,card)?`feature:${actionFeatures(model).indexOf(linkedFeature(model,card))}`:`card:${index}`,foldOf(index,'routine'))}
          ${section(index, 'layout', 'Layout', `${Number(card.width) ? `${card.width} column${Number(card.width) === 1 ? '' : 's'}` : 'Automatic width'} · ${esc(choiceParent(state,card)?.title || 'standalone')}`, `
            <div class="session-settings-grid">
              ${widthPicker(card,index)}
              <label>Choice group <select data-session-membership="${index}"><option value="">Standalone option</option>${state.cards.filter(g => g.kind === 'choice' && g.type === card.type).map(g => `<option value="${esc(g.id)}" ${choiceParent(state,card) === g ? 'selected' : ''}>${esc(g.title || 'Choice group')}</option>`).join('')}</select></label>
            </div>`)}
          <div class="session-editor-foot">${button('up', 'Move earlier', `data-index="${index}"`)}
          ${button('down', 'Move later', `data-index="${index}"`)}
          ${card.source ? button('unlink', 'Make custom', `data-index="${index}"`) : ''}
          ${button('remove', 'Remove', `data-index="${index}"`)}</div>
        </div>` : ''}
      ${values.attack || values.damage ? rollSummary : ''}
      ${routineLine(card, index, title)}
      ${values.errors.map(error => `<p class="session-roll-error" role="alert">${esc(error)}</p>`).join('')}
      <div class="session-option-use">${button('use', 'Use', `class="primary" data-index="${index}" ${reason ? 'disabled' : ''}`)}
        <small>${esc(status)}</small>${editButton(index, title)}</div>
    </article>`;
  };
  return `<section class="session-board" aria-label="Session action board">
    <header class="session-heading"><div><span class="session-eyebrow">YOUR NEXT MOVE</span><h2>Turn ${Number(state.turn) || 1} <small>${state.onTurn ? 'Your turn' : 'Between turns'}</small></h2></div>
      <div>${state.onTurn ? button('end', 'End turn',state.pendingFollowups?.length?'disabled':'') : ''} ${button('next', state.onTurn ? 'Next turn' : 'Start my turn',state.pendingFollowups?.length?'disabled':'')}
        ${button('combat-end', 'End combat', 'title="Start the turns over and end the buffs that last until combat ends."')}</div></header>
    ${pendingChains(model)}
    <div class="session-budget">${ACTION_POOLS.map(([key, label]) => `<div class="session-pool ${!budget[key].remaining ? 'spent' : ''}" data-type="${key}">
      <span>${label}</span><strong>${budget[key].remaining}<small> / ${budget[key].max}</small></strong>
      <div>${button('spend', '−', `data-kind="${key}" aria-label="Spend one ${label}" ${previewChainUse(model, {type:key}).error ? 'disabled' : ''}`)}${button('restore', '+', `data-kind="${key}" aria-label="Restore one ${label}"`)}</div>
      ${budget[key].error ? `<small role="alert">${esc(budget[key].error)}</small>` : ''}</div>`).join('')}</div>
    <p class="session-rule">${state.pendingSwift ? `${state.pendingSwift} swift reserved for your next turn. ` : ''}Movement can use an unused standard. Immediate shares your swift on your turn. − spends with these rules; + restores only that counter.</p>
    <details class="session-settings" data-session-fold="settings" ${state.folded.settings === false ? 'open' : ''}><summary>Action limits & manual adjustments</summary>
      <div class="session-settings-grid">${ACTION_POOLS.map(([key, label]) => `<div><label>${label} maximum ${input(`maxima.${key}`, state.maxima[key] ?? '1')}
        <span class="hint">Formula or number · bonus target: actions.${key}</span></label>
        <label>${label} spent (manual override) ${input(`spent.${key}`, state.spent[key] || 0, 'type="number" min="0"')}</label></div>`).join('')}
        <label>Swift reserved for next turn ${input('pendingSwift', state.pendingSwift, 'type="number" min="0"')}</label></div>
      <p class="hint">Combat Reflexes: set the AoO maximum to <code>1 + max(0, dex.mod)</code>, or put <code>{actions.aoo += max(0, dex.mod)}</code> in the feat’s text. Use one method, not both. Spent overrides and + change only the chosen counter. Next turn refreshes actions and AoOs and applies reserved swift costs. Conditions and exceptional abilities still need your judgment.</p>
    </details>
    <div class="session-groups">${ACTION_TYPES.map(([key, label]) => {
      const cards = state.cards.map((c, i) => ({ c, i })).filter(({ c }) => c.type === key && !choiceParent(state,c));
      return `<details class="session-group" data-session-fold="${key}" ${state.folded[key] ? '' : 'open'}>
        <summary data-session-type-drop="${key}"><span>${label}</span><small>${cards.length} option${cards.length === 1 ? '' : 's'}${budget[key] ? ` · ${budget[key].remaining} left` : ''}</small></summary>
        <div class="session-options" data-session-type-drop="${key}">${cards.map(({ c, i }) => cardHtml(c, i)).join('')}<div class="session-type-drop">Drop here to place an option at the end</div></div>
        <div class="session-add"><select data-session-shortcut="${key}" data-search aria-label="Add a ${label} option"><option value="" disabled selected>+ Add an option…</option>
          <option value="!blank">Blank option</option><option value="!choice">Choice group</option>${shortcutOptions(key)}</select></div>
      </details>`;
    }).join('')}</div>
    <p class="hint">Edit opens a card’s settings. Drag by ⠿ to reorder, move between action types, or drop into a choice group. A group shows only the selected option. Choosing an option spends nothing. Use spends that option’s action and resource. Undo restores edits.</p>
  </section>`;
}

export function bindSessionBoard(root, model, render) {
  const update = state => { model.set('session', state); render(); };
  bindSessionDrag(root, model, render);
  // A new card opens in its editor. `type` makes a choice group; `group` adds
  // an option to the group at that index.
  const addChoice = (type, group) => {
    const next = editableSession(model), id = crypto.randomUUID(), parent = next.cards[group];
    next.folded[`editor:${next.cards.length}`] = false;
    next.cards.push(type ? {id, kind:'choice', title:'New choice group', type} : {id, title:'New choice', type:parent.type, groupId:parent.id});
    if (!type) parent.selectedId = id;
    model.markUndo('Added session choice'); update(next);
  };
  const addBlank = type => {
    const state = sessionState(model);
    model.markUndo('Session: add');
    state.folded[`editor:${state.cards.length}`] = false;
    update({ ...state, cards: [...state.cards, { title: 'New option', type, note: '', cost: '1' }] });
  };
  root.querySelectorAll('[data-session-command]').forEach(el => el.addEventListener('click', () => {
    const state = sessionState(model), key = el.dataset.kind, i = Number(el.dataset.index);
    const command = el.dataset.sessionCommand;
    if (command === 'use') { useSessionAction(model, state.cards[i]); render(); return; }
    if (command === 'spend') { useSessionAction(model, {type:key}); render(); return; }
    if (command === 'next' || command === 'end') { advanceTurn(model, command === 'next'); render(); return; }
    if (command === 'combat-end') { endCombat(model); render(); return; }
    if (command === 'remove') { removeSessionCard(model, i); render(); return; }
    if (command === 'up' || command === 'down') {
      const card = state.cards[i], parent = choiceParent(state, card);
      const indices = state.cards.map((c,n) => c.type === card.type && choiceParent(state,c) === parent ? n : -1).filter(n => n >= 0);
      const j = indices[indices.indexOf(i) + (command === 'up' ? -1 : 1)];
      if (j !== undefined) moveSessionCard(model, i, {type:card.type, groupId:parent?.id || '', target:j, after:command === 'down'});
      render(); return;
    }
    // The side panel's two lists. Pressing the open one closes the panel where it is a bar.
    if (command === 'side') { state.folded.side = state.folded.side === key ? '' : key; update(state); return; }
    if (command === 'edit') { state.folded[`editor:${i}`] = state.folded[`editor:${i}`] === false; update(state); return; }
    if (command === 'group-add') { addChoice(null, i); return; }
    // Giving an action back is play, one step on the Undo button; the rest
    // of these are edits to the board.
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
      const card = effectiveAction(model,state.cards[i]);
      state.cards[i] = { ...card, source: '', note: [...new Set([source?.note,card.note].filter(Boolean))].join('\n') };
    }
    update(state);
  }));
  root.querySelectorAll('[data-session-field]').forEach(el => el.addEventListener('change', () => {
    const typeChange = el.dataset.sessionField.match(/^cards\.(\d+)\.type$/);
    if (typeChange) { moveSessionCard(model, Number(typeChange[1]), {type:el.value}); render(); return; }
    const featureField = el.dataset.sessionField.match(/^cards\.(\d+)\.([a-zA-Z]+)$/);
    const feature = featureField && linkedFeature(model,sessionState(model).cards[Number(featureField[1])]);
    if (feature && featureField[2]!=='width') {
      model.set(`progression.actionFeatures.${actionFeatures(model).indexOf(feature)}.${featureField[2]}`,el.value);render();return;
    }
    model.set(`session.${el.dataset.sessionField}`, el.type === 'number' ? Math.max(0, Number(el.value) || 0) : el.value);
    render();
  }));
  root.querySelectorAll('[data-session-choice]').forEach(el => el.addEventListener('click', () => {
    const state = editableSession(model);
    const index = Number(el.dataset.choiceIndex);
    state.cards[Number(el.dataset.sessionChoice)].selectedId = state.cards[index].id;
    state.folded[`card:${index}`] = false;
    update(state);
    root.querySelector(`[data-session-choice="${el.dataset.sessionChoice}"][data-choice-index="${index}"]`)?.focus({preventScroll:true});
  }));
  root.querySelectorAll('[data-session-membership]').forEach(el => el.addEventListener('change', () => {
    const i = Number(el.dataset.sessionMembership);
    moveSessionCard(model, i, {type:sessionState(model).cards[i].type, groupId:el.value}); render();
  }));
  root.querySelectorAll('[data-session-shortcut]').forEach(el => el.addEventListener('change', () => {
    if (el.value === '!blank') { addBlank(el.dataset.sessionShortcut); return; }
    if (el.value === '!choice') { addChoice(el.dataset.sessionShortcut); return; }
    const source = sessionShortcuts(model).find(s => s.key === el.value);
    if (!source) return;
    const state = sessionState(model);
    state.cards = [...state.cards, { title: source.title, source: source.key, type: el.dataset.sessionShortcut, cost: '1' }];
    update(state);
  }));
  root.querySelectorAll('[data-session-fold]').forEach(el => el.addEventListener('toggle', () => {
    if (!el.isConnected) return;
    const key = el.dataset.sessionFold, state = sessionState(model);
    const defaultClosed = key === 'settings' || key.startsWith('card:') || key.startsWith('sec:');
    const wasOpen = defaultClosed ? state.folded[key] === false : !state.folded[key];
    if (wasOpen === el.open) return;
    state.folded[key] = !el.open;
    model.set('session', state);
  }));
}
