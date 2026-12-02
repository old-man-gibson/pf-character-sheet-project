/**
 * ui/minion-paste.js -- the dialog a minion is pasted into.
 *
 * The Minions tab's Paste stat block button opens it. The text is read by
 * the monster reader (monster/import.js), loaded when the dialog first
 * opens, and the parsed block is handed to `add`, which makes the minion
 * (model/subsystems/minion-block.js). A <dialog> in the sheet's own root,
 * like the roll questions, so the sheet's styles reach it.
 */

const HTML = `<form method="dialog">
    <h2>Paste stat block</h2>
    <p class="hint">Paste a creature’s stat block, starting at its name and CR line.</p>
    <textarea name="block" spellcheck="false" aria-label="Stat block"></textarea>
    <p class="hint pastepreview" role="status"></p>
    <menu>
      <button type="button" value="cancel" data-cancel>Cancel</button>
      <button type="submit" class="primary">Add minion</button>
    </menu>
  </form>`;

/**
 * Open the dialog in `root`. `add(block)` is called with the parsed block
 * when the text reads as a stat block. Returns the dialog.
 */
export function openMinionPaste(root, add) {
  root.querySelector('dialog.minionpaste')?.remove();
  const dlg = root.ownerDocument.createElement('dialog');
  dlg.className = 'rollask minionpaste';
  dlg.innerHTML = HTML;
  const back = root.activeElement;
  root.append(dlg);
  const box = dlg.querySelector('textarea');
  const preview = dlg.querySelector('.pastepreview');
  const reader = import('../monster/import.js');
  const say = (text, bad) => {
    preview.textContent = text;
    preview.classList.toggle('err', !!bad);
  };

  box.addEventListener('input', async () => {
    if (!box.value.trim()) { say('', false); return; }
    const { parseStatBlock, blockPreview } = await reader;
    const read = blockPreview(parseStatBlock(box.value));
    say(read.text, !read.ok);
  });
  dlg.querySelector('form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const { parseStatBlock, describeBlock, NOT_A_BLOCK } = await reader;
    const block = parseStatBlock(box.value);
    if (!describeBlock(block)) { say(NOT_A_BLOCK, true); return; }
    dlg.close();
    add(block);
  });
  dlg.querySelector('[data-cancel]').addEventListener('click', () => dlg.close());
  dlg.addEventListener('close', () => {
    dlg.remove();
    if (back?.isConnected) back.focus();
  });
  dlg.showModal();
  box.focus();
  return dlg;
}
