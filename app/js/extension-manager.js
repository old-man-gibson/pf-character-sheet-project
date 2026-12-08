/**
 * The Extensions and Rules dialog: where a player sees the packs this browser has,
 * switches them on and off, brings one in, writes one, and sends one out.
 *
 *   import { mountExtensionManager } from './extension-manager.js';
 *   const mgr = mountExtensionManager(dialogElement, {
 *     say(kind, text) {},              // the host page's banner
 *     currentCharacter() {},           // the open sheet's data, for "from this character"
 *   });
 *   mgr.open();  mgr.importFile(file);  mgr.importText(json);
 *
 * Renders into the dialog with plain DOM and its own scoped stylesheet, so a
 * host page needs nothing but a `<dialog>` to give it. Everything it does goes
 * through `extension-runtime.js`, so the sheet on the same page sees a change
 * the moment it is made.
 *
 * Two views. The **list** is the packs, bundled first (a deployment's, not
 * editable here -- copy one to make it yours) then local. The **editor** is a
 * form for a pack: its header, and its blocks as one small form each, with the
 * whole document also editable as JSON for anyone who prefers that. Tables a
 * pack provides (a discipline catalogue…) are shown by count and edited as
 * JSON only: they are big, regular, and usually built by a tool.
 */

import { downloadFile } from './download.js';
import { runtime } from './extension-runtime.js';
import { campaignPreset, changedRuleTitles, presetCampaign } from './model/campaign.js';
import { readShared, sharedRules, writeShared } from './shared-rules.js';
import { campaignLink } from './campaign-link.js';
import {
  BLOCK_KINDS, TABLE_KINDS, inspectExtension, normalizeExtension, normalizeBlock, blankExtension,
  describeSummary, summarize, slugId, looksLikeExtension, looksLikeLibrary, buildLibrary, planLibrary,
  LIBRARY_FORMAT, olderRevision, blocksFromCharacter, mergeSphere, catalogueEntryKey,
  splitAbilityType, normalizeFieldPairs, parseSwaps, parseOptionReplaces,
} from './extensions.js';
import { parsePaste, readStructured, splitChunk } from './paste-import.js';
import { SECTION_KINDS, guessTags, readSections } from './pdf-import.js';
import { MANEUVER_FIELDS } from './rules.js';

import { esc } from './html-escape.js';
import { markPicks, setPicks, showPickCount } from './ui/picks.js';

const lower = (s) => String(s ?? '').trim().toLowerCase();

/**
 * How many unplaced stretches the review panel will draw.
 *
 * Each one is a tag menu, a name box and a slab of the original text, and a
 * document the reader does not recognise at all turns *every* line into one:
 * a page of akashic veils came back with 1,005, which is over a megabyte of
 * dialog and a browser that stops responding. Past this many the answer is
 * never to tag them one by one -- it is that the document is a kind nothing
 * knows yet -- so the rest are left out and the panel says so.
 */
const LEFTOVER_LIMIT = 40;

const ABILITIES = ['str', 'dex', 'con', 'int', 'wis', 'cha'];

/**
 * How much room a pack asks for, said the way a person reads a download.
 * Under a megabyte it is kilobytes, above it megabytes; the number is the
 * JSON's own length, which is what the browser counts.
 */
export const packSize = (doc) => {
  const n = JSON.stringify(doc ?? null).length;
  return n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.round(n / 1024)} KB`;
};

/**
 * The line shown when a pack the deployment carries is copied for editing.
 *
 * The two live in different places and only one of them costs anything: a
 * bundled pack is fetched into memory every load, a pack of your own is
 * written into this browser and stays there. Copying moves a catalogue from
 * the free side to the paid one, and how much room a browser has for the
 * paid side is not a number anyone can promise -- it varies by browser far
 * more than the old "5 MB" rule of thumb suggests. So a big copy is worth a
 * word before the editing starts, not after a Save that fails.
 *
 * Small packs say nothing: a 20 KB class is not news.
 */
export const COPY_WARN_BYTES = 262144;

export function copyCost(doc) {
  const bytes = JSON.stringify(doc ?? null).length;
  if (bytes < COPY_WARN_BYTES) return null;
  return `This pack is loaded from the site and uses no browser storage. `
    + `Saving a copy stores ${packSize(doc)} in this browser, which may not have room for it. `
    + `Editing does not use storage until you save.`;
}

/** A source is a link only when it is one; a book-and-page reads as text. */
const sourceLink = (source) => {
  const s = String(source || '').trim();
  if (!s) return '';
  return /^https?:\/\//i.test(s)
    ? ` <a href="${esc(s)}" target="_blank" rel="noopener">source</a>`
    : ` · ${esc(s)}`;
};

/**
 * A section of the pack list longer than this is filed by author, one fold
 * per author; a shorter one stays a single list, where folds would only add
 * clicks.
 */
export const PACK_GROUP_MIN = 12;

/** What the list's search box looks through: a pack's name, author, contents and source. */
export const packFindText = (s) => lower([s.name, s.author, s.description, describeSummary(s), s.source].join(' '));

/**
 * A long section of the pack list, filed by author: a group per author in
 * name order, the packs inside it by name, and packs with no author last.
 * Authors spelled with different capitals are one group, under the first
 * spelling met. Each item is `{ s, ... }` with `s` the pack's summary.
 */
export function packGroups(items) {
  const groups = new Map();
  for (const item of items) {
    const author = String(item.s.author || '').trim();
    const key = lower(author);
    if (!groups.has(key)) groups.set(key, { author, items: [] });
    groups.get(key).items.push(item);
  }
  const order = { sensitivity: 'base', numeric: true };
  const byName = (x, y) => String(x.s.name).localeCompare(String(y.s.name), undefined, order);
  return [...groups.values()]
    .sort((a, b) => (!a.author) - (!b.author) || a.author.localeCompare(b.author, undefined, order))
    .map((g) => ({ author: g.author, items: g.items.sort(byName) }));
}

const CSS = `
.extmgr { font-size: 0.86rem; min-width: min(46rem, 94vw); max-width: 94vw; max-height: 88vh; overflow: auto; }
.extmgr h2 { margin: 0 0 4px; font-size: 1rem; }
.extmgr h3 { margin: 16px 0 6px; font-size: 0.82rem; text-transform: uppercase; letter-spacing: 0.05em; opacity: 0.75; }
.extmgr p.hint { margin: 0 0 10px; opacity: 0.75; line-height: 1.45; }
.extmgr .row { display: flex; gap: 8px; align-items: flex-start; padding: 8px 0; border-top: 1px solid var(--line, #333); }
.extmgr .row:first-of-type { border-top: 0; }
.extmgr .row .main { flex: 1; min-width: 0; }
.extmgr .row .name { font-weight: 600; }
.extmgr .row .meta { opacity: 0.7; font-size: 0.78rem; margin-top: 2px; }
.extmgr .row .meta a { color: inherit; }
.extmgr .row .acts { display: flex; gap: 6px; flex-wrap: wrap; justify-content: flex-end; }
.extmgr .row.off .name, .extmgr .row.off .meta { opacity: 0.45; }
/* Rows and folds hidden by the pack list's search; a row's own display would win otherwise. */
.extmgr [hidden] { display: none !important; }
.extmgr .packfind { display: flex; gap: 6px; flex-wrap: wrap; align-items: center; margin: 4px 0 6px; }
.extmgr .packfind input[type=search] { flex: 1; min-width: 12rem; }
.extmgr .d { opacity: 0.65; font-size: 0.76rem; font-weight: 400; text-transform: none; letter-spacing: 0; }
/* A long section of the list, filed by author: one fold per author. */
.extmgr details.packgroup { border-top: 1px solid var(--line, #333); }
.extmgr details.packgroup > summary { cursor: pointer; padding: 6px 0; }
.extmgr details.packgroup .gacts { display: inline-flex; flex-wrap: wrap; gap: 6px; margin-left: 8px; vertical-align: middle; }
.extmgr .bulk { display: flex; gap: 6px; flex-wrap: wrap; align-items: center; margin: 4px 0 6px; }
.extmgr details.packgroup > summary input[type=checkbox] { vertical-align: middle; margin: 0 4px 0 0; }
/* Add or Replace, for a library or several files imported at once. */
.extmgr .choice { border: 1px solid var(--accent, #d4a24a); border-radius: 8px; padding: 8px 10px; margin: 6px 0 12px; }
.extmgr .choice p { margin: 0 0 6px; }
.extmgr .choice .pick { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; margin: 6px 0; }
.extmgr .choice .pick button { flex: none; min-width: 10rem; }
.extmgr .choice .pick span { flex: 1; min-width: 12rem; font-size: 0.8rem; opacity: 0.8; }
.extmgr details.packgroup .gacts button { padding: 1px 9px; font-size: 0.76rem; }
.extmgr details.packgroup > .row { margin-left: 16px; }
.extmgr button { font: inherit; font-size: 0.82rem; color: inherit; background: transparent; border: 1px solid var(--line, #555); border-radius: 16px; padding: 3px 11px; cursor: pointer; }
.extmgr button:hover { border-color: var(--accent, #d4a24a); }
.extmgr button.primary { border-color: var(--accent, #d4a24a); color: var(--accent, #d4a24a); }
.extmgr button.danger:hover { border-color: #e0635f; color: #e0635f; }
.extmgr button:disabled { opacity: 0.5; cursor: default; }
.extmgr label.sw { display: inline-flex; gap: 5px; align-items: center; cursor: pointer; white-space: nowrap; }
.extmgr .rules { border: 1px solid var(--line, #444); border-radius: 8px; padding: 8px 10px; margin: 6px 0 12px; }
.extmgr .rules .actions { margin-top: 6px; }
.extmgr .actions { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; margin-top: 12px; }
.extmgr .actions .spacer { flex: 1; }
.extmgr textarea, .extmgr input[type=text], .extmgr input[type=search], .extmgr input[type=number], .extmgr input[type=url], .extmgr select {
  font: inherit; font-size: 0.84rem; color: inherit; background: var(--bg, #111); border: 1px solid var(--line, #444); border-radius: 6px; padding: 4px 7px; }
.extmgr textarea { width: 100%; box-sizing: border-box; resize: vertical; font-family: ui-monospace, Consolas, monospace; font-size: 0.78rem; }
.extmgr textarea.prose { font-family: inherit; font-size: 0.84rem; }
.extmgr .fields { display: grid; grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr)); gap: 8px 14px; }
.extmgr .fields label { display: flex; flex-direction: column; gap: 3px; font-size: 0.76rem; opacity: 0.9; }
.extmgr .fields label.wide { grid-column: 1 / -1; }
.extmgr .fields label.check { flex-direction: row; align-items: center; gap: 6px; }
.extmgr .fields input[type=number] { width: 5.5rem; }
.extmgr .block { border: 1px solid var(--line, #444); border-radius: 8px; padding: 8px 10px; margin: 8px 0; }
.extmgr .block > .head { display: flex; gap: 8px; align-items: center; }
.extmgr .block > .head .kind { font-size: 0.7rem; text-transform: uppercase; letter-spacing: 0.05em; padding: 1px 7px; border: 1px solid var(--line, #444); border-radius: 10px; opacity: 0.8; }
.extmgr .block > .head .title { flex: 1; font-weight: 600; }
.extmgr .block > .head button { padding: 1px 8px; }
.extmgr .block .body { margin-top: 8px; }
.extmgr .abil { display: flex; gap: 6px; flex-wrap: wrap; }
.extmgr .abil label { display: flex; flex-direction: column; font-size: 0.7rem; text-transform: uppercase; }
.extmgr .abil input { width: 3.6rem; }
.extmgr .err { color: #e0635f; margin: 8px 0; }
/* An input the apply step cannot use yet -- a maneuver with no discipline named. */
.extmgr input.needs { border-color: #e0635f; }
.extmgr .ok { color: #6bbf7b; margin: 8px 0; }
.extmgr code { background: var(--bg, #111); padding: 1px 4px; border-radius: 3px; }
.extmgr .paste { margin-top: 10px; }
.extmgr .land { font-size: 0.74rem; opacity: 0.65; margin-top: 4px; }
.extmgr .report { margin: 8px 0; padding: 8px 10px; border-left: 3px solid var(--accent, #d4a24a); font-size: 0.8rem; line-height: 1.5; }
.extmgr .found { display: flex; gap: 8px; align-items: baseline; padding: 4px 0; border-top: 1px solid var(--line, #333); }
.extmgr .found:first-of-type { border-top: 0; }
.extmgr .found .kind { font-size: 0.7rem; text-transform: uppercase; letter-spacing: 0.05em; padding: 1px 7px; border: 1px solid var(--line, #444); border-radius: 10px; opacity: 0.8; white-space: nowrap; }
.extmgr .found .what { flex: 1; min-width: 0; }
.extmgr .found .what .d { opacity: 0.65; font-size: 0.76rem; }
/* What a pack's tables hold, to look through: a list per table, an entry per row. */
.extmgr details.contents { border-top: 1px solid var(--line, #333); padding: 4px 0; }
.extmgr details.contents > summary { cursor: pointer; text-transform: capitalize; }
.extmgr details.contents .d { opacity: 0.65; font-size: 0.76rem; font-weight: 400; text-transform: none; }
.extmgr details.entry { margin-left: 14px; border-top: 1px solid var(--line, #2a2a2a); padding: 2px 0; font-size: 0.84rem; }
.extmgr details.entry > summary { cursor: pointer; }
.extmgr details.entry .etext { white-space: pre-wrap; font-size: 0.8rem; line-height: 1.45; padding: 4px 0 8px 14px; max-height: 20rem; overflow: auto; }
/* One line per section of a scraped sphere page: what to do with it, its name,
   and how many entries it holds. */
.extmgr .secs { display: flex; flex-direction: column; gap: 2px; margin: 5px 0 2px; }
.extmgr .secs label { display: flex; gap: 6px; align-items: center; font-size: 0.78rem; }
.extmgr .secs select { width: 8.5rem; flex: none; padding: 1px 4px; font-size: 0.76rem; }
.extmgr .secs label > span { flex: 1; min-width: 0; }
.extmgr .secs i { font-style: normal; opacity: 0.6; font-variant-numeric: tabular-nums; }
.extmgr .found.off .what { opacity: 0.45; text-decoration: line-through; }
.extmgr .left { border: 1px dashed var(--line, #444); border-radius: 8px; padding: 6px 10px; margin: 6px 0; }
.extmgr .left .top { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
.extmgr .left .top .near { opacity: 0.6; font-size: 0.74rem; }
.extmgr .left .top select { max-width: 18rem; }
.extmgr .left .top input[type=text] { width: 12rem; }
.extmgr .left pre { margin: 6px 0 0; white-space: pre-wrap; font: inherit; font-size: 0.78rem; opacity: 0.85; max-height: 7.5em; overflow: auto; }
.extmgr .left.skip pre { opacity: 0.4; }
/* The discipline editor. A discipline is a block-shaped card; its maneuvers
   are rows inside it, each of which opens into the cells a maneuver's card
   shows on the sheet. Three levels, so each one is kept as flat as it can be. */
.extmgr .disc > .head input[type=text] { flex: 1; font-weight: 600; }
.extmgr .disc > .head .meta, .extmgr .block > .head .meta { font-size: 0.74rem; opacity: 0.65; white-space: nowrap; }
.extmgr .block[data-sphere] > .head .title { flex: 1; }
.extmgr .ents { margin-top: 8px; }
.extmgr .lvl { font-size: 0.68rem; text-transform: uppercase; letter-spacing: 0.06em; opacity: 0.6; margin: 8px 0 2px; }
.extmgr .ent { border-top: 1px solid var(--line, #333); padding: 4px 0; }
.extmgr .ent > .top { display: flex; gap: 6px; align-items: center; }
.extmgr .ent > .top input[type=number] { width: 3.4rem; }
.extmgr .ent > .top select { width: 6.5rem; }
.extmgr .ent > .top select.ty { width: 4.2rem; }
.extmgr .ent > .top input.nm { flex: 1; min-width: 0; }
.extmgr .ent > .top button { padding: 1px 8px; }
.extmgr .ent .cells { margin: 6px 0 8px 10px; padding-left: 10px; border-left: 2px solid var(--accent, #d4a24a); }
.extmgr .sublist { grid-column: 1 / -1; margin-top: 2px; }
.extmgr .sublist > .subhead { font-size: 0.76rem; opacity: 0.9; margin-bottom: 4px; }
`;

export function mountExtensionManager(dialog, { say = () => {}, currentCharacter = () => null } = {}) {
  let view = 'list';         // 'list' | 'edit'
  let draft = null;          // the pack being edited (normalized document)
  let draftIsNew = false;
  let idTouched = false;     // true once the user edits the id box directly
  let draftSnapshot = '';    // serialized draft at startEdit, for unsaved-change checks
  let confirmCancel = false; // two-step confirm before discarding unsaved edits
  let confirmDelete = null;  // two-step confirm before removing a non-empty block/discipline/sphere
  let asJson = false;
  let jsonText = '';
  let error = null;
  let notice = null;
  let showPaste = false;
  let confirmRemove = null;
  let pdfRun = 0;            // invalidates in-flight async PDF reads on cancel/close
  // Selecting packs to remove: whether the list is in that mode, which local
  // packs are ticked, and whether Remove is waiting on its Really remove.
  let picking = false;
  const picked = new Set();
  let confirmPick = false;
  // A library or several files waiting on Add or Replace:
  // { lib, what, failed, plan } (see offerBatch).
  let pendingImport = null;
  // The pack list's search, its All/On/Off choice, and which author folds are open.
  let packQuery = '';
  let packShow = 'all';
  const openGroups = new Set();
  const openBlocks = new Set();
  const openBlockItems = new Set();    // "<block>|<item>", whose details are showing
  const openDisciplines = new Set();   // discipline index
  const openEntries = new Set();       // "<discipline>|<entry>", whose cells are showing
  /**
   * The paste importer's two stages inside the editor: `text` (a box to
   * paste into) and `review` (what was read, and the rest to tag). Null when
   * the editor shows its form.
   */
  let paste = null;   // { stage: 'text'|'review', text, result, keep: bool[], tags: [{choice, name}] }

  const isDraftDirty = () => {
    if (!draft) return false;
    if (asJson) return jsonText !== draftSnapshot;
    try { return JSON.stringify(draft) !== draftSnapshot; } catch { return true; }
  };

  dialog.classList.add('extmgr');
  // Prevent Escape from silently dropping unsaved edits in the pack editor.
  dialog.addEventListener('cancel', (ev) => {
    if (view !== 'edit') return;
    if (paste?.stage === 'pdf-reading') {
      ev.preventDefault();
      pdfRun++;
      paste = { ...paste, stage: 'text' };
      error = 'PDF reading canceled.';
      render();
      return;
    }
    if (isDraftDirty() && !confirmCancel) {
      ev.preventDefault();
      confirmCancel = true;
      render();
      dialog.querySelector('[data-action="cancel-discard"]')?.focus();
    }
  });
  // The shared campaign rules can change from a character's panel or another
  // window while this is open; the section says what they are now.
  sharedRules.addEventListener('change', () => { if (dialog.open && view === 'list') render(); });
  // Cross-tab pack updates (e.g. publishing from Homebrew Workbench) refresh the list view.
  runtime.addEventListener('change', () => { if (dialog.open && view === 'list') render(); });

  /* ---------------- rendering ---------------- */

  function render() {
    dialog.innerHTML = `<style>${CSS}</style>${view === 'edit' ? editorHtml() : listHtml()}`;
    bind();
  }

  function listHtml() {
    const store = runtime.store;
    const bundled = runtime.bundled;
    const off = store ? store.disabledBundled() : new Set();
    const local = store ? store.list() : [];
    // A ticked pack removed meanwhile (another window) is not ticked any more.
    const localIds = new Set(local.map((e) => e.id));
    for (const id of picked) if (!localIds.has(id)) picked.delete(id);
    // While packs are being selected for removal, a local row's box selects
    // it and its buttons step aside.
    const row = (s, { bundled: isBundled, enabled }) => `
      <div class="row ${enabled ? '' : 'off'}" data-id="${esc(s.id)}" data-find="${esc(packFindText(s))}">
        ${picking && !isBundled
    ? `<label class="sw" title="Select to remove">
          <input type="checkbox" data-pick="${esc(s.id)}" aria-label="Select ${esc(s.name)}" ${picked.has(s.id) ? 'checked' : ''}>
        </label>`
    : `<label class="sw" title="${enabled ? 'On: its tables and blocks are in use.' : 'Off: not used.'}">
          <input type="checkbox" data-toggle="${esc(s.id)}" data-bundled="${isBundled}" ${enabled ? 'checked' : ''}>
        </label>`}
        <div class="main">
          <div class="name">${esc(s.name)} <span style="opacity:.55;font-weight:400">rev ${esc(s.revision)}${s.author ? ` · ${esc(s.author)}` : ''}</span></div>
          <div class="meta">${esc(describeSummary(s))}${s.description ? ` · ${esc(s.description)}` : ''}${sourceLink(s.source)}${
  isBundled || !s.updatedAt ? '' : ` · ${s.origin === 'import' ? 'imported' : 'saved'} ${esc(String(s.updatedAt).slice(0, 10))}`}</div>
        </div>
        ${picking ? '' : `<div class="acts">
          ${isBundled
    ? `<button data-copy="${esc(s.id)}" title="Make an editable local copy of this pack">Copy to mine</button>`
    : `<button data-edit="${esc(s.id)}">Edit</button>`}
          <button data-export="${esc(s.id)}" data-bundled="${isBundled}" title="Download this pack as a .json file to share">Export</button>
          ${isBundled ? '' : (confirmRemove === s.id
    ? `<button class="danger" data-remove-confirm="${esc(s.id)}">Really remove</button><button data-remove-cancel>Keep</button>`
    : `<button class="danger" data-remove="${esc(s.id)}" title="Remove this pack from this browser.">×</button>`)}
        </div>`}
      </div>`;

    /*
     * One section of the list. A long one is filed by author, a fold per
     * author with a switch for every pack it shows. The search box and the
     * All/On/Off buttons hide rows where they stand (applyPackFilter), so
     * typing never redraws the dialog under the caret.
     */
    const section = (key, items) => {
      if (items.length <= PACK_GROUP_MIN) return items.map((it) => row(it.s, it)).join('');
      return packGroups(items).map(({ author, items: list }) => {
        const group = `${key}|${author}`;
        const count = `${list.length} pack${list.length === 1 ? '' : 's'} · ${list.filter((it) => it.enabled).length} on`;
        return `<details class="packgroup" data-group="${esc(group)}"${openGroups.has(group) ? ' open' : ''}>
          <summary>${picking && key === 'local'
    ? `<input type="checkbox" data-pick-group aria-label="Select every pack shown from ${esc(author || 'No author')}"> ` : ''}<strong>${esc(author || 'No author')}</strong>
            <span class="d" data-group-count data-text="${esc(count)}">${esc(count)}</span>
            ${picking ? '' : `<span class="gacts">
              <button data-group-switch="on" title="Switch on every pack shown in this group">All on</button>
              <button data-group-switch="off" title="Switch off every pack shown in this group">All off</button>
            </span>`}</summary>
          ${list.map((it) => row(it.s, it)).join('')}
        </details>`;
      }).join('');
    };
    const bundledItems = bundled.map((e) => ({ s: summarize(e), bundled: true, enabled: !off.has(e.id) }));
    const localItems = local.map((s) => ({ s, bundled: false, enabled: s.enabled !== false }));
    const tally = (items) => (items.length > PACK_GROUP_MIN
      ? ` <span class="d">${items.length} packs · ${items.filter((it) => it.enabled).length} on</span>` : '');
    const finder = bundledItems.length + localItems.length > PACK_GROUP_MIN ? `<div class="packfind">
        <input type="search" data-pack-find value="${esc(packQuery)}" spellcheck="false"
          placeholder="Find a pack by name, author or content" aria-label="Find a pack">
        ${[['all', 'All'], ['on', 'On'], ['off', 'Off']].map(([v, label]) => `<button data-pack-show="${v}"
          aria-pressed="${packShow === v}"${packShow === v ? ' class="primary"' : ''}>${label}</button>`).join('')}
        <span class="d" data-pack-count></span>
      </div>` : '';

    return `
      <h2>Extensions and Rules</h2>
      <p class="hint">Packs add catalogs, casting tables, classes, races, features and trackers
        to the sheet. Each pack is one <code>.json</code> file that you can write, export or
        import. Packs and campaign rules are saved in this browser.</p>
      ${notice ? `<p class="ok">${esc(notice)}</p>` : ''}
      ${error ? `<p class="err">${esc(error)}</p>` : ''}
      ${choiceHtml()}
      ${rulesHtml()}
      ${finder}

      ${picking || !bundledItems.length ? '' : `<h3>Bundled with this deployment${tally(bundledItems)}</h3>
      ${section('bundled', bundledItems)}`}

      <h3>Extensions present in this browser${tally(localItems)}</h3>
      ${localItems.length
    ? `<div data-pick-scope><p class="hint">${libraryLine(localItems)}</p>
        ${localItems.length > 1 ? `<div class="bulk">${pickBar()}</div>` : ''}
        ${section('local', localItems)}</div>`
    : '<p class="hint">No packs yet. Create or import one below.</p>'}

      <div class="actions">
        <button class="primary" data-action="new">+ New extension</button>
        <button data-action="import" title="Import one or more .json pack files or a library file.">Import packs…</button>
        <button data-action="export-library" ${localItems.length ? '' : 'disabled'}
          title="Download all your packs and their on/off settings as one .json file.">Export library</button>
        <button data-action="paste" aria-pressed="${showPaste}">Paste JSON</button>
        <button data-action="from-character" title="Create a pack from the open character's classes, race, feature groups and trackers."
          ${currentCharacter() ? '' : 'disabled'}>From this character…</button>
        <span class="spacer"></span>
        <button data-action="close">Close</button>
        <input type="file" accept="application/json,.json" data-file multiple hidden>
      </div>
      ${showPaste ? `<div class="paste">
        <textarea rows="6" data-paste placeholder='{"format": "character-sheet-extension", "name": "…", …}'></textarea>
        <div class="actions" style="margin-top:6px"><button class="primary" data-action="paste-go">Import pasted JSON</button></div>
      </div>` : ''}`;
  }

  /**
   * The campaign rules every character follows (shared-rules.js): switched
   * on here, edited on the Campaign rules panel of any character that follows
   * them, and saved or loaded as a file. A character set to its own rules
   * keeps them.
   */
  // True after Copy link, so the link stays on show to be copied by hand.
  let rulesLink = false;
  function rulesHtml() {
    const shared = readShared();
    const on = !!shared?.on;
    const changed = on ? changedRuleTitles(shared.rules) : [];
    return `<h3>Campaign rules</h3>
      <div class="rules">
        <label class="sw"><input type="checkbox" data-rules-on ${on ? 'checked' : ''}>
          <span>Share one set of rules with every character</span></label>
        <p class="hint">${on
    ? `${changed.length ? `${changed.length} changed: ${esc(changed.join(', '))}.` : 'All rules are at their defaults.'} Edit them
          in any character's Campaign rules on the ⚙ tab.`
    : 'Each character uses its own rules, set on its ⚙ tab.'}</p>
        <div class="actions">
          <button data-action="rules-save" ${on ? '' : 'disabled'} title="Download the shared rules as campaign-rules.json">Save as a file</button>
          <button data-action="rules-load" title="Load shared rules from a file.">Load from a file…</button>
          <button data-action="rules-link" ${on ? '' : 'disabled'} title="Copy a link that opens the app with the shared rules">Copy link</button>
          ${on && changed.length ? '<button data-action="rules-reset" title="Reset the shared rules to defaults">Reset to defaults</button>' : ''}
          <input type="file" accept="application/json,.json" data-rules-file hidden>
        </div>
        ${rulesLink && on ? `<label>Campaign link <input type="text" readonly data-rules-link value="${esc(campaignLink(shared.rules))}"></label>` : ''}
      </div>`;
  }

  /** What this browser holds, in one line: how many, how many on, when the last one changed. */
  function libraryLine(items) {
    const on = items.filter((it) => it.enabled).length;
    const latest = items.map((it) => String(it.s.updatedAt || '')).sort().pop();
    return `${items.length} pack${items.length === 1 ? '' : 's'}, ${on} on${latest ? `. Last changed ${esc(latest.slice(0, 10))}` : ''}.
      Export library saves all of them and their on/off settings as one file.`;
  }

  /**
   * The bar over Mine for removing several packs: a button that starts
   * selecting, then an All shown box, the count, and Remove. The counts are
   * filled by syncPicks.
   */
  function pickBar() {
    if (!picking) return '<button data-pick-start title="Tick packs or publishers, then remove them together.">Select packs to remove</button>';
    return `<label class="sw"><input type="checkbox" data-pick-all> All shown</label>
      <span class="d" data-pick-count></span>
      ${confirmPick
    ? '<button class="danger" data-pick-confirm>Really remove <span data-pick-n></span></button><button data-pick-keep>Keep</button>'
    : '<button class="danger" data-pick-remove>Remove <span data-pick-n></span></button><button data-pick-stop>Cancel</button>'}`;
  }

  /** The ids of the local packs a scope shows (not hidden by the search or All/On/Off). */
  const shownIds = (scope) => [...scope.querySelectorAll('.row[data-id]:not([hidden])')].map((r) => r.dataset.id);

  /** Every box, count and Remove button follows `picked` and what is shown. */
  function syncPicks() {
    if (!picking) return;
    for (const box of dialog.querySelectorAll('[data-pick]')) box.checked = picked.has(box.dataset.pick);
    for (const g of dialog.querySelectorAll('details.packgroup')) {
      const box = g.querySelector('[data-pick-group]');
      if (box) markPicks(box, shownIds(g), picked);
    }
    const all = dialog.querySelector('[data-pick-all]');
    const scope = dialog.querySelector('[data-pick-scope]');
    if (all && scope) markPicks(all, shownIds(scope), picked);
    showPickCount(dialog, picked.size, ['pack', 'packs']);
  }

  /**
   * A library file, or several pack files, that would leave different packs
   * here added than replacing: the player picks one.
   */
  function choiceHtml() {
    if (!pendingImport) return '';
    const { plan, what } = pendingImport;
    const n = plan.add.length + plan.update.length + plan.unchanged.length + plan.older.length;
    const counts = [[plan.add.length, 'new'], [plan.update.length, 'changed'], [plan.unchanged.length, 'unchanged'],
      [plan.older.length, 'older than yours']].filter(([k]) => k).map(([k, w]) => `${k} ${w}`).join(', ');
    const missing = plan.missing.length;
    const older = plan.older.length;
    const replaceLine = [
      missing ? `${missing} of your packs ${missing === 1 ? 'is' : 'are'} not in it and will be removed.` : '',
      older ? `${older} older revision${older === 1 ? '' : 's'} will replace yours.` : '',
    ].filter(Boolean).join(' ');
    return `<div class="choice" data-import-choice>
        <p>${esc(what)} ${n} pack${n === 1 ? '' : 's'}: ${esc(counts)}.</p>
        <div class="pick"><button class="primary" data-import-mode="add">Add to my packs</button>
          <span>New and changed packs are imported. Your other packs stay.${older ? ' Older revisions are skipped.' : ''}</span></div>
        <div class="pick"><button class="danger" data-import-mode="replace">Replace my packs</button>
          <span>${esc(replaceLine)}</span></div>
        <div class="pick"><button data-import-mode="cancel">Cancel</button></div>
      </div>`;
  }

  const packFiltering = () => !!lower(packQuery) || packShow !== 'all';

  /*
   * The search box and the All/On/Off buttons, applied to the drawn list: a
   * row that does not match is hidden, a fold with nothing left showing goes
   * too, and while anything is being looked for every fold with a match is
   * open. With nothing looked for the folds go back to how they were left.
   */
  function applyPackFilter() {
    const words = lower(packQuery).split(/\s+/).filter(Boolean);
    const filtering = packFiltering();
    const rows = [...dialog.querySelectorAll('.row[data-find]')];
    let shown = 0;
    for (const r of rows) {
      const state = packShow === 'all' || (packShow === 'on') === !r.classList.contains('off');
      r.hidden = !(state && words.every((w) => r.dataset.find.includes(w)));
      if (!r.hidden) shown++;
    }
    for (const g of dialog.querySelectorAll('details.packgroup')) {
      const all = g.querySelectorAll('.row[data-find]').length;
      const visible = g.querySelectorAll('.row[data-find]:not([hidden])').length;
      g.hidden = !visible;
      g.open = filtering ? visible > 0 : openGroups.has(g.dataset.group);
      const count = g.querySelector('[data-group-count]');
      if (count) count.textContent = filtering ? `${visible} of ${all} shown` : count.dataset.text;
    }
    const counter = dialog.querySelector('[data-pack-count]');
    if (counter) counter.textContent = filtering ? `${shown} of ${rows.length}` : '';
    syncPicks();
  }

  /**
   * The tables a pack carries that have no form of their own, as lists to be
   * looked through: what "24 reference entries" *are*.
   *
   * Names and sources only until an entry is opened -- a wild-talent pack is
   * nine hundred entries, and their text written out up front is megabytes of
   * markup nobody asked to read. `bind` fills an entry from the draft when its
   * row is opened.
   */
  function contentLists(tables) {
    const lists = [];
    for (const key of tables) {
      const rows = draft.provides[key]?.[key];
      if (!Array.isArray(rows)) continue;
      if (key === 'catalogues') {
        rows.forEach((cat, ci) => {
          if (!cat || typeof cat !== 'object') return;
          lists.push({
            label: String(cat.kind || 'reference'), path: [key, ci],
            entries: Array.isArray(cat.entries) ? cat.entries.filter((e) => e && typeof e === 'object') : [],
          });
        });
      } else {
        lists.push({ label: key, path: [key], entries: rows.filter((e) => e && typeof e === 'object') });
      }
    }
    return lists.filter((l) => l.entries.length);
  }

  function contentsHtml(tables) {
    const sub = (e) => {
      const fields = normalizeFieldPairs(e?.fields).map(([k, v]) => `${k}: ${v}`);
      const sources = Array.isArray(e?.sources) ? e.sources.join(', ') : (e?.sources ? String(e.sources) : '');
      const facts = [e?.type, e?.level != null && e.level !== '' ? `level ${e.level}` : '', ...fields, e?.source ?? sources];
      return facts.map((x) => String(x ?? '').trim()).filter(Boolean).join(' · ');
    };
    return contentLists(tables).map((l) => `<details class="contents">
      <summary><strong>${esc(l.label)}</strong> <span class="d">${l.entries.length}</span></summary>
      ${l.entries.map((e, i) => `<details class="entry" data-entry="${esc(JSON.stringify([...l.path, i]))}">
        <summary>${esc(e?.name || '(unnamed)')} <span class="d">${esc(sub(e))}</span></summary>
        <div class="etext"></div>
      </details>`).join('')}
    </details>`).join('');
  }

  /** One entry of a contents list, by the path its row carries. */
  function entryAt(path) {
    const [key, ...rest] = path;
    const rows = draft.provides[key]?.[key];
    if (!Array.isArray(rows)) return null;
    if (rest.length === 2) {
      const entries = Array.isArray(rows[rest[0]]?.entries) ? rows[rest[0]].entries.filter((e) => e && typeof e === 'object') : [];
      return entries[rest[1]] ?? null;
    }
    return rows.filter((e) => e && typeof e === 'object')[rest[0]] ?? null;
  }

  function editorHtml() {
    const d = draft;
    const s = summarize(d);
    // Disciplines and spheres have sections of their own below; the rest of
    // the tables are big, regular and usually built by a tool, so they stay
    // JSON.
    const OWN_SECTION = new Set(['maneuvers', 'spheres']);
    const otherTables = Object.keys(d.provides).filter((k) => !OWN_SECTION.has(k));
    const otherCounts = Object.fromEntries(otherTables.map((k) => [k, s.tables[k]]));
    return `
      <h2>${draftIsNew ? 'New extension' : `Edit ${esc(d.name)}`}</h2>
      <p class="hint">A pack has a header, shared tables and blocks that a player adds to a
        character. Save stores it in this browser.</p>
      ${notice ? `<p class="ok">${esc(notice)}</p>` : ''}
      ${error ? `<p class="err">${esc(error)}</p>` : ''}
      <div class="actions" style="margin:0 0 10px">
        <button data-action="mode-form" aria-pressed="${!asJson && !paste}" ${asJson || paste ? '' : 'class="primary"'}>Form</button>
        <button data-action="mode-json" aria-pressed="${asJson}" ${asJson ? 'class="primary"' : ''}>JSON</button>
        <button data-action="mode-paste" aria-pressed="${!!paste}" ${paste ? 'class="primary"' : ''}
          title="Paste a class, race or veil from a rules page and turn it into blocks.">Paste text…</button>
      </div>
      ${paste ? pasteHtml() : asJson ? `
        <textarea rows="22" data-json spellcheck="false">${esc(jsonText)}</textarea>
      ` : `
        <div class="fields">
          <label>Name <input type="text" data-h="name" value="${esc(d.name)}" maxlength="80"></label>
          <label>Id <input type="text" data-h="id" value="${esc(d.id)}" maxlength="60" ${draftIsNew ? '' : 'readonly title="The id cannot change after saving. Importing a pack with the same id replaces this one."'} placeholder="from the name"></label>
          <label>Author <input type="text" data-h="author" value="${esc(d.author)}" maxlength="80"></label>
          <label>Source URL <input type="url" data-h="source" value="${esc(d.source)}" placeholder="where this came from"></label>
          <label>License <input type="text" data-h="license" value="${esc(d.license)}" placeholder="OGL 1.0a, CC-BY, homebrew…"></label>
          <label>Revision <input type="number" data-h="revision" value="${esc(d.revision)}" min="1" step="1"></label>
          <label class="wide">Description <textarea class="prose" rows="2" data-h="description">${esc(d.description)}</textarea></label>
        </div>

        ${disciplinesHtml()}
        ${spheresHtml()}

        <h3>Other shared tables</h3>
        <p class="hint">${otherTables.length
    ? `This pack also provides ${esc(describeSummary({ tables: otherCounts, blocks: {} }))}. Edit them in the JSON view.`
    : `A pack can also provide ${TABLE_KINDS.filter((k) => !OWN_SECTION.has(k)).map((k) => `<code>${k}</code>`).join(', ')} under <code>provides</code>. Add them in the JSON view.`}</p>

        ${contentsHtml(otherTables)}

        <h3>Blocks</h3>
        <p class="hint">Blocks are added to a character from the ⚙ tab.</p>
        ${d.blocks.map((b, i) => blockHtml(b, i)).join('') || '<p class="hint">No blocks yet.</p>'}
        <div class="actions" style="margin-top:6px">
          <select data-newkind>${Object.entries(BLOCK_KINDS).map(([k, v]) => `<option value="${k}">${esc(v.label)}</option>`).join('')}</select>
          <button data-action="add-block">+ Add block</button>
        </div>
      `}
      ${paste ? '' : `<div class="actions">
        <button class="primary" data-action="save">Save</button>
        ${confirmCancel
    ? '<button class="danger" data-action="cancel-discard">Discard changes</button><button data-action="cancel-keep">Keep editing</button>'
    : '<button data-action="cancel">Cancel</button>'}
      </div>`}`;
  }

  /* ---------------- the paste importer's two stages ---------------- */

  function pasteHtml() {
    if (paste.stage === 'text') {
      return `
        <p class="hint">Paste a structured markdown document (an <code>#</code> title over
          <code>* **Key:** value</code> entries), or a class, race, veil, sphere or maneuver copied
          from a rules page. You can paste several pages at once. You review the result before
          anything is added, and tag any text that was not recognized.</p>
        <textarea rows="16" data-paste-text placeholder="Barbarian
Source PRPG Core Rulebook pg. 31
…
Hit Die: d12.
…">${esc(paste.text)}</textarea>
        <div class="actions">
          <button class="primary" data-action="paste-read">Read it</button>
          <button data-action="pdf-pick" title="Read a PDF file. The file is not uploaded.">Read a PDF…</button>
          <button data-action="paste-cancel">Back to the form</button>
          <input type="file" accept="application/pdf,.pdf" data-pdf-file hidden>
        </div>`;
    }
    if (paste.stage === 'pdf-reading') {
      return `<p class="hint">Reading ${esc(paste.pdfName || 'the PDF')}… ${esc(paste.progress || '')}</p>
        <div class="actions"><button data-action="pdf-abort">Cancel</button></div>`;
    }
    if (paste.stage === 'pdf') return pdfHtml();
    const { result, keep, mkeep, mdisc, skeep, ssec, tags } = paste;
    const classes = result.blocks.map((b, i) => [b, i]).filter(([b, i]) => b.kind === 'class' && keep[i]);
    const races = result.blocks.map((b, i) => [b, i]).filter(([b, i]) => b.kind === 'race' && keep[i]);
    const archs = result.blocks.map((b, i) => [b, i]).filter(([b, i]) => b.kind === 'archetype' && !b.single && keep[i]);
    const detail = (b) => {
      switch (b.kind) {
        case 'class': return `d${b.hd} · ${b.bab === 1 ? 'full' : b.bab === 0.5 ? '½' : '¾'} BAB · good ${['goodFort', 'goodRef', 'goodWill'].filter((k) => b[k]).map((k) => k.slice(4)).join('/') || 'no'} save · ${b.skillRanks} ranks · ${b.classSkills.length} class skills · ${b.features.length} features (${b.features.filter((f) => f.text).length} with text)`;
        case 'race': return [b.size, b.speed && `${b.speed} ft`, Object.entries(b.abilityMods).map(([k, v]) => `${v > 0 ? '+' : ''}${v} ${k}`).join(' '), `${b.traits.length} traits`, b.languages.length && b.languages.join(', ')].filter(Boolean).join(' · ');
        case 'trait': return `${b.replaces.length ? `replaces ${b.replaces.join(', ')} · ` : ''}${b.text.slice(0, 90)}${b.text.length > 90 ? '…' : ''}`;
        case 'feature': case 'note': return `${b.text.slice(0, 110)}${b.text.length > 110 ? '…' : ''}`;
        case 'veil': return `${b.slot || 'no slot'}${b.descriptor ? ` · ${b.descriptor}` : ''} · ${b.text.slice(0, 80)}…`;
        case 'archetype': { const rep = [...new Set(b.features.flatMap((f) => f.replaces))]; const alt = [...new Set(b.features.flatMap((f) => f.alters))]; return [`for ${b.class || '?'}`, `${b.features.length} feature(s)`, rep.length ? `replaces ${rep.join(', ')}` : '', alt.length ? `alters ${alt.join(', ')}` : ''].filter(Boolean).join(' · '); }
        case 'template': return `${b.features.length} feature(s): ${b.features.map((f) => f.name).join(', ')}`;
        case 'options': return [b.class && `for ${b.class}'s ${b.feature || '?'}`, `${b.options.length} entr${b.options.length === 1 ? 'y' : 'ies'}`,
          [...new Set(b.options.map((o) => o.category).filter(Boolean))].join(', ')].filter(Boolean).join(' · ');
        case 'occupation': return [`pick ${b.picks} of ${b.skills.join(', ')}`, b.feats.length ? `feat: ${b.feats.join(' or ')}` : '', b.money].filter(Boolean).join(' · ');
        case 'package': return [b.class ? `for ${b.class}` : 'any class', b.includes.length ? `includes ${b.includes.join(', ')}` : '',
          b.grants.length ? `grants ${b.grants.join(', ')}` : '', b.features.length ? `${b.features.length} feature(s)` : ''].filter(Boolean).join(' · ');
        default: return '';
      }
    };
    const choicesFor = (l) => {
      const opts = [['skip', 'Leave it out']];
      for (const [c, i] of classes) opts.push([`class:${i}`, `Feature of ${c.name} (added with the class)`]);
      for (const [a, i] of archs) opts.push([`arch:${i}`, `Feature of the ${a.name} archetype`]);
      for (const [r, i] of races) opts.push([`race:${i}`, `Standard trait of ${r.name} (comes with the race)`]);
      opts.push(['trait', 'Alternate / optional race trait (its own block)'], ['feature', 'A feature block (in a group)'], ['note', 'A note']);
      return opts;
    };
    return `
      <div class="report">${result.report.map((l) => esc(l)).join('<br>')}${result.report.length ? '' : 'Nothing was recognized.'}</div>

      <h3>Read into blocks</h3>
      <p class="hint">Untick anything you do not want. Each ticked item becomes a block you can edit in the form.</p>
      ${result.blocks.map((b, i) => `<div class="found ${keep[i] ? '' : 'off'}">
        <label class="sw"><input type="checkbox" data-keep="${i}" ${keep[i] ? 'checked' : ''}></label>
        <span class="kind">${esc(BLOCK_KINDS[b.kind]?.label || b.kind)}</span>
        <span class="what"><strong>${esc(b.name || '(unnamed)')}</strong> <span class="d">${esc(detail(b))}</span></span>
      </div>`).join('') || '<p class="hint">Nothing.</p>'}

      ${result.spheres.length ? `
      <h3>Read into spheres</h3>
      <p class="hint">Each sphere is added to the pack's shared tables, not as a block.</p>
      ${result.spheres.map((sp, i) => `<div class="found ${skeep[i] ? '' : 'off'}">
        <label class="sw"><input type="checkbox" data-skeep="${i}" ${skeep[i] ? 'checked' : ''}></label>
        <span class="kind">${esc(sp.kind || 'sphere')}</span>
        <span class="what"><strong>${esc(sp.name || '(unnamed)')}</strong>
          <span class="d">${esc(sphereLine(sp, ssec[i]))}</span>
          <div class="secs">${sphereSections(sp).map((x) => `<label>
            <select data-ssec="${i}" data-sec="${esc(x.name)}">${SECTION_CHOICES.map(([v, label]) =>
    `<option value="${v}" ${ssec[i].get(x.name) === v ? 'selected' : ''}>${esc(label)}</option>`).join('')}</select>
            <span>${esc(x.name)}</span><i>${x.count}</i></label>`).join('')}</div></span>
      </div>`).join('')}` : ''}

      ${result.maneuvers.length ? `
      <h3>Read into disciplines</h3>
      <p class="hint">Maneuvers are added to the pack's discipline tables, not as blocks.
        Enter the discipline for each one. A discipline that is not in the pack yet is created.</p>
      ${result.maneuvers.map((m, i) => {
    const e = m.entry;
    const cells = ['type', 'action', 'range', 'target', 'duration', 'save']
      .map((k) => e[k]).filter(Boolean);
    return `<div class="found ${mkeep[i] ? '' : 'off'}">
        <label class="sw"><input type="checkbox" data-mkeep="${i}" ${mkeep[i] ? 'checked' : ''}></label>
        <span class="kind">${e.kind === 'stance' ? 'Stance' : 'Maneuver'}</span>
        <span class="what"><strong>${esc(e.name || '(unnamed)')}</strong>
          <span class="d">${esc([e.level ? `level ${e.level}` : '', ...cells].filter(Boolean).join(' · '))}${
  e.text ? esc(`: ${e.text.slice(0, 90)}${e.text.length > 90 ? '…' : ''}`) : ': no description'}</span></span>
        <input type="text" data-mdisc="${i}" value="${esc(mdisc[i])}"
          placeholder="Discipline" title="The discipline this maneuver belongs to."
          style="width:11rem"${mdisc[i] ? '' : ' class="needs"'}>
      </div>`;
  }).join('')}` : ''}

      ${catalogueCount(result) ? `<h3>Picked by name <span class="count">${catalogueCount(result)}</span></h3>
      <p class="hint">${esc(catalogueSummary(result))}. These are added to the pack's catalog tables,
        where a character can pick them by name. All of them are added.</p>` : ''}

      <h3>Not placed</h3>
      <p class="hint">${result.leftovers.length
    ? 'This text was not recognized. Choose what each part is, or leave it out.'
    : 'Everything in the paste was placed.'}</p>
      ${result.leftovers.length > LEFTOVER_LIMIT ? `<p class="err">Only the first
        ${LEFTOVER_LIMIT} of ${result.leftovers.length} are shown; the rest are left out.
        This usually means the document type was not recognized. Check the report above.</p>` : ''}
      ${result.leftovers.slice(0, LEFTOVER_LIMIT).map((l, i) => {
    const tag = tags[i];
    const split = splitChunk(l.text);
    return `<div class="left ${tag.choice === 'skip' ? 'skip' : ''}" data-left="${i}">
        <div class="top">
          <select data-tag="${i}">${choicesFor(l).map(([v, label]) => `<option value="${esc(v)}" ${tag.choice === v ? 'selected' : ''}>${esc(label)}</option>`).join('')}</select>
          ${tag.choice === 'skip' ? '' : `<input type="text" data-tagname="${i}" value="${esc(tag.name ?? split.name)}" placeholder="name" title="Name">`}
          ${tag.choice === 'feature' ? `<input type="text" data-taggroup="${i}" value="${esc(tag.group ?? (l.near?.name || ''))}" placeholder="group" title="Template group">` : ''}
          <span class="near">${l.near ? `near ${esc(l.near.name)}` : ''} · ${l.text.split('\n').length} line(s)</span>
        </div>
        <pre>${esc(l.text.length > 600 ? `${l.text.slice(0, 600)}…` : l.text)}</pre>
      </div>`;
  }).join('')}

      <div class="actions">
        <button class="primary" data-action="paste-apply">${(() => {
    const blocks = keep.filter(Boolean).length
      + tags.filter((t) => t.choice !== 'skip' && !/^(class|race|arch):/.test(t.choice)).length;
    const mans = mkeep.filter((on, i) => on && String(mdisc[i] || '').trim()).length;
    const sphs = skeep.filter(Boolean).length;
    const parts = [blocks ? `${blocks} block(s)` : '', sphs ? `${sphs} sphere(s)` : '',
      mans ? `${mans} maneuver(s)` : ''].filter(Boolean);
    return `Add ${parts.join(' and ') || 'nothing'} to the pack`;
  })()}</button>
        <button data-action="paste-back">Back to the text</button>
        <button data-action="paste-cancel">Cancel</button>
      </div>`;
  }

  /** Read the pasted text and open the review stage. */
  function pasteRead() { pasteReview(parsePaste(paste.text)); }

  /* ---------------- a PDF, by way of its sections ---------------- */

  /**
   * Read a PDF into an outline and ask what each section is.
   *
   * The library is fetched here, the first time anybody chooses a PDF, and the
   * file is read in the page: nothing is uploaded. What comes back is sections
   * of entries with no idea what the entries *are* -- see `pdf-import.js` for
   * why that cannot be worked out -- so the next screen is the question.
   */
  async function pdfRead(file) {
    const run = ++pdfRun;
    paste = { ...paste, stage: 'pdf-reading', pdfName: file.name, progress: '' };
    error = null;
    render();
    try {
      const { readPdf, outlineOf } = await import('./pdf-import.js');
      const pages = await readPdf(new Uint8Array(await file.arrayBuffer()), {
        onProgress: (n, of) => {
          if (run !== pdfRun || !paste) return;
          if (n % 5 === 0 || n === of) { paste.progress = `page ${n} of ${of}`; render(); }
        },
      });
      if (run !== pdfRun || !paste) return;
      const title = file.name.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
      const outline = outlineOf(pages, { title });
      if (!outline.sections.some((s) => s.entries.length || s.lead.length > 200)) {
        throw new Error('no text was found in it. A scanned document needs OCR first.');
      }
      // Guesses, from the headings: each one is a dropdown on the next screen.
      paste = { ...paste, stage: 'pdf', pdf: { title, outline, tags: guessTags(outline) } };
    } catch (err) {
      if (run !== pdfRun || !paste) return;
      paste = { ...paste, stage: 'text' };
      error = `Could not read ${file.name}: ${err.message}`;
    }
    if (run === pdfRun) render();
  }

  function pdfHtml() {
    const { title, outline, tags } = paste.pdf;
    const kinds = (now) => SECTION_KINDS.map(([v, label]) => `<option value="${v}"${v === now ? ' selected' : ''}>${esc(label)}</option>`).join('');
    const chosen = tags.filter((t) => t.kind !== 'skip').length;
    return `
      <p class="hint">Found <strong>${outline.sections.length}</strong> sections in the PDF. Choose what
        each section contains; the guesses come from the headings. You can review the result before anything
        is added. Tables and text around pictures may come out wrong, so check those entries.</p>
      <label class="fld"><span>Book</span>
        <input type="text" data-pdf-title value="${esc(title)}" title="Used as the source of every entry."></label>
      <div class="pdfsecs">${outline.sections.map((sec, i) => {
    const t = tags[i];
    const size = sec.entries.length
      ? `${sec.entries.length} entr${sec.entries.length === 1 ? 'y' : 'ies'}` : `${Math.round(sec.lead.length / 100) / 10}k of text`;
    const peek = sec.entries.length
      ? sec.entries.slice(0, 4).map((e) => e.heading).join(', ') + (sec.entries.length > 4 ? '…' : '')
      : sec.lead.slice(0, 110);
    return `<div class="found ${t.kind === 'skip' ? 'off' : ''}">
          <span class="kind">p. ${sec.page}</span>
          <span class="what"><strong>${esc(sec.heading)}</strong>
            <span class="d">${esc(size)}: ${esc(peek)}</span></span>
          <select data-pdf-kind="${i}">${kinds(t.kind)}</select>
          ${t.kind === 'talents' || t.kind === 'sphere' ? `<input type="text" data-pdf-sphere="${i}" value="${esc(t.sphere)}"
            placeholder="Sphere" title="The sphere these belong to" style="width:9rem"${t.sphere ? '' : ' class="needs"'}>` : ''}
          ${t.kind === 'options' ? `<input type="text" data-pdf-class="${i}" value="${esc(t.className || '')}"
            placeholder="Class" title="The class whose feature picks from these, as named in its progression table." style="width:9rem"${t.className ? '' : ' class="needs"'}>
            <input type="text" data-pdf-feature="${i}" value="${esc(t.feature || '')}"
            placeholder="${esc(sec.heading)}" title="The feature column that picks from these, e.g. “Wild Talent”. Blank uses the section heading." style="width:9rem">` : ''}
          ${t.kind === 'reference' ? `<input type="text" data-pdf-entrykind="${i}" value="${esc(t.entryKind)}"
            placeholder="${esc(sec.heading.toLowerCase())}" title="What these entries are, e.g. trait, equipment or drawback." style="width:9rem">` : ''}
        </div>`;
  }).join('')}</div>
      <div class="actions">
        <button class="primary" data-action="pdf-go" ${chosen ? '' : 'disabled'}>Read ${chosen} section${chosen === 1 ? '' : 's'}</button>
        <button data-action="paste-back">Back</button>
        <button data-action="paste-cancel">Back to the form</button>
      </div>`;
  }

  /**
   * The chosen sections, each through the reader it suits, as one result.
   *
   * A class or an archetype is a *page* and goes to `parsePaste`. Talents,
   * feats and reference entries are written out as the scraper's own document
   * and go straight to `readStructured`: the panel knows what it made, and the
   * guess `parsePaste` makes first wants three field lines, which a section
   * holding a single talent does not have.
   */
  function pdfGo() {
    const { title, outline, tags } = paste.pdf;
    pasteReview(readSections(outline, tags, { book: title, parsePaste, readStructured }));
  }

  /** What the reader found, set up for the review screen. */
  function pasteReview(result) {
    const classes = result.blocks.map((b, i) => [b, i]).filter(([b]) => b.kind === 'class');
    const races = result.blocks.map((b, i) => [b, i]).filter(([b]) => b.kind === 'race');
    const archs = result.blocks.map((b, i) => [b, i]).filter(([b]) => b.kind === 'archetype' && !b.single);
    const nearest = (l, kind, list) => {
      if (!list.length) return null;
      const hit = l.near && l.near.kind === kind ? list.find(([b]) => b.name === l.near.name) : null;
      return (hit || list[list.length - 1])[1];
    };
    const tags = result.leftovers.map((l, at) => {
      // Past what the panel will show, nothing was reviewed, so nothing lands.
      if (at >= LEFTOVER_LIMIT) return { choice: 'skip', name: null, group: null };
      let choice = l.suggest;
      if (choice === 'feature') {
        const ai = l.near?.kind === 'archetype' ? nearest(l, 'archetype', archs) : null;
        const i = ai !== null ? null : nearest(l, 'class', classes);
        choice = ai !== null ? `arch:${ai}` : i !== null ? `class:${i}` : 'feature';
      }
      if (choice === 'trait') {
        // "This racial trait replaces hardy" is an alternate: its own block,
        // not something every member of the race gets.
        const alternate = /\breplaces?\b/i.test(l.text) || /alternate racial trait/i.test(l.text);
        const i = alternate ? null : nearest(l, 'race', races);
        choice = i !== null ? `race:${i}` : 'trait';
      }
      return { choice, name: null, group: null };
    });
    paste = {
      stage: 'review',
      text: paste.text,
      result,
      keep: result.blocks.map(() => true),
      // Maneuvers are filed in the pack's discipline table rather than added
      // as blocks, so they carry their own ticks and the discipline each one
      // lands under -- which the page names, but not always.
      mkeep: result.maneuvers.map(() => true),
      mdisc: result.maneuvers.map((m) => m.discipline || ''),
      skeep: result.spheres.map(() => true),
      ssec: result.spheres.map(defaultSections),
      tags,
    };
    error = null;
    render();
  }

  /** Fold the review's decisions into the draft and go back to the form. */
  /**
   * File the maneuvers that were ticked into the pack's discipline table.
   *
   * A discipline the pack does not carry yet is made; an entry whose name is
   * already there is replaced, which is how a page re-read after a correction
   * lands rather than doubling. Returns how many went in.
   */
  function applyManeuvers() {
    const { result, mkeep, mdisc } = paste;
    let n = 0;
    result.maneuvers.forEach((m, i) => {
      const discName = String(mdisc[i] || '').trim();
      if (!mkeep[i] || !discName || !m.entry.name) return;
      const list = disciplines();
      let disc = list.find((d) => lower(d.name) === lower(discName));
      if (!disc) { disc = { name: discName, entries: [] }; list.push(disc); }
      if (!Array.isArray(disc.entries)) disc.entries = [];
      // Only the cells that were read; a blank one is the player's to fill in
      // on their sheet, and storing it empty would say the pack had answered.
      const entry = Object.fromEntries(
        Object.entries(m.entry).filter(([, v]) => v !== '' && v !== null && v !== undefined),
      );
      const at = disc.entries.findIndex((e) => lower(e.name) === lower(entry.name));
      if (at === -1) disc.entries.push(entry); else disc.entries[at] = entry;
      n++;
    });
    return n;
  }

  /**
   * File the spheres that were ticked. One the pack already has is joined
   * talent by talent (`mergeSphere`), the way two packs carrying it are
   * merged on load: a talent of the same name is the new paste's, and the
   * ones it does not mention stay. It used to replace the sphere outright.
   */
  function applySpheres() {
    const { result, skeep, ssec } = paste;
    let n = 0;
    result.spheres.forEach((sp, i) => {
      if (!skeep[i] || !sp.name) return;
      const say = ssec[i];
      // A section marked "base" becomes a base ability rather than a talent:
      // an entry is a name and its text either way, which is what both are.
      const kept = {
        ...sp,
        talents: sp.talents.filter((t) => say.get(t.group) === 'talents'),
        abilities: [
          ...sp.abilities,
          ...sp.talents.filter((t) => say.get(t.group) === 'base')
            .map((t) => ({ name: t.name, text: t.text })),
        ],
      };
      const list = spheres();
      const at = list.findIndex((x) => lower(x.name) === lower(kept.name));
      if (at === -1) list.push(kept); else list[at] = mergeSphere(list[at], kept);
      n++;
    });
    return n;
  }

  /* Feats, spells, powers and reference entries: tables, not blocks. */
  const CATALOGUE_TABLES = [['feats', 'feat'], ['spells', 'spell'], ['powers', 'power']];
  const catalogueCount = (r) => CATALOGUE_TABLES.reduce((n, [k]) => n + (r[k]?.length || 0), 0) + (r.catalogue?.length || 0);
  const catalogueSummary = (r) => [
    ...CATALOGUE_TABLES.map(([k, word]) => [r[k]?.length || 0, word]),
    [r.catalogue?.length || 0, 'reference entr'],
  ].filter(([n]) => n).map(([n, word]) => `${n} ${word}${word.endsWith('entr') ? (n === 1 ? 'y' : 'ies') : (n === 1 ? '' : 's')}`).join(', ');

  /**
   * File what a structured document held into the pack's own tables.
   *
   * The paste panel was built when a paste meant a page and a page meant
   * blocks, so a document of feats read here found its feats and then had
   * nowhere to put them -- only `scrape-pack.mjs` ever wrote these tables. A
   * PDF is mostly this kind of thing, so they are filed here the way packs
   * are merged on load (mergeTables): a later one replacing an earlier of the
   * same. A feat, spell or power is the same by name; a reference entry by its
   * name and whose it is (`catalogueEntryKey`), so two classes' options of one
   * name stay two entries rather than the second erasing the first.
   */
  function applyCatalogues() {
    const { result } = paste;
    let n = 0;
    const byName = (x) => lower(x?.name);
    const upsert = (list, item, key = byName) => {
      const at = list.findIndex((x) => key(x) === key(item));
      if (at === -1) list.push(item); else list[at] = item;
      n++;
    };
    for (const [key] of CATALOGUE_TABLES) {
      if (!result[key]?.length) continue;
      if (!draft.provides[key] || typeof draft.provides[key] !== 'object' || Array.isArray(draft.provides[key])) draft.provides[key] = {};
      if (!Array.isArray(draft.provides[key][key])) draft.provides[key][key] = [];
      for (const item of result[key]) upsert(draft.provides[key][key], item);
    }
    if (result.catalogue?.length) {
      if (!draft.provides.catalogues || typeof draft.provides.catalogues !== 'object' || Array.isArray(draft.provides.catalogues)) draft.provides.catalogues = {};
      if (!Array.isArray(draft.provides.catalogues.catalogues)) draft.provides.catalogues.catalogues = [];
      const groups = draft.provides.catalogues.catalogues;
      for (const { kind, ...entry } of result.catalogue) {
        if (!kind) continue;
        let group = groups.find((g) => lower(g.kind) === lower(kind));
        if (!group) { group = { kind, entries: [] }; groups.push(group); }
        upsert(group.entries, entry, catalogueEntryKey);
      }
    }
    return n;
  }

  function pasteApply() {
    const { result, keep, tags } = paste;
    const taken = result.blocks.map((b) => structuredClone(b));
    const extra = [];
    // Leftovers tagged onto a recognised class or race are folded into it;
    // the rest become blocks of their own, behind the recognised ones.
    result.leftovers.forEach((l, i) => {
      const tag = tags[i];
      if (tag.choice === 'skip') return;
      const split = splitChunk(l.text);
      const name = (tag.name ?? split.name).trim() || split.name;
      const m = tag.choice.match(/^(class|race|arch):(\d+)$/);
      if (m) {
        const target = taken[Number(m[2])];
        if (!target || !keep[Number(m[2])]) return;
        if (m[1] === 'class') target.features.push({ level: 1, name, text: split.text });
        else if (m[1] === 'arch') target.features.push({ name, type: split.type, text: split.text });
        else target.traits.push({ name, text: split.text });
        return;
      }
      if (tag.choice === 'trait') extra.push(normalizeBlock({ kind: 'trait', name, text: split.text }));
      else if (tag.choice === 'feature') extra.push(normalizeBlock({ kind: 'feature', name, type: split.type, text: split.text, group: (tag.group ?? (l.near?.name || '')).trim() }));
      else extra.push(normalizeBlock({ kind: 'note', name, text: split.text }));
    });
    const fresh = [...taken.filter((b, i) => keep[i]).map((b) => normalizeBlock(b)), ...extra].filter(Boolean);
    const first = draft.blocks.length;
    draft.blocks.push(...fresh);
    const filed = applyManeuvers() + applySpheres() + applyCatalogues();
    notice = null;
    error = fresh.length || filed ? null
      : 'Nothing was added. Every block was unticked and every leftover was left out.';
    // A maneuver with no discipline named has nowhere to go, and saying so is
    // better than dropping it quietly.
    const homeless = paste.result.maneuvers
      .filter((m, i) => paste.mkeep[i] && !String(paste.mdisc[i] || '').trim());
    if (homeless.length) {
      error = `${homeless.map((m) => m.entry.name).join(', ')} had no discipline, so ${homeless.length === 1 ? 'it was' : 'they were'} left out. Paste again and enter a discipline.`;
    }
    paste = null;
    openBlocks.clear();
    openDisciplines.clear();
    openEntries.clear();
    render();
    if (fresh.length) dialog.querySelector(`.block[data-block="${first}"]`)?.scrollIntoView({ block: 'start' });
    else if (filed) dialog.querySelector('.disc')?.scrollIntoView({ block: 'start' });
  }

  /* ---------------- disciplines ---------------- */

  /**
   * The discipline catalogue, as a form rather than as JSON.
   *
   * A discipline grants everything in it, so a player who writes one here is
   * writing what every character who trains it will see: the maneuvers and
   * stances by level, and for each of them the cells its card shows on the
   * sheet. Those cells are optional -- the bundled Path of War catalogue fills
   * in only the type, because the rest is a publisher's rules text -- but a
   * pack of your own homebrew has nothing to hold back.
   */
  function disciplinesHtml() {
    const raw = draft.provides.maneuvers?.disciplines;
    const list = Array.isArray(raw) ? raw : [];
    return `
      <h3>Disciplines</h3>
      <p class="hint">Each discipline appears on the Maneuvers tab under <em>Train a discipline…</em>.
        Cells you fill in here show for every character. Blank cells are filled in by each player,
        and a player's edits apply only to their character.</p>
      ${list.map((x, i) => (x && typeof x === 'object' ? disciplineHtml(x, i) : '')).join('')
        || '<p class="hint">None yet.</p>'}
      <div class="actions" style="margin-top:6px">
        <button data-action="add-discipline">+ Add discipline</button>
      </div>`;
  }

  function disciplineHtml(disc, i) {
    const open = openDisciplines.has(i);
    const entries = Array.isArray(disc.entries) ? disc.entries : [];
    const valid = entries.filter((e) => e && typeof e === 'object');
    const stances = valid.filter((e) => e.kind === 'stance').length;
    const count = [
      `${valid.length - stances} maneuver${valid.length - stances === 1 ? '' : 's'}`,
      stances ? `${stances} stance${stances === 1 ? '' : 's'}` : '',
    ].filter(Boolean).join(' · ');
    const delKey = `disc:${i}`;

    return `<div class="block disc" data-disc="${i}">
      <div class="head">
        <input type="text" data-d="${i}" data-k="name" value="${esc(disc.name || '')}"
          placeholder="Discipline name" maxlength="80" aria-label="Discipline name">
        <span class="meta">${esc(count)}</span>
        <button data-dopen="${i}" aria-expanded="${open}">${open ? 'Done' : 'Edit'}</button>
        ${confirmDelete === delKey
    ? `<button class="danger" data-dremove-confirm="${i}">Really remove</button><button data-del-cancel>Keep</button>`
    : `<button class="danger" data-dremove="${i}" title="Remove this discipline" aria-label="Remove discipline">×</button>`}
      </div>
      ${open ? `<div class="body">${entriesHtml(entries, i)}</div>` : ''}
    </div>`;
  }

  /** Its maneuvers, grouped by level the way the sheet groups them. */
  function entriesHtml(entries, di) {
    const rows = entries.map((e, ei) => [e, ei]).filter(([e]) => e && typeof e === 'object');
    const levels = [...new Set(rows.map(([e]) => Number(e.level) || 0))].sort((a, b) => a - b);
    return `<div class="ents">
      ${rows.length ? levels.map((lvl) => `
        <div class="lvl">${lvl ? `Level ${lvl}` : 'Other'}</div>
        ${rows.filter(([e]) => (Number(e.level) || 0) === lvl)
    .map(([e, ei]) => entryHtml(e, di, ei)).join('')}`).join('')
    : '<p class="hint">No maneuvers yet.</p>'}
      <div class="actions" style="margin-top:8px">
        <button data-add-entry="${di}" data-kind="maneuver">+ Add maneuver</button>
        <button data-add-entry="${di}" data-kind="stance">+ Add stance</button>
      </div>
    </div>`;
  }

  function entryHtml(e, di, ei) {
    const key = `${di}|${ei}`;
    const open = openEntries.has(key);
    const filled = MANEUVER_FIELDS.filter((f) => String(e[f.key] ?? '').trim() !== '').length;
    return `<div class="ent" data-ent="${esc(key)}">
      <div class="top">
        <input type="number" data-e="${esc(key)}" data-k="level" value="${esc(e.level ?? 0)}"
          min="0" max="9" step="1" aria-label="Level" title="Maneuver level">
        <select data-e="${esc(key)}" data-k="kind" aria-label="Maneuver or stance">
          <option value="maneuver" ${e.kind === 'stance' ? '' : 'selected'}>Maneuver</option>
          <option value="stance" ${e.kind === 'stance' ? 'selected' : ''}>Stance</option>
        </select>
        <input type="text" class="nm" data-e="${esc(key)}" data-k="name" value="${esc(e.name || '')}"
          placeholder="Name" maxlength="120" aria-label="Name">
        <button data-eopen="${esc(key)}" aria-expanded="${open}"
          title="${filled ? `${filled} of ${MANEUVER_FIELDS.length} cells filled in` : 'No cells filled in'}">${open ? 'Done' : `Cells${filled ? ` ${filled}` : ''}`}</button>
        <button class="danger" data-eremove="${esc(key)}" title="Remove">×</button>
      </div>
      ${open ? `<div class="cells"><div class="fields">${MANEUVER_FIELDS.map((f) => {
    if (f.options) {
      return `<label>${esc(f.label)}
          <select data-e="${esc(key)}" data-k="${f.key}">
            <option value="">—</option>
            ${f.options.map((o) => `<option value="${esc(o)}" ${e[f.key] === o ? 'selected' : ''}>${esc(o)}</option>`).join('')}
          </select></label>`;
    }
    if (f.lines) {
      return `<label class="wide">${esc(f.label)}
          <textarea class="prose" rows="${f.lines}" data-e="${esc(key)}" data-k="${f.key}"
            placeholder="What it does. {…} formulas work on the sheet.">${esc(e[f.key] || '')}</textarea></label>`;
    }
    return `<label>${esc(f.label)}
        <input type="text" data-e="${esc(key)}" data-k="${f.key}" value="${esc(e[f.key] || '')}"
          placeholder="${esc(f.hint || '')}"></label>`;
  }).join('')}</div>
        <div class="land">Every cell reads <code>{…}</code> formulas on the sheet, so
          <code>Close ({= 25 + 5 * floor(level / 2)} ft.)</code> keeps up with the level.</div>
      </div>` : ''}
    </div>`;
  }

  /* ---------------- spheres ---------------- */

  /**
   * The spheres a pack carries, as a list rather than a form.
   *
   * A sphere is forty talents deep and arrives whole off a wiki page, so
   * there is nothing here worth typing by hand -- **Paste text…** is how one
   * gets in. What the list is for is seeing what a pack holds and taking a
   * sphere back out, with the tags its talents carry summarised because that
   * is the part anything downstream will want to filter on.
   */
  /**
   * What each section of a scraped sphere page is, and what to do with it.
   *
   * A wiki puts more than a sphere on a sphere's page -- Enhancement's has
   * its 48 talents, then 47 feats, an archetype, and a page of special
   * abilities -- and a scraper reading it faithfully brings back all of it
   * under whatever section heading it last saw. Nothing in the text reliably
   * says which is which: filtering on a name ending in "Talents" would keep
   * the 59 of Enhancement's bled section and reject all 47 of Open Hand's,
   * which are legitimately under "Sweep".
   *
   * So the player says, once per section, in the place this importer already
   * asks them things. Three answers, because there are three kinds of thing
   * on those pages: the sphere's talents, the base abilities taking the
   * sphere grants, and everything that is neither.
   */
  const SECTION_CHOICES = [
    ['talents', 'Talents'],
    ['base', 'Base abilities'],
    ['skip', 'Leave out'],
  ];

  /** Each section of a parsed sphere, in page order, with how many it holds. */
  function sphereSections(sp) {
    const out = new Map();
    for (const t of sp.talents || []) out.set(t.group, (out.get(t.group) || 0) + 1);
    return [...out].map(([name, count]) => ({ name, count }));
  }

  /**
   * What each section starts as. A name ending in "Talents" is talents; a page
   * whose sections say nothing either way (Open Hand's are all "Sweep") is
   * taken at its word and kept, since rejecting everything is never the answer.
   */
  function defaultSections(sp) {
    const found = sphereSections(sp);
    const named = found.filter((x) => /talents?$/i.test(x.name));
    return new Map(found.map((x) => [x.name,
      named.length ? (named.includes(x) ? 'talents' : 'skip') : 'talents']));
  }

  /**
   * A sphere in one line: what it holds, then the **rules** tags its talents
   * carry. Sources are counted rather than listed -- a scraper's are full
   * book citations, and thirty of them buried the tags a reader came for.
   */
  function sphereLine(sp, sections = null) {
    if (!sp || typeof sp !== 'object') return '';
    const allTalents = Array.isArray(sp.talents) ? sp.talents.filter((t) => t && typeof t === 'object') : [];
    const talents = sections
      ? allTalents.filter((t) => sections.get(t.group) === 'talents')
      : allTalents;
    const base = (Array.isArray(sp.abilities) ? sp.abilities.filter((a) => a && typeof a === 'object').length : 0)
      + (sections ? allTalents.filter((t) => sections.get(t.group) === 'base').length : 0);
    const wordsOf = (v) => (Array.isArray(v) ? v : (v ? [v] : [])).map((x) => String(x ?? '').trim()).filter(Boolean);
    const groups = [...new Set(talents.map((t) => t.group).filter(Boolean))];
    const tags = [...new Set(talents.flatMap((t) => wordsOf(t.tags)))];
    const sourced = talents.filter((t) => wordsOf(t.sources).length).length;
    return [
      base ? `${base} base abilit${base === 1 ? 'y' : 'ies'}` : '',
      `${talents.length} talent${talents.length === 1 ? '' : 's'}`,
      groups.length ? groups.join(', ') : '',
      sourced ? `${sourced} sourced` : '',
      tags.length ? `tags: ${tags.join(', ')}` : '',
    ].filter(Boolean).join(' · ');
  }

  function spheresHtml() {
    const raw = draft.provides.spheres?.spheres;
    const list = Array.isArray(raw) ? raw : [];
    const valid = list.filter((sp) => sp && typeof sp === 'object');
    if (!valid.length) {
      return `<h3>Spheres</h3>
        <p class="hint">No spheres yet. Use <strong>Paste text…</strong> to read a sphere from its
          rules page.</p>`;
    }
    return `<h3>Spheres</h3>
      <p class="hint">Paste a sphere's page again to merge or update it.</p>
      ${list.map((sp, i) => {
    if (!sp || typeof sp !== 'object') return '';
    const delKey = `sphere:${i}`;
    return `<div class="block" data-sphere="${i}">
        <div class="head">
          <span class="kind">${esc(sp.kind || 'sphere')}</span>
          <span class="title">${esc(sp.name || '(unnamed)')}</span>
          ${confirmDelete === delKey
      ? `<button class="danger" data-sremove-confirm="${i}">Really remove</button><button data-del-cancel>Keep</button>`
      : `<button class="danger" data-sremove="${i}" title="Remove this sphere" aria-label="Remove sphere">×</button>`}
        </div>
        <div class="land">${esc(sphereLine(sp))}</div>
      </div>`;
  }).join('')}`;
  }

  function blockHtml(b, i) {
    const open = openBlocks.has(i);
    const kind = BLOCK_KINDS[b.kind];
    const delKey = `block:${i}`;
    return `<div class="block" data-block="${i}">
      <div class="head">
        <span class="kind">${esc(kind.label)}</span>
        <span class="title">${esc(b.name || '(unnamed)')}</span>
        <button data-bmove="${i}" data-dir="-1" ${i === 0 ? 'disabled' : ''} title="Move up" aria-label="Move up">↑</button>
        <button data-bmove="${i}" data-dir="1" ${i === draft.blocks.length - 1 ? 'disabled' : ''} title="Move down" aria-label="Move down">↓</button>
        <button data-bopen="${i}" aria-expanded="${open}">${open ? 'Done' : 'Edit'}</button>
        ${confirmDelete === delKey
    ? `<button class="danger" data-bremove-confirm="${i}">Really remove</button><button data-del-cancel>Keep</button>`
    : `<button class="danger" data-bremove="${i}" title="Remove this block" aria-label="Remove block">×</button>`}
      </div>
      ${open ? `<div class="body">${blockFormHtml(b, i)}<div class="land">Adds to: ${esc(kind.lands)}.</div></div>` : ''}
    </div>`;
  }

  const F = (i, key, label, value, { type = 'text', wide = false, ph = '', extra = '' } = {}) => `
    <label class="${wide ? 'wide' : ''}">${esc(label)}
      <input type="${type}" data-b="${i}" data-k="${key}" value="${esc(value ?? '')}" placeholder="${esc(ph)}" ${extra}></label>`;
  const A = (i, key, label, value, rows = 3, ph = '', prose = true) => `
    <label class="wide">${esc(label)}
      <textarea class="${prose ? 'prose' : ''}" rows="${rows}" data-b="${i}" data-k="${key}" placeholder="${esc(ph)}">${esc(value ?? '')}</textarea></label>`;
  const C = (i, key, label, on) => `
    <label class="check"><input type="checkbox" data-b="${i}" data-k="${key}" ${on ? 'checked' : ''}> ${esc(label)}</label>`;

  const typeSelect = (key, current) => `<select class="ty" data-bi="${esc(key)}" data-ik="type" aria-label="Ability type">
    <option value="" ${!current ? 'selected' : ''}>—</option>
    ${['Ex', 'Su', 'Sp'].map((t) => `<option value="${t}" ${current === t ? 'selected' : ''}>${t}</option>`).join('')}
  </select>`;

  function archSwapSummary(b) {
    const rep = [...new Set((b.features || []).flatMap((f) => f.replaces || []))].map((k) => `replaces ${k}`);
    const alt = [...new Set((b.features || []).flatMap((f) => f.alters || []))].map((k) => `alters ${k}`);
    return `Read from features: ${rep.concat(alt).join(' · ') || 'none'}.`;
  }

  /** Structured row list for multiline block items (features, traits, options). */
  function blockItemsHtml(b, bi, { label, items, kind, addLabel }) {
    const rows = (Array.isArray(items) ? items : []).map((it, ii) => {
      const key = `${bi}|${ii}`;
      const open = openBlockItems.has(key);
      const hasText = String(it?.text ?? '').trim() !== '';
      const hasExtras = kind === 'archetype'
        ? hasText || (it.replaces?.length > 0) || (it.alters?.length > 0) || (it.options?.length > 0)
        : kind === 'options'
          ? hasText || !!it.category || !!it.source || (it.replaces?.length > 0)
          : hasText;
      const detailLabel = kind === 'archetype' || kind === 'options'
        ? (open ? 'Done' : (hasExtras ? 'Details *' : 'Details'))
        : (open ? 'Done' : (hasText ? 'Text *' : 'Text'));
      return `<div class="ent" data-bi-row="${esc(key)}">
        <div class="top">
          ${kind === 'class' || kind === 'archetype' || kind === 'package'
    ? `<input type="number" data-bi="${esc(key)}" data-ik="level" value="${esc(it.level ?? 1)}" min="1" max="20" step="1" aria-label="Level" title="Level">` : ''}
          ${kind === 'archetype' || kind === 'template' || kind === 'package' || kind === 'options'
    ? typeSelect(key, it.type || '') : ''}
          <input type="text" class="nm" data-bi="${esc(key)}" data-ik="name" value="${esc(it.name || '')}" placeholder="Name" aria-label="Name">
          ${kind === 'options'
    ? `<input type="number" data-bi="${esc(key)}" data-ik="minLevel" value="${esc(it.minLevel ?? '')}" min="1" max="20" step="1" placeholder="Lvl" aria-label="Minimum level" title="Minimum level">` : ''}
          <button data-bi-open="${esc(key)}" aria-expanded="${open}">${detailLabel}</button>
          <button class="danger" data-bi-remove="${esc(key)}" title="Remove" aria-label="Remove">×</button>
        </div>
        ${open ? `<div class="cells"><div class="fields">
          ${kind === 'options' ? `
            <label>Category <input type="text" data-bi="${esc(key)}" data-ik="category" value="${esc(it.category || '')}" placeholder="optional"></label>
            <label>Source <input type="text" data-bi="${esc(key)}" data-ik="source" value="${esc(it.source || '')}" placeholder="book and page"></label>
            <label class="wide">Replaces <input type="text" data-bi="${esc(key)}" data-ik="replaces" value="${esc((it.replaces || []).join(', '))}" placeholder="option names removed (read from text if blank)"></label>
          ` : ''}
          <label class="wide">Text <textarea class="prose" rows="4" data-bi="${esc(key)}" data-ik="text" placeholder="Rules text (multiline supported)">${esc(it.text || '')}</textarea></label>
          ${kind === 'archetype' ? `
            <label>Replaces <input type="text" data-bi="${esc(key)}" data-ik="replaces" value="${esc((it.replaces || []).join(', '))}" placeholder="read from text if blank"></label>
            <label>Alters <input type="text" data-bi="${esc(key)}" data-ik="alters" value="${esc((it.alters || []).join(', '))}" placeholder="read from text if blank"></label>
            ${it.options?.length ? `<p class="hint" style="grid-column:1/-1;margin:0">Includes ${it.options.length} option menu ${it.options.length === 1 ? 'entry' : 'entries'} (preserved when editing).</p>` : ''}
          ` : ''}
        </div></div>` : ''}
      </div>`;
    }).join('');
    return `<div class="sublist">
      <div class="subhead">${esc(label)} <span class="d">${(items || []).length}</span></div>
      <div class="ents">
        ${rows || '<p class="hint">None yet.</p>'}
        <div class="actions" style="margin-top:6px">
          <button data-bi-add="${bi}">${esc(addLabel)}</button>
        </div>
      </div>
    </div>`;
  }

  function blockFormHtml(b, i) {
    switch (b.kind) {
      case 'class':
        return `<div class="fields">
          ${F(i, 'name', 'Class name', b.name)}
          ${F(i, 'hd', 'Hit die (d)', b.hd, { type: 'number', extra: 'min="4" max="12" step="2"' })}
          <label>Base attack
            <select data-b="${i}" data-k="bab">
              <option value="1" ${b.bab === 1 ? 'selected' : ''}>Full (+1/level)</option>
              <option value="0.75" ${b.bab === 0.75 ? 'selected' : ''}>3/4</option>
              <option value="0.5" ${b.bab === 0.5 ? 'selected' : ''}>1/2</option>
            </select></label>
          ${F(i, 'skillRanks', 'Skill ranks / level', b.skillRanks, { type: 'number', extra: 'min="0" max="10"' })}
          ${C(i, 'goodFort', 'Good Fortitude', b.goodFort)}
          ${C(i, 'goodRef', 'Good Reflex', b.goodRef)}
          ${C(i, 'goodWill', 'Good Will', b.goodWill)}
          ${F(i, 'archetypes', 'Archetypes', b.archetypes, { wide: true, ph: 'optional' })}
          ${F(i, 'classSkills', 'Class skills', b.classSkills.join(', '), { wide: true, ph: 'Acrobatics, Climb, Craft, … (comma-separated; ticked on the Skills tab when added)' })}
          ${F(i, 'systems', 'Systems', (b.systems || []).join(', '), { wide: true, ph: 'optional, e.g. path-of-war, spheres-of-power, psionics, akashic' })}
          ${blockItemsHtml(b, i, { label: 'Features by level', items: b.features, kind: 'class', addLabel: '+ Add feature' })}
          ${A(i, 'text', 'Description', b.text, 3, 'flavor, role, alignment (free text)')}
          ${F(i, 'source', 'Source', b.source, { wide: true, ph: 'book and page, or a URL' })}
        </div>`;
      case 'race':
        return `<div class="fields">
          ${F(i, 'name', 'Race', b.name)}
          ${F(i, 'size', 'Size', b.size, { ph: 'Medium' })}
          ${F(i, 'speed', 'Base speed', b.speed ?? '', { type: 'number', extra: 'min="0" step="5"' })}
          <label class="wide">Ability modifiers
            <span class="abil">${ABILITIES.map((ab) => `<label>${ab}<input type="number" data-b="${i}" data-k="abilityMods.${ab}" value="${esc(b.abilityMods[ab] || 0)}" step="1"></label>`).join('')}</span></label>
          ${blockItemsHtml(b, i, { label: 'Racial traits', items: b.traits, kind: 'race', addLabel: '+ Add trait' })}
          ${F(i, 'languages', 'Languages', b.languages.join(', '), { wide: true, ph: 'Common, Dwarven' })}
          ${A(i, 'text', 'Description', b.text, 3)}
          ${F(i, 'source', 'Source', b.source, { wide: true })}
        </div>`;
      case 'trait':
        return `<div class="fields">
          ${F(i, 'name', 'Trait name', b.name)}
          ${F(i, 'race', 'Race', b.race, { ph: 'Dwarf' })}
          ${F(i, 'replaces', 'Replaces', b.replaces.join(', '), { wide: true, ph: 'hatred, stonecunning: the standard traits it replaces (read from the text if blank)' })}
          ${A(i, 'text', 'Text', b.text, 3)}
          ${F(i, 'source', 'Source', b.source, { wide: true })}
        </div>`;
      case 'feature':
        return `<div class="fields">
          ${F(i, 'name', 'Feature name', b.name)}
          <label>Type <select data-b="${i}" data-k="type">
            <option value="" ${!b.type ? 'selected' : ''}>—</option>
            ${['Ex', 'Su', 'Sp'].map((t) => `<option ${b.type === t ? 'selected' : ''}>${t}</option>`).join('')}
          </select></label>
          ${F(i, 'group', 'Group (template) it joins', b.group, { ph: 'e.g. Barbarian (created if missing)' })}
          ${A(i, 'text', 'Text', b.text, 5)}
          ${F(i, 'source', 'Source', b.source, { wide: true })}
        </div>`;
      case 'template':
        return `<div class="fields">
          ${F(i, 'name', 'Group name', b.name)}
          ${blockItemsHtml(b, i, { label: 'Features', items: b.features, kind: 'template', addLabel: '+ Add feature' })}
          ${A(i, 'text', 'Description', b.text, 2)}
          ${F(i, 'source', 'Source', b.source, { wide: true })}
        </div>`;
      case 'tracker':
        return `<div class="fields">
          ${F(i, 'name', 'Tracker name', b.name)}
          ${F(i, 'maxFormula', 'Maximum (number or formula)', b.maxFormula, { ph: '4 + con.mod + (level - 1) * 2' })}
          ${F(i, 'minFormula', 'Minimum', b.minFormula ?? '', { ph: 'blank = 0' })}
          ${F(i, 'refresh', 'Refresh', b.refresh, { ph: 'per day, per encounter, …' })}
          ${A(i, 'text', 'Note', b.text, 2)}
          ${F(i, 'source', 'Source', b.source, { wide: true })}
        </div>`;
      case 'veil':
        return `<div class="fields">
          ${F(i, 'name', 'Veil name', b.name)}
          ${F(i, 'slot', 'Chakra slot', b.slot, { ph: 'Hands, Feet, Head, Headband, Neck, Shoulders, Chest, Body, Belt, Wrists, Ring…' })}
          ${F(i, 'descriptor', 'Descriptor', b.descriptor, { ph: 'Enhanced (katana), Aura…' })}
          ${A(i, 'text', 'Text (shaping, Essence, Chakra Bind)', b.text, 8, 'What the veil does; {name = expr} formulas resolve on the card')}
          ${F(i, 'source', 'Source', b.source, { wide: true })}
        </div>`;
      case 'archetype':
        return `<div class="fields">
          ${F(i, 'name', 'Archetype name', b.name)}
          ${F(i, 'class', 'Class it applies to', b.class, { ph: 'Legendary Samurai' })}
          ${F(i, 'stacksWith', 'Can be combined with', b.stacksWith.join(', '), { wide: true, ph: 'names of archetypes it may overlap with (read from the text if blank)' })}
          ${blockItemsHtml(b, i, { label: 'Features', items: b.features, kind: 'archetype', addLabel: '+ Add feature' })}
          ${A(i, 'text', 'Description', b.text, 2)}
          ${F(i, 'source', 'Source', b.source, { wide: true })}
          <p class="hint" data-arch-swaps="${i}" style="grid-column:1/-1;margin:0">${esc(archSwapSummary(b))}</p>
        </div>`;
      case 'options':
        return `<div class="fields">
          ${F(i, 'name', 'Menu name', b.name, { ph: 'Legendary Samurai Iaijutsu Technique' })}
          ${F(i, 'class', 'Class it is for', b.class, { ph: 'Legendary Samurai' })}
          ${F(i, 'feature', 'Feature that picks from it', b.feature, { ph: 'Iaijutsu Technique: a column of this name picks from the menu' })}
          ${blockItemsHtml(b, i, { label: 'Entries', items: b.options, kind: 'options', addLabel: '+ Add option' })}
          ${A(i, 'text', 'About these options', b.text, 2, 'what the menu is, a condition its entries use')}
          ${F(i, 'source', 'Source', b.source, { wide: true })}
        </div>`;
      case 'note':
        return `<div class="fields">
          ${F(i, 'name', 'Title', b.name)}
          ${A(i, 'text', 'Body', b.text, 6)}
        </div>`;
      case 'occupation':
        return `<div class="fields">
          ${F(i, 'name', 'Occupation', b.name)}
          ${F(i, 'picks', 'Skills to pick', b.picks)}
          ${F(i, 'skills', 'Skills offered', b.skills.join(', '), { wide: true, ph: 'Acrobatics, Climb, Profession (sailor), Knowledge (any)' })}
          ${F(i, 'feats', 'Bonus feats to choose from', b.feats.join(', '), { wide: true, ph: 'blank: no bonus feat' })}
          ${F(i, 'money', 'Starting money', b.money, { ph: '3d4 × 10 gp' })}
          ${F(i, 'alignment', 'Alignment', b.alignment, { ph: 'Any' })}
          ${A(i, 'text', 'Text', b.text, 3)}
          ${F(i, 'source', 'Source', b.source, { wide: true })}
        </div>`;
      case 'package':
        return `<div class="fields">
          ${F(i, 'name', 'Package name', b.name)}
          ${F(i, 'class', 'Class it belongs to', b.class, { ph: 'blank: any class may take it' })}
          ${A(i, 'text', 'Text', b.text, 3, 'What it includes and grants is read from this when the boxes below are blank.')}
          ${F(i, 'includes', 'Includes', b.includes.join(', '), { wide: true, ph: 'bravery, weapon training, bonus feats@6 (@ marks one level\'s grant)' })}
          ${F(i, 'grants', 'Grants', b.grants.join(', '), { wide: true, ph: 'spellcasting, manifesting, spherecasting, initiating, combat training' })}
          ${blockItemsHtml(b, i, { label: 'Own features (a package of no class)', items: b.features, kind: 'package', addLabel: '+ Add feature' })}
          ${F(i, 'source', 'Source', b.source, { wide: true })}
        </div>`;
      default:
        return '';
    }
  }

  /* ---------------- events ---------------- */

  function bind() {
    const q = (sel) => dialog.querySelector(sel);
    const qa = (sel) => [...dialog.querySelectorAll(sel)];

    if (view === 'list') {
      qa('[data-toggle]').forEach((el) => el.addEventListener('change', async () => {
        /*
         * The store is what says which packs are on, so the switch follows it
         * rather than the other way round: on a write that does not go
         * through, `render()` draws the checkbox back where the store still
         * has it, and the line below says why it moved back.
         */
        try {
          await runtime.store?.setEnabled(el.dataset.toggle, el.checked, { bundled: el.dataset.bundled === 'true' });
          notice = null; error = null;
        } catch (err) {
          notice = null;
          error = `Could not switch that pack: ${err.message}`;
        }
        runtime.refresh();
        render();
      }));
      qa('[data-edit]').forEach((el) => el.addEventListener('click', () => {
        const doc = runtime.store?.read(el.dataset.edit);
        if (doc) startEdit(doc, false);
      }));
      qa('[data-copy]').forEach((el) => el.addEventListener('click', () => {
        const src = runtime.bundled.find((e) => e.id === el.dataset.copy);
        if (!src) return;
        const copy = normalizeExtension({ ...structuredClone(src), id: `${src.id}-mine`, name: `${src.name} (mine)`, revision: 1, createdAt: '', updatedAt: '' });
        /*
         * A pack the deployment carries is fetched and held in memory; a copy
         * of it is written into this browser. For a catalogue of any size that
         * is the whole difference between costing nothing and not fitting, and
         * the place to say so is here rather than at a Save that fails after
         * the editing is done.
         */
        startEdit(copy, true, copyCost(copy));
      }));
      qa('[data-export]').forEach((el) => el.addEventListener('click', () => {
        const id = el.dataset.export;
        const doc = el.dataset.bundled === 'true' ? runtime.bundled.find((e) => e.id === id) : runtime.store?.read(id);
        if (doc) download(doc);
      }));
      qa('[data-remove]').forEach((el) => el.addEventListener('click', () => { confirmRemove = el.dataset.remove; render(); }));

      // Selecting packs to remove. A tick changes no markup, only the boxes
      // and counts (syncPicks), so the list does not jump under the pointer.
      const endPicking = () => { picking = false; picked.clear(); confirmPick = false; };
      q('[data-pick-start]')?.addEventListener('click', () => {
        picking = true; picked.clear(); confirmPick = false; confirmRemove = null;
        render();
        q('[data-pick-scope]')?.scrollIntoView({ block: 'start' });
      });
      q('[data-pick-stop]')?.addEventListener('click', () => { endPicking(); render(); });
      qa('[data-pick]').forEach((box) => box.addEventListener('change', () => {
        if (box.checked) picked.add(box.dataset.pick); else picked.delete(box.dataset.pick);
        syncPicks();
      }));
      const pickShown = (box, scope) => { setPicks(picked, shownIds(scope), box.checked); syncPicks(); };
      qa('[data-pick-group]').forEach((box) => box.addEventListener('change', () => pickShown(box, box.closest('details.packgroup'))));
      q('[data-pick-all]')?.addEventListener('change', (e) => pickShown(e.target, q('[data-pick-scope]')));
      q('[data-pick-remove]')?.addEventListener('click', () => { confirmPick = true; render(); });
      q('[data-pick-keep]')?.addEventListener('click', () => { confirmPick = false; render(); });
      q('[data-pick-confirm]')?.addEventListener('click', async () => {
        const ids = [...picked];
        try {
          if (!runtime.store) throw new Error('Browser storage is unavailable.');
          await runtime.store.remove(ids);
          notice = `Removed ${ids.length} pack${ids.length === 1 ? '' : 's'} from this browser.`; error = null;
        } catch (err) {
          notice = null;
          error = `Could not remove those packs: ${err.message}`;
        }
        runtime.refresh();
        endPicking();
        render();
      });

      // Add or Replace, for a library or several files imported at once.
      qa('[data-import-mode]').forEach((el) => el.addEventListener('click', () => {
        const waiting = pendingImport;
        if (!waiting) return;
        if (el.dataset.importMode === 'cancel') {
          pendingImport = null; notice = 'Import canceled.'; error = null;
          render(); return;
        }
        finishBatch(waiting, el.dataset.importMode === 'replace');
      }));
      q('[data-remove-cancel]')?.addEventListener('click', () => { confirmRemove = null; render(); });
      qa('[data-remove-confirm]').forEach((el) => el.addEventListener('click', async () => {
        const id = el.dataset.removeConfirm;
        const row = runtime.store?.list().find((e) => e.id === id);
        try {
          if (!runtime.store) throw new Error('Browser storage is unavailable.');
          await runtime.store.remove(id);
          notice = `Removed ${row?.name || 'the pack'} from this browser.`; error = null;
        } catch (err) {
          notice = null;
          error = `Could not remove ${row?.name || 'the pack'}: ${err.message}`;
        }
        runtime.refresh();
        confirmRemove = null;
        render();
      }));
      const find = q('[data-pack-find]');
      find?.addEventListener('input', () => { packQuery = find.value; applyPackFilter(); });
      qa('[data-pack-show]').forEach((el) => el.addEventListener('click', () => {
        packShow = el.dataset.packShow;
        qa('[data-pack-show]').forEach((b) => {
          b.setAttribute('aria-pressed', String(b === el));
          b.classList.toggle('primary', b === el);
        });
        applyPackFilter();
      }));
      // A fold opened or shut by hand is remembered; one opened by a search is not.
      qa('details.packgroup').forEach((g) => g.addEventListener('toggle', () => {
        if (packFiltering()) return;
        if (g.open) openGroups.add(g.dataset.group); else openGroups.delete(g.dataset.group);
      }));
      qa('[data-group-switch]').forEach((el) => el.addEventListener('click', async (e) => {
        e.preventDefault();   // a button in a fold's heading would fold it as well
        const on = el.dataset.groupSwitch === 'on';
        const switches = [...el.closest('details.packgroup').querySelectorAll('.row:not([hidden]) [data-toggle]')];
        if (!switches.length) return;
        try {
          await runtime.store?.setEnabled(switches.map((s) => s.dataset.toggle), on, { bundled: switches[0].dataset.bundled === 'true' });
          notice = `Switched ${on ? 'on' : 'off'} ${switches.length} pack${switches.length === 1 ? '' : 's'}.`;
          error = null;
        } catch (err) {
          notice = null;
          error = `Could not switch those packs: ${err.message}`;
        }
        runtime.refresh();
        render();
      }));
      applyPackFilter();
      q('[data-action="new"]')?.addEventListener('click', () => startEdit(blankExtension({ name: 'My extension' }), true));
      q('[data-action="import"]')?.addEventListener('click', () => q('[data-file]').click());
      q('[data-action="export-library"]')?.addEventListener('click', () => exportLibrary());
      // The shared campaign rules. Every open sheet takes a change at once
      // (sharedRules' change event), so nothing here touches a character.
      q('[data-rules-on]')?.addEventListener('change', (e) => {
        const before = readShared();
        const rules = before ? before.rules : (currentCharacter()?.campaign || {});
        writeShared({ on: e.target.checked, rules });
        notice = e.target.checked ? 'All characters now use the shared rules.'
          : 'Each character now uses its own rules.';
        error = null;
        render();
      });
      q('[data-action="rules-save"]')?.addEventListener('click', () => {
        const shared = readShared();
        if (!shared) return;
        downloadFile('campaign-rules.json', JSON.stringify(campaignPreset({ campaign: shared.rules }), null, 1));
      });
      q('[data-action="rules-load"]')?.addEventListener('click', () => q('[data-rules-file]')?.click());
      q('[data-action="rules-link"]')?.addEventListener('click', async () => {
        const shared = readShared();
        if (!shared) return;
        let copied = true;
        try { await navigator.clipboard.writeText(campaignLink(shared.rules)); } catch { copied = false; }
        rulesLink = true;
        notice = copied ? 'Campaign link copied. It opens the app with the shared rules.'
          : 'Select the campaign link below and copy it. It opens the app with the shared rules.';
        error = null;
        render();
        if (!copied) q('[data-rules-link]')?.select();
      });
      q('[data-rules-file]')?.addEventListener('change', async (e) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file) return;
        try {
          const rules = presetCampaign(JSON.parse(await file.text()));
          if (!rules) throw new Error('it holds no campaign rules');
          writeShared({ on: true, rules });
          notice = `Loaded campaign rules from ${file.name}. Every character without its own rules now uses them.`;
          error = null;
        } catch (err) {
          notice = null;
          error = `Could not read ${file.name}: ${err.message}`;
        }
        render();
      });
      q('[data-action="rules-reset"]')?.addEventListener('click', () => {
        writeShared({ rules: {} });
        notice = 'The shared campaign rules are reset to defaults.';
        error = null;
        render();
      });
      q('[data-file]')?.addEventListener('change', (e) => {
        // Copied out before the box is cleared: `files` is live, and clearing
        // the box (so that choosing the same files twice still fires) empties it.
        const files = [...(e.target.files || [])];
        e.target.value = '';
        if (files.length) importFiles(files);
      });
      q('[data-action="paste"]')?.addEventListener('click', () => { showPaste = !showPaste; render(); });
      q('[data-action="paste-go"]')?.addEventListener('click', () => importText(q('[data-paste]').value));
      q('[data-action="from-character"]')?.addEventListener('click', () => {
        const data = currentCharacter();
        if (!data) return;
        const name = `${data.identity?.name || 'Character'} pack`;
        const ext = blankExtension({ name });
        ext.blocks = blocksFromCharacter(data);
        ext.description = `Lifted from ${data.identity?.name || 'a character'}: classes, race, feature groups and trackers.`;
        startEdit(ext, true);
      });
      q('[data-action="close"]')?.addEventListener('click', () => dialog.close());
      return;
    }

    // editor
    q('[data-action="mode-form"]')?.addEventListener('click', () => { if (paste) { paste = null; render(); } else switchMode(false); });
    q('[data-action="mode-json"]')?.addEventListener('click', () => { if (paste) { paste = null; asJson = false; } switchMode(true); });
    q('[data-action="mode-paste"]')?.addEventListener('click', () => {
      if (paste) return;
      if (asJson) { switchMode(false); if (asJson) return; }     // a JSON that will not parse stays put
      paste = { stage: 'text', text: '', result: null, keep: [], tags: [] };
      render();
      dialog.querySelector('[data-paste-text]')?.focus();
    });
    q('[data-paste-text]')?.addEventListener('input', (e) => { paste.text = e.target.value; });
    q('[data-action="pdf-abort"]')?.addEventListener('click', () => {
      pdfRun++;
      paste = { ...paste, stage: 'text' };
      error = 'PDF reading canceled.';
      render();
    });
    q('[data-action="pdf-pick"]')?.addEventListener('click', () => q('[data-pdf-file]')?.click());
    q('[data-pdf-file]')?.addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (file) pdfRead(file);
    });
    qa('details.entry').forEach((el) => el.addEventListener('toggle', () => {
      const body = el.querySelector('.etext');
      if (!el.open || body.textContent) return;
      const e = entryAt(JSON.parse(el.dataset.entry));
      body.textContent = String(e?.text ?? e?.benefit ?? e?.description ?? '').trim() || 'No text.';
    }));
    q('[data-pdf-title]')?.addEventListener('input', (e) => { paste.pdf.title = e.target.value; });
    qa('[data-pdf-kind]').forEach((el) => el.addEventListener('change', () => { paste.pdf.tags[Number(el.dataset.pdfKind)].kind = el.value; render(); }));
    qa('[data-pdf-sphere]').forEach((el) => el.addEventListener('input', () => { paste.pdf.tags[Number(el.dataset.pdfSphere)].sphere = el.value; }));
    qa('[data-pdf-class]').forEach((el) => el.addEventListener('input', () => { paste.pdf.tags[Number(el.dataset.pdfClass)].className = el.value; }));
    qa('[data-pdf-feature]').forEach((el) => el.addEventListener('input', () => { paste.pdf.tags[Number(el.dataset.pdfFeature)].feature = el.value; }));
    qa('[data-pdf-entrykind]').forEach((el) => el.addEventListener('input', () => { paste.pdf.tags[Number(el.dataset.pdfEntrykind)].entryKind = el.value; }));
    q('[data-action="pdf-go"]')?.addEventListener('click', pdfGo);
    q('[data-action="paste-read"]')?.addEventListener('click', () => {
      if (!paste.text.trim()) { error = 'Paste something first.'; render(); return; }
      pasteRead();
    });
    q('[data-action="paste-back"]')?.addEventListener('click', () => { paste = { ...paste, stage: 'text', result: null }; error = null; render(); });
    q('[data-action="paste-cancel"]')?.addEventListener('click', () => { paste = null; error = null; render(); });
    q('[data-action="paste-apply"]')?.addEventListener('click', pasteApply);
    qa('[data-keep]').forEach((el) => el.addEventListener('change', () => { paste.keep[Number(el.dataset.keep)] = el.checked; render(); }));
    qa('[data-mkeep]').forEach((el) => el.addEventListener('change', () => { paste.mkeep[Number(el.dataset.mkeep)] = el.checked; render(); }));
    qa('[data-skeep]').forEach((el) => el.addEventListener('change', () => { paste.skeep[Number(el.dataset.skeep)] = el.checked; render(); }));
    qa('[data-ssec]').forEach((el) => el.addEventListener('change', () => {
      paste.ssec[Number(el.dataset.ssec)].set(el.dataset.sec, el.value);
      render();
    }));
    qa('[data-mdisc]').forEach((el) => el.addEventListener('input', () => { paste.mdisc[Number(el.dataset.mdisc)] = el.value; }));
    qa('[data-tag]').forEach((el) => el.addEventListener('change', () => { paste.tags[Number(el.dataset.tag)].choice = el.value; render(); }));
    qa('[data-tagname]').forEach((el) => el.addEventListener('input', () => { paste.tags[Number(el.dataset.tagname)].name = el.value; }));
    qa('[data-taggroup]').forEach((el) => el.addEventListener('input', () => { paste.tags[Number(el.dataset.taggroup)].group = el.value; }));
    q('[data-json]')?.addEventListener('input', (e) => { jsonText = e.target.value; });
    qa('[data-h]').forEach((el) => el.addEventListener('input', () => {
      const key = el.dataset.h;
      draft[key] = key === 'revision' ? Math.max(1, Math.floor(Number(el.value) || 1)) : el.value;
      if (key === 'name' && draftIsNew && !idTouched) {
        const idField = q('[data-h="id"]');
        draft.id = slugId(el.value);
        if (idField) idField.value = draft.id;
      }
      if (key === 'id') { idTouched = true; }
    }));
    qa('[data-b]').forEach((el) => el.addEventListener(el.tagName === 'SELECT' || el.type === 'checkbox' ? 'change' : 'input', () => {
      const bi = Number(el.dataset.b);
      setBlockField(bi, el.dataset.k, el.type === 'checkbox' ? el.checked : el.value);
      // The block title follows the name field without a full redraw.
      if (el.dataset.k === 'name') {
        const t = dialog.querySelector(`.block[data-block="${el.dataset.b}"] .title`);
        if (t) t.textContent = el.value || '(unnamed)';
      }
      if (el.dataset.k === 'class' && draft.blocks[bi]?.kind === 'archetype') {
        const hint = dialog.querySelector(`[data-arch-swaps="${bi}"]`);
        if (hint) hint.textContent = archSwapSummary(draft.blocks[bi]);
      }
    }));
    qa('[data-bi]').forEach((el) => el.addEventListener(el.tagName === 'SELECT' ? 'change' : 'input', () => {
      const [bi, ii] = el.dataset.bi.split('|').map(Number);
      setBlockItemField(bi, ii, el.dataset.ik, el.value);
      if (draft.blocks[bi]?.kind === 'archetype') {
        const hint = dialog.querySelector(`[data-arch-swaps="${bi}"]`);
        if (hint) hint.textContent = archSwapSummary(draft.blocks[bi]);
      }
    }));
    qa('[data-bi-open]').forEach((el) => el.addEventListener('click', () => {
      const key = el.dataset.biOpen;
      if (openBlockItems.has(key)) openBlockItems.delete(key); else openBlockItems.add(key);
      render();
    }));
    qa('[data-bi-remove]').forEach((el) => el.addEventListener('click', () => {
      const [bi, ii] = el.dataset.biRemove.split('|').map(Number);
      const list = blockItemList(draft.blocks[bi]);
      if (!list) return;
      list.splice(ii, 1);
      for (const k of [...openBlockItems]) if (k.startsWith(`${bi}|`)) openBlockItems.delete(k);
      render();
    }));
    qa('[data-bi-add]').forEach((el) => el.addEventListener('click', () => {
      const bi = Number(el.dataset.biAdd);
      const b = draft.blocks[bi];
      const list = blockItemList(b);
      if (!b || !list) return;
      const last = list[list.length - 1];
      if (b.kind === 'class') list.push({ level: Number(last?.level) || 1, name: '', text: '' });
      else if (b.kind === 'race') list.push({ name: '', text: '' });
      else if (b.kind === 'template') list.push({ name: '', type: null, text: '' });
      else if (b.kind === 'archetype') list.push({ name: '', type: null, level: Number(last?.level) || 1, text: '', replaces: [], alters: [], options: [], optionsInfo: '' });
      else if (b.kind === 'options') list.push({ name: '', type: null, category: last?.category || '', text: '', source: '', minLevel: null, replaces: [] });
      else if (b.kind === 'package') list.push({ name: '', type: null, level: Number(last?.level) || 1, text: '' });
      const idx = list.length - 1;
      openBlockItems.add(`${bi}|${idx}`);
      render();
      dialog.querySelector(`[data-bi-row="${bi}|${idx}"] input.nm`)?.focus();
    }));
    qa('[data-bopen]').forEach((el) => el.addEventListener('click', () => {
      const i = Number(el.dataset.bopen);
      if (openBlocks.has(i)) openBlocks.delete(i); else openBlocks.add(i);
      render();
    }));
    const blockHasContent = (b) => !!(b && (b.name || b.text || b.features?.length || b.traits?.length || b.options?.length));
    qa('[data-bremove]').forEach((el) => el.addEventListener('click', () => {
      const i = Number(el.dataset.bremove);
      if (blockHasContent(draft.blocks[i])) { confirmDelete = `block:${i}`; render(); return; }
      draft.blocks.splice(i, 1);
      openBlocks.clear(); openBlockItems.clear(); confirmDelete = null;
      render();
    }));
    qa('[data-bremove-confirm]').forEach((el) => el.addEventListener('click', () => {
      draft.blocks.splice(Number(el.dataset.bremoveConfirm), 1);
      openBlocks.clear(); openBlockItems.clear(); confirmDelete = null;
      render();
    }));
    qa('[data-bmove]').forEach((el) => el.addEventListener('click', () => {
      const i = Number(el.dataset.bmove);
      const to = i + Number(el.dataset.dir);
      if (to < 0 || to >= draft.blocks.length) return;
      const [b] = draft.blocks.splice(i, 1);
      draft.blocks.splice(to, 0, b);
      openBlocks.clear(); openBlockItems.clear(); confirmDelete = null;
      render();
    }));
    /* ---- disciplines ---- */
    qa('[data-d]').forEach((el) => el.addEventListener('input', () => {
      const disc = disciplines()[Number(el.dataset.d)];
      if (disc) disc[el.dataset.k] = el.value;
    }));
    qa('[data-e]').forEach((el) => el.addEventListener(el.tagName === 'SELECT' ? 'change' : 'input', () => {
      const [di, ei] = el.dataset.e.split('|').map(Number);
      const entry = disciplines()[di]?.entries?.[ei];
      if (!entry) return;
      entry[el.dataset.k] = el.dataset.k === 'level' ? Number(el.value) || 0 : el.value;
      // Moving a maneuver to another level regroups the list, and the cell
      // count on its own button changes as cells are filled in.
      if (el.dataset.k === 'level') render();
    }));
    qa('[data-dopen]').forEach((el) => el.addEventListener('click', () => {
      const i = Number(el.dataset.dopen);
      if (openDisciplines.has(i)) openDisciplines.delete(i); else openDisciplines.add(i);
      render();
    }));
    qa('[data-dremove]').forEach((el) => el.addEventListener('click', () => {
      const i = Number(el.dataset.dremove);
      const disc = disciplines()[i];
      if (disc && (disc.name || (Array.isArray(disc.entries) && disc.entries.length))) { confirmDelete = `disc:${i}`; render(); return; }
      disciplines().splice(i, 1);
      openDisciplines.clear(); openEntries.clear(); confirmDelete = null;
      render();
    }));
    qa('[data-dremove-confirm]').forEach((el) => el.addEventListener('click', () => {
      disciplines().splice(Number(el.dataset.dremoveConfirm), 1);
      openDisciplines.clear(); openEntries.clear(); confirmDelete = null;
      render();
    }));
    qa('[data-eopen]').forEach((el) => el.addEventListener('click', () => {
      const key = el.dataset.eopen;
      if (openEntries.has(key)) openEntries.delete(key); else openEntries.add(key);
      render();
    }));
    qa('[data-eremove]').forEach((el) => el.addEventListener('click', () => {
      const [di, ei] = el.dataset.eremove.split('|').map(Number);
      disciplines()[di]?.entries?.splice(ei, 1);
      openEntries.clear();
      render();
    }));
    qa('[data-sremove]').forEach((el) => el.addEventListener('click', () => {
      const i = Number(el.dataset.sremove);
      const sp = spheres()[i];
      if (sp && (sp.name || sp.talents?.length || sp.abilities?.length)) { confirmDelete = `sphere:${i}`; render(); return; }
      spheres().splice(i, 1);
      confirmDelete = null;
      render();
    }));
    qa('[data-sremove-confirm]').forEach((el) => el.addEventListener('click', () => {
      spheres().splice(Number(el.dataset.sremoveConfirm), 1);
      confirmDelete = null;
      render();
    }));
    qa('[data-del-cancel]').forEach((el) => el.addEventListener('click', () => { confirmDelete = null; render(); }));
    q('[data-action="add-discipline"]')?.addEventListener('click', () => {
      const list = disciplines();
      list.push({ name: '', entries: [] });
      openDisciplines.clear();
      openDisciplines.add(list.length - 1);
      render();
      dialog.querySelector(`.disc[data-disc="${list.length - 1}"] input`)?.focus();
    });
    qa('[data-add-entry]').forEach((el) => el.addEventListener('click', () => {
      const di = Number(el.dataset.addEntry);
      const disc = disciplines()[di];
      if (!disc) return;
      // A new one lands at the level of the last one written, which is the
      // level somebody filling in a discipline is usually still on.
      const last = disc.entries[disc.entries.length - 1];
      disc.entries.push({
        level: Number(last?.level) || 1, kind: el.dataset.kind, name: '',
        ...(el.dataset.kind === 'stance' ? { type: 'Stance' } : {}),
      });
      openEntries.clear();
      render();
      dialog.querySelector(`.ent[data-ent="${di}|${disc.entries.length - 1}"] input.nm`)?.focus();
    }));

    q('[data-action="add-block"]')?.addEventListener('click', () => {
      const kind = q('[data-newkind]').value;
      draft.blocks.push(normalizeBlock({ kind, name: '' }));
      openBlocks.clear();
      openBlocks.add(draft.blocks.length - 1);
      render();
      dialog.querySelector(`.block[data-block="${draft.blocks.length - 1}"] input`)?.focus();
    });
    q('[data-action="save"]')?.addEventListener('click', save);
    q('[data-action="cancel"]')?.addEventListener('click', () => {
      if (isDraftDirty()) { confirmCancel = true; render(); return; }
      view = 'list'; draft = null; error = null; notice = null; confirmCancel = false; confirmDelete = null; render();
    });
    q('[data-action="cancel-keep"]')?.addEventListener('click', () => { confirmCancel = false; render(); });
    q('[data-action="cancel-discard"]')?.addEventListener('click', () => {
      view = 'list'; draft = null; error = null; notice = null; confirmCancel = false; confirmDelete = null; render();
    });
  }

  /**
   * The draft's discipline list, made if it is not there yet.
   *
   * A pack carries `provides.maneuvers` only once it has a discipline in it,
   * so an empty table is never written into a pack that has no use for one.
   */
  function disciplines() {
    if (!draft.provides.maneuvers || typeof draft.provides.maneuvers !== 'object' || Array.isArray(draft.provides.maneuvers)) {
      draft.provides.maneuvers = { disciplines: [] };
    }
    if (!Array.isArray(draft.provides.maneuvers.disciplines)) {
      draft.provides.maneuvers.disciplines = [];
    }
    return draft.provides.maneuvers.disciplines;
  }

  /** The draft's sphere list, made if it is not there yet. */
  function spheres() {
    if (!draft.provides.spheres || typeof draft.provides.spheres !== 'object' || Array.isArray(draft.provides.spheres)) {
      draft.provides.spheres = { spheres: [] };
    }
    if (!Array.isArray(draft.provides.spheres.spheres)) draft.provides.spheres.spheres = [];
    return draft.provides.spheres.spheres;
  }

  /** The child item array edited by structured rows for a block, or null. */
  function blockItemList(b) {
    if (!b) return null;
    if (b.kind === 'race') return (b.traits = Array.isArray(b.traits) ? b.traits : []);
    if (b.kind === 'options') return (b.options = Array.isArray(b.options) ? b.options : []);
    if (['class', 'template', 'archetype', 'package'].includes(b.kind)) return (b.features = Array.isArray(b.features) ? b.features : []);
    return null;
  }

  /** Update one field of a structured block sub-item without losing sibling fields or newlines. */
  function setBlockItemField(bi, ii, key, value) {
    const b = draft.blocks[bi];
    const item = blockItemList(b)?.[ii];
    if (!b || !item) return;
    const splitList = (v) => String(v).split(',').map((s) => s.trim()).filter(Boolean);
    if (key === 'level') { item.level = Math.max(1, Math.min(20, Number(value) || 1)); return; }
    if (key === 'minLevel') { item.minLevel = value === '' ? null : Math.max(1, Math.min(20, Number(value) || 1)); return; }
    if (key === 'type') { item.type = value || null; return; }
    if (key === 'replaces' || key === 'alters') {
      item[key] = splitList(value);
      return;
    }
    if (key === 'text' && b.kind === 'archetype') {
      const oldSwaps = parseSwaps(item.text, b.class);
      item.text = value;
      const newSwaps = parseSwaps(value, b.class);
      // Update swaps from prose only when they were not customized away from the prior text.
      if (!item.replaces?.length || JSON.stringify(item.replaces) === JSON.stringify(oldSwaps.replaces)) item.replaces = newSwaps.replaces;
      if (!item.alters?.length || JSON.stringify(item.alters) === JSON.stringify(oldSwaps.alters)) item.alters = newSwaps.alters;
      return;
    }
    if (key === 'text' && b.kind === 'options') {
      const featureName = b.feature || b.name;
      const oldRep = parseOptionReplaces(item.text, featureName);
      item.text = value;
      if (!item.replaces?.length || JSON.stringify(item.replaces) === JSON.stringify(oldRep)) {
        item.replaces = parseOptionReplaces(value, featureName);
      }
      return;
    }
    item[key] = value;
  }

  /**
   * Write one form field into the draft block. Editing a class stat clears it
   * from `unstated` so the change applies over an existing class row.
   */
  function setBlockField(i, key, value) {
    const b = draft.blocks[i];
    if (!b) return;
    if (b.kind === 'class' && Array.isArray(b.unstated) && b.unstated.includes(key)) {
      b.unstated = b.unstated.filter((k) => k !== key);
      if (!b.unstated.length) delete b.unstated;
    }
    if (key.startsWith('abilityMods.')) {
      const ab = key.slice('abilityMods.'.length);
      const n = Number(value) || 0;
      if (n) b.abilityMods[ab] = n; else delete b.abilityMods[ab];
      return;
    }
    switch (key) {
      case 'hd': case 'skillRanks': case 'picks': b[key] = Number(value) || 0; return;
      case 'bab': b.bab = Number(value) || 0.75; return;
      case 'speed': b.speed = value === '' ? null : Number(value) || 0; return;
      case 'goodFort': case 'goodRef': case 'goodWill': b[key] = !!value; return;
      case 'type': b.type = value || null; return;
      case 'minFormula': b.minFormula = value === '' ? null : value; return;
      case 'systems': b.systems = String(value).split(',').map((s) => lower(s)).filter(Boolean); return;
      case 'classSkills': case 'languages': case 'skills': case 'feats': case 'replaces': case 'stacksWith': case 'includes': b[key] = String(value).split(',').map((s) => s.trim()).filter(Boolean); return;
      case 'grants': b.grants = normalizeBlock({ ...b, grants: String(value).split(',') }).grants; return;
      case 'features':
        if (b.kind === 'package') { b.features = parseClassFeatures(value); return; }
        if (b.kind === 'archetype') {
          const fresh = normalizeBlock({ ...b, features: parseGroupFeatures(value) });
          b.features = fresh.features;
          return;
        }
        b.features = b.kind === 'class' ? parseClassFeatures(value) : parseGroupFeatures(value);
        return;
      case 'traits': b.traits = parseNamedLines(value); return;
      case 'options': {
        const fresh = normalizeBlock({ ...b, options: parseMenuOptions(value) });
        b.options = fresh.options;
        return;
      }
      default: b[key] = value;
    }
  }

  /** Parse and validate JSON from the JSON view before normalizing into draft. */
  function parseJsonDraft(raw) {
    let doc;
    try { doc = JSON.parse(raw); } catch (err) { return { ok: false, error: `The JSON is not valid: ${err.message}.` }; }
    const verdict = inspectExtension(doc);
    if (!verdict.ok) return { ok: false, error: verdict.error };
    return { ok: true, doc: normalizeExtension(doc), warnings: verdict.warnings || [] };
  }

  function switchMode(json) {
    if (json === asJson) return;
    if (json) {
      jsonText = JSON.stringify(draft, null, 2);
      asJson = true; error = null; confirmCancel = false;
    } else {
      const checked = parseJsonDraft(jsonText);
      if (!checked.ok) {
        error = `${checked.error} Fix it, or press Cancel to discard the edit.`;
        render();
        return;
      }
      draft = checked.doc;
      notice = checked.warnings.length ? `Note: ${checked.warnings.join('; ')}.` : null;
      // Every fold is keyed by index, and the JSON may have moved them.
      openBlocks.clear();
      openBlockItems.clear();
      openDisciplines.clear();
      openEntries.clear();
      confirmDelete = null;
      confirmCancel = false;
      asJson = false; error = null;
    }
    render();
  }

  function startEdit(doc, isNew, note = null) {
    draft = normalizeExtension(doc);
    draftIsNew = isNew;
    idTouched = !isNew;
    draftSnapshot = JSON.stringify(draft);
    confirmCancel = false;
    confirmDelete = null;
    asJson = false; jsonText = ''; error = null; notice = note; paste = null;
    openBlocks.clear();
    openBlockItems.clear();
    openDisciplines.clear();
    openEntries.clear();
    view = 'edit';
    render();
    dialog.querySelector('[data-h="name"]')?.focus();
  }

  async function save() {
    let warnings = [];
    if (asJson) {
      const checked = parseJsonDraft(jsonText);
      if (!checked.ok) { error = checked.error; render(); return; }
      draft = checked.doc;
      warnings = checked.warnings;
    }
    if (!draft.name.trim()) { error = 'Enter a pack name.'; render(); return; }
    draft.id = slugId(draft.id) || slugId(draft.name);
    if (!draft.id) { error = 'The name has no letters or digits to make an id from.'; render(); return; }
    if (!runtime.store) { error = 'Browser storage is unavailable. Export the pack as JSON instead.'; render(); return; }
    if (draftIsNew && runtime.store.list().some((e) => e.id === draft.id)) {
      error = `A pack with the id “${draft.id}” already exists. Change the id, or edit that pack instead.`;
      render(); return;
    }
    if (runtime.bundled.some((e) => e.id === draft.id)) {
      error = `“${draft.id}” is the id of a bundled pack. Choose another id.`;
      render(); return;
    }
    try {
      const row = await runtime.store.save(draft, { origin: 'local' });
      runtime.refresh();
      notice = `${row.replaced ? 'Updated' : 'Saved'} ${row.name} (${describeSummary(row)}).`
        + (warnings.length ? ` Note: ${warnings.join('; ')}.` : '');
      error = null; view = 'list'; draft = null; confirmCancel = false; confirmDelete = null;
      render();
    } catch (err) {
      notice = null;
      error = err.name === 'QuotaExceededError'
        ? 'This browser is out of space. Remove a pack or a character and try again.'
        : `Could not save: ${err.message}`;
      render();
    }
  }

  /* ---------------- bringing a pack in ---------------- */

  /** What importing `lib` would do here (planLibrary against this browser). */
  function planHere(lib) {
    const store = runtime.store;
    return planLibrary(lib, {
      bundledIds: runtime.bundled.map((e) => e.id),
      local: store ? store.list() : [],
      read: (id) => (store ? store.read(id) : null),
    });
  }

  /**
   * A library: every pack it holds that is new or changed here is stored,
   * and the switches it carries are applied to the packs this browser then
   * has. `replace` also removes the local packs it does not hold and stores
   * its older revisions, so this browser ends up with the library's packs.
   * Nothing is refreshed or drawn; the caller does that once.
   */
  async function applyLibrary(lib, { replace = false } = {}) {
    const store = runtime.store;
    const plan = planHere(lib);
    const rows = [];
    const failed = plan.skipped.map((s) => `${s.id}: ${s.why}`);
    if (!replace) failed.push(...plan.older.map((o) => `${o.id}: ${o.why}`));
    if (!store) {
      failed.push('browser storage is unavailable');
      return { rows, failed, removed: 0, unchanged: 0, added: 0, updated: 0, switches: false, rules: false };
    }
    let removed = 0;
    if (replace && plan.missing.length) {
      try {
        await store.remove(plan.missing);
        removed = plan.missing.length;
      } catch (err) { failed.push(`could not remove ${plan.missing.length} packs (${err.message})`); }
    }
    const saving = [...plan.add, ...plan.update, ...(replace ? plan.older.map((o) => o.doc) : [])];
    for (const doc of saving) {
      try {
        rows.push(await store.save(doc, { origin: 'import', enabled: plan.enabled[doc.id] ?? null }));
      } catch (err) {
        failed.push(err.name === 'QuotaExceededError' ? `${doc.id}: this browser is out of space` : `${doc.id}: ${err.message}`);
        if (err.name === 'QuotaExceededError') break;
      }
    }
    const bundledIds = new Set(runtime.bundled.map((e) => e.id));
    const localIds = new Set(store.list().map((e) => e.id));
    for (const [id, on] of Object.entries(plan.enabled)) {
      try {
        if (bundledIds.has(id)) await store.setEnabled(id, on, { bundled: true });
        else if (localIds.has(id)) await store.setEnabled(id, on);
      } catch (err) { failed.push(`${id}: could not switch it (${err.message})`); }
    }
    // The campaign rules every character shares travel with the library.
    if (lib.campaignRules) writeShared(lib.campaignRules);
    return {
      rows, failed, removed, unchanged: plan.unchanged.length,
      added: rows.filter((r) => !r.replaced).length, updated: rows.filter((r) => r.replaced).length,
      switches: Object.keys(plan.enabled).length > 0, rules: !!lib.campaignRules,
    };
  }

  /** The notice for a batch: where a library came from, and what changed here. */
  function batchNotice(lib, title, r) {
    const origin = [lib.from ? `from ${lib.from}` : '', lib.exportedAt ? `exported ${String(lib.exportedAt).slice(0, 10)}` : '']
      .filter(Boolean).join(', ');
    const parts = [`${r.added} added`, `${r.updated} updated`, `${r.unchanged} unchanged`];
    if (r.removed) parts.push(`${r.removed} removed`);
    const applied = [r.switches ? 'On/off settings' : '', r.rules ? 'shared campaign rules' : ''].filter(Boolean).join(' and ');
    return `${title}${origin ? ` (${origin})` : ''}: ${parts.join(', ')}.${applied ? ` ${applied[0].toUpperCase()}${applied.slice(1)} applied.` : ''}`;
  }

  /**
   * A library file, or several files read as one (importFiles). When adding
   * it and replacing with it would leave different packs here -- packs of
   * yours it does not have, or older revisions of yours -- the player picks
   * Add or Replace first; otherwise it is added at once.
   *
   * `title` names it in the notice ("Library", "3 files"), `what` starts the
   * question ("This library has"), and `failed` is what could not be read.
   */
  async function offerBatch(lib, { title, what, failed = [] }) {
    const plan = planHere(lib);
    const waiting = { lib, title, what, failed, plan };
    if (!plan.missing.length && !plan.older.length) return finishBatch(waiting, false);
    pendingImport = waiting;
    notice = null; error = null;
    render();
    // The question sits under the dialog's heading; the Import packs button
    // that led here is at the foot.
    dialog.scrollTop = 0;
    dialog.querySelector('[data-import-mode="add"]')?.focus({ preventScroll: true });
    return { ok: true, pending: true };
  }

  async function finishBatch({ lib, title, failed }, replace) {
    pendingImport = null;
    const r = await applyLibrary(lib, { replace });
    runtime.refresh();
    const all = [...failed, ...r.failed];
    notice = batchNotice(lib, title, r);
    error = all.length
      ? `${all.length} not imported: ${all.slice(0, 6).join('; ')}${all.length > 6 ? `; and ${all.length - 6} more` : ''}.`
      : null;
    showPaste = false;
    say('ok', notice);
    if (error) say('err', error);
    render();
    return { ok: !all.length, error, library: r };
  }

  /**
   * Why a single pack file may not be stored here, or null: it has a bundled
   * pack's id, or it is an older revision of a pack this browser has. `why`
   * follows the file's name and `fix` says what to do. Several files at once
   * go through planLibrary instead, which sorts out the same two cases.
   */
  function refusal(summary) {
    if (runtime.bundled.some((e) => e.id === summary.id)) {
      return { why: `has the same id as the bundled pack “${summary.name}”`,
        fix: 'Change the "id" in the file, or copy the bundled pack and edit the copy.' };
    }
    const have = runtime.store?.list().find((e) => e.id === summary.id);
    if (olderRevision(summary, have)) {
      return { why: `is rev ${summary.revision} of “${summary.name}”, older than rev ${have.revision} in this browser`,
        fix: 'Remove the pack first to import an older revision.' };
    }
    return null;
  }

  /** "Imported X rev 2" or "Updated X from rev 2 to rev 3". */
  const importedLine = (row) => (!row.replaced ? `Imported ${row.name} rev ${row.revision}`
    : row.previousRevision !== null && row.previousRevision !== row.revision
      ? `Updated ${row.name} from rev ${row.previousRevision} to rev ${row.revision}`
      : `Updated ${row.name} rev ${row.revision}`);

  async function importDoc(doc, label = 'the pack') {
    if (looksLikeLibrary(doc)) return offerBatch(doc, { title: 'Library', what: 'This library has' });
    const verdict = inspectExtension(doc);
    if (!verdict.ok) { error = `${label}: ${verdict.error}`; notice = null; render(); return verdict; }
    const refused = refusal(verdict.summary);
    if (refused) {
      error = `${label} ${refused.why}. ${refused.fix}`;
      notice = null; render(); return { ok: false, error };
    }
    if (!runtime.store) { error = 'Browser storage is unavailable in this browser.'; notice = null; render(); return { ok: false, error }; }
    try {
      const row = await runtime.store.save(doc, { origin: 'import' });
      runtime.refresh();
      notice = `${importedLine(row)} (${describeSummary(row)}).`
        + (verdict.warnings?.length ? ` Note: ${verdict.warnings.join('; ')}.` : '');
      error = null; showPaste = false;
      say('ok', notice);
    } catch (err) {
      // The last success stays on screen beside a failure otherwise, which is
      // how "Imported All akashic veils" came to sit above "out of space".
      notice = null;
      error = err.name === 'QuotaExceededError'
        ? 'This browser is out of space. Remove a pack or a character and try again.'
        : `Could not save ${label}: ${err.message}`;
      say('err', error);
    }
    render();
    return { ok: !error, error };
  }

  async function importFile(file) {
    let doc;
    try { doc = JSON.parse(await file.text()); } catch (err) { error = `${file.name} is not valid JSON: ${err.message}`; render(); return { ok: false, error }; }
    return importDoc(doc, file.name);
  }

  /**
   * Several packs chosen at once.
   *
   * A book split into packs is a folder of them -- nine hundred, for one wiki
   * -- and choosing them one at a time through a file dialog is not a way to
   * load a folder. One file still goes the way it always has, message and
   * all. More than one are read into one library -- the packs of every file,
   * and the switches and rules of any library among them -- and imported
   * the way a library is (offerBatch), Add or Replace included. A file that
   * cannot be read is named in the notice and costs only itself.
   *
   * The tables are rebuilt once, after the last, rather than after each: a
   * refresh re-reads every stored pack, and doing that per file is what would
   * make a large folder slow.
   */
  async function importFiles(files) {
    if (files.length === 1) return importFile(files[0]);
    const failed = [];
    const lib = { format: LIBRARY_FORMAT, packs: [], enabled: {} };
    for (const file of files) {
      let doc;
      try { doc = JSON.parse(await file.text()); } catch (err) { failed.push(`${file.name} is not valid JSON`); continue; }
      if (looksLikeLibrary(doc)) {
        if (Array.isArray(doc.packs)) lib.packs.push(...doc.packs);
        if (doc.enabled && typeof doc.enabled === 'object') Object.assign(lib.enabled, doc.enabled);
        if (doc.campaignRules) lib.campaignRules = doc.campaignRules;
        continue;
      }
      const verdict = inspectExtension(doc);
      if (!verdict.ok) { failed.push(`${file.name}: ${verdict.error}`); continue; }
      lib.packs.push(doc);
    }
    return offerBatch(lib, { title: `${files.length} files`, what: `These ${files.length} files have`, failed });
  }

  function importText(text) {
    let doc;
    try { doc = JSON.parse(text); } catch (err) { error = `That is not valid JSON: ${err.message}`; render(); return { ok: false, error }; }
    return importDoc(doc, 'the pasted pack');
  }

  function download(doc) {
    downloadFile(`${doc.id || 'extension'}.json`, JSON.stringify(doc, null, 1));
  }

  /** Every local pack and every switch, as one file named for the day. */
  function exportLibrary() {
    const store = runtime.store;
    if (!store) return;
    const off = store.disabledBundled();
    const enabled = {};
    for (const e of runtime.bundled) enabled[e.id] = !off.has(e.id);
    const packs = [];
    for (const row of store.list()) {
      enabled[row.id] = row.enabled !== false;
      const doc = store.read(row.id);
      if (doc) packs.push(doc);
    }
    const lib = buildLibrary({ packs, enabled, from: globalThis.location?.host || '', campaignRules: readShared() });
    downloadFile(`extension-library-${lib.exportedAt.slice(0, 10)}.json`, JSON.stringify(lib));
    notice = `Exported ${packs.length} pack${packs.length === 1 ? '' : 's'} and their on/off settings as one library file.`;
    error = null;
    render();
  }

  return {
    open() {
      pdfRun++;
      view = 'list'; draft = null; paste = null; error = null; notice = null;
      confirmRemove = null; confirmCancel = false; confirmDelete = null;
      picking = false; picked.clear(); confirmPick = false; pendingImport = null;
      openBlockItems.clear();
      render();
      if (!dialog.open) dialog.showModal();
    },
    close() { dialog.close(); },
    importFile(file) { this.open(); return importFile(file); },
    importFiles(files) { this.open(); return importFiles([...files]); },
    importText(text) { this.open(); return importText(text); },
    importDoc(doc) { this.open(); return importDoc(doc); },
    render,
  };
}

/* ---------------- line parsers for the textareas ---------------- */

/** "3: Trap sense +1, Rage power — text" -> [{level, name, text}] one per name. */
export function parseClassFeatures(text) {
  const out = [];
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const m = line.match(/^(\d{1,2})(?:st|nd|rd|th)?\s*[:.)-]\s*(.*)$/);
    if (!m) { out.push({ level: 1, name: line, text: '' }); continue; }
    const level = Number(m[1]);
    const [names, ...rest] = m[2].split(/\s+[—–]\s+|\s+--\s+/);
    const desc = rest.join(' — ').trim();
    const list = names.split(/,\s*(?![^()]*\))/).map((s) => s.trim()).filter(Boolean);
    list.forEach((name, i) => out.push({ level, name, text: i === list.length - 1 ? desc : '' }));
  }
  return out;
}

/** "Name (Ex): text" -> {name, type, text}, one per line. */
export function parseGroupFeatures(text) {
  return parseNamedLines(text).map(({ name, text: t }) => {
    const split = splitAbilityType(name);
    return { name: split.name, type: split.type || null, text: t };
  });
}

/**
 * A menu's entries, one per line:
 *
 *   Slashes / Bloody Slash (Ex) 5+: The target takes bleed damage.
 *   Cuts / Ranged Cut (Ex): Strike at a range of 30 feet.
 *   Durable: Items the blacksmith maintains resist sundering.
 *
 * The category, the type and the level the entry asks for are each optional.
 * What an entry replaces is read from its own text, as it is off a page.
 */
export function parseMenuOptions(text) {
  return parseNamedLines(text).map(({ name, text: t }) => {
    const cut = name.lastIndexOf('/');
    const category = cut === -1 ? '' : name.slice(0, cut).trim();
    let rest = (cut === -1 ? name : name.slice(cut + 1)).trim();
    let minLevel = null;
    const lvl = rest.match(/\s+(\d{1,2})(?:st|nd|rd|th)?\+$/);
    if (lvl) { minLevel = Number(lvl[1]); rest = rest.slice(0, lvl.index).trim(); }
    const split = splitAbilityType(rest);
    return {
      name: split.name,
      type: split.type || null,
      category,
      minLevel,
      text: t,
    };
  }).filter((o) => o.name);
}

/** Those entries written back out, so the box reads as what it parses. */
export function menuOptionLines(options) {
  return (Array.isArray(options) ? options : []).map((o) => {
    const head = [o.category ? `${o.category} / ` : '', o.name, o.type ? ` (${o.type})` : '', o.minLevel ? ` ${o.minLevel}+` : ''].join('');
    return `${head}: ${String(o.text || '').replace(/\n+/g, ' ')}`;
  }).join('\n');
}

/** "Name: text" per line; a line without a colon is a name with no text. */
export function parseNamedLines(text) {
  const out = [];
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const i = line.indexOf(':');
    if (i === -1) out.push({ name: line, text: '' });
    else out.push({ name: line.slice(0, i).trim(), text: line.slice(i + 1).trim() });
  }
  return out;
}

export { looksLikeExtension, looksLikeLibrary };
