import { esc } from './html.js';
import { renderedProse } from './prose.js';
import { itemExpr, itemSelect, removeControl } from './rows.js';
import { asOneUndo } from '../model/undo.js';
import { BUFF_LASTS, BUFF_UNITS, blankBuff, buffNamed } from '../model/trackers.js';
import { ACTION_TYPES, sessionState } from '../model/session.js';
import { editableSession } from '../model/session-layout.js';
import { actionFeatures } from '../model/action-features.js';
import { STEP_KINDS, stepKindLabel, stepsOf, blankStep, chainTargets, followupChoices, previewChainUse, executeChainAction, dismissFollowup } from '../model/session-chains.js';
import { sessionRolls } from '../model/session-rolls.js';

const BUFF_SWITCH = [['', 'Turn on'], ['off', 'Turn off']];
const NEW_BUFF = 'buff:+';
const ATTACK_CHOICES = [['', 'As the card has them'], ['one', 'One attack'], ['full', 'Full attack (iteratives)'], ['top', 'Highest bonus only']];

/**
 * A card's or class feature's routine as an outline: each step a row, the
 * steps that follow it indented under it. `ref` is how the bindings find the
 * owner again (`card:3`, `feature:0`). On the session board the routine is
 * one of the card editor's sections: `fold` is its key there and `open`
 * whether the player has it open.
 */
export function routineEditor(model, owner, ref, { fold = '', open = true } = {}) {
  const steps = stepsOf(owner), targets = chainTargets(model);
  const ids = new Set(steps.map(s => s.id));
  const groups = [...new Set(targets.map(t => t.group))];
  const select = (step, field, options, label, attrs = '') => `<select ${attrs} aria-label="${label}" data-step-owner="${ref}" data-step-id="${esc(step.id)}" data-step-field="${field}">${options}</select>`;
  const input = (step, field, label, placeholder = '', cls = '') => `<label>${label} <input ${cls ? `class="${cls}" ` : ''}data-step-owner="${ref}" data-step-id="${esc(step.id)}" data-step-field="${field}" value="${esc(String(step[field] ?? ''))}" ${placeholder ? `placeholder="${esc(placeholder)}"` : ''}></label>`;
  const check = (step, field, label) => `<label><input type="checkbox" data-step-owner="${ref}" data-step-id="${esc(step.id)}" data-step-field="${field}" ${step[field] ? 'checked' : ''}> ${label}</label>`;
  const options = (list, value) => list.map(([k, l]) => `<option value="${esc(k)}" ${k === (value || '') ? 'selected' : ''}>${esc(l)}</option>`).join('');
  const targetOptions = step => `<option value="" disabled ${step.target ? '' : 'selected'}>Choose a card, feature, attack or buff</option>${step.target && !targets.some(t => t.key === step.target) ? `<option selected value="${esc(step.target)}">Missing target</option>` : ''}
    ${groups.map(g => `<optgroup label="${esc(g)}">${targets.filter(t => t.group === g).map(t => `<option value="${esc(t.key)}" ${t.key === step.target ? 'selected' : ''}>${esc(t.title)}</option>`).join('')}</optgroup>`).join('')}`;
  // A buff's own length, where the step turns it on: the card that casts the
  // spell is where its duration is looked for. These are the buff's fields.
  const buffFields = step => {
    const b = buffNamed(model, String(step.target).slice('buff:'.length)), i = (model.data.buffs || []).indexOf(b);
    if (!b || step.buffOff) return '';
    const timed = b.lasts === 'time' || b.lasts === 'after';
    return `<div class="session-step-buff"><label>Lasts ${itemSelect('buffs', i, 'lasts', b.lasts || '', BUFF_LASTS.filter(([k]) => k), BUFF_LASTS[0][1])}</label>
      ${timed ? `<label>Duration ${itemExpr('buffs', i, 'duration', b, { width: '100%', placeholder: 'e.g. level' })}</label>
      <label>Unit ${itemSelect('buffs', i, 'unit', b.unit || 'rounds', BUFF_UNITS.map(([k, label]) => [k, label]), null)}</label>` : ''}</div>`;
  };
  const row = step => {
    const branch = step.when !== 'then';
    // A buff has no rolls: its step says which way it is switched.
    const buff = String(step.target || '').startsWith('buff:');
    const children = steps.filter(s => s.after === step.id);
    return `<li class="session-step" data-when="${esc(step.when)}">
      <div class="session-step-head">${select(step, 'when', options(STEP_KINDS, step.when), 'When')}${select(step, 'target', targetOptions(step), 'What this step uses', 'data-search')}
        ${buff ? select(step, 'buffOff', options(BUFF_SWITCH, step.buffOff ? 'off' : ''), 'What this step does to the buff') : ''}
        <button class="session-step-add" data-step-add="${ref}" data-step-after="${esc(step.id)}" title="Add a step that follows this one">+ Follow-up</button>
        ${removeControl(`data-step-remove="${esc(step.id)}" data-step-owner="${ref}"`, { what: 'step', tiny: true })}</div>
      ${buff ? buffFields(step) : ''}
      <details class="session-step-more"><summary>${buff ? (branch ? 'Cost and reminder' : 'Reminder') : `Rolls${branch ? ' and cost' : ''}`}</summary>
        <div class="session-settings-grid">
          ${buff ? '' : `<label>Attacks ${select(step, 'attacks', options(ATTACK_CHOICES, step.attacks), 'Attacks')}</label>
          ${input(step, 'attackModifier', 'Attack modifier', 'e.g. -5', 'fbox')}${input(step, 'extraAttacks', 'Extra attacks', 'e.g. 1', 'fbox')}${input(step, 'extraDamage', 'Extra damage on each hit', 'e.g. 1d6', 'fbox')}`}
          ${branch ? `<label>Action cost ${select(step, 'action', `<option value="">Normal action cost</option>${options(ACTION_TYPES, step.action)}`, 'Action cost')}</label>` : ''}
          ${input(step, 'note', 'Granted by / reminder')}
        </div>
        ${branch ? `${check(step, 'waiveResource', 'Waive resource cost too')}${check(step, 'required', 'Required follow-up')}` : ''}
      </details>
      ${children.length ? `<ol>${children.map(row).join('')}</ol>` : ''}</li>`;
  };
  // A step whose parent is gone still shows, at the top, so it can be fixed.
  const roots = steps.filter(s => !s.after || !ids.has(s.after));
  // One pick adds a whole step: what it uses, run with the card.
  const picker = `<select data-step-pick="${ref}" data-step-title="${esc(owner.title || '')}" data-search aria-label="Add a step"><option value="" disabled selected>+ Add a step…</option>
    ${groups.filter(g => g !== 'Buffs').map(g => `<optgroup label="${esc(g)}">${targets.filter(t => t.group === g).map(t => `<option value="${esc(t.key)}">${esc(t.title)}</option>`).join('')}</optgroup>`).join('')}
    <optgroup label="Buffs">${targets.filter(t => t.group === 'Buffs').map(t => `<option value="${esc(t.key)}">${esc(t.title)}</option>`).join('')}<option value="${NEW_BUFF}">New buff</option></optgroup></select>`;
  return `<details class="session-links${fold ? ' session-sec' : ''}" ${fold ? `data-session-fold="${fold}"` : ''} ${open ? 'open' : ''}><summary>Routine <small>${steps.length ? `${steps.length} step${steps.length === 1 ? '' : 's'}` : 'None'}</small></summary>
    <p class="hint">A step uses another card, attack or buff when this one is used. Then steps run on the same Use. The other kinds are offered afterwards.</p>
    ${roots.length ? `<ol class="session-routine">${roots.map(row).join('')}</ol>` : ''}
    ${picker}</details>`;
}

export function pendingChains(model) {
  const pending = sessionState(model).pendingFollowups || [];
  if (!pending.length) return '';
  return `<section class="session-chain-pending" aria-label="Pending ability chain"><h3>Continue your ability chain</h3>
    ${pending.map(p=>`<div class="session-chain-step"><strong>${p.when ? `${esc(stepKindLabel(p.when))} · after` : 'After'} ${esc(p.from)}</strong> · ${p.required?'Required':'Optional'}
      <p>${esc(p.note)} ${p.action ? `${esc(ACTION_TYPES.find(([k])=>k===p.action)?.[1] || p.action)} action`:'Normal action cost'} · ${p.waiveResource?'resource cost waived':'normal resource cost'}</p>
      ${followupChoices(model,p).map(c=>{
        const plan = previewChainUse(model,c,p.id), values = sessionRolls(model,c);
        return `<div class="session-chain-option"><button data-chain-use="${esc(p.id)}" data-chain-card="${esc(c.id)}" ${plan.error?'disabled':''}>Use ${esc(c.title || 'option')}</button>
          <span>${esc([values.attack && `Attack ${values.attack}`,values.damage && `Damage ${values.damage}`,values.range].filter(Boolean).join(' · '))}</span>
          ${plan.error?`<p class="hint">${esc(plan.error)}</p>`:''}
          <details><summary>Details</summary>${renderedProse(model,c.note || '')}</details></div>`;
      }).join('') || '<p class="hint">The linked target is missing or the group is empty. Restore it, undo the activation, or cancel the remaining chain.</p>'}
      ${!p.required?`<button data-chain-skip="${esc(p.id)}">Skip</button>`:''}</div>`).join('')}
    <button data-chain-cancel>Cancel remaining chain</button><p class="hint">Cancel keeps costs already paid. Undo reverses the last activation. Resolve or cancel this chain before another action or turn.</p></section>`;
}

export function bindChains(root,model,render) {
  const edit = (ref,fn)=>{
    const [kind,n] = ref.split(':'), index = Number(n);
    if (kind==='feature') {
      const rows = structuredClone(actionFeatures(model));
      fn(rows[index]); model.set('progression.actionFeatures',rows);
    } else { const state = editableSession(model); fn(state.cards[index]); model.set('session',state); }
  };
  root.querySelectorAll('[data-step-add]').forEach(el=>el.addEventListener('click',()=>{
    model.markUndo('Added routine step');
    model.set('session',editableSession(model));
    // A step under another is most often a branch of it; a step at the top runs with the card.
    const after = el.dataset.stepAfter || '';
    edit(el.dataset.stepAdd,owner=>{(owner.steps ||= []).push(blankStep(after, after ? 'hit' : 'then'));}); render();
  }));
  // A new buff takes the card's name, or the next free "name 2".
  const newBuff = title => {
    const base = String(title || '').trim() || 'New buff', taken = new Set((model.data.buffs || []).map(b => String(b?.name || '').trim()));
    let name = base;
    for (let n = 2; taken.has(name); n++) name = `${base} ${n}`;
    model.listAdd('buffs', blankBuff({ name, on: false }));
    return name;
  };
  root.querySelectorAll('[data-step-pick]').forEach(el=>el.addEventListener('change',()=>{
    if (!el.value) return;
    asOneUndo(model, 'Added routine step', () => {
      model.set('session',editableSession(model));
      const target = el.value === NEW_BUFF ? `buff:${newBuff(el.dataset.stepTitle)}` : el.value;
      edit(el.dataset.stepPick,owner=>{(owner.steps ||= []).push({...blankStep('', 'then'), target});});
    });
    render();
  }));
  root.querySelectorAll('[data-step-remove]').forEach(el=>el.addEventListener('click',()=>{
    model.markUndo('Removed routine step');
    // The steps under it move up to its place rather than go with it.
    edit(el.dataset.stepOwner,owner=>{
      const gone = owner.steps.find(s=>s.id===el.dataset.stepRemove);
      owner.steps = owner.steps.filter(s=>s!==gone).map(s=>s.after===gone?.id?{...s,after:gone.after || ''}:s);
    }); render();
  }));
  root.querySelectorAll('[data-step-field]').forEach(el=>el.addEventListener('change',()=>{
    edit(el.dataset.stepOwner,owner=>{
      const step = stepsOf(owner).find(s=>s.id===el.dataset.stepId);
      if (step) step[el.dataset.stepField] = el.type==='checkbox'?el.checked:el.dataset.stepField==='buffOff'?el.value==='off':el.value;
    });
    // The kind and the target decide which fields a step shows, and the card's line names the step.
    if (['when','target','buffOff'].includes(el.dataset.stepField)) render();
  }));
  root.querySelectorAll('[data-chain-use]').forEach(el=>el.addEventListener('click',()=>{
    const pending = sessionState(model).pendingFollowups.find(p=>p.id===el.dataset.chainUse);
    const card = pending && followupChoices(model,pending).find(c=>c.id===el.dataset.chainCard);
    if (card) executeChainAction(model,card,pending.id); render();
  }));
  root.querySelectorAll('[data-chain-skip]').forEach(el=>el.addEventListener('click',()=>{dismissFollowup(model,el.dataset.chainSkip);render();}));
  root.querySelectorAll('[data-chain-cancel]').forEach(el=>el.addEventListener('click',()=>{model.play('Canceled chain',()=>model.set('session.pendingFollowups',[]));render();}));
}
