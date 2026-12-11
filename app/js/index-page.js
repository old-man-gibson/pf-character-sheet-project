/**
 * index-page.js -- the character picker host page (app/index.html).
 *
 * Moved out of an inline <script> so app/index.html can enforce a
 * Content-Security-Policy with `script-src 'self'`.
 */
import './sheet-element.js';
import { inspectDocument } from './model.js';
import { countChanges, historyFor, forget } from './history.js';
import { documentStore } from './doc-store.js';
import {
  LAST_KEY, editsKey, readLibrary as readStoredLibrary, writeLibrary as writeStoredLibrary,
  readTrash as readStoredTrash, writeTrash as writeStoredTrash,
} from './roster.js';
import { mountServerSaves } from './server-saves.js';
import { playerNameOf, whoAmI } from './account.js';
import { zip, safeName } from './zip.js';
import { downloadFile } from './download.js';
import { runtime as extensions } from './extension-runtime.js';
import { mountExtensionManager, looksLikeExtension, looksLikeLibrary } from './extension-manager.js';
import { mountMonsterTool } from './monster/picker.js';
import { normalizeHex, readableOn } from './tracker-style.js';
import { esc } from './html-escape.js';
import { gmToolsList } from './gm-tools.js';
import { CAMPAIGN_DEFAULTS, campaignRules, changedRuleTitles, sameCampaign } from './model/campaign.js';
import { readShared, writeShared } from './shared-rules.js';
import { linkRules } from './campaign-link.js';
import { legalHtml, showDonate } from './site-notice.js';

const sheet = document.getElementById('sheet');
const picker = document.getElementById('picker');
const adminToggle = document.getElementById('adminToggle');
const banner = document.getElementById('banner');
const importFile = document.getElementById('importFile');
const newDialog = document.getElementById('newDialog');
const newForm = document.getElementById('newForm');
const importDialog = document.getElementById('importDialog');
const welcome = document.getElementById('welcome');
document.getElementById('newCancel').addEventListener('click', () => newDialog.close());

const newFirst = document.getElementById('newFirst');
const newBelow = document.getElementById('newBelow');
const GUIDE_PREF = 'character-sheet:new-guide';
const standardLowest = () => {
  const shared = readShared();
  return shared?.on ? campaignRules({ campaign: shared.rules }).minLevel : CAMPAIGN_DEFAULTS.minLevel;
};
const dialogLowest = () => (newFirst.hidden ? standardLowest()
  : Math.max(1, Math.floor(Number(newForm.elements.lowest.value)) || 1));
function noteBelow() {
  const lowest = dialogLowest();
  const level = Math.floor(Number(newForm.elements.level.value));
  const below = Number.isFinite(level) && level >= 1 && level < lowest;
  newBelow.hidden = !below;
  newBelow.textContent = below ? `This is below the campaign's lowest level of ${lowest}. `
    + 'You can change it in Campaign rules on the ⚙ tab.' : '';
}
function openNewDialog() {
  const first = library.length === 0;
  newFirst.hidden = !first;
  newFirst.disabled = !first;
  const lowest = String(standardLowest());
  newForm.elements.lowest.value = lowest;
  newForm.elements.lowest.dataset.was = lowest;
  newForm.elements.level.value = lowest;
  let guide = true;
  try { guide = localStorage.getItem(GUIDE_PREF) !== '0'; } catch { /* no storage: ticked */ }
  newForm.elements.guide.checked = guide;
  noteBelow();
  newDialog.showModal();
  whoAmI().then((me) => {
    const box = newForm.elements.player;
    if (newDialog.open && !box.value) box.value = playerNameOf(me);
  });
}
newForm.elements.level.addEventListener('input', noteBelow);
newForm.elements.lowest.addEventListener('input', () => {
  const el = newForm.elements.lowest;
  if (newForm.elements.level.value === el.dataset.was) newForm.elements.level.value = el.value;
  el.dataset.was = el.value;
  noteBelow();
});
function setCampaignLowest(value) {
  const lowest = Math.max(1, Math.floor(Number(value)) || CAMPAIGN_DEFAULTS.minLevel);
  const rules = { ...(readShared()?.rules || {}) };
  if (lowest === CAMPAIGN_DEFAULTS.minLevel) delete rules.minLevel;
  else rules.minLevel = lowest;
  if (lowest > campaignRules({ campaign: rules }).maxLevel) rules.maxLevel = lowest;
  writeShared({ on: true, rules });
}
document.getElementById('importCancel').addEventListener('click', () => importDialog.close(''));
document.getElementById('importForm').addEventListener('submit', (e) => {
  e.preventDefault();
  importDialog.close('go');
});
const removeDialog = document.getElementById('removeDialog');

// Help: on the button, and on a browser's first visit, once.
const helpDialog = document.getElementById('helpDialog');
const HELP_SEEN = 'character-sheet:help-seen';
document.getElementById('legalText').innerHTML = legalHtml();
showDonate(document.getElementById('helpDonate'));
showDonate(document.getElementById('donateBtn'));
document.getElementById('helpBtn').addEventListener('click', () => helpDialog.showModal());
document.getElementById('helpClose').addEventListener('click', () => helpDialog.close());
helpDialog.addEventListener('close', () => {
  try { localStorage.setItem(HELP_SEEN, '1'); } catch { /* not fatal */ }
});
try {
  if (!localStorage.getItem(HELP_SEEN)) helpDialog.showModal();
} catch { /* no storage: no first-visit popup either */ }

// GM tools menu.
const gmTools = document.getElementById('gmTools');
const gmToolsBtn = document.getElementById('gmToolsBtn');
const gmToolsDrop = document.getElementById('gmToolsList');
let gmToolsLoaded = null;
const loadGmTools = () => (gmToolsLoaded ??= gmToolsList().then((tools) => {
  gmToolsDrop.innerHTML = tools.length
    ? tools.map((t) => `<a href="../gm-module/${esc(encodeURI(t.href))}" target="_blank" rel="noopener">${esc(t.name)}<small>${esc(t.description)}</small></a>`).join('')
    : '<p class="hint">No GM tools are available.</p>';
}));
const setGmToolsOpen = (open) => {
  gmTools.classList.toggle('open', open);
  gmToolsBtn.setAttribute('aria-expanded', String(open));
  if (open) {
    if (!gmToolsLoaded) gmToolsDrop.innerHTML = '<p class="hint">Loading…</p>';
    loadGmTools();
  }
};
gmToolsBtn.addEventListener('click', () => setGmToolsOpen(!gmTools.classList.contains('open')));
gmTools.addEventListener('click', (e) => { if (e.target.closest('a')) setGmToolsOpen(false); });
document.addEventListener('click', (e) => { if (!e.target.closest('#gmTools')) setGmToolsOpen(false); });
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && gmTools.classList.contains('open')) {
    setGmToolsOpen(false);
    gmToolsBtn.focus();
  }
});

const removeForm = document.getElementById('removeForm');
document.getElementById('removeCancel').addEventListener('click', () => removeDialog.close());
document.getElementById('welcomeNew').addEventListener('click', () => openNewDialog());
document.getElementById('welcomeImport').addEventListener('click', () => importFile.click());

/*
 * Two kinds of character can sit in the picker: bundled files under
 * data/characters/ and local characters stored in this browser (doc-store.js).
 */
const docs = documentStore();
let serverSaves = null;

/** `action` is an optional { label, run } -- the Undo after a removal -- or a list of them. */
function say(kind, text, action = null) {
  const actions = [action].flat().filter(Boolean);
  banner.innerHTML = `<div class="banner ${kind}"><span></span>${'<button class="act"></button>'.repeat(actions.length)}<button>Dismiss</button></div>`;
  banner.querySelector('span').textContent = text;
  banner.querySelectorAll('button.act').forEach((act, i) => {
    act.textContent = actions[i].label;
    act.addEventListener('click', () => { banner.innerHTML = ''; actions[i].run(); });
  });
  banner.querySelector('button:last-child').addEventListener('click', () => { banner.innerHTML = ''; });
}

let bundled = [];
try {
  const index = await (await fetch('../data/characters/index.json')).json();
  bundled = (index.characters || []).map((c) => ({ ...c, local: false }));
} catch { /* no roster file at all reads the same as an empty one */ }

// Move legacy localStorage documents into IndexedDB before reading the list.
await docs.moveIn();

function writeLibrary(list, { quiet = false } = {}) {
  try {
    writeStoredLibrary(localStorage, list);
    return true;
  } catch (err) {
    if (!quiet) {
      say('err', `Could not save the character list: ${err.name === 'QuotaExceededError'
        ? 'this browser is out of space. Remove a character and try again.'
        : err.message}`);
    }
    return false;
  }
}

const loaded = await readStoredLibrary(localStorage, inspectDocument, docs);
let library = loaded.list;
if (loaded.rebuilt) {
  writeLibrary(library, { quiet: true });
  say('info', 'The character list could not be read and was rebuilt from stored characters.');
}
const all = () => [...bundled, ...library];

const TRASH_TTL = 24 * 60 * 60 * 1000;
const readTrash = () => readStoredTrash(localStorage);
const writeTrash = (list) => writeStoredTrash(localStorage, list);

/** Erase for real: the document, the edits and every history record. */
async function erase(id) {
  const removed = await docs.remove(id);
  if (!removed) return false;
  serverSaves?.forget(id);
  await forget(id, { storageKey: editsKey(id) });
  return true;
}

/** Empty the trash of what is older than `age`; everything, with 0. */
async function emptyTrash(age = TRASH_TTL) {
  const now = Date.now();
  const listed = new Set(library.map((c) => c.id));
  const keep = [];
  for (const c of readTrash()) {
    // Never erase an id that is currently back in the character list.
    if (listed.has(c.id)) continue;
    if (now - (c.removedAt || 0) >= age) {
      if (!(await erase(c.id))) keep.push(c);
    } else {
      keep.push(c);
    }
  }
  writeTrash(keep);
  return keep;
}

const lastOpened = () => {
  try { return localStorage.getItem(LAST_KEY); } catch { return null; }
};
let current = (() => {
  const want = lastOpened();
  return all().some((c) => c.id === want) ? want : all()[0]?.id;
})();

const FOLD_KEY = 'character-sheet:picker-folded';
function pickerFolded() {
  try {
    const saved = localStorage.getItem(FOLD_KEY);
    if (saved !== null) return saved === '1';
  } catch { /* no storage: fall through to the viewport */ }
  return window.matchMedia('(max-width: 900px)').matches;
}
function setPickerFolded(on) {
  try { localStorage.setItem(FOLD_KEY, on ? '1' : '0'); } catch { /* not fatal */ }
}

function draw() {
  const folded = pickerFolded();
  const roster = all();
  const shown = folded ? roster.filter((c) => c.id === current) : roster;
  const remote = serverSaves?.remote() || [];
  const others = roster.length + remote.length - shown.length;
  const panel = normalizeHex(getComputedStyle(document.documentElement).getPropertyValue('--cs-bg')) || '#14161c';
  const tint = (c) => {
    const hex = normalizeHex(c.color);
    return hex ? ` class="chip pick tinted" style="--entry-color:${readableOn(hex, panel)}"` : ' class="chip pick"';
  };
  const chip = (c) => (c.local
    ? `<span class="member local">
         <button${tint(c)} data-id="${esc(c.id)}" aria-pressed="${c.id === current}" title="${esc(c.name)}. Right-click to change its color.">
           <span class="cname">${esc(c.name)}</span> <b>L${esc(c.level)}</b><span class="local-tag">${serverSaves?.tag(c.id) || { blank: 'new', copy: 'copy' }[c.origin] || 'imported'}</span>
         </button>
         <button class="drop" data-drop="${esc(c.id)}" title="Remove this character from this browser."
           aria-label="Remove ${esc(c.name)}">×</button>
       </span>`
    : `<span class="member"><button${tint(c)} data-id="${esc(c.id)}" aria-pressed="${c.id === current}" title="${esc(c.name)}. Right-click to change its color.">
         <span class="cname">${esc(c.name)}</span> <b>L${esc(c.level)}</b>
       </button></span>`);
  const remoteChip = (c) => `<span class="member local remote">
         <button${tint(c)} data-remote="${esc(c.id)}" title="${esc(c.name)} is on the server. Press to load it into this browser.">
           <span class="cname">${esc(c.name)}</span> <b>L${esc(c.level)}</b><span class="local-tag">server only</span>
         </button>
         <button class="drop" data-remote-drop="${esc(c.id)}" title="Delete this character from the server."
           aria-label="Delete ${esc(c.name)} from the server">×</button>
       </span>`;
  const oldBox = picker.querySelector('.roster');
  const keptScroll = picker.slot === 'rail' && oldBox?.clientHeight ? oldBox.scrollTop : null;
  picker.innerHTML = `${folded
  ? `<button class="chip fold" id="unfoldBtn" aria-expanded="false"
        title="Show all characters and the New, Import and Export buttons.">▸ ${others > 0 ? `${others} more` : 'roster'}…</button>`
  : `<button class="chip fold" id="foldBtn" aria-expanded="true"
      title="Show only the open character.">▾ Fold</button>`}
    <div class="rosterwrap">
      <button type="button" class="more up" hidden tabindex="-1" aria-hidden="true"></button>
      <div class="roster">${shown.map(chip).join('')}${folded ? '' : remote.map(remoteChip).join('')}</div>
      <button type="button" class="more down" hidden tabindex="-1" aria-hidden="true"></button>
    </div>
    ${folded ? '' : `<button class="chip import" id="newBtn" title="Create a blank character.">+ New</button>
    ${current ? '<button class="chip import" id="dupBtn" title="Copy the open character, including unsaved edits.">Duplicate</button>' : ''}
    <button class="chip import" id="importBtn" title="Import an .xlsx workbook or a .json file this app exported.">+ Import</button>
    <button class="chip exportall" id="exportAllBtn"
      title="Download all characters as one .zip file.">Export all</button>`}`;
  bindRosterScroll(keptScroll);

  document.getElementById('welcomeServer').hidden = !remote.length;
  document.getElementById('welcomeLocal').hidden = Boolean(serverSaves?.active());
  document.getElementById('welcomeServerList').innerHTML = remote.map((c) => `<button type="button" class="btn"
    data-remote="${esc(c.id)}">${esc(c.name)} <b>L${esc(c.level)}</b></button>`).join('');
  document.querySelectorAll('#picker button.pick[data-remote], #welcomeServerList button[data-remote]').forEach((b) => {
    b.addEventListener('click', () => serverSaves.open(b.dataset.remote));
  });
  picker.querySelectorAll('button.drop[data-remote-drop]').forEach((b) => {
    b.addEventListener('click', () => remove(b.dataset.remoteDrop, { fromServer: true }));
  });
  picker.querySelectorAll('button.pick[data-id]').forEach((b) => {
    b.addEventListener('click', () => { current = b.dataset.id; rememberOpen(); select(); draw(); });
    b.addEventListener('contextmenu', async (e) => {
      e.preventDefault();
      if (b.dataset.id !== current) { current = b.dataset.id; rememberOpen(); select(); draw(); }
      await selectDone;
      await sheet.whenReady();
      sheet.openCharacterColor(e.clientX, e.clientY);
    });
  });
  picker.querySelectorAll('button.drop[data-drop]').forEach((b) => {
    b.addEventListener('click', () => remove(b.dataset.drop));
  });
  picker.querySelector('#newBtn')?.addEventListener('click', () => openNewDialog());
  picker.querySelector('#dupBtn')?.addEventListener('click', duplicateOpen);
  picker.querySelector('#importBtn')?.addEventListener('click', () => importFile.click());
  picker.querySelector('#exportAllBtn')?.addEventListener('click', exportAll);
  picker.querySelector('#foldBtn')?.addEventListener('click', () => { setPickerFolded(true); draw(); });
  picker.querySelector('#unfoldBtn')?.addEventListener('click', () => { setPickerFolded(false); draw(); });
}

function bindRosterScroll(keptScroll) {
  const box = picker.querySelector('.roster');
  const up = picker.querySelector('.more.up');
  const down = picker.querySelector('.more.down');
  if (!box || !up || !down) return;
  const update = () => {
    const inRail = picker.slot === 'rail';
    const rows = [...box.children];
    const top = box.scrollTop;
    const bottom = top + box.clientHeight;
    const above = inRail ? rows.filter((r) => r.offsetTop + r.offsetHeight / 2 < top).length : 0;
    const below = inRail ? rows.filter((r) => r.offsetTop + r.offsetHeight / 2 > bottom).length : 0;
    up.hidden = !above;
    down.hidden = !below;
    up.textContent = `▲ ${above} more`;
    down.textContent = `▼ ${below} more`;
  };
  up.addEventListener('click', () => box.scrollBy({ top: -box.clientHeight * 0.8, behavior: 'smooth' }));
  down.addEventListener('click', () => box.scrollBy({ top: box.clientHeight * 0.8, behavior: 'smooth' }));
  box.addEventListener('scroll', update, { passive: true });
  const reveal = () => {
    const open = box.querySelector('[aria-pressed="true"]');
    if (!open) return;
    const r = open.closest('.member') || open;
    if (r.offsetTop < box.scrollTop || r.offsetTop + r.offsetHeight > box.scrollTop + box.clientHeight) {
      box.scrollTop = r.offsetTop - (box.clientHeight - r.offsetHeight) / 2;
    }
    update();
  };
  rosterUpdate = update;
  rosterReveal = reveal;
  if (keptScroll !== null) { box.scrollTop = keptScroll; update(); } else reveal();
  let shown = keptScroll !== null;
  new ResizeObserver(() => {
    if (!shown && box.clientHeight) { shown = true; reveal(); } else update();
  }).observe(box);
  requestAnimationFrame(update);
}
let rosterUpdate = () => {};
let rosterReveal = () => {};

newForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const { blankDocument } = await import('./convert.js');
  const doc = blankDocument({
    name: newForm.elements.name.value,
    level: newForm.elements.level.value,
    player: newForm.elements.player.value,
    minLevel: 1,
    maxLevel: Infinity,
  });
  if (!newFirst.hidden) setCampaignLowest(newForm.elements.lowest.value);
  const guide = newForm.elements.guide.checked;
  doc.uiPrefs = { ...(doc.uiPrefs || {}), ...(guide ? { wizard: { on: true, step: 'rules' } } : { rulesFirst: true }) };
  try { localStorage.setItem(GUIDE_PREF, guide ? '1' : '0'); } catch { /* not fatal */ }
  newDialog.close();
  newForm.reset();
  add(doc, [], 'blank');
});

async function exportAll() {
  const button = picker.querySelector('#exportAllBtn');
  const entries = all();
  button.disabled = true;
  button.textContent = 'Packing…';
  say('info', `Collecting ${entries.length} character${entries.length === 1 ? '' : 's'}…`);

  const files = [];
  const missing = [];
  const taken = new Set();
  try {
    for (const entry of entries) {
      const doc = await currentDocument(entry);
      if (!doc) { missing.push(entry.name); continue; }
      let name = safeName(doc.identity?.name || entry.name || entry.id, entry.id);
      if (taken.has(name.toLowerCase())) name = `${name} (${entry.id})`;
      taken.add(name.toLowerCase());
      files.push({ name: `${name}.json`, data: JSON.stringify(doc, null, 1) });
    }

    if (!files.length) { say('err', 'There was nothing to export.'); return; }

    const stamp = new Date().toISOString().slice(0, 10);
    const blob = new Blob([await zip(files)], { type: 'application/zip' });
    downloadFile(`character-sheets-${stamp}.zip`, blob);

    const size = (blob.size / 1024).toFixed(0);
    say(missing.length ? 'info' : 'ok',
      `Exported ${files.length} character${files.length === 1 ? '' : 's'} (${size} KB).`
      + (missing.length ? ` Could not read ${missing.join(', ')}.` : ''));
  } catch (err) {
    say('err', `Could not build the .zip file: ${err.message}`);
  } finally {
    button.disabled = false;
    button.textContent = 'Export all';
  }
}

/** The version of a character that opening it in the sheet would show. */
async function currentDocument(entry) {
  const revisions = historyFor(entry.id);
  const saved = await revisions.readSaved();
  if (saved?.data) return saved.data;
  const working = revisions.readWorking();
  if (working?.data) return working.data;
  if (entry.local) {
    try {
      const raw = await docs.read(entry.id);
      return raw ? JSON.parse(raw) : null;
    } catch { return null; }
  }
  try {
    const res = await fetch(`../data/characters/${entry.file || `${entry.id}.json`}`);
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}

function rememberOpen() {
  try {
    if (current) localStorage.setItem(LAST_KEY, current);
    else localStorage.removeItem(LAST_KEY);
  } catch { /* a private window keeps nothing; the picker still works */ }
}

let selectSeq = 0;
let selectDone = Promise.resolve();
function select() {
  const seq = ++selectSeq;
  const entry = all().find((c) => c.id === current);
  welcome.hidden = Boolean(entry);
  sheet.hidden = !entry;
  if (!entry) { selectDone = Promise.resolve(); return selectDone; }
  if (!entry.local) {
    sheet.setAttribute('src', `../data/characters/${entry.file || `${entry.id}.json`}`);
    selectDone = Promise.resolve();
    return selectDone;
  }
  selectDone = (async () => {
    let raw = null;
    try { raw = await docs.read(entry.id); } catch (err) {
      if (seq !== selectSeq) return;
      say('err', `Could not open ${entry.name}: ${err.message}`);
      return;
    }
    if (seq !== selectSeq) return;
    if (!raw) { say('err', `${entry.name} is listed but its data is missing.`); return; }
    let parsed;
    try { parsed = JSON.parse(raw); } catch {
      say('err', `${entry.name} is stored in this browser but could not be read.`);
      return;
    }
    sheet.removeAttribute('src');
    sheet.character = parsed;
  })();
  return selectDone;
}

function freeId(wanted) {
  const taken = new Set([...all(), ...readTrash(), ...(serverSaves?.remote() || [])].map((c) => c.id));
  if (!taken.has(wanted)) return wanted;
  let n = 2;
  while (taken.has(`${wanted}-${n}`)) n += 1;
  return `${wanted}-${n}`;
}

function askWhereToPut(summary) {
  const mine = library;
  if (!mine.length) return Promise.resolve(null);
  const form = document.getElementById('importForm');
  const target = document.getElementById('importTarget');
  document.getElementById('importName').textContent = summary.name;
  document.getElementById('importWhat').textContent =
    `Level ${summary.level}${summary.classes?.length ? ` ${summary.classes.join(' / ')}` : ''}`
    + `${summary.race ? `, ${summary.race}` : ''}.`;
  const match = mine.find((c) => c.id === summary.id)
    || mine.find((c) => c.name?.toLowerCase() === summary.name?.toLowerCase());
  target.innerHTML = mine.map((c) => `<option value="${esc(c.id)}">${esc(c.name)}, level ${esc(c.level)}</option>`).join('');
  form.reset();
  if (match) target.value = match.id;
  const sync = () => { target.disabled = form.how.value !== 'replace'; };
  form.addEventListener('change', sync);
  sync();
  importDialog.showModal();
  return new Promise((resolve) => {
    const done = () => {
      form.removeEventListener('change', sync);
      importDialog.removeEventListener('close', done);
      resolve(importDialog.returnValue === 'go' && form.how.value === 'replace'
        ? target.value : (importDialog.returnValue === 'go' ? null : undefined));
    };
    importDialog.addEventListener('close', done);
  });
}

/**
 * Store a document under an id: over the character already in the picker
 * under it, or as a new entry when there is none.
 *
 * When replacing an existing character with a checkpoint label, the previous
 * version is saved to History BEFORE the stored document is overwritten, so a
 * failed checkpoint never leaves the old character overwritten without backup.
 */
async function putDocument(id, doc, { label = 'before import', keepEdits = false, origin = 'import', open = true } = {}) {
  const verdict = inspectDocument(doc);
  if (!verdict.ok) { say('err', verdict.error); return null; }
  unremove(id);
  const entry = all().find((c) => c.id === id);
  const revisions = historyFor(id, { storageKey: editsKey(id) });
  const before = entry ? await currentDocument(entry) : null;
  const working = keepEdits && before ? revisions.readWorking() : null;

  let kept = false;
  if (before && label) {
    try {
      await revisions.checkpoint(before, label);
      kept = true;
    } catch (err) {
      say('err', `Could not save a backup of ${entry?.name || id} before replacing it: ${err.message}`);
      return null;
    }
  }

  const stored = { ...doc, id };
  if (!(await store(id, stored, verdict.summary.name))) return null;

  let edits = false;
  let savedAt = null;
  try {
    const drift = working?.data ? countChanges(before, working.data) : 0;
    if (drift > 0) {
      await revisions.snapshot(working.data, drift);
      edits = true;
    } else if (keepEdits && before) {
      const savedWas = (await revisions.readSaved())?.savedAt;
      edits = Boolean(savedWas) && (await revisions.list()).some((r) => r.kind === 'auto' && r.savedAt > savedWas);
    }
    revisions.clearWorking();
    savedAt = (await revisions.save(stored)).savedAt;
  } catch { /* no database: the document is in, the history simply is not */ }

  const row = { ...verdict.summary, color: doc.identity?.color || null, id, origin, local: true };
  const nextLibrary = library.some((c) => c.id === id)
    ? library.map((c) => (c.id === id ? row : c))
    : [...library, row];
  if (!writeLibrary(nextLibrary)) return null;
  library = nextLibrary;
  if (open) { current = id; rememberOpen(); }
  draw();
  if (current === id) select();
  return { entry, summary: verdict.summary, kept, edits, savedAt };
}

async function replaceWith(id, doc, warnings) {
  const put = await putDocument(id, doc);
  if (!put) return null;
  say(warnings.length ? 'info' : 'ok',
    `Replaced ${put.entry?.name || id} with ${put.summary.name} (level ${put.summary.level}).`
    + (put.kept ? ' The old version is in History as “before import”.' : '')
    + (warnings.length ? ` Note: ${warnings.join('; ')}.` : ''));
  serverSaves?.saved(id);
  return id;
}

async function duplicateOpen() {
  await selectDone;
  await sheet.whenReady();
  const doc = sheet.character;
  if (!doc) { say('err', 'There is no open character to copy.'); return; }
  const copy = structuredClone(doc);
  copy.identity = { ...(copy.identity || {}), name: `${copy.identity?.name || 'Character'} (copy)` };
  await addNew(copy, [], 'copy', inspectDocument(copy));
}

function add(doc, warnings = [], origin = 'import') {
  const verdict = inspectDocument(doc);
  if (!verdict.ok) { say('err', verdict.error); return null; }
  if (origin === 'import' && library.length) {
    askWhereToPut(verdict.summary).then((into) => {
      if (into === undefined) { select(); say('info', `${verdict.summary.name} was not imported.`); return null; }
      return into ? replaceWith(into, doc, warnings) : addNew(doc, warnings, origin, verdict);
    }).catch((err) => { select(); say('err', `Could not import ${verdict.summary.name}: ${err.message}`); });
    return null;
  }
  return addNew(doc, warnings, origin, verdict);
}

async function addNew(doc, warnings, origin, verdict) {
  if (!verdict.ok) { say('err', verdict.error); return null; }
  const id = freeId(verdict.summary.id);
  const stored = { ...doc, id };
  if (!(await store(id, stored, verdict.summary.name))) return null;
  const nextLibrary = [...library, { ...verdict.summary, color: doc.identity?.color || null, id, origin, local: true }];
  if (!writeLibrary(nextLibrary)) {
    // Do not leave an unlisted document in storage when the list could not save.
    await docs.remove(id);
    return null;
  }
  library = nextLibrary;
  current = id;
  rememberOpen();
  draw();
  select();
  say(warnings.length ? 'info' : 'ok',
    `${{ blank: 'Created', copy: 'Added' }[origin] || 'Imported'} ${verdict.summary.name} (level ${verdict.summary.level})`
    + `${id === verdict.summary.id ? '' : ` as “${id}”, because “${verdict.summary.id}” was taken`}.`
    + (warnings.length ? ` Note: ${warnings.join('; ')}.` : '')
    + (origin !== 'import' && !serverSaves?.active() ? ' It is saved in this browser only. Use Export JSON to keep a copy.' : ''));
  serverSaves?.saved(id);
  return id;
}

/** Write a character's document, making room from trash if the browser is full. */
async function store(id, stored, name) {
  const json = JSON.stringify(stored);
  for (const attempt of [0, 1]) {
    try {
      await docs.write(id, json);
      return true;
    } catch (err) {
      if (err.name === 'QuotaExceededError' && attempt === 0 && readTrash().length) {
        await emptyTrash(0);
        continue;
      }
      say('err', `Could not save ${name}: ${err.name === 'QuotaExceededError'
        ? 'this browser is out of space. Remove a character and try again.'
        : err.message}`);
      return false;
    }
  }
  return false;
}

let removing = null;
function remove(id, { fromServer = false } = {}) {
  const entry = fromServer ? serverSaves?.remote().find((c) => c.id === id) : library.find((c) => c.id === id);
  if (!entry) return;
  document.getElementById('removeTitle').textContent = fromServer ? `Delete ${entry.name} from the server?` : `Remove ${entry.name}?`;
  document.getElementById('removeHint').innerHTML = fromServer
    ? 'This deletes the copy on the server and cannot be undone. A device that still has this character saves it to the server again.'
    : 'This removes the character and its history from this browser. You can undo it for one day. '
      + (serverSaves?.tag(id) ? 'The copy on the server is not deleted.' : 'To keep a copy, use <strong>Export JSON</strong> first.');
  document.getElementById('removeGo').textContent = fromServer ? 'Delete' : 'Remove';
  removing = { id, fromServer };
  removeDialog.showModal();
}
removeForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const what = removing;
  removing = null;
  removeDialog.close();
  if (what?.fromServer) serverSaves.remove(what.id);
  else if (what) discard(what.id);
});

/** Move a character to trash: write trash BEFORE removing from the list. */
function discard(id) {
  const entry = library.find((c) => c.id === id);
  if (!entry) return;
  const { local, ...rest } = entry;
  const prevTrash = readTrash();
  const nextTrash = [...prevTrash.filter((c) => c.id !== id), { ...rest, removedAt: Date.now() }];
  if (!writeTrash(nextTrash)) {
    say('err', `Could not move ${entry.name} to trash because browser storage is full.`);
    return;
  }
  const nextLibrary = library.filter((c) => c.id !== id);
  if (!writeLibrary(nextLibrary)) {
    writeTrash(prevTrash);
    return;
  }
  library = nextLibrary;
  if (current === id) current = all()[0]?.id;
  rememberOpen();
  draw();
  select();
  say('ok', `Removed ${entry.name}. You can undo this for one day.`,
    { label: 'Undo', run: () => restore(id) });
}

/** Restore from trash: write the list BEFORE removing from trash. */
function unremove(id) {
  const trash = readTrash();
  const entry = trash.find((c) => c.id === id);
  if (!entry) return null;
  const { removedAt, ...rest } = entry;
  const nextLibrary = [...library.filter((c) => c.id !== id), { ...rest, local: true }];
  if (!writeLibrary(nextLibrary)) return null;
  library = nextLibrary;
  writeTrash(trash.filter((c) => c.id !== id));
  return entry;
}

function restore(id) {
  const entry = unremove(id);
  if (!entry) { say('err', 'That character has already been deleted.'); return; }
  current = id;
  rememberOpen();
  draw();
  select();
  say('ok', `Restored ${entry.name}.`);
}

function ago(when) {
  const mins = Math.max(0, Math.round((Date.now() - when) / 60000));
  if (mins < 2) return 'just now';
  if (mins < 60) return `${mins} minutes ago`;
  const hours = Math.round(mins / 60);
  return hours === 1 ? 'an hour ago' : `${hours} hours ago`;
}

async function addFromFile(file) {
  if (/\.json$/i.test(file.name || '')) {
    let doc = null;
    try { doc = JSON.parse(await file.text()); } catch { /* the sheet's importer will say why */ }
    if (looksLikeExtension(doc) || looksLikeLibrary(doc)) { extManager.importDoc(doc); return; }
  }
  if (/\.xls[xm]$/i.test(file.name || '')) {
    say('info', `Converting ${file.name}. The file is not uploaded.`);
    await new Promise(requestAnimationFrame);
  }
  const verdict = await sheet.importFile(file);
  if (!verdict.ok) say('err', verdict.error);
}

importFile.addEventListener('change', () => {
  const file = importFile.files?.[0];
  importFile.value = '';
  if (file) addFromFile(file);
});

sheet.addEventListener('character-import', (e) => add(e.detail.character, e.detail.warnings));
sheet.addEventListener('extension-import', (e) => { e.preventDefault(); extManager.importDoc(e.detail.extension); });

document.addEventListener('dragover', (e) => {
  if (!e.dataTransfer?.types.includes('Files')) return;
  e.preventDefault();
  picker.classList.add('dragging');
});
document.addEventListener('dragleave', (e) => {
  if (e.relatedTarget === null) picker.classList.remove('dragging');
});
document.addEventListener('drop', (e) => {
  if (!e.dataTransfer?.files?.length) return;
  e.preventDefault();
  picker.classList.remove('dragging');
  addFromFile(e.dataTransfer.files[0]);
});

adminToggle.addEventListener('change', () => {
  sheet.setAttribute('role', adminToggle.checked ? 'admin' : 'player');
});

const CHROME_VARS = [
  '--cs-bg', '--cs-panel', '--cs-panel-2', '--cs-line', '--cs-text', '--cs-muted',
  '--cs-accent', '--cs-accent-soft', '--cs-edit', '--cs-good', '--cs-bad',
  '--cs-font', '--cs-mono', '--cs-display',
];
function followSheet() {
  const root = document.documentElement;
  const own = sheet.style.getPropertyValue('--cs-accent');
  if (own) sheet.style.removeProperty('--cs-accent');
  const cs = getComputedStyle(sheet);
  for (const name of CHROME_VARS) {
    const v = cs.getPropertyValue(name).trim();
    if (v) root.style.setProperty(name, v);
  }
  if (own) sheet.style.setProperty('--cs-accent', own);
  root.style.colorScheme = sheet.getAttribute('scheme') === 'light' ? 'light' : 'dark';
  root.dataset.scheme = sheet.getAttribute('scheme') === 'light' ? 'light' : 'dark';
  root.dataset.theme = sheet.getAttribute('theme') || 'dark';
  root.dataset.layout = sheet.getAttribute('layout') || 'top';
  root.dataset.width = sheet.getAttribute('width') || 'standard';
  placePicker();
}

const railFits = window.matchMedia('(min-width: 820px)');
function placePicker() {
  const inRail = document.documentElement.dataset.layout === 'side' && railFits.matches;
  if (inRail) {
    picker.slot = 'rail';
    if (picker.parentElement !== sheet) sheet.prepend(picker);
  } else {
    picker.removeAttribute('slot');
    if (picker.parentElement === sheet) document.querySelector('header.app h1').after(picker);
  }
  pinUnderHeader();
  requestAnimationFrame(() => { pinUnderHeader(); rosterReveal(); });
}
railFits.addEventListener('change', placePicker);
window.addEventListener('resize', () => rosterUpdate());

function pinUnderHeader() {
  sheet.style.setProperty('--cs-sticky-top', '0px');
  if (sheet.clientHeight) sheet.style.setProperty('--cs-view-height', `${sheet.clientHeight}px`);
}
new ResizeObserver(pinUnderHeader).observe(sheet);
window.addEventListener('resize', pinUnderHeader);
pinUnderHeader();
sheet.addEventListener('theme-change', () => { followSheet(); draw(); });
followSheet();

sheet.addEventListener('character-change', (e) => {
  const color = e.detail?.character?.identity?.color || null;
  const entry = library.find((c) => c.id === current);
  if (!entry || (entry.color || null) === color) return;
  const nextLibrary = library.map((c) => (c.id === current ? { ...c, color } : c));
  if (writeLibrary(nextLibrary, { quiet: true })) library = nextLibrary;
  draw();
});

const extManager = mountExtensionManager(document.getElementById('extDialog'), {
  say,
  currentCharacter: () => (sheet.hidden ? null : sheet.character),
});
extensions.load(new URL('../', document.baseURI));
document.getElementById('extBtn').addEventListener('click', () => extManager.open());

mountMonsterTool({ picker, welcome: welcome.querySelector('.actions'), adminToggle, add });

serverSaves = mountServerSaves({
  root: document.getElementById('account'),
  help: document.getElementById('helpServer'),
  say,
  localEntries: () => library,
  currentDocument,
  putDocument,
  redraw: draw,
  openId: () => (sheet.hidden ? null : current),
  historyChanged: () => sheet.refreshHistory(),
});
sheet.addEventListener('character-save', (e) => serverSaves.saved(e.detail?.id));
sheet.addEventListener('character-publish', (e) => serverSaves.published(e.detail?.id));
sheet.addEventListener('character-checkpoint', (e) => serverSaves.checkpoints(e.detail?.id));

draw();
select();

const rulesLinkDialog = document.getElementById('rulesLinkDialog');
let linkedRules = null;
function readRulesLink() {
  const rules = linkRules(location.hash);
  if (!rules) return;
  history.replaceState(null, '', location.pathname + location.search);
  const shared = readShared();
  if (shared?.on && sameCampaign(shared.rules, rules)) {
    say('ok', 'This browser already uses the campaign rules from the link.');
    return;
  }
  linkedRules = rules;
  const changed = changedRuleTitles(rules);
  document.getElementById('rulesLinkWhat').textContent = changed.length
    ? `This link changes ${changed.length} rule${changed.length === 1 ? '' : 's'} from the defaults: ${changed.join(', ')}.`
    : 'This link sets every rule to its default.';
  if (!rulesLinkDialog.open) rulesLinkDialog.showModal();
}
document.getElementById('rulesLinkCancel').addEventListener('click', () => rulesLinkDialog.close());
document.getElementById('rulesLinkForm').addEventListener('submit', (e) => {
  e.preventDefault();
  rulesLinkDialog.close();
  if (!linkedRules) return;
  writeShared({ on: true, rules: linkedRules });
  linkedRules = null;
  say('ok', 'Campaign rules applied. You can change them in Extensions and Rules.');
});
addEventListener('hashchange', readRulesLink);
readRulesLink();

emptyTrash().then((held) => {
  if (!held.length || banner.innerHTML) return;
  const latest = held.reduce((a, b) => ((b.removedAt || 0) > (a.removedAt || 0) ? b : a));
  say('info', `${latest.name} was removed ${ago(latest.removedAt || 0)}`
    + (held.length > 1 ? ` (and ${held.length - 1} more before it)` : '')
    + '. Removed characters are deleted after one day.', { label: 'Restore', run: () => restore(latest.id) });
});
