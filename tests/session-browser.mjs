import '../app/js/sheet-element.js';
import { blankDocument } from '../app/js/convert.js';
import { forget } from '../app/js/history.js';
const run = document.querySelector('#run');
const status = document.querySelector('#status');
const assert = (v, message) => { if (!v) throw new Error(message); };
const pause = () => new Promise(resolve => setTimeout(resolve, 30));
run.onclick = async () => {
  run.disabled = true;
  const doc = blankDocument({ name: 'Session browser checks', level: 5 });
  doc.id = `session-test-${Date.now()}`;
  doc.uiPrefs = { viewMode: 'session' };
  doc.equipment.weapons = [{ name: 'Training sword', attackType: 'Melee', dice: '1d6' }];
  doc.session = { cards: [{ id: 'strike', title: 'Strike', type: 'standard', cost: '1' }] };
  const sheet = document.createElement('character-sheet');
  document.querySelector('#mount').replaceChildren(sheet);
  sheet.character = doc;
  await sheet.whenReady();
  const find = selector => sheet.shadowRoot.querySelector(selector);
  const click = async selector => { assert(find(selector), `Missing ${selector}`); find(selector).click(); await pause(); };
  const change = async (selector, value) => { assert(find(selector), `Missing ${selector}`); find(selector).value = value; find(selector).dispatchEvent(new Event('change')); await pause(); };
  const test = async (name, body) => {
    await body();
    const li = document.createElement('li'); li.textContent = `PASS: ${name}`; document.querySelector('#results').append(li);
  };
  try {
    await test('Opening the session view does not dirty the character', async () => {
      await pause();
      assert(sheet.changeCount === 0, 'Initial detail toggles created edits');
      assert(!find('[data-session-shortcut]'), 'Session board should not show the every-feat picker');
    });
    await test('Use spends an action and disables the option', async () => {
      await click('[data-session-command="use"]');
      assert(sheet.model.data.session.spent.standard === 1, 'Standard not spent');
      assert(find('[data-session-command="use"]').disabled, 'Spent action still usable');
    });
    await test('Next turn restores the action', async () => {
      await click('[data-session-command="next"]');
      assert(!find('[data-session-command="use"]').disabled, 'Use not restored');
    });
    await test('Unlimited AoOs allow repeated spends without running out', async () => {
      find('[data-session-fold="settings"]').open = true; await pause();
      const chk = find('[data-session-field="unlimited.aoo"]');
      assert(chk, 'Unlimited AoO checkbox missing');
      chk.checked = true; chk.dispatchEvent(new Event('change')); await pause();
      for (let k = 0; k < 4; k++) await click('[data-session-command="spend"][data-kind="aoo"]');
      assert(sheet.model.data.session.spent.aoo === 4, 'Unlimited AoO spends not counted');
      assert(!find('[data-session-command="spend"][data-kind="aoo"]').disabled, 'Unlimited AoO disabled');
      assert(find('.session-pool[data-type="aoo"]').textContent.includes('∞'), 'Unlimited AoO infinity missing');
      find('[data-session-fold="settings"]').open = false; await pause();
    });
    await test('Edit actions opens the master-detail Actions builder', async () => {
      await click('[data-session-command="manage"]');
      assert(find('.act2-workspace'), 'Actions builder did not open');
      await change('[data-act2-preset-add]', 'blast');
      await change('[data-session-field="cards.1.title"]', 'Advance');
      await change('[data-session-field="cards.1.type"]', 'move');
      assert(sheet.model.data.session.cards[1].title === 'Advance', 'Edit lost');
      assert(sheet.model.data.session.cards[1].type === 'move', 'Type change lost');
    });
    await test('Actions builder configures blocks, modifiers, and live Roll20 copy', async () => {
      await change('[data-act2-bfield="1|0|base"]', 'custom');
      await change('[data-act2-bfield="1|0|attackFormula"]', '12');
      await change('[data-act2-bfield="1|0|damageFormula"]', '2d6 + 3');
      await change('[data-act2-bfield="1|0|damageType"]', 'fire');
      await change('[data-act2-bfield="1|0|critRange"]', '19');
      await change('[data-act2-bfield="1|0|critMult"]', 'x2');
      await change('[data-act2-mod-preset="1"]', 'pointBlank');
      assert(find('.act2-preview-card .act2-pill'), 'Modifier pill missing in live preview');
      assert(find('.act2-r20-code').textContent.includes('2d6+3'), 'Live Roll20 preview missing damage');
      await click('.act2-preview-card [data-roll="session|1:damage"]');
      for (let i = 0; i < 100 && !find('.rolltext'); i++) await pause();
      assert(find('.rolltext')?.value.includes('2d6+3'), 'Copied damage not shown');
      assert(!find('.rolltext').value.includes('1d20'), 'Damage-only button included an attack');
      // Add a linked weapon action under AoO
      await change('[data-act2-preset-add]', 'weapon');
      await change('[data-session-field="cards.2.type"]', 'aoo');
      const linked = sheet.model.data.session.cards[2];
      assert(linked.type === 'aoo' && linked.source === 'attack:Training sword', 'Weapon preset not linked');
    });
    await test('On board toggle hides an action from the session board while keeping it on Actions', async () => {
      await change('[data-act2-preset-add]', 'blank');
      await change('[data-session-field="cards.3.title"]', 'Hidden helper');
      const vis = find('.act2-detail [data-action-visible="3"]');
      vis.checked = false; vis.dispatchEvent(new Event('change')); await pause();
      await click('[data-session-command="back-to-board"]');
      assert(find('.session-board'), 'Did not return to session board');
      assert(!find('.session-board').textContent.includes('Hidden helper'), 'Hidden action appeared on session board');
      assert(find('.session-board').textContent.includes('Advance'), 'Visible action missing on session board');
      assert(find('.session-board .act2-pill'), 'Modifier pill missing on session board');
    });
    await test('Toggling a modifier pill on the session board updates values live without spending', async () => {
      const before = JSON.stringify(sheet.model.data.session.spent);
      await click('.session-board .act2-pill');
      assert(find('.session-board .act2-pill').getAttribute('aria-pressed') === 'true', 'Modifier pill did not toggle on');
      assert(find('.session-board').textContent.includes('+13'), 'Toggled attack bonus not updated');
      assert(JSON.stringify(sheet.model.data.session.spent) === before, 'Toggling modifier spent an action');
    });
    await test('Collapsed groups remain collapsed after another action and End turn blocks standard actions', async () => {
      find('[data-session-fold="move"]').open = false; await pause();
      await click('[data-session-command="spend"][data-kind="aoo"]');
      assert(!find('[data-session-fold="move"]').open, 'Fold lost');
      await click('[data-session-command="end"]');
      assert(find('[data-session-command="use"]').disabled, 'Off-turn standard permitted');
    });
    const indexOf = title => sheet.model.data.session.cards.findIndex(c => c.title === title);
    const drag = async (index, selector) => {
      const handle = find(`[data-session-drag="${index}"]`), target = find(selector);
      assert(handle && target, 'Drag source or destination missing');
      const from = handle.getBoundingClientRect();
      const down = { bubbles: true, cancelable: true, pointerId: 1, button: 0, clientX: from.left + 1, clientY: from.top + 1 };
      handle.dispatchEvent(new PointerEvent('pointerdown', down));
      handle.dispatchEvent(new PointerEvent('pointermove', { ...down, clientX: down.clientX + 20 }));
      target.scrollIntoView({ block: 'center' });
      const rect = target.getBoundingClientRect();
      const at = { ...down, clientX: rect.left + rect.width / 2, clientY: rect.top + 2 };
      handle.dispatchEvent(new PointerEvent('pointermove', at));
      handle.dispatchEvent(new PointerEvent('pointerup', at));
      await pause();
    };
    await test('Drag cards between action types and into a choice group', async () => {
      await click('[data-session-command="manage"]');
      await click('[data-session-command="add-choice"][data-kind="standard"]');
      await click('[data-session-command="back-to-board"]');
      await drag(indexOf('Strike'), `[data-session-group-drop="${indexOf('New choice group')}"]`);
      await drag(indexOf('Training sword'), 'summary[data-session-type-drop="standard"]');
      assert(sheet.model.data.session.cards[indexOf('Training sword')].type === 'standard', 'Action type not changed');
      await drag(indexOf('Training sword'), `[data-session-group-drop="${indexOf('New choice group')}"]`);
      const group = find('.session-choice');
      assert(group.querySelectorAll('.session-option').length === 1, 'Group renders all choices');
      assert(group.querySelectorAll('[data-session-choice]').length === 2, 'Choice buttons missing');
    });
    await test('Choosing an alternative changes the displayed card without spending', async () => {
      const before = JSON.stringify(sheet.model.data.session.spent);
      await click(`[data-session-choice][data-choice-index="${indexOf('Training sword')}"]`);
      assert(find('.session-choice .session-option').textContent.includes('Training sword'), 'Selected card not displayed');
      assert(find(`[data-session-choice][data-choice-index="${indexOf('Training sword')}"]`).getAttribute('aria-pressed') === 'true', 'Selection not highlighted');
      assert(find(`[data-session-fold="card:${indexOf('Training sword')}"]`).open, 'Choice details not opened');
      assert(JSON.stringify(sheet.model.data.session.spent) === before, 'Choosing spent an action');
    });
    await test('Choice buttons collapse independently and stay collapsed after edits', async () => {
      find('.session-choice-picker').open = false; await pause();
      await click('[data-session-command="restore"][data-kind="aoo"]');
      assert(!find('.session-choice-picker').open, 'Choices reopened after edit');
      assert(find('.session-choice .session-option').textContent.includes('Training sword'), 'Selected action disappeared');
      const button = find('[data-session-choice]');
      assert(!button.checkVisibility(), 'Choice button still visible');
    });
    await test('Groups drag as a unit, and Edit jumps to Actions tab to ungroup', async () => {
      await drag(indexOf('New choice group'), 'summary[data-session-type-drop="full"]');
      assert(!find('.session-choice-picker').open, 'Dragging lost collapsed choice state');
      assert(sheet.model.data.session.cards[indexOf('Strike')].type === 'full', 'Child action type not moved');
      assert(sheet.model.data.session.cards[indexOf('Training sword')].type === 'full', 'Second child not moved');
      await click(`[data-session-command="edit-on-tab"][data-index="${indexOf('New choice group')}"]`);
      assert(find('.act2-workspace'), 'Edit on board did not jump to Actions tab');
      await click(`[data-session-command="remove"][data-index="${indexOf('New choice group')}"]`);
      assert(indexOf('Strike') >= 0 && indexOf('Training sword') >= 0, 'Ungroup deleted children');
      assert(!sheet.model.data.session.cards[indexOf('Strike')].groupId, 'Child still grouped');
    });
    status.textContent = 'All session browser checks passed';
  } catch (error) { status.textContent = `FAIL: ${error.message}`; }
  finally { await forget(doc.id); run.disabled = false; }
};
