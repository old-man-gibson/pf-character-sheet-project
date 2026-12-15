/**
 * sheet-element.js -- the <character-sheet> custom element.
 *
 * Embedding contract (this is the piece meant to drop into an existing site):
 *
 *   <script type="module" src=".../sheet-element.js"></script>
 *   <character-sheet src="/characters/your-character.json"></character-sheet>
 *
 * Attributes
 *   src    URL of a character JSON document
 *   role   "player" (default) or "admin" -- admin reveals the formula audit tab
 *   published  present on a sheet the reader was sent rather than owns: hides
 *          Save, History, Import and Reset, and keeps Export JSON
 *   packs  "none" skips this browser's extension packs entirely, so the sheet
 *          shows only what the document itself carries. This is what a
 *          published view wants: a reader who happens to own the same packs
 *          would otherwise see them quietly filling in gaps that a stranger
 *          gets empty, which is the one thing a preview must not do.
 *   theme  a palette from app/js/themes.js: "dark" (default), "light",
 *          "workbench", "workbench-dark", "parchment", "slate" or "ink". The
 *          element stamps a matching scheme="light|dark" beside it.
 *   layout  "top" (default) puts the tab bar across the sheet; "side" runs it
 *          down the left, where there is room for that (780px of sheet). The
 *          rail carries a <slot name="rail"> at its top for the host's own
 *          furniture -- the app page's roster goes there.
 *   width  how much of its container the sheet takes: "100" (default), "90",
 *          "80" or "70", centred when less than all of it
 *   storage-key  localStorage key for edits; omit to disable persistence
 *   snapshot-every  changes between automatic snapshots (default 20)
 *   hotkeys  "off" stops the sheet claiming Ctrl+K on the host page (see
 *            #onDocumentKey and docs/embedding.md)
 *
 * Properties / methods
 *   .character = {...}      load a document directly, no fetch
 *   .model                  the live Character instance
 *   .toJSON()               current state, for saving server-side
 *   .audit()                every player-authored formula, as plain data
 *   .whenReady()            resolves once stored state has been reconciled
 *   .changeCount            changes between the saved version and the sheet
 *
 * Events
 *   character-change  {detail:{character, diff}}  fired on any edit
 *   tracker-change    {detail:{tracker}}
 *   character-import  {detail:{character, summary, warnings}}  a document came in through Import
 *   extension-import  {detail:{extension}}  an extension pack came in through Import;
 *                     preventDefault() to say a host page took it (see extension-manager.js)
 *
 * State is kept in three places, and `history.js` explains why each is where it
 * is: the working sheet in localStorage, the canonical saved version and the
 * snapshot history in IndexedDB. The sheet opens on the canonical version, and
 * offers to pick up anything unsaved it finds.
 *
 * Everything renders into a shadow root, so the host page's CSS and the
 * sheet's CSS cannot collide.
 */

import {
  Character, inspectDocument, deckManipulation, techniqueTitle, emptyDish,
  poolAt, poolBar, poolPip, poolStep, poolTyped, remoteAllowed, remotePlayArg, templateAt,
} from './model.js';
import { runtime as extensionRuntime } from './extension-runtime.js';
import { packageBlocks, packageId, swapPackage } from './packages.js';
import { chooseOccupation, occupationBlocks } from './occupations.js';
import { COMPANION_KINDS, COMPANION_TAB_LABELS } from './companions.js';
import {
  applyBlock, isSimpleClassList, isSimpleClassPick, looksLikeExtension, looksLikeLibrary,
  removeArchetype, removeSimpleClassRow, syncSimpleClassPick, syncSimpleTemplateName, typeArchetypes,
} from './extensions.js';
import { describePublish, publishDocument } from './publish.js';
import { SHEET_LINK, adoptSheetStyles } from './styles.js';
import {
  PALETTES, LAYOUTS, WIDTHS, DEFAULT_WIDTH, AUTO, isPalette, isLayout, isWidth, resolvePalette, schemeOf, flipped,
  readThemePrefs, writeThemePrefs, CUSTOM, CUSTOM_COLORS, customPalette, customPaletteCss, customFromPalette,
  normalizeCustom, ACTION_MARKS, ACTION_TINTS, DEFAULT_ACTION_MARKS,
  DEFAULT_ACTION_TINT, isActionMarks, isActionTint,
} from './themes.js';
import {
  awardXp, campaignPreset, campaignRules, followsShared, levelUp, presetCampaign, sameCampaign, tierUp, specialtyInPlay,
} from './model/campaign.js';
import { readShared, sharedRules, writeShared } from './shared-rules.js';
import { campaignLink } from './campaign-link.js';
import { esc, val, abilityKey, nameDatalist, portraitCss, portraitHtml } from './ui/html.js';
import * as fields from './ui/fields.js';

/*
 * How many suggestions a catalogue cell offers at once. A `<datalist>` is a
 * hint, not a browser: nobody scrolls forty of them, and the whole reason
 * these are filled on demand is that carrying 8,912 was 61 ms of every render.
 */
const DATALIST_MAX = 40;
/*
 * Pickers too long to draw whole in every render, by the `data-fill` they
 * carry: each gives a picker's full choices for the value it holds. The
 * panel draws only that value; see `#fillSelect`.
 */
const SELECT_FILLERS = {
  targets: targetChoices,
  menus: lore.columnMenuChoices,
  groupmenus: lore.groupMenuChoices,
};
/** How wide a printed page's text is, in CSS pixels: A4 less 10 mm margins (190 mm). */
const PRINT_WIDTH = 715;
/** The same, turned: A4 landscape less the margins (277 mm). */
const PRINT_WIDTH_LANDSCAPE = 1045;
import * as rows from './ui/rows.js';
import { bindDrag, half, side } from './ui/drag.js';
import { showBrackets, hideBrackets } from './ui/brackets.js';
import { bindTonguesBox } from './ui/tongues-box.js';
import { breakdownHtml, placeAt } from './ui/breakdown-popover.js';
import { talentPopHtml } from './ui/talents.js';
import { openMinionPaste } from './ui/minion-paste.js';
import { blankDraft, blankView } from './ui/view-state.js';
import { foldValue, isOpen } from './ui/folds.js';
import { colorControl } from './ui/color-control.js';
import { datalistOptions } from './ui/datalist.js';
import * as badges from './ui/badges.js';
import * as roll from './ui/roll.js';
import * as palette from './ui/palette.js';
import { OWN_CHOICE_LABEL, ownChoice, rankRows, searchListHtml, searchRowsHtml } from './ui/search-list.js';
import { formulaDrawerHtml, formulaDrawerResults } from './ui/formula-drawer.js';
import * as overview from './ui/panels/overview.js';
import { renderActionsPanel, bindActionsBuilder } from './ui/panels/actions.js';
import { bindSessionBoard } from './ui/panels/session.js';
import { bindChains } from './ui/session-chains.js';
import { sessionRollSpec } from './model/session-rolls.js';
import { blankBuff } from './model/trackers.js';
import { appendDiceText, appendListText } from './model/subsystems/cardcasting.js';
import { castPickArg, followCastPick } from './ui/cast-pick.js';
import * as combat from './ui/panels/combat.js';
import * as guile from './ui/panels/guile.js';
import { classNames } from './ui/class-select.js';
import * as monster from './monster/sheet.js';   // the monster tool's hooks; see docs/monsters.md
import * as subsystems from './ui/panels/subsystems.js';
import * as lore from './ui/panels/lore.js';
import * as admin from './ui/panels/admin.js';
import { renderGearPanel, renderCraftingPanel, targetChoices } from './ui/panels/gear.js';
import * as trackerUi from './ui/panels/trackers.js';
import { round, group, same } from './ui/format.js';
import * as prose from './ui/prose.js';
import { renderStatsPanel } from './ui/panels/stats.js';
import * as feats from './ui/panels/feats.js';
import * as techniques from './ui/panels/techniques.js';
import * as manager from './ui/panels/manager.js';
import * as wizardUi from './ui/panels/wizard.js';
import { WIZARD_TAB } from './model/wizard.js';
import { renderSkillsPanel, skillRowIndices } from './ui/panels/skills.js';
import { readColumnWidths, writeColumnWidths, applyColumnWidths, bindColumnResize } from './ui/column-widths.js';
import { fmt, GAME_SYSTEMS, SIZE_MODIFIERS, conditionInfo, savedBefore } from './rules.js';
import { analyse } from './formula.js';
import { pretty } from './formula-format.js';
import {
  workingHtml, browserHtml, myFormulasHtml, forwardedHtml, valueGroups, targetsHtml, targetGroups,
} from './formula-guide.js';
import { formulaPlace, knownPlace } from './ui/formula-places.js';
import {
  historyFor, countChanges, requestPersistence, workingKey, SNAPSHOT_EVERY, AUTO_KEEP,
} from './history.js';
import { SCHEMA_VERSION, migrateDocument, readableSchema } from './model.js';
import { downloadFile } from './download.js';
import { mythWeaversBackup } from './myth-weavers.js';
import { tabId, undoKey, readUndo, writeUndo } from './undo-store.js';
import {
  TRACKER_PALETTE, normalizeStyle, normalizeHex, isDefaultStyle, rgba, readableOn,
} from './tracker-style.js';
import { ROLL_FORMATS, DEFAULT_ROLL_FORMAT, rollSpec, rollText, weaponStrikes } from './roll20.js';

/** Which Roll20 shape the buttons copy. A player preference, so it is theirs. */
const ROLL_FORMAT_KEY = 'cs-roll20-format';

function readRollFormat() {
  try {
    const saved = globalThis.localStorage?.getItem(ROLL_FORMAT_KEY);
    if (ROLL_FORMATS.some(([key]) => key === saved)) return saved;
  } catch { /* an embed with storage blocked keeps the default */ }
  return DEFAULT_ROLL_FORMAT;
}

function writeRollFormat(format) {
  try { globalThis.localStorage?.setItem(ROLL_FORMAT_KEY, format); } catch { /* not fatal */ }
}


/**
 * The palette's three numbers: how many rows a page of results is, what one
 * costs in pixels (for PageUp/PageDown, which have to guess), and how many
 * picks it remembers. The recent list is held for the session rather than
 * saved -- one browser holds many characters, and a palette that opens on
 * somebody else's last five choices would be worse than one that opens on the
 * character's own vitals.
 */
const PALETTE_PAGE = 40;
const PALETTE_ROW_PX = 46;
const PALETTE_RECENT = 8;

const TABS = [
  ['overview', 'Overview'],
  monster.MONSTER_TAB,
  ['stats', 'Stats'],
  ['skills', 'Skills'],
  ['martial', 'Martial Spheres'],
  ['magic', 'Magic Spheres'],
  ['guile', 'Guile Spheres'],
  ['features', 'Feats & Mythic'],
  ['actions', 'Actions'],
  ['altTraining', 'Alternate Training'],
  ['gear', 'Equipment'],
  ['crafting', 'Crafting'],
  ['akashic', 'Akashic'],
  ['maneuvers', 'Maneuvers'],
  ['vancian', 'Vancian'],
  ['psionics', 'Psionics'],
  ['cardcasting', 'Cardcasting'],
  ['techniques', 'Technique List'],
  ['autoTechnique', 'AutoTechnique'],
  ['cooking', 'Auto-Cooking'],
  ['template', 'Template'],
  ...COMPANION_KINDS.map((k) => [k, COMPANION_TAB_LABELS[k]]),
  ['trackers', 'Trackers'],
  ['progression', 'Progression'],
  ['extras', 'Extras & Notes'],
  ['lore', 'Lore'],
  ['formulas', 'Formulas'],
  ['audit', 'Formula Audit'],
];

/**
 * A template card's address and places, off its `data-tdrop` / `data-tnudge`:
 * the template (its place in the character's list as a number, or a
 * companion's path), then numbers.
 */
const templateAddress = (text) => String(text || '').split('|')
  .map((v, i) => (i === 0 && !/^-?\d+$/.test(v) ? v : Number(v)));

/**
 * Tabs that are not the player's to arrange: the Formula Audit, which only an
 * admin sees, and the Formulas guide, which is help rather than character data
 * and so is always on the end of the bar where it can be found.
 */
const FIXED_TABS = new Set(['audit', 'formulas']);

/**
 * How long the breakdown panel waits before closing, in milliseconds.
 *
 * It stands 8px clear of the number it explains, and the pointer crossing that
 * gap is over the table for a frame or two. Without a pause that crossing is
 * what closes it, so the panel can be looked at but never reached -- and a
 * long breakdown has a scrollbar that has to be reachable.
 */
const BREAKDOWN_GRACE = 140;

/** The key the undo list's Clear is armed under (the view's `armedRemove`). */
const PLAY_CLEAR_ARM = 'play-undo-clear';
/** The key Unpublish is armed under (two-press delete of a published link). */
const UNPUBLISH_ARM = 'unpublish-link';

/** The modelled sub-systems: tabs whose visibility the ⚙ manager controls by key. */
const MODELLED_TAB_IDS = new Set([
  'akashic', 'maneuvers', 'vancian', 'psionics', 'cardcasting', 'template',
  'techniques', 'autoTechnique', 'cooking',
  ...COMPANION_KINDS,
]);

/**
 * Sub-systems odd enough to sit in their own corner of the manager: a deck a
 * character casts off, the technique machinery, and the iron chef's kitchen.
 * Matched by label so a worksheet named for the system lands there too.
 */
const WEIRD_TAB_LABELS = new Set(['cardcasting', 'technique list', 'autotechnique', 'auto-cooking']);
const isWeirdTab = (label) => WEIRD_TAB_LABELS.has(String(label || '').trim().toLowerCase());



/**
 * Register the shared reference tables once: the discipline catalogue, the
 * casting and manifesting tables, deck manipulations, cooking ingredients.
 *
 * None of them ship with the engine. They come from extension packs -- the
 * ones a deployment bundles under data/extensions/ and the ones this browser
 * holds locally -- merged by the extension runtime, which every character on
 * the page shares. A missing pack is not fatal: without the catalogue a
 * discipline still lists what the character knows and simply has no maneuvers
 * to offer, and without a casting table a casting class keeps its own numbers.
 * Both beat refusing to load at all.
 */
function loadSharedTables() {
  return extensionRuntime.load(new URL('../../', import.meta.url));
}

/**
 * The same, unless this sheet was asked to stand on its own.
 *
 * `packs="none"` is for a published document, which carries the entries the
 * character had and nothing else (see publish.js). Loading the reader's own
 * packs on top would fill in whatever they happen to own, so the sheet would
 * look complete to the one person who cannot tell whether it is.
 */
function loadTablesFor(el) {
  return el.getAttribute('packs') === 'none' ? Promise.resolve() : loadSharedTables();
}

/**
 * The buttons a published sheet leaves working: every control that moves the
 * reader around the character or takes a copy of it, and changes nothing in
 * it -- a fold, a tab, a card or a cell opened to read, the narrow-screen row
 * folds and help disclosures, search, the view switch and the rail's ⋯ menu,
 * the theme, a copy or an export, a dismissed notice.
 *
 * Each of them says so itself with `data-view` (every fold through
 * ui/folds.js), so a view control written later is kept without anybody
 * remembering to come back here. A list of selectors kept here instead fell
 * behind: the ⋯ menu that holds the view switch, the theme and Export, the
 * row folds and the help disclosures were all disabled for readers.
 *
 * Anything that opens is paired with what shuts it. Leaving a card openable and
 * not closeable is the kind of half-locked state that reads as a broken sheet
 * rather than a read-only one.
 *
 * `<details>` needs no help: the browser opens it whatever this does.
 */
const READERS_KEEP = '[data-view]';









/**
 * When a stored state was written, as a person would say it.
 *
 * A history list is read to answer "which one do I want", and for anything from
 * the last day that question is answered by the clock rather than the date.
 * Older entries get the date, because "23 hours ago" stops being useful the
 * moment it could mean yesterday morning.
 */
function whenText(iso) {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return 'an unknown time';
  const time = at.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  const mins = Math.floor((Date.now() - at.getTime()) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} minute${mins === 1 ? '' : 's'} ago, ${time}`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago, ${time}`;
  return `${at.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}, ${time}`;
}

/** Read a control's value according to the coercion its data-kind asks for. */
function readControl(input) {
  const kind = input.dataset.kind || (input.type === 'number' ? 'number' : 'text');
  if (kind === 'bool') return input.checked;
  // A switch stored as 0/1: a condition ticked here exports as the number the
  // workbook's own named range holds, not as true/false.
  if (kind === 'flag') return input.checked ? 1 : 0;
  if (kind === 'number-or-null') {
    if (String(input.value).trim() === '') return null;
    const n = Number(input.value);
    return Number.isFinite(n) ? n : null;
  }
  // A whole number typed into a plain box (a From lvl): its leading digits,
  // or nothing at all.
  if (kind === 'int-or-null') {
    const m = /^\s*(\d+)/.exec(String(input.value));
    return m ? parseInt(m[1], 10) : null;
  }
  if (kind === 'number') {
    const n = Number(input.value);
    return Number.isFinite(n) ? n : 0;
  }
  if (kind === 'rank') {
    // Skill ranks: keep integers as numbers, anything else as formula text.
    const raw = String(input.value).trim();
    if (raw === '') return 0;
    if (/^-?\d+$/.test(raw)) return parseInt(raw, 10);
    return raw;
  }
  if (kind === 'expr') {
    // Crafting amounts: a plain number stays a number, anything else is a
    // formula the model resolves in the sandbox.
    const raw = String(input.value).trim();
    if (raw === '') return 0;
    if (/^-?\d+(\.\d+)?$/.test(raw)) return Number(raw);
    return raw;
  }
  if (kind === 'expr-or-null') {
    // The same, where an empty box means "nothing here" rather than zero: a
    // gear bonus left blank is a column not in use, not a bonus of 0.
    const raw = String(input.value).trim();
    if (raw === '') return null;
    if (/^-?\d+(\.\d+)?$/.test(raw)) return Number(raw);
    return raw;
  }
  return input.value;
}

/**
 * Paths whose edits can change a number shown elsewhere on the sheet.
 *
 * Everything else -- raw sheet grids, planner rows, notes, feat text -- is
 * plain data, so the control already shows the new value and a re-render would
 * only cost time. The biggest grids run to several thousand inputs, where a
 * needless rebuild is plainly laggy.
 */
const AFFECTS_DERIVED = /^(campaign|vmc|occupation|abilities|attack|saves|defenses|carry|hp|conditions|buffs|effects|statsBuild|abilityColumns|progressionPicks|mythic|mythicStatPicks|progression|skills|skillBudget|weapons|classes|equipment|crafting|akashic|maneuvers|vancian|psionics|cardcasting|altTraining|techniques|cooking|wealth|familiar|animalCompanion|eidolon|conjured|minion|training|specialtySkills|backgroundSkills|traitSlots|raceTraits|formulaNotes|extras|monster|identity\.(level|ageCategory|xp|milestones|size|heroPoints|antihero|primordiaTechnique|speeds|languageExtra|languages|tongues|proficiencies))/;

/**
 * The input types a caret can be put back into after a re-render.
 *
 * `setSelectionRange` throws on the rest -- number, email, date, colour -- so
 * `#rerender` has to ask before it restores. This was `type === 'text'`, which
 * quietly excluded the block shelf's `type="search"` box: the caret landed at
 * 0 after every keystroke and each new character was inserted in front of the
 * last, so a search for "asdf" filtered on "fdsa". The set is the standard
 * one rather than "text and search", so the next field to be typed into is not
 * the next thing to type backwards.
 */
const CARET_TYPES = new Set(['text', 'search', 'url', 'tel', 'password']);

/**
 * Boxes the browser splits into parts and moves between itself: a date's
 * month, day and year. Typing one reports a whole value as soon as its parts
 * make one -- "01 01 2" is already the year 2 -- and a box drawn again comes
 * back with the browser's cursor in its first part, where no script can move
 * it. So while one is still being typed in, the value is kept and the
 * drawing waits until the box is left.
 */
const PART_TYPES = new Set(['date', 'time', 'datetime-local', 'month', 'week']);

/**
 * Put the caret after what a box already says.
 *
 * A box focused by script rather than by a click opens with the caret at 0,
 * and after a re-render focus is only ever given by script. Where a click
 * landed is carried over when the old box can say where (see `#payRender`).
 * The end -- where the next word goes -- stands in for the rest: a
 * multi-line box a Tab arrives in, and a number box however it was entered,
 * since a number box neither reports its caret nor takes one
 * (`setSelectionRange` throws). Writing a value does leave the caret after
 * it, though, so a number box has its value written out and back.
 */
function caretToEnd(el) {
  if (el?.tagName === 'TEXTAREA') {
    try { el.setSelectionRange(el.value.length, el.value.length); } catch { /* not attached */ }
  } else if (el?.type === 'number') {
    const { value } = el;
    el.value = '';
    el.value = value;
  }
}

/** The attributes a control is known by across a re-render, most telling first. */
const CONTROL_ATTRS = ['data-set', 'data-item', 'data-build', 'data-offset', 'data-pick',
  'data-sphere-bonus', 'data-ext-search', 'data-cfeat'];

/** Data attributes that describe a control's state rather than which one it is. */
const VOLATILE_ATTRS = new Set(['data-showing']);

/**
 * A stable identifier for a control, so focus survives a re-render: the
 * selector that finds its copy in the markup the render writes.
 *
 * The attributes above name most controls on their own. Any other control --
 * a maneuver cell, a class-feature note, a rule group, a session card field
 * -- is known by all its data attributes together, as long as that picks out
 * this one control and no other; a key that matched two could put the caret
 * in the wrong cell.
 */
function controlKey(input) {
  const attr = CONTROL_ATTRS.find((a) => input?.getAttribute?.(a));
  if (attr) return `[${attr}="${CSS.escape(input.getAttribute(attr))}"]`;
  if (!input?.attributes) return null;
  const parts = [...input.attributes]
    .filter((a) => a.name.startsWith('data-') && a.value !== '' && !VOLATILE_ATTRS.has(a.name))
    .map((a) => `[${a.name}="${CSS.escape(a.value)}"]`);
  if (!parts.length) return null;
  const key = input.tagName.toLowerCase() + parts.join('');
  return input.getRootNode().querySelectorAll(key).length === 1 ? key : null;
}

/** Text boxes the sheet sizes to their text, whose height is never the player's. */
const SIZED_BY_SHEET = '.prose.grow textarea, textarea.cfeat, textarea.ro';

/**
 * Give a text box a height, and its prose field's read view the same one, so
 * the field is one size whether it shows its text or its source.
 */
function setBoxHeight(box, height) {
  box.style.height = height;
  const wrap = box.closest('.prose');
  const view = wrap?.querySelector(':scope > .prose-view');
  if (!view) return;
  view.style.height = height;
  wrap.classList.add('has-height');
}

/**
 * Controls whose press opens a chooser of their own -- a select's list, a
 * colour or date picker. The control holds its chooser open, so a render
 * that replaced it would shut the chooser under the pointer.
 */
const PICKERS = 'select, input[type="color"], input[type="date"], input[type="time"], '
  + 'input[type="datetime-local"], input[type="month"], input[type="week"]';

/**
 * Is this element one somebody is typing into?
 *
 * Asked of a key that would otherwise be swallowed -- Ctrl+K from the host
 * page, `/` on the sheet -- so that a shortcut never eats a keystroke meant
 * for a field.
 */
function isTypingIn(el) {
  if (!el) return false;
  if (el.isContentEditable) return true;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}

/* ---------------- the help disclosures ----------------
 *
 * Below 620px an explanation longer than a paragraph is folded behind a line
 * saying what it is about. Both of the things that line needs -- a name and a
 * stable identity -- are read off the hint itself, because there are over a
 * hundred of them across the panels and none was written with this in mind.
 */

/**
 * A name for one stacked row that survives a render.
 *
 * Every one of these rows writes somewhere, and where it writes is what it is:
 * `featGroups.0.entries|3|name` and `traitSlots.drawback.name` both name a row
 * once the field on the end is taken off. Read off the first control in the
 * row rather than written into the markup, so a table opts in by marking its
 * name cell and nothing else has to change.
 *
 * `data-rowkey` on the row overrides that, for the case the derivation cannot
 * tell apart: the mythic ladder and the mythic feats are two tables on one tab
 * writing into the same `mythic.abilities|N`, so without it folding tier 3 in
 * one folds tier 3 in the other. Whatever it says is prefixed onto the derived
 * key rather than replacing it, so the row still moves with its own data.
 */
function stackRowKey(row) {
  const own = row.dataset?.rowkey;
  const el = row.querySelector('[data-item], [data-set]');
  if (!el) return '';
  const item = el.dataset.item;
  const derived = item
    ? item.split('|').slice(0, 2).join('|')
    : (el.dataset.set || '').split('.').slice(0, -1).join('.');
  if (!derived) return '';
  return own ? `${own}:${derived}` : derived;
}

/** Longer than this and a hint is a paragraph rather than a caption. */
const HELP_LENGTH = 180;

/** The elements a `<label>` can be the label of. */
const LABELABLE = 'button, input:not([type="hidden"]), meter, output, progress, select, textarea';

/**
 * What the help is about.
 *
 * The multi-paragraph hints already announce their own subject in bold --
 * "**Rule groups.** Under each feature column's name…" -- and where one does
 * not, the panel it sits in has a heading that names the same thing. Neither
 * is a label anybody had to go and write.
 */
function helpLabel(hint) {
  // Only a *leading* bold is a subject. One in the middle of a sentence is
  // emphasis -- "…choices on the **Stats** tab" -- and taking it labelled a
  // paragraph about class tracks "Help — Stats".
  const first = [...hint.childNodes].find((n) => n.nodeType !== 3 || n.textContent.trim());
  const lead = first?.nodeType === 1 && /^(STRONG|B)$/.test(first.tagName) ? first.textContent : '';
  // The nearest heading before the panel's own, which on a panel carrying
  // several helps is the thing that tells them apart: the three under Feats &
  // Mythic all read "Help — Mythic" off the panel, and are the panel's note,
  // "Mythic path abilities" and "Mythic Feats". `childNodes[0]` for the same
  // reason as the h3 below -- the heading ends in a fold button.
  const sub = hint.closest('.foldsub')
    ?.querySelector(':scope > h4.subhead')?.childNodes[0]?.textContent ?? '';
  const panel = hint.closest('section.panel, .supergroup')
    ?.querySelector('h3, .supergroup-title')?.childNodes[0]?.textContent ?? '';
  // Two hints have nothing above them to be named by: one sits outside any
  // panel and one is in a panel with no heading at all. The tab they are on
  // beats "this panel", which names the thing you are already looking at.
  const tab = hint.getRootNode()
    ?.querySelector?.('[role="tab"][aria-selected="true"]')?.textContent ?? '';
  return (lead || sub || panel || tab || 'this panel')
    .replace(/\s+/g, ' ').replace(/[.:—-]\s*$/, '').trim()
    .slice(0, 40);
}

/**
 * A name for one hint that survives a render.
 *
 * Its own words, which is the only thing about it that does not move: a hint
 * has no id, its position shifts as panels fold, and the same panel can hold
 * three of them. djb2 over the first sentence-and-a-bit, which is plenty to
 * tell a hundred paragraphs apart and short enough to be cheap on every
 * render.
 */
function helpKey(hint) {
  const text = hint.textContent.replace(/\s+/g, ' ').trim().slice(0, 80);
  let h = 5381;
  for (let i = 0; i < text.length; i += 1) h = (((h << 5) + h) ^ text.charCodeAt(i)) >>> 0;
  return `h${h.toString(36)}`;
}

export class CharacterSheetElement extends HTMLElement {
  static observedAttributes = ['src', 'role', 'theme', 'layout'];

  #model = null;
  #sourceDoc = null;        // the document as loaded, before any local edits
  #importError = null;      // why the last offered file was refused
  /*
   * Saving, and going back.
   *
   * `#history` is this character's store. `#savedDoc` is the canonical version
   * it opened on, kept in memory because every change count is measured against
   * it. `#changes` is that count; `#snapshotAt` is what it stood at when the
   * last automatic snapshot was taken, so snapshots land every
   * `SNAPSHOT_EVERY` changes rather than on every edit once the threshold is
   * passed. `#resume` is an offer to pick up unsaved work found on load.
   */
  #history = null;
  #savedDoc = null;
  #openedDoc = null;        // stands in for a saved version until there is one
  #changes = 0;
  #snapshotAt = 0;
  #resume = null;
  #recoveries = [];
  #staleSaved = false;
  #showHistory = false;
  #snapshots = [];
  #historyNote = null;      // "Saved", "Restored ..." -- clears on the next action
  // "Every character" pressed once on the Campaign rules panel, where nothing
  // is shared yet: the second press shares this character's rules with all.
  #campaignShareArmed = false;
  // After Copy link on the Campaign rules panel: { copied }, until the rules change.
  #campaignLinkShown = null;
  // True while this sheet writes the shared campaign rules itself; see #writeSharedRules.
  #writingShared = false;
  #publishedLink = null;    // { url, rev, summary, copied } after Publish, until dismissed
  #storageFailed = false;   // the working state is not being written -- see #writeWorking
  #changePending = false;   // an edit has announced itself and its one write is queued
  #tabColorFor = null;      // { key, label, x, y } while the tab colour panel is open
  #roBoxObserver = null;    // watches the width of the self-sizing read-only boxes
  #tableWrapObserver = null; // watches the table scroll boxes that may shed their cap
  #renderedNarrow = null;   // the last render was laid out for 620px or less (null: drawn hidden)
  #widthObserver = null;    // redraws when the sheet's width crosses 620px
  #checkpointDraft = '';
  #renameDraft = null;      // { key, label } while a checkpoint is being renamed
  #snapshotTimer = null;
  #adopting = null;
  #tab = 'overview';
  /* What was last written to the view store, so a render that changed nothing
     does not write. */
  #tabWritten = null;
  /**
   * How the sheet is being looked at: which buff is open, which × is armed,
   * what the Formulas search says. One object, the same one every panel is
   * drawn from; see ui/view-state.js.
   */
  #view = blankView();
  /**
   * The skill rows shown while the player stays on the Skills tab, so an edit
   * does not pull a row out from under the next click; see skillRowIndices.
   * Dropped when the tab is left, or Hide unused is pressed.
   */
  #skillRowsKept = null;
  /** The last press on the sheet ({ target, at, up }); see `#rerender`. */
  #lastPress = null;
  /**
   * A render put off until the press that ended an edit is over
   * ({ until: 'release' | 'picker', timer }), or null; see `#oweRender`.
   */
  #renderOwed = null;
  /**
   * Text being dragged out of one of the sheet's boxes
   * ({ source, target, owed }), or null; see `#onTextDragStart`.
   */
  #textDrag = null;
  /** Each deck face's last measured height, by its `data-face` key, so a redraw's placeholders are exact (see `#watchFaces`). */
  #faceHeights = new Map();
  /** Each face's last observed height, drawn or placeholder, for the hand-rolled anchoring in `#watchFaces`. */
  #faceBox = new Map();
  /** Heights the player dragged text boxes to, by `controlKey`; see `#keepBoxHeight`. */
  #boxHeights = new Map();
  /** The text box the last press started on, and its height then ({ box, height }), or null. */
  #boxPress = null;
  #faceSizer = null;
  /** The theme's panel surface colour, read once per theme: a computed-style read right after a render costs a style pass over the whole tree. */
  #surfaceCache = null;
  /** The last Tab keystroke ({ at, back }); see `#rerender`. */
  #lastTab = null;
  /** Date and time boxes drawn again once they are left; see `#renderOnLeave`. */
  #waitingToLeave = new WeakSet();
  /** Whether the header's Reset is asking to be armed (type RESET to confirm). */
  #confirmReset = false;
  /** Whether the rail's `⋯` menu is open. */
  #chromeMenu = false;
  /** Whether the theme picker is open under the rail. */
  #themeMenu = false;
  /* Print tabs…: whether its panel is up, and the tabs a print is drawing. */
  #printMenu = false;
  #printStack = null;
  #printWidth = PRINT_WIDTH;
  #printPage = null;
  /**
   * What this browser asked for: `{ palette, layout }`, either half optional,
   * or null when it never chose and the attributes are the host's. Kept apart
   * from the attributes because `auto` is a preference and never an attribute:
   * the element resolves it to a palette and writes that.
   */
  #themePref = null;
  /** The custom palette's rule, adopted after the shared stylesheet; null until a custom palette is first put on. */
  #customSheet = null;
  /** The system's light/dark setting, watched while the preference is `auto`. */
  #schemeQuery = null;
  /* Which of the narrow-screen help disclosures are open; see `#clampHints`. */
  #openHelp = new Set();
  /* The last id `#clampHints` gave a field so that its label could name it. */
  #helpFieldId = 0;
  /* Which stacked rows the player has moved off the fold their table starts
     on -- so on an ordinary table these are the rows folded to their name, and
     on a `data-fold="shut"` one they are the rows opened out. Holding the
     departures rather than the state is what lets a table pick its own default
     without a second set to keep in step; see `#stackRows`. */
  #foldFlips = new Set();
  /** Takes the column-resize listeners off again; see `ui/column-widths.js`. */
  #unbindColumnResize = null;
  /** The last roll copied, shown back so the player can see what they got. */
  #rollToast = null;    // { kind, ref, what, text, failed, answers }
  #rollToastTimer = null;
  #ask = null;          // the open "what does this roll ask?" dialog, if any
  #askReturn = null;
  /* What the last structural change was, offered back. One slot, shared with
     the roll toast: both report the last thing that happened, and there is
     only ever one last thing. */
  #undoToast = null;    // { label }
  #undoToastTimer = null;
  /* The undo stacks kept across a reload (see undo-store.js): written shortly
     after a change, and the ones found on open waiting for a resumed copy. */
  #undoSaveTimer = null;
  #undoKept = null;
  /* The list of earlier play actions under the rail's Undo button, open or not. */
  #playMenu = false;
  /**
   * Roll template or bare /roll. A preference of the person playing rather than
   * of the character -- their Roll20 game is what decides it -- so it lives in
   * localStorage beside the library, not in the document. An embed without
   * storage falls back to the field's own value for the session.
   */
  #rollFormat = readRollFormat();
  /**
   * The search palette (Ctrl+K).
   *
   * The <dialog> is built once per opening and kept here rather than looked up,
   * because a render throws every node in the shadow root away and this one has
   * to survive it: the reference keeps it alive with its listeners, and the
   * render puts it back (see the end of #render). Everything else is what the
   * open palette is showing -- the index it searched, the rows it found, and
   * where the selection sits.
   */
  #palette = null;
  /* The live region, and the headline values it is watching. Both outlive
     every render; see `#announceChanges`. */
  #live = null;
  #watched = null;
  #liveTimer = null;
  /* The breakdown panel, the number it is currently explaining, and that
     number's own `title` while it is put aside. One panel for the element's
     life; see `#bindBreakdowns`. */
  #bdPop = null;
  #bdAnchor = null;
  #bdTitle = null;
  #bdTimer = null;
  // True while the panel was opened by a click rather than a hover -- what a
  // ladder cell's ⓘ does -- so that the mouse moving off it is not what closes
  // it. A click anywhere else, Escape, or the sheet scrolling still is.
  #bdPinned = false;
  #paletteIndex = null;
  #paletteRows = [];
  #paletteAt = 0;
  #paletteShown = 0;
  #paletteTerms = [];
  #paletteFrame = 0;
  #paletteReturn = null;    // what had focus when it opened
  /** The last few things picked, newest first: an empty box opens on them. */
  #paletteRecent = [];
  /**
   * A tab reached from the palette that is not on the bar.
   *
   * Search can find something on a tab this view has hidden -- most of the
   * sheet is hidden in the session view -- and hiding a tab should not put its
   * contents out of reach. So the bar grows a guest entry for as long as you
   * are on it, and drops it the moment you leave. View state, not a tab order:
   * nothing is written to the character.
   */
  #visitTab = null;

  constructor() {
    super();
    // The stylesheet is adopted once, here: it survives the innerHTML
    // rewrites a render does, so no render has to put it back.
    adoptSheetStyles(this.attachShadow({ mode: 'open' }));
  }

  /**
   * A pack switched on or off in the page's extension manager changes what a
   * discipline offers and which blocks the ⚙ manager lists, so the sheet
   * recomputes and redraws -- the model's data is untouched.
   */
  #onExtensionsChange = () => {
    if (!this.#model) return;
    this.#model.recompute();
    this.#render();
  };

  /**
   * The shared campaign rules changed, on this page (the Extensions and
   * Rules dialog, or another sheet) or in another window: take them if this
   * character follows them, and redraw the ⚙ tab, which says whom they are for.
   */
  #onSharedRules = () => {
    const pulled = this.#followSharedRules();
    if (pulled || (this.#tab === 'systabs' && !this.#writingShared)) this.#render();
  };

  /*
   * Write the shared campaign rules from this sheet. Every caller draws the
   * sheet itself, so the change event this write fires does not draw it a
   * second time: on the ⚙ tab that was a second full render per edit.
   */
  #writeSharedRules(change) {
    this.#writingShared = true;
    try {
      return writeShared(change);
    } finally {
      this.#writingShared = false;
    }
  }

  /**
   * Take the shared campaign rules, where this character follows them and its
   * copy differs. A change in play, not part of the load: the character opened
   * under the rules it was saved with, so its totals were measured against
   * those, and moving the rules now is the same as flipping a switch at the
   * table. Opening and the shared rules changing pull; only an edit pushes
   * (#shareCampaignEdit), so a character's older copy never writes over them.
   */
  #followSharedRules() {
    if (!this.#model || this.isPublished) return false;
    const d = this.#model.data;
    const shared = readShared();
    if (!followsShared(d, shared) || sameCampaign(d.campaign, shared.rules)) return false;
    this.#model.set('campaign', structuredClone(shared.rules));
    this.#historyNote = 'This character now uses the shared campaign rules.';
    return true;
  }

  /**
   * An edit to the campaign rules of a character that follows the shared ones
   * is an edit to the shared ones: every other character takes it the next
   * time it opens, and any open in another window at once.
   */
  #shareCampaignEdit() {
    if (!this.#model || this.isPublished) return;
    const d = this.#model.data;
    const shared = readShared();
    if (!followsShared(d, shared) || sameCampaign(d.campaign, shared.rules)) return;
    this.#writeSharedRules({ rules: d.campaign || {} });
  }

  /**
   * Ctrl+K from anywhere on the page.
   *
   * Inside the sheet the shadow root's own handler is enough; this is what
   * catches the shortcut when focus is on the host page -- the picker, the
   * body, a heading -- which is where it usually is when someone reaches for
   * search. It stays a good guest about it: a host that handles the key first
   * and calls preventDefault keeps it, a host page's own text field keeps it,
   * and `hotkeys="off"` turns it off outright (see docs/embedding.md).
   */
  #onDocumentKey = (e) => {
    // A Tab on the way out of a cell, for `#rerender`: the re-render a
    // change fires rebuilds the control the browser was about to move to.
    if (e.key === 'Tab') this.#lastTab = { at: Date.now(), back: !!e.shiftKey };
    if (e.defaultPrevented || !this.#model) return;
    if (this.getAttribute('hotkeys') === 'off') return;
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    const key = e.key?.toLowerCase();
    if (key !== 'k' && key !== 's' && key !== 'z' && key !== 'y') return;
    // The path, not `contains`: an event from inside the shadow root is
    // retargeted at the host, and `contains` cannot see across the boundary.
    const path = e.composedPath?.() || [];
    const inside = path.includes(this);
    /*
     * Ctrl+S saves, which is the one verb on the sheet that had no key at all
     * -- and the one the browser's own Ctrl+S is most likely to be mistaken
     * for, since "save this page" is never what anyone meant here. Only when
     * the sheet is what is being used, though: a host page's own field keeps
     * the key, and so does a page with no sheet in focus, because taking
     * Ctrl+S away from a document someone is editing elsewhere is worse than
     * not having it.
     */
    if (key === 's') {
      if (!inside || this.isPublished || !this.#changes) return;
      e.preventDefault();
      this.#action('save');
      return;
    }
    /*
     * Ctrl+Z takes back the last removal or play action; Ctrl+Shift+Z and
     * Ctrl+Y do again what it took back. A field has an undo of its own that
     * works per character rather than per commit, and it is better at typing
     * than anything here would be, so the keys are left alone wherever a
     * caret is standing, and whenever there is nothing to take or redo.
     */
    if (key === 'z' || key === 'y') {
      if (!inside || this.isPublished) return;
      if (isTypingIn(path[0] ?? e.target)) return;
      const redo = key === 'y' || e.shiftKey;
      if (!(redo ? this.#model?.redoLabel : this.#model?.undoLabel)) return;
      e.preventDefault();
      if (redo) this.#redo();
      else this.#undo();
      return;
    }
    // Typing somewhere else on the page: leave the key to whoever is typing.
    if (!inside && isTypingIn(path[0] ?? e.target)) return;
    e.preventDefault();
    this.#togglePalette();
  };

  /**
   * The page moved under the breakdown panel, so the panel is wrong.
   *
   * It is placed in viewport coordinates against the number it explains, and
   * chasing that number through a scroll is both more work and less steady
   * than taking the panel away and letting the next hover put it back. Bound
   * for the element's life and free when nothing is open, like the press-away
   * handler above.
   */
  #onViewportChange = (e) => {
    if (this.#bdAnchor) this.#closeBreakdown();
    this.#fitRail();
    // The table cap is a share of the window, so which tables only just miss
    // it changes with the window -- and an uncapped one no longer resizes
    // with it, so its own observer would never hear.
    if (e?.type === 'resize') this.#fitTableWraps();
  };

  /**
   * The sheet got wider or narrower than 620px since it was drawn.
   *
   * The narrow screen's extras -- row folds, help disclosures, stacked
   * column widths -- are put in by the render, not the stylesheet, so a
   * window dragged across the line kept the ones it had: folds and Help
   * buttons on a wide sheet, or none on a narrow one. It is drawn again
   * when it crosses, which is rare enough to cost nothing. Watched on the
   * element rather than the window, since the stylesheet's own switch is a
   * container query on the element and an embedded sheet can change width
   * with the window standing still.
   */
  #onWidthChange = () => {
    // A task later rather than inside the observer: drawing changes the
    // sheet's height, which an observer still delivering reports as a loop.
    setTimeout(() => {
      if (!this.#model || !this.clientWidth) return;
      if ((this.clientWidth <= 620) === this.#renderedNarrow) {
        // Same side of the line: only the veil columns may need re-dealing.
        this.#layoutVeils();
        return;
      }
      const active = this.shadowRoot.activeElement;
      if (active) this.#rerender(active); else this.#render();
    });
  };

  /**
   * Size the side rail to the part of the window it is actually in.
   *
   * The rail pins at the top of the window and scrolls inside itself, and a
   * scroll box has to end where the window does or its last rows cannot be
   * reached: a rail a full window tall, standing a header's height down the
   * page before it has pinned, keeps its bottom below the fold until the page
   * is scrolled -- so the page had to move before the rail could. Its height
   * is the window less wherever its top is right now, which is its natural
   * place before it pins and `--cs-sticky-top` after; measured again on
   * every scroll and resize, since that is exactly what changes it. The
   * stylesheet's own `calc(100svh …)` is the value before this has run, and
   * the bar layout, where the rail is not a column, is left alone.
   */
  #fitRail() {
    const rail = this.shadowRoot.querySelector('.tabrail');
    const wrap = this.shadowRoot.querySelector('.wrap');
    if (!rail || !wrap) return;
    // What a pinned panel has to clear under the top of the view: the tab bar
    // when it lies over the panels, next to nothing when it stands beside them.
    const clear = `${this.#railClearance()}px`;
    if (this.style.getPropertyValue('--cs-rail-clear') !== clear) this.style.setProperty('--cs-rail-clear', clear);
    if (getComputedStyle(wrap).display !== 'grid') { rail.style.removeProperty('height'); return; }
    // The window when the page scrolls; the box the sheet scrolls in when it
    // has one (the app page). Measured against the window there, a rail that
    // a short tab had carried up past its pin came out that much taller than
    // the box, which kept the box scrolled by the difference and the top of
    // the rail out of sight under the app's bar.
    const box = this.#scrollBox();
    const viewTop = box ? box.getBoundingClientRect().top + box.clientTop : 0;
    const viewBottom = box ? viewTop + box.clientHeight : window.innerHeight;
    const top = Math.max(rail.getBoundingClientRect().top, viewTop + this.#stickyTop());
    rail.style.height = `${Math.max(200, Math.round(viewBottom - top))}px`;
  }

  /** `--cs-sticky-top` in pixels: how far down a header the host pins over the sheet ends. */
  #stickyTop() {
    return parseFloat(getComputedStyle(this).getPropertyValue('--cs-sticky-top')) || 0;
  }

  connectedCallback() {
    this.#applyThemePrefs();
    this.#bindBracketMatching();
    this.#bindBreakdowns();
    this.#renderShell();
    extensionRuntime.addEventListener('change', this.#onExtensionsChange);
    sharedRules.addEventListener('change', this.#onSharedRules);
    this.ownerDocument.addEventListener('keydown', this.#onDocumentKey);
    this.shadowRoot.addEventListener('pointerdown', this.#onPointerDownAway, true);
    // On the document, so a press let go of off the sheet still ends.
    this.ownerDocument.addEventListener('pointerup', this.#onPointerUp, true);
    this.ownerDocument.addEventListener('pointercancel', this.#onPointerUp, true);
    this.shadowRoot.addEventListener('dragstart', this.#onTextDragStart, true);
    this.shadowRoot.addEventListener('drop', this.#onTextDrop, true);
    this.ownerDocument.addEventListener('dragend', this.#onTextDragEnd, true);
    // Column edges can be dragged on every table; the widths are a browser
    // preference, kept beside the roll format rather than in any document.
    this.#unbindColumnResize = bindColumnResize(this.shadowRoot,
      { read: readColumnWidths, write: writeColumnWidths });
    // The page scrolling and the window resizing both move the sheet out from
    // under an open breakdown panel. A scroll *inside* the sheet does not
    // reach here -- scroll events are not composed, so they never cross the
    // shadow boundary -- and is caught on the root in `#bindBreakdowns`.
    this.ownerDocument.addEventListener('scroll', this.#onViewportChange, true);
    window.addEventListener('resize', this.#onViewportChange);
    if (typeof ResizeObserver === 'function') {
      this.#widthObserver ??= new ResizeObserver(this.#onWidthChange);
      this.#widthObserver.observe(this);
    }
    // The card table's pop-out windows are told when the sheet goes.
    window.addEventListener('pagehide', this.#closeCardWindows);
    // A reload straight after an action still finds its undo kept.
    window.addEventListener('pagehide', this.#keepUndoNow);
    window.addEventListener('beforeprint', this.#onBeforePrint);
    // The same character open in another window: its writes are picked up here.
    window.addEventListener('storage', this.#onStorage);
    if (this.#model && !this.#cardChannel) this.#openCardChannel();
    const src = this.getAttribute('src');
    if (src && !this.#model) this.load(src);
  }

  disconnectedCallback() {
    window.removeEventListener('pagehide', this.#closeCardWindows);
    window.removeEventListener('pagehide', this.#keepUndoNow);
    window.removeEventListener('beforeprint', this.#onBeforePrint);
    this.#keepUndoNow();
    window.removeEventListener('storage', this.#onStorage);
    clearTimeout(this.#syncTimer);
    this.#pendingSync = null;
    this.#closeCardWindows();
    extensionRuntime.removeEventListener('change', this.#onExtensionsChange);
    sharedRules.removeEventListener('change', this.#onSharedRules);
    this.ownerDocument.removeEventListener('keydown', this.#onDocumentKey);
    this.shadowRoot.removeEventListener('pointerdown', this.#onPointerDownAway, true);
    this.ownerDocument.removeEventListener('pointerup', this.#onPointerUp, true);
    this.ownerDocument.removeEventListener('pointercancel', this.#onPointerUp, true);
    this.shadowRoot.removeEventListener('dragstart', this.#onTextDragStart, true);
    this.shadowRoot.removeEventListener('drop', this.#onTextDrop, true);
    this.ownerDocument.removeEventListener('dragend', this.#onTextDragEnd, true);
    this.#unbindColumnResize?.();
    this.#unbindColumnResize = null;
    this.ownerDocument.removeEventListener('scroll', this.#onViewportChange, true);
    window.removeEventListener('resize', this.#onViewportChange);
    this.#widthObserver?.disconnect();
    this.#closeBreakdown();
    this.#closePalette();
    this.#schemeQuery?.removeEventListener('change', this.#onSchemeChange);
    this.#schemeQuery = null;
  }

  attributeChangedCallback(name, oldValue, newValue) {
    if (oldValue === newValue) return;
    // The scheme rides beside the theme, always: a host that writes
    // theme="parchment" gets scheme="light" without knowing the word.
    if (name === 'theme') this.setAttribute('scheme', this.#schemeOf(newValue));
    if (name === 'src' && newValue) this.load(newValue);
    else if (this.#model) this.#render();
  }

  /* ---------------- themes ---------------- */

  /**
   * Put the browser's remembered look on, or leave the host's attributes as
   * they are when nothing was remembered. Runs once, on connect.
   *
   * The preference beats the attribute on purpose: the attribute is what the
   * page's author chose for everyone, the preference is what this person
   * chose for themselves, and the second is the later and more specific word.
   * An embed that must look one way can leave the picker out of reach --
   * the roll format works the same way.
   */
  #applyThemePrefs() {
    this.#themePref = readThemePrefs();
    this.#putCustomPalette(this.#themePref?.custom);
    if (!this.hasAttribute('theme')) this.setAttribute('theme', 'dark');
    if (!this.hasAttribute('layout')) this.setAttribute('layout', 'top');
    if (this.#themePref?.palette) this.setAttribute('theme', this.#resolvedPalette());
    if (this.#themePref?.layout) this.setAttribute('layout', this.#themePref.layout);
    if (this.#themePref?.width) this.setAttribute('width', this.#themePref.width);
    this.setAttribute('action-marks', this.#themePref?.actionMarks || DEFAULT_ACTION_MARKS);
    this.setAttribute('action-tint', this.#themePref?.actionTint || DEFAULT_ACTION_TINT);
    // Whatever the theme came from, the scheme has to match it.
    this.setAttribute('scheme', this.#schemeOf(this.getAttribute('theme')));
    if (typeof matchMedia === 'function' && !this.#schemeQuery) {
      this.#schemeQuery = matchMedia('(prefers-color-scheme: dark)');
      this.#schemeQuery.addEventListener('change', this.#onSchemeChange);
    }
  }

  /** The palette the preference stands for right now (`auto` asks the system). */
  #resolvedPalette() {
    return resolvePalette(this.#themePref?.palette, !!this.#schemeQuery?.matches);
  }

  /** `light` or `dark` for a theme; the custom one's comes from its colours. */
  #schemeOf(theme) {
    return schemeOf(theme, this.#themePref?.custom);
  }

  /**
   * Put the custom palette's rule in the element's own stylesheet, adopted
   * after the shared one so it is there for `theme="custom"`. Replaced whole on
   * each change. The surface player colours are measured against is read again.
   */
  #putCustomPalette(colors) {
    const css = customPaletteCss(colors);
    if (!this.#customSheet) {
      if (!css || typeof CSSStyleSheet === 'undefined') return;
      this.#customSheet = new CSSStyleSheet();
      this.shadowRoot.adoptedStyleSheets = [...this.shadowRoot.adoptedStyleSheets, this.#customSheet];
    }
    this.#customSheet.replaceSync(css);
    this.#surfaceCache = null;
  }

  /** The custom colours as the picker holds them, for a preview while one is dragged. */
  #previewCustom(colors) {
    if (!customPalette(colors)) return;
    this.#putCustomPalette(colors);
    this.setAttribute('scheme', schemeOf(CUSTOM, colors));
  }

  /** The system flipped its setting; only a sheet on `auto` follows it. */
  #onSchemeChange = () => {
    if (this.#themePref?.palette !== AUTO) return;
    this.setAttribute('theme', this.#resolvedPalette());
    this.#announceTheme();
  };

  /**
   * Choose a look. Either half may be left out to keep what is there; the
   * choice is remembered for this browser, put on the element, and told to
   * the host page as a `theme-change` event so the page's own chrome can
   * follow the sheet.
   */
  #setTheme({ palette, layout, width, actionMarks, actionTint, custom } = {}) {
    const next = { ...(this.#themePref || {}) };
    const before = this.getAttribute('theme');
    if (isPalette(palette)) next.palette = palette;
    if (isLayout(layout)) next.layout = layout;
    if (isWidth(width)) next.width = String(width);
    if (isActionMarks(actionMarks)) next.actionMarks = actionMarks;
    if (isActionTint(actionTint)) next.actionTint = actionTint;
    if (normalizeCustom(custom)) next.custom = normalizeCustom(custom);
    // The first custom palette starts from the palette on screen.
    if (next.palette === CUSTOM && !next.custom) next.custom = customFromPalette(before) || customFromPalette('dark');
    this.#themePref = writeThemePrefs(next) || next;
    this.#putCustomPalette(this.#themePref.custom);
    if (next.palette) this.setAttribute('theme', this.#resolvedPalette());
    // New custom colours can change the scheme without changing the theme.
    this.setAttribute('scheme', this.#schemeOf(this.getAttribute('theme')));
    // A theme change re-renders; new custom colours on the same theme have to
    // ask, so player colours are measured against the new surfaces.
    if (custom && before === CUSTOM && this.getAttribute('theme') === CUSTOM && this.#model) this.#render();
    if (next.layout) this.setAttribute('layout', next.layout);
    if (next.width) this.setAttribute('width', next.width);
    if (next.actionMarks) this.setAttribute('action-marks', next.actionMarks);
    if (next.actionTint) this.setAttribute('action-tint', next.actionTint);
    // The rail's height follows the sheet's edges; a narrower sheet is not a
    // re-render, so it is measured here.
    this.#fitRail();
    this.#announceTheme();
  }

  #announceTheme() {
    this.dispatchEvent(new CustomEvent('theme-change', {
      bubbles: true,
      composed: true,
      detail: {
        palette: this.#themePref?.palette ?? this.getAttribute('theme'),
        theme: this.getAttribute('theme'),
        scheme: this.getAttribute('scheme'),
        layout: this.getAttribute('layout'),
        width: this.getAttribute('width') || DEFAULT_WIDTH,
      },
    }));
  }

  /**
   * The picker. A card per palette -- its four colours as a strip, its name,
   * a line on what it is for -- and under them the two halves separately, for
   * putting one palette with the other rail. Pressing a card sets both halves
   * to what that palette was designed with; the selects change one.
   */
  #themeMenuHtml() {
    const theme = this.getAttribute('theme');
    const pref = this.#themePref?.palette ?? theme;
    const layout = this.getAttribute('layout') || 'top';
    const width = this.getAttribute('width') || DEFAULT_WIDTH;
    const marks = this.getAttribute('action-marks') || DEFAULT_ACTION_MARKS;
    const tint = this.getAttribute('action-tint') || DEFAULT_ACTION_TINT;
    const card = (p) => `
        <button type="button" class="preset" data-action="set-theme"
          data-palette="${p.id}" data-layout="${p.layout}"
          aria-pressed="${pref === p.id && layout === p.layout}"
          title="${esc(p.name)}: ${p.layout === 'side' ? 'tabs down the side' : 'tabs across the top'}">
          <span class="swatches" aria-hidden="true">${p.swatch.map((c) => `<i style="background:${c}"></i>`).join('')}</span>
          <span class="pname">${esc(p.name)}<small>${p.layout === 'side' ? 'side rail' : 'top bar'}</small></span>
          <span class="pblurb">${esc(p.blurb)}</span>
        </button>`;
    const opt = (id, name, on) => `<option value="${id}"${on ? ' selected' : ''}>${esc(name)}</option>`;
    // The custom card shows the saved custom colours, or the palette on
    // screen when there are none yet, since that is where a first one starts.
    const custom = this.#themePref?.custom || customFromPalette(theme) || customFromPalette('dark');
    const customCard = `
        <button type="button" class="preset" data-action="set-theme" data-palette="${CUSTOM}"
          aria-pressed="${pref === CUSTOM}" title="Use your own colors.">
          <span class="swatches" aria-hidden="true">${customPalette(custom).swatch.map((c) => `<i style="background:${c}"></i>`).join('')}</span>
          <span class="pname">Custom</span>
          <span class="pblurb">Pick your own background, panel, text and accent colors.</span>
        </button>`;
    const picks = pref !== CUSTOM ? '' : `
        <div class="mix custompicks" role="group" aria-label="Custom colors">
          ${CUSTOM_COLORS.map((c) => `<label>${esc(c.name)}
            <input type="color" data-customcolor="${c.id}" value="${custom[c.id]}"></label>`).join('')}
          <p class="hint">Colors are made lighter or darker where needed so text stays readable.</p>
        </div>`;
    return `<section class="panel thememenu" aria-label="Theme and layout">
        <h3>Theme &amp; layout</h3>
        <div class="presets">${PALETTES.map(card).join('')}${customCard}</div>
        ${picks}
        <div class="mix">
          <label>Palette
            <select data-themepick="palette" aria-label="Palette">
              ${opt(AUTO, 'Follow the system (light / dark)', pref === AUTO)}
              ${PALETTES.map((p) => opt(p.id, p.name, pref === p.id)).join('')}
              ${opt(CUSTOM, 'Custom', pref === CUSTOM)}
            </select>
          </label>
          <label>Tabs
            <select data-themepick="layout" aria-label="Tab position">
              ${LAYOUTS.map((l) => opt(l.id, l.name, layout === l.id)).join('')}
            </select>
          </label>
          <label>Width
            <select data-themepick="width" aria-label="Sheet width">
              ${WIDTHS.map((w) => opt(w.id, w.name, width === w.id)).join('')}
            </select>
          </label>
          <label>Action cards
            <select data-themepick="actionMarks" aria-label="Action card type marker">
              ${ACTION_MARKS.map((m) => opt(m.id, m.name, marks === m.id)).join('')}
            </select>
          </label>
          <label>Card color
            <select data-themepick="actionTint" aria-label="Action card color">
              ${ACTION_TINTS.map((t) => opt(t.id, t.name, tint === t.id)).join('')}
            </select>
          </label>
          <button type="button" class="close" data-action="theme-close">Done</button>
        </div>
        <p class="hint">These settings apply to every character in this browser. On a narrow window,
          side tabs move to the top.</p>
      </section>`;
  }

  /* ---------------- public API ---------------- */

  get model() { return this.#model; }

  set character(doc) {
    // Adopting reads the canonical version out of IndexedDB, so it cannot be
    // synchronous. The promise is kept for `whenReady()` and for `load()`.
    this.#adopting = this.#adopt(doc);
  }

  get character() { return this.#model?.toJSON() ?? null; }

  /** Resolves once the sheet has settled on which stored state to show. */
  whenReady() { return this.#adopting ?? Promise.resolve(); }

  /**
   * Read the stored history again and redraw its list. For a host page that
   * changed it from outside: checkpoints that arrived from another device.
   */
  refreshHistory() { return this.#syncHistory(); }

  /**
   * Open the colour panel for the character, at a point on the page.
   *
   * Public, for a host page's roster: a right-click on a character's row
   * there is the same gesture as a right-click on a tab here, and it opens the
   * same panel, on the character's colour instead of a tab's. Nothing happens
   * on a published sheet or before a character is loaded.
   */
  openCharacterColor(atX, atY) {
    if (!this.#model || this.isPublished) return;
    const name = this.#model.data.identity?.name || 'Character';
    this.#placeColorPanel({ kind: 'character', key: null, label: name, base: name }, atX, atY);
  }

  /**
   * Decide which version of this character to open, and show it.
   *
   * Three documents can be in play. `doc` is the sheet as converted or
   * imported. The *working* state is where the player last left off, written on
   * every edit. The *canonical* version is what they last pressed Save on, and
   * that is what opens -- so Save means something, and so a session of
   * experiments does not silently become the character.
   *
   * Unsaved work is never dropped on the floor for that. When the working state
   * has drifted from the canonical one, it is filed as a snapshot before
   * anything else happens, and the offer to pick it up points at that snapshot.
   * So the recovery survives ignoring the banner, closing the tab, or a crash
   * two minutes later -- it is in the history like any other earlier state.
   */
  async #adopt(doc) {
    // A palette left open over an import would be searching the character that
    // just left, and so would its list of recent picks.
    this.#closePalette();
    this.#paletteRecent = [];
    // The shared tables -- the maneuver catalogue, casting and power-point
    // tables, deck manipulations, the iron chef's ingredients -- have to be in
    // place before the model is built, whichever way the document arrived. Once
    // they were fetched by `load(src)` alone, and a character handed in through
    // this property (every imported one, and every one at all now that the app
    // bundles none) opened with its disciplines "not in the catalogue".
    await loadTablesFor(this);
    // Kept pristine so Reset works for a document handed in directly, where
    // there is no src to re-fetch.
    this.#sourceDoc = structuredClone(doc);
    this.#history = historyFor(doc?.id ?? 'character',
      { storageKey: this.getAttribute('storage-key') });
    // Ask once that this browser keep what it is about to be given. A published
    // view is exempt: it writes nothing down, so asking a stranger's browser to
    // set aside durable room for a sheet it will not keep is a prompt for
    // nothing. Deliberately not awaited -- the answer changes no code path here.
    if (!this.isPublished) requestPersistence();
    this.#resume = null;
    this.#historyNote = null;
    this.#showHistory = false;
    this.#snapshotAt = 0;

    /*
     * A published document is the whole truth and nothing stored here outranks
     * it. What this browser holds under the same id is a different copy of the
     * character -- and on a preview it is the author's own, which would quietly
     * replace the document being previewed with the one it was made from. That
     * is the single thing a preview must never do, and it is not only a preview
     * problem: two people can each be sent a sheet whose id matches one they
     * already have.
     */
    const working = this.isPublished ? null : this.#history.readWorking();
    this.#recoveries = this.isPublished ? [] : this.#history.readRecoveries();
    const canonical = this.isPublished ? null : await this.#history.readSaved();
    this.#savedDoc = canonical?.data ?? null;
    // The undo stacks this tab kept, if the working copy is still the one it
    // wrote: another window's later write makes them someone else's past.
    const mine = !!working && !!working.by && working.by === tabId();
    const keptUndo = mine ? readUndo(this.#undoStoreKey(doc?.id)) : null;
    this.#undoKept = null;
    this.#staleSaved = !!canonical && !canonical.data;

    const open = this.isPublished ? doc : (this.#savedDoc ?? working?.data ?? doc);
    let drifted = false;
    if (this.#savedDoc && working) {
      const drift = countChanges(this.#savedDoc, working.data);
      if (drift > 0) {
        drifted = true;
        this.#resume = { changes: drift, savedAt: working.savedAt, key: null, doc: working.data };
        // Filed before the working slot is reconciled below, so the recovery
        // outlives the banner rather than depending on it.
        try {
          const filed = await this.#history.snapshot(working.data, drift);
          this.#resume.key = filed.key;
        } catch { /* no room or no database: the offer stands for this session */ }
      }
    }

    this.#adoptDocument(open);
    // Opened on the copy they were kept beside, the stacks come straight back;
    // opened on the saved version with unsaved work to resume, they wait for
    // the resume.
    if (keptUndo && !drifted) {
      this.#model.adoptUndoState(keptUndo);
      this.#keepUndoSoon();
    } else if (keptUndo) {
      this.#undoKept = keptUndo;
    }
    // The model is what names the store, so the tab can only be read back once
    // there is one -- and it has to be read before the first render, or the
    // sheet opens on Overview and then jumps.
    this.#restoreTab();
    /*
     * The working slot is only rewritten when it had drifted, and then only to
     * settle it against what is now on screen -- otherwise the next reload would
     * find the same drift and file the same snapshot again.
     *
     * It must not be written in any other case. An imported document whose id
     * collides with a character already in the library is adopted once under
     * that id before the picker renames it, and a write here would land on the
     * other character's state.
     */
    if (drifted) this.#writeWorking();
    if (!this.isPublished) await this.#refreshSnapshots();
    this.#render();
    // The shared campaign rules, once the character has opened under its own
    // copy -- after this task, and only if it is still the one on screen.
    this.#campaignShareArmed = false;
    const adopted = this.#model;
    setTimeout(() => { if (this.#model === adopted && this.#followSharedRules()) this.#render(); }, 0);
  }

  /**
   * Build the model from one document and start watching it.
   *
   * Deliberately does not touch `#sourceDoc`: restoring a snapshot must not
   * redefine what "as imported" means, or Reset would quietly come to mean
   * "back to whichever old state I last looked at".
   */
  #adoptDocument(doc) {
    // Dragged box heights belong to this character's boxes, not the next one's.
    if (doc?.id !== this.#model?.data?.id) this.#boxHeights.clear();
    this.#model = new Character(structuredClone(doc));
    // A sheet saved while pack text was shown under an empty note keeps that
    // text, in the note. Here and not in the model's own corrections, because
    // it reads the companions' worked-out abilities.
    if (savedBefore(doc, 'pack-notes')) this.#model.fillShownNotes();
    // A new model starts with empty stacks, and what was kept for the old one
    // must not come back over this document on the next reload.
    this.#keepUndoSoon();
    // The card table's windows listen on a channel named for the character.
    this.#openCardChannel();
    // A member handed to the GM stays handed over across a reload: the grants
    // ride with the publish link, and the relay is opened again for them.
    this.#closeRelay();
    this.#loadGrants();
    /*
     * Settle the play state before anything is measured.
     *
     * `hpState` fills in current, temporary and nonlethal hit points the first
     * time it is read, which is when the Overview draws the damage bar. Taking
     * the baseline before that happens means those three fields materialise
     * afterwards and read as three changes the player never made -- visible as a
     * sheet that opens clean, then refuses to go back below "3 changes" however
     * much is undone.
     */
    void this.#model.hpState;
    const normalized = this.#model.toJSON();
    // Cloned, not kept: `toJSON()` spreads `this.data` shallowly, so the object
    // it returns shares every nested branch with the live model. Holding it as
    // the baseline would mean comparing the sheet against itself, and the change
    // count would sit at zero forever.
    if (!this.#savedDoc) this.#openedDoc = structuredClone(normalized);
    this.#changes = this.#baseline ? countChanges(this.#baseline, normalized) : 0;
    this.#trackerSeen = null;
    this.#announceTrackers();
    this.#model.subscribe((_model, detail) => {
      // Something destructive is about to happen and has already saved the
      // way back; offer it. Before the change rather than after, which is
      // fine: the render that follows draws the toast from the same field.
      if (detail?.type === 'undo-mark') this.#showUndoToast(detail.label);
      // Any change to the character disarms a two-click ×. Its key names a
      // row by place ("list|3"), and an edit, a move, a drag, an undo or
      // another removal can put a different row there, which the second
      // click would then take. Arming itself changes nothing in the
      // character, so it survives its own render.
      else if (detail?.type !== 'play-mark') this.#view.armedRemove = null;
      // Something newer to take back than whatever the toast offers: the
      // rail's button names it now. After the handler that did it has drawn,
      // because some of those redraw a panel and not the rail.
      if (detail?.type === 'play-mark') {
        this.#keepUndoSoon();
        this.#playMenu = false;
        if (this.#undoToast) { this.#undoToast = null; queueMicrotask(() => this.#renderRollToast()); }
        queueMicrotask(() => this.#refreshPlayUndo());
        // Nothing in the character moved: the action's own changes were
        // saved and announced as they happened.
        return;
      }
      // One edit announces itself two or three times -- the recompute, the
      // edit, an undo mark before a removal -- and each used to write the
      // whole document again. They are gathered into one write per task, on a
      // microtask, so it still lands before the tab can close.
      if (this.#changePending) return;
      this.#changePending = true;
      queueMicrotask(() => {
        this.#changePending = false;
        if (this.#model !== _model) return;   // another character has opened since
        this.#persist();
        this.dispatchEvent(new CustomEvent('character-change', {
          detail: { character: this.#model.toJSON(), diff: this.#model.diffFromSource() },
          bubbles: true,
          composed: true,
        }));
        this.#announceTrackers();
      });
    });
  }

  async load(src) {
    try {
      // The discipline catalogue and the casting table are shared by every
      // character and never change, so they are fetched once and kept. A
      // character still opens without them -- its disciplines simply have no
      // maneuvers to offer, and its casting classes no table to derive from.
      await loadTablesFor(this);
      const res = await fetch(src);
      if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
      this.character = await res.json();
      await this.whenReady();
    } catch (err) {
      this.#fail(`Could not load character from ${esc(src)}: ${esc(err.message)}`);
    }
  }

  toJSON() { return this.#model?.toJSON() ?? null; }

  audit() { return this.#model?.audit() ?? []; }

  /**
   * Open this character the way someone you sent it to would receive it.
   *
   * Two things make the preview honest rather than flattering. The document is
   * put through `publishDocument` first, so it carries the pack entries this
   * character actually has and none of the catalogues they came from; and the
   * page it opens in mounts the sheet with `packs="none"`, so the reader's own
   * packs -- which here are the author's own packs -- cannot quietly fill in
   * the gaps a stranger would be left with.
   *
   * The handover goes through localStorage rather than sessionStorage, which
   * is per-tab: a tab opened with `noopener` does not inherit the opener's
   * session, and dropping `noopener` to make it would be a worse trade than
   * one key written and removed on read.
   */
  #previewPublished() {
    const { doc, report } = publishDocument(this.#model.toJSON());
    const key = `published-preview:${doc?.id || 'character'}:${Date.now()}`;
    try {
      localStorage.setItem(key, JSON.stringify({ doc, summary: describePublish(report) }));
    } catch (err) {
      this.#historyNote = `Could not open the preview: ${err.message}`;
      this.#render();
      return;
    }
    const url = new URL('../published.html', import.meta.url);
    url.searchParams.set('k', key);
    const opened = window.open(url.href, '_blank', 'noopener');
    this.#historyNote = opened
      ? `Published preview opened. ${describePublish(report)}`
      : 'The preview was blocked by the browser. Allow pop-ups for this page and try again.';
    this.#render();
  }

  /**
   * Put this character on the site the app is served from, and get a link.
   *
   * What leaves is exactly what the preview shows: the document through
   * `publishDocument`, carrying its own entries and no catalogue. The store
   * (functions/api/c) answers the first publish with an id and a token. The
   * token is kept in this browser under the character's id, so the next
   * publish moves the same link to a new revision instead of minting another
   * -- and a link this browser has lost the token for, or the store no longer
   * has, simply gets a fresh one. The link itself carries nothing but the id.
   *
   * A signed-in author also owns the link by account (functions/api/auth.js),
   * so a browser that knows the link's id and has no token -- another device,
   * where the id came with the character's server save -- publishes to it on
   * the session cookie. `character-publish` tells the page a publish landed.
   */
  async #publish() {
    const { doc, report } = publishDocument(this.#model.toJSON());
    const summary = describePublish(report);
    const body = JSON.stringify({ doc, summary });
    const api = new URL('../../api/c', import.meta.url);   // this file is app/js/; the store is /api/c
    const linkKey = `published-link:${doc?.id || 'character'}`;
    let kept = null;
    try { kept = JSON.parse(localStorage.getItem(linkKey) || 'null'); } catch { kept = null; }
    const send = (method, url, extra = {}) => fetch(url, {
      method, body, credentials: 'same-origin', headers: { 'content-type': 'application/json', ...extra },
    });

    this.#historyNote = 'Publishing…';
    this.#renderHeader();
    try {
      let res = kept?.id
        ? await send('PUT', `${api.href}/${kept.id}`, this.#linkAuth(kept))
        : null;
      // The link is gone, or was made by another browser: start a new one.
      if (res && (res.status === 403 || res.status === 404)) res = null;
      if (!res) res = await send('POST', api.href);
      if (res.status === 404 || res.status === 405) throw new Error('this copy of the app has no publishing server');
      const answer = await res.json().catch(() => null);
      if (!res.ok) throw new Error(answer?.error || `the server answered ${res.status}`);
      const link = {
        id: answer.id,
        token: answer.token || kept?.token || '',
        rev: answer.rev,
        ...(kept?.id === answer.id && kept?.grants ? { grants: kept.grants } : {}),
      };
      try { localStorage.setItem(linkKey, JSON.stringify(link)); } catch { /* private window: the link still works; the next publish makes a new one */ }
      this.dispatchEvent(new CustomEvent('character-publish', {
        detail: { id: doc?.id ?? null, link: { id: link.id, rev: link.rev } },
        bubbles: true,
        composed: true,
      }));
      this.#publishedLink = { url: this.#publishedUrl(link.id), rev: answer.rev, summary, copied: null };
      this.#historyNote = null;
    } catch (err) {
      this.#historyNote = `Could not publish: ${err.message.replace(/\.$/, '')}.`;
    }
    this.#renderHeader();
  }

  #publishedUrl(id) {
    const url = new URL('../published.html', import.meta.url);
    url.searchParams.set('s', id);
    return url.href;
  }

  /** Open the share link notice with its Unpublish button armed for a confirming press. */
  #armUnpublish() {
    const kept = this.#readPublishLink();
    if (!kept?.id) return;
    if (!this.#publishedLink) {
      this.#publishedLink = { url: this.#publishedUrl(kept.id), rev: kept.rev || 1, summary: '', copied: null };
    }
    this.#view.armedRemove = UNPUBLISH_ARM;
    this.#chromeMenu = false;
    this.#renderHeader();
    this.shadowRoot.querySelector(`[data-arm="${UNPUBLISH_ARM}"]`)?.focus();
  }

  /** Revoke GM grants and delete every revision of the published character. */
  async #unpublish() {
    const kept = this.#readPublishLink();
    if (!kept?.id) return;
    const headers = this.#linkAuth(kept);
    this.#historyNote = 'Unpublishing…';
    this.#renderHeader();
    try {
      for (const member of Object.keys(this.#relay.members || {})) {
        await fetch(this.#relayApi(kept.id, `grant/${encodeURIComponent(member)}`), {
          method: 'DELETE', credentials: 'same-origin', headers,
        }).catch(() => null);
      }
      this.#relay.members = {};
      this.#closeRelay();
      this.#writePublishLink({ ...kept, grants: {} });
      const res = await fetch(new URL(`../../api/c/${kept.id}`, import.meta.url), {
        method: 'DELETE', credentials: 'same-origin', headers,
      });
      if (res.status === 405) throw new Error('this copy of the app has no publishing server');
      if (!res.ok && res.status !== 404) {
        const answer = await res.json().catch(() => null);
        throw new Error(answer?.error || `the server answered ${res.status}`);
      }
      try { localStorage.removeItem(this.#publishLinkKey()); } catch { /* private window */ }
      this.#publishedLink = null;
      this.#historyNote = 'Unpublished. The link no longer opens this character.';
    } catch (err) {
      this.#historyNote = `Could not unpublish: ${err.message.replace(/\.$/, '')}.`;
    }
    this.#render();
  }

  /** The campaign link to the clipboard, and shown on the panel: selected where the clipboard is refused. */
  async #copyCampaignLink() {
    let copied = true;
    try { await navigator.clipboard.writeText(campaignLink(this.#model.data.campaign || {})); } catch { copied = false; }
    this.#campaignLinkShown = { copied };
    this.#render();
    if (!copied) this.shadowRoot.querySelector('[data-camplink]')?.select();
  }

  /** The share link to the clipboard, or selected where the clipboard is refused. */
  async #copyPublishedLink() {
    if (!this.#publishedLink) return;
    let ok = true;
    try { await navigator.clipboard.writeText(this.#publishedLink.url); } catch { ok = false; }
    this.#publishedLink.copied = ok;
    this.#renderHeader();
    if (!ok) this.shadowRoot.querySelector('.pubnote input')?.select();
  }

  /* ------------------------------------------------------------------ *
   * The card table: its actions, and its two windows.
   *
   * A card caster who streams the game wants the table on the shared
   * screen and the hand off it. So the table has two pop-out windows --
   * `cards.html?view=table` and `?view=hand` -- that draw the same zones the
   * tab draws (subsystems.cardTableView) and own nothing: this element
   * renders them on every render of its own and posts the markup over, and
   * a button pressed in one comes back as a message and runs through
   * #tableAction exactly as a press on the tab would. One model, three
   * faces.
   *
   * They talk over a BroadcastChannel named for the character rather than
   * through the opener handle, because a browser may turn a pop-up into a
   * tab, and a player may drag the window to another screen or open the
   * address in a tab of their own: every one of those still reaches the
   * sheet. The channel is open whenever a character is, and the markup is
   * posted only while a window has said hello and not yet goodbye.
   * ------------------------------------------------------------------ */

  /** The channel the windows listen on, for the character open now. */
  #cardChannel = null;
  /** The windows that have said hello, by the name each gave itself. */
  #cardViewers = new Set();
  /** The windows this element opened, by view, so a second press focuses rather than reopens. */
  #cardWindows = { table: null, hand: null };

  /** The channel's name: this character's, so two sheets open side by side do not cross. */
  #cardChannelName() { return `cs-cards:${this.#model?.data?.id || 'character'}`; }

  /* ------------------------------------------------------------------ *
   * The relay: a squad member handed to the GM.
   *
   * The GM is not on this origin, so the BroadcastChannel cannot reach
   * them; the relay (functions/api/c/relay.js) carries the same messages
   * over a WebSocket. This sheet stays the one copy of the character: it
   * renders the GM's page for each member handed over, and a press from
   * that page runs here, through #tableAction, if the allow-list in the
   * model says the GM may make it on that card. The grants ride with the
   * publish link in localStorage, so a reload picks them up again.
   * ------------------------------------------------------------------ */

  /** The relay's state: the socket, the grants by member id, and who is watching each. */
  #relay = { socket: null, tries: 0, members: {}, viewers: {}, closing: false };

  #publishLinkKey() { return `published-link:${this.#model?.data?.id || 'character'}`; }
  #readPublishLink() { try { return JSON.parse(localStorage.getItem(this.#publishLinkKey()) || 'null'); } catch { return null; } }
  #writePublishLink(link) { try { localStorage.setItem(this.#publishLinkKey(), JSON.stringify(link)); } catch { /* private window */ } }
  /** The header that proves a link is this browser's: its publish token. Without one, the session cookie has to. */
  #linkAuth(kept) { return kept?.token ? { authorization: `Bearer ${kept.token}` } : {}; }

  /** The relay's address for one call: `/api/c/<id>/<what>` (this file is app/js/). */
  #relayApi(id, what) { return new URL(`../../api/c/${id}/${what}`, import.meta.url); }

  /** The grants kept with the publish link, loaded when a character is installed; the socket follows. */
  #loadGrants() {
    const kept = this.isPublished ? null : this.#readPublishLink();
    this.#relay.members = kept?.grants && typeof kept.grants === 'object' ? kept.grants : {};
    this.#relay.viewers = {};
    if (Object.keys(this.#relay.members).length) this.#openRelay();
  }

  /** What the panels show of the grants: member id to { url, name, since, viewers }. */
  #grantsForCtx() {
    const out = {};
    for (const [member, g] of Object.entries(this.#relay.members)) out[member] = { ...g, viewers: this.#relay.viewers[member] || 0 };
    return out;
  }

  /** The control link for a member's grant: the GM's page on this app, with the published id, the member and the grant. */
  #grantUrl(id, member, token) {
    const url = new URL('../cards.html', import.meta.url);
    url.searchParams.set('view', 'control');
    url.searchParams.set('s', id);
    url.searchParams.set('m', member);
    url.hash = new URLSearchParams({ t: token }).toString();   // the fragment never reaches a server
    return url.href;
  }

  /** Hand a member to the GM: publish first if need be, make the grant, open the relay. */
  async #handOver(member) {
    const m = (this.#model?.data?.cardcasting?.calc?.squad || []).find((x) => x.id === member);
    if (!m) return;
    let kept = this.#readPublishLink();
    if (!kept?.id) {
      await this.#publish();
      kept = this.#readPublishLink();
      if (!kept?.id) return;   // #publish said why
    }
    this.#historyNote = `Handing ${m.name} over…`;
    this.#renderHeader();
    try {
      const res = await fetch(this.#relayApi(kept.id, 'grant'), {
        method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json', ...this.#linkAuth(kept) },
        body: JSON.stringify({ member, name: m.name }),
      });
      if (res.status === 404 || res.status === 405) throw new Error('this copy of the app has no relay');
      const answer = await res.json().catch(() => null);
      if (!res.ok) throw new Error(answer?.error || `the server answered ${res.status}`);
      this.#relay.members[member] = { name: m.name, token: answer.token, url: this.#grantUrl(kept.id, member, answer.token), since: new Date().toLocaleString() };
      this.#writePublishLink({ ...kept, grants: this.#relay.members });
      this.#historyNote = `The GM now controls ${m.name}. Copy the control link from the Squad panel. Keep this sheet open while the GM uses it.`;
      this.#openRelay();
    } catch (err) {
      this.#historyNote = `Could not hand ${m.name} to the GM: ${err.message.replace(/\.$/, '')}.`;
    }
    this.#render();
  }

  /** Take a member back: the GM's page is told and closed. */
  async #takeBack(member) {
    const kept = this.#readPublishLink();
    const g = this.#relay.members[member];
    if (!g) return;
    delete this.#relay.members[member];
    delete this.#relay.viewers[member];
    this.#writePublishLink({ ...(kept || {}), grants: this.#relay.members });
    if (kept?.id) {
      try {
        await fetch(this.#relayApi(kept.id, `grant/${encodeURIComponent(member)}`), { method: 'DELETE', credentials: 'same-origin', headers: this.#linkAuth(kept) });
      } catch { /* the link is gone from this sheet either way */ }
    }
    this.#historyNote = `You control ${g.name || 'the companion'} again.`;
    if (!Object.keys(this.#relay.members).length) this.#closeRelay();
    this.#render();
  }

  async #copyGrantLink(member) {
    const g = this.#relay.members[member];
    if (!g) return;
    let ok = true;
    try { await navigator.clipboard.writeText(g.url); } catch { ok = false; }
    this.#historyNote = ok ? 'Control link copied. Send it to the GM.' : 'The clipboard is not available. Select the link in the Squad panel and copy it.';
    this.#renderHeader();
  }

  /** Open the socket to the relay: a ticket bought with the publish token, then the socket. */
  async #openRelay() {
    const r = this.#relay;
    if (r.socket || r.closing || typeof WebSocket === 'undefined') return;
    const kept = this.#readPublishLink();
    if (!kept?.id || !Object.keys(r.members).length) return;
    let ticket;
    try {
      const res = await fetch(this.#relayApi(kept.id, 'ticket'), { method: 'POST', credentials: 'same-origin', headers: this.#linkAuth(kept) });
      ticket = (await res.json().catch(() => null))?.ticket;
      if (!res.ok || !ticket) throw new Error('no ticket');
    } catch {
      this.#relayRetry();
      return;
    }
    const url = this.#relayApi(kept.id, 'relay');
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
    url.searchParams.set('owner', ticket);
    let ws;
    try { ws = new WebSocket(url.href); } catch { this.#relayRetry(); return; }
    r.socket = ws;
    ws.addEventListener('open', () => { r.tries = 0; this.#postRelay(); });
    ws.addEventListener('message', this.#onRelayMessage);
    ws.addEventListener('close', () => {
      if (r.socket === ws) r.socket = null;
      if (!r.closing && Object.keys(r.members).length) this.#relayRetry();
    });
  }

  #relayRetry() {
    const r = this.#relay;
    const wait = Math.min(30000, 1000 * 2 ** Math.min(r.tries++, 5));
    setTimeout(() => { if (!r.closing && !r.socket && Object.keys(r.members).length) this.#openRelay(); }, wait);
  }

  #closeRelay() {
    const r = this.#relay;
    r.closing = true;
    const ws = r.socket;
    r.socket = null;
    try { ws?.close(); } catch { /* already closed */ }
    r.viewers = {};
    r.closing = false;
  }

  /** Draw the GM's page for every member handed over that someone is watching. */
  #postRelay() {
    const r = this.#relay;
    if (!this.#model || !r.socket || r.socket.readyState !== WebSocket.OPEN) return;
    for (const member of Object.keys(r.members)) {
      if (!r.viewers[member]) continue;
      const m = (this.#model.data.cardcasting?.calc?.squad || []).find((x) => x.id === member);
      const msg = {
        type: 'render',
        member,
        title: `${m?.name || r.members[member].name || 'Companion'} (GM control)`,
        html: subsystems.cardTableView(this.#model, this.#ctx(), 'control', member),
        features: m ? subsystems.companionFace(this.#model, m.kind, member) : '',
        theme: this.getAttribute('theme') || '',
        scheme: this.getAttribute('scheme') || '',
      };
      try { r.socket.send(JSON.stringify(msg)); } catch { /* closing */ }
    }
  }

  /** A message from the relay: who is watching, or a press from the GM. */
  #onRelayMessage = (e) => {
    let msg;
    try { msg = JSON.parse(e.data); } catch { return; }
    if (!msg || typeof msg !== 'object' || !this.#model) return;
    const r = this.#relay;
    if (msg.type === 'grants') {
      const before = JSON.stringify([r.viewers, Object.keys(r.members)]);
      r.viewers = Object.fromEntries((msg.members || []).map((g) => [g.member, Number(g.viewers) || 0]));
      // A grant the relay no longer holds -- taken back from another browser -- is dropped here too.
      const known = new Set((msg.members || []).map((g) => g.member));
      for (const member of Object.keys(r.members)) if (!known.has(member)) delete r.members[member];
      if (JSON.stringify([r.viewers, Object.keys(r.members)]) !== before) this.#render();
    } else if (msg.type === 'action') {
      const member = String(msg.member || '');
      const action = String(msg.action || '');
      const id = String(msg.id || '');
      let arg = String(msg.arg || '');
      if (!r.members[member] || !remoteAllowed(this.#model, member, action, id)) return;
      if (action === 'play') arg = remotePlayArg(arg, member);
      if (this.#tableAction(action, id, arg, { fromWindow: true })) this.#render();
    }
  };

  /** Open the channel for the character just installed, closing the last one's. */
  #openCardChannel() {
    this.#closeCardChannel();
    if (!this.#model || typeof BroadcastChannel === 'undefined') return;
    try {
      this.#cardChannel = new BroadcastChannel(this.#cardChannelName());
      this.#cardChannel.addEventListener('message', this.#onCardWindowMessage);
    } catch { this.#cardChannel = null; }
  }

  #closeCardChannel() {
    if (!this.#cardChannel) return;
    this.#cardChannel.removeEventListener('message', this.#onCardWindowMessage);
    this.#cardChannel.close();
    this.#cardChannel = null;
    this.#cardViewers.clear();
  }

  /**
   * One action on the card table, by name: what every table button does,
   * wherever it was pressed. Returns whether anything happened, which is
   * whether to render. `fromWindow` says the press was in a pop-out, whose
   * own button copied the Roll20 text already (the clipboard wants a
   * gesture in the document doing the copying, which that one had and this
   * one does not).
   */
  #tableAction(action, id, arg, { fromWindow = false } = {}) {
    const m = this.#model;
    if (!m) return false;
    if (action === 'window') { this.#openCardWindow(id); return false; }
    // The mode chooser opening on a card, or closing.
    if (action === 'pick') { this.#view.castPick = id || null; return true; }
    // A card opened out to read or edit, or folded back. A way of looking,
    // so it leaves the peek and the chooser alone.
    if (action === 'expand') {
      if (this.#view.openCards.has(id)) this.#view.openCards.delete(id); else this.#view.openCards.add(id);
      return true;
    }
    const t = m.data.cardcasting?.table || {};
    // A play's argument may carry the chooser's answers: `cast?mode=…&sp=…`.
    const [how, query] = String(arg ?? '').split('?');
    const answers = new URLSearchParams(query || '');
    // A cast, by any of its names: Cast and Ongoing from the hand, a trap
    // springing, a Retrace from the discard. Read before the action moves
    // the card.
    const casting = (action === 'play' && (!how || how === 'cast' || how === 'ongoing'))
      || (action === 'resolve' && (t.faceDown || []).includes(id))
      || action === 'retrace';
    this.#view.peek = [];
    this.#view.castPick = null;
    switch (action) {
      case 'start': m.tableStart(); break;
      case 'redraw': m.tableRedraw(); break;
      case 'next': m.tableNextRound(); break;
      case 'draw': m.tableDraw(1, 'draw'); break;
      case 'shuffle': m.tableShuffleDiscard(); break;
      case 'end': m.tableEnd(); break;
      case 'play': m.tablePlay(id, how || 'cast', { which: answers.get('mode') || null, sp: Number(answers.get('sp')) || 0, who: answers.get('who') ?? null, terrain: answers.get('terrain') || null }); break;
      case 'squad': m.tableSquad(id); break;
      case 'resolve': m.tableResolve(id); break;
      case 'reveal': m.tableReveal(id); break;
      case 'roll': m.tableRoll(id); break;
      case 'boost': m.tableBoost(id, arg); break;
      case 'exileRandom': m.tableExileRandom(Number(arg) || 1); break;
      case 'sp': m.tableSpend(id, Number(arg) || 1); break;
      case 'retrace': m.tableRetrace(id); break;
      case 'bury': m.tableBury(id); break;
      case 'move': m.tableMove(id, arg); break;
      case 'targets': m.tableTargets(id, arg); break;
      case 'tap': m.tableTap(id); break;
      case 'peek': this.#view.peek = m.tablePeek(Number(arg) || 1); break;
      default: return false;
    }
    if (casting && !fromWindow && m.data.cardcasting?.copyOnCast) {
      this.#copyRoll('card', id, m.tableCard(id)?.name || 'card', { mode: answers.get('mode') || null, who: answers.get('who') ?? null });
    }
    return true;
  }

  /** The address of one of the two windows, on this character's channel. */
  #cardWindowUrl(view) {
    const url = new URL('../cards.html', import.meta.url);
    url.searchParams.set('view', view);
    url.searchParams.set('ch', this.#cardChannelName());
    return url.href;
  }

  /** Open one of the two windows, or bring it forward if it is open. */
  #openCardWindow(view) {
    if (!(view in this.#cardWindows)) return;
    if (!this.#cardChannel) this.#openCardChannel();
    const open = this.#cardWindows[view];
    if (open && !open.closed) { open.focus(); return; }
    const size = view === 'table' ? 'width=1180,height=820' : 'width=1100,height=600';
    const win = window.open(this.#cardWindowUrl(view), `cs-cards-${view}`, `popup=yes,${size}`);
    if (!win) {
      this.#historyNote = 'The window was blocked by the browser. Allow pop-ups for this page and try again.';
      this.#render();
      return;
    }
    // Drawn when the page says hello (#onCardWindowMessage), and on every
    // render after that.
    this.#cardWindows[view] = win;
  }

  /** Draw the windows from the character as it is now: one message per view with a viewer. */
  #postCardWindows(only = null) {
    if (!only) this.#postRelay();
    if (!this.#model || !this.#cardChannel || !this.#cardViewers.size) return;
    const views = only ? [only] : ['table', 'hand'];
    for (const view of views) {
      if (![...this.#cardViewers].some((name) => name.startsWith(`${view}-`))) continue;
      this.#cardChannel.postMessage({
        type: 'cards:render',
        view,
        title: `${this.#model.data.identity?.name || this.#model.data.name || 'Character'}: ${view === 'table' ? 'table' : 'hand'}`,
        html: subsystems.cardTableView(this.#model, this.#ctx(), view),
        theme: this.getAttribute('theme') || '',
        scheme: this.getAttribute('scheme') || '',
      });
    }
  }

  /** A message from a window: hello, goodbye, or a press. */
  #onCardWindowMessage = (e) => {
    const msg = e.data;
    if (!msg || typeof msg !== 'object' || typeof msg.from !== 'string') return;
    const view = msg.view === 'hand' ? 'hand' : 'table';
    if (msg.type === 'cards:hello') { this.#cardViewers.add(msg.from); this.#postCardWindows(view); }
    else if (msg.type === 'cards:bye') this.#cardViewers.delete(msg.from);
    else if (msg.type === 'cards:action') {
      const done = this.#tableAction(String(msg.action ?? ''), String(msg.id ?? ''), String(msg.arg ?? ''), { fromWindow: true });
      if (done) this.#render();
    }
  };

  /** The sheet is going: tell the windows, close the ones this element opened, and hang up. */
  #closeCardWindows = () => {
    try { this.#cardChannel?.postMessage({ type: 'cards:close' }); } catch { /* already closed */ }
    for (const view of Object.keys(this.#cardWindows)) {
      const win = this.#cardWindows[view];
      this.#cardWindows[view] = null;
      try { if (win && !win.closed) win.close(); } catch { /* already gone */ }
    }
    this.#closeCardChannel();
    this.#closeRelay();
  };

  get isAdmin() { return this.getAttribute('role') === 'admin'; }

  /**
   * A sheet someone was sent rather than one they own.
   *
   * It hides the controls that act on a character this reader does not have:
   * Save and History write to a store keyed by a character that is not theirs,
   * Import and Reset would replace what they were sent. Export JSON stays --
   * being handed a read-only sheet is not a reason to be unable to take the
   * data away. Nothing here is a permission: it is an honest set of controls
   * for a document that has already left its author.
   */
  get isPublished() { return this.hasAttribute('published'); }

  /* ---------------- persistence ---------------- */

  /** How far the sheet may drift from the saved version before a snapshot. */
  get #snapshotEvery() {
    const n = Number(this.getAttribute('snapshot-every'));
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : SNAPSHOT_EVERY;
  }

  /** Changes between the canonical version and what is on screen. */
  get changeCount() { return this.#changes; }

  /**
   * What the change count is counted from.
   *
   * The saved version once there is one. Until then it is the sheet as this page
   * opened it, because there is no other fixed point: a character that has never
   * been saved has to count from somewhere, or the Save button would sit
   * disabled at zero changes and the first save could never be made.
   *
   * Not `#sourceDoc`, which is the document as converted or imported. That is
   * the right thing for Reset to restore but the wrong thing to count against --
   * `toJSON()` normalises a document on the way out, adding tracker state and
   * dropping derived values, so an untouched sheet would open reporting dozens
   * of changes it has not made.
   */
  get #baseline() { return this.#savedDoc ?? this.#openedDoc; }

  /**
   * Every edit lands here.
   *
   * The working state is written straight away and synchronously, which is the
   * whole reason it lives in localStorage: this is the write that has to have
   * happened if the tab is closed a moment later. Counting changes and taking a
   * snapshot are neither cheap nor urgent, so they wait for the typing to stop.
   */
  #persist() {
    if (!this.#model || !this.#history) return;
    this.#writeWorking();
    this.#keepUndoSoon();

    clearTimeout(this.#snapshotTimer);
    this.#snapshotTimer = setTimeout(() => this.#considerSnapshot(), 800);
  }

  /**
   * Write the working state, and say so when it does not land.
   *
   * `writeWorking` has always returned whether the write happened, and until
   * now every caller threw the answer away -- so a player whose localStorage
   * was full, or who was in a private window that gives none, kept editing a
   * sheet that had quietly stopped being written down and found out when they
   * closed the tab. Silence is the one wrong answer here: the sheet cannot fix
   * it, but it can stop the player from spending an evening on a character
   * that is not going to be there.
   *
   * The banner is toggled in place rather than through `#render()`, because
   * this is called on every edit and a wholesale re-render mid-word takes the
   * caret out of whatever is being typed. It is only touched when the state
   * actually turns over, so the ordinary path costs one boolean compare.
   */
  #writeWorking() {
    const ok = this.#history.writeWorking(this.#model.toJSON(), tabId()) !== false;
    if (ok === !this.#storageFailed) return ok;   // nothing has changed
    this.#storageFailed = !ok;
    const banner = this.shadowRoot?.querySelector('.savefail');
    if (banner) banner.hidden = ok;
    return ok;
  }

  /* ------------------------------------------------------------------ *
   * The same character in two windows.
   *
   * Each window keeps its own model and writes the working copy on every
   * change; nothing used to listen, so a deck built in one window and a
   * Save pressed there left the other window on the old state until a
   * reload. Every write to localStorage fires `storage` in the other
   * windows of the origin, so the working copy is the live channel: a
   * window whose copy changed under it adopts the new one. The canonical
   * version and the checkpoints live in IndexedDB, which fires nothing, so
   * a save stamps a marker key as well, and the other windows read their
   * saved version and their list again.
   *
   * A window being typed in waits until the field is left, since adopting
   * is a wholesale render and would take the caret; the latest copy wins
   * then. Two windows edited at once settle on whichever wrote last, which
   * is what one player with two windows means.
   * ------------------------------------------------------------------ */

  /** A copy from another window waiting for the field being typed in to be left. */
  #pendingSync = null;
  #syncTimer = null;

  /** Where this character's undo stacks are kept for a reload of this tab. */
  #undoStoreKey(id = this.#model?.data?.id) {
    return undoKey(this.getAttribute('storage-key') || workingKey(id || 'character'));
  }

  /** Keep the undo stacks a moment after the change that moved them. */
  #keepUndoSoon() {
    if (this.isPublished) return;
    clearTimeout(this.#undoSaveTimer);
    this.#undoSaveTimer = setTimeout(this.#keepUndoNow, 400);
  }

  #keepUndoNow = () => {
    if (this.#undoSaveTimer === null) return;
    clearTimeout(this.#undoSaveTimer);
    this.#undoSaveTimer = null;
    if (!this.#model || this.isPublished) return;
    writeUndo(this.#undoStoreKey(), this.#model.undoState());
  };

  /** The marker a save or a checkpoint stamps for the other windows. */
  #historyMarkKey() { return `${workingKey(this.#model?.data?.id || 'character')}:history`; }

  #markHistory() {
    try { localStorage.setItem(this.#historyMarkKey(), new Date().toISOString()); } catch { /* the other windows will see it on reload */ }
  }

  #onStorage = (e) => {
    if (!this.#model || this.isPublished || !e.key) return;
    const id = this.#model.data.id;
    if (e.key === workingKey(id)) {
      if (!e.newValue) return;
      let copy;
      try { copy = JSON.parse(e.newValue); } catch { return; }
      if (!copy?.data || !readableSchema(copy.data.schemaVersion)) return;
      try { migrateDocument(copy.data); } catch { return; }
      this.#pendingSync = copy.data;
      // Typing in the other window writes on every keystroke; settle first.
      clearTimeout(this.#syncTimer);
      this.#syncTimer = setTimeout(() => this.#applySync(), 250);
    } else if (e.key === this.#historyMarkKey()) {
      this.#syncHistory();
    }
  };

  /** Adopt the other window's working copy, unless a field here is being typed in. */
  #applySync() {
    const data = this.#pendingSync;
    if (!data || !this.#model) return;
    const active = this.shadowRoot?.activeElement;
    if (active?.matches?.('input, textarea, select, [contenteditable="true"]')) {
      active.addEventListener('blur', () => this.#applySync(), { once: true });
      return;
    }
    this.#pendingSync = null;
    const mine = this.#model.toJSON();
    if (JSON.stringify(data) === JSON.stringify(mine)) return;
    const changes = countChanges(mine, data, 500);
    // The pop-out windows listening to this sheet stay listening: adopting
    // reopens the channel, which forgets who said hello.
    const viewers = new Set(this.#cardViewers);
    this.#adoptDocument(data);
    for (const v of viewers) this.#cardViewers.add(v);
    this.#historyNote = `Loaded ${changes >= 500 ? 'the' : changes} change${changes === 1 ? '' : 's'} made in another window.`;
    this.#render();
  }

  /** Another window saved, or kept a checkpoint: the saved version and the list are read again. */
  async #syncHistory() {
    if (!this.#model || !this.#history) return;
    const model = this.#model;
    const canonical = await this.#history.readSaved();
    if (this.#model !== model) return;
    if (canonical?.data) this.#savedDoc = canonical.data;
    this.#staleSaved = !!canonical && !canonical.data;
    await this.#refreshSnapshots();
    if (this.#model !== model) return;
    this.#changes = this.#baseline ? countChanges(this.#baseline, this.#model.toJSON()) : 0;
    if (this.#changes < this.#snapshotAt) this.#snapshotAt = this.#changes;
    this.#renderHeader();
  }

  /**
   * Recount the drift from the saved version, and snapshot if it has gone far
   * enough.
   *
   * The trigger is measured from `#snapshotAt` rather than from zero, so
   * snapshots fall every `snapshot-every` changes -- at 20, 40, 60 -- instead of
   * on every edit once the sheet is 20 changes out.
   */
  async #considerSnapshot() {
    if (!this.#model || !this.#history || !this.#baseline) return;
    const before = this.#changes;
    const live = this.#model.toJSON();
    this.#changes = countChanges(this.#baseline, live);

    // Drifting back towards the saved version moves the next trigger back with
    // it, or undoing twenty edits would earn a snapshot for standing still.
    if (this.#changes < this.#snapshotAt) this.#snapshotAt = this.#changes;

    if (this.#changes - this.#snapshotAt >= this.#snapshotEvery) {
      this.#snapshotAt = this.#changes;
      try {
        await this.#history.snapshot(live, this.#changes);
        await this.#refreshSnapshots();
      } catch { /* no database or no room: editing carries on regardless */ }
    }
    // The header shows the count, so it only needs redrawing when it moved.
    if (this.#changes !== before) this.#renderHeader({ gentle: true });
  }

  /** Re-read the stored history, for the panel and the button's count. */
  async #refreshSnapshots() {
    this.#snapshots = this.#history ? await this.#history.list() : [];
  }

  /**
   * Make what is on screen the canonical version.
   *
   * The change count returns to zero and the snapshot trigger resets with it, so
   * the next twenty edits are measured from here.
   */
  async #save() {
    if (!this.#model || !this.#history) return;
    const model = this.#model;
    const history = this.#history;
    // Snapshot before the asynchronous write: later typing must not mutate
    // the baseline of the version that actually reached the database.
    const doc = structuredClone(model.toJSON());
    try {
      const saved = await history.save(doc);
      // Said before anything else can return: the version is in the database
      // whether or not this character is still the one on screen.
      this.dispatchEvent(new CustomEvent('character-save', {
        detail: { id: doc.id ?? null, character: doc, savedAt: saved?.savedAt ?? null },
        bubbles: true,
        composed: true,
      }));
      if (this.#model !== model) return;
      // Cloned for the same reason as in `#adoptDocument`: what `toJSON()`
      // returns still points into the live model.
      this.#savedDoc = structuredClone(doc);
      this.#staleSaved = false;
      await this.#refreshSnapshots();
      if (this.#model !== model) return;
      this.#changes = countChanges(doc, model.toJSON());
      this.#snapshotAt = 0;
      this.#resume = null;
      this.#historyNote = this.#changes
        ? 'Saved. Newer edits are still unsaved.'
        : 'Saved. This is the version the sheet will open on.';
      this.#markHistory();
    } catch (err) {
      if (this.#model !== model) return;
      this.#historyNote = `Could not save: ${err.message}.`
        + ' Your edits are kept and will be restored on reload.';
    }
    // Nothing outside the header depends on the saved version, and the body may
    // be several thousand inputs.
    this.#renderHeader();
  }

  /** A checkpoint was made, renamed or deleted: say so, for a host page that keeps a copy of them elsewhere. */
  #announceCheckpoints() {
    this.dispatchEvent(new CustomEvent('character-checkpoint', {
      detail: { id: this.#model?.data?.id ?? null },
      bubbles: true,
      composed: true,
    }));
  }

  /** Store the current state under a name, where nothing will evict it. */
  async #saveCheckpoint() {
    const label = this.#checkpointDraft.trim();
    if (!label || !this.#model || !this.#history) return;
    try {
      await this.#history.checkpoint(this.#model.toJSON(), label, this.#changes);
      this.#checkpointDraft = '';
      this.#historyNote = `Saved checkpoint “${label}”. It is kept until you delete it.`;
      await this.#refreshSnapshots();
      this.#markHistory();
      this.#announceCheckpoints();
    } catch (err) {
      this.#historyNote = `Could not save the checkpoint: ${err.message}.`;
    }
    this.#renderHeader();
  }

  /**
   * Open an earlier state.
   *
   * The restored document becomes the working state, not the canonical one --
   * looking at an old state is not the same as declaring it current, and the
   * player still has to press Save to mean that. The state being left behind is
   * filed first, so a restore is itself undoable.
   */
  async #restoreSnapshot(key) {
    if (!this.#history) return;
    try {
      const doc = await this.#history.load(key);
      const current = this.#model?.toJSON();
      if (current && this.#changes > 0) {
        try { await this.#history.snapshot(current, this.#changes); } catch { /* best effort */ }
      }
      this.#adoptDocument(doc);
      this.#writeWorking();
      this.#snapshotAt = this.#changes;
      this.#resume = null;
      const when = this.#snapshots.find((s) => s.key === key);
      this.#historyNote = `Restored ${when?.label ? `“${when.label}”` : 'that snapshot'}.`
        + ' Press Save to make it the version this sheet opens on.';
      await this.#refreshSnapshots();
    } catch (err) {
      this.#historyNote = `Could not restore it: ${err.message}.`;
    }
    this.#render();
  }

  /**
   * Reset: back to the character as converted or imported.
   *
   * Takes the working state, the canonical version and the automatic snapshots
   * with it, and leaves the named checkpoints alone -- a Reset pressed by
   * mistake should not be the one action a player cannot walk back.
   */
  async resetToSource() {
    if (this.#history) await this.#history.resetKeepingCheckpoints();
    this.#savedDoc = null;
    this.#changes = 0;
    this.#snapshotAt = 0;
    this.#resume = null;
    const src = this.getAttribute('src');
    if (src) await this.load(src);
    else if (this.#sourceDoc) await this.#adopt(structuredClone(this.#sourceDoc));
  }

  /**
   * Load a parsed document, as Import does.
   *
   * The file is vetted first so a wrong or stale one says why instead of
   * half-loading. A host page listens for `character-import` to add the
   * character to its own library; the sheet itself just shows it.
   */
  importDocument(doc, warnings = []) {
    const verdict = inspectDocument(doc);
    if (!verdict.ok) {
      this.#importError = verdict.error;
      this.#render();
      return { ...verdict, warnings };
    }
    this.#importError = null;
    // An imported document is its own source: local edits made against a
    // different character must not bleed into it.
    this.removeAttribute('src');
    this.character = doc;
    this.dispatchEvent(new CustomEvent('character-import', {
      detail: { character: structuredClone(doc), summary: verdict.summary, warnings },
      bubbles: true,
      composed: true,
    }));
    return { ...verdict, warnings };
  }

  /**
   * Read a File/Blob and import it.
   *
   * Two kinds of file arrive here. A `.json` is a document this app exported.
   * An `.xlsx` is a workbook straight out of Drive, which gets transcribed on
   * the spot — so a player handed nothing but a URL can still get their own
   * character in. The converter is pulled in only when a workbook actually
   * turns up, so a host page embedding the sheet does not carry it for nothing.
   *
   * Either way the file is read here in the page. Nothing is uploaded, and the
   * workbook itself is dropped once its contents have been transcribed; only
   * the resulting document is kept.
   */
  async importFile(file) {
    const name = file.name || '';
    const fail = (message) => {
      this.#importError = message;
      this.#render();
      return { ok: false, error: message, summary: null, warnings: [] };
    };

    if (/\.xls[xm]$/i.test(name)) {
      try {
        const { convertWorkbook, warningsFor, slug } = await import('./convert.js');
        const stem = name.replace(/\.[^.]*$/, '');
        const doc = await convertWorkbook(await file.arrayBuffer(),
          { id: slug(stem), title: stem });
        return this.importDocument(doc, warningsFor(doc));
      } catch (err) {
        return fail(`${name} could not be converted: ${err.message}`);
      }
    }

    let doc;
    try {
      doc = JSON.parse(await file.text());
    } catch (err) {
      return fail(`${name} is not valid JSON: ${err.message}`);
    }
    // An extension pack (or a library of them) is not a character. The sheet
    // cannot store one, but a host page with an extension manager can, so it
    // is handed up rather than refused; without a listener the player is told
    // what the file was.
    if (looksLikeExtension(doc) || looksLikeLibrary(doc)) {
      const event = new CustomEvent('extension-import', {
        detail: { extension: doc }, bubbles: true, composed: true, cancelable: true,
      });
      this.dispatchEvent(event);
      if (event.defaultPrevented) return { ok: true, error: null, summary: null, warnings: [], extension: true };
      return fail(`${name} is an extension pack, not a character. Open the page's Extensions and Rules dialog to bring it in.`);
    }
    return this.importDocument(doc);
  }

  /* ---------------- rendering ---------------- */

  #renderShell() {
    this.shadowRoot.innerHTML = `${SHEET_LINK}<div class="wrap"><p class="empty">Loading…</p></div>`;
  }

  /**
   * Re-render, then put focus back where it was.
   *
   * Editing rewrites the panel, which would otherwise drop focus mid-edit and
   * make tabbing through a row impossible.
   */
  /**
   * The box the sheet scrolls in: the element itself in the app page
   * (index.html gives it overflow-y: auto under a body that does not
   * scroll), a box it is embedded in elsewhere, else null for the page.
   */
  #scrollBox() {
    let el = this;
    while (el && el !== document.body) {
      const cs = getComputedStyle(el);
      if (/(auto|scroll)/.test(cs.overflowY) && el.scrollHeight > el.clientHeight + 1) return el;
      el = el.parentElement;
    }
    return null;
  }

  /**
   * The first card face the browser is drawing, and where its top is on the
   * screen -- read before a render, so the view can be put back to it after.
   * Faces above the view are placeholders (content-visibility), and reading
   * their boxes would lay each out; `checkVisibility` says which are drawn
   * without touching them.
   */
  #viewAnchor() {
    const faces = this.shadowRoot.querySelectorAll('[data-face]');
    if (!faces.length) return null;
    const drawn = [...faces].find((f) => typeof f.checkVisibility !== 'function' || f.checkVisibility({ contentVisibilityAuto: true }));
    if (!drawn) return null;
    return { key: drawn.dataset.face, top: drawn.getBoundingClientRect().top, box: this.#scrollBox() };
  }

  /**
   * Remember each deck face's height as the browser draws it. A face off the
   * screen is a placeholder (content-visibility), and a redraw replaces every
   * face with a new element that has no size of its own to remember -- so
   * the panel writes the last measured height on each one (`ctx.faceHeights`
   * in `cardFace`), and the placeholders above the view add up to what the
   * real faces did. Only a face being drawn is recorded: a skipped one would
   * report its placeholder back.
   */
  #watchFaces() {
    const faces = this.shadowRoot.querySelectorAll('[data-face]');
    if (!faces.length || typeof ResizeObserver !== 'function') return;
    this.#faceSizer ??= new ResizeObserver((entries) => {
      // The scroller does not anchor (overflow-anchor: none, for reasons of
      // its own), so this does it for the faces: a face wholly above the
      // view that changes height -- a placeholder giving way to the real
      // thing as it comes near -- would shift everything on the screen by
      // the difference, and the view is moved by the same amount instead.
      const box = this.#scrollBox();
      const edge = box ? box.getBoundingClientRect().top : 0;
      // The grid stretches every face in a row to the row's height, so the
      // faces of one row all report the same change: it counts once.
      const rows = new Set();
      let shift = 0;
      for (const e of entries) {
        const el = e.target;
        const key = el.dataset.face;
        const h = Math.round(e.borderBoxSize?.[0]?.blockSize ?? el.getBoundingClientRect().height);
        const was = this.#faceBox.get(key);
        this.#faceBox.set(key, h);
        const drawn = typeof el.checkVisibility !== 'function' || el.checkVisibility({ contentVisibilityAuto: true });
        if (drawn && h > 0) this.#faceHeights.set(key, h);
        if (was === undefined || h === was) continue;
        const rect = el.getBoundingClientRect();
        if (rect.bottom > edge + 1) continue;
        const row = Math.round(rect.top);
        if (rows.has(row)) continue;
        rows.add(row);
        shift += h - was;
      }
      if (shift) {
        if (box) box.scrollTop += shift;
        else window.scrollBy(0, shift);
      }
    });
    this.#faceSizer.disconnect();
    faces.forEach((f) => this.#faceSizer.observe(f, { box: 'border-box' }));
  }

  /** Scroll by however far the anchored face moved in the render, so the view stays where it was. */
  #holdAnchor(anchor) {
    if (!anchor) return;
    const again = this.shadowRoot.querySelector(`[data-face="${CSS.escape(anchor.key)}"]`);
    if (!again) return;
    const delta = again.getBoundingClientRect().top - anchor.top;
    if (Math.abs(delta) < 1) return;
    if (anchor.box) anchor.box.scrollTop += delta;
    else window.scrollBy(0, delta);
  }

  #rerender(activeInput) {
    if (this.#heldForTextDrag()) return;
    const key = controlKey(activeInput);
    const caret = activeInput?.selectionStart ?? null;
    /*
     * Was this change the player leaving the cell? A press on something else
     * fires the cell's `change` on the way out -- on the press, before the
     * press has done anything -- and rendering there rebuilt the panel under
     * it, so whatever the press was for went with the thing pressed. A click
     * is a press and a release on one element: a button or a box needed a
     * second go ("Add talent" from a half-typed row took two), a formula cell
     * never opened, and a cell clicked into came back focused by script with
     * the caret at 0 instead of where the click put it. Handing focus back to
     * the cell being left was worse -- the caret went straight back where the
     * player had just clicked out of, and a formula cell re-opened to its
     * source every time. So the render waits until the press is over.
     */
    const press = this.#pressLeaving(activeInput);
    if (press) {
      this.#oweRender(press);
      return;
    }
    if (PART_TYPES.has(activeInput?.type)) {
      this.#renderOnLeave(activeInput);
      return;
    }
    // Read before the render, which can take longer than the window.
    const tab = this.#lastTab && Date.now() - this.#lastTab.at < 150 ? this.#lastTab : null;
    this.#render();
    const next = key && this.shadowRoot.querySelector(key);
    if (!next) return;
    // A formula field that regains focus keeps showing its source. Set that
    // here rather than leaning on the focus event, which a browser window that
    // is not itself focused never fires.
    /*
     * The same leaving, by keyboard. A Tab fires the cell's change before the
     * browser moves focus, and the move lands on a control the re-render has
     * just replaced -- so nothing takes it and the cell keeps the caret. When
     * the last keystroke was a Tab, focus goes to the rebuilt cell's
     * neighbour instead: the next control in document order that can take
     * focus, or the previous one for Shift+Tab.
     */
    if (tab) {
      const focusable = [...this.shadowRoot.querySelectorAll('input, select, textarea, button, [tabindex]')]
        .filter((el) => !el.disabled && el.tabIndex >= 0 && el.getClientRects().length);
      const at = focusable.indexOf(next);
      const to = at >= 0 ? focusable[at + (tab.back ? -1 : 1)] : null;
      if (to) {
        to.closest('.xf')?.classList.add('editing');
        to.focus();
        // A number box too: it takes `select()`, though it will not take a caret.
        if (typeof to.select === 'function' && (CARET_TYPES.has(to.type) || to.type === 'number')) {
          try { to.select(); } catch { /* not a text control */ }
        } else caretToEnd(to);
        return;
      }
    }
    next.closest('.xf')?.classList.add('editing');
    // The same control, where it was: giving it focus must not scroll the
    // view, which the render has just put back where it stood.
    next.focus({ preventScroll: true });
    if (caret !== null && typeof next.setSelectionRange === 'function'
      && (CARET_TYPES.has(next.type) || next.tagName === 'TEXTAREA')) {
      try { next.setSelectionRange(caret, caret); } catch { /* unsupported input type */ }
    }
  }

  /**
   * Draw again once a date or time box being typed in is left (PART_TYPES),
   * once however many values it reported on the way. Leaving it by a press on
   * something else waits for that press, as any edit ended by one does.
   *
   * Whether it is still being typed in is not asked of the focus when the
   * value arrives: a box reports the value that completes a part while the
   * browser is moving its cursor on to the next part, and for that moment the
   * page's focus is on nothing. Asked then, the box looked left, was drawn
   * again, and its cursor went back to the month every other keystroke. So it
   * waits for the blur, and looks again a task later -- by when the cursor has
   * landed -- for a box that really has been left without one: a value set
   * from the calendar, or reported after the box lost focus.
   */
  #renderOnLeave(field) {
    if (this.#waitingToLeave.has(field)) return;
    this.#waitingToLeave.add(field);
    const left = () => {
      if (!this.#waitingToLeave.has(field)) return;
      this.#waitingToLeave.delete(field);
      field.removeEventListener('blur', left);
      const press = this.#pressLeaving(field);
      if (press) this.#oweRender(press); else this.#render();
    };
    field.addEventListener('blur', left);
    setTimeout(() => { if (this.shadowRoot.activeElement !== field) left(); }, 0);
  }

  /**
   * The press taking focus away from `field`, if that is what is happening:
   * one a moment ago, on something else. The moment runs from the release
   * once there has been one, because a tap on a touch screen moves focus
   * only when the finger lifts.
   */
  #pressLeaving(field) {
    const press = this.#lastPress;
    if (!press || !field || Date.now() - (press.up || press.at) >= 150) return null;
    const t = press.target;
    if (!t || t === field || field.closest?.('.xf, .prose')?.contains(t)) return null;
    return press;
  }

  /**
   * Put a render off until the press that ended an edit is over; see
   * `#rerender`. The edit is already in the model -- only the drawing waits.
   *
   * Over is a moment after the release, so the click the release makes has
   * run on the control it was aimed at (most controls render when clicked,
   * which pays this anyway). A press on a picker is over only once the
   * picker has changed or been left, because its list stays open until then.
   * A second's timer covers a release that never arrives.
   */
  #oweRender(press) {
    if (this.#renderOwed) clearTimeout(this.#renderOwed.timer);
    const picker = press.target?.closest?.(PICKERS);
    const owed = { until: picker ? 'picker' : 'release', timer: 0 };
    this.#renderOwed = owed;
    const pay = () => setTimeout(() => this.#payRender(owed), 0);
    if (picker) {
      // Left for another press, that press is waited out in turn.
      const done = () => {
        if (this.#renderOwed !== owed) return;
        const next = this.#pressLeaving(picker);
        if (next) this.#oweRender(next); else pay();
      };
      // A box typed in part by part reports a value per part; only leaving it
      // is the end of the press. See `#renderOnLeave`.
      if (!PART_TYPES.has(picker.type)) picker.addEventListener('change', done, { once: true });
      picker.addEventListener('blur', done, { once: true });
    } else if (press.up) pay();                     // let go already -- a tap -- so its click is running now
    else {
      // A press still held after the second is a drag, across a number to
      // select it, say: drawing under it would drop the selection. It is
      // looked at again each second, and given up on after ten.
      const wait = () => {
        owed.timer = setTimeout(() => {
          if (!press.up && this.#lastPress === press && Date.now() - press.at < 10000) wait();
          else this.#payRender(owed);
        }, 1000);
      };
      wait();
    }
  }

  /**
   * The render `#oweRender` held back, now the press is over. Focus and the
   * caret go to the new copy of whatever the press left them in -- read off
   * the old one before the render throws it away -- so a cell clicked into
   * opens where it was clicked, selection and all.
   */
  #payRender(owed) {
    if (this.#renderOwed !== owed) return;         // something has rendered since
    const active = this.shadowRoot.activeElement;
    const key = controlKey(active);
    const range = typeof active?.selectionStart === 'number'
      ? [active.selectionStart, active.selectionEnd, active.selectionDirection] : null;
    // A number box reports no range, but where the browser says what is
    // selected in it, a number dragged across comes back selected.
    let picked = false;
    if (!range && active?.type === 'number' && active.value !== '') {
      try { picked = String(document.getSelection?.() ?? '') !== ''; } catch { /* no selection to ask */ }
    }
    this.#render();
    const next = key && this.shadowRoot.querySelector(key);
    if (!next) return;
    next.closest('.xf')?.classList.add('editing');
    next.focus();
    if (range) {
      try { next.setSelectionRange(...range); } catch { /* not a text box after all */ }
    } else if (picked) {
      try { next.select(); } catch { caretToEnd(next); }
    } else caretToEnd(next);
  }

  #fail(msg) {
    this.shadowRoot.innerHTML = `${SHEET_LINK}<div class="wrap"><div class="panel"><h3>Character sheet</h3><p class="empty">${msg}</p></div></div>`;
  }

  /**
   * Every tab the sheet could show, as one list the tab bar and the manager
   * both read: the built-in tabs, the modelled sub-systems, and the workbook's
   * own worksheets. Each has a stable `key` -- the tab id, or `sys:<name>` for
   * a worksheet -- which is what `uiPrefs.tabOrder` lists; `id` is what the
   * panel switch is keyed on (a worksheet's is by index, and its index moves).
   */
  #tabEntries() {
    const d = this.#model.data;
    const modelled = this.#modelledSystems();
    const out = [];
    // Without mythic (a campaign rule) the feats tab is the feats alone, and
    // without Alternate Training its tab is not there at all -- left out here,
    // not hidden in the tab order, so it comes back where it was.
    const { mythic, altTraining } = campaignRules(d);
    for (const [id, base] of TABS) {
      if (FIXED_TABS.has(id)) continue;                // not the player's to arrange (see FIXED_TABS)
      if (id === 'altTraining' && !altTraining) continue;
      const m = modelled[id];
      const label = id === 'features' && !mythic ? 'Feats'
        : id === 'template' && (d.templates || []).length > 1 ? 'Templates' : base;
      out.push({
        key: id, id, label, kind: m ? 'modelled' : 'core',
        inUse: m ? m.has || m.tagged : true, has: m ? m.has : true,
        tagged: !!m?.tagged, weird: isWeirdTab(label),
      });
    }
    (d.sheetTabs || []).forEach((tab, index) => {
      out.push({
        key: `sys:${tab.name}`, id: `sys-${index}`, label: tab.name, kind: 'system',
        index, tab, inUse: tab.rows.length > 0, weird: isWeirdTab(tab.name),
      });
    });
    /*
     * What the player calls a tab, worn over what it is. The rename is a
     * label and nothing else -- every key, id and behaviour above stays put
     * -- and the GM's inspector view keeps the original on the bar so a
     * sheet reads the same across the whole table, with the player's word
     * for it in the tooltip instead. `base` is always the tab's own name;
     * `renamed` is the player's, when there is one.
     */
    return out.map((e) => {
      const renamed = this.#model.tabName(e.key);
      if (!renamed) return { ...e, base: e.label };
      return this.isAdmin
        ? { ...e, base: e.label, renamed, title: `Renamed by the player to “${renamed}”` }
        : {
          ...e, base: e.label, label: renamed, renamed, title: `Originally “${e.label}”`,
        };
    });
  }

  /** The tab bar: entries in `tabOrder`, skipping keys that no longer exist. */
  #barEntries() {
    const byKey = new Map(this.#tabEntries().map((e) => [e.key, e]));
    return this.#model.tabOrder().map((k) => byKey.get(k)).filter(Boolean);
  }

  #render() {
    if (!this.#model) return;
    if (this.#heldForTextDrag()) return;
    // The picker a search list hangs under is about to be replaced.
    this.#closeSearchList();
    if (this.#renderOwed) clearTimeout(this.#renderOwed.timer);
    this.#renderOwed = null;
    const bar = this.#barEntries();
    // A tab the search took you to that this view's bar does not carry rides
    // along as a guest, so the panel it holds can actually be shown.
    if (this.#visitTab && this.#visitTab.id !== this.#tab) this.#visitTab = null;
    if (this.#visitTab && !bar.some((e) => e.id === this.#visitTab.id)) {
      bar.push({ ...this.#visitTab, kind: 'visiting' });
    }
    // The guide sits last on every bar, and the audit after it for an admin.
    bar.push({ key: 'formulas', id: 'formulas', label: 'ƒx Formulas', kind: 'core' });
    if (this.isAdmin) bar.push({ key: 'audit', id: 'audit', label: 'Formula Audit', kind: 'core' });
    const allIds = [...bar.map((e) => e.id), 'systabs'];
    // The setup guide's Systems step is a page of its own, on no bar.
    if (this.#wizardOn()) allIds.push(WIZARD_TAB);
    if (!allIds.includes(this.#tab)) this.#tab = bar[0]?.id ?? 'systabs';
    if (this.#tab !== 'skills') this.#skillRowsKept = null;

    // Read once for the whole bar rather than per coloured tab: it is a
    // computed-style lookup, and the answer cannot change inside one render.
    const surface = this.#surface();

    /*
     * A long table scrolls inside its own box, and the markup below replaces
     * the box: without this, committing one cell half way down a twenty-level
     * grid sends the grid back to level 1. Kept by position among the panel's
     * boxes and by the tab they were on -- a render that changes tab, or
     * changes how many tables there are, has nothing to put back.
     */
    const scrolled = { tab: this.#tab, at: [...this.shadowRoot.querySelectorAll('.body .tablewrap')]
      .map((w) => [w.scrollTop, w.scrollLeft]) };
    // The first face still drawn, and where it sits on the screen. The deck
    // redraws fifty faces whose off-screen placeholders are not their real
    // heights, so without an anchor the view lands a few pixels off per face
    // above it, and an edit makes the page jump.
    const anchor = this.#viewAnchor();

    this.shadowRoot.innerHTML = `
      ${SHEET_LINK}
      <div class="wrap">
        ${this.#header()}
        <div class="tabrail">
        ${/* The rail's own scroll box in the side layout, so the copied roll's
             slot below can hang outside it. A plain wrapper on the bar. */''}
        <div class="railbody">
        ${/* A host page's own things, above the sheet's: app/index.html puts
             its roster here when the rail is a column, so one sidebar carries
             the characters and then the open one's tabs. Nothing, otherwise. */''}
        <slot name="rail"></slot>
        <div class="railtop">${this.#sessionStrip()}${this.#railActions()}</div>
        <nav class="tabs" role="tablist" aria-label="Character sheet sections">
          ${bar.map((e) => {
    // A colour is a normalised `#rrggbb` or nothing, so it is safe in the
    // style attribute; the class list is built rather than written inline
    // because a tab can be both a guest and coloured.
    const color = this.#model.tabColor(e.key);
    // Two properties, not one: `--tab-color` draws the edge and the wash and is
    // the hue as picked; `--tab-ink` is what the label is set in, and is that
    // hue taken far enough to be read on this theme. See `#applyCharacterColor`.
    const tint = color ? `--tab-color:${color};--tab-ink:${readableOn(color, surface)}` : '';
    const cls = [e.kind === 'visiting' ? 'visiting' : '', color ? 'tinted' : ''].filter(Boolean).join(' ');
    return `
            <button data-view role="tab" id="tab-${e.id}" data-tab="${e.id}" data-tabkey="${esc(e.key)}"
              aria-selected="${this.#tab === e.id}" aria-controls="sheet-panel"
              tabindex="${this.#tab === e.id ? '0' : '-1'}"
              ${cls ? `class="${cls}"` : ''}${tint ? ` style="${tint}"` : ''}
              ${e.kind === 'visiting' ? 'title="This tab is not on this view’s bar. You opened it from search."'
    : e.title ? `title="${esc(e.title)}"` : ''}
              ${FIXED_TABS.has(e.key) || e.kind === 'visiting' ? '' : 'data-tabdrag'}>${esc(e.label)}</button>`;
  }).join('')}
          <button data-view role="tab" id="tab-systabs" data-tab="systabs" aria-selected="${this.#tab === 'systabs'}"
            aria-controls="sheet-panel" tabindex="${this.#tab === 'systabs' ? '0' : '-1'}"
            aria-label="Settings" title="Campaign rules and tab settings">⚙</button>
        </nav>
        </div>
        <div class="rollslot">${this.#slotHtml()}</div>
        </div>
        ${this.#tabColorMenuHtml()}
        <div class="main">
        ${this.#notices()}
        ${this.#wizardBar()}
        <div class="body" id="sheet-panel" role="tabpanel" aria-labelledby="tab-${this.#tab}"
          tabindex="0">${this.#panel()}</div>
        </div>
      </div>`;
    this.#rememberTab();
    this.#applyCharacterColor();
    this.#bind();
    this.#wizardFocus();
    this.#showActiveTab();
    this.#fillJumpTo();
    this.#markLongText();
    // null for a sheet drawn while hidden, which has no width to go by.
    this.#renderedNarrow = this.clientWidth ? this.clientWidth <= 620 : null;
    this.#stackRows();
    // After the stacking, which decides whether a table has columns at all.
    applyColumnWidths(this.shadowRoot, readColumnWidths(), { stacked: this.clientWidth <= 620 });
    this.#layoutVeils();
    this.#clampHints();
    this.#fitRail();
    // Last of the layout, since every step above can change a box's height.
    const wraps = [...this.shadowRoot.querySelectorAll('.body .tablewrap')];
    if (scrolled.tab === this.#tab && wraps.length === scrolled.at.length) {
      wraps.forEach((w, i) => {
        const [top, left] = scrolled.at[i];
        if (top) w.scrollTop = top;
        if (left) w.scrollLeft = left;
      });
    }
    this.#holdAnchor(anchor);
    this.#watchFaces();
    if (this.isPublished) this.#lockPublished();
    // The palette outlives the markup around it: innerHTML dropped it, and the
    // node (with its listeners) is still here to be put back.
    if (this.#palette) this.shadowRoot.append(this.#palette);
    // Same trick, and for a stronger reason: a live region that is replaced is
    // a live region a reader has stopped watching.
    this.shadowRoot.append(this.#liveRegion());
    // The formula lookup, the same way: it is not part of any tab, and an open
    // one keeps its search and shows the values as they are after this edit.
    this.shadowRoot.append(this.#formulaDrawer());
    if (this.#fxOpen) this.#fxRefresh();
    this.#announceChanges();
    this.#postCardWindows();
  }

  /**
   * The one thing the sheet is for, said out loud.
   *
   * Everything here recalculates: change Dex and AC moves, and Reflex, and
   * initiative, and twelve skills. On screen that is the whole point and it is
   * plain to see. To a screen reader it was silent -- the sheet had exactly one
   * `aria-live` region in it, the palette's result count -- so the effect of an
   * edit was something you had to go and look for, field by field, to find out
   * whether the thing you came to do had worked.
   *
   * Six values rather than every derived one: hit points, AC, the three saves
   * and initiative are what a player is watching when they change anything, and
   * a region that reads out forty numbers is a region nobody leaves on. Capped
   * at three, because past that the sentence stops being a sentence.
   *
   * `polite`, and on a timer: an edit can land several renders in a row (a
   * recompute, then the change count, then a snapshot) and a region that
   * re-announces the same move three times is worse than one that is quiet.
   */
  /*
   * The pull-out formula lookup at the side of the sheet (ui/formula-drawer.js).
   * Made once and put back after every render, like the palette, so the search
   * and its focus survive edits; opening it never changes the tab.
   */
  #fx = null;
  #fxOpen = false;
  #fxQuery = '';
  #fxCopiedTimer = null;

  #formulaDrawer() {
    if (this.#fx) return this.#fx;
    const box = document.createElement('div');
    box.className = 'fxdrawer';
    box.innerHTML = formulaDrawerHtml();
    box.addEventListener('click', (e) => {
      if (e.target.closest('[data-fxtoggle]')) { this.#fxToggle(); return; }
      const copy = e.target.closest('[data-fxcopy]');
      if (copy) this.#fxCopy(copy.dataset.fxcopy);
    });
    box.querySelector('[data-fxquery]').addEventListener('input', (e) => {
      this.#fxQuery = e.target.value;
      this.#fxRefresh();
    });
    box.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.#fxOpen) { e.stopPropagation(); this.#fxToggle(false); }
    });
    this.#fx = box;
    return box;
  }

  #fxToggle(open = !this.#fxOpen) {
    this.#fxOpen = open;
    const box = this.#formulaDrawer();
    box.querySelector('.fxpanel').hidden = !open;
    box.classList.toggle('open', open);
    box.querySelector('.fxhandle').setAttribute('aria-expanded', String(open));
    if (open) {
      this.#fxRefresh();
      box.querySelector('[data-fxquery]').focus();
    } else {
      box.querySelector('.fxhandle').focus();
    }
  }

  #fxRefresh() {
    if (!this.#model || !this.#fx) return;
    this.#fx.querySelector('.fxresults').innerHTML = formulaDrawerResults(this.#model, this.#fxQuery);
  }

  async #fxCopy(text) {
    const note = this.#fx?.querySelector('.fxcopied');
    let ok = true;
    try { await navigator.clipboard.writeText(text); } catch { ok = false; }
    if (!note) return;
    note.textContent = ok ? `Copied ${text}` : `Could not copy: ${text}`;
    note.hidden = false;
    clearTimeout(this.#fxCopiedTimer);
    this.#fxCopiedTimer = setTimeout(() => { note.hidden = true; }, 2200);
  }

  #liveRegion() {
    if (!this.#live) {
      this.#live = document.createElement('p');
      this.#live.className = 'srlive';
      this.#live.setAttribute('aria-live', 'polite');
      this.#live.setAttribute('aria-atomic', 'true');
    }
    return this.#live;
  }

  /** The handful a player is watching when they change something. */
  #headlineValues() {
    const c = this.#model?.data;
    if (!c) return null;
    return {
      'Hit points': this.#model.hpState?.max,
      AC: c.defenses?.ac,
      Fortitude: c.saves?.fortitude?.total,
      Reflex: c.saves?.reflex?.total,
      Will: c.saves?.will?.total,
      Initiative: c.hp?.initiative,
    };
  }

  #announceChanges() {
    const now = this.#headlineValues();
    if (!now) return;
    const before = this.#watched;
    this.#watched = now;
    // Nothing to compare against on the first render of a character: opening a
    // sheet is not a change to it.
    if (!before) return;
    const moved = Object.keys(now)
      .filter((k) => before[k] !== undefined && now[k] !== undefined && before[k] !== now[k])
      .map((k) => `${k} ${before[k]} to ${now[k]}`);
    if (!moved.length) return;
    const said = moved.slice(0, 3).join(', ')
      + (moved.length > 3 ? `, and ${moved.length - 3} more` : '');
    clearTimeout(this.#liveTimer);
    this.#liveTimer = setTimeout(() => {
      if (this.#live && this.isConnected) this.#live.textContent = said;
    }, 400);
  }

  /**
   * Take the writing out of a published sheet, and leave the reading in.
   *
   * A reader still has to be able to get around: open a tab, fold a panel
   * down, click a maneuver's name to see what it does. Those are the whole
   * value of being sent a sheet rather than a screenshot, and all three only
   * move `uiPrefs`, which on a published sheet is discarded with the tab. So
   * the split is not "interactive or not" -- it is between what changes the
   * character and what changes the view of it.
   *
   * Deny by default, because the actions that change a character outnumber the
   * ones that do not by about ten to one, and a mutation left live by an
   * oversight is worse than a fold that stops working. Fields go `readonly`
   * rather than `disabled` wherever the browser will still let the text be
   * selected: a reader who wants to copy a number out should be able to.
   *
   * This runs after every render because `#render` rewrites the markup
   * wholesale, so there is nothing here to keep in sync -- the lock is simply
   * re-applied to whatever was just drawn.
   */
  #lockPublished() {
    const root = this.shadowRoot;
    for (const el of root.querySelectorAll('input, select, textarea')) {
      // A checkbox, radio, colour well or file input has no readonly state the
      // browser honours, so those are the ones that have to be disabled.
      if (el.matches('input[type="checkbox"], input[type="radio"], input[type="color"], input[type="file"], select')) {
        el.disabled = true;
      } else {
        el.readOnly = true;
      }
    }
    for (const el of root.querySelectorAll('[contenteditable="true"]')) el.contentEditable = 'false';
    for (const btn of root.querySelectorAll('button')) {
      if (!btn.matches(READERS_KEEP)) btn.disabled = true;
    }
  }

  /**
   * Light the bracket under the caret, and the one that answers it.
   *
   * Bound to the shadow root once and never again: it is delegated, and the
   * root outlives every render, so this is the one listener on the sheet that
   * must not be re-bound by #bind(). The mirror it draws lives inside the
   * field's own wrapper and is dropped with the rest of the markup on the next
   * render -- the focus that follows a render draws it again.
   *
   * Nothing here touches the model or the value. If any of it throws on a
   * browser that does something unusual with selections, the field still works
   * and the sheet still saves.
   */
  #bindBracketMatching() {
    const root = this.shadowRoot;
    const draw = (el) => { try { showBrackets(el); } catch { /* a hint, not a feature */ } };
    root.addEventListener('focusin', (e) => draw(e.target));
    root.addEventListener('focusout', (e) => hideBrackets(e.target));
    // Typing, arrow keys, clicking into the middle of a formula, and dragging
    // the field's own scroll are each a way of standing somewhere else.
    for (const kind of ['input', 'keyup', 'pointerup']) {
      root.addEventListener(kind, (e) => draw(e.target));
    }
    root.addEventListener('scroll', (e) => draw(e.target), true);
  }

  /**
   * The panel a `.working` number opens.
   *
   * Bound to the shadow root once and never again, exactly like bracket
   * matching above and for the same reason: the root outlives every render and
   * the markup does not. The panel itself is kept on the instance and put back
   * whenever a render has thrown it away -- see `#breakdownPanel`.
   *
   * Hover is mouse-only, deliberately. A touch fires `pointerover` on the tap
   * that would open the panel and then never fires the leave that would close
   * it, so touch gets a press of its own instead: press a number to open it,
   * press it again or press anywhere else to put it away.
   *
   * None of this is a new way in. These numbers were never focusable, and the
   * `title` they carried was never reachable from the keyboard either. This
   * replaces what the mouse could already do; it does not pretend to have
   * added the keyboard route that is still missing.
   */
  #bindBreakdowns() {
    const root = this.shadowRoot;
    // Hovering the panel counts as hovering the number it belongs to, or
    // reaching for its scrollbar would be the thing that closed it.
    const at = (e) => {
      const t = e.target;
      if (t && this.#bdPop && (t === this.#bdPop || this.#bdPop.contains(t))) return this.#bdAnchor;
      // A sphere talent's ✦, a folded talent note and a forwarded bonus's
      // badge open the same panel: it wraps and scrolls, which a native
      // tooltip holding a page of rules text does neither of.
      return t?.closest?.('[data-bd], [data-tpop], [data-fwd], [data-tip]') ?? null;
    };
    root.addEventListener('pointerover', (e) => {
      if (e.pointerType !== 'mouse' || this.#bdPinned) return;
      const el = at(e);
      if (el) this.#openBreakdown(el);
      else this.#closeBreakdown(BREAKDOWN_GRACE);
    });
    root.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse') return;
      // A tap on a ladder cell's ⓘ, or on a line of the panel that goes to
      // where it comes from, is handled by the click that follows it.
      if (e.target?.closest?.('[data-cfpeek], [data-bd-goto]')) return;
      // A tap on a folded note opens the note itself, which on a phone is the
      // better way to read it; a panel as well would be left standing on a
      // line the render that follows has already replaced.
      if (e.target?.closest?.('.notepeek')) return;
      const el = at(e);
      if (el && el !== this.#bdAnchor) this.#openBreakdown(el);
      else this.#closeBreakdown();
    });
    // A ladder cell's ⓘ: press to open what the feature does, press again or
    // anywhere else to put it away. The panel itself is not "anywhere else",
    // so a formula in the text can still be pointed at.
    root.addEventListener('click', (e) => {
      const btn = e.target?.closest?.('[data-cfpeek]');
      if (btn) { e.preventDefault(); this.#togglePeek(btn); return; }
      // A line of the panel: put the panel away and go to the field the line
      // comes from, the way the Formulas tab goes to where a formula is.
      const go = e.target?.closest?.('[data-bd-goto]');
      if (go && this.#bdPop?.contains(go)) {
        e.preventDefault();
        const place = go.dataset.bdGoto;
        this.#closeBreakdown();
        this.#formulaJump(place);
        return;
      }
      if (this.#bdPinned && !this.#bdPop?.contains(e.target)) this.#closeBreakdown();
    });
    root.addEventListener('keydown', (e) => { if (e.key === 'Escape') this.#closeBreakdown(); });
    // A table scrolling under an open panel. The document-level listener in
    // `connectedCallback` cannot see this one: scroll events are not composed,
    // so they never cross the shadow boundary. The panel's own scrollbar is
    // not the sheet moving, and is left alone.
    root.addEventListener('scroll', (e) => {
      if (this.#bdPop?.contains(e.target)) return;
      this.#closeBreakdown();
    }, true);
    // The element itself, where a host scrolls the sheet inside its own box
    // (the app page does): that scroll is on the host, not in the shadow root.
    this.addEventListener('scroll', () => this.#closeBreakdown());
    // Leaving the sheet altogether. `pointerover` only fires on arrival, so
    // without this the last panel would be left standing over the host page.
    // Mouse only: a touch fires `pointerleave` as the finger lifts, which
    // closed the panel the same tap had just opened.
    this.addEventListener('pointerleave', (e) => {
      if (e.pointerType === 'mouse') this.#closeBreakdown();
    });
  }

  /**
   * The one panel, made once and put back whenever a render has removed it.
   *
   * Same bargain as the palette and the live region: `innerHTML` takes
   * everything in the shadow root with it, and the reference here is what
   * survives. Unlike those two it is re-appended lazily rather than at the end
   * of every render, because nothing needs it to exist until something is
   * hovered -- and a sheet nobody hovers should not be paying for it.
   *
   * `manual` rather than `auto`: an auto popover light-dismisses on the first
   * press anywhere, which on a phone is the same press that opened it.
   */
  #breakdownPanel() {
    if (!this.#bdPop) {
      const pop = document.createElement('div');
      pop.className = 'bdpop';
      pop.setAttribute('role', 'tooltip');
      pop.popover = 'manual';
      this.#bdPop = pop;
    }
    if (!this.#bdPop.isConnected) this.shadowRoot.append(this.#bdPop);
    return this.#bdPop;
  }

  /**
   * Open the panel on one number.
   *
   * The breakdown is asked for here rather than carried in the markup, so what
   * the panel shows is the model as it stands and never a render old. The key
   * is all the markup holds; `data-bdx` is the one sentence the panel could
   * not work out for itself ("Base 43 -- with 2 conditions applied").
   *
   * A browser with no popover API falls out at the `showPopover` check with
   * the number's `title` still on it, which is the whole of the fallback: the
   * plain working, drawn by the operating system, exactly as before.
   */
  /**
   * A name box whose row has a note the packs can fill (`data-notefill`, the
   * list's scope, and `data-noterow`, the row): once the name is written, an
   * empty note takes the pack's text, as a talent's does. Says whether it did.
   */
  #fillNoteFor(input) {
    const scope = input.dataset.notefill;
    return scope ? this.#model.fillNotes(scope, input.dataset.noterow) > 0 : false;
  }

  #openBreakdown(el) {
    clearTimeout(this.#bdTimer);
    if (el === this.#bdAnchor) return;
    // What goes in it depends on what was pointed at: a number's working,
    // what the sphere catalogue says about a talent, or the rules forwarding a
    // bonus to where its badge sits. All are asked for now.
    const talent = el.dataset.tpop !== undefined;
    const fwd = el.dataset.fwd;
    // A plain rule on a chip (`data-tip`, with `data-tiphead` as its name):
    // the text the markup already carries, in the panel instead of a title.
    const tip = el.dataset.tip;
    const b = talent || fwd || tip !== undefined ? null : this.#model?.breakdown?.(el.dataset.bd);
    const html = talent ? talentPopHtml(this.#model, el.dataset.tpop)
      : fwd ? badges.forwardedPop(this.#model, fwd, el.dataset.fwdx || '')
        : tip !== undefined ? (tip ? `${el.dataset.tiphead ? `<div class="bdhead"><span class="bdname">${esc(el.dataset.tiphead)}</span></div>` : ''}<div class="peektext">${esc(tip)}</div>` : '')
          : (b ? breakdownHtml(b, el.dataset.bdx || '', { goes: (place) => knownPlace(this.#model, place) }) : '');
    if (!html) { this.#closeBreakdown(); return; }
    const pop = this.#breakdownPanel();
    if (typeof pop.showPopover !== 'function') return;
    this.#closeBreakdown();
    // Rules text wants a wider measure than a column of modifiers does.
    pop.classList.toggle('wide', talent);
    pop.innerHTML = html;
    try {
      if (!pop.matches(':popover-open')) pop.showPopover();
    } catch { return; }
    /*
     * The native tooltip is still armed on this number and would arrive on top
     * of the panel a second later, so it is put aside while the panel is up and
     * given back the moment it goes. Aside rather than dropped: the markup that
     * a reader, a printer, or a browser without any of this sees is the markup
     * the panels wrote.
     */
    this.#bdTitle = el.getAttribute('title');
    if (this.#bdTitle !== null) el.removeAttribute('title');
    this.#bdAnchor = el;
    this.#placeBreakdown();
  }

  /**
   * Open the panel on a ladder cell's ⓘ, with what the cell's features do.
   *
   * The same panel the breakdowns use, pinned: it was asked for, so it stays
   * until it is dismissed. The content is looked up now, from the cell's text,
   * so it is the notes as they stand.
   */
  #togglePeek(el) {
    if (el === this.#bdAnchor) { this.#closeBreakdown(); return; }
    let html = '';
    try {
      const { c, t } = JSON.parse(el.dataset.cfpeek);
      html = lore.featurePeekHtml(this.#model, c, t);
    } catch { html = ''; }
    if (!html) { this.#closeBreakdown(); return; }
    const pop = this.#breakdownPanel();
    if (typeof pop.showPopover !== 'function') return;
    this.#closeBreakdown();
    pop.classList.remove('wide');
    pop.innerHTML = html;
    try {
      if (!pop.matches(':popover-open')) pop.showPopover();
    } catch { return; }
    this.#bdTitle = el.getAttribute('title');
    if (this.#bdTitle !== null) el.removeAttribute('title');
    this.#bdAnchor = el;
    this.#bdPinned = true;
    this.#placeBreakdown();
  }

  /**
   * Put it away -- after `delay` ms, so that crossing the gap between the
   * number and the panel is not the thing that closes it. Any open call in the
   * meantime cancels the wait.
   */
  #closeBreakdown(delay = 0) {
    clearTimeout(this.#bdTimer);
    if (delay) {
      this.#bdTimer = setTimeout(() => this.#closeBreakdown(), delay);
      return;
    }
    this.#bdPinned = false;
    const el = this.#bdAnchor;
    // A render may have replaced the node this was standing on. Handing its
    // title back is then pointless rather than harmful, and the node it goes
    // to is on its way to the garbage collector either way.
    if (el && this.#bdTitle !== null) el.setAttribute('title', this.#bdTitle);
    this.#bdTitle = null;
    this.#bdAnchor = null;
    try {
      if (this.#bdPop?.matches(':popover-open')) this.#bdPop.hidePopover();
    } catch { /* already gone, with the render that removed it */ }
  }

  /**
   * Stand the panel beside the number, in viewport coordinates.
   *
   * The arithmetic is `placeAt` in ui/breakdown-popover.js, which is pure and
   * tested; this is the half that has to touch the DOM to measure.
   */
  #placeBreakdown() {
    const pop = this.#bdPop;
    const el = this.#bdAnchor;
    if (!pop || !el) return;
    /*
     * The stylesheet owns the phone breakpoint and says so through
     * `--bd-sheet`. Below it the panel is a strip along the bottom of the
     * window with nothing to be placed against, and the only job here is to
     * clear the coordinates a wider window left inline -- an inline style
     * would otherwise outrank the rule that puts it there.
     */
    if (getComputedStyle(pop).getPropertyValue('--bd-sheet').trim()) {
      pop.style.left = '';
      pop.style.top = '';
      pop.classList.remove('above');
      pop.classList.add('below');
      return;
    }
    const spot = placeAt(
      el.getBoundingClientRect(),
      pop.getBoundingClientRect(),
      { width: window.innerWidth, height: window.innerHeight },
    );
    pop.style.left = `${spot.left}px`;
    pop.style.top = `${spot.top}px`;
    pop.classList.toggle('below', spot.below);
    pop.classList.toggle('above', !spot.below);
  }

  /**
   * Who this is: the portrait, the name, and the two lines under it.
   *
   * No controls. They used to live here -- ten buttons at one weight, in one
   * row, wrapping to four rows and 104px on a phone -- and they went to the
   * rail, which is the part of the sheet that stays on screen. What is left is
   * the part you read once, which is also the part that can afford to scroll
   * away. See `#railActions`.
   */
  #header() {
    const c = this.#model.data;
    const i = c.identity;
    const classes = c.classes.map((x) => x.name).filter(Boolean).join(' / ');
    // A character started blank has no source sheet to differ from.
    const diff = c.source?.kind === 'blank' ? [] : this.#model.diffFromSource();
    return `
      <header class="head">
        ${portraitHtml(i.image, i.imageFrame)}
        <div class="head-main">
          <div class="name">${val(i.name)}</div>
          ${monster.headerSubtitle(this.#model) || `<div class="subtitle">
            Level ${val(i.level)} ${val(i.race)}${i.variant ? ` (${esc(i.variant)})` : ''}
            ${classes ? ` &middot; ${esc(classes)}` : ''}
            ${i.alignment ? ` &middot; ${esc(i.alignment)}` : ''}
          </div>`}
          <div class="subtitle">
            ${i.mythicPath && campaignRules(this.#model.data).mythic ? `${esc(i.mythicPath)} ${val(i.mythicTier)}` : ''}
            ${i.specialty && specialtyInPlay(this.#model.data) ? ` &middot; ${esc(i.specialty)}` : ''}
            ${diff.length ? `<span class="dirty"> &middot; <span title="${esc(diff.map((d) => `${d.label}: ${d.was} → ${d.now}`).join('\n'))}"
              >${diff.length} value${diff.length === 1 ? '' : 's'} changed from source sheet</span>
              <button class="linkish" data-action="accept-source"
                title="Reset the count of values changed from the source sheet.">clear</button></span>` : ''}
          </div>
        </div>
      </header>`;
  }

  /**
   * The two controls worth a permanent place, and a menu for the other eight.
   *
   * Ten buttons at equal weight is a list, not a toolbar: everything is
   * findable and nothing is obvious, and the two that are pressed every few
   * minutes -- Search and Save -- sat fifth and first among things pressed
   * twice a month. So those two ride the rail, where they are always to hand,
   * and the rest are one press away behind `⋯`.
   *
   * Search keeps its shortcut on its face, because that is how the second
   * press of it stops needing the button. Save wears the change count and
   * goes quiet when there is nothing to save.
   */
  #railActions() {
    return `<div class="railactions">
        ${/* Filled from the panel headings after each render; see `#fillJumpTo`. */''}
        <select class="jumpto" aria-label="Jump to a section on this tab" hidden>
          <option value="">Jump to…</option>
        </select>
        ${this.#viewSwitch()}
        ${this.#playUndoHtml()}
        ${this.#searchButton()}
        ${this.isPublished ? '' : `
        <button data-action="save" class="${this.#changes ? 'primary' : ''}"
          ${this.#changes ? '' : 'disabled'}
          title="${this.#changes
            ? 'Save this as the version the sheet opens on (Ctrl+S).'
            : 'No changes since the last save.'}">
          Save${this.#changes ? ` (${this.#changes})` : ''}
        </button>`}
        <button data-view class="railmore" data-action="chrome-menu" aria-haspopup="menu"
          aria-expanded="${this.#chromeMenu}" aria-label="More"
          title="Views, formulas, history, export">⋯</button>
        ${this.#chromeMenu ? this.#chromeMenuHtml() : ''}
        ${/* Out here rather than in the menu: choosing Import takes the menu
             away with it, and the input the action reaches for has to outlive
             that click. */''}
        ${this.isPublished ? '' : '<input type="file" accept="application/json,.json,.xlsx,.xlsm" data-importfile hidden>'}
      </div>`;
  }

  /** Everything the rail does not keep on its face. */
  #chromeMenuHtml() {
    return `<div class="chromemenu" role="menu" aria-label="Sheet actions">
        ${this.#formulaButton()}
        ${monster.menuButton(this.#model, this.isAdmin)}
        <button data-view data-action="campaign-rules" aria-pressed="${this.#tab === 'systabs'}"
          title="Open this character's campaign rules.">Campaign rules…</button>
        ${this.isPublished || this.#model.data.monster ? '' : `
        <button data-action="wizard-start" aria-pressed="${this.#wizardOn()}"
          title="Set up this character one step at a time.">Setup guide…</button>`}
        <button data-view data-action="theme" aria-pressed="${this.#themeMenu}"
          title="Change the colors and tab position.">Theme &amp; layout…</button>
        <button data-view data-action="print-menu" aria-pressed="${this.#printMenu}"
          title="Print several tabs at once. Ctrl+P prints the tab that is open.">Print tabs…</button>
        ${this.isPublished ? '' : `
        <button data-action="history" aria-pressed="${this.#showHistory}"
          title="Snapshots and checkpoints of this character.">History${this.#snapshots.length ? ` (${this.#snapshots.length})` : ''}</button>`}
        <button data-view data-action="export">Export JSON</button>
        <button data-view data-action="export-mw"
          title="Download a backup file for a Myth-Weavers Pathfinder sheet. Load it there with Actions, Restore JSON Backup, which replaces every field on that sheet.">Export for Myth-Weavers (EXPERIMENTAL)</button>
        ${this.isPublished ? '' : `
        <button data-action="publish"
          title="Upload this character and get a read-only link. Publishing again updates the same link.">Publish</button>
        ${this.#readPublishLink()?.id ? `<button data-action="unpublish" class="danger unpublish"
          title="Delete the published copy. The link stops working for everyone who has it.">Unpublish</button>` : ''}
        <button data-action="preview-published"
          title="Open the read-only view that the share link shows.">Preview published</button>
        <button data-action="import" title="Import an .xlsx workbook or a .json file this app exported.">Import…</button>
        <button data-action="reset" class="danger" aria-expanded="${this.#confirmReset}"
          title="Return the character to how it was imported. Named checkpoints are kept.">Reset</button>`}
        <p class="menukeys"><kbd>Ctrl</kbd><kbd>K</kbd> search
          &middot; <kbd>Ctrl</kbd><kbd>S</kbd> save
          &middot; <kbd>←</kbd><kbd>→</kbd> tabs</p>
      </div>`;
  }

  /**
   * What the sheet has to say to you, under the rail rather than up in the
   * header.
   *
   * Every one of these is opened or raised by something on the rail, and the
   * rail is pinned -- so a History panel that rendered where the buttons used
   * to be would open three screens above wherever you were standing. Directly
   * under the thing that opened them is the only place they can be.
   */
  #notices() {
    return `<div class="notices">
        ${this.#themeMenu ? this.#themeMenuHtml() : ''}
        ${this.#printMenu ? this.#printMenuHtml() : ''}
        ${this.#resumeBanner()}
        ${this.#staleSaved ? `<div class="histnote" role="status">
          <span><strong>Saved version kept for recovery.</strong>
          This build cannot open it. Download it here, or find it in History after saving again.</span>
          <button data-action="export-saved-recovery">Download saved version</button>
        </div>` : ''}
        ${this.#recoveries.length ? `<div class="histnote" role="status">
          <span><strong>Earlier edits kept for recovery.</strong>
          This build could not read them. Download a copy before continuing in another version.</span>
          ${this.#recoveries.map((_, i) => `<button data-action="export-recovery" data-index="${i}">Download recovery${this.#recoveries.length > 1 ? ` ${i + 1}` : ''}</button>`).join('')}
        </div>` : ''}
        ${this.#confirmReset ? this.#resetConfirmHtml() : ''}
        ${this.#historyNote ? `<div class="histnote" role="status">
          ${esc(this.#historyNote)}
          <button data-view data-action="dismiss-history-note" aria-label="Dismiss">×</button>
        </div>` : ''}
        ${this.#publishedLink ? `<div class="histnote pubnote" role="status">
          <span><strong>Published</strong> (revision ${this.#publishedLink.rev}). ${this.#publishedLink.summary ? `${esc(this.#publishedLink.summary)} ` : ''}
            Anyone with the link can open it. Publishing again updates the same link.</span>
          <input readonly value="${esc(this.#publishedLink.url)}" aria-label="Share link">
          <a href="${esc(this.#publishedLink.url)}" target="_blank" rel="noopener">Open</a>
          <button data-view data-action="copy-published-link">${this.#publishedLink.copied === true ? 'Copied'
            : this.#publishedLink.copied === false ? 'Select it and copy' : 'Copy link'}</button>
          ${this.#unpublishButton()}
          <button data-view data-action="dismiss-published-link" aria-label="Dismiss">×</button>
        </div>` : ''}
        ${this.#showHistory ? this.#historyPanel() : ''}
        ${this.#importError ? `<div class="importerr" role="alert">
          ${esc(this.#importError)}
          <button data-view data-action="dismiss-import-error" aria-label="Dismiss">×</button>
        </div>` : ''}
        ${/*
           * Always in the markup, hidden until it is true, so `#writeWorking`
           * can turn it on without a re-render (see there). There is no dismiss
           * on it: every other notice here reports something that has finished
           * happening, and this one reports something that is still the case.
           */''}
        <div class="savefail" role="alert" ${this.#storageFailed ? '' : 'hidden'}>
          <strong>Not being saved.</strong> This browser cannot store the sheet. This can
          happen in a private window or when storage is full. Your edits will be lost when
          you close the tab.
          <button data-view data-action="export" class="primary">Export JSON</button>
        </div>
      </div>`;
  }

  /**
   * The armed Reset: a banner that says exactly what goes and what stays, and
   * a button that stays dead until the player types RESET. A destructive
   * action this size should never ride on one click landing an inch left of
   * History.
   */
  /** Unpublish beside the share link: red, and it asks twice. */
  #unpublishButton() {
    if (!this.#readPublishLink()?.id) return '';
    const on = this.#view.armedRemove === UNPUBLISH_ARM;
    return `<button class="danger unpublish${on ? ' armed' : ''}" data-action="unpublish-confirm" data-arm="${UNPUBLISH_ARM}"
      title="${on ? 'Press again to delete the published copy.' : 'Delete the published copy. The link stops working for everyone who has it.'}">${
      on ? 'Unpublish — sure?' : 'Unpublish'}</button>`;
  }

  #resetConfirmHtml() {
    const checkpoints = (this.#snapshots || []).filter((s) => s.kind === 'checkpoint').length;
    return `<div class="resetconfirm" role="alertdialog" aria-label="Confirm reset">
      <span>
        <strong>Reset to the character as imported?</strong>
        This discards the saved version, any unsaved edits${this.#changes ? ` (${this.#changes} right now)` : ''}
        and the automatic snapshots. Named checkpoints are kept (you have ${checkpoints}).
        Type <code>RESET</code> to enable the button.
      </span>
      <span class="pair">
        <input type="text" data-reset-word placeholder="RESET" autocomplete="off" spellcheck="false"
          aria-label="Type RESET to enable the reset button" style="width:6.5rem">
        <button class="danger" data-action="reset-confirm" disabled>Reset</button>
        <button data-action="reset-cancel">Cancel</button>
      </span>
    </div>`;
  }

  /**
   * The way in for anyone who does not know the shortcut -- which is everyone,
   * the first time. It wears the shortcut so the second time it is not needed.
   */
  #searchButton() {
    return `<button data-view class="searchbtn" data-action="palette"
      title="Search this character (Ctrl+K).">
      <svg class="cmdk-glass" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5 21 21"/>
      </svg><span class="searchlabel">Search</span><kbd>Ctrl K</kbd></button>`;
  }

  /**
   * The Build/Session switch: which view of the sheet is showing. On the rail,
   * not in the menu: the session view is where the sheet is played from, and a
   * player has to be able to see that it exists.
   */
  #viewSwitch() {
    const session = this.#model.viewMode() === 'session';
    return `<span class="seg viewseg" role="group" aria-label="View">
        <button data-view data-action="view-build" aria-pressed="${!session}"
          title="Every tab, for building the character.">Build</button>
        <button data-view data-action="view-session" aria-pressed="${session}"
          title="The tabs used in play, with the Overview as a dashboard.">Session</button>
      </span>`;
  }

  /**
   * The numbers a table asks for mid-fight, on every tab while the session
   * view is on: hit points, AC and the three saves. When a ticked condition
   * moves one, the moved value is what shows -- that is what is being rolled.
   */
  #sessionStrip() {
    if (this.#model.viewMode() !== 'session') return '';
    const c = this.#model.data;
    const hp = this.#model.hpState;
    const d = c.defenses;
    const s = c.saves;
    const cs = this.#model.conditionState;
    // Every figure on the strip carries its own working, the same one the
    // Overview shows -- this is the line a table reads mid-fight, so it is
    // where "why is my AC 50" is asked oftenest.
    const shown = (key, base, format = fmt) => `<strong>${rows.movedInline(cs, key, base, format, this.#model)}</strong>`;
    const moved = (key, base) => rows.movedSub(cs, key, base, String);
    // Hit points as they stand: negative levels take current and total alike
    // (hpState). The maximum is marked as moved from the undrained one.
    const maxNow = moved('hp', hp.baseMax);
    return `<div class="subtitle sessionstrip">
      HP <strong class="${hp.current < hp.max ? 'bad' : ''}"
        title="${hp.shift ? esc(`Base ${hp.baseCurrent}/${hp.baseMax}. Negative levels and buffs change both current and maximum hit points.`) : ''}"
        >${hp.current}/${maxNow}</strong>${hp.temp > 0 ? `<span class="hptemp">+${hp.temp}</span>` : ''}
      &middot; AC ${shown('ac', d.ac, String)} <span class="dim">touch ${moved('touch', d.touch)} &middot; FF ${moved('flatFooted', d.flatFooted)}</span>
      &middot; Fort ${shown('fortitude', s.fortitude.total)}
      Ref ${shown('reflex', s.reflex.total)}
      Will ${shown('will', s.will.total)}
      ${(() => {
    // How far you can move is asked as often as any of the above, and it is
    // the one of them a condition is most likely to have halved. The fastest
    // rate the character actually has is the one shown; the rest are on the
    // tooltip, because a strip with four movement rates in it is a table.
    const rates = (c.identity?.speeds || [])
      .map((sp, i) => ({ sp, adj: (cs.speeds || [])[i] }))
      .filter(({ sp }) => (Number(sp.final) || 0) > 0);
    if (!rates.length) return '';
    const at = ({ sp, adj }) => (adj ? adj.adjusted : Number(sp.final) || 0);
    const best = rates.reduce((a, b) => (at(b) > at(a) ? b : a));
    const slowed = cs.changed && best.adj && best.adj.adjusted !== best.adj.final;
    const all = rates.map((r) => `${r.sp.type || 'Movement'} ${at(r)} ft.`).join(' · ');
    return `&middot; ${esc(rates.length > 1 ? best.sp.type || 'Speed' : 'Speed')}
      ${rows.movedValue(`${at(best)} ft.`, slowed ? best.adj.adjusted - best.adj.final : 0, {
    title: slowed ? `${rows.movedTitle(`${best.adj.final} ft.`, cs.sources)}\n${all}` : all, keep: true,
  })}`;
  })()}
      ${(() => {
    // A changed size is worth a standing word: {size} and the dice follow it.
    const sizeNow = this.#model.sizeNow();
    const base = this.#model.data.identity?.size;
    if (sizeNow === base) return '';
    const ladder = Object.keys(SIZE_MODIFIERS);
    // Only a buff changes size, so it says buffs rather than every source.
    // Past Colossal (a campaign rule) the name is not on the ladder: larger.
    const larger = !ladder.includes(sizeNow) || ladder.indexOf(sizeNow) > ladder.indexOf(base);
    return `&middot; ${rows.movedValue(esc(sizeNow), larger ? 1 : -1, {
      base, sources: 'buffs',
    })}`;
  })()}
      ${cs.active.length ? `<span class="badge err">${cs.active.length} condition${cs.active.length === 1 ? '' : 's'}</span>` : ''}
    </div>`;
  }

  /**
   * The offer to pick up work that was never saved.
   *
   * Shown because the sheet opens on the canonical version, so edits made after
   * the last Save would otherwise be somewhere the player has no reason to look.
   */
  #resumeBanner() {
    if (!this.#resume) return '';
    const { changes, savedAt } = this.#resume;
    return `<div class="resume" role="status">
      <span>
        <strong>${changes} unsaved change${changes === 1 ? '' : 's'}</strong>
        from ${esc(whenText(savedAt))} are not in the saved version.
      </span>
      <button class="primary" data-action="resume">Restore</button>
      <button data-action="discard-resume">Discard</button>
    </div>`;
  }

  /**
   * Earlier states, and the two ways to make one.
   *
   * Automatic snapshots are listed with what they cost in changes, checkpoints
   * with the name the player gave them. The distinction the list has to make
   * obvious is which ones will be evicted: five automatic snapshots are kept
   * and a checkpoint is kept until it is deleted.
   */
  #historyPanel() {
    const autos = this.#snapshots.filter((s) => s.kind === 'auto');
    const kept = this.#snapshots.filter((s) => s.kind === 'checkpoint');

    const row = (s) => {
      const renaming = this.#renameDraft?.key === s.key;
      return `<li class="histrow${s.stale ? ' stale' : ''}">
        <span class="histwhen">${esc(whenText(s.savedAt))}</span>
        ${renaming
          ? `<input class="histname" data-hfield="rename" value="${esc(this.#renameDraft.label)}"
               aria-label="Checkpoint name">
             <button data-action="rename-commit">Rename</button>
             <button data-action="rename-cancel">Cancel</button>`
          : `<span class="histwhat">
               ${s.label ? `<strong>${esc(s.label)}</strong>` : `${s.changes} change${s.changes === 1 ? '' : 's'} in`}
               ${s.label ? '' : `<span class="histsize">${(s.size / 1024).toFixed(0)} KB</span>`}
               ${s.onServer ? '<span class="histsize" title="Open downloads this checkpoint from the server.">on the server</span>' : ''}
             </span>
             ${s.stale
               ? `<span class="histsize">from another app version</span>
                  <button data-action="export-snapshot-recovery" data-key="${esc(s.key)}">Download</button>`
               : `<button data-action="restore" data-key="${esc(s.key)}">Open</button>`}
             ${s.kind === 'checkpoint'
               ? `<button data-action="rename-start" data-key="${esc(s.key)}"
                    data-label="${esc(s.label)}">Rename</button>` : ''}
             <button class="danger" data-action="forget-snapshot" data-key="${esc(s.key)}"
               aria-label="Delete this entry">×</button>`}
      </li>`;
    };

    return `<div class="history">
      <div class="histhead">
        <strong>Earlier states</strong>
        <span class="histsize">
          ${this.#savedDoc
            ? `saved version is ${this.#changes} change${this.#changes === 1 ? '' : 's'} behind the sheet`
            : 'nothing saved yet. Press Save to set the version this sheet opens on.'}
        </span>
      </div>

      <div class="histmake">
        <input data-hfield="checkpoint" value="${esc(this.#checkpointDraft)}"
          placeholder="Checkpoint name, e.g. “before respec”"
          aria-label="Checkpoint name">
        <button class="primary" data-action="save-checkpoint"
          ${this.#checkpointDraft.trim() ? '' : 'disabled'}>Save checkpoint</button>
      </div>

      ${kept.length ? `<div class="histgroup">Checkpoints (kept until you delete them)</div>
        <ul class="histlist">${kept.map(row).join('')}</ul>` : ''}

      ${autos.length ? `<div class="histgroup">
          Automatic (one every ${this.#snapshotEvery} changes, last ${AUTO_KEEP} kept)
        </div>
        <ul class="histlist">${autos.map(row).join('')}</ul>`
        : `<div class="histgroup">
            No automatic snapshots yet. One is taken every ${this.#snapshotEvery} changes.
          </div>`}
    </div>`;
  }

  /**
   * The panel for the tab that is up -- and, if drawing it throws, a panel
   * saying so instead.
   *
   * `#render()` builds the whole shadow root from one string, so an exception
   * anywhere in a panel takes the *render* down, not the panel: the old markup
   * stays on screen and the tab that was clicked simply never opens. That is
   * the worst shape a bug can have here, because nothing on the page says
   * anything is wrong. One helper shadowing the function it meant to call cost
   * a day of exactly that (see ui/prose.js). Caught here, the same bug is one
   * tab showing what went wrong while the rest of the sheet keeps working.
   */
  #panel() {
    try {
      return this.#panelHtml();
    } catch (err) {
      // The console still gets the stack -- this is a bug report, not a
      // condition to handle, and whoever is fixing it needs the trace.
      console.error(`character-sheet: the ${this.#tab} tab failed to draw`, err);
      return `<div class="grid"><section class="panel span2">
        <h3>This tab could not be drawn</h3>
        <p class="empty">The <strong>${esc(this.#tabLabel())}</strong> tab failed to draw because
          of an error. Your character is not changed, and the other tabs still work.</p>
        <p class="hint"><code>${esc(err?.message || String(err))}</code></p>
        <p class="hint">If a formula caused this, the <strong>ƒx Formulas</strong> tab lists every
          formula on the character. The browser console has the full error.</p>
      </section></div>`;
    }
  }

  /* ---------------- printing ---------------- */

  /**
   * Print tabs…: which of the bar's tabs go on paper, the open one ticked.
   */
  #printMenuHtml() {
    const tabs = this.#barEntries().filter((e) => e.id !== 'systabs');
    return `<div class="panel thememenu printmenu" role="dialog" aria-label="Print tabs">
        <h3>Print tabs</h3>
        <p class="hint">Each tab starts on a new page. Wide tables shrink to the page width.</p>
        <div class="printpicks">${tabs.map((e) => `<label class="chk"><input type="checkbox" data-printtab="${esc(e.id)}"
          ${e.id === this.#tab ? 'checked' : ''}><span>${esc(e.label)}</span></label>`).join('')}</div>
        <label class="chk" style="margin-top:8px" title="Print in landscape orientation.">
          <input type="checkbox" data-printlandscape><span>Landscape</span></label>
        <div class="pair" style="margin-top:8px">
          <button class="primary" data-action="print-go">Print</button>
          <button data-view data-action="print-menu">Cancel</button>
        </div>
      </div>`;
  }

  /**
   * Print several tabs at once. Each is drawn in turn into a stack that only
   * paper shows, a page break between, and the stack goes when the print
   * dialog closes. `print: false` draws the stack and stops there, for a
   * host that prints by other means. Ctrl+P alone prints the open tab.
   */
  printTabs(ids, { print = true, landscape = false } = {}) {
    if (!this.#model) return;
    const labels = new Map(this.#barEntries().map((e) => [e.id, e.label]));
    const was = this.#tab;
    const stack = [];
    try {
      for (const id of ids) {
        if (!labels.has(id) || id === 'systabs') continue;
        this.#tab = id;
        stack.push({ id, label: labels.get(id), html: this.#panel() });
      }
    } finally {
      this.#tab = was;
    }
    this.#printStack = stack;
    this.#printWidth = landscape ? PRINT_WIDTH_LANDSCAPE : PRINT_WIDTH;
    // The page's orientation is the document's to set (an @page rule does
    // nothing inside a shadow root), so it goes on the page for this print.
    this.#printPage?.remove();
    this.#printPage = null;
    if (landscape) {
      this.#printPage = this.ownerDocument.createElement('style');
      this.#printPage.textContent = '@page { size: landscape; }';
      this.ownerDocument.head.append(this.#printPage);
    }
    this.#drawPrintStack();
    if (!print || !stack.length) return;
    const done = () => {
      window.removeEventListener('afterprint', done);
      this.#printStack = null;
      this.#printWidth = PRINT_WIDTH;
      this.#printPage?.remove();
      this.#printPage = null;
      this.#drawPrintStack();
    };
    window.addEventListener('afterprint', done);
    window.print();
  }

  #drawPrintStack() {
    let holder = this.shadowRoot?.querySelector('.printstack');
    if (!this.#printStack?.length) {
      holder?.remove();
      this.removeAttribute('printing');
      return;
    }
    if (!holder) {
      holder = document.createElement('div');
      holder.className = 'printstack';
      holder.setAttribute('aria-hidden', 'true');
      (this.shadowRoot.querySelector('.main') ?? this.shadowRoot).append(holder);
    }
    holder.innerHTML = this.#printStack.map((t) => `<section class="printtab">
      <h2 class="printhead">${esc(t.label)}</h2><div class="body">${t.html}</div></section>`).join('');
    this.setAttribute('printing', '');
    this.#fitPrintTables(holder);
  }

  /**
   * A table wider than the printed page is scaled down to fit it, rather
   * than running off the edge. The width is read now, on screen, from the
   * table's own size; the page is taken as A4 with the margins chrome.css
   * gives it, the narrower of the two common sizes.
   */
  #fitPrintTables(root) {
    for (const wrap of root?.querySelectorAll('.tablewrap') || []) {
      const table = wrap.querySelector(':scope > table');
      const wide = Math.max(table?.scrollWidth || 0, wrap.scrollWidth || 0);
      // Less the panel's own padding and border, which the page width does not leave room for.
      const room = this.#printWidth - 40;
      if (wide > room) wrap.style.setProperty('--print-zoom', (room / wide).toFixed(3));
      else wrap.style.removeProperty('--print-zoom');
    }
  }

  /** Ctrl+P: the open tab's wide tables, fitted the same way. */
  #onBeforePrint = () => {
    if (this.#printStack) return;
    this.#fitPrintTables(this.shadowRoot?.getElementById('sheet-panel'));
  };

  /** What the tab bar calls the tab that is up, for a message about it. */
  #tabLabel() {
    if (this.#tab === 'systabs') return 'tab manager';
    if (this.#tab === WIZARD_TAB) return 'setup guide';
    return this.#tabEntries().find((t) => t.id === this.#tab)?.label
      || TABS.find(([id]) => id === this.#tab)?.[1] || this.#tab;
  }

  #panelHtml() {
    if (this.#tab.startsWith('sys-')) return this.#systemPanel(Number(this.#tab.slice(4)));
    switch (this.#tab) {
      case 'stats': return this.#statsPanel();
      case 'skills': return this.#skillsPanel();
      case 'martial': return this.#martialPanel();
      case 'magic': return this.#magicPanel();
      case 'guile': return this.#guilePanel();
      case 'template': return this.#templatePanel();
      case 'systabs': return this.#systemManagerPanel();
      case WIZARD_TAB: return wizardUi.renderWizardSystemsPanel(this.#model, this.#ctx({ tabLabels: this.#tabLabels() }));
      case 'features': return this.#featuresPanel();
      case 'actions': return this.#actionsPanel();
      case 'altTraining': return this.#altTrainingPanel();
      case 'gear': return this.#gearPanel();
      case 'crafting': return this.#craftingPanel();
      case 'akashic': return this.#akashicPanel();
      case 'maneuvers': return this.#maneuversPanel();
      case 'vancian': return this.#vancianPanel();
      case 'psionics': return this.#psionicsPanel();
      case 'cardcasting': return this.#cardcastingPanel();
      case 'techniques': return this.#techniqueListPanel();
      case 'autoTechnique': return this.#autoTechniquePanel();
      case 'cooking': return this.#cookingPanel();
      case 'familiar': return this.#companionPanel('familiar');
      case 'animalCompanion': return this.#companionPanel('animalCompanion');
      case 'eidolon': return this.#companionPanel('eidolon');
      case 'conjured': return this.#companionPanel('conjured');
      case 'minion': return this.#companionPanel('minion');
      case 'trackers': return this.#trackersPanel();
      case 'progression': return this.#progressionPanel();
      case 'lore': return this.#lorePanel();
      case 'statblock': return monster.renderStatBlockPanel(this.#model, this.#ctx());
      case 'extras': return this.#extrasPanel();
      case 'formulas': return this.#formulaPanel();
      case 'audit': return this.#auditPanel();
      // In the session view the Overview is a dashboard: the numbers a table
      // asks for, in cards. The full page is one Build-view click away.
      default: return this.#model.viewMode() === 'session'
        ? this.#dashboardPanel() : this.#overviewPanel();
    }
  }

  /* ---------------- overview ---------------- */

  /**
   * The Overview, in both of its forms, lives in ui/panels/overview.js. The
   * view state it reads is the folded-open detail: which buff is expanded,
   * whether the condition picker is showing, whether the cards are being
   * rearranged.
   */
  /**
   * What a panel is drawn with besides the model: the whole view (see
   * ui/view-state.js), the tab the sheet is on, and anything its caller
   * worked out for this render. A copy each time, so a panel that keeps
   * scratch on its ctx -- the Lore tab collects its option menus there --
   * leaves the view as it found it.
   */
  #ctx(extra = {}) { return { ...this.#view, tab: this.#tab, rollFormat: this.#rollFormat, grants: this.#grantsForCtx(), faceHeights: this.#faceHeights, ...extra }; }

  #overviewPanel() { return overview.renderOverviewPanel(this.#model, this.#ctx()); }

  #dashboardPanel() { return overview.renderDashboardPanel(this.#model, this.#ctx()); }

  /** The action dispatcher needs the card list when the player rearranges it. */
  #dashCardIds(...a) { return overview.dashCardIds(this.#model, ...a); }

  /* ---------------- stats (ability build) ---------------- */

  /** The Stats tab lives in ui/panels/stats.js. */
  #statsPanel() { return renderStatsPanel(this.#model, this.#ctx()); }

  /* ---------------- skills ---------------- */

  /**
   * The Skills tab lives in ui/panels/skills.js. What it needs from the
   * element is the model and the one piece of view state it reads.
   */
  #skillsPanel() {
    const ctx = this.#ctx({ keep: this.#skillRowsKept });
    this.#skillRowsKept = new Set(skillRowIndices(this.#model, ctx));
    return renderSkillsPanel(this.#model, ctx);
  }

  /* ---------------- the two sphere tabs ---------------- */

  /** The two sphere tabs and Templates live in ui/panels/combat.js. */

  #martialPanel() { return combat.renderMartialPanel(this.#model); }
  #guilePanel() { return guile.renderGuilePanel(this.#model); }

  #magicPanel() { return combat.renderMagicPanel(this.#model); }

  #templatePanel() { return combat.renderTemplatePanel(this.#model, this.#ctx()); }

  /** The class names, which the action dispatcher needs when adding a track. */
  #classNames(...a) { return classNames(this.#model, ...a); }

  /* ---------------- feats & mythic ---------------- */

  /** The tab lives in ui/panels/feats.js; the catalogue list is filled here. */
  #featuresPanel() { return feats.renderFeaturesPanel(this.#model, this.#ctx()); }

  /**
   * Put matches for what is being typed into the list a cell points at.
   *
   * One handler for every catalogue, because the datalist says which one
   * it wants and how to narrow it. What is typed matches anywhere in a name
   * rather than only at the front -- "blades" should find *Sigil of Blades* --
   * and the answer is capped, which is what keeps this cheap at 8,912 feats.
   *
   * An empty cell gets the first names alphabetically rather than nothing:
   * the point of the box is to show that there is something to choose from.
   */
  #fillDatalist(input) {
    const list = this.shadowRoot?.getElementById(input.getAttribute('list'));
    // Only a list that asks to be filled (see FILLERS). The veil and
    // class-feature menu lists are drawn whole by their panels and say
    // nothing, and reading silence as "feats" swapped their options for feat
    // names on focus.
    const hits = list && datalistOptions(list.dataset.fill, {
      classes: (list.dataset.classes || '').split(',').filter(Boolean),
      sphere: list.dataset.sphere || '',
      query: input.value,
      max: DATALIST_MAX,
      model: this.#model,
    });
    if (!hits) return;
    // Rebuilt only when the answer actually changed: typing another letter
    // that narrows nothing should not churn the DOM.
    const signature = hits.map((h) => h.value).join('\u0000');
    if (list.dataset.showing === signature) return;
    list.dataset.showing = signature;
    list.replaceChildren(...hits.map((h) => {
      const o = document.createElement('option');
      o.value = h.value;
      if (h.label) o.label = h.label;
      return o;
    }));
  }

  /**
   * Give a picker drawn short its whole list, once (see SELECT_FILLERS).
   *
   * Run on the press, which comes before the list opens, and on focus, which
   * comes before any key can move the choice. The choices are built for the
   * value it holds, so what the picker reads does not change.
   */
  #fillSelect(select) {
    const fill = Object.hasOwn(SELECT_FILLERS, select.dataset.fill) ? SELECT_FILLERS[select.dataset.fill] : null;
    if (!fill || !this.#model) return;
    select.removeAttribute('data-fill');
    select.innerHTML = fill(this.#model, select.value);
  }

  /* ---------------- equipment & crafting ---------------- */

  /** Both tabs live in ui/panels/gear.js. */
  #gearPanel() { return renderGearPanel(this.#model, this.#ctx()); }

  #craftingPanel() { return renderCraftingPanel(this.#model, this.#ctx()); }

  /* ---------------- modelled sub-systems ---------------- */

  /** Every sub-system tab lives in ui/panels/subsystems.js. */

  #modelledSystems(...a) { return subsystems.modelledSystems(this.#model, ...a); }

  #altTrainingPanel() { return subsystems.altTrainingPanel(this.#model); }

  #akashicPanel() { return subsystems.akashicPanel(this.#model, this.#ctx()); }

  #maneuversPanel() { return subsystems.maneuversPanel(this.#model, this.#ctx()); }

  #vancianPanel() { return subsystems.vancianPanel(this.#model, this.#ctx()); }

  #psionicsPanel() { return subsystems.psionicsPanel(this.#model, this.#ctx()); }

  #cardcastingPanel() { return subsystems.cardcastingPanel(this.#model, this.#ctx()); }

  #companionPanel(kind) { return subsystems.companionPanel(this.#model, kind, this.#ctx()); }

  /* ---------------- trackers ---------------- */

  /**
   * The Trackers tab and the meters are in ui/panels/trackers.js. Most of it
   * is reached from elsewhere on the sheet -- the Overview's resource card,
   * the hit-points and psionics panels -- so most of it is delegated here.
   */
  #trackersPanel() { return trackerUi.renderTrackersPanel(this.#model, this.#ctx()); }


  #styleTarget(...a) { return trackerUi.styleTarget(this.#model, this.#ctx(), ...a); }

  #stylePreviewHtml(...a) { return trackerUi.stylePreviewHtml(this.#model, this.#ctx(), ...a); }

  #trackerStyleEditor(...a) { return trackerUi.trackerStyleEditor(this.#model, this.#ctx(), ...a); }

  #trackerPreview(...a) { return trackerUi.trackerPreview(this.#model, ...a); }

  /* ---------------- progression, lore & leftover tabs ---------------- */

  /** All three live in ui/panels/lore.js. */

  #progressionPanel() { return lore.renderProgressionPanel(this.#model, this.#ctx()); }

  #actionsPanel() { return renderActionsPanel(this.#model, this.#ctx()); }

  #lorePanel() { return lore.renderLorePanel(this.#model, this.#ctx()); }

  #extrasPanel() { return lore.renderExtrasPanel(this.#model, this.#ctx()); }

  #gridTab(...a) { return lore.gridTab(this.#model, ...a); }

  /* ---------------- techniques: Technique List and AutoTechnique ---------------- */

  /** All three tabs live in ui/panels/techniques.js. */
  #techniqueListPanel() { return techniques.renderTechniqueListPanel(this.#model, this.#ctx()); }

  #autoTechniquePanel() { return techniques.renderAutoTechniquePanel(this.#model, this.#ctx()); }

  #cookingPanel() { return techniques.renderCookingPanel(this.#model, this.#ctx()); }

  /* ---------------- formulas & audit ---------------- */

  /** Both tabs live in ui/panels/admin.js. */

  #formulaPanel() { return admin.renderFormulaPanel(this.#model, this.#ctx()); }

  #auditPanel() { return admin.renderAuditPanel(this.#model, this.#ctx()); }

  #formulaButton(...a) { return admin.formulaButton(this.#model, this.#ctx(), ...a); }

  #forwardedRows(...a) { return admin.forwardedRows(this.#model, ...a); }

  /* ---------------- small helpers ---------------- */

  /* ----- kept in the element -----
   * The colour setter writes to the host element's own style, and the field
   * wrapper is still reached from panels that have not moved.
   */

  /**
   * The surface a player-chosen colour has to be legible on.
   *
   * `--cs-panel-2` rather than `--cs-panel`: it is the ground under buttons,
   * inputs and the swatches, and it is the tighter of the two on both themes --
   * paler than the panel on the light one, lighter than it on the dark. Read
   * off the element rather than written down, so a host that themed the sheet
   * is measured against its own colours; the built-in pair is the fallback for
   * a host that set something `normalizeHex` cannot read, and for the moment
   * before the stylesheet is adopted.
   */
  #surface() {
    // Read once per theme: asked right after a render, getComputedStyle has
    // to style the whole new tree first, ~280 ms on a full deck.
    const key = `${this.getAttribute('theme') || ''}|${this.getAttribute('scheme') || ''}`;
    if (this.#surfaceCache?.key === key) return this.#surfaceCache.value;
    const declared = normalizeHex(getComputedStyle(this).getPropertyValue('--cs-panel-2'));
    const value = declared || (this.getAttribute('theme') === 'light' ? '#eef0f5' : '#232733');
    this.#surfaceCache = { key, value };
    return value;
  }

  /**
   * The character's own colour, wherever the sheet wears it.
   *
   * The accent is read as text far more often than it is seen as an edge -- it
   * is every panel heading, every derived value, every big attack bonus -- so
   * it takes the legible version of the hue. The three washes under it keep the
   * raw one: they are backgrounds and borders, they have no ratio to meet, and
   * they are most of what makes the sheet still look like the colour that was
   * picked. See `readableOn`.
   *
   * Pushed onto the host element, where it overrides the theme's accent for
   * everything inside the shadow root. Removing it hands the theme back its
   * own.
   */
  #applyCharacterColor() {
    const hex = normalizeHex(this.#model?.data?.identity?.color);
    const vars = ['--cs-accent', '--cs-accent-soft', '--cs-formula', '--cs-formula-strong'];
    if (!hex) { vars.forEach((v) => this.style.removeProperty(v)); return; }
    this.style.setProperty('--cs-accent', readableOn(hex, this.#surface()));
    this.style.setProperty('--cs-accent-soft', rgba(hex, 0.14));
    this.style.setProperty('--cs-formula', rgba(hex, 0.40));
    this.style.setProperty('--cs-formula-strong', rgba(hex, 0.85));
  }


  /**
   * Extras & Notes: the workbook's scratch page, as a tab. Notes to jot on,
   * the Approvals table (what was applied for, who approved it, the link),
   * and whatever else the worksheet held, kept as an editable grid.
   */
  #systemPanel(index) {
    const tab = (this.#model.data.sheetTabs || [])[index];
    if (!tab) return '<div class="grid"><section class="panel"><p class="empty">Missing tab.</p></section></div>';
    return `<div class="grid">
      <section class="panel span2" style="padding-bottom:4px">
        <h3>
          <input type="text" class="tabname big" value="${esc(tab.name)}" data-systab-name="${index}" aria-label="Tab name">
          <span class="pair" style="margin-left:auto">
            <button data-action="add-system-column" data-index="${index}">+ Column</button>
            <button data-action="tab-hide" data-key="sys:${esc(tab.name)}">Hide tab</button>
          </span>
        </h3>
        <p class="hint">${tab.hidden ? 'This worksheet was hidden in the source workbook. ' : ''}
          ${tab.custom ? 'A free grid for anything the sheet does not track. '
    : 'A copy of this tab from the workbook. '}You can edit every cell and add or remove rows and columns.
          Cells accept inline formulas like <code>{name = expr}</code>.</p>
      </section>
      ${this.#gridTab(index, tab)}
    </div>`;
  }

  /** The ⚙ manager lives in ui/panels/manager.js. */
  #systemManagerPanel() {
    return manager.renderSystemManagerPanel(this.#model, this.#ctx({
      tabEntries: this.#tabEntries(),
      barEntries: this.#barEntries(),
      // Whom the campaign rules are for: the rules the browser shares.
      sharedRules: this.isPublished ? null : readShared(),
      campaignShareArmed: this.#campaignShareArmed,
      campaignLink: this.#campaignLinkShown
        ? { url: campaignLink(this.#model.data.campaign || {}), copied: this.#campaignLinkShown.copied } : null,
      // The guide's first step is this panel: it marks the one rule to set.
      wizardRules: this.#wizardOn() && this.#model.wizardState().step.id === 'rules',
    }));
  }

  /* ---------------- setup guide ----------------
   * The guide (model/wizard.js, ui/panels/wizard.js) walks a new character
   * through its tabs in order. It is drawn in the build view only, since its
   * steps are the build view's panels, and never on a published sheet.
   */

  /** Whether the guide's strip is up. */
  #wizardOn() {
    return !!this.#model && !this.isPublished && this.#model.viewMode() === 'build'
      && this.#model.wizardState().on;
  }

  /** What every tab is called, by id, for a step that opens one. */
  #tabLabels() {
    return { ...Object.fromEntries(this.#tabEntries().map((e) => [e.id, e.label])), systabs: 'Settings' };
  }

  #wizardBar() {
    if (!this.#wizardOn()) return '';
    return wizardUi.wizardBar(this.#model, this.#ctx({ tabLabels: this.#tabLabels() }));
  }

  /**
   * Put the guide's step on screen: its tab, as a guest where the bar does
   * not carry it, with the folds its panels sit behind opened. No render.
   */
  #wizardShow() {
    const { step } = this.#model.wizardState();
    const known = this.#tabEntries().find((t) => t.id === step.tab);
    const fixed = step.tab === WIZARD_TAB || step.tab === 'systabs';
    // A tab this character does not have (a campaign rule took it away)
    // leaves the sheet where it is; the strip still names the step.
    if (!known && !fixed) return;
    const onBar = fixed || this.#barEntries().some((t) => t.id === step.tab);
    this.#visitTab = onBar ? null : { ...known };
    this.#tab = step.tab;
    const collapsed = this.#model.data.uiPrefs?.collapsed;
    for (const key of step.folds || []) {
      if (collapsed && !isOpen(this.#model, key)) collapsed[key] = foldValue(key, true);
    }
  }

  /**
   * After a render with the guide open: on the step's own tab, show only that
   * step's panels; and where the steps are one row that scrolls (a phone),
   * bring the current one to the middle of it.
   */
  #wizardFocus() {
    if (!this.#wizardOn()) return;
    const list = this.shadowRoot.querySelector('.wzsteps');
    const chip = list?.querySelector('[aria-current="step"]');
    if (chip && list.scrollWidth > list.clientWidth) {
      const at = chip.getBoundingClientRect();
      const row = list.getBoundingClientRect();
      list.scrollLeft += at.left - row.left - (row.width - at.width) / 2;
    }
    const { step } = this.#model.wizardState();
    if (step.tab !== this.#tab || this.#view.wizardAll) return;
    wizardUi.focusPanels(this.shadowRoot.getElementById('sheet-panel'), step.panels);
  }


  /* ---------------- field helpers ----------------
   * Every control carries the model path it writes to, so the bind step is
   * one generic listener per input kind rather than per field.
   *
   * The builders themselves live in ui/fields.js and ui/rows.js, where the
   * panel modules can reach them too. What stays here is one line each: the
   * private name the several hundred call sites in this file already use, and
   * -- for the three that need it -- the bit of element state they cannot see
   * from outside the class.
   */


  /* ---------------- rolling ---------------- */

  /**
   * What was copied, shown back.
   *
   * Partly so a paste that goes wrong can be read and fixed by hand, partly
   * because it is the only place the two Roll20 shapes can be compared: the
   * switch re-copies the same roll in the other one and remembers the choice.
   * It appears where it is asked for and leaves on its own, so nothing on the
   * sheet moves to make room for it.
   */
  #rollToastHtml() {
    const t = this.#rollToast;
    if (!t) return '';
    return `<div class="rolltoast${t.failed ? ' failed' : ''}" role="status">
      <div class="rollhead">
        <strong>${t.failed ? 'Copy it yourself' : 'Copied'}</strong>
        <span class="hint">${esc(t.what)}</span>
        <span class="rollformats">${ROLL_FORMATS.map(([key, label]) => `
          <button data-rollformat="${key}" aria-pressed="${this.#rollFormat === key}"
            title="${key === 'template'
    ? 'Use Roll20’s default template: a titled box with one row per roll.'
    : 'Use a plain /roll line with no template.'}">${esc(label)}</button>`).join('')}</span>
        <button class="rollclose" data-rollclose aria-label="Dismiss">×</button>
      </div>
      <textarea class="rolltext" readonly rows="2" spellcheck="false"
        aria-label="The copied roll">${esc(t.text)}</textarea>
      ${t.failed ? `<p class="hint warn">The clipboard is not available on this page. The text is
        selected. Press <kbd>Ctrl</kbd>+<kbd>C</kbd> to copy it.</p>` : ''}
    </div>`;
  }

  /**
   * What the slot under the rail is showing.
   *
   * A copied roll and an offer to undo are both "the last thing that
   * happened", and there is only ever one of those, so they share the slot
   * rather than stacking. Whichever was set last is the one that is up --
   * setting either clears the other.
   */
  #slotHtml() {
    if (this.#rollToast) return this.#rollToastHtml();
    if (this.#undoToast) return this.#undoToastHtml();
    return '';
  }

  /**
   * "Removed Cloak of Resistance -- Undo".
   *
   * It leaves on its own after twelve seconds, which is longer than the roll
   * toast gets because that one is confirming something you meant and this one
   * is offering to reverse something you may not have. The stack outlives the
   * toast either way: Ctrl+Z still works after it has gone.
   */
  #undoToastHtml() {
    const t = this.#undoToast;
    if (!t) return '';
    // The button only while there is something behind it. After the last step
    // has been taken back the toast is a receipt, and a receipt with a dead
    // control on it reads as a control that stopped working. A play action
    // taken back is a receipt too: the rail already names the next one, and
    // an Undo beside "Undid 5 damage" reads as putting the damage back.
    const more = t.offer !== false && this.#model?.undoLabel;
    // After an undo, the way forward again: Redo, while there is one.
    const again = t.redo && this.#model?.redoLabel;
    return `<div class="rolltoast undotoast" role="status">
      <div class="rollhead">
        <strong>${esc(t.label)}</strong>
        ${more ? '<button class="primary" data-undo>Undo <kbd>Ctrl</kbd><kbd>Z</kbd></button>' : ''}
        ${again ? '<button data-redo>Redo <kbd>Ctrl</kbd><kbd>Y</kbd></button>' : ''}
        <button class="rollclose" data-undoclose aria-label="Dismiss">×</button>
      </div>
    </div>`;
  }

  /** Offer the last structural change back, or say what an undo did (`offer: false`). */
  #showUndoToast(label, { offer = true, redo = false } = {}) {
    clearTimeout(this.#rollToastTimer);
    this.#rollToast = null;
    this.#undoToast = { label, offer, redo };
    this.#renderRollToast();
  }

  /** Redraw the toast alone -- copying a roll must not disturb the sheet. */
  #renderRollToast({ select = false } = {}) {
    const slot = this.shadowRoot.querySelector('.rollslot');
    if (!slot) return;
    slot.innerHTML = this.#slotHtml();
    this.#bindRollToast(slot);
    if (select) slot.querySelector('.rolltext')?.select();
    clearTimeout(this.#rollToastTimer);
    clearTimeout(this.#undoToastTimer);
    // A failed copy is still needed -- it is the only copy of the text there
    // is -- so only a successful one clears itself.
    if (this.#rollToast && !this.#rollToast.failed) {
      this.#rollToastTimer = setTimeout(() => {
        this.#rollToast = null;
        if (this.isConnected) this.#renderRollToast();
      }, 6000);
    }
    if (this.#undoToast) {
      this.#undoToastTimer = setTimeout(() => {
        this.#undoToast = null;
        if (this.isConnected) this.#renderRollToast();
      }, 12000);
    }
  }

  /**
   * Copy one roll.
   *
   * `navigator.clipboard` is unavailable outside a secure context and can be
   * refused inside one, so a failure is not an error state: the text goes into
   * the toast selected, which is the same thing one keystroke later.
   */
  async #copyRoll(kind, ref, what, answers = null) {
    const spec = kind === 'session' ? sessionRollSpec(this.#model, ref, answers)
      : kind === 'card' ? this.#model.cardRollSpec(ref, answers?.mode || null, answers?.who ?? null)
        : rollSpec(this.#model.data, kind, ref, this.#model.conditionState, answers);
    // A roll with a question in it is not a roll yet. Asking here rather than
    // copying a `?{…}` for Roll20 to ask is the difference between a number
    // the player has settled and one the table is still owed -- and the only
    // way the sheet can hand a resolved roll to anything that is not Roll20.
    // `answers` already set (even to nothing) means the asking is done.
    //
    // A weapon is first asked what kind of attack it is making -- a full
    // attack, a single one, or a Vital Strike tier the character has -- and
    // copied under that kind, so the question is not asked again on a re-copy.
    const strikes = kind === 'weapon' ? weaponStrikes(this.#model.data, Number(ref)) : [];
    if (strikes.length > 1 || (answers === null && spec?.queries?.length)) {
      this.#askRoll(spec, kind, ref, what, strikes);
      return;
    }
    const text = rollText(spec, this.#rollFormat);
    if (!text) return;
    let failed = false;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      failed = true;
    }
    this.#undoToast = null;
    this.#rollToast = {
      kind, ref, what: what || spec.name, text, failed, answers,
    };
    this.#renderRollToast({ select: failed });
  }

  /**
   * Put the questions a roll carries, and let the player settle them.
   *
   * Two ways out, because there are two tables. Answering here copies the
   * numbers, which is the roll for a game that is not Roll20 -- or for a
   * player who would rather decide while looking at the sheet that explains
   * the choice. Leaving them copies the `?{…}` queries, and Roll20 asks at the
   * moment of the roll, which is later and in front of everyone.
   *
   * Built and thrown away per opening, like the palette: what it holds is a
   * roll that is true now, and keeping one in step with every edit would cost
   * more than making it again.
   */
  #askRoll(spec, kind, ref, what, strikes = []) {
    this.#closeAsk();
    const dlg = this.ownerDocument.createElement('dialog');
    dlg.className = 'rollask';
    const queries = spec?.queries || [];
    dlg.innerHTML = `<form method="dialog">
      <h2>${esc(spec.name)}</h2>
      ${strikes.length > 1 ? `<fieldset class="askstrike"><legend>Which attack?</legend>
        ${strikes.map((s, i) => `<label class="askrow"><input type="radio" name="strike" value="${esc(s.kind)}"${i === 0 ? ' checked' : ''}>
          <span>${esc(s.label)}</span></label>`).join('')}
      </fieldset>` : ''}
      ${queries.length ? '<p class="hint">This roll has questions the sheet cannot answer.</p>' : ''}
      ${queries.map((q, i) => `<label class="askrow">
        <span>${esc(q.label)}</span>
        ${q.free
    ? `<input type="number" data-ask="${i}" value="${esc(q.answers?.[0]?.text ?? '0')}" step="1">`
    : `<select data-ask="${i}">${(q.answers || []).map((a, j) => `
            <option value="${esc(a.text)}"${j === 0 ? ' selected' : ''}>${esc(a.label)}: ${esc(a.text)}</option>`).join('')}</select>`}
      </label>`).join('')}
      <menu>
        <button value="cancel" data-askcancel>Cancel</button>
        ${queries.length ? `<button value="table" data-asktable
          title="Copy the roll with its questions, so Roll20 asks them.">Let Roll20 ask</button>` : ''}
        <button value="here" data-askhere class="primary">${queries.length ? 'Copy with these answers' : 'Copy'}</button>
      </menu>
    </form>`;
    this.#ask = dlg;
    this.#askReturn = this.shadowRoot.activeElement;
    this.shadowRoot.append(dlg);

    // The attack picked, as the kind the roll is copied under.
    const strikeKind = () => dlg.querySelector('input[name="strike"]:checked')?.value || kind;
    const chosen = () => Object.fromEntries(queries.map((q, i) => {
      const el = dlg.querySelector(`[data-ask="${i}"]`);
      return [q.label, el ? el.value : q.answers?.[0]?.text];
    }));
    dlg.querySelector('[data-askhere]')?.addEventListener('click', () => {
      const answers = queries.length ? chosen() : null;
      const as = strikeKind();
      this.#closeAsk();
      this.#copyRoll(as, ref, what, answers);
    });
    // An empty set of answers is not "no answers given": it is the player
    // saying the table should be asked instead, which is why it is an object
    // and not the null that would send us round again.
    dlg.querySelector('[data-asktable]')?.addEventListener('click', () => {
      const as = strikeKind();
      this.#closeAsk();
      this.#copyRoll(as, ref, what, {});
    });
    dlg.querySelector('[data-askcancel]')?.addEventListener('click', () => this.#closeAsk());
    dlg.addEventListener('close', () => this.#closeAsk());
    dlg.showModal();
    (dlg.querySelector('input[name="strike"]:checked') || dlg.querySelector('[data-ask="0"]'))?.focus();
  }

  #closeAsk() {
    const dlg = this.#ask;
    if (!dlg) return;
    // Cleared first: closing the dialog fires `close`, which comes back here.
    this.#ask = null;
    if (dlg.open) dlg.close();
    dlg.remove();
    const back = this.#askReturn;
    this.#askReturn = null;
    if (back?.isConnected) back.focus();
  }

  #bindRollToast(scope) {
    scope.querySelectorAll('[data-rollformat]').forEach((b) => {
      b.addEventListener('click', () => {
        this.#rollFormat = b.dataset.rollformat;
        writeRollFormat(this.#rollFormat);
        const t = this.#rollToast;
        // The answers come with it, so switching shape re-copies the roll that
        // was copied rather than asking the same questions over again.
        if (t) this.#copyRoll(t.kind, t.ref, t.what, t.answers ?? null);
      });
    });
    scope.querySelectorAll('[data-rollclose]').forEach((b) => {
      b.addEventListener('click', () => {
        clearTimeout(this.#rollToastTimer);
        this.#rollToast = null;
        this.#renderRollToast();
      });
    });
    scope.querySelectorAll('[data-undo]').forEach((b) => {
      b.addEventListener('click', () => this.#undo());
    });
    scope.querySelectorAll('[data-redo]').forEach((b) => {
      b.addEventListener('click', () => this.#redo());
    });
    scope.querySelectorAll('[data-undoclose]').forEach((b) => {
      b.addEventListener('click', () => {
        clearTimeout(this.#undoToastTimer);
        this.#undoToast = null;
        this.#renderRollToast();
      });
    });
  }

  /**
   * Take back the last structural change, and say what came back.
   *
   * The toast that follows names the thing that was restored rather than
   * going quiet: an undo that leaves no trace is indistinguishable from a
   * keypress that did nothing, and this one can be pressed several times.
   */
  #undo() {
    if (!this.#model) return;
    this.#reportUndo(this.#model.undoLast());
    // An undone change to shared campaign rules is undone for every character.
    this.#shareCampaignEdit();
  }

  /** Do again what the last undo took back, and say what came back. */
  #redo() {
    if (!this.#model) return;
    const r = this.#model.redoLast();
    this.#shareCampaignEdit();
    this.#playMenu = false;
    if (!r) { this.#showUndoToast('Nothing to redo', { offer: false }); return; }
    if (!r.ok) { this.#render(); this.#showUndoToast(`Could not redo ${r.label}: ${r.reason}`, { offer: false }); return; }
    this.#undoToast = null;
    this.#render();
    this.#showUndoToast(`Redid ${r.label}`, { redo: true });
  }

  /**
   * "Undo 5 damage": the last thing done at the table, on the rail by name.
   *
   * On the rail because play happens on every tab, and the rail is the one
   * thing every tab has. It takes back that action and nothing else -- damage
   * taken since, a pip spent since, a note typed since all stay -- so it is
   * safe to press late. The ▾ beside it lists the ones before, each with its
   * own button, for the spend noticed only after the next hit landed, and
   * ends with Clear, which forgets the list and asks twice (the play log
   * keeps its lines either way).
   */
  #playUndoHtml() {
    if (this.isPublished || !this.#model) return '';
    const list = this.#model.playActions;
    if (!list.length) return '';
    const [last] = list;
    const count = `${list.length} action${list.length === 1 ? '' : 's'}`;
    const clear = rows.removeControl(`role="menuitem" data-action="undo-play-clear" data-arm="${PLAY_CLEAR_ARM}"`, {
      what: `${list.length === 1 ? 'this action' : `these ${count}`} from the undo list`,
      title: `Clear the undo list (${count}). They remain in the play log.`,
      text: 'Clear list', armedText: `Clear ${count}?`, arm: PLAY_CLEAR_ARM, armed: this.#view.armedRemove,
    });
    return `<span class="playundo">
      <button data-action="undo-play" data-seq="${last.seq}"
        title="Undo ${esc(last.label)} only. Later actions are kept.">↶ Undo ${esc(last.label)}</button><button
        class="playundomore" data-action="undo-play-menu" aria-haspopup="menu" aria-expanded="${this.#playMenu}"
        aria-label="Undo an earlier action" title="Undo an earlier action">▾</button>
      ${this.#playMenu ? `<div class="playundomenu" role="menu" aria-label="Undo an earlier action">
        ${list.map((a) => `<button role="menuitem" data-action="undo-play" data-seq="${a.seq}">Undo ${esc(a.label)}</button>`).join('')}
        <hr>
        ${clear}
      </div>` : ''}
    </span>`;
  }

  /** Redraw the rail's Undo button alone, for a play action whose handler drew only its panel. */
  #refreshPlayUndo() {
    const rail = this.shadowRoot?.querySelector('.railactions');
    if (!rail || !this.#model) return;
    const holder = document.createElement('div');
    holder.innerHTML = this.#playUndoHtml();
    const fresh = holder.firstElementChild;
    const old = rail.querySelector('.playundo');
    if (old && fresh) old.replaceWith(fresh);
    else if (old) old.remove();
    else if (fresh) (rail.querySelector('.searchbtn') ?? rail.firstElementChild)?.before(fresh);
    if (fresh) this.#bindActions(fresh);
  }

  /**
   * What a plain field write is called on the Undo button when it is play --
   * a condition ticked, hit points typed, a buff switched -- or null when it
   * is an edit to the character, which the field's own Ctrl+Z covers.
   */
  #fieldPlayLabel(path, value) {
    const d = this.#model.data;
    let m = /^conditions\.(.+)$/.exec(path);
    if (m) {
      const info = conditionInfo(m[1]);
      const name = info?.label || m[1];
      // A tick box writes 1 or 0; only a counted condition has a number to say.
      if (info?.kind !== 'count') return `${name} ${Number(value) ? 'on' : 'off'}`;
      return `${name} ${Number(d.conditions?.[m[1]]) || 0} → ${value ?? 0}`;
    }
    m = /^hp\.(current|temp|nonlethal)$/.exec(path);
    if (m) {
      const name = { current: 'hit points', temp: 'temporary hit points', nonlethal: 'nonlethal damage' }[m[1]];
      return `${name} ${d.hp?.[m[1]] ?? 0} → ${value ?? 0}`;
    }
    // Ability damage and drain are taken at the table like hit points.
    m = /^abilities\.(str|dex|con|int|wis|cha)\.(damage|drain)$/.exec(path);
    if (m) {
      const name = m[1][0].toUpperCase() + m[1].slice(1);
      return `${name} ${m[2]} ${Number(d.abilities?.[m[1]]?.[m[2]]) || 0} → ${Number(value) || 0}`;
    }
    return null;
  }

  /**
   * Say what an undo did, on the toast: what came back, or why it could not.
   * A play action can be refused -- a card drawn and since played cannot be
   * un-drawn -- and the reason names what to take back first.
   */
  #reportUndo(r) {
    this.#playMenu = false;
    if (!r) { this.#showUndoToast('Nothing left to undo'); return; }
    if (!r.ok) { this.#render(); this.#showUndoToast(`Could not undo ${r.label}: ${r.reason}`, { offer: false }); return; }
    this.#undoToast = null;
    this.#render();
    if (r.kind === 'snapshot') this.#showUndoToast(`${r.label}: restored`, { redo: true });
    else this.#showUndoToast(`Undid ${r.label}`, { offer: false, redo: true });
  }

  /* ---------------- the search list over a long picker ---------------- */

  #searchList = null;
  #searchTouch = false;
  #searchShutFor = null;

  /**
   * Open the search list under a picker, with `typed` already in its box.
   *
   * The choices are read off the picker as it stands, filled first if it was
   * drawn short. A choice's `title` is its second name; on a picker that
   * takes a name of the player's own (`data-search="own"`) the title is the
   * whole word its short label stands for, so the two swap.
   */
  #openSearchList(select, typed = '') {
    this.#closeSearchList();
    // In the top layer, as the breakdown panel is: the sheet is a containing
    // block for anything fixed inside it. Without the popover API the
    // browser's own list is what there is.
    if (typeof this.showPopover !== 'function') return;
    this.#fillSelect(select);
    const own = select.dataset.search === 'own';
    const rows = [...select.options].filter((o) => !o.disabled && !(own && o.text === OWN_CHOICE_LABEL)).map((o) => {
      const text = o.text.replace(/ \*$/, '');
      const title = o.title && o.title !== text ? o.title : '';
      const group = o.parentElement?.tagName === 'OPTGROUP' ? o.parentElement.label : '';
      return own && title ? { value: o.value, label: title, side: text, group } : { value: o.value, label: text, side: title, group };
    });
    const box = this.ownerDocument.createElement('div');
    box.className = 'slpop';
    box.innerHTML = searchListHtml(select.getAttribute('aria-label')
      || select.closest('label')?.querySelector('span')?.textContent || 'Bonus type');
    const input = box.querySelector('.sl-input');
    const list = box.querySelector('.sl-list');
    const off = new AbortController();
    const state = { box, select, off, shown: [], own: '', at: 0 };
    this.#searchList = state;

    const mark = () => {
      list.querySelectorAll('.sl-row').forEach((row) => row.setAttribute('aria-selected', String(Number(row.dataset.sl) === state.at)));
      const row = list.querySelector(`[data-sl="${state.at}"]`);
      if (row) input.setAttribute('aria-activedescendant', row.id);
      else input.removeAttribute('aria-activedescendant');
      return row;
    };
    const draw = () => {
      state.shown = rankRows(rows, input.value);
      state.own = own ? ownChoice(rows, input.value) : '';
      const held = input.value.trim() ? -1 : state.shown.findIndex((r) => String(r.value) === select.value);
      state.at = Math.max(0, held);
      list.innerHTML = searchRowsHtml(state.shown, { typed: input.value, current: select.value, at: state.at, own: state.own });
      list.scrollTop = 0;
      const row = mark();
      if (row && held > 0) list.scrollTop = row.offsetTop - list.clientHeight / 2;
    };
    const move = (by) => {
      const last = state.shown.length + (state.own ? 1 : 0) - 1;
      state.at = Math.max(0, Math.min(last, state.at + by));
      mark()?.scrollIntoView({ block: 'nearest' });
    };
    const choose = (i) => {
      const row = state.shown[i];
      const value = row ? row.value : i === state.shown.length ? state.own : null;
      if (value === null || (!row && !value)) return;
      this.#closeSearchList();
      if (!select.isConnected) return;
      if (![...select.options].some((o) => o.value === value)) select.add(new Option(value, value));
      select.focus();
      if (select.value === value) return;
      select.value = value;
      select.dispatchEvent(new Event('change', { bubbles: true }));
    };

    input.addEventListener('input', draw);
    input.addEventListener('keydown', (e) => {
      const page = Math.max(1, Math.floor(list.clientHeight / 30) - 1);
      switch (e.key) {
        case 'ArrowDown': e.preventDefault(); move(1); break;
        case 'ArrowUp': e.preventDefault(); move(-1); break;
        case 'PageDown': e.preventDefault(); move(page); break;
        case 'PageUp': e.preventDefault(); move(-page); break;
        case 'Enter': e.preventDefault(); choose(state.at); break;
        case 'Escape': e.preventDefault(); e.stopPropagation(); this.#closeSearchList(); select.focus(); break;
        // Leaves from the picker, so the next stop is the picker's neighbor.
        case 'Tab': this.#closeSearchList(); select.focus(); break;
        default: break;
      }
    });
    list.addEventListener('pointermove', (e) => {
      const row = e.target.closest?.('.sl-row');
      if (!row || Number(row.dataset.sl) === state.at) return;
      state.at = Number(row.dataset.sl);
      mark();
    });
    // The press must not take focus from the box, or the list would shut.
    list.addEventListener('mousedown', (e) => e.preventDefault());
    list.addEventListener('click', (e) => {
      const row = e.target.closest?.('.sl-row');
      if (row) choose(Number(row.dataset.sl));
    });
    box.addEventListener('focusout', (e) => {
      if (this.#searchList === state && !box.contains(e.relatedTarget)) this.#closeSearchList();
    });
    const away = (e) => {
      const path = e.composedPath?.() || [];
      if (path.includes(box)) return;
      if (e.type === 'pointerdown' && path.includes(select)) this.#searchShutFor = select;
      this.#closeSearchList();
    };
    const { signal } = off;
    window.addEventListener('pointerdown', away, { capture: true, signal });
    window.addEventListener('scroll', away, { capture: true, signal });
    window.addEventListener('resize', away, { signal });

    this.shadowRoot.append(box);
    box.popover = 'manual';
    box.showPopover();
    // Under the picker, or over it when there is more room there.
    const r = select.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const width = Math.min(Math.max(r.width, 352), vw - 16);
    const below = vh - r.bottom - 10;
    const above = r.top - 10;
    const up = below < 260 && above > below;
    box.style.width = `${width}px`;
    box.style.left = `${Math.max(8, Math.min(r.left, vw - width - 8))}px`;
    if (up) box.style.bottom = `${vh - r.top + 3}px`;
    else box.style.top = `${r.bottom + 3}px`;
    box.style.setProperty('--sl-room', `${Math.max(120, up ? above : below)}px`);
    box.classList.toggle('up', up);
    this.#searchShutFor = null;

    input.value = typed;
    input.focus();
    draw();
  }

  #closeSearchList() {
    const state = this.#searchList;
    if (!state) return;
    // Cleared first: taking the box away fires its `focusout`, which comes back here.
    this.#searchList = null;
    state.off.abort();
    state.box.remove();
  }

  /* ---------------- the search palette ---------------- */

  /**
   * Open the palette, or shut it if it is already up.
   *
   * The index is built here, on the way in: a couple of milliseconds on the
   * heaviest character in the roster, against the certainty that what it holds
   * is what the sheet holds right now. Keeping one in step with every edit
   * would cost more and could still be wrong.
   */
  #openPalette() {
    if (!this.#model) return;
    if (this.#palette) {
      if (this.#palette.open) return;
      // The browser shut it without us hearing about it (Esc reaches the
      // dialog directly). Tidy the node away before putting up another.
      this.#closePalette();
    }
    const dlg = this.ownerDocument.createElement('dialog');
    dlg.className = 'cmdk';
    dlg.innerHTML = palette.paletteHtml({
      placeholder: `Search ${this.#model.data.identity?.name || 'this character'}…`,
    });
    this.#palette = dlg;
    this.#paletteIndex = palette.buildIndex(this.#model, {
      tabs: this.#tabEntries(), isAdmin: this.isAdmin,
    });
    this.#paletteReturn = this.shadowRoot.activeElement;
    this.shadowRoot.append(dlg);
    this.#bindPalette(dlg);
    dlg.showModal();
    this.#paletteSearch('');
    const input = dlg.querySelector('.cmdk-input');
    input?.focus();
    input?.select();
  }

  #closePalette() {
    const dlg = this.#palette;
    if (!dlg) return;
    // Cleared first: closing the dialog fires `close`, which comes back here.
    this.#palette = null;
    this.#paletteIndex = null;
    this.#paletteRows = [];
    this.#paletteTerms = [];
    cancelAnimationFrame(this.#paletteFrame);
    if (dlg.open) dlg.close();
    dlg.remove();
    const back = this.#paletteReturn;
    this.#paletteReturn = null;
    if (back?.isConnected) back.focus?.();
  }

  #togglePalette() {
    if (this.#palette?.open) this.#closePalette();
    else this.#openPalette();
  }

  /**
   * Everything the open palette listens to.
   *
   * All of it hangs off the dialog, which is thrown away when it closes, so
   * nothing here has to be taken down and nothing accumulates over a session's
   * worth of openings.
   */
  #bindPalette(dlg) {
    const input = dlg.querySelector('.cmdk-input');
    const list = dlg.querySelector('.cmdk-list');

    // Typing redraws the list and nothing else -- not the panel behind it, not
    // even the input -- and does it once per frame however fast the typing is.
    input.addEventListener('input', () => {
      cancelAnimationFrame(this.#paletteFrame);
      this.#paletteFrame = requestAnimationFrame(() => this.#paletteSearch(input.value));
    });

    input.addEventListener('keydown', (e) => {
      const page = Math.max(1, Math.floor(list.clientHeight / PALETTE_ROW_PX) - 1);
      switch (e.key) {
        case 'ArrowDown': e.preventDefault(); this.#paletteMove(1, true); break;
        case 'ArrowUp': e.preventDefault(); this.#paletteMove(-1, true); break;
        case 'PageDown': e.preventDefault(); this.#paletteMove(page, false); break;
        case 'PageUp': e.preventDefault(); this.#paletteMove(-page, false); break;
        case 'Home': e.preventDefault(); this.#paletteMove(-1e6, false); break;
        case 'End': e.preventDefault(); this.#paletteMove(1e6, false); break;
        case 'Enter':
          e.preventDefault();
          this.#paletteChoose(this.#paletteAt, { roll: e.ctrlKey || e.metaKey });
          break;
        default: break;
      }
    });

    list.addEventListener('click', (e) => {
      const row = e.target.closest?.('.cmdk-row');
      if (!row) return;
      this.#paletteChoose(Number(row.dataset.i), { roll: !!e.target.closest('.cmdk-roll') });
    });

    // Hover follows the mouse, but only once the mouse has actually moved:
    // arrowing a row under a resting cursor must not hand the selection back.
    let last = null;
    list.addEventListener('pointermove', (e) => {
      if (last && last[0] === e.clientX && last[1] === e.clientY) return;
      last = [e.clientX, e.clientY];
      const row = e.target.closest?.('.cmdk-row');
      if (row) this.#paletteSelect(Number(row.dataset.i), { scroll: false });
    });

    // More rows arrive as you reach them; the first frame draws one screenful.
    list.addEventListener('scroll', () => {
      if (list.scrollTop + list.clientHeight > list.scrollHeight - PALETTE_ROW_PX * 4) {
        this.#paletteGrow();
      }
    });

    dlg.querySelector('[data-cmdk-close]')?.addEventListener('click', () => this.#closePalette());
    // A click on the backdrop lands on the dialog itself, never on its box.
    dlg.addEventListener('click', (e) => { if (e.target === dlg) this.#closePalette(); });
    // Esc is the browser's to handle, and it fires both of these on the way
    // out. Either one is enough; taking both means a browser that skips the
    // second still leaves the sheet in a state that knows the palette is gone.
    dlg.addEventListener('cancel', () => this.#closePalette());
    dlg.addEventListener('close', () => this.#closePalette());
  }

  /** Run the query and redraw the list under the box. */
  #paletteSearch(query) {
    if (!this.#palette) return;
    const found = palette.searchIndex(this.#paletteIndex, query, { recent: this.#paletteRecent });
    this.#paletteRows = found.rows;
    this.#paletteTerms = found.terms;
    this.#paletteAt = 0;
    this.#paletteShown = Math.min(found.rows.length, PALETTE_PAGE);
    const list = this.#palette.querySelector('.cmdk-list');
    list.innerHTML = found.rows.length
      ? palette.resultsHtml(found.rows.slice(0, this.#paletteShown), found.terms, { at: 0 })
      : palette.emptyHtml(found.query, found.scope);
    list.scrollTop = 0;
    this.#paletteFoot(found.total);
  }

  /** Draw the next page of a long result list. */
  #paletteGrow() {
    const rows = this.#paletteRows;
    if (!this.#palette || this.#paletteShown >= rows.length) return;
    const from = this.#paletteShown;
    const to = Math.min(rows.length, from + PALETTE_PAGE);
    this.#palette.querySelector('.cmdk-list')
      .insertAdjacentHTML('beforeend', palette.resultsHtml(
        rows.slice(from, to), this.#paletteTerms, { at: this.#paletteAt, from },
      ));
    this.#paletteShown = to;
    this.#paletteFoot();
  }

  /**
   * Move the selection.
   *
   * Rows are not redrawn to move it -- two class changes are -- which is what
   * keeps holding an arrow key down smooth on a list of hundreds.
   */
  #paletteMove(delta, wrap) {
    const n = this.#paletteRows.length;
    if (!n) return;
    let next = this.#paletteAt + delta;
    if (wrap) next = (next + n) % n;
    this.#paletteSelect(Math.max(0, Math.min(n - 1, next)));
  }

  #paletteSelect(i, { scroll = true } = {}) {
    if (!this.#palette || i === this.#paletteAt || !this.#paletteRows[i]) return;
    while (i >= this.#paletteShown && this.#paletteShown < this.#paletteRows.length) this.#paletteGrow();
    const list = this.#palette.querySelector('.cmdk-list');
    list.querySelector(`.cmdk-row[data-i="${this.#paletteAt}"]`)?.setAttribute('aria-selected', 'false');
    const row = list.querySelector(`.cmdk-row[data-i="${i}"]`);
    row?.setAttribute('aria-selected', 'true');
    this.#paletteAt = i;
    if (scroll) row?.scrollIntoView({ block: 'nearest' });
    this.#paletteFoot();
  }

  /** The line along the bottom: what Enter would do, and how much matched. */
  #paletteFoot(total = null) {
    const dlg = this.#palette;
    if (!dlg) return;
    if (total !== null) dlg.dataset.total = String(total);
    const count = Number(dlg.dataset.total) || 0;
    const entry = this.#paletteRows[this.#paletteAt] || null;
    dlg.querySelector('[data-cmdk-count]').textContent = palette.countText(this.#paletteShown, count);
    dlg.querySelector('[data-cmdk-primary]').textContent = entry?.action ? 'Run' : 'Jump';
    dlg.classList.toggle('has-roll', !!entry?.roll);
    dlg.querySelector('.cmdk-input')
      ?.setAttribute('aria-activedescendant', entry ? `cmdk-o-${this.#paletteAt}` : '');
  }

  /**
   * Take the row: jump to it, run it, or roll it.
   *
   * The palette always closes first. A roll's toast and a jump's landing are
   * both behind the dialog, and showing neither of them is not much of an
   * answer to having chosen.
   */
  #paletteChoose(i, { roll = false } = {}) {
    const entry = this.#paletteRows[i];
    if (!entry) return;
    this.#paletteRecent = [entry.id, ...this.#paletteRecent.filter((id) => id !== entry.id)]
      .slice(0, PALETTE_RECENT);
    this.#closePalette();
    if (roll && entry.roll) {
      this.#copyRoll(entry.roll.kind, entry.roll.ref, entry.roll.what);
      return;
    }
    if (entry.action) {
      this.#action(entry.action);
      return;
    }
    this.#paletteJump(entry);
  }

  /**
   * Land on what was chosen: the right tab, the section it hides in opened,
   * and the row itself lit up for a moment so the eye has somewhere to go.
   */
  #paletteJump(entry) {
    if (entry.tab) {
      const known = this.#tabEntries().find((t) => t.id === entry.tab);
      const onBar = this.#barEntries().some((t) => t.id === entry.tab)
        || FIXED_TABS.has(entry.tab) || entry.tab === 'systabs';
      this.#visitTab = onBar || !known ? null : { ...known };
      this.#tab = entry.tab;
    }
    // A collapsed panel renders none of its rows, so there would be nothing to
    // land on. Opening it is the same edit the ▸ button makes.
    const collapsed = this.#model.data.uiPrefs?.collapsed;
    if (entry.expand && collapsed && !isOpen(this.#model, entry.expand)) {
      collapsed[entry.expand] = foldValue(entry.expand, true);
      this.#model.recompute();
    }
    this.#render();
    const el = this.#findOnPanel(entry);
    if (!el) return;
    const row = el.closest('tr, li, .buffcard, .weaponset, .trainclass, .dashtracker, .trackerrow, '
      + '.card, .fx-row, .featcard, .panel') || el;
    row.classList.add('cmdk-found');
    setTimeout(() => row.classList.remove('cmdk-found'), 2000);
    const still = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    el.scrollIntoView({ block: 'center', behavior: still ? 'auto' : 'smooth' });
    // Landing in the field itself means the next keystroke edits the thing you
    // went looking for -- but only where that field is really a field.
    if (isTypingIn(el) && !el.disabled && !el.readOnly) el.focus({ preventScroll: true });
  }

  /**
   * Find the entry on the panel that is now up.
   *
   * A selector first, where the panel writes one this can count on. Failing
   * that, the text: nearly everything on this sheet is an input holding the
   * words that were searched for, and matching on those keeps the jump working
   * through markup changes that would break any selector.
   */
  #findOnPanel(entry) {
    const root = this.shadowRoot;
    for (const sel of entry.sel || []) {
      // A selector built around a value the character supplies (a tracker's id)
      // can be malformed on a hand-edited document; falling through to the text
      // is a worse jump, not a broken one.
      let hit = null;
      try { hit = root.querySelector(sel); } catch { /* not a selector */ }
      if (hit) return hit;
    }
    const wanted = String(entry.find || '').trim().toLowerCase();
    if (!wanted) return null;
    const body = root.querySelector('.body') || root;
    let loose = null;
    for (const f of body.querySelectorAll('input, textarea, select')) {
      const value = String(f.value ?? '').trim().toLowerCase();
      if (!value) continue;
      if (value === wanted) return f;
      if (!loose && value.includes(wanted)) loose = f;
    }
    for (const el of body.querySelectorAll('td, th, li, h3, h4, strong, label, summary, .tname, .sname')) {
      const value = el.textContent.trim().toLowerCase();
      if (value === wanted) return el;
      if (!loose && value.length < 200 && value.includes(wanted)) loose = el;
    }
    return loose;
  }

  /* ---------------- events ---------------- */

  /**
   * The bindings the header needs, scoped so the header can be redrawn alone.
   *
   * The change count moves on a debounce after every edit, and rebuilding the
   * whole sheet to update one number would be absurd on a grid of several
   * thousand inputs. So `#renderHeader` replaces just that subtree and rebinds
   * just that subtree -- which only works if the header's listeners are
   * attachable to a scope rather than always to the whole shadow root.
   */
  #bindActions(scope) {
    scope.querySelectorAll('[data-action]').forEach((b) => {
      b.addEventListener('click', () => {
        /*
         * Choosing something from the `⋯` menu is also the gesture that shuts
         * it. Taken out by hand rather than by a redraw: several of these
         * actions render something and then put the caret in it -- the armed
         * Reset does exactly that -- and a redraw chasing the action would
         * take that field away again.
         */
        const menu = b.dataset.action === 'chrome-menu' ? null : b.closest('.chromemenu');
        if (menu) {
          this.#chromeMenu = false;
          menu.remove();
          this.shadowRoot.querySelector('[data-action="chrome-menu"]')?.setAttribute('aria-expanded', 'false');
        }
        this.#action(b.dataset.action, b);
      });
    });

    scope.querySelectorAll('select[data-themepick]').forEach((box) => {
      box.addEventListener('change', () => this.#setTheme({ [box.dataset.themepick]: box.value }));
    });

    // Custom colours show on the sheet while a picker is dragged, and are
    // saved when it closes.
    const customPicks = () => Object.fromEntries([...scope.querySelectorAll('input[data-customcolor]')]
      .map((b) => [b.dataset.customcolor, b.value]));
    scope.querySelectorAll('input[data-customcolor]').forEach((box) => {
      box.addEventListener('input', () => this.#previewCustom(customPicks()));
      box.addEventListener('change', () => this.#setTheme({ custom: customPicks() }));
    });

    scope.querySelectorAll('select.jumpto').forEach((box) => {
      box.addEventListener('change', () => {
        const to = box.value;
        // Back to the placeholder: the box is a verb, not a state, and leaving
        // it reading "Wealth" would say you are there long after you have gone.
        box.value = '';
        if (to !== '') this.#jumpToSection(to);
      });
    });

    scope.querySelectorAll('[data-importfile]').forEach((input) => {
      input.addEventListener('change', async () => {
        const file = input.files?.[0];
        // Cleared first, so choosing the same file twice still fires.
        input.value = '';
        if (file) await this.importFile(file);
      });
    });

    // Text being typed into the history panel: a checkpoint's name, or a
    // rename in progress. Held as a draft so a redraw does not lose it.
    scope.querySelectorAll('[data-hfield]').forEach((input) => {
      input.addEventListener('input', () => {
        if (input.dataset.hfield === 'checkpoint') {
          this.#checkpointDraft = input.value;
          // The button that consumes this draft is disabled while it is empty,
          // so it has to be let go of here. Redrawing the panel instead would
          // take the field out from under whoever is typing into it.
          const keep = scope.querySelector('[data-action="save-checkpoint"]');
          if (keep) keep.disabled = !input.value.trim();
        } else if (this.#renameDraft) this.#renameDraft.label = input.value;
      });
      input.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        this.#action(input.dataset.hfield === 'checkpoint' ? 'save-checkpoint' : 'rename-commit');
      });
    });
  }

  /**
   * Escape shuts the `⋯` menu, and stops there: it is the thing most recently
   * opened, and Escape should shut one layer, not two. The listener goes on
   * `.wrap`, which every render replaces, so it cannot pile up the way one on
   * the shadow root itself would.
   */
  #bindEscape(root) {
    root.querySelector('.wrap')?.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || !this.#chromeMenu) return;
      e.stopPropagation();
      this.#action('chrome-menu');
    });
  }

  /*
   * Folding something away, or opening it back up.
   *
   * The button says what to store rather than the handler working it out:
   * every one is drawn by ui/folds.js `foldButton`, which knows both things
   * the value depends on -- what is on screen, and which way the key reads.
   * On screen, because a block that starts folded by default and has never
   * been clicked has nothing stored, and toggling `undefined` would fold
   * something that already looked folded. Which way, because three families
   * of key store *open* rather than *collapsed* (see `storesOpen`), and a
   * rule inferred here once left two of them dead: they wrote back the state
   * they were already in.
   *
   * Scoped, so a part of the sheet redrawn alone (`#refreshShelf`) can bind
   * its own.
   */
  #bindFolds(scope) {
    scope.querySelectorAll('[data-collapse]').forEach((b) => {
      b.addEventListener('click', () => {
        this.#model.data.uiPrefs.collapsed[b.dataset.collapse] = b.dataset.collapseTo === 'true';
        this.#model.recompute();
        this.#render();
      });
    });
  }

  /**
   * Redraw the block shelf's list and search count alone, for a keystroke in
   * its search. A full render per key redrew and laid out the whole sheet,
   * which with a thousand packs loaded made typing lag. The search box is not
   * replaced, so it keeps its focus and caret.
   *
   * The list holds + Add buttons, fold buttons and long hints, so those three
   * are bound or marked here the way `#render` does it for the whole sheet.
   */
  #refreshShelf(input) {
    const root = this.shadowRoot;
    const list = root.querySelector('[data-ext-shelf]');
    const count = root.querySelector('[data-ext-count]');
    if (!list || !count || this.isPublished) {
      this.#rerender(input);
      return;
    }
    const shelf = manager.extensionShelf(this.#model, this.#ctx());
    count.innerHTML = shelf.count;
    list.innerHTML = shelf.list;
    this.#bindActions(list);
    this.#bindFolds(list);
    this.#clampHints(list);
  }

  /**
   * Redraw the header alone.
   *
   * `gentle` is for the redraw that follows an edit rather than a click. That one
   * arrives on a timer, so it can land while the player is halfway through
   * typing a checkpoint name -- and replacing the header would take the field
   * out from under them. In that case only the number that actually moved is
   * touched.
   */
  #renderHeader({ gentle = false } = {}) {
    const root = this.shadowRoot;
    // Two subtrees now rather than one: the buttons live on the rail and what
    // they raise -- the History panel, the notices -- sits under it. Neither is
    // inside `header.head` any more, and the header itself holds nothing this
    // ever changes.
    const parts = [['.railactions', () => this.#railActions()], ['.notices', () => this.#notices()]];
    const found = parts.map(([sel]) => root.querySelector(sel));
    if (found.some((n) => !n) || !this.#model) { this.#render(); return; }

    if (gentle && found.some((n) => n.contains(root.activeElement))) {
      const save = root.querySelector('[data-action="save"]');
      if (save) {
        save.textContent = `Save${this.#changes ? ` (${this.#changes})` : ''}`;
        save.disabled = !this.#changes;
        save.classList.toggle('primary', !!this.#changes);
      }
      return;
    }

    parts.forEach(([sel, html], i) => {
      const holder = document.createElement('div');
      holder.innerHTML = html();
      const fresh = holder.firstElementChild;
      found[i].replaceWith(fresh);
      this.#bindActions(fresh);
    });
  }

  /**
   * Read-only boxes that stand as tall as what is in them.
   *
   * Today that is the folded language list, which wraps to as many lines as
   * the character has languages for. Sized here rather than with a `rows`
   * count in the markup because the count depends on how wide the box ended
   * up, and that is not knowable while the string is being built: the same
   * list wraps differently across a third of a wide row and the whole of a
   * narrow one, and it rewraps again when the window changes.
   *
   * Deliberately narrow -- `textarea.ro`, not every `[data-post]`. The
   * generated Discord posts next door are also `[data-post]` and are meant to
   * be a fixed height with a resize grip; worse, they sit inside a `<details>`
   * that may be shut, where `scrollHeight` reads 0 and this would flatten them
   * to nothing the moment they were opened.
   */
  #bindReadOnlyBoxes(root) {
    const fit = (t) => {
      t.style.height = 'auto';
      // Plus the borders. Everything here is `box-sizing: border-box`, so the
      // height set includes them, while `scrollHeight` is the content and its
      // padding and no more -- and a box set to exactly `scrollHeight` is two
      // pixels short and clips its own last line.
      const cs = getComputedStyle(t);
      const borders = parseFloat(cs.borderTopWidth) + parseFloat(cs.borderBottomWidth);
      t.style.height = `${t.scrollHeight + (Number.isFinite(borders) ? borders : 0)}px`;
    };
    const boxes = [...root.querySelectorAll('textarea.ro[data-post]')];
    boxes.forEach(fit);
    if (!boxes.length || typeof ResizeObserver !== 'function') return;

    /*
     * A narrowed sheet rewraps the list, so the box has to follow it -- the
     * height set above is only right for the width it was measured at.
     *
     * Two things this has to be careful about. It watches *width*: setting the
     * height is itself a resize, so a callback that refits on any change would
     * feed itself. And it is one observer for the element rather than one per
     * render -- `#bind` runs after every one of them, and a fresh observer
     * each time would leave a trail of them pointed at detached textareas.
     */
    this.#roBoxObserver?.disconnect();
    const seen = new WeakMap();
    this.#roBoxObserver = new ResizeObserver((entries) => {
      for (const e of entries) {
        const width = e.contentRect.width;
        if (seen.get(e.target) === width) continue;
        seen.set(e.target, width);
        fit(e.target);
      }
    });
    boxes.forEach((t) => this.#roBoxObserver.observe(t));
  }

  /**
   * Let a table that only just misses its cap run to its full height.
   *
   * `--cs-table-max` is a share of the window, so whether a table fits is an
   * accident of the viewport -- and a table a row or two over the cap gets a
   * scroll box with ten pixels of travel in it, which is a scrollbar to find
   * and a wheel-trap for no gain. A box is worth having when it hides a good
   * part of the table; under a fifth of the cap it is not, and the table is
   * given the page instead. It gives up its sticky headings while it is, which
   * it barely needed: nearly all of it is on screen with them.
   *
   * Measured rather than styled because CSS cannot ask how far content
   * overshoots a max-height. Watched as well as run after a render: a wrap
   * inside a shut `<details>` measures nothing until it is opened.
   */
  #fitTableWraps(root = this.shadowRoot) {
    for (const w of root.querySelectorAll('.tablewrap')) this.#fitTableWrap(w);
  }

  #fitTableWrap(w) {
    w.classList.remove('nocap');
    const over = w.scrollHeight - w.clientHeight;
    if (over > 0 && over <= Math.max(96, w.clientHeight * 0.2)) w.classList.add('nocap');
  }

  #bindTableWraps(root) {
    this.#fitTableWraps(root);
    if (typeof ResizeObserver !== 'function') return;
    // One observer for the element, as with the read-only boxes. Refitting is
    // itself a resize, but it settles: the second pass measures the same
    // overshoot, lands on the same class, and changes nothing.
    this.#tableWrapObserver?.disconnect();
    this.#tableWrapObserver = new ResizeObserver((entries) => {
      for (const e of entries) this.#fitTableWrap(e.target);
    });
    for (const w of root.querySelectorAll('.tablewrap')) this.#tableWrapObserver.observe(w);
  }

  /**
   * The colour picker for one tab: a small panel, opened two ways.
   *
   * Right-clicking a tab is the fast way and the one nobody discovers, so the
   * ⚙ manager gives every row on the bar a swatch that opens the same thing.
   * One panel with two triggers rather than two controls, because the second
   * would be the first with a different way of being wrong.
   *
   * It rides in `#render` like every other piece of view state instead of
   * being a floating node: a right-click is not a keystroke, so the re-render
   * it causes costs nothing, and this way the panel cannot outlive the tab it
   * is colouring.
   */
  #tabColorMenuHtml() {
    const m = this.#tabColorFor;
    if (!m || !this.#model) return '';
    // The same panel colours the character, opened from the roster: no rename
    // field, and the swatches write `identity.color` -- the Details panel's
    // own control, at the pointer.
    const forCharacter = m.kind === 'character';
    const cur = forCharacter
      ? normalizeHex(this.#model.data.identity?.color)
      : this.#model.tabColor(m.key);
    // The head wears the tab's own name, whatever it is being called: the
    // rename field below is where the calling happens, and a head that
    // followed the keystrokes would be the field said twice.
    const renamable = !forCharacter && !FIXED_TABS.has(m.key);
    const onBar = !forCharacter && this.#model.tabOrder().includes(m.key);
    return `<div class="tabmenu" style="left:${m.x}px;top:${m.y}px" role="dialog"
      aria-label="${forCharacter ? 'Character color' : 'Tab name and color'}">
      <div class="tabmenu-head">
        <span class="tabmenu-name">${esc(m.base || m.label)}</span>
        <button data-action="tabcolor-close" title="Close" aria-label="Close">×</button>
      </div>
      ${renamable ? `<div class="pair" style="margin-bottom:6px">
        <input class="tabname" data-tabrename value="${esc(this.#model.tabName(m.key) || '')}"
          placeholder="${esc(m.base || m.label)}" maxlength="40" aria-label="Tab name"
          title="Rename this tab. Leave it blank to use the original name.">
      </div>` : ''}
      ${/* The character's own key when it is the character being coloured,
           so the Details panel's control, if it is on screen, follows. */''}
      ${colorControl(forCharacter ? 'character' : 'tab', cur, {
    label: forCharacter ? 'Character color' : 'Tab color', pair: true,
  })}
      ${forCharacter || !onBar ? '' : `<div class="tabmenu-hide">
        ${m.armed ? '<p class="hint">This tab has content. Hiding it keeps the content.</p>' : ''}
        <button data-tabmenu-hide class="${m.armed ? 'danger armed' : ''}"
          title="Take this tab off the bar. Show it again from the � tab.">${m.armed ? 'Hide anyway' : 'Hide tab'}</button>
      </div>`}
    </div>`;
  }

  /**
   * Open the colour panel for one tab, positioned inside the sheet.
   *
   * The coordinates are relative to the host so the panel travels with the
   * component rather than the page, and they are clamped to keep it on the
   * sheet when a tab near the right edge is the one clicked.
   */
  #openTabColor(key, label, atX, atY) {
    if (this.isPublished) return;            // a reader's colours go nowhere
    // The tab's own name rides along for the rename field's placeholder and
    // the head -- the label clicked may already be the player's word for it.
    const base = this.#tabEntries().find((e) => e.key === key)?.base || label;
    this.#placeColorPanel({ kind: 'tab', key, label, base }, atX, atY);
  }

  /** Put the colour panel at a page point, clamped to stay on the sheet. */
  #placeColorPanel(target, atX, atY) {
    const box = this.getBoundingClientRect();
    const WIDTH = 232;
    const x = Math.max(6, Math.min(atX - box.left, box.width - WIDTH - 6));
    this.#tabColorFor = { ...target, x, y: Math.max(6, atY - box.top) };
    this.#render();
  }

  /**
   * The colour panel's openers, its rename field and the two ways out of it.
   * Its colour control is bound with every other (`#bindColors`); what a
   * tab's colour repaints is `#paintTabColor`.
   */
  #bindTabColor(root) {
    root.querySelectorAll('[data-tabcolor-open]').forEach((b) => {
      b.addEventListener('click', (e) => {
        const r = b.getBoundingClientRect();
        this.#openTabColor(b.dataset.tabcolorOpen, b.dataset.tabcolorLabel || 'Tab', r.left, r.bottom + 4);
        e.stopPropagation();
      });
    });

    const menu = root.querySelector('.tabmenu');
    if (!menu) return;

    /*
     * The rename field, on the colour panel's own bargain: write on every
     * keystroke, repaint in place, and let the close re-render settle the
     * rest (the manager rows, the panel heading). The bar tab's text is the
     * one thing that must follow the typing live -- except for an admin,
     * whose bar keeps the tab's own name whatever the player calls it.
     */
    const nameBox = menu.querySelector('[data-tabrename]');
    nameBox?.addEventListener('input', () => {
      const m = this.#tabColorFor;
      this.#model.setTabName(m.key, nameBox.value);
      if (this.isAdmin) return;
      const tab = root.querySelector(`nav.tabs [data-tabkey="${CSS.escape(m.key)}"]`);
      if (tab) tab.textContent = nameBox.value.trim() || m.base;
    });

    const close = () => { this.#tabColorFor = null; this.#render(); };
    menu.querySelector('[data-action="tabcolor-close"]')?.addEventListener('click', close);
    // Hide the tab from here. An empty tab goes at once; one with content
    // asks first. Only a sub-system tab can be told to be empty (`has`).
    menu.querySelector('[data-tabmenu-hide]')?.addEventListener('click', () => {
      const m = this.#tabColorFor;
      const entry = this.#tabEntries().find((e) => e.key === m.key);
      const filled = !entry || entry.kind !== 'modelled' || entry.has;
      if (filled && !m.armed) { m.armed = true; this.#render(); return; }
      this.#model.hideTab(m.key);
      if (entry && this.#tab === entry.id) this.#tab = this.#barEntries()[0]?.id || 'systabs';
      close();
    });
    menu.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { e.stopPropagation(); close(); }
    });
    // Closing on a click elsewhere is *not* bound here: `#bind` runs after
    // every render and the shadow root outlives all of them, so a listener
    // added here would be added again on each one, and the stale copies --
    // closing over a menu node that has since been replaced -- would see every
    // later click as "elsewhere" and shut the panel before the swatch under
    // the pointer could act. It is one listener for the element's life
    // instead: `#onPointerDownAway`, installed in `connectedCallback`.
  }

  /**
   * A press anywhere but the colour panel closes it.
   *
   * `pointerdown` rather than `click` so it lands before whatever is underneath
   * acts, and `composedPath` rather than `contains` because an event from
   * inside the shadow root is retargeted at the host on its way out. Reads the
   * live state rather than closing over a node, which is what lets it be bound
   * once and survive every re-render.
   */
  #onPointerDownAway = (e) => {
    const path = e.composedPath?.() || [];
    // Where the last press landed, for `#rerender`: a change that fires
    // because the player clicked somewhere else must not hand focus back to
    // the cell they were leaving.
    this.#lastPress = { target: path[0] || null, at: Date.now(), up: 0 };
    // A new press means any text drag is over, whether or not it said so.
    if (this.#textDrag) this.#endTextDrag(this.#textDrag);
    // A press on a text box may be on its resize grip; `#onPointerUp` looks
    // at the box's height again to tell.
    const box = path[0];
    this.#boxPress = box?.tagName === 'TEXTAREA' && !box.matches(SIZED_BY_SHEET)
      ? { box, height: box.style.height } : null;
    // The list under the Undo button shuts the same way.
    if (this.#playMenu && !path.some((n) => n?.classList?.contains?.('playundo'))) {
      this.#playMenu = false;
      this.#refreshPlayUndo();
    }
    // The `⋯` menu shuts on a press outside it the same way, and on the same
    // listener -- one for the element's life rather than one per render.
    // Its own toggle is excluded, or the press that opens it would also be the
    // press that closes it.
    if (this.#chromeMenu && !path.some((n) => n?.classList?.contains?.('chromemenu')
      || n?.dataset?.action === 'chrome-menu')) {
      this.#chromeMenu = false;
      this.#renderHeader();
    }
    // The theme panel too -- except while one of its selects has focus, whose
    // open list is browser chrome a press on reads as somewhere else (the
    // colour picker below has the same trouble), and except on the button that
    // toggles it.
    if (this.#themeMenu && !path.some((n) => n?.classList?.contains?.('thememenu')
      || n?.dataset?.action === 'theme')
      && !this.shadowRoot.activeElement?.matches?.('.thememenu select')) {
      this.#themeMenu = false;
      this.#renderHeader();
    }
    if (!this.#tabColorFor) return;
    // Inside the panel, or on a control whose own handler opens it: not away.
    if (path.some((n) => n?.classList?.contains?.('tabmenu')
      || n?.dataset?.tabcolorOpen !== undefined)) return;
    /*
     * The native colour picker is browser chrome, drawn outside this document
     * entirely -- so a press on its hue slider, its saturation square or its
     * own hex box is not in `path` and reads exactly like a press somewhere
     * else on the sheet. That shut the panel the instant anyone touched it,
     * which made the control useless: it could be opened and not used.
     *
     * While `<input type="color">` holds focus its popup is what is being
     * used and nothing out here is, so the press is not ours to act on. The
     * input keeps focus for as long as the popup is open, which is what makes
     * this self-clearing rather than a flag with a lifetime to get wrong.
     */
    if (this.shadowRoot.activeElement?.matches?.('.tabmenu [data-colorpick]')) return;
    this.#tabColorFor = null;
    this.#render();
  };

  /**
   * Text dragged from one box and dropped in another. The browser moves it:
   * the words go into the box dropped on, which says nothing until it is
   * left, and come out of the box they were in, which reports its change at
   * once. Drawing the sheet for that change put the box dropped on back to
   * what was saved, so the words were in neither. While the drag lasts no
   * render runs; when it ends the box dropped on reports its change too, and
   * the sheet is drawn once with both.
   */
  #onTextDragStart = (e) => {
    const source = e.composedPath()[0];
    this.#textDrag = source?.matches?.('input, textarea') ? { source, target: null, owed: false } : null;
  };

  #onTextDrop = (e) => {
    const drag = this.#textDrag;
    const target = e.composedPath()[0];
    if (drag && target !== drag.source && target?.matches?.('input, textarea')) drag.target = target;
  };

  // A task later, so the box the words left has reported its change.
  #onTextDragEnd = () => {
    const drag = this.#textDrag;
    if (drag) setTimeout(() => this.#endTextDrag(drag), 0);
  };

  #endTextDrag(drag) {
    if (this.#textDrag !== drag) return;
    this.#textDrag = null;
    if (!drag.owed) return;
    const to = drag.target?.isConnected ? drag.target : null;
    if (to) to.dispatchEvent(new Event('change', { bubbles: true }));
    // That change may have drawn the sheet already; the old boxes are gone if so.
    if (drag.source.isConnected) this.#rerender(to || this.shadowRoot.activeElement);
  }

  /** Whether a render must wait for a text drag to end; asking marks it owed. */
  #heldForTextDrag() {
    if (!this.#textDrag) return false;
    this.#textDrag.owed = true;
    return true;
  }

  /**
   * The end of a press, for `#oweRender`: when it let go, and the render it
   * was holding back, paid a moment later -- after the click the release
   * makes, which the browser dispatches in the same task.
   */
  #onPointerUp = () => {
    // Only its own release: a later press off the sheet is never recorded,
    // and letting go of that must not make this one look a moment old again.
    if (this.#lastPress && !this.#lastPress.up) this.#lastPress.up = Date.now();
    // A press that changed its text box's height was a drag of the grip.
    const pressed = this.#boxPress;
    this.#boxPress = null;
    if (pressed?.box.isConnected && pressed.box.style.height !== pressed.height) this.#keepBoxHeight(pressed.box);
    const owed = this.#renderOwed;
    if (owed?.until === 'release') setTimeout(() => this.#payRender(owed), 0);
  };

  /**
   * Keep the height a text box was dragged to.
   *
   * A render builds every box again from markup that has no height in it, so
   * a box the player had opened up went back to its rows on the next edit
   * anywhere on the tab. Kept by `controlKey`, the name focus is put back by,
   * for as long as this character is open; `#restoreBoxHeights` puts it back
   * after each render. A prose field's read view takes the same height, so
   * clicking in or out does not resize the field.
   */
  #keepBoxHeight(box) {
    const key = controlKey(box);
    if (!key) return;
    this.#boxHeights.set(key, box.style.height);
    setBoxHeight(box, box.style.height);
  }

  /** Put the kept heights back on the boxes a render has just drawn; see `#keepBoxHeight`. */
  #restoreBoxHeights(root) {
    for (const [key, height] of this.#boxHeights) {
      const box = [...root.querySelectorAll(key)].find((el) => el.tagName === 'TEXTAREA');
      if (box) setBoxHeight(box, height);
    }
  }

  /**
   * Arrow keys along the tab bar, which is the half of `role="tablist"` that
   * is a promise rather than a label.
   *
   * A tablist tells a screen reader "these are the sections, and one of them
   * is open" -- and having said so, it owes the reader the navigation that
   * comes with it: the bar is *one* stop on the Tab key (the roving tabindex
   * in `#render`), and the arrows move within it. Without this the reader is
   * told there are twenty sections and given no way to walk them.
   *
   * Selection follows focus, which the ARIA practices allow where showing a
   * panel is cheap and is what clicking already does here. That costs a
   * re-render per arrow press, and a re-render replaces the button the key
   * came from -- so focus is put back on the tab that is now selected, or the
   * bar would drop the reader on the document after one press.
   *
   * Bound to the bar rather than the root on purpose: a sheet is mostly text
   * inputs, and a document-level arrow handler would fight every one of them.
   */
  #bindTabKeys(root) {
    const bar = root.querySelector('nav.tabs');
    if (!bar) return;
    // Right-click a tab to colour it. The native menu is given up on the tabs
    // only -- everywhere else on the sheet it is left alone, because "copy
    // this cell" is worth more there than any menu of ours would be.
    bar.addEventListener('contextmenu', (e) => {
      const btn = e.target?.closest?.('[role="tab"][data-tabkey]');
      if (!btn || this.isPublished) return;
      e.preventDefault();
      this.#openTabColor(btn.dataset.tabkey, btn.textContent.trim(), e.clientX, e.clientY);
    });
    bar.addEventListener('keydown', (e) => {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      const tabs = [...bar.querySelectorAll('[role="tab"]')];
      const at = tabs.findIndex((t) => t === e.target);
      if (at < 0) return;
      let to = at;
      switch (e.key) {
        // Wrapping at both ends, so the bar is a loop rather than a dead stop.
        // Down and up are right and left on a rail that runs down the side.
        case 'ArrowRight': case 'ArrowDown': to = (at + 1) % tabs.length; break;
        case 'ArrowLeft': case 'ArrowUp': to = (at - 1 + tabs.length) % tabs.length; break;
        case 'Home': to = 0; break;
        case 'End': to = tabs.length - 1; break;
        default: return;
      }
      e.preventDefault();
      const id = tabs[to].dataset.tab;
      if (id === this.#tab) return;
      this.#tab = id;
      this.#render();
      this.shadowRoot.getElementById(`tab-${id}`)?.focus({ preventScroll: true });
      this.#showPanelTop();
    });
  }

  /**
   * The tab you were on, per character.
   *
   * Reopening a sheet on Overview when you left it halfway down Magic Spheres
   * is a small thing to have to undo and it happens on every reload. Kept in
   * `localStorage` beside the working copy rather than in `uiPrefs`: which tab
   * you were reading is not a fact about the character, and writing it there
   * would make opening a tab an unsaved change.
   *
   * Written from `#render` rather than from the several places that set the
   * tab, guarded by what was written last -- so it costs one comparison per
   * render and a write only when the answer actually moved.
   */
  #viewKey() {
    const custom = this.getAttribute('storage-key');
    const id = this.#model?.data?.id ?? 'character';
    return custom ? `${custom}:tab` : `character-sheet:tab:${id}`;
  }

  #rememberTab() {
    if (this.isPublished || this.#tab === this.#tabWritten) return;
    this.#tabWritten = this.#tab;
    try { localStorage.setItem(this.#viewKey(), this.#tab); } catch { /* private window */ }
  }

  /** The tab to open on, if the one remembered is still on this character's bar. */
  #restoreTab() {
    if (this.isPublished) return;
    let saved = null;
    try { saved = localStorage.getItem(this.#viewKey()); } catch { /* private window */ }
    // `#render` drops a tab this character does not have, so an id that has
    // since gone simply falls back to the first on the bar.
    // A sheet never opened before starts on the first tab of its own bar --
    // the Overview for a character, the block for a monster.
    if (saved) this.#tab = saved;
    else this.#tab = this.#barEntries()[0]?.id ?? 'overview';
    this.#tabWritten = saved;
    // A character just made opens on its campaign rules first, unfolded,
    // until its Continue is pressed (see campaignPanel).
    if (this.#model?.data?.uiPrefs?.rulesFirst === true) {
      this.#tab = 'systabs';
      const collapsed = this.#model.data.uiPrefs.collapsed;
      if (collapsed && !isOpen(this.#model, 'campaign-rules')) collapsed['campaign-rules'] = foldValue('campaign-rules', true);
    }
    // A character with the setup guide open comes back on the guide's step.
    if (this.#wizardOn()) this.#wizardShow();
  }

  /**
   * Where a tab switch leaves you.
   *
   * The panel that just opened starts at its top, so that is where the reader
   * should be standing. Without this you keep whatever offset the last tab had
   * -- clamped to the new panel's height, which is an arbitrary place inside
   * it -- and the commonest way to open a tab is also the commonest way to
   * arrive somewhere you did not ask for.
   *
   * Only ever upwards. Clicking a tab while the header is still on screen must
   * not scroll the header away to satisfy a rule about panel tops.
   */
  #showPanelTop() {
    const body = this.shadowRoot.querySelector('.body');
    if (body) this.#landAt(body, { upOnly: true });
  }

  /**
   * Scroll so `target`'s top sits just clear of everything pinned over it.
   *
   * Only the box the sheet scrolls in moves (`#scrollBox`: the element itself
   * in the app page, a box of the host's, else the page), not every box above
   * it. This was `scrollIntoView`, which scrolls them all: in the app page that
   * included the page itself, whose `overflow: hidden` body a script can still
   * scroll, so anything that made the page a little taller than the window let
   * a tab switch slide the sheet up under the app's top bar.
   *
   * The line is that box's top, then `--cs-sticky-top` (a header the host pins
   * over the sheet; zero in the app page), then the rail where it lies over the
   * panels. Measured rather than written in the stylesheet because the rail
   * stands one row taller in the session view. `upOnly` leaves a target that
   * is already below the line where it is.
   */
  #landAt(target, { upOnly = false } = {}) {
    const box = this.#scrollBox();
    const view = box ? box.getBoundingClientRect().top + box.clientTop : 0;
    const line = view + this.#stickyTop() + this.#railClearance();
    const shift = target.getBoundingClientRect().top - line;
    if (upOnly ? shift >= -10 : Math.abs(shift) < 1) return;
    if (box) box.scrollTop += shift;
    else window.scrollBy(0, shift);
  }

  /**
   * A way about inside one tab.
   *
   * Half the tabs run past three screens and the only way through one was the
   * scrollbar. Ctrl+K jumps to a *row*, which is a different question -- it
   * answers "where is my Disguise modifier", not "take me to Wealth".
   *
   * Read off the headings rather than declared anywhere: every panel already
   * announces itself with an `<h3>`, and a supergroup with its own title, so
   * the list of sections is a fact about the rendered tab and cannot fall out
   * of step with it. The cost is one query per render, which is the same walk
   * `#clampHints` is doing beside it.
   *
   * Hidden below three sections, where a tab is short enough to see the whole
   * of and the control would be one more thing to read past. On the side rail
   * it stays, greyed: a column that grew and shrank a row with every tab would
   * move every button under it, and a control that is there but not usable is
   * a steadier thing than one that comes and goes.
   */
  #fillJumpTo() {
    const box = this.shadowRoot.querySelector('select.jumpto');
    const body = this.shadowRoot.querySelector('.body');
    if (!box || !body) return;
    // Less the panels the setup guide has hidden for its step.
    const heads = [...body.querySelectorAll('section.panel > h3, .supergroup > .supergroup-title')]
      .filter((h) => !h.closest('.wz-off'));
    box.hidden = heads.length < 3;
    box.disabled = box.hidden;
    if (box.hidden) { box.innerHTML = '<option value="">Jump to…</option>'; return; }
    box.innerHTML = ['<option value="">Jump to…</option>', ...heads.map((h, i) => {
      // The heading's own words, without the badges and fold buttons that sit
      // in it: "Wealth", not "Wealth Mana 4,213 ▾".
      const own = [...h.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join(' ');
      const label = (own.trim() || h.textContent).replace(/\s+/g, ' ').trim().slice(0, 34);
      h.dataset.section = String(i);
      return `<option value="${i}">${esc(label)}</option>`;
    })].join('');
  }

  /** Take the reader to a section, landing it clear of the pinned rail. */
  #jumpToSection(index) {
    const head = this.shadowRoot.querySelector(`.body [data-section="${CSS.escape(index)}"]`);
    if (!head) return;
    this.#landAt(head.closest('section.panel, .supergroup') ?? head);
  }

  /**
   * How far below where the rail pins a landing has to be to clear the
   * rail: the rail's height on the bar, where it sits over the panels,
   * and next to nothing on the side, where it stands beside them and covers
   * none of them -- a side rail is the height of the window, and a landing
   * pushed that far down would be off the bottom of it.
   */
  #railClearance() {
    const rail = this.shadowRoot.querySelector('.tabrail')?.getBoundingClientRect();
    const body = this.shadowRoot.querySelector('.body')?.getBoundingClientRect();
    if (!rail) return 10;
    const beside = body && rail.right <= body.left + 1;
    return beside ? 10 : Math.round(rail.height) + 10;
  }

  /**
   * The fold on a stacked row.
   *
   * Only below 620px, where a table has stopped being a table -- see
   * `table.stacked` in the stylesheet. The caret goes into the name cell
   * rather than a column of its own, because a column is the thing being got
   * rid of.
   *
   * Rows start open. Folding is for a list you are looking through, and a list
   * that hid itself before you asked would be a list you have to open to read.
   *
   * A table says otherwise with `data-fold="shut"`, and two do. The rule holds
   * while a card is a few fields and the whole of it is worth reading; it
   * stops holding when the card is mostly empty boxes. A skill is a name and a
   * total and eleven columns of how that total was arrived at, sixty-one times
   * over; a gear row with three bonus columns and four properties is fourteen
   * fields of which an item fills two. Open by default those are a page you
   * scroll past rather than read, and the fold -- name and total, name and
   * slot -- is the list. So the default is per table, and the set above holds
   * whichever rows have been moved off it.
   */
  #stackRows() {
    // 0 is a sheet not laid out yet, not a narrow one.
    if (!this.clientWidth || this.clientWidth > 620) return;
    for (const row of this.shadowRoot.querySelectorAll('.body table.stacked > tbody > tr')) {
      // A rung that grants nothing is already one line; there is no body under
      // it for a caret to open. See `tr.emptyslot` in the stylesheet.
      if (row.classList.contains('emptyslot')) continue;
      const head = row.querySelector('td[data-stack="name"]');
      const key = head && stackRowKey(row);
      if (!key) continue;
      const startsShut = row.closest('table')?.dataset.fold === 'shut';
      const shut = startsShut !== this.#foldFlips.has(key);
      row.classList.toggle('shut', shut);
      const button = this.ownerDocument.createElement('button');
      button.className = 'rowfold';
      button.dataset.view = '';
      button.dataset.rowfold = key;
      button.setAttribute('aria-expanded', String(!shut));
      button.setAttribute('aria-label', shut ? 'Show the rest of this row' : 'Fold this row to its name');
      button.textContent = shut ? '\u25b8' : '\u25be';
      head.insertBefore(button, head.firstChild);
    }
  }

  /**
   * Which pack texts are longer than the box they are in.
   *
   * Measured rather than guessed at, unlike the hints below: there are a
   * handful of these on a tab where there are dozens of hints, and the answer
   * decides whether a control is offered at all -- a `Read all` on something
   * already wholly visible is a button that does nothing.
   */
  #markLongText() {
    for (const wrap of this.shadowRoot.querySelectorAll('.packwrap')) {
      const text = wrap.querySelector('.packtext');
      if (!text) continue;
      wrap.classList.toggle('is-long', text.scrollHeight > text.clientHeight + 2);
    }
  }

  /**
   * Fold the long guides down on a narrow screen.
   *
   * The hints are the sheet teaching itself, and on a desktop the space they
   * take is space there was. On a phone the Progression tab spent 434px of
   * 3824 on three blocks of prose that a player has read -- between them a
   * screenful, sitting above the grid they describe, every time that tab is
   * opened. Clamped to three lines with a `more` on the end they are still
   * there, still first, and cost a line and a half.
   *
   * By length rather than by measurement: asking each hint whether it would
   * overflow means clamping it, forcing layout, and reading it back, on every
   * render. 180 characters is about four lines at this size, and being a
   * little wrong about a borderline one costs nothing.
   *
   * A clamp was the first answer and was the wrong shape twice over. Three
   * lines of a paragraph is neither the paragraph nor out of the way, and it
   * only opened -- there was no folding one back, so a tab read once stayed
   * read at full height for the rest of the session. This is a disclosure
   * instead: one line saying what the help is about, and the help itself when
   * it is asked for. Which are open is element state, so it survives a render
   * and not a reload, which is the right lifetime for something you opened to
   * read once.
   *
   * At every width since 2026-10-12, not only on a phone: the helper text at
   * the foot of a panel is read once and then in the way, on any screen.
   */
  #clampHints(scope = null) {
    const wrap = this.shadowRoot.querySelector('.wrap');
    if (!wrap) return;
    // `scope` is a part redrawn alone; its hints are numbered among themselves.
    const long = [...(scope ? scope.querySelectorAll('.hint') : this.shadowRoot.querySelectorAll('.body .hint'))]
      .filter((hint) => hint.textContent.trim().length > HELP_LENGTH)
      .map((hint) => ({ hint, key: helpKey(hint), label: helpLabel(hint) }));
    // Where a heading still does not tell two helps apart -- two notes at the
    // foot of one panel, neither with a subhead of its own -- say which is
    // which, because a column of identical "Help \u2014 Skills" is a column you
    // cannot navigate or remember your place in. Counted by key, not by
    // occurrence: the same paragraph written under three sibling weapons is
    // one help shown three times, it already shares a key and opens in all
    // three at once, and numbering it would claim a difference there is not.
    const byLabel = new Map();
    for (const entry of long) {
      const keys = byLabel.get(entry.label) ?? new Map();
      if (!keys.has(entry.key)) keys.set(entry.key, keys.size + 1);
      byLabel.set(entry.label, keys);
    }
    for (const entry of long) {
      const keys = byLabel.get(entry.label);
      if (keys.size > 1) entry.label = `${entry.label} (${keys.get(entry.key)} of ${keys.size})`;
    }
    for (const { hint, key, label } of long) {
      const open = this.#openHelp.has(key);
      hint.classList.add('longhint');
      hint.classList.toggle('is-open', open);
      const button = this.ownerDocument.createElement('button');
      button.className = 'helpopen';
      button.dataset.view = '';
      button.dataset.help = key;
      button.dataset.helpLabel = label;
      button.setAttribute('aria-expanded', String(open));
      button.textContent = `${open ? '\u25be' : '\u25b8'} Help \u2014 ${label}`;
      hint.parentNode.insertBefore(button, hint);
      // A hint inside a field's caption puts the button inside the field's
      // label, ahead of the field. A label with no `for` hands its clicks to
      // the first control in it, which is now the button: a click on a
      // formula field's computed view opened the help and took the caret
      // out of the field. Named, the label goes back to its field.
      const owner = button.closest('label');
      if (owner?.control === button) {
        const field = [...owner.querySelectorAll(LABELABLE)].find((el) => el !== button && !el.matches('button.helpopen'));
        if (field) {
          if (!field.id) field.id = `cs-field-${++this.#helpFieldId}`;
          owner.htmlFor = field.id;
        }
      }
    }
  }

  /**
   * Deal the veil cards into columns, in reading order.
   *
   * The cards are rendered flat; this moves them into as many column boxes
   * as the Per row setting asks for (or as fit, for Auto), first card to the
   * first column, second to the second, and round again. A column grows only
   * when a card in it opens, which is what CSS columns gave, and the order
   * reads across the rows, which they did not: balanced by height, a slot
   * moved up the list could land under a different neighbour. Runs after a
   * render and again when the width changes, and does nothing when the
   * column count has not.
   */
  #layoutVeils() {
    const GAP = 8;
    for (const box of this.shadowRoot.querySelectorAll('.veils[data-cols]')) {
      const pinned = Number(box.dataset.cols) || 0;
      // Auto wants room for 250px cards; a pinned count still refuses to go under 230px.
      const floor = pinned ? 230 : 250;
      const width = box.clientWidth || this.clientWidth || 0;
      const fit = width ? Math.max(1, Math.floor((width + GAP) / (floor + GAP))) : (pinned || 4);
      const n = pinned ? Math.min(pinned, fit) : fit;
      const columns = [...box.querySelectorAll(':scope > .veilcol')];
      if (columns.length === n) continue;
      const cards = [...box.querySelectorAll(':scope > .veilslot, :scope > .veilcol > .veilslot')];
      const dealt = Array.from({ length: n }, () => {
        const col = this.ownerDocument.createElement('div');
        col.className = 'veilcol';
        return col;
      });
      cards.forEach((card, i) => dealt[i % n].append(card));
      box.style.setProperty('--veil-cols', String(n));
      box.replaceChildren(...dealt);
    }
  }

  /**
   * Keep the open tab in sight on a bar that scrolls sideways.
   *
   * Below 700px the bar is one scrolling row rather than five wrapped ones, so
   * that pinning it costs a strip and not half the screen -- and a row that
   * scrolls starts every render back at its left edge. Centring the open tab
   * is what stops "which tab am I on" from being a horizontal search.
   */
  #showActiveTab() {
    const bar = this.shadowRoot.querySelector('nav.tabs');
    const tab = bar?.querySelector('[role="tab"][aria-selected="true"]');
    if (!tab) return;
    // Whether the bar is a single row, which is what lets the open tab join
    // the panel below it -- see `.tabs.oneline`.
    const rows = new Set([...bar.children].map((c) => c.offsetTop)).size;
    bar.classList.toggle('oneline', rows <= 1);
    // A side rail scrolls up and down inside itself; the bar scrolls across.
    // The box is moved by hand rather than with `scrollIntoView`, which would
    // move the page too wherever the tab is off the window.
    const box = bar.closest('.railbody') || bar;
    if (box.scrollHeight > box.clientHeight + 1) {
      const t = tab.getBoundingClientRect();
      const b = box.getBoundingClientRect();
      if (t.top < b.top) box.scrollTop += t.top - b.top;
      else if (t.bottom > b.bottom) box.scrollTop += t.bottom - b.bottom;
    }
    if (bar.scrollWidth <= bar.clientWidth) return;
    const t = tab.getBoundingClientRect();
    const b = bar.getBoundingClientRect();
    if (t.left >= b.left && t.right <= b.right) return;
    bar.scrollLeft += (t.left - b.left) - (b.width - t.width) / 2;
  }

  /**
   * Rearranging by drag: the tabs on the bar, and the rows of the manager's
   * "Tab bar" list. Both carry `data-tabkey`; dropping one on another puts it
   * before that one (or after, when dropped on the right/lower half), and a
   * drop on the bar's empty end puts it last. Reordering is a preference, so
   * it goes through the model like a Hide or Show and is saved with the rest.
   *
   * A tab on the bar is its own handle -- a press that goes nowhere is still
   * a click that opens it -- and a manager row is dragged by its grip, since
   * the rest of the row is the tab's name to type in.
   */
  #bindTabDrag(root) {
    bindDrag({
      handles: root.querySelectorAll('[data-tabdrag]'),
      item: (h) => h.closest('[data-tabkey]'),
      source: (el) => el.dataset.tabkey,
      target: (el, point, from) => {
        const tab = el.closest('[data-tabkey]');
        if (tab) {
          if (tab.dataset.tabkey === from) return null;
          const at = this.#model.tabOrder().indexOf(tab.dataset.tabkey);
          if (at < 0) return null;
          // The bar runs across in the top layout and down in the side one;
          // the manager's multi-column grid runs across too.
          const parentStyle = getComputedStyle(tab.parentElement);
          const across = tab.matches('nav.tabs [data-tabkey]')
            ? parentStyle.flexDirection !== 'column'
            : parentStyle.display === 'grid';
          const after = half(tab, point, across ? 'x' : 'y');
          return { el: tab, cls: side(after), to: at + (after ? 1 : 0) };
        }
        // The bar itself: a drop past the last tab (on the ⚙ or the empty run) goes last.
        const nav = el.closest('nav.tabs');
        return nav ? { el: nav, cls: null, to: this.#model.tabOrder().length } : null;
      },
      drop: (from, t) => {
        this.#model.moveTab(from, t.to);
        this.#render();
      },
    });
  }

  #bind() {
    const root = this.shadowRoot;
    bindChains(root, this.#model, () => { this.#rollToast = null; this.#render(); });
    const rerenderActions = () => {
      this.#rollToast = null;
      this.#rerender(this.shadowRoot.activeElement);
    };
    bindSessionBoard(root, this.#model, rerenderActions, {
      view: this.#view,
      openTab: (id) => {
        this.#rollToast = null;
        const known = this.#tabEntries().find((t) => t.id === id);
        const onBar = this.#barEntries().some((t) => t.id === id) || FIXED_TABS.has(id) || id === 'systabs';
        this.#visitTab = onBar || !known ? null : { ...known };
        this.#tab = id;
        this.#render();
      },
    });
    bindActionsBuilder(root, this.#model, rerenderActions, this.#view);

    root.querySelectorAll('[data-tab]').forEach((b) => {
      b.addEventListener('click', () => {
        this.#tab = b.dataset.tab;
        this.#render();
        // The button that was clicked no longer exists -- `#render` replaced
        // the whole root -- so focus has to be put back on the one that took
        // its place, or a keyboard is dropped on the document mid-bar. The
        // arrow keys have always done this; the click path had not.
        this.shadowRoot.getElementById(`tab-${this.#tab}`)?.focus({ preventScroll: true });
        this.#showPanelTop();
      });
    });
    this.#bindTabKeys(root);
    this.#bindTabColor(root);
    this.#bindTabDrag(root);

    // The d20 buttons. One listener per button rather than one on the root,
    // because the skills table alone puts dozens of them on the page and each
    // already carries everything the handler needs.
    root.querySelectorAll('[data-roll]').forEach((b) => {
      b.addEventListener('click', () => {
        // Only the first bar separates kind from ref; what follows is the ref's
        // own business ("eidolon|attack:0", "concentration|vancian:1").
        const at = b.dataset.roll.indexOf('|');
        this.#copyRoll(b.dataset.roll.slice(0, at), b.dataset.roll.slice(at + 1),
          b.dataset.rollwhat);
      });
    });
    this.#bindRollToast(root);

    // The Technique List's picker: a select, so a change rather than a click.
    root.querySelectorAll('select[data-action="tech-select"]').forEach((sel) => {
      sel.addEventListener('change', () => { this.#model.selectTechnique(sel.value); this.#render(); });
    });
    // A campaign rules file, or another character's file, offered to the
    // Campaign rules panel: only the rules are taken, as one undo step.
    root.querySelectorAll('[data-campaignfile]').forEach((input) => {
      input.addEventListener('change', async () => {
        const file = input.files?.[0];
        input.value = '';
        if (!file) return;
        try {
          const rules = presetCampaign(JSON.parse(await file.text()));
          if (!rules) throw new Error('it holds no campaign rules');
          this.#model.markUndo(`Took the campaign rules from ${file.name}`);
          this.#model.set('campaign', rules);
          this.#shareCampaignEdit();
          this.#historyNote = `Loaded campaign rules from ${file.name}.`;
        } catch (err) {
          this.#historyNote = `Could not read ${file.name}: ${err.message}`;
        }
        this.#render();
      });
    });
    // A workbook offered to the Technique List: converted in the browser like an
    // import, but only its techniques are taken.
    root.querySelectorAll('[data-techfile]').forEach((input) => {
      input.addEventListener('change', async () => {
        const file = input.files?.[0];
        input.value = '';
        if (!file) return;
        try {
          const { convertWorkbook } = await import('./convert.js');
          const doc = await convertWorkbook(await file.arrayBuffer(), { id: 'techniques' });
          const { added, replaced, total } = this.#model.mergeTechniquesFrom(doc);
          this.#historyNote = `Techniques from ${file.name}: ${added} added, ${replaced} updated. The list has ${total}.`;
        } catch (err) {
          this.#historyNote = `Could not read ${file.name}: ${err.message}`;
        }
        this.#render();
      });
    });

    this.#bindActions(root);

    // The setup guide's Systems step: a tick picks a system, and its tabs
    // join the bar.
    root.querySelectorAll('[data-wizard-system]').forEach((input) => {
      input.addEventListener('change', () => {
        this.#model.toggleWizardSystem(input.dataset.wizardSystem);
        this.#rerender(input);
      });
    });

    // Generic field -> model path. data-kind decides the coercion.
    /*
     * An Alternate Training pick that is a sphere talent. Like a talent cell
     * on a sphere tab it writes more than itself -- a name the catalogue knows
     * fills the row's empty note -- so it goes through the model's own setter
     * and is skipped by the generic writer below.
     */
    root.querySelectorAll('[data-altpick]').forEach((input) => {
      input.addEventListener('change', () => {
        this.#model.setAltTrainingPick(input.dataset.altpick, readControl(input));
        this.#rerender(input);
      });
    });

    // Portrait framing: the header's picture follows the sliders while they
    // move. The change event below writes the frame when one is let go.
    root.querySelectorAll('input[data-frame]').forEach((input) => {
      input.addEventListener('input', () => {
        const row = input.closest('.portraitframe');
        const frame = Object.fromEntries([...row.querySelectorAll('input[data-frame]')]
          .map((el) => [el.dataset.frame, Number(el.value)]));
        const img = root.querySelector('.head .portrait img');
        if (img) img.style.cssText = portraitCss(frame);
      });
    });

    root.querySelectorAll('[data-set]').forEach((input) => {
      if (input.dataset.build || input.dataset.pick || input.dataset.altpick) return;
      input.addEventListener('change', () => {
        const path = input.dataset.set;
        const value = readControl(input);
        const play = this.#fieldPlayLabel(path, value);
        const tmplName = path.match(/^templates\.(\d+)\.name$/);
        if (tmplName) syncSimpleTemplateName(this.#model, Number(tmplName[1]), value, extensionRuntime.blocks());
        else if (play) this.#model.play(play, () => this.#model.set(path, value));
        else this.#model.set(path, value);
        if (/^campaign(\.|$)/.test(path)) { this.#campaignLinkShown = null; this.#shareCampaignEdit(); }
        const filled = this.#fillNoteFor(input);
        // A catalogue cell has something to show the moment it holds a name
        // the catalogue knows, and that showing happens at render.
        if (tmplName || AFFECTS_DERIVED.test(path) || input.hasAttribute('list') || filled) this.#rerender(input);
      });
    });

    /*
     * A sphere talent, which writes more than the cell it was typed in: a
     * name the pack catalogue knows settles the row's sphere, and its rules
     * text is what the player was about to go and look up. Both are filled
     * only when blank -- see setTalentEntry. The cell is skipped by the
     * generic writer below, so this is the one write and the one render.
     */
    root.querySelectorAll('[data-talent-fill]').forEach((input) => {
      input.addEventListener('change', () => {
        const [list, index, field] = input.dataset.item.split('|');
        const fill = JSON.parse(input.dataset.talentFill);
        // The cell it was typed in is the cell it is written to. `fill` names
        // the row's *other* columns; the talent's own comes off the binding
        // and overrides anything the fill says, because a row can hold two
        // talents -- a guile level has a free pick and a [utility] one -- and
        // a fill that forgot to say which would quietly write to the wrong
        // one. It did, once.
        this.#model.setTalentEntry(list, Number(index), input.value, { ...fill, talent: field });
        this.#rerender(input);
      });
    });

    /*
     * A class's Archetypes cell. A name typed or picked there that is an
     * archetype the active packs offer for the class is added as from
     * Extension blocks; the rest is kept as text (typeArchetypes). Skipped by
     * the generic writer below.
     */
    root.querySelectorAll('[data-archcell]').forEach((input) => {
      input.addEventListener('change', () => {
        const index = Number(input.dataset.item.split('|')[1]);
        const said = typeArchetypes(this.#model, index, input.value, extensionRuntime.blocks());
        if (said) this.#historyNote = said;
        this.#rerender(input);
      });
    });

    /*
     * A catalogue cell's suggestions, filled while it is typed into.
     *
     * The `<datalist>` is emitted empty (see `nameDatalist`) because carrying
     * every option was 91% of the Feats tab's DOM and 61 ms of every render
     * of it. Filling it here costs nothing until somebody is actually
     * choosing, and the cap means it never costs much: a `<datalist>` is a
     * suggestion box, and forty suggestions is already more than anyone reads.
     *
     * `input` rather than `change`, so the list narrows as the letters go in
     * -- and it is safe to write into the DOM here precisely because these
     * cells commit on `change`: nothing re-renders mid-word and throws the
     * options away.
     */
    root.querySelectorAll('input[list]').forEach((input) => {
      input.addEventListener('input', () => this.#fillDatalist(input));
      // Focusing an empty cell should offer something rather than nothing.
      input.addEventListener('focus', () => this.#fillDatalist(input));
    });

    // A picker drawn with only its current choice gets the rest when it is
    // reached for, for the same reason: see `#fillSelect`.
    root.querySelectorAll('select[data-fill]').forEach((select) => {
      select.addEventListener('pointerdown', () => this.#fillSelect(select));
      select.addEventListener('focus', () => this.#fillSelect(select));
    });

    // A long picker opens as a search list (ui/search-list.js) to a mouse or
    // a key. A finger gets the device's own picker, which is built for one.
    root.querySelectorAll('select[data-search]').forEach((select) => {
      select.addEventListener('pointerdown', (e) => { this.#searchTouch = e.pointerType === 'touch'; });
      select.addEventListener('mousedown', (e) => {
        if (e.button !== 0 || this.#searchTouch || select.disabled) return;
        e.preventDefault();
        // The press that shut the list under this picker does not open it again.
        if (this.#searchShutFor === select) { this.#searchShutFor = null; select.focus(); return; }
        this.#openSearchList(select);
      });
      select.addEventListener('keydown', (e) => {
        if (select.disabled || e.ctrlKey || e.metaKey || e.altKey) return;
        const typed = e.key.length === 1 && e.key !== ' ' ? e.key : '';
        if (!typed && !['ArrowDown', 'ArrowUp', 'Enter', ' ', 'F4'].includes(e.key)) return;
        e.preventDefault();
        this.#openSearchList(select, typed);
      });
    });

    // Generic list-item field -> model path.
    root.querySelectorAll('[data-item]').forEach((input) => {
      if (input.dataset.talentFill || input.hasAttribute('data-archcell')) return;
      input.addEventListener('change', () => {
        const [list, index, field] = input.dataset.item.split('|');
        const value = readControl(input);
        const play = this.#fieldPlayLabel(`${list}.${index}.${field}`, value);
        const simplePick = isSimpleClassPick(list, field);
        // A buff's tick starts or stops its duration, so it has its own switch.
        if (list === 'buffs' && field === 'on') this.#model.switchBuff(Number(index), !!value);
        else if (list === 'buffs' && ['lasts', 'duration', 'unit'].includes(field)) this.#model.setBuffDuration(Number(index), field, value);
        else if (simplePick) syncSimpleClassPick(this.#model, list, Number(index), field, value, extensionRuntime.blocks());
        else if (play) this.#model.play(play, () => this.#model.setItem(list, Number(index), field, value));
        else this.#model.setItem(list, Number(index), field, value);
        const filled = this.#fillNoteFor(input);
        /*
         * A catalogue cell re-renders on the way out of it.
         *
         * `AFFECTS_DERIVED` is about numbers moving, and a feat's name moves
         * none -- so naming one wrote the model and left the row exactly as
         * it was, with the rules text the catalogue had for it nowhere in
         * sight until something else happened to re-render the tab. The
         * catalogue face is computed at render, so the render is the thing
         * that was missing.
         */
        // So does a From lvl box: the row turns planned or reached with it,
        // and what it counts toward moves. And a grid cell that now holds a
        // formula or a web address: it is drawn as a prose field from here on
        // (rows.gridCell), which shows the value or the link.
        if (simplePick || AFFECTS_DERIVED.test(list) || input.hasAttribute('list') || field === 'level' || filled
          || input.hasAttribute('data-notefill')
          || (input.hasAttribute('data-gridcell') && prose.hasView(value))) this.#rerender(input);
      });
    });

    // An ability picker wears the colour of the ability it picked, so it has to
    // repaint the moment the choice changes. Every ability slot on the sheet
    // today sits under a path AFFECTS_DERIVED matches, and so comes back as
    // fresh markup anyway; this is what keeps one that does not -- a slot an
    // extension adds, a new top-level key -- from wearing the old colour.
    // The occupation (a campaign rule): a pack's, the player's own, or none.
    root.querySelectorAll('select[data-occupation]').forEach((sel) => {
      sel.addEventListener('change', () => {
        const block = occupationBlocks(extensionRuntime.blocks()).find((b) => b.name === sel.value);
        chooseOccupation(this.#model, block || sel.value);
        this.#render();
      });
    });
    root.querySelectorAll('select[data-ab]').forEach((sel) => {
      sel.addEventListener('change', () => {
        // The option knows best: a picker whose choices are not ability names
        // ("Alt Melee") carries the answer on each option instead.
        const picked = sel.selectedOptions?.[0];
        sel.dataset.ab = picked?.dataset.ab ?? abilityKey(sel.value);
      });
    });

    /*
     * Every pool spent at the table -- a tracker, a spell level's slots, a
     * prepared spell's uses, the power-point pool -- answers the same four
     * controls, each carrying the pool it spends (model/pools.js): − and +,
     * the number typed in, a pip, and a click along a bar. What a control
     * asks for is worked out there, once, for all of them.
     */
    const poolFor = (el, key) => poolAt(this.#model, el.dataset[key]);
    root.querySelectorAll('[data-pool-step]').forEach((b) => {
      b.addEventListener('click', () => {
        const pool = poolFor(b, 'poolStep');
        if (!pool) return;
        pool.set(poolStep(pool, Number(b.dataset.delta) || 0));
        this.#render();
      });
    });
    root.querySelectorAll('[data-pool-value]').forEach((input) => {
      input.addEventListener('change', () => {
        const pool = poolFor(input, 'poolValue');
        if (!pool) return;
        pool.set(poolTyped(pool, Number(input.value) || 0));
        this.#rerender(input);
      });
    });
    root.querySelectorAll('[data-pool-pip]').forEach((b) => {
      b.addEventListener('click', () => {
        const pool = poolFor(b, 'poolPip');
        if (!pool) return;
        pool.set(poolPip(pool, Number(b.dataset.n) || 0));
        this.#render();
      });
    });
    root.querySelectorAll('[data-pool-bar]').forEach((bar) => {
      bar.addEventListener('click', (e) => {
        const pool = poolFor(bar, 'poolBar');
        const box = bar.getBoundingClientRect();
        // A pool with points held back owns only the first `span` of its
        // bar; the rest is those points, and a click there sets nothing.
        const span = bar.dataset.poolSpan ? Number(bar.dataset.poolSpan) : 1;
        const at = (e.clientX - box.left) / box.width;
        if (!pool || !box.width || !(span > 0) || at > span) return;
        pool.set(poolBar(pool, at / span));
        this.#render();
      });
    });

    // The Cardcasting tab's two faces.
    root.querySelectorAll('[data-deck-view]').forEach((b) => {
      b.addEventListener('click', () => { this.#view.deckView = b.dataset.deckView; this.#render(); });
    });

    // The table in play: every button carries its action, the card and an
    // argument. The same three controls reach here from a pop-out window
    // (see #onCardWindowMessage), so what they do lives in #tableAction.
    root.querySelectorAll('[data-table]').forEach((b) => {
      b.addEventListener('click', () => {
        const [action, id, arg] = b.dataset.table.split('|');
        if (this.#tableAction(action, id, castPickArg(b, arg))) this.#render();
      });
    });
    // The mode chooser's points follow the mode picked, as its price.
    root.querySelectorAll('.castpick select[name="mode"]').forEach((sel) => {
      sel.addEventListener('change', () => followCastPick(sel));
    });
    // A named roll picked on a card: spends what its label says, then rolls.
    root.querySelectorAll('[data-table-roll]').forEach((sel) => {
      sel.addEventListener('change', () => {
        if (!sel.value) return;
        if (this.#tableAction('boost', sel.dataset.tableRoll, sel.value)) this.#render();
      });
    });
    root.querySelectorAll('[data-table-move]').forEach((sel) => {
      sel.addEventListener('change', () => {
        if (!sel.value) return;
        if (this.#tableAction('move', sel.dataset.tableMove, sel.value)) this.#render();
      });
    });
    // Who an ongoing card is affecting, typed beside it; blank clears it.
    root.querySelectorAll('[data-table-targets]').forEach((input) => {
      input.addEventListener('change', () => {
        if (this.#tableAction('targets', input.dataset.tableTargets, input.value)) this.#rerender(input);
      });
    });

    // A column added to one of the Stats tab's ability tables, of the bonus
    // type picked or typed in its search list. The picker goes back to its
    // prompt with the redraw.
    root.querySelectorAll('select[data-abcol-add]').forEach((sel) => {
      sel.addEventListener('change', () => {
        if (!sel.value) return;
        this.#model.addAbilityColumn(sel.dataset.abcolAdd, sel.value);
        this.#render();
      });
    });

    root.querySelectorAll('select[data-defcol-add]').forEach((sel) => {
      sel.addEventListener('change', () => {
        if (!sel.value) return;
        this.#model.addDefenceColumn(sel.dataset.defcolAdd, sel.value);
        this.#render();
      });
    });

    // The picker beside a card's Dice field, or its damage types: what it
    // picked joins the field -- as a roll, or as one more word in a list.
    root.querySelectorAll('select[data-append]').forEach((sel) => {
      sel.addEventListener('change', () => {
        if (!sel.value) return;
        const [list, index, field] = sel.dataset.append.split('|');
        const current = this.#model.list(list)[Number(index)]?.[field];
        const join = sel.dataset.join === ',' ? appendListText : appendDiceText;
        this.#model.setItem(list, Number(index), field, join(current, sel.value));
        this.#render();
      });
    });
    // A card moved or copied between the deck and the sideboard.
    root.querySelectorAll('[data-card-move]').forEach((b) => {
      b.addEventListener('click', () => {
        const [list, index, to, how] = b.dataset.cardMove.split('|');
        this.#model.moveCard(list, Number(index), to, { copy: how === 'copy' });
        this.#render();
      });
    });
    // One card's dice handed to every card with the same effect.
    root.querySelectorAll('[data-dice-share]').forEach((b) => {
      b.addEventListener('click', () => {
        const [list, index] = b.dataset.diceShare.split('|');
        this.#model.shareCardDice(list, Number(index));
        this.#render();
      });
    });

    // A deck manipulation picked from the catalogue: it lands in its own group
    // with a count of one, or bumps the count of the row that already has it
    // -- for whoever's deck view the picker is on, since a squad member takes
    // its own manipulations.
    root.querySelectorAll('select.manip-pick').forEach((sel) => {
      sel.addEventListener('change', () => {
        const entry = deckManipulation(sel.value);
        sel.value = '';
        if (!entry) return;
        const owner = sel.dataset.owner || '';
        const list = this.#model.data.cardcasting?.manipulations || [];
        const idx = list.findIndex((m) => deckManipulation(m.name) === entry && String(m.owner || '') === owner);
        if (idx >= 0) this.#model.setItem('cardcasting.manipulations', idx, 'count', (Number(list[idx].count) || 0) + 1);
        else this.#model.listAdd('cardcasting.manipulations', { group: entry.group, name: entry.name, note: '', count: 1, owner });
        this.#render();
      });
    });
    // One copy of a manipulation pick given to someone else: the row loses
    // one and the new owner's row of the same name gains it, so each copy is
    // moved on its own.
    root.querySelectorAll('select[data-manip-owner]').forEach((sel) => {
      sel.addEventListener('change', () => {
        this.#model.moveManipulationPick(Number(sel.dataset.manipOwner), sel.value);
        this.#render();
      });
    });

    const syncOpenGearAfterRemove = (list, idx) => {
      if (!this.#view.openGear || !this.#view.openGear.startsWith(`${list}|`)) return;
      const openIdx = Number(this.#view.openGear.slice(list.length + 1));
      if (openIdx === idx) this.#view.openGear = null;
      else if (openIdx > idx) this.#view.openGear = `${list}|${openIdx - 1}`;
    };

    root.querySelectorAll('[data-add]').forEach((b) => {
      b.addEventListener('click', () => {
        let template = {};
        try { template = JSON.parse(b.dataset.template || '{}'); } catch { /* default */ }
        this.#model.listAdd(b.dataset.add, template);
        const isSlottedGear = /^equipment\.(gear|cybertech|augments)$/.test(b.dataset.add);
        if (isSlottedGear) {
          const rows = this.#model.list(b.dataset.add);
          if (rows?.length) this.#view.openGear = `${b.dataset.add}|${rows.length - 1}`;
        }
        this.#render();
        if (isSlottedGear && this.#view.openGear) {
          this.shadowRoot.querySelector('.gearcard input, .gearcard textarea')?.focus();
        }
      });
    });

    // A list seeded whole rather than a row at a time: see addManyButton.
    root.querySelectorAll('[data-add-many]').forEach((b) => {
      b.addEventListener('click', () => {
        let items = [];
        try { items = JSON.parse(b.dataset.template || '[]'); } catch { /* default */ }
        for (const item of items) this.#model.listAdd(b.dataset.addMany, item);
        this.#render();
      });
    });

    // A condition taken off the list altogether -- keyed by name, since the
    // list is a map and not a row array.
    root.querySelectorAll('[data-remove-condition]').forEach((b) => {
      b.addEventListener('click', (e) => {
        e.preventDefault();
        const conds = this.#model.data.conditions || {};
        this.#model.markUndo(`Removed ${b.dataset.removeCondition}`);
        delete conds[b.dataset.removeCondition];
        this.#model.recompute();
        this.#render();
      });
    });

    root.querySelectorAll('[data-remove]').forEach((b) => {
      b.addEventListener('click', () => {
        const [list, index] = b.dataset.remove.split('|');
        const idx = Number(index);
        if (isSimpleClassList(list)) removeSimpleClassRow(this.#model, list, idx);
        else this.#model.listRemove(list, idx);
        syncOpenGearAfterRemove(list, idx);
        this.#render();
      });
    });

    // The two-click ×: the first click arms it, the second removes. Arming a
    // different one disarms the first, and any change to the character drops
    // the armed state (see the model subscription), so it can never point at
    // a row that slid into the place it names.
    root.querySelectorAll('[data-remove-armed]').forEach((b) => {
      b.addEventListener('click', () => {
        const key = b.dataset.removeArmed;
        if (this.#view.armedRemove === key) {
          const [list, index] = key.split('|');
          const idx = Number(index);
          this.#view.armedRemove = null;
          if (isSimpleClassList(list)) removeSimpleClassRow(this.#model, list, idx);
          else this.#model.listRemove(list, idx);
          syncOpenGearAfterRemove(list, idx);
        } else {
          this.#view.armedRemove = key;
        }
        this.#render();
      });
    });

    root.querySelectorAll('[data-move]').forEach((b) => {
      b.addEventListener('click', () => {
        const [list, index, delta] = b.dataset.move.split('|');
        this.#model.listMove(list, Number(index), Number(delta));
        this.#render();
      });
    });

    // A merged cell is not drawn, so this is the way back to it: the table
    // shows every cell it stores, merge markers included.
    root.querySelectorAll('[data-cells]').forEach((b) => {
      b.addEventListener('click', () => {
        const key = b.dataset.cells;
        if (this.#view.showCells.has(key)) this.#view.showCells.delete(key);
        else this.#view.showCells.add(key);
        this.#render();
      });
    });

    // A table follows its feature, so moving one is a matter of naming the
    // feature it should be under.
    root.querySelectorAll('[data-tmove]').forEach((select) => {
      select.addEventListener('change', () => {
        if (!select.value) return;
        const cut = select.dataset.tmove.lastIndexOf('|');
        this.#model.moveTemplateTable(select.dataset.tmove.slice(0, cut),
          Number(select.dataset.tmove.slice(cut + 1)), select.value);
        this.#render();
      });
    });

    // ↑/↓ on a template sub-ability, which spills into the next ability at
    // either end rather than stopping there.
    root.querySelectorAll('[data-tnudge]').forEach((b) => {
      b.addEventListener('click', () => {
        const [ti, gi, ci, delta] = templateAddress(b.dataset.tnudge);
        this.#model.nudgeTemplateChild(ti, gi, ci, delta);
        this.#render();
      });
    });

    root.querySelectorAll('[data-postbox]').forEach((d) => {
      d.addEventListener('toggle', () => this.#view.openPosts.set(d.dataset.postbox, d.open));
    });

    this.#bindReadOnlyBoxes(root);
    this.#bindTableWraps(root);
    bindTonguesBox(root, this.#model);

    // Generated Discord posts, and the folded language list: hand the text to
    // the clipboard, or select it when the browser refuses (a page served over
    // plain http). The box is not always inside a <details> -- the languages
    // are already in the open -- so opening one is only if there is one.
    root.querySelectorAll('[data-copy]').forEach((b) => {
      b.addEventListener('click', async (e) => {
        e.preventDefault();   // the button lives in a <summary>
        const box = root.querySelector(`[data-post="${CSS.escape(b.dataset.copy)}"]`);
        if (!box) return;
        const done = (label) => {
          b.textContent = label;
          setTimeout(() => { if (b.isConnected) b.textContent = 'Copy'; }, 1500);
        };
        try {
          await navigator.clipboard.writeText(box.value);
          done('Copied');
        } catch {
          const holder = b.closest('details');
          if (holder) holder.open = true;
          box.focus();
          box.select();
          done('Press Ctrl+C');
        }
      });
    });

    root.querySelectorAll('[data-prog]').forEach((select) => {
      select.addEventListener('change', () => {
        const [lvl, track] = select.dataset.prog.split('|');
        this.#model.setProgressionClass(Number(lvl), Number(track), select.value || null);
        this.#rerender(select);
      });
    });

    // "Fill column…": one class down every level of a track. The picker is an
    // action rather than a value, so it goes back to its prompt afterwards --
    // which the re-render does for it.
    // Aligned classes (Progression tab): the block's classes, its gain rows,
    // the class each gain goes to, and starting a block on a class.
    root.querySelectorAll('[data-aligned]').forEach((select) => {
      select.addEventListener('change', () => {
        const { i, n } = JSON.parse(select.dataset.aligned);
        const names = [...(this.#model.data.classes?.[i]?.aligned?.classes || [])];
        names[n] = select.value;
        const kept = names.map((x) => String(x ?? '').trim()).filter(Boolean);
        this.#model.setAligned(i, { classes: kept.length ? kept : [''] });
        this.#rerender(select);
      });
    });
    root.querySelectorAll('[data-alignedgain]').forEach((input) => {
      input.addEventListener('change', () => {
        const { i, g, k } = JSON.parse(input.dataset.alignedgain);
        this.#model.setAlignedGain(i, g, { [k]: k === 'lowest' ? !!input.value : input.value });
        this.#rerender(input);
      });
    });
    root.querySelectorAll('[data-alignedpick]').forEach((select) => {
      select.addEventListener('change', () => {
        const { i, kind, p, n } = JSON.parse(select.dataset.alignedpick);
        this.#model.setAlignedPick(i, kind, p, n, select.value);
        this.#rerender(select);
      });
    });
    root.querySelectorAll('[data-alignedadd]').forEach((select) => {
      select.addEventListener('change', () => {
        if (select.value === '') return;
        this.#model.addAligned(Number(select.value));
        this.#render();
      });
    });

    root.querySelectorAll('[data-filltrack]').forEach((select) => {
      select.addEventListener('change', () => {
        if (!select.value) return;
        this.#model.fillProgressionTrack(Number(select.dataset.filltrack), select.value);
        this.#render();
      });
    });

    // Feature cells: multi-line, auto-growing. When a rendered view is showing
    // (formulas collapsed to values) the view is the in-flow element and sizes
    // itself; the textarea only needs sizing while editing.
    // Where the browser sizes a box to its text itself (field-sizing, in
    // the stylesheet), the script leaves the height alone: an inline height
    // would override that, and each sizing here costs a layout.
    const nativeGrow = typeof CSS !== 'undefined' && typeof CSS.supports === 'function' && CSS.supports('field-sizing', 'content');
    const grow = (t) => {
      if (nativeGrow) return;
      const wrap = t.closest('.prose');
      const showingView = wrap?.querySelector('.prose-view') && !wrap.classList.contains('editing');
      if (showingView) return;
      t.style.height = 'auto';
      t.style.height = `${Math.max(26, t.scrollHeight)}px`;
    };
    /*
     * The first sizing of every box is done together. A grow writes a
     * height and then reads scrollHeight, and a read after a write lays the
     * whole sheet out again: the fifty-nine boxes of a deck cost ~700 ms of
     * layout a render that way. All the writes first, then all the reads,
     * is one layout.
     */
    const pendingGrow = [];
    const growMany = (boxes) => {
      if (nativeGrow) return;
      const live = boxes.filter((t) => {
        const wrap = t.closest('.prose');
        if (wrap?.querySelector('.prose-view') && !wrap.classList.contains('editing')) return false;
        // A box inside a face the browser is not rendering (content-visibility)
        // would be laid out on its own just to be measured: it is sized when
        // its face scrolls in instead (see the listener below).
        return typeof t.checkVisibility !== 'function' || t.checkVisibility({ contentVisibilityAuto: true });
      });
      for (const t of live) t.style.height = 'auto';
      const heights = live.map((t) => Math.max(26, t.scrollHeight));
      live.forEach((t, i) => { t.style.height = `${heights[i]}px`; });
    };
    root.querySelectorAll('.cfeat').forEach((t) => {
      const isBox = t.tagName === 'TEXTAREA';
      if (isBox) { pendingGrow.push(t); t.addEventListener('input', () => grow(t)); }
      t.addEventListener('change', () => {
        const { c, l, k, g } = JSON.parse(t.dataset.cfeat);
        this.#model.setClassFeature(c, Number(l), k, t.value, g ?? null);
        // Re-render so any {…} tokens (here and elsewhere) pick up the change.
        this.#rerender(t);
      });
    });

    // Prose fields with inline formulas or web addresses: show computed values
    // and links until focused, raw source while editing. Any prose edit may
    // define or change a name used elsewhere, or add or drop a link, so it
    // re-renders on change.
    root.querySelectorAll('.prose').forEach((wrap) => {
      const ta = wrap.querySelector('textarea');
      const view = wrap.querySelector('.prose-view');
      if (!ta) return;
      if (wrap.classList.contains('grow') && !ta.classList.contains('cfeat')) {
        pendingGrow.push(ta);
        ta.addEventListener('input', () => grow(ta));
      }
      if (view) {
        // Opening the source must not resize the field: a box with no height
        // of the player's own takes the height its read view has.
        const holdSize = () => {
          if (wrap.classList.contains('editing') || wrap.classList.contains('grow')) return;
          if (this.#boxHeights.has(controlKey(ta)) || !view.offsetHeight) return;
          ta.style.height = `${view.offsetHeight}px`;
        };
        view.addEventListener('mousedown', (e) => {
          // A press on a link is the browser's: its click opens the link, and
          // the field stays as it is. Anywhere else on the view edits.
          if (e.target.closest?.('a[href]')) return;
          e.preventDefault();
          holdSize();
          wrap.classList.add('editing');
          grow(ta);
          ta.focus();
          try { ta.setSelectionRange(ta.value.length, ta.value.length); } catch { /* ignore */ }
        });
        ta.addEventListener('focus', () => { holdSize(); wrap.classList.add('editing'); grow(ta); });
        ta.addEventListener('blur', () => { wrap.classList.remove('editing'); grow(ta); });
      }
      if (!ta.classList.contains('cfeat')) {
        ta.addEventListener('change', () => {
          if (prose.hasView(ta.value) || wrap.classList.contains('has-view')) this.#rerender(ta);
        });
      }
    });
    growMany(pendingGrow);
    this.#restoreBoxHeights(root);
    // Without the browser's own sizing, a face that scrolls into view sizes its boxes then.
    if (!nativeGrow) {
      root.querySelectorAll('.cardgrid .mcard').forEach((card) => {
        card.addEventListener('contentvisibilityautostatechange', (e) => {
          if (!e.skipped) growMany([...card.querySelectorAll('.prose.grow textarea, textarea.cfeat')]);
        });
      });
    }

    // Formula fields: the resolved value sits in the cell, the source appears
    // in place on click or tab. The change listener is the generic
    // data-item/data-set one, already bound above.
    root.querySelectorAll('.xf').forEach((wrap) => {
      const input = wrap.querySelector('input.xf-src');
      const view = wrap.querySelector('.xf-view');
      if (!input || !view) return;
      view.addEventListener('mousedown', (e) => {
        e.preventDefault();
        wrap.classList.add('editing');
        input.focus();
        try { input.setSelectionRange(input.value.length, input.value.length); } catch { /* ignore */ }
      });
      input.addEventListener('focus', () => wrap.classList.add('editing'));
      input.addEventListener('blur', () => wrap.classList.remove('editing'));
    });

    // Draggable column widths on the feature-group tables.
    root.querySelectorAll('.col-resizer').forEach((handle) => {
      handle.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        const th = handle.closest('th');
        const table = handle.closest('table');
        const colEl = table.querySelectorAll('colgroup col')[th.cellIndex];
        if (!colEl) return;
        const startX = e.clientX;
        const startW = colEl.getBoundingClientRect().width;
        handle.setPointerCapture(e.pointerId);
        handle.classList.add('dragging');

        const onMove = (ev) => {
          const w = Math.max(90, Math.round(startW + ev.clientX - startX));
          colEl.style.width = `${w}px`;
          const cols = [...table.querySelectorAll('colgroup col')];
          table.style.width = `${cols.reduce((t, c) => t + parseFloat(c.style.width || 0), 0)}px`;
          // Re-fit the wrapped text as the column moves.
          const idx = th.cellIndex;
          table.querySelectorAll('tbody tr').forEach((row) => {
            const cell = row.cells[idx]?.querySelector('textarea.cfeat');
            if (cell) grow(cell);
          });
        };
        const onUp = () => {
          handle.classList.remove('dragging');
          handle.removeEventListener('pointermove', onMove);
          const w = parseFloat(colEl.style.width);
          this.#model.setColumnWidth(handle.dataset.resizeTable, handle.dataset.resizeCol, w);
        };
        handle.addEventListener('pointermove', onMove);
        handle.addEventListener('pointerup', onUp, { once: true });
        handle.addEventListener('pointercancel', onUp, { once: true });
      });
    });

    // A "counts as" tick: which kinds of talent a class's pool reaches. It may
    // add or drop the class's block on another side, and it moves the class
    // into or out of the blended group, so the whole tab is redrawn rather
    // than the one control.
    root.querySelectorAll('[data-reach]').forEach((box) => {
      box.addEventListener('change', () => {
        const [home, index, system] = box.dataset.reach.split('|');
        this.#model.setPoolReach(home, Number(index), system, box.checked);
        this.#render();
      });
    });

    // Drawing a weapon moves every sphere number on the tab, so the tab is
    // redrawn rather than the radio.
    root.querySelectorAll('[data-custactive]').forEach((radio) => {
      radio.addEventListener('change', () => {
        const [block, set] = radio.dataset.custactive.split('|');
        this.#model.setCustomizationActive(Number(block), Number(set));
        this.#rerender(radio);
      });
    });
    // Widening or narrowing what a track may learn changes every sphere
    // dropdown under it, so the tab is redrawn.
    root.querySelectorAll('[data-custspheres]').forEach((select) => {
      select.addEventListener('change', () => {
        this.#model.setCustomizationRule(Number(select.dataset.custspheres), 'spheres', select.value);
        this.#rerender(select);
      });
    });
    // A counting rule opens and shuts rows under the panel it is typed in.
    root.querySelectorAll('[data-custrule]').forEach((input) => {
      input.addEventListener('change', () => {
        const [block, key, field] = input.dataset.custrule.split('|');
        this.#model.setCustomizationRule(Number(block), key, field, input.value);
        this.#rerender(input);
      });
    });
    root.querySelectorAll('[data-remove-customization]').forEach((button) => {
      button.addEventListener('click', () => {
        removeSimpleClassRow(this.#model, 'training.combat.customizations', Number(button.dataset.removeCustomization));
        this.#render();
      });
    });

    this.#bindTemplateDrag(root);
    this.#bindNoteDrag(root);
    this.#bindFeatureOrderDrag(root);
    this.#bindFeatDrag(root);
    this.#bindRowDrag(root);
    this.#bindTrackerDrag(root);

    root.querySelectorAll('[data-cfcol]').forEach((input) => {
      input.addEventListener('change', () => {
        const sep = input.dataset.cfcol.lastIndexOf('|');
        const cls = input.dataset.cfcol.slice(0, sep);
        const idx = Number(input.dataset.cfcol.slice(sep + 1));
        this.#model.renameClassFeatureColumn(cls, idx, input.value.trim());
        this.#rerender(input);
      });
    });

    // The block shelf's search: typed into, so it filters as you go.
    root.querySelectorAll('[data-ext-search]').forEach((input) => {
      input.addEventListener('input', () => {
        this.#view.extSearch = input.value;
        this.#refreshShelf(input);
      });
    });

    // A class's own feature text, under its ladder.
    root.querySelectorAll('[data-cfnote]').forEach((el) => {
      el.addEventListener('change', () => {
        const { c, i, k } = JSON.parse(el.dataset.cfnote);
        this.#model.setClassFeatureNote(c, Number(i), { [k]: el.value });
        this.#rerender(el);
      });
    });

    root.querySelectorAll('[data-cfmenu]').forEach((select) => {
      select.addEventListener('change', () => {
        const sep = select.dataset.cfmenu.lastIndexOf('|');
        const cls = select.dataset.cfmenu.slice(0, sep);
        const idx = Number(select.dataset.cfmenu.slice(sep + 1));
        this.#model.setClassFeatureColumnOptions(cls, idx, select.value);
        this.#render();
      });
    });

    // A column's rule groups: name, levels, colour and menu. Each re-renders,
    // because a rule decides which cells in the whole column are live.
    for (const [attr, field] of [['cfgname', 'name'], ['cfgrule', 'rule'], ['cfgcolor', 'color'], ['cfgmenu', 'optionsFrom']]) {
      root.querySelectorAll(`[data-${attr}]`).forEach((input) => {
        input.addEventListener('change', () => {
          const parts = input.dataset[attr].split('|');
          const gi = Number(parts.pop());
          const idx = Number(parts.pop());
          this.#model.setClassFeatureRuleGroup(parts.join('|'), idx, gi, { [field]: input.value });
          this.#rerender(input);
        });
      });
    }

    root.querySelectorAll('[data-systab-name]').forEach((input) => {
      input.addEventListener('change', () => {
        this.#model.renameSystemTab(Number(input.dataset.systabName), input.value);
        this.#rerender(input);
      });
    });

    this.#bindEscape(root);

    // `/` opens the search, the way it does everywhere else -- but only when
    // it is not a character being typed into a field. It rides on `.wrap`,
    // which every render replaces, so it cannot pile up.
    root.querySelector('.wrap')?.addEventListener('keydown', (e) => {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
      if (isTypingIn(e.composedPath?.()[0] ?? e.target)) return;
      e.preventDefault();
      this.#openPalette();
    });

    /*
     * A focused number input takes the wheel as an increment.
     *
     * That is the browser's own behaviour and it is fine on a short form. Here
     * the Magic Spheres tab carries 213 number fields and runs past three
     * screens, so "click a cell, keep scrolling" -- which is how you read a
     * tab -- silently edits the cell you just clicked, and the sheet has no
     * undo to notice it with.
     *
     * Blurring drops the increment without touching the scroll: the value
     * change is the *default action* of the wheel event, and an input with no
     * focus has none. Nothing is preventDefault-ed, so the page moves exactly
     * as far as it was going to, and a value genuinely typed is committed by
     * the blur rather than lost by it.
     *
     * On `.wrap`, like the handler above and for the same reason: every render
     * replaces it, so these cannot pile up.
     */
    /*
     * A help disclosure, opened and shut. Toggled in place rather than through
     * a render: it moves one class and one line of text, and a redraw of the
     * whole tab to read a paragraph would lose the scroll position that put
     * the paragraph in front of you.
     */
    // Folding a stacked row, in place for the same reason as the help above.
    root.querySelector('.wrap')?.addEventListener('click', (e) => {
      const button = (e.composedPath?.()[0] ?? e.target)?.closest?.('[data-rowfold]');
      if (!button) return;
      const key = button.dataset.rowfold;
      // The set holds departures from the table's own default, so the click
      // flips membership and the visible state is read back off both.
      const flipped = !this.#foldFlips.has(key);
      if (flipped) this.#foldFlips.add(key);
      else this.#foldFlips.delete(key);
      const startsShut = button.closest('table')?.dataset.fold === 'shut';
      const shut = startsShut !== flipped;
      button.closest('tr')?.classList.toggle('shut', shut);
      button.setAttribute('aria-expanded', String(!shut));
      button.setAttribute('aria-label', shut ? 'Show the rest of this row' : 'Fold this row to its name');
      button.textContent = shut ? '\u25b8' : '\u25be';
    });

    root.querySelector('.wrap')?.addEventListener('click', (e) => {
      const button = (e.composedPath?.()[0] ?? e.target)?.closest?.('[data-help]');
      if (!button) return;
      const key = button.dataset.help;
      const open = !this.#openHelp.has(key);
      if (open) this.#openHelp.add(key);
      else this.#openHelp.delete(key);
      button.nextElementSibling?.classList.toggle('is-open', open);
      button.setAttribute('aria-expanded', String(open));
      button.textContent = `${open ? '\u25be' : '\u25b8'} Help \u2014 ${button.dataset.helpLabel}`;
    });

    root.querySelector('.wrap')?.addEventListener('wheel', (e) => {
      const el = e.composedPath?.()[0] ?? e.target;
      // `shadowRoot.activeElement` rather than `:focus`, which needs the window
      // itself to be focused and so would answer no to a question that is only
      // about which field the wheel is about to land on.
      if (el === root.activeElement && el?.matches?.('input[type="number"]')) el.blur();
    });

    /*
     * A mouse wheel moves the tab bar while the bar is one row that scrolls
     * sideways (phone width, see `.tabs` in sheet.css). A wheel only turns up
     * and down, the bar hides its scrollbar, and the browser gives an up-down
     * turn to the page, so with a mouse the tabs past the edge could only be
     * reached by clicking a tab and using the arrow keys.
     *
     * A sideways gesture (a trackpad, a tilting wheel) already moves the bar
     * and is left alone, and so is a turn the bar cannot follow because it is
     * at that end already: that one scrolls the page, as it did before. The
     * bar is asked whether it scrolls at all rather than how wide the window
     * is, so the column of the side rail, which clips rather than scrolls,
     * never takes the wheel. On the bar itself, which every render replaces.
     */
    root.querySelector('nav.tabs')?.addEventListener('wheel', (e) => {
      const bar = e.currentTarget;
      if (e.ctrlKey || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
      const room = bar.scrollWidth - bar.clientWidth;
      if (room < 1 || !/auto|scroll/.test(getComputedStyle(bar).overflowX)) return;
      // Lines and pages, which some browsers count a wheel's turn in, as pixels.
      const step = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? bar.clientWidth : 1);
      const to = Math.max(0, Math.min(room, bar.scrollLeft + step));
      if (Math.abs(to - bar.scrollLeft) < 1) return;
      e.preventDefault();
      bar.scrollLeft = to;
    }, { passive: false });

    this.#bindFolds(root);

    // A two-ladder table's headings: the one pressed gets the room, pressed
    // again it gives it back. Kept with the character, like a fold. The key
    // is everything before the last "|", since a class name may hold one.
    root.querySelectorAll('[data-ladderfocus]').forEach((b) => {
      b.addEventListener('click', () => {
        const raw = b.dataset.ladderfocus;
        const cut = raw.lastIndexOf('|');
        const key = raw.slice(0, cut);
        const which = raw.slice(cut + 1);
        const prefs = this.#model.data.uiPrefs;
        if (!prefs.ladderFocus || typeof prefs.ladderFocus !== 'object') prefs.ladderFocus = {};
        if (prefs.ladderFocus[key] === which) delete prefs.ladderFocus[key];
        else prefs.ladderFocus[key] = which;
        this.#persist();
        this.#render();
      });
    });

    /*
     * Opening a gear item out into its card. One at a time -- the card is
     * most of a screen and two of them open at once would put the second
     * one somewhere nobody is looking -- so clicking a second closes the
     * first, and the card's own caret carries an empty key to close it.
     */
    root.querySelectorAll('[data-gearopen]').forEach((b) => {
      b.addEventListener('click', () => {
        const key = b.dataset.gearopen;
        this.#view.openGear = !key || this.#view.openGear === key ? null : key;
        this.#render();
        if (this.#view.openGear) {
          this.shadowRoot.querySelector('.gearcard input, .gearcard textarea')?.focus();
        }
      });
    });

    /*
     * Readying a maneuver adds or removes its name on the discipline. The row
     * itself belongs to the shared catalogue, so only the name is stored.
     *
     * The name is everything past the first "|", not the second field of a
     * split: it is whatever a player typed, and a homebrew maneuver with a
     * pipe in its name must tick the same row the card opens.
     */
    const maneuverRef = (key) => [key.slice(0, key.indexOf('|')), key.slice(key.indexOf('|') + 1)];
    root.querySelectorAll('[data-ready]').forEach((box) => {
      box.addEventListener('change', () => {
        const [path, name] = maneuverRef(box.dataset.ready);
        this.#model.toggleManeuver(path, name, box.checked);
        this.#rerender(box);
      });
    });
    root.querySelectorAll('[data-mready]').forEach((box) => {
      box.addEventListener('change', () => {
        const [path, name] = maneuverRef(box.dataset.mready);
        this.#model.readyManeuver(path, name, box.checked);
        this.#rerender(box);
      });
    });

    /*
     * Opening a maneuver. The name reads it, the ✎ writes it, and both are
     * their own buttons -- the row used to be one big <label>, so a click
     * anywhere on it readied the maneuver and the ✎ was the only thing you
     * could safely hit. Now the tick box is the only thing that ticks.
     *
     * One maneuver is open at a time, and which one is not saved with the
     * character: it is a way of reading the tab, not something about the
     * character.
     */
    const showManeuver = (key, edit) => {
      // Asking for the face that is already up shuts it; asking for the other
      // one turns the card over instead of closing it.
      const showing = this.#view.openManeuver === key && this.#view.maneuverEdit === edit;
      this.#view.openManeuver = showing ? null : key;
      this.#view.maneuverEdit = showing ? false : edit;
      this.#render();
    };
    root.querySelectorAll('[data-mopen]').forEach((b) => {
      b.addEventListener('click', (ev) => {
        ev.preventDefault();
        showManeuver(b.dataset.mopen, false);
      });
    });
    root.querySelectorAll('[data-medit]').forEach((b) => {
      b.addEventListener('click', (ev) => {
        ev.preventDefault();
        showManeuver(b.dataset.medit, true);
      });
    });
    // The pen on a veil card turns it over to what the player wrote. Pressing
    // it again turns it back, which is how you read the pack's text after
    // writing your own -- your text is still there, under the pen.
    root.querySelectorAll('[data-vedit]').forEach((b) => {
      b.addEventListener('click', (ev) => {
        ev.preventDefault();
        this.#view.veilEdit = this.#view.veilEdit === b.dataset.vedit ? null : b.dataset.vedit;
        this.#render();
      });
    });
    /*
     * Opening a block's rules text out to read it.
     *
     * A pack's text is as long as its publisher wrote it, and the two places
     * the sheet shows one failed in opposite directions: a veil's was penned
     * into 11em with a scrollbar inside it -- 1.1% of a 34,000-character veil
     * visible at once, which is a peephole rather than a panel -- and a
     * maneuver's had no ceiling at all, so one long one ran the card off the
     * screen. Both are the same box now, and this is the way out of it.
     */
    root.querySelectorAll('[data-textopen]').forEach((b) => {
      b.addEventListener('click', (ev) => {
        ev.preventDefault();
        const key = b.dataset.textopen;
        if (this.#view.openText.has(key)) this.#view.openText.delete(key);
        else this.#view.openText.add(key);
        this.#render();
      });
    });

    root.querySelectorAll('[data-mclose]').forEach((b) => {
      b.addEventListener('click', (ev) => {
        ev.preventDefault();
        this.#view.openManeuver = null;
        this.#view.maneuverEdit = false;
        this.#render();
      });
    });

    // One cell of a maneuver's entry. Which cell rides beside the key rather
    // than on the end of it, for the same reason the name is read whole.
    root.querySelectorAll('[data-mfield]').forEach((input) => {
      input.addEventListener('change', () => {
        const [path, name] = maneuverRef(input.dataset.mfield);
        this.#model.setManeuverField(path, name, input.dataset.mf, input.value);
        this.#rerender(input);
      });
    });

    // Right-click a maneuver for its rules text. Left-click opens what the
    // player wrote, so the wiki gets the button that was otherwise unused;
    // the native menu is given up only on these names.
    root.querySelectorAll('.mname[data-wiki]').forEach((name) => {
      name.addEventListener('contextmenu', (ev) => {
        ev.preventDefault();
        window.open(name.dataset.wiki, '_blank', 'noopener,noreferrer');
      });
    });

    root.querySelectorAll('[data-action="add-discipline"]').forEach((sel) => {
      sel.addEventListener('change', () => {
        const name = sel.value;
        if (!name) return;
        this.#model.listAdd('maneuvers.disciplines', { name, known: [], custom: [] });
        this.#render();
      });
    });

    root.querySelectorAll('select[data-action="add-template-block"]').forEach((sel) => {
      sel.addEventListener('change', () => {
        const raw = sel.value;
        if (!raw) return;
        const cut = raw.lastIndexOf('|');
        const extId = cut >= 0 ? raw.slice(0, cut) : '';
        const index = cut >= 0 ? Number(raw.slice(cut + 1)) : -1;
        const block = extensionRuntime.blocks().find((b) => b.extId === extId && b.index === index);
        sel.value = '';
        if (!block) return;
        try {
          this.#historyNote = applyBlock(this.#model, block);
        } catch (err) {
          this.#historyNote = `Could not add ${block.name || 'that template'}: ${err.message}`;
        }
        this.#render();
      });
    });

    root.querySelectorAll('[data-hp]').forEach((b) => {
      b.addEventListener('click', () => {
        const box = root.querySelector('[data-hp-amount]');
        const amount = Number(box?.value) || 0;
        const action = b.dataset.hp;
        if (action === 'damage') this.#model.damage(amount);
        else if (action === 'nonlethal') this.#model.damage(amount, { nonlethal: true });
        else if (action === 'heal') this.#model.heal(amount);
        this.#render();
      });
    });

    root.querySelectorAll('[data-build]').forEach((input) => {
      input.addEventListener('change', () => {
        const [ability, key] = input.dataset.build.split('|');
        this.#model.setBuild(ability, key, readControl(input));
        this.#rerender(input);
      });
    });

    // A sphere table's bonus cell: the table lists every sphere and the
    // document stores a row only where something was typed, so the cell is
    // addressed by side, sphere and column rather than by a row index.
    root.querySelectorAll('[data-sphere-bonus]').forEach((input) => {
      input.addEventListener('change', () => {
        const [side, sphere, field] = input.dataset.sphereBonus.split('|');
        this.#model.setSphereBonus(side, sphere, field, readControl(input));
        this.#rerender(input);
      });
    });

    root.querySelectorAll('[data-offset]').forEach((input) => {
      input.addEventListener('change', () => {
        // A number, or a formula the model keeps as text -- readControl
        // tells the two apart the way it does for every other expr field.
        this.#model.setOffset(input.dataset.offset, readControl(input));
        this.#rerender(input);
      });
    });

    root.querySelectorAll('[data-veilcols]').forEach((b) => {
      b.addEventListener('click', () => {
        this.#model.data.uiPrefs.veilColumns = Number(b.dataset.veilcols) || 0;
        this.#model.recompute();
        this.#render();
      });
    });

    root.querySelectorAll('[data-buildcol]').forEach((b) => {
      b.addEventListener('click', () => {
        const prefs = this.#model.data.uiPrefs;
        const cols = prefs.buildColumns || (prefs.buildColumns = {});
        cols[b.dataset.buildcol] = b.getAttribute('aria-pressed') !== 'true';
        this.#model.recompute();
        this.#render();
      });
    });

    root.querySelectorAll('[data-pick]').forEach((select) => {
      select.addEventListener('change', () => {
        const [kind, level, slot] = select.dataset.pick.split('|');
        if (kind === 'mythicStat') {
          this.#model.setMythicPick(Number(level), select.value || null);
        } else {
          const slotKey = kind === 'array' ? Number(slot) : slot;
          this.#model.setPick(kind, Number(level), slotKey, select.value || null);
        }
        this.#rerender(select);
      });
    });

    this.#bindFormulas(root);

    // Add-tracker form: draft fields, with the formula preview refreshed in
    // place so the field keeps focus and caret.
    root.querySelectorAll('[data-draft]').forEach((input) => {
      const key = input.dataset.draft;
      input.addEventListener(input.tagName === 'SELECT' ? 'change' : 'input', () => {
        this.#view.draft[key] = input.value;
        if (key === 'formula' || key === 'minFormula') {
          this.#refreshPreview(root, 'add', this.#view.draft.formula, this.#view.draft.minFormula);
        }
        // The full-attack d20 is built for the picked weapon, and a package
        // swap's check for the packages picked, so the pick has to rebuild it.
        if (key === 'fullAttackWeapon' || key.startsWith('pkgGive:') || key.startsWith('pkgTake:')) this.#render();
      });
      // Enter adds an XP award, as its Add button does.
      if (key === 'xpAward') {
        input.addEventListener('keydown', (e) => {
          if (e.key !== 'Enter') return;
          e.preventDefault();
          this.#action('xp-award');
        });
      }
      // Enter adds the play log's note, as its Add button does.
      if (key === 'logNote') {
        input.addEventListener('keydown', (e) => {
          if (e.key !== 'Enter') return;
          e.preventDefault();
          input.closest('.playlog')?.querySelector('[data-action="log-note"]')?.click();
        });
      }
    });

    // The play log's search: lines filtered in place as the query is typed,
    // over every line kept rather than the latest few, so the caret stays put.
    root.querySelectorAll('[data-logsearch]').forEach((input) => {
      const filter = () => {
        this.#view.logQuery = input.value;
        const panel = input.closest('.playlog');
        const words = input.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
        const lines = [...panel.querySelectorAll('li[data-logline]')];
        let hits = 0;
        for (const li of lines) {
          const show = words.length
            ? words.every((w) => li.textContent.toLowerCase().includes(w))
            : !li.hasAttribute('data-logmore');
          li.hidden = !show;
          if (show && words.length) hits += 1;
        }
        // A day's heading shows while any line under it does.
        for (const head of panel.querySelectorAll('li.logday')) {
          let next = head.nextElementSibling;
          let any = false;
          while (next && !next.classList.contains('logday')) { if (!next.hidden) any = true; next = next.nextElementSibling; }
          head.hidden = !any;
        }
        const count = panel.querySelector('.logcount');
        if (count) {
          count.hidden = !words.length;
          count.textContent = `${hits} of ${lines.length} line${lines.length === 1 ? '' : 's'} match.`;
        }
      };
      input.addEventListener('input', filter);
      if (input.value) filter();
    });

    // The word that arms Reset. Toggled in place -- a re-render per keystroke
    // would drop focus mid-word.
    root.querySelectorAll('[data-reset-word]').forEach((input) => {
      input.addEventListener('input', () => {
        const armed = input.value.trim().toUpperCase() === 'RESET';
        const btn = root.querySelector('[data-action="reset-confirm"]');
        if (btn) btn.disabled = !armed;
      });
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && input.value.trim().toUpperCase() === 'RESET') {
          root.querySelector('[data-action="reset-confirm"]')?.click();
        }
      });
    });

    // In-place tracker editor: same idea, its own draft and preview.
    root.querySelectorAll('[data-tedit]').forEach((input) => {
      const key = input.dataset.tedit;
      input.addEventListener('input', () => {
        this.#view.editDraft[key] = input.value;
        if (key === 'maxFormula' || key === 'minFormula') {
          this.#refreshPreview(root, 'edit', this.#view.editDraft.maxFormula, this.#view.editDraft.minFormula);
        }
      });
      input.addEventListener('keydown', (e) => {
        // The note is prose over several lines, so Enter belongs to the text.
        if (e.key === 'Enter' && key !== 'note') {
          e.preventDefault();
          this.#action('save-tracker', root.querySelector('[data-action="save-tracker"]'));
        }
        if (e.key === 'Escape') { e.preventDefault(); this.#action('cancel-tracker'); }
      });
    });

    // The built-in meters share the tracker's style editor, so opening one
    // loads the same draft the tracker editor works on.
    root.querySelectorAll('[data-meter-edit]').forEach((b) => {
      b.addEventListener('click', () => {
        const key = b.dataset.meterEdit;
        if (this.#view.editMeter === key) { this.#view.editMeter = null; this.#render(); return; }
        this.#view.editMeter = key;
        this.#view.editTracker = null;
        this.#view.editDraft = {
          ...this.#view.editDraft, style: this.#model.meterStyle(key),
        };
        this.#render();
      });
    });

    root.querySelectorAll('[data-tracker-edit]').forEach((b) => {
      b.addEventListener('click', () => {
        const t = this.#model.trackers.find((x) => x.id === b.dataset.trackerEdit);
        if (!t) return;
        this.#view.editTracker = t.id;
        // One draft and one set of style controls, so only one of the two can
        // be open: a meter left open would keep the editor pointed at itself.
        this.#view.editMeter = null;
        this.#view.editDraft = {
          name: t.name || '',
          maxFormula: t.maxFormula || '',
          minFormula: t.minFormula || '',
          refresh: t.refresh || '',
          note: t.note || '',
          style: normalizeStyle(t.style),
        };
        this.#render();
        root.querySelector('[data-tedit="name"]')?.focus();
      });
    });

    this.#bindColors(root);

    this.#bindTrackerStyle(root);

    root.querySelectorAll('[data-tracker-remove]').forEach((b) => {
      b.addEventListener('click', () => {
        this.#model.removeTracker(b.dataset.trackerRemove);
        this.#render();
      });
    });
  }

  /**
   * Every colour control in `scope` (ui/color-control.js).
   *
   * A swatch, the hex box and the native picker are three ways of setting one
   * colour, so whichever is used moves every control with the same key, and
   * `#colorSetter` writes the colour where it goes. Nothing re-renders: the
   * sheet recolours live while a hex is typed and the box keeps its caret,
   * and the native picker sends `input` all the while its hue is dragged -- a
   * re-render would replace the very `<input type="color">` its popup belongs
   * to. Nothing calls `#persist` either: every model change reaches the
   * subscriber set up with the document, and saving is what that does.
   */
  #bindColors(scope) {
    const root = this.shadowRoot;
    const all = (attr, key) => root.querySelectorAll(`[${attr}="${CSS.escape(key)}"]`);
    const set = (key, hex, from) => {
      this.#colorSetter(key)?.(hex);
      all('data-colorswatch', key).forEach((s) => {
        s.setAttribute('aria-pressed', String((normalizeHex(s.dataset.hex) || '') === (hex || '')));
      });
      // Not the box being typed in, or the caret jumps; not the picker being
      // dragged, or its popup loses its place.
      all('data-colorhex', key).forEach((box) => {
        if (box !== from) { box.value = hex || ''; box.classList.remove('bad'); }
      });
      all('data-colorpick', key).forEach((pick) => {
        if (pick !== from) pick.value = hex || pick.dataset.fallback || pick.value;
      });
    };
    scope.querySelectorAll('[data-colorswatch]').forEach((b) => {
      b.addEventListener('click', () => set(b.dataset.colorswatch, normalizeHex(b.dataset.hex), b));
    });
    scope.querySelectorAll('[data-colorhex]').forEach((box) => {
      box.addEventListener('input', () => {
        // Typed a character at a time, so an incomplete hex is not an error
        // yet: it is only marked, and nothing is written until it reads.
        const raw = box.value.trim();
        const hex = normalizeHex(raw);
        box.classList.toggle('bad', !!raw && !hex);
        if (!raw || hex) set(box.dataset.colorhex, hex, box);
      });
    });
    scope.querySelectorAll('[data-colorpick]').forEach((pick) => {
      pick.addEventListener('input', () => {
        const hex = normalizeHex(pick.value);
        if (hex) set(pick.dataset.colorpick, hex, pick);
      });
    });
  }

  /** Where a colour control's colour goes, by its key; see `#bindColors`. */
  #colorSetter(key) {
    if (key === 'character') {
      return (hex) => { this.#model.set('identity.color', hex); this.#applyCharacterColor(); };
    }
    if (key === 'tab') return (hex) => this.#paintTabColor(hex);
    if (key.startsWith('tstyle:')) {
      const field = key.slice('tstyle:'.length);
      return (hex) => {
        this.#view.editDraft.style[field] = hex;
        this.#refreshStylePreview(this.shadowRoot);
      };
    }
    return null;
  }

  /**
   * A tab's colour, from the colour panel: written, then repainted in place on
   * the tab bar and the manager's row, with the one re-render left for when
   * the panel closes (see `#bindColors` for why not before).
   */
  #paintTabColor(hex) {
    const key = this.#tabColorFor?.key;
    if (!key) return;
    this.#model.setTabColor(key, hex);
    const root = this.shadowRoot;
    const tab = root.querySelector(`nav.tabs [data-tabkey="${CSS.escape(key)}"]`);
    if (tab) {
      tab.classList.toggle('tinted', !!hex);
      if (hex) {
        tab.style.setProperty('--tab-color', hex);
        tab.style.setProperty('--tab-ink', readableOn(hex, this.#surface()));
      } else {
        tab.style.removeProperty('--tab-color');
        tab.style.removeProperty('--tab-ink');
      }
    }
    const rowSwatch = root.querySelector(`[data-tabcolor-open="${CSS.escape(key)}"]`);
    if (rowSwatch) {
      rowSwatch.classList.toggle('none', !hex);
      if (hex) rowSwatch.style.background = hex;
      else rowSwatch.style.removeProperty('background');
    }
  }

  /**
   * Controls of the tracker style editor. Bound on the whole shadow root after
   * a render, and again on just the style block when that block is redrawn in
   * place (adding a zone, picking a swatch) so the rest of the editor keeps
   * its focus and caret.
   */
  #bindTrackerStyle(scope) {
    const root = this.shadowRoot;
    const draft = () => this.#view.editDraft.style;
    const tracker = () => this.#styleTarget();
    const preview = () => this.#refreshStylePreview(root);
    const redraw = () => this.#refreshStyleEditor(root);

    scope.querySelectorAll('[data-tstyle]').forEach((select) => {
      select.addEventListener('change', () => {
        draft()[select.dataset.tstyle] = select.value;
        preview();
      });
    });

    // The style's own colours are colour controls like any other, bound by
    // `#bindColors` wherever this is.

    scope.querySelectorAll('[data-zone]').forEach((input) => {
      input.addEventListener('input', () => {
        const [i, key] = input.dataset.zone.split('|');
        const z = draft().zones[Number(i)];
        if (!z) return;
        if (key === 'color') {
          const hex = normalizeHex(input.value);
          input.classList.toggle('bad', !!input.value.trim() && !hex);
          if (!hex) return;
          z.color = hex;
          const pick = root.querySelector(`[data-zonepick="${i}"]`);
          if (pick) pick.value = hex;
        } else {
          z[key] = input.value;
        }
        preview();
      });
    });

    scope.querySelectorAll('[data-zonepick]').forEach((pick) => {
      pick.addEventListener('input', () => {
        const i = Number(pick.dataset.zonepick);
        const z = draft().zones[i];
        const hex = normalizeHex(pick.value);
        if (!z || !hex) return;
        z.color = hex;
        const hexin = root.querySelector(`[data-zone="${i}|color"]`);
        if (hexin) { hexin.value = hex; hexin.classList.remove('bad'); }
        preview();
      });
    });

    scope.querySelectorAll('[data-zone-remove]').forEach((b) => {
      b.addEventListener('click', () => {
        draft().zones.splice(Number(b.dataset.zoneRemove), 1);
        redraw();
      });
    });

    scope.querySelectorAll('[data-add-zone]').forEach((b) => {
      b.addEventListener('click', () => {
        const t = tracker();
        const max = Number(t?.max) || 0;
        // A sensible starting range: the top of the pool, in the palette red.
        draft().zones.push({ from: String(Math.max(1, max - 1)), to: String(max), color: TRACKER_PALETTE[2][0], label: '' });
        redraw();
        root.querySelector(`[data-zone="${draft().zones.length - 1}|from"]`)?.focus();
      });
    });
  }

  /** Repaint the editor's live preview only. */
  #refreshStylePreview(root) {
    const t = this.#styleTarget();
    const box = root.querySelector('.style-preview');
    if (t && box) box.innerHTML = this.#stylePreviewHtml(t);
  }

  /** Redraw the whole style block in place (structure changed) and rebind it. */
  #refreshStyleEditor(root) {
    const t = this.#styleTarget();
    const block = root.querySelector('.tstyle');
    if (!t || !block) return;
    block.innerHTML = this.#trackerStyleEditor(t);
    this.#bindTrackerStyle(block);
    this.#bindColors(block);
  }

  /**
   * The Formulas tab's live parts.
   *
   * Everything here refreshes the section it belongs to rather than calling
   * #render(): a search box that loses the caret after every letter is not a
   * search box, and the try-it working has to keep up with typing.
   */
  #bindFormulas(root) {
    const draft = root.querySelector('[data-fx-draft]');
    const query = root.querySelector('[data-fx-query]');
    if (!draft && !query) return;

    const scope = () => this.#model.scope();
    const known = () => new Set(this.#model.scopeNames());

    // The working only exists once something has been typed, so going from
    // empty to typed (or back) is the one case that has to rebuild the tab.
    const refreshWorking = () => {
      const box = root.querySelector('.fx-working');
      if (!box || !this.#view.formulaDraft.trim()) {
        this.#render();
        const again = root.querySelector('[data-fx-draft]');
        again?.focus();
        again?.setSelectionRange(again.value.length, again.value.length);
        return;
      }
      box.innerHTML = workingHtml(this.#view.formulaDraft, scope(), known());
      this.#bindFormulaInserts(root);
    };

    // The two lists at the bottom carry a search box each, and each box
    // sits inside the section it filters -- so rebuilding the section
    // replaces the box being typed in. The one that had focus gets it back,
    // caret and all, once the new markup is in.
    const refreshValues = () => {
      const valueSection = root.querySelector('[data-fx-section="values"]');
      if (!valueSection) return;
      const names = this.#model.scopeNames();
      const q = [this.#view.formulaQuery, this.#view.formulaValueQuery];
      valueSection.outerHTML = browserHtml(
        valueGroups(names, scope(), this.#model.inlineNames || {}, q), names.length,
        this.#view.formulaQuery, this.#view.formulaValueQuery,
      );
    };
    const refreshTargets = () => {
      const targetSection = root.querySelector('[data-fx-section="targets"]');
      if (!targetSection) return;
      const targets = this.#model.forwardTargetList || [];
      targetSection.outerHTML = targetsHtml(
        targetGroups(targets, [this.#view.formulaQuery, this.#view.formulaTargetQuery]), targets.length,
        this.#view.formulaQuery, this.#view.formulaTargetQuery,
      );
    };
    const bindSectionSearch = () => {
      const rebind = (attr, refresh, store) => {
        const box = root.querySelector(`[${attr}]`);
        if (!box || box.dataset.fxBound) return;
        box.dataset.fxBound = '1';
        box.addEventListener('input', () => {
          const caret = box.selectionStart;
          store(box.value);
          refresh();
          bindSectionSearch();
          this.#bindFormulaInserts(root);
          const again = root.querySelector(`[${attr}]`);
          if (again) {
            again.focus();
            try { again.setSelectionRange(caret, caret); } catch { /* unsupported */ }
          }
        });
      };
      rebind('data-fx-value-query', refreshValues, (v) => { this.#view.formulaValueQuery = v; });
      rebind('data-fx-target-query', refreshTargets, (v) => { this.#view.formulaTargetQuery = v; });
    };

    const refreshSearch = () => {
      const q = this.#view.formulaQuery;
      const formulaSection = root.querySelector('[data-fx-section="formulas"]');
      const forwardedSection = root.querySelector('[data-fx-section="forwarded"]');
      if (formulaSection) {
        formulaSection.outerHTML = myFormulasHtml(this.#model.audit(), q);
      }
      if (forwardedSection) {
        forwardedSection.outerHTML = forwardedHtml(this.#forwardedRows(), q);
      }
      refreshValues();
      refreshTargets();
      bindSectionSearch();
      this.#bindFormulaInserts(root);
    };
    bindSectionSearch();

    draft?.addEventListener('input', () => {
      const wasEmpty = !this.#view.formulaDraft.trim();
      this.#view.formulaDraft = draft.value;
      if (wasEmpty !== !this.#view.formulaDraft.trim()) {
        const caret = draft.selectionStart;
        this.#render();
        const again = root.querySelector('[data-fx-draft]');
        if (again) { again.focus(); again.setSelectionRange(caret, caret); }
        return;
      }
      refreshWorking();
    });
    // Tidy the spacing on demand, never while typing: pretty() rewrites the
    // text under the caret, which is intolerable mid-word but is exactly what
    // is wanted once the formula is finished.
    draft?.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      this.#view.formulaDraft = pretty(draft.value);
      draft.value = this.#view.formulaDraft;
      refreshWorking();
    });

    query?.addEventListener('input', () => {
      this.#view.formulaQuery = query.value;
      refreshSearch();
    });

    root.querySelector('[data-fx-ref]')?.addEventListener('toggle', (e) => {
      this.#view.formulaRefOpen = e.target.open;
    });

    this.#bindFormulaInserts(root);
  }

  /**
   * Anything on the Formulas tab that puts text in the try-it box: a name from
   * the index, a name a formula reads, a worked example, a formula already on
   * the character. A name is inserted at the caret (you are building an
   * expression); a whole formula replaces what is there.
   */
  #bindFormulaInserts(root) {
    // A destination chip copies its whole token rather than typing into the
    // try-it box: a destination is written to, not read, so most of them
    // would not evaluate there at all.
    root.querySelectorAll('[data-fx-copy]').forEach((el) => {
      if (el.dataset.fxBound) return;
      el.dataset.fxBound = '1';
      el.addEventListener('click', async () => {
        const text = el.dataset.fxCopy;
        const mark = (label) => {
          el.classList.add('copied');
          el.setAttribute('data-copied', label);
          setTimeout(() => {
            if (!el.isConnected) return;
            el.classList.remove('copied');
            el.removeAttribute('data-copied');
          }, 1400);
        };
        try {
          await navigator.clipboard.writeText(text);
          mark('copied');
          return;
        } catch { /* no permission, or no clipboard at all -- fall through */ }
        // No clipboard. Select the name where it is on screen instead, so the
        // reader can take it with Ctrl+C -- "press Ctrl+C" has to be true when
        // it is said, and it is only true once something is selected.
        const name = el.querySelector('.n') || el;
        const sel = this.shadowRoot.getSelection?.() ?? document.getSelection();
        if (sel) {
          const range = document.createRange();
          range.selectNodeContents(name);
          sel.removeAllRanges();
          sel.addRange(range);
        }
        mark(sel ? 'press Ctrl+C' : 'copy it by hand');
      });
    });
    root.querySelectorAll('[data-fx-insert]').forEach((el) => {
      if (el.dataset.fxBound) return;
      el.dataset.fxBound = '1';
      el.addEventListener('click', () => {
        const box = root.querySelector('[data-fx-draft]');
        if (!box) return;
        const text = el.dataset.fxInsert;
        if (el.dataset.fxReplace) {
          this.#view.formulaDraft = text;
        } else {
          const at = box.selectionStart ?? box.value.length;
          const before = box.value.slice(0, at);
          const after = box.value.slice(box.selectionEnd ?? at);
          // A name landing straight after a name or a number is not what was
          // meant, so give it room; anything else is inserted as typed.
          const gap = /[A-Za-z0-9_.]$/.test(before) ? ' ' : '';
          this.#view.formulaDraft = `${before}${gap}${text}${after}`;
        }
        const wasEmpty = !box.value.trim();
        box.value = this.#view.formulaDraft;
        if (wasEmpty) {
          this.#render();
          root.querySelector('[data-fx-draft]')?.focus();
          return;
        }
        const working = root.querySelector('.fx-working');
        if (working) {
          working.innerHTML = workingHtml(this.#view.formulaDraft, this.#model.scope(),
            new Set(this.#model.scopeNames()));
          this.#bindFormulaInserts(root);
        }
        box.focus();
        box.setSelectionRange(box.value.length, box.value.length);
      });
    });
    // Where a formula is written is a way back to it. See #formulaJump.
    root.querySelectorAll('[data-fx-goto]').forEach((el) => {
      if (el.dataset.fxBound) return;
      el.dataset.fxBound = '1';
      el.addEventListener('click', () => this.#formulaJump(el.dataset.fxGoto));
    });
  }

  /**
   * Take a formula listed on the Formulas tab back to where it is written, or
   * a line of a number's breakdown panel to the field it comes from.
   *
   * The palette's own jump does the travelling -- the tab, a folded panel
   * opened, the field lit up and the caret put in it. Some fields only exist
   * once something is opened: a folded cell, a gear row's card, a tracker's
   * editor, the second eidolon's page. For those the place names what opens
   * them, and each is clicked in turn -- the same click a player would make --
   * until the field is there, with the jump made again to land in it.
   */
  #formulaJump(place) {
    const entry = formulaPlace(this.#model, place);
    if (!entry) return;
    // The session view's Overview is the dashboard, not the page the field is
    // on; going to it means going to the Build view, as the player would.
    if (entry.buildView && this.#model.viewMode() === 'session') this.#model.setViewMode('build');
    this.#paletteJump(entry);
    // Landed means the palette's own search found a field to type in, by
    // selector or by the text the field holds -- not a heading that mentions it.
    const landed = () => this.#findOnPanel(entry)?.matches?.('input, textarea, select');
    for (const opener of entry.open || []) {
      if (landed()) return;
      let button = null;
      try { button = this.shadowRoot.querySelector(opener); } catch { /* not a selector */ }
      if (!button) continue;
      button.click();
      this.#paletteJump(entry);
    }
  }

  /** Update a formula preview box in place, without re-rendering the panel. */
  #refreshPreview(root, kind, maxSrc, minSrc) {
    const box = root.querySelector(`.preview.${kind}`);
    if (!box) return;
    const info = this.#trackerPreview(maxSrc, minSrc);
    box.className = `preview ${kind} ${info.ok ? 'ok' : 'err'}`;
    box.textContent = info.text;
    box.style.display = info.text ? '' : 'none';
  }

  #emitTracker(tracker) {
    this.dispatchEvent(new CustomEvent('tracker-change', {
      detail: { tracker }, bubbles: true, composed: true,
    }));
  }

  /*
   * `tracker-change` for every tracker that moved, however it moved: its own
   * controls, a rest, a card or session spend, the Psionics pips, an undo.
   * Each of those recomputes, so this compares the trackers after every
   * recompute with what was last seen, rather than relying on each control to
   * remember to announce itself (three did, five did not).
   */
  #trackerSeen = null;

  #announceTrackers() {
    const key = (t) => `${t.current}|${t.max}|${t.min}|${t.name}`;
    const now = new Map((this.#model?.trackers || []).map((t) => [t.id, key(t)]));
    const before = this.#trackerSeen;
    this.#trackerSeen = now;
    if (!before) return;
    for (const t of this.#model.trackers) if (before.get(t.id) !== now.get(t.id)) this.#emitTracker(t);
  }

  /**
   * Dragging a row of any list that marks itself with `rows.rowDrop` -- bonus
   * talents, granted feats, languages. `data-rowdrop` is "list|index", and a
   * drop only ever lands on a row of the list it started in. A list laid out
   * across rather than down (the language chips) says so with
   * `data-rowaxis="x"`, and then the left or right half decides the side.
   */
  #bindRowDrag(root) {
    const parse = (el) => {
      const raw = el.dataset.rowdrop;
      const cut = raw.lastIndexOf('|');
      return { list: raw.slice(0, cut), i: Number(raw.slice(cut + 1)) };
    };
    bindDrag({
      handles: root.querySelectorAll('[data-rowgrip]'),
      item: (grip) => grip.closest('[data-rowdrop]'),
      source: parse,
      target: (el, point, from) => {
        const row = el.closest('[data-rowdrop]');
        if (!row) return null;
        const at = parse(row);
        if (at.list !== from.list || at.i === from.i) return null;
        const after = half(row, point, row.dataset.rowaxis || 'y');
        return { el: row, cls: side(after), to: at.i + (after ? 1 : 0) };
      },
      drop: (from, t) => {
        this.#model.listMoveTo(from.list, from.i, t.to);
        this.#render();
      },
    });
  }

  /**
   * Dragging a tracker past another, on the Trackers tab or the session
   * view's Resources card: both are the one list, `model.trackers`. A drop
   * lands only in the list the drag started in.
   */
  #bindTrackerDrag(root) {
    const id = (row) => row.dataset.trackerdrop;
    bindDrag({
      handles: root.querySelectorAll('[data-trackergrip]'),
      item: (handle) => handle.closest('[data-trackerdrop]'),
      source: (row) => ({ id: id(row), list: row.parentElement }),
      target: (el, point, from) => {
        const row = el.closest('[data-trackerdrop]');
        if (!row || row.parentElement !== from.list || id(row) === from.id) return null;
        const at = this.#model.trackers.findIndex((t) => t.id === id(row));
        if (at < 0) return null;
        const after = half(row, point);
        return { el: row, cls: side(after), to: at + (after ? 1 : 0) };
      },
      drop: (from, t) => {
        this.#model.moveTracker(from.id, t.to);
        this.#render();
      },
    });
  }

  /**
   * Dragging a feat: up and down its own group, or across into another.
   *
   * Everything about where a drop would land is worked out from the row under
   * the pointer: which group it belongs to, and which half of it the pointer
   * is in. An empty group keeps one placeholder row for exactly this reason,
   * so it is something a feat can be dropped onto rather than a gap that
   * refuses.
   */
  #bindFeatDrag(root) {
    const parse = (el) => (el?.dataset.featdrop || '').split('|').map(Number);
    const entries = (g) => `featGroups.${g}.entries`;
    bindDrag({
      handles: root.querySelectorAll('[data-featgrip]'),
      item: (grip) => grip.closest('[data-featdrop]'),
      source: parse,
      target: (el, point, [fg, fi]) => {
        const row = el.closest('[data-featdrop]');
        if (!row) return null;
        const [g, i] = parse(row);
        // An empty group's placeholder is always position 0.
        if (row.classList.contains('featempty')) return { el: row, cls: 'drop-before', g, to: 0 };
        if (g === fg && i === fi) return null;
        // The level-up slots trade places among themselves only.
        const fixed = (x) => this.#model.data.featGroups?.[x]?.levelUp === true;
        if (g !== fg && (fixed(g) || fixed(fg))) return null;
        const after = half(row, point);
        return { el: row, cls: side(after), g, to: i + (after ? 1 : 0) };
      },
      drop: ([g, i], t) => {
        this.#model.listMoveInto(entries(g), i, entries(t.g), t.to);
        this.#render();
      },
    });
  }

  /**
   * Reordering a class's "What they do" notes by their grip. A note only ever
   * moves among its own class's notes. The card's key is JSON because a class
   * name is free text.
   */
  #bindNoteDrag(root) {
    const parse = (el) => JSON.parse(el.dataset.cfndrop);
    bindDrag({
      handles: root.querySelectorAll('[data-cfngrip]'),
      item: (grip) => grip.closest('[data-cfndrop]'),
      source: parse,
      target: (el, point, from) => {
        const card = el.closest('[data-cfndrop]');
        if (!card) return null;
        const t = parse(card);
        if (t.c !== from.c || t.i === from.i) return null;     // one class at a time
        const after = half(card, point);
        return { el: card, cls: side(after), to: t.i + (after ? 1 : 0) };
      },
      drop: (from, t) => {
        this.#model.moveClassFeatureNote(from.c, from.i, t.to);
        this.#render();
      },
    });
  }

  /**
   * Dragging on the Progression tab: a class's feature group among the
   * groups, and a feature column within its own class's table. Groups wrap
   * across rows and columns sit side by side, so the left or right half of
   * what is under the pointer decides the side. A column takes a drop
   * anywhere over it, not only on its heading.
   */
  #bindFeatureOrderDrag(root) {
    const groupAt = (el) => el?.closest('.featgroups > section.featpanel');
    const groupIndex = (panel) => Number(panel.querySelector('[data-cfggrip]')?.dataset.cfggrip);
    bindDrag({
      handles: root.querySelectorAll('[data-cfggrip]'),
      item: (handle) => groupAt(handle),
      source: (panel) => groupIndex(panel),
      target: (el, point, from) => {
        const panel = groupAt(el);
        if (!panel) return null;
        const i = groupIndex(panel);
        if (!Number.isInteger(i) || i === from) return null;
        const after = half(panel, point, 'x');
        return { el: panel, cls: side(after), to: i + (after ? 1 : 0) };
      },
      drop: (from, t) => {
        this.#model.moveClassFeatureGroup(from, t.to);
        this.#render();
      },
    });

    const columnAt = (el) => {
      const cell = el?.closest('table.featgrid td, table.featgrid th');
      const head = cell?.closest('table.featgrid')?.tHead?.rows[0]?.cells[cell.cellIndex];
      return head?.dataset.cfcoldrop ? head : null;
    };
    const parse = (head) => JSON.parse(head.dataset.cfcoldrop);
    bindDrag({
      handles: root.querySelectorAll('[data-cfcolgrip]'),
      item: (handle) => handle.closest('th[data-cfcoldrop]'),
      source: parse,
      target: (el, point, from) => {
        const head = columnAt(el);
        if (!head) return null;
        const t = parse(head);
        if (t.c !== from.c || t.i === from.i) return null;     // one class at a time
        const after = half(head, point, 'x');
        return { el: head, cls: side(after), to: t.i + (after ? 1 : 0) };
      },
      drop: (from, t) => {
        this.#model.moveClassFeatureColumn(from.c, from.i, t.to);
        this.#render();
      },
    });
  }

  /**
   * After a ◂ ▸ press re-renders, focus the same button at the item's new
   * place, so the key can be pressed again. At an end that button is
   * disabled, and focus goes to the other one of the pair.
   */
  #focusSideMove(button, at) {
    const pair = [...this.shadowRoot.querySelectorAll(`[data-action="${button.dataset.action}"]`)]
      .filter((b) => at(b) && !b.disabled);
    (pair.find((b) => b.dataset.delta === button.dataset.delta) || pair[0])?.focus();
  }

  /**
   * Dragging on the Template tab.
   *
   * Two kinds of card move. A group is reordered among the groups; a
   * sub-ability is reordered within its own or dragged into another one. What a
   * sub-ability cannot do is land at the top level: it hangs off the feature
   * above it, so a group card accepts one only as a child of itself, and there
   * is no drop that would put it above that feature.
   */
  #bindTemplateDrag(root) {
    const parse = (el) => templateAddress(el?.dataset.tdrop);
    bindDrag({
      handles: root.querySelectorAll('[data-tgrip]'),
      item: (grip) => grip.closest('[data-tdrop]'),
      source: parse,
      target: (el, point, from) => {
        const draggingGroup = from[2] < 0;
        let card = el.closest('[data-tdrop]');
        // A group only ever goes among groups, so a pointer inside another
        // group's sub-abilities means that group.
        while (card && draggingGroup && parse(card)[2] >= 0) {
          card = card.parentElement?.closest('[data-tdrop]');
        }
        if (!card || card.classList.contains('dragging')) return null;
        const [ti, gi, ci] = parse(card);
        if (ti !== from[0]) return null;     // one template at a time
        const after = half(card, point);
        if (draggingGroup) return { el: card, cls: side(after), kind: 'group', to: gi + (after ? 1 : 0) };
        if (ci >= 0) return { el: card, cls: side(after), kind: 'child', gi, to: ci + (after ? 1 : 0) };
        // Dropped on the group itself: last in its list, never above its head.
        const kids = templateAt(this.#model, ti)?.features?.[gi]?.children || [];
        return { el: card, cls: 'drop-into', kind: 'child', gi, to: kids.length };
      },
      drop: ([ti, gi, ci], t) => {
        if (t.kind === 'group') this.#model.moveTemplateGroup(ti, gi, t.to);
        else this.#model.moveTemplateChild(ti, gi, ci, t.gi, t.to);
        this.#render();
      },
    });
  }

  #action(name, button) {
    // A two-click ×: the first press only arms it (rows.removeControl).
    const arm = button?.dataset?.arm;
    if (arm) {
      if (this.#view.armedRemove !== arm) {
        this.#view.armedRemove = arm;
        const focused = this.shadowRoot.activeElement === button;
        this.#render();
        // A press from the keyboard can then be repeated where it was made.
        if (focused) this.shadowRoot.querySelector(`[data-arm="${CSS.escape(arm)}"]`)?.focus();
        return;
      }
      this.#view.armedRemove = null;
    }
    switch (name) {
      case 'add-training-class': {
        this.#model.addTrainingClass(button?.dataset.side === 'magic' ? 'magic' : 'combat');
        this.#render();
        break;
      }
      case 'add-guile-class':
        this.#model.addGuileClass();
        this.#render();
        break;
      case 'fill-notes':
        // The button only exists while there is something to fill, so the
        // render that follows is also what takes it away.
        this.#model.fillNotes(button?.dataset.scope);
        this.#render();
        break;
      case 'add-guile-sphere':
        // Named when the button sits on a sphere in the All spheres list.
        this.#model.addGuileSphere(button?.dataset.sphere || '');
        this.#render();
        break;
      case 'add-customization': {
        // Named after whichever class on the sheet has none yet, since that is
        // nearly always the one meant; blank when they all have.
        const taken = new Set((this.#model.data.training?.combat?.customizations || [])
          .map((b) => String(b.className || '')));
        const first = this.#classNames().find((n) => !taken.has(n)) || '';
        this.#model.addCustomization(first);
        this.#render();
        break;
      }
      case 'theme':
        this.#themeMenu = !this.#themeMenu;
        this.#renderHeader();
        break;
      case 'print-menu':
        this.#printMenu = !this.#printMenu;
        this.#chromeMenu = false;
        this.#renderHeader();
        break;
      case 'print-go': {
        const ids = [...this.shadowRoot.querySelectorAll('.printmenu input[data-printtab]:checked')]
          .map((b) => b.dataset.printtab);
        const landscape = !!this.shadowRoot.querySelector('.printmenu input[data-printlandscape]')?.checked;
        this.#printMenu = false;
        this.#renderHeader();
        if (ids.length) this.printTabs(ids, { landscape });
        break;
      }
      case 'theme-close':
        this.#themeMenu = false;
        this.#renderHeader();
        break;
      // The one-press switch: the same look on the other scheme. A sheet on
      // `auto` leaves auto behind, since a press is a choice.
      case 'theme-flip':
        this.#setTheme({ palette: flipped(this.getAttribute('theme'), this.#themePref?.custom) });
        break;
      case 'set-theme':
        this.#setTheme({ palette: button?.dataset.palette, layout: button?.dataset.layout });
        break;
      case 'palette':
        this.#togglePalette();
        break;
      case 'palette-tabs':
        this.#tab = 'systabs';
        this.#render();
        break;
      // The campaign rules are the first panel on the ⚙ tab, so opening the
      // tab is arriving at them.
      case 'campaign-rules': {
        this.#tab = 'systabs';
        this.#chromeMenu = false;
        // A folded panel is opened, the same edit its ▸ makes.
        const collapsed = this.#model.data.uiPrefs?.collapsed;
        if (collapsed && !isOpen(this.#model, 'campaign-rules')) collapsed['campaign-rules'] = foldValue('campaign-rules', true);
        this.#render();
        break;
      }
      // Whom the campaign rules are for. Every character: follow the shared
      // rules, or where there are none, share these (asking twice, since every
      // other character takes them). This character only: keep its own.
      case 'campaign-scope': {
        const d = this.#model.data;
        const shared = readShared();
        if (button.dataset.scope === 'own') {
          this.#campaignShareArmed = false;
          if (d.campaignOwn !== true) {
            this.#model.markUndo('Kept this character\'s own campaign rules');
            this.#model.set('campaignOwn', true);
          }
        } else if (shared?.on) {
          this.#campaignShareArmed = false;
          if (d.campaignOwn === true || !sameCampaign(d.campaign, shared.rules)) {
            this.#model.markUndo('Followed the campaign rules every character shares');
            delete d.campaignOwn;
            this.#model.set('campaign', structuredClone(shared.rules));
          }
        } else if (!this.#campaignShareArmed) {
          this.#campaignShareArmed = true;
        } else {
          this.#campaignShareArmed = false;
          delete d.campaignOwn;
          this.#writeSharedRules({ on: true, rules: d.campaign || {} });
          this.#model.recompute();
          this.#historyNote = 'Every character without its own rules now uses these campaign rules.';
        }
        this.#render();
        break;
      }
      // Levels earned by XP or milestones (a campaign rule): taking the next
      // one, and adding XP at the table. Both are play actions.
      case 'level-up':
        if (levelUp(this.#model)) this.#render();
        break;
      // A spell or power list put in order.
      case 'sort-casting':
        if (this.#model.sortCastingList(button.dataset.path, button.dataset.by)) this.#render();
        break;
      // A mythic tier earned from trials is taken the same way.
      case 'tier-up':
        if (tierUp(this.#model)) this.#render();
        break;
      case 'xp-award':
        if (awardXp(this.#model, this.#view.draft.xpAward)) {
          this.#view.draft.xpAward = '';
          this.#render();
        }
        break;
      // A new character's rules are settled: on to the character itself.
      case 'rules-first-done':
        this.#model.set('uiPrefs.rulesFirst', undefined);
        this.#tab = this.#barEntries().find((e) => e.id !== 'systabs')?.id ?? 'overview';
        this.#render();
        break;
      // The setup guide: open it, go to one of its steps, close it.
      case 'wizard-start':
        this.#chromeMenu = false;
        this.#model.startWizard();
        this.#wizardShow();
        this.#render();
        this.#showPanelTop();
        break;
      case 'wizard-step':
        if (!button?.dataset.step) break;
        this.#model.setWizardStep(button.dataset.step);
        this.#view.wizardAll = false;
        this.#wizardShow();
        this.#render();
        this.#showPanelTop();
        break;
      // The step's panels alone, or everything on its tab.
      case 'wizard-all':
        this.#view.wizardAll = !this.#view.wizardAll;
        this.#render();
        break;
      case 'wizard-close': {
        this.#model.closeWizard();
        // The Systems step goes with the guide; any other tab stays up.
        if (this.#tab === WIZARD_TAB) this.#tab = this.#barEntries()[0]?.id ?? 'overview';
        this.#render();
        break;
      }
      case 'campaign-reset':
        this.#campaignLinkShown = null;
        this.#model.markUndo('Put the campaign rules back to the table\'s');
        this.#model.set('campaign', {});
        this.#shareCampaignEdit();
        this.#render();
        break;
      // One set of rules for a party: saved as a file, loaded into each sheet.
      case 'campaign-save':
        downloadFile('campaign-rules.json', JSON.stringify(campaignPreset(this.#model.data), null, 1));
        break;
      case 'campaign-load':
        this.shadowRoot.querySelector('[data-campaignfile]')?.click();
        break;
      // The rules as a link to the app: copied, and shown so it can be copied by hand.
      case 'campaign-link':
        this.#copyCampaignLink();
        break;
      case 'formulas':
        this.#tab = 'formulas';
        this.#render();
        this.shadowRoot.querySelector('[data-fx-draft]')?.focus();
        break;
      case 'export-saved-recovery':
      case 'export-snapshot-recovery':
        (button.dataset.key
          ? this.#history.load(button.dataset.key, { includeStale: true }).then((data) => ({ data }))
          : this.#history.readSaved({ includeStale: true })).then((saved) => {
          if (!saved?.data) throw new Error('The saved version could not be read.');
          downloadFile(`${this.#model.data.id}-saved-recovery.json`, JSON.stringify(saved.data, null, 2));
        }).catch((error) => {
          this.#historyNote = error.message;
          this.#renderHeader();
        });
        break;
      case 'export-recovery': {
        const recovery = this.#recoveries[Number(button.dataset.index)];
        if (!recovery) break;
        let content = recovery.raw;
        try {
          const saved = JSON.parse(content);
          if (saved?.data) content = JSON.stringify(saved.data, null, 2);
        } catch { /* malformed JSON is still worth recovering byte for byte */ }
        downloadFile(`${this.#model.data.id}-recovery-${Number(button.dataset.index) + 1}.json`, content);
        break;
      }
      case 'export': {
        downloadFile(`${this.#model.data.id}.json`, JSON.stringify(this.#model.toJSON(), null, 1));
        break;
      }
      case 'export-mw': {
        // The share link goes in the sheet's notes: this page when it is the
        // published view, else the link this browser last published.
        const kept = this.isPublished ? null : this.#readPublishLink();
        let publishedUrl = this.isPublished ? location.href : null;
        if (kept?.id) {
          const url = new URL('../published.html', import.meta.url);
          url.searchParams.set('s', kept.id);
          publishedUrl = url.href;
        }
        const { fields } = mythWeaversBackup(this.#model, { publishedUrl });
        downloadFile(`${this.#model.data.id}.mw.json`, JSON.stringify(fields, null, 1));
        break;
      }
      case 'preview-published':
        this.#previewPublished();
        break;
      case 'publish':
        this.#publish();
        break;
      case 'unpublish':
        this.#armUnpublish();
        break;
      case 'unpublish-confirm':
        this.#unpublish();
        break;
      case 'hand-over':
        this.#handOver(String(button?.dataset.member || ''));
        break;
      case 'take-back':
        this.#takeBack(String(button?.dataset.member || ''));
        break;
      case 'copy-grant-link':
        this.#copyGrantLink(String(button?.dataset.member || ''));
        break;
      case 'copy-published-link':
        this.#copyPublishedLink();
        break;
      case 'dismiss-published-link':
        this.#publishedLink = null;
        this.#renderHeader();
        break;
      case 'chrome-menu':
        this.#chromeMenu = !this.#chromeMenu;
        this.#renderHeader();
        // Focus lands on the first item so the menu can be walked from the
        // keyboard; the toggle it came from is gone, replaced by the redraw.
        if (this.#chromeMenu) this.shadowRoot.querySelector('.chromemenu button')?.focus();
        else this.shadowRoot.querySelector('[data-action="chrome-menu"]')?.focus();
        break;
      case 'import':
        this.shadowRoot.querySelector('[data-importfile]')?.click();
        break;
      case 'dismiss-import-error':
        this.#importError = null;
        this.#render();
        break;

      /* ---- saving, and going back ---- */
      case 'save':
        this.#save();
        break;
      case 'history':
        this.#showHistory = !this.#showHistory;
        this.#renameDraft = null;
        if (this.#showHistory) {
          this.#refreshSnapshots().then(() => this.#renderHeader());
        }
        this.#renderHeader();
        break;
      case 'save-checkpoint':
        this.#saveCheckpoint();
        break;
      case 'restore':
        if (button?.dataset.key) this.#restoreSnapshot(button.dataset.key);
        break;
      case 'forget-snapshot':
        if (button?.dataset.key) {
          this.#history?.remove(button.dataset.key)
            .then(() => this.#refreshSnapshots())
            .then(() => { this.#renderHeader(); this.#announceCheckpoints(); })
            .catch(() => { /* already gone */ });
        }
        break;
      case 'rename-start':
        this.#renameDraft = { key: button.dataset.key, label: button.dataset.label || '' };
        this.#renderHeader();
        break;
      case 'rename-cancel':
        this.#renameDraft = null;
        this.#renderHeader();
        break;
      case 'rename-commit': {
        const draft = this.#renameDraft;
        this.#renameDraft = null;
        if (draft?.label.trim()) {
          this.#history?.rename(draft.key, draft.label.trim())
            .then(() => this.#refreshSnapshots())
            .then(() => { this.#renderHeader(); this.#announceCheckpoints(); })
            .catch(() => { /* gone while being renamed */ });
        } else {
          this.#renderHeader();
        }
        break;
      }
      case 'resume': {
        // The unsaved work was filed as a snapshot on load, so picking it up is
        // an ordinary restore -- and one that is itself undoable. The undo kept
        // beside that work comes back with it.
        const kept = this.#undoKept;
        this.#undoKept = null;
        const adoptKept = () => {
          if (!kept || !this.#model) return;
          this.#model.adoptUndoState(kept);
          this.#keepUndoSoon();
          this.#render();
        };
        if (this.#resume?.key) this.#restoreSnapshot(this.#resume.key).then(adoptKept);
        else if (this.#resume?.doc) {
          this.#adoptDocument(this.#resume.doc);
          if (this.#history) this.#writeWorking();
          this.#resume = null;
          this.#render();
          adoptKept();
        }
        break;
      }
      case 'discard-resume': {
        const key = this.#resume?.key;
        this.#resume = null;
        if (key) {
          this.#history?.remove(key)
            .then(() => this.#refreshSnapshots())
            .then(() => this.#renderHeader())
            .catch(() => { /* already gone */ });
        }
        this.#renderHeader();
        break;
      }
      case 'dismiss-history-note':
        this.#historyNote = null;
        this.#renderHeader();
        break;
      // The header's count of totals changed from the source sheet, started
      // again from the sheet as it stands. Nothing on the character moves.
      case 'accept-source':
        this.#model.acceptSourceDiffs();
        // The count sits in the header proper, which `#renderHeader` leaves alone.
        this.#render();
        break;
      // The Magic tab's "sheet: 15" marks: the workbook's cached casting
      // totals, let go once they have gone stale.
      case 'forget-sheet-casting':
        this.#model.forgetSheetCasting();
        this.#render();
        break;
      case 'add-system-pool':
        this.#model.addSystemPool(button?.dataset.pool);
        this.#render();
        break;
      case 'add-tracker': {
        const { name: n, formula, minFormula, refresh, note, fill } = this.#view.draft;
        if (!n.trim()) return;
        // The preview already shows why a formula does not parse.
        if (formula.trim() && !analyse(formula).ok) return;
        if ((minFormula || '').trim() && !analyse(minFormula).ok) return;
        this.#model.addTracker({
          name: n.trim(),
          maxFormula: formula.trim() || null,
          minFormula: (minFormula || '').trim() || null,
          refresh,
          note: note || '',
          // Only a draining tracker needs a style; a filling one is the default.
          style: fill === 'remaining' ? { fill: 'remaining' } : null,
        });
        this.#view.draft = blankDraft();
        this.#render();
        break;
      }
      case 'save-tracker': {
        const id = button?.dataset.id || this.#view.editTracker;
        const t = this.#model.trackers.find((x) => x.id === id);
        const d = this.#view.editDraft;
        if (!t) return;
        // Zones with an unparsable bound are dropped rather than saved broken;
        // an all-default style is stored as null.
        const style = normalizeStyle(d.style);
        style.zones = style.zones.filter((z) => (!z.from || analyse(z.from).ok) && (!z.to || analyse(z.to).ok));
        if (!d.name.trim()) return;
        if (d.maxFormula.trim() && !analyse(d.maxFormula).ok) return;
        if (d.minFormula.trim() && !analyse(d.minFormula).ok) return;
        this.#model.updateTracker(id, {
          name: d.name.trim(),
          maxFormula: d.maxFormula.trim() || null,
          minFormula: d.minFormula.trim() || null,
          refresh: d.refresh.trim(),
          note: d.note,
          style: isDefaultStyle(style) ? null : style,
        });
        this.#view.editTracker = null;
        this.#render();
        break;
      }
      case 'cancel-tracker':
        this.#view.editTracker = null;
        this.#render();
        break;
      case 'save-meter':
        this.#model.setMeterStyle(button?.dataset.key, this.#view.editDraft.style);
        this.#view.editMeter = null;
        this.#render();
        break;
      case 'cancel-meter':
        this.#view.editMeter = null;
        this.#render();
        break;
      case 'reset-meter':
        // Back to the default, and left open so the change is visible.
        this.#model.setMeterStyle(button?.dataset.key, null);
        this.#view.editDraft.style = this.#model.meterStyle(button?.dataset.key);
        this.#render();
        break;
      case 'toggle-skills':
        this.#view.showAllSkills = !this.#view.showAllSkills;
        this.#skillRowsKept = null;
        this.#render();
        break;
      case 'toggle-weapon': {
        const i = Number(button?.dataset.index);
        const w = this.#model.data.equipment?.weapons?.[i];
        if (w) this.#model.setItem('equipment.weapons', i, 'collapsed', !w.collapsed);
        this.#render();
        break;
      }
      case 'toggle-skill-hidden': {
        const i = Number(button?.dataset.index);
        const s = this.#model.data.skills?.[i];
        if (s) this.#model.setItem('skills', i, 'hidden', !s.hidden);
        this.#render();
        break;
      }
      case 'vancian-new-day':
        this.#model.vancianNewDay();
        this.#render();
        break;
      case 'psionics-new-day':
        this.#model.psionicsNewDay();
        this.#render();
        break;
      case 'companion-hp': {
        // Damage, heal or rest one companion; the amount box sits beside the
        // buttons, and both carry which of the kind's companions they mean.
        const kind = button?.dataset.kind;
        const index = Number(button?.dataset.index) || 0;
        const op = button?.dataset.op;
        const box = this.shadowRoot.querySelector(`[data-companion-amount="${CSS.escape(`${kind}:${index}`)}"]`);
        const amount = Number(box?.value) || 0;
        if (op === 'damage') this.#model.companionDamage(kind, index, amount);
        else if (op === 'heal') this.#model.companionHeal(kind, index, amount);
        else if (op === 'rest') this.#model.companionRest(kind, index);
        this.#render();
        break;
      }
      case 'attune-sphere': {
        // Land-attuned magic: a sphere is attuned or not, kept as a list of names.
        const sphere = button?.dataset.sphere;
        if (!sphere) break;
        const list = new Set(this.#model.data.cardcasting?.attunedSpheres || []);
        if (list.has(sphere)) list.delete(sphere);
        else list.add(sphere);
        this.#model.set('cardcasting.attunedSpheres', [...list]);
        this.#render();
        break;
      }
      case 'minion-preset':
        // Fill the shown minion's progression boxes from a preset.
        this.#model.applyMinionPreset(Number(button?.dataset.index), button?.dataset.preset);
        this.#render();
        break;
      case 'minion-paste':
        // A minion from a pasted stat block; the tab switches to it.
        openMinionPaste(this.shadowRoot, (block) => {
          this.#model.addMinionFromBlock(block);
          const prefs = this.#model.data.uiPrefs || (this.#model.data.uiPrefs = {});
          if (!prefs.activeCompanion) prefs.activeCompanion = {};
          prefs.activeCompanion.minion = (this.#model.data.minion || []).length - 1;
          this.#render();
        });
        break;
      case 'companion-add': {
        // Another companion of this kind; the tab switches to the newcomer.
        const kind = button?.dataset.kind;
        if (!kind) break;
        this.#model.addCompanion(kind);
        const prefs = this.#model.data.uiPrefs || (this.#model.data.uiPrefs = {});
        if (!prefs.activeCompanion) prefs.activeCompanion = {};
        prefs.activeCompanion[kind] = (this.#model.data[kind] || []).length - 1;
        this.#render();
        break;
      }
      case 'companion-select': {
        // Which of a kind's companions the tab is showing -- a view
        // preference, kept in uiPrefs the way the folds are.
        const kind = button?.dataset.kind;
        if (!kind) break;
        const prefs = this.#model.data.uiPrefs || (this.#model.data.uiPrefs = {});
        if (!prefs.activeCompanion) prefs.activeCompanion = {};
        prefs.activeCompanion[kind] = Number(button?.dataset.index) || 0;
        this.#render();
        break;
      }
      case 'tab-hide': {
        const key = button?.dataset.key;
        if (key) {
          this.#model.hideTab(key);
          if (this.#tab !== 'systabs') this.#tab = 'systabs';
          this.#render();
        }
        break;
      }
      case 'tab-show': {
        const key = button?.dataset.key;
        if (key) {
          this.#model.showTab(key);
          this.#render();
        }
        break;
      }
      case 'tab-move': {
        const key = button?.dataset.key;
        const dir = Number(button?.dataset.dir);
        const order = this.#model.tabOrder();
        const from = order.indexOf(key);
        if (from >= 0 && dir) {
          // Up: before the previous tab. Down: after the next one.
          this.#model.moveTab(key, dir < 0 ? from - 1 : from + 2);
          this.#render();
        }
        break;
      }
      case 'tab-reset':
        this.#model.resetTabOrder();
        this.#render();
        break;
      case 'view-build':
      case 'view-session': {
        const mode = name === 'view-session' ? 'session' : 'build';
        if (this.#model.viewMode() !== mode) this.#model.setViewMode(mode);
        this.#render();
        break;
      }
      case 'view-mode':
        this.#model.setViewMode(this.#model.viewMode() === 'session' ? 'build' : 'session');
        this.#render();
        break;
      // The monster tool (monster/sheet.js): its tab from anywhere, riding
      // along as a guest where the bar does not carry it, and the actions
      // that put a block on a sheet or take it off.
      case 'statblock':
        this.#chromeMenu = false;
        this.#paletteJump({ tab: 'statblock' });
        break;
      case 'monster-block':
      case 'monster-unblock':
        if (monster.handleAction(this.#model, name)) this.#render();
        break;
      case 'class-systems': {
        const index = Number(button?.dataset.index);
        this.#view.openClassSystems = this.#view.openClassSystems === index ? null : index;
        this.#render();
        break;
      }
      // Marking a system on a class puts its tab on the bar. Unmarking leaves
      // the tab, which may hold data.
      case 'class-system-toggle': {
        const index = Number(button?.dataset.index);
        const system = button?.dataset.system;
        this.#model.toggleClassSystem(index, system);
        if ((this.#model.data.classes?.[index]?.systems || []).includes(system)) {
          for (const tab of GAME_SYSTEMS.find((g) => g.id === system)?.tabs || []) this.#model.showTab(tab);
        }
        this.#render();
        break;
      }
      // A caster level counting toward another, or not (model/transparency.js).
      case 'counts-toward':
        this.#model.toggleCountsToward(button?.dataset.source, button?.dataset.target);
        this.#render();
        break;
      // The dashboard's condition chips: the picker puts a condition on
      // ticked (Energy Drain climbs a level per click), × takes it off (it
      // stays in the build view's grid, unticked).
      case 'dash-cond-picker':
        this.#view.condPickerOpen = !this.#view.condPickerOpen;
        this.#render();
        break;
      // Arranging the dashboard: the first edit pins the automatic set into
      // uiPrefs.dashCards; Reset hands the composition back to automatic.
      case 'dash-arrange':
        this.#view.dashArrange = !this.#view.dashArrange;
        this.#render();
        break;
      case 'dash-card-hide': {
        const order = this.#dashCardIds().filter((id) => id !== button?.dataset.id);
        this.#model.set('uiPrefs.dashCards', order);
        this.#render();
        break;
      }
      case 'dash-card-show': {
        const order = [...this.#dashCardIds(), button?.dataset.id].filter(Boolean);
        this.#model.set('uiPrefs.dashCards', order);
        this.#render();
        break;
      }
      case 'dash-card-move': {
        const order = this.#dashCardIds();
        const from = order.indexOf(button?.dataset.id);
        const to = from + Number(button?.dataset.dir);
        if (from >= 0 && to >= 0 && to < order.length) {
          [order[from], order[to]] = [order[to], order[from]];
          this.#model.set('uiPrefs.dashCards', order);
        }
        this.#render();
        break;
      }
      case 'dash-cards-reset':
        this.#model.set('uiPrefs.dashCards', null);
        this.#render();
        break;
      case 'flowing-round':
        this.#model.flowingRound();
        this.#render();
        break;
      case 'flowing-free':
        this.#model.flowingFree();
        this.#render();
        break;
      case 'buff-add':
        this.#view.openBuff = (this.#model.data.buffs || []).length;
        this.#model.listAdd('buffs', blankBuff());
        this.#render();
        break;
      case 'buff-round':
        this.#model.buffRound();
        this.#render();
        break;
      case 'buff-time':
        this.#model.passTime(Number(button?.dataset.rounds) || 0, button?.dataset.label || 'Time passes');
        this.#render();
        break;
      case 'buff-combat-end':
        this.#model.endCombat();
        this.#render();
        break;
      case 'buff-bonus-add': {
        const b = (this.#model.data.buffs || [])[Number(button?.dataset.index)];
        if (b) {
          if (!Array.isArray(b.bonuses)) b.bonuses = [];
          b.bonuses.push({ target: 'melee', value: 0 });
          this.#model.recompute();
        }
        this.#render();
        break;
      }
      case 'buff-bonus-remove': {
        const b = (this.#model.data.buffs || [])[Number(button?.dataset.index)];
        if (b && Array.isArray(b.bonuses)) {
          this.#model.markUndo(`Removed a bonus from ${String(b.name || '').trim() || 'a buff'}`);
          b.bonuses.splice(Number(button?.dataset.j), 1);
          this.#model.recompute();
        }
        this.#render();
        break;
      }
      case 'buff-open': {
        const index = Number(button?.dataset.index);
        this.#view.openBuff = this.#view.openBuff === index ? null : index;
        this.#render();
        break;
      }
      case 'dash-cond-on': {
        const name = button?.dataset.name;
        if (name) {
          const conds = this.#model.data.conditions || (this.#model.data.conditions = {});
          // The sheet may already list this condition under an alias of its
          // own ("Fatigue" for Fatigued) -- tick that entry, not a twin.
          const info = conditionInfo(name);
          const key = (info && Object.keys(conds).find((n) => conditionInfo(n)?.key === info.key)) || name;
          const next = info?.kind === 'count' ? (Number(conds[key]) || 0) + 1 : true;
          this.#model.play(info?.kind === 'count' ? `${key} ${next - 1} → ${next}` : `${key} on`, () => {
            conds[key] = next;
            this.#model.recompute();
          });
        }
        this.#render();
        break;
      }
      case 'dash-cond-off': {
        const name = button?.dataset.name;
        if (name) {
          const conds = this.#model.data.conditions || {};
          this.#model.play(`${name} off`, () => {
            conds[name] = conditionInfo(name)?.kind === 'count' ? 0 : false;
            this.#model.recompute();
          });
        }
        this.#render();
        break;
      }
      case 'quick-damage': {
        const n = Number(this.#view.draft.quickHp) || 0;
        if (n > 0) {
          const r = this.#model.applyDamage(n);
          this.#historyNote = `Took ${r.taken} damage${r.fromTemp ? ` (${r.fromTemp} to temporary hit points)` : ''}.`;
        }
        this.#view.draft.quickHp = '';
        this.#render();
        break;
      }
      case 'quick-nonlethal': {
        const n = Number(this.#view.draft.quickHp) || 0;
        if (n > 0) {
          const r = this.#model.applyNonlethal(n);
          this.#historyNote = `Took ${r.taken} nonlethal damage.`;
        }
        this.#view.draft.quickHp = '';
        this.#render();
        break;
      }
      case 'quick-temp': {
        const n = Number(this.#view.draft.quickHp) || 0;
        if (n > 0) {
          const r = this.#model.grantTempHp(n);
          // Temporary hit points do not stack, so a grant that lost to the
          // ones already there has to say so -- otherwise the button looks
          // broken every time a second casting does nothing.
          this.#historyNote = r.granted
            ? `Gained ${r.granted} temporary hit points.`
            : `Temporary hit points do not stack. Kept the existing ${r.kept}.`;
        }
        this.#view.draft.quickHp = '';
        this.#render();
        break;
      }
      case 'log-note': {
        const text = String(this.#view.draft.logNote ?? '').trim();
        if (text) this.#model.addLogNote(text);
        this.#view.draft.logNote = '';
        this.#render();
        break;
      }
      case 'log-all':
        this.#view.logAll = !this.#view.logAll;
        this.#render();
        break;
      case 'quick-heal': {
        const n = Number(this.#view.draft.quickHp) || 0;
        if (n > 0) {
          const r = this.#model.applyHealing(n);
          this.#historyNote = r.healed ? `Healed ${r.healed}.` : 'Already at full hit points.';
        }
        this.#view.draft.quickHp = '';
        this.#render();
        break;
      }
      case 'undo-play':
        this.#reportUndo(this.#model.undoPlay(Number(button?.dataset.seq)));
        break;
      case 'undo-play-menu':
        this.#playMenu = !this.#playMenu;
        // A Clear armed before the list last shut opens unarmed.
        if (this.#view.armedRemove === PLAY_CLEAR_ARM) this.#view.armedRemove = null;
        this.#refreshPlayUndo();
        this.shadowRoot.querySelector('.playundomenu button')?.focus();
        break;
      case 'undo-play-clear': {
        // Reached on the second press: the first only armed it (`data-arm`).
        const n = this.#model.clearPlayActions();
        this.#playMenu = false;
        this.#keepUndoSoon();
        this.#refreshPlayUndo();
        this.#showUndoToast(`Cleared the undo list (${n} action${n === 1 ? '' : 's'})`, { offer: false });
        break;
      }
      case 'rest-encounter':
      case 'rest-day':
      case 'rest-week': {
        const r = this.#model.rest(name.slice('rest-'.length));
        const moved = r.trackers ? `, ${r.trackers} tracker${r.trackers === 1 ? '' : 's'} reset` : '';
        this.#historyNote = r.span === 'encounter'
          ? `${r.label}${moved || ': nothing with an encounter refresh was spent'}.`
          : `${r.label}: hit points, slots and pools restored${moved}.`;
        this.#render();
        break;
      }
      case 'goto-trackers':
        if (this.#barEntries().some((x) => x.id === 'trackers')) this.#tab = 'trackers';
        else this.#historyNote = 'The Trackers tab is hidden in this view. Show it from the ⚙ tab.';
        this.#render();
        break;
      case 'tech-select':
        break;                                   // handled on change, not click
      case 'tech-add': {
        const t = this.#model.addDraftTechnique('');
        if (t) {
          this.#tab = 'techniques';
          this.#historyNote = `Added ${techniqueTitle(t)} to the Technique List.`;
        }
        this.#render();
        break;
      }
      case 'tech-import':
        this.shadowRoot.querySelector('[data-techfile]')?.click();
        break;
      case 'tech-new':
        this.#model.resetDraftTechnique();
        this.#render();
        break;
      case 'tech-to-draft': {
        const name = button?.dataset.name;
        if (name) {
          this.#model.draftFromTechnique(name);
          this.#tab = 'autoTechnique';
          this.#render();
        }
        break;
      }
      case 'tech-remove': {
        const name = button?.dataset.name;
        if (name) { this.#model.removeTechnique(name); this.#render(); }
        break;
      }
      case 'wealth-record': {
        const amount = Number(this.#view.draft.wealthAmount);
        if (!Number.isFinite(amount) || amount === 0) {
          this.#historyNote = 'Enter an amount.';
          this.#render();
          break;
        }
        this.#model.addWealthEntry({ amount, label: this.#view.draft.wealthLabel, kind: this.#view.draft.wealthKind || 'session' });
        this.#view.draft.wealthAmount = '';
        this.#view.draft.wealthLabel = '';
        this.#render();
        break;
      }
      case 'wealth-remove':
        this.#model.removeWealthEntry(Number(button?.dataset.index));
        this.#render();
        break;
      case 'wealth-offering': {
        const paid = this.#model.makeOffering();
        if (paid) this.#historyNote = `Offering made: ${Math.abs(paid.amount).toLocaleString('en-US')} paid. The count restarts today.`;
        this.#render();
        break;
      }
      case 'cook-clear':
        this.#model.markUndo('Cleared the dish');
        this.#model.set('cooking', { ...emptyDish(), level: this.#model.data.cooking?.level ?? null, chef: this.#model.data.cooking?.chef ?? '' });
        this.#render();
        break;
      case 'copy-text': {
        // Copy a text box's contents: the Discord application or dish post.
        const box = this.shadowRoot.getElementById(button?.dataset.copy || '');
        if (!box) break;
        const done = () => {
          const was = button.textContent;
          button.textContent = 'Copied ✓';
          setTimeout(() => { button.textContent = was; }, 1400);
        };
        const fallback = () => {
          box.focus();
          box.select();
          try { document.execCommand('copy'); done(); } catch { /* the text is selected, at least */ }
        };
        if (navigator.clipboard?.writeText) navigator.clipboard.writeText(box.value).then(done, fallback);
        else fallback();
        break;
      }
      case 'add-system': {
        const name = (this.#view.draft.newSystem || '').trim() || 'New system';
        const tab = this.#model.addSystemTab(name);
        this.#view.draft.newSystem = '';
        const idx = this.#model.data.sheetTabs.indexOf(tab);
        this.#tab = `sys-${idx}`;
        this.#render();
        break;
      }
      case 'delete-system':
        this.#model.removeSystemTab(Number(button?.dataset.index));
        this.#tab = 'systabs';
        this.#render();
        break;
      case 'ext-add-block': {
        // Copy a block out of an enabled extension pack into this character.
        const block = extensionRuntime.blocks()
          .find((b) => b.extId === button?.dataset.ext && b.index === Number(button?.dataset.index));
        if (!block) break;
        try {
          this.#historyNote = applyBlock(this.#model, block);
        } catch (err) {
          this.#historyNote = `Could not add ${block.name || 'that block'}: ${err.message}`;
        }
        this.#render();
        break;
      }
      case 'ext-filter':
        this.#view.extFilter = button?.dataset.kind || '';
        this.#render();
        break;
      case 'arch-remove': {
        // Take an archetype off its class; its record restores what it replaced.
        this.#historyNote = removeArchetype(this.#model, button?.dataset.class, button?.dataset.name);
        this.#render();
        break;
      }
      case 'package-swap': {
        // Give up one of a class's archetype packages for another (packages.js).
        const row = button?.closest('tr');
        const blocks = extensionRuntime.blocks();
        const all = packageBlocks(blocks);
        const pick = (which) => all.find((p) => packageId(p) === row?.querySelector(`select[data-pkg="${which}"]`)?.value) || null;
        const gives = pick('give');
        const takes = pick('take');
        if (!gives || !takes) {
          this.#historyNote = 'Pick a package to give up and a package to take.';
        } else {
          try {
            this.#historyNote = swapPackage(this.#model, { className: button.dataset.class, gives, takes, blocks });
          } catch (err) {
            this.#historyNote = `Could not swap ${takes.name}: ${err.message}`;
          }
        }
        this.#render();
        break;
      }
      case 'prof-toggle':
        this.#model.toggleProficiency(button?.dataset.list, button?.dataset.value);
        this.#render();
        break;
      case 'add-system-column':
        this.#model.addSystemTabColumn(Number(button?.dataset.index));
        this.#render();
        break;
      case 'remove-system-column':
        this.#model.removeSystemTabColumn(Number(button?.dataset.index), Number(button?.dataset.col));
        this.#render();
        break;
      case 'add-template-column':
        this.#model.addTemplateTableColumn(button?.dataset.path);
        this.#render();
        break;
      case 'remove-template-column':
        this.#model.removeTemplateTableColumn(button?.dataset.path, Number(button?.dataset.col));
        this.#render();
        break;
      case 'remove-ability-column':
        this.#model.removeAbilityColumn(button?.dataset.table, Number(button?.dataset.col));
        this.#render();
        break;
      case 'remove-defence-column':
        this.#model.removeDefenceColumn(
          button?.dataset.table,
          button?.dataset.key ? { key: button.dataset.key } : { index: Number(button?.dataset.col) },
        );
        this.#render();
        break;
      case 'add-track':
        this.#model.addProgressionTrack();
        this.#render();
        break;
      case 'remove-track':
        this.#model.removeProgressionTrack(Number(button?.dataset.track));
        this.#render();
        break;
      case 'add-cfnote':
        this.#model.addClassFeatureNote(button?.dataset.class, { name: 'New feature' });
        this.#render();
        return;
      case 'add-cfnote-pack':
        // One, or every one the panel is offering for this class.
        for (const s of button?.dataset.name !== undefined
          ? [{ name: button.dataset.name }] : this.#model.classFeatureNoteSuggestions(button?.dataset.class)) {
          this.#model.addClassFeatureNoteFromPack(button?.dataset.class, s.name);
        }
        this.#render();
        return;
      case 'remove-cfnote':
        this.#model.removeClassFeatureNote(button?.dataset.class, Number(button?.dataset.index));
        this.#render();
        return;
      case 'add-cf-column': {
        const cls = button?.dataset.class;
        const cols = this.#model.data.progression.classFeatures?.[cls]?.columns || [];
        let n = 1;
        while (cols.includes(`Column ${n}`)) n += 1;
        this.#model.addClassFeatureColumn(cls, cols.length ? `Column ${n}` : 'Features');
        this.#render();
        break;
      }
      case 'remove-cf-column':
        this.#model.removeClassFeatureColumn(button?.dataset.class, Number(button?.dataset.col));
        this.#render();
        break;
      // ◂ ▸: one place left or right. `to` counts the list before the move,
      // so one place right is two along.
      case 'move-cf-group':
      case 'move-cf-column': {
        const cls = button?.dataset.class;
        const i = Number(name === 'move-cf-group' ? button?.dataset.index : button?.dataset.col);
        const delta = Number(button?.dataset.delta);
        const to = delta < 0 ? i - 1 : i + 2;
        if (name === 'move-cf-group') this.#model.moveClassFeatureGroup(i, to);
        else this.#model.moveClassFeatureColumn(cls, i, to);
        const focused = this.shadowRoot.activeElement === button;
        this.#render();
        if (focused) {
          this.#focusSideMove(button, (b) => (name === 'move-cf-group'
            ? Number(b.dataset.index) === i + delta
            : b.dataset.class === cls && Number(b.dataset.col) === i + delta));
        }
        break;
      }
      // Deleting a whole feature group takes a second click even now that
      // Ctrl+Z can put it back: it is a column of the player's own writing per
      // level, and twenty levels of it is more than a toast should be the only
      // thing standing between you and losing. The button asks (data-arm).
      case 'remove-cf-group':
        this.#model.removeClassFeatureGroup(button?.dataset.class);
        this.#render();
        break;
      case 'remove-aligned':
        this.#model.removeAligned(Number(button?.dataset.index));
        this.#render();
        break;
      case 'add-aligned-gain':
        this.#model.addAlignedGain(Number(button?.dataset.index));
        this.#render();
        break;
      case 'remove-aligned-gain':
        this.#model.removeAlignedGain(Number(button?.dataset.index), Number(button?.dataset.gain));
        this.#render();
        break;
      case 'add-rule-group':
        this.#model.addClassFeatureRuleGroup(button?.dataset.class, Number(button?.dataset.col));
        this.#render();
        break;
      case 'remove-rule-group':
        this.#model.removeClassFeatureRuleGroup(button?.dataset.class,
          Number(button?.dataset.col), Number(button?.dataset.group));
        this.#render();
        break;
      case 'add-condition': {
        const name = String(this.#view.draft.condition || '').trim();
        if (name) {
          const conds = this.#model.data.conditions || (this.#model.data.conditions = {});
          if (!(name in conds)) conds[name] = 0;
          this.#model.recompute();
        }
        this.#view.draft.condition = '';
        this.#render();
        break;
      }
      case 'add-trait-category': {
        const cat = (this.#view.draft.traitCategory || '').trim();
        if (cat && !this.#model.data.traitCategories.includes(cat)) {
          this.#model.data.traitCategories.push(cat);
          this.#model.recompute();
        }
        this.#view.draft.traitCategory = '';
        this.#render();
        break;
      }
      case 'toggle-gear': {
        const showKey = {
          'equipment.cybertech': 'showAllCybertech',
          'equipment.augments': 'showAllAugments',
        }[button?.dataset.list] || 'showAllGear';
        this.#view[showKey] = !this.#view[showKey];
        this.#render();
        break;
      }
      // Widen or narrow a gear table. Dropping a column that has something
      // written in it still asks twice, because it takes that writing off
      // every row at once -- a scale where being asked is worth more than
      // being able to take it back afterwards.
      case 'gear-col': {
        // A − whose column has something written in it asks twice, through
        // `data-arm` like every other two-click removal; by here it has.
        this.#model.setGearColumns(button?.dataset.list, button?.dataset.kind, Number(button?.dataset.delta) || 0);
        this.#render();
        break;
      }
      case 'take-technique':
        // Same write the dropdown makes; the chooser is just a wider way to
        // read the catalogue before making it.
        this.#model.set('altTraining.technique', button?.dataset.name || '');
        this.#render();
        break;
      case 'reset':
        this.#confirmReset = true;
        this.#render();
        this.shadowRoot.querySelector('[data-reset-word]')?.focus();
        break;
      case 'reset-cancel':
        this.#confirmReset = false;
        this.#render();
        // Back where it came from. Opening the confirm moves focus into it, so
        // closing it owes the reader the other half: without this the render
        // that takes the panel away takes the caret to the document with it,
        // and a keyboard is left at the top of the sheet having pressed a
        // button on the rail. Reset lives in the `⋯` menu, which closed on the
        // way in, so the fallback is the control that menu hangs off.
        (this.shadowRoot.querySelector('[data-action="reset"]')
          ?? this.shadowRoot.querySelector('[data-action="chrome-menu"]'))?.focus();
        break;
      case 'reset-confirm': {
        // The button only exists armed, but check the word anyway -- the DOM
        // is not the gate, the word is.
        const word = this.shadowRoot.querySelector('[data-reset-word]')?.value || '';
        if (word.trim().toUpperCase() !== 'RESET') break;
        this.#confirmReset = false;
        this.resetToSource();
        break;
      }
      default:
        break;
    }
  }
}

if (!customElements.get('character-sheet')) {
  customElements.define('character-sheet', CharacterSheetElement);
}

export default CharacterSheetElement;
