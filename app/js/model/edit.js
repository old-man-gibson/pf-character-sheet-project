/**
 * The generic editing surface: set a path, add/remove/reorder a list item,
 * move a tab.
 *
 * These are the operations the UI's `data-set` and `data-item` controls reach
 * for, so they are deliberately dumb: they touch one place, recompute, and
 * emit. Anything that needs to know what it is editing belongs in the module
 * for that domain instead.
 */

import {
  GAME_SYSTEMS, bonusColumnName, cleanSkillVariant, defenceColumnKey, defenceColumns,
  holdsBonusValue, isCoreDefenceColumn,
} from '../rules.js';
import { emptiesTrialTier } from './campaign.js';
import { DEFAULT_TAB_ORDER, PROFICIENCY_LISTS, blankProficiencies, buildDefaultTabs } from './document.js';
import { normalizeHex } from '../tracker-style.js';
import { emit } from './events.js';
import { lockedFeatList } from './feats.js';
import { subsystems } from './subsystems/registry.js';
import { fillAkashicTemplate } from './subsystems/akashic.js';
import { guileInUse } from './subsystems/guile.js';
import { fillPsionicTemplate, powerLevelFor } from './subsystems/psionics.js';
import { fillVancianTemplate, simpleVancianMeta } from './subsystems/vancian.js';
import { templateClass } from './subsystems/catalogues.js';
import { markUndo, rowLabel } from './undo.js';
import { walletEntry } from './stats/wealth.js';
import { getPath, setPath, skillKey } from './util.js';

const SAVE_BONUS_PATH = /^saves\.(?:fortitude|reflex|will)\.bonuses\.([a-zA-Z0-9_]+)$/;
const AC_BONUS_PATH = /^defenses\.acBonuses\.([a-zA-Z0-9_]+)$/;

/**
 * Keep a non-core save or AC bonus column visible after the player edits one of
 * its cells (including setting a previously filled cell to 0), so an existing
 * sheet's column never vanishes while being edited. Removing it with × clears it.
 */
function keepEditedDefenceColumn(data, path, value) {
  const sm = SAVE_BONUS_PATH.exec(path);
  const am = sm ? null : AC_BONUS_PATH.exec(path);
  if (!sm && !am) return;
  const table = sm ? 'saves' : 'ac';
  const key = (sm || am)[1];
  if (defenceColumnKey(table, key) !== key || isCoreDefenceColumn(table, key)) return;
  const had = table === 'saves'
    ? ['fortitude', 'reflex', 'will'].some((sk) => holdsBonusValue(data.saves?.[sk]?.bonuses?.[key]))
    : holdsBonusValue(data.defenses?.acBonuses?.[key]);
  if (!had && !holdsBonusValue(value)) return;
  const existing = defenceColumns(data, table);
  if (existing.some((col) => defenceColumnKey(table, col) === key)) return;
  const all = data.defenceColumns || (data.defenceColumns = {});
  (Array.isArray(all[table]) ? all[table] : (all[table] = [])).push({ type: bonusColumnName(key) });
}

/**
 * Update any field by path and recompute.
 * Used by every input in the UI, so it is the single write entry point.
 */
export function setValue(model, path, value) {
  if (emptiesTrialTier(model.data, path, value)) return model;
  // Constitution damage and drain take hit points with them: the maximum
  // falls with the modifier, and so does what is left, so the damage already
  // taken stays what it was -- and healing them gives the points back.
  const conHarm = /^abilities\.con\.(damage|drain)$/.test(path) && !!model.data.hp;
  const maxBefore = conHarm ? (void model.hpState, model.hpMax) : 0;
  keepEditedDefenceColumn(model.data, path, value);
  setPath(model.data, path, path === 'wealth.current' ? walletEntry(model.data, value) : value);
  // Picking a simple Vancian slot table fills a blank preparation style to match.
  const vancianSlot = /^vancian\.classes\.(\d+)\.slotType$/.exec(path);
  if (vancianSlot) {
    const block = model.data.vancian?.classes?.[Number(vancianSlot[1])];
    const meta = simpleVancianMeta(value);
    if (block && meta && !String(block.prep || '').trim()) {
      block.prep = meta.spontaneous ? 'spontaneous' : 'prepared';
    }
  }
  model.recompute();
  if (conHarm) {
    const moved = model.hpMax - maxBefore;
    if (moved) {
      model.data.hp.current = (Number(model.data.hp.current) || 0) + moved;
      model.recompute();
    }
  }
  emit(model, { type: 'set', path, value });
  return model;
}

/** Read an array at `path`, creating it if absent. */
export function listAt(model, path) {
  let arr = getPath(model.data, path);
  if (!Array.isArray(arr)) {
    arr = [];
    setPath(model.data, path, arr);
  }
  return arr;
}

/** Append an item to a list section and return it. */
export function listAdd(model, path, item = {}) {
  if (lockedFeatList(model.data, path)) return null;
  const arr = model.list(path);
  arr.push(item);
  model.recompute();
  emit(model, { type: 'list-add', path, item });
  return item;
}

export function listRemove(model, path, index) {
  const arr = model.list(path);
  if (index < 0 || index >= arr.length) return model;
  if (lockedFeatList(model.data, path, index)) return model;
  // The one place thirty `×` buttons pass through, which is why the undo
  // hangs here rather than on each of them.
  markUndo(model, `Removed ${rowLabel(arr[index], path.split('.').pop())}`);
  const [removed] = arr.splice(index, 1);
  model.recompute();
  emit(model, { type: 'list-remove', path, removed });
  return model;
}

/**
 * Tick or untick one proficiency on one of the fixed lists (familiarities,
 * handedness, groups, armor, shields). "None" on the shields list is a
 * statement rather than a kind, so it clears the others and they clear it.
 */
export function toggleProficiency(model, list, value) {
  const fixed = PROFICIENCY_LISTS[list];
  if (!fixed) return model;
  const canon = fixed.find((x) => x.toLowerCase() === String(value || '').toLowerCase());
  if (!canon) return model;
  const p = model.data.identity.proficiencies || (model.data.identity.proficiencies = blankProficiencies());
  const cur = p[list] || (p[list] = []);
  if (cur.includes(canon)) {
    p[list] = cur.filter((x) => x !== canon);
  } else if (list === 'shields' && canon === 'None') {
    p[list] = ['None'];
  } else {
    p[list] = [...cur.filter((x) => !(list === 'shields' && x === 'None')), canon];
  }
  // Keep the fixed list's own order, so the chips read the same way every time.
  p[list].sort((a, b) => fixed.indexOf(a) - fixed.indexOf(b));
  model.recompute();
  emit(model, { type: 'set', path: `identity.proficiencies.${list}`, value: p[list] });
  return model;
}

/** Move an item within a list, for reordering rows. */
export function listMove(model, path, index, delta) {
  const arr = model.list(path);
  const to = index + delta;
  if (index < 0 || index >= arr.length || to < 0 || to >= arr.length) return model;
  const [item] = arr.splice(index, 1);
  arr.splice(to, 0, item);
  model.recompute();
  return model;
}

/** The ways a list of spells or powers can be put in order. */
export const CASTING_SORTS = ['level', 'name'];

/**
 * Put a list of spells or powers in order: by level, then name, or by name
 * alone. A row's level is its `level`, or the number in a spell row's
 * class-and-level cell ("Wiz 3"), with the class before it breaking a tie.
 * A row with no name is a heading the player wrote, or a blank: it stays
 * where it is and the rows between two of them are ordered among themselves.
 * Taken back with Undo. Returns whether anything moved.
 */
export function sortCastingList(model, path, by) {
  const arr = getPath(model.data, path);
  if (!Array.isArray(arr) || !CASTING_SORTS.includes(by)) return false;
  const text = (v) => String(v ?? '').trim();
  const levelOf = (r) => {
    const m = /(-?\d+)\D*$/.exec(text(r?.level) || text(r?.classLevel));
    return m ? Number(m[1]) : -1;
  };
  const classOf = (r) => text(r?.classLevel).replace(/[\s\d]+$/, '').toLowerCase();
  const byName = (a, b) => text(a.name).localeCompare(text(b.name), 'en', { sensitivity: 'base', numeric: true });
  const compare = by === 'name' ? byName
    : (a, b) => levelOf(a) - levelOf(b) || classOf(a).localeCompare(classOf(b)) || byName(a, b);
  const next = [];
  let run = [];
  const flush = () => { next.push(...run.map((r, i) => [r, i]).sort((x, y) => compare(x[0], y[0]) || x[1] - y[1]).map(([r]) => r)); run = []; };
  for (const row of arr) {
    if (row && typeof row === 'object' && text(row.name)) run.push(row);
    else { flush(); next.push(row); }
  }
  flush();
  if (next.every((r, i) => r === arr[i])) return false;
  markUndo(model, `Sorted by ${by}`);
  arr.splice(0, arr.length, ...next);
  model.recompute();
  emit(model, { type: 'list-sort', path, by });
  return true;
}

/**
 * Move an item to a place in its own list, for dragging one row past
 * another. `to` is where the item should land counting the list as it is
 * now, so dropping "after the third" is 3 whether the item came from before
 * it or after; the shift a removal causes is taken off here rather than by
 * every caller.
 */
export function listMoveTo(model, path, from, to) {
  const arr = model.list(path);
  if (from < 0 || from >= arr.length) return model;
  const target = Math.max(0, Math.min(arr.length - 1, to > from ? to - 1 : to));
  if (target === from) return model;
  const [item] = arr.splice(from, 1);
  arr.splice(target, 0, item);
  model.recompute();
  return model;
}

/**
 * Move an item out of one list and into another, for dragging a row from
 * one group's table to a different group's.
 *
 * `to` counts the destination as it is now, the same way `listMoveTo` does.
 * Moving within one list is that method's job and is handed straight to it,
 * so a caller that cannot tell the two apart -- a drop handler reading two
 * paths off the DOM -- does not have to.
 */
export function listMoveInto(model, fromPath, from, toPath, to) {
  if (fromPath === toPath) return model.listMoveTo(fromPath, from, to);
  if (lockedFeatList(model.data, fromPath) || lockedFeatList(model.data, toPath)) return model;
  const src = model.list(fromPath);
  if (from < 0 || from >= src.length) return model;
  const dest = model.list(toPath);
  const [item] = src.splice(from, 1);
  dest.splice(Math.max(0, Math.min(dest.length, to)), 0, item);
  model.recompute();
  return model;
}

/**
 * Edit one field of one item in a list section.
 *
 * Some field names come from spreadsheet headers and can contain dots, so an
 * exact own-property match wins over treating the name as a path.
 */
export function setItem(model, path, index, field, value) {
  const arr = model.list(path);
  if (arr[index] === undefined) {
    // A list drawn with open slots past its end -- a conjured companion's
    // feats, one per odd Hit Die -- grows to the slot written into.
    const blank = Number.isInteger(index) && index >= arr.length ? model.openSlotRow?.(path, index) : null;
    if (!blank) return model;
    while (arr.length <= index) arr.push(blank());
  }
  // A skill is identified by name and variant together, so renaming either
  // has to carry the specialty picks along or they silently detach.
  const renamingSkill = path === 'skills' && (field === 'name' || field === 'spec');
  const oldKey = renamingSkill ? skillKey(arr[index]) : null;
  if (field === 'self') {
    // Lists of plain strings (tradition drawbacks) replace the whole item.
    arr[index] = value;
  } else if (arr[index] === null || typeof arr[index] !== 'object') {
    return model;
  } else if (Object.prototype.hasOwnProperty.call(arr[index], field) || !String(field).includes('.')) {
    arr[index][field] = value;
  } else {
    setPath(arr[index], field, value);
  }
  if (renamingSkill) renameSkill(model, arr[index], oldKey);
  // A casting, manifesting or veilweaving block named as a simple class template takes its rule.
  if (path === 'psionics.classes' && field === 'name') fillPsionicTemplate(arr[index]);
  if (path === 'vancian.classes' && field === 'name') fillVancianTemplate(arr[index]);
  if (path === 'akashic.classes' && field === 'name') fillAkashicTemplate(arr[index]);
  // A Spheres training class block named as a simple class template tracks character level unless pinned.
  if (/^training\.(combat|magic|guile)\.classes$/.test(path) && field === 'name' && templateClass(value)) {
    const empty = (v) => v === null || v === undefined || v === 0 || String(v).trim() === '';
    if (empty(arr[index].classLevelsOverride)) arr[index].classLevelsOverride = 'level';
  }
  // A customized weapons block attached to a template scales off level unless pinned.
  if (path === 'training.combat.customizations' && field === 'className') {
    const empty = (v) => v === null || v === undefined || v === 0 || String(v).trim() === '';
    const isTmpl = Boolean(templateClass(value))
      || (model.data.templates || []).some((t) => String(t?.name || '').trim() === String(value || '').trim());
    if (isTmpl && empty(arr[index].levelOverride)) arr[index].levelOverride = 'level';
  }
  // A power named from the catalogue brings its level for this class, where
  // the row has none yet.
  const manifesting = field === 'name' && /^psionics\.classes\.\d+\.powers$/.test(path)
    ? getPath(model.data, path.slice(0, -'.powers'.length)) : null;
  if (manifesting && !String(arr[index].level ?? '').trim()) {
    const level = powerLevelFor(manifesting.levelClass || manifesting.name, value);
    if (level) arr[index].level = level;
  }
  model.recompute();
  emit(model, { type: 'set-item', path, index, field, value });
  return model;
}

/**
 * Tidy a renamed skill and follow it wherever it was referred to by name.
 *
 * The variant is cleaned first -- a player who typed the whole thing,
 * "Craft (Weapons and Armor)", meant the variant -- and only then do the
 * specialty picks move to the new key.
 */
export function renameSkill(model, skill, oldKey) {
  skill.spec = cleanSkillVariant(skill.name, skill.spec) || null;
  const newKey = skillKey(skill);
  if (newKey === oldKey) return;
  const picks = model.data.specialtySkills || {};
  for (const slot of Object.keys(picks)) {
    if (picks[slot] === oldKey) picks[slot] = newKey;
  }
  const background = model.data.backgroundSkills;
  if (background && typeof background === 'object') {
    for (const slot of Object.keys(background)) {
      if (background[slot] === oldKey) background[slot] = newKey;
    }
  }
}

/** Create a new, empty system tab (a small editable grid). */
export function addSystemTab(model, name = 'New system', rows = 12, cols = 6) {
  const tabs = model.data.sheetTabs || (model.data.sheetTabs = []);
  let n = name;
  let i = 2;
  while (tabs.some((t) => t.name === n)) n = `${name} ${i++}`;
  const tab = {
    name: n,
    hidden: false,
    custom: true,
    rows: Array.from({ length: rows }, () => ({ cells: Array.from({ length: cols }, () => null) })),
  };
  tabs.push(tab);
  model.recompute();
  return tab;
}

/**
 * How many columns a system tab's grid has: its longest row. A tab with no
 * rows yet offers three, the shape its first row will take.
 */
export function systemTabWidth(tab) {
  const rows = tab?.rows || [];
  return rows.length ? Math.max(1, ...rows.map((r) => r.cells?.length || 0)) : 3;
}

/** A spreadsheet's name for a column: A–Z, then AA, AB… */
export function columnLetter(index) {
  let n = index + 1;
  let out = '';
  while (n > 0) {
    out = String.fromCharCode(65 + ((n - 1) % 26)) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

/** Add an empty column at the right of a system tab's grid. */
export function addSystemTabColumn(model, index) {
  const tab = model.data.sheetTabs?.[index];
  if (!tab) return model;
  if (!tab.rows.length) tab.rows.push({ cells: Array.from({ length: systemTabWidth(tab) + 1 }, () => null) });
  else for (const row of tab.rows) (row.cells ||= []).push(null);
  model.recompute();
  emit(model, { type: 'set', path: `sheetTabs.${index}.rows`, value: tab.rows });
  return model;
}

/** Remove a column of a system tab's grid and the cell under it in every row. */
export function removeSystemTabColumn(model, index, col) {
  const tab = model.data.sheetTabs?.[index];
  if (!tab || !(col >= 0) || systemTabWidth(tab) < 2) return model;
  markUndo(model, `Removed column ${columnLetter(col)} of ${rowLabel(tab, 'the tab')}`);
  for (const row of tab.rows) row.cells?.splice(col, 1);
  model.recompute();
  emit(model, { type: 'set', path: `sheetTabs.${index}.rows`, value: tab.rows });
  return model;
}

/** Rename a system tab, carrying its hidden/collapsed prefs along. */
export function renameSystemTab(model, index, name) {
  const tabs = model.data.sheetTabs || [];
  const tab = tabs[index];
  const next = String(name || '').trim();
  if (!tab || !next || next === tab.name || tabs.some((t) => t.name === next)) return model;
  const prefs = model.data.uiPrefs;
  if (prefs?.hiddenTabs && tab.name in prefs.hiddenTabs) {
    prefs.hiddenTabs[next] = prefs.hiddenTabs[tab.name];
    delete prefs.hiddenTabs[tab.name];
  }
  // Its place on the tab bars is keyed by name, so the place follows the name.
  for (const listKey of ['tabOrder', 'sessionTabOrder']) {
    if (Array.isArray(prefs?.[listKey])) {
      prefs[listKey] = prefs[listKey].map((k) => (k === `sys:${tab.name}` ? `sys:${next}` : k));
    }
  }
  // And so do its colour and the player's own name for it, for the same reason.
  for (const mapKey of ['tabColors', 'tabNames']) {
    if (prefs?.[mapKey] && `sys:${tab.name}` in prefs[mapKey]) {
      prefs[mapKey][`sys:${next}`] = prefs[mapKey][`sys:${tab.name}`];
      delete prefs[mapKey][`sys:${tab.name}`];
    }
  }
  tab.name = next;
  model.recompute();
  return model;
}

export function removeSystemTab(model, index) {
  markUndo(model, `Removed ${rowLabel(model.data.sheetTabs?.[index], 'worksheet')}`);
  const tabs = model.data.sheetTabs || [];
  const tab = tabs[index];
  if (!tab) return model;
  tabs.splice(index, 1);
  if (model.data.uiPrefs?.hiddenTabs) delete model.data.uiPrefs.hiddenTabs[tab.name];
  for (const listKey of ['tabOrder', 'sessionTabOrder']) {
    if (Array.isArray(model.data.uiPrefs?.[listKey])) {
      model.data.uiPrefs[listKey] = model.data.uiPrefs[listKey].filter((k) => k !== `sys:${tab.name}`);
    }
  }
  // A colour or a player's name left behind would be inherited by the next
  // tab to take the name.
  if (model.data.uiPrefs?.tabColors) delete model.data.uiPrefs.tabColors[`sys:${tab.name}`];
  if (model.data.uiPrefs?.tabNames) delete model.data.uiPrefs.tabNames[`sys:${tab.name}`];
  model.recompute();
  return model;
}

/** Which view the sheet is in: 'build' (everything) or 'session' (at the table). */
export function viewMode(model) {
  return model.data.uiPrefs?.viewMode === 'session' ? 'session' : 'build';
}

/**
 * Switch views. Each view keeps its own tab bar; entering the session view
 * for the first time seeds its bar from what the character actually uses,
 * so the first look is already the right one.
 */
export function setViewMode(model, mode) {
  const next = mode === 'session' ? 'session' : 'build';
  if (!model.data.uiPrefs) model.data.uiPrefs = {};
  if (next === 'session' && !Array.isArray(model.data.uiPrefs.sessionTabOrder)) {
    model.data.uiPrefs.sessionTabOrder = model.sessionDefaultTabs();
  }
  model.data.uiPrefs.viewMode = next;
  model.recompute();
  emit(model, { type: 'view-mode', mode: next });
  return model;
}

/**
 * Whether a training side is in use: a class named on it, a talent written
 * into its bonus talents, a tradition, a customized weapon (martial), or a
 * blended pool from another side that reaches it -- and for guile, whatever
 * else guileInUse reads. The one answer for the tab bar, the ⚙ manager's
 * badges and the Formulas tab. An empty side the document conjures (every
 * character carries a martial one for its unarmed block) is not in use.
 */
export function trainingSideInUse(model, key) {
  const t = model.data.training || {};
  const side = t[key];
  const named = (x) => !!String(x ?? '').trim();
  const own = !!side && (
    (side.classes || []).some((x) => named(x?.name))
    || (side.bonusTalents || []).some((b) => named(b?.talent) || named(b?.sphere))
    || named(side.tradition?.name) || (side.tradition?.entries || []).some((e) => named(e?.talent))
    || (key === 'combat' && (side.customizations || []).length > 0)
    || (key === 'guile' && guileInUse(side)));
  if (own) return true;
  // A blended pool that reaches a side puts that side in use, though no
  // class of its own sits there.
  const flag = { combat: 'blendedCombat', magic: 'blendedMagic', guile: 'blendedSkill' }[key];
  const from = key === 'guile' ? ['combat', 'magic'] : ['guile', key === 'combat' ? 'magic' : 'combat'];
  return from.some((k) => (t[k]?.classes || []).some((x) => named(x?.name)
    && (x[flag] || (k !== 'guile' && key !== 'guile' && x.blended))));
}

/**
 * Which modelled sub-system tabs already hold this character's data, keyed
 * by tab id -- the single source for the ⚙ manager's "in use"/"empty"
 * badges and for seeding the session bar.
 */
export function systemTabsInUse(model) {
  const out = {};
  for (const s of subsystems()) if (s.inUse) out[s.tab] = s.inUse(model);
  return out;
}

/** The tab ids lit up by the systems marked on the Classes table. */
export function taggedSystemTabs(model) {
  const byId = new Map(GAME_SYSTEMS.map((s) => [s.id, s]));
  const tagged = new Set();
  for (const cls of model.data.classes || []) {
    for (const id of cls?.systems || []) {
      for (const tabId of byId.get(id)?.tabs || []) tagged.add(tabId);
    }
  }
  return tagged;
}

/** Mark or unmark one class as using one sub-system (a GAME_SYSTEMS id). */
export function toggleClassSystem(model, index, systemId) {
  const cls = (model.data.classes || [])[index];
  if (!cls || typeof cls !== 'object') return model;
  if (!Array.isArray(cls.systems)) cls.systems = [];
  const at = cls.systems.indexOf(systemId);
  if (at >= 0) cls.systems.splice(at, 1);
  else cls.systems.push(systemId);
  model.recompute();
  emit(model, { type: 'class-system', index, systemId, on: at < 0 });
  return model;
}

/**
 * The session bar a character starts from: the tabs that come up at the
 * table, plus every sub-system that is in use or marked on a class. The
 * heavy build machinery -- Stats, Progression, the worksheets -- waits in
 * the ⚙ manager, where it can always be pulled back on.
 */
export function sessionDefaultTabs(model) {
  const inUse = model.systemTabsInUse();
  const tagged = model.taggedSystemTabs();
  const systems = Object.keys(inUse).filter((id) => inUse[id] || tagged.has(id));
  const head = model.data.monster ? ['statblock'] : [];   // a monster's block leads (monster/)
  return [...head, 'overview', 'skills', ...systems, 'features', 'altTraining', 'trackers', 'gear', 'lore'];
}

/** The keys on the active view's tab bar, in order (a copy). */
export function tabOrder(model) {
  const prefs = model.data.uiPrefs || {};
  if (model.viewMode() === 'session') {
    return [...(prefs.sessionTabOrder || model.sessionDefaultTabs())];
  }
  return [...(prefs.tabOrder || DEFAULT_TAB_ORDER)];
}

/** Replace the active view's tab bar wholesale; keys are de-duplicated, order kept. */
export function setTabOrder(model, keys) {
  const listKey = model.viewMode() === 'session' ? 'sessionTabOrder' : 'tabOrder';
  model.data.uiPrefs[listKey] = [...new Set(keys.map(String))];
  model.recompute();
  return model;
}

/**
 * Put the active view's bar back to its default.
 *
 * `buildDefaultTabs` rather than the bare nine, so Reset gives back exactly
 * the bar an import would have produced -- including this character's
 * sub-systems. Resetting to something thinner than what you started with is
 * not what the button says.
 */
export function resetTabOrder(model) {
  return model.setTabOrder(model.viewMode() === 'session'
    ? model.sessionDefaultTabs() : buildDefaultTabs(model));
}

/** The colour on one tab, or null where it wears the theme's own. */
export function tabColor(model, key) {
  return normalizeHex(model.data.uiPrefs?.tabColors?.[key]) || null;
}

/** Colour one tab; a blank or unreadable hex clears it back to the theme. */
export function setTabColor(model, key, hex) {
  const prefs = model.data.uiPrefs || (model.data.uiPrefs = {});
  if (!prefs.tabColors || typeof prefs.tabColors !== 'object') prefs.tabColors = {};
  const clean = normalizeHex(hex);
  if (clean) prefs.tabColors[key] = clean;
  else delete prefs.tabColors[key];
  model.recompute();
  return model;
}

/**
 * What the player calls one tab, or null where it keeps its own name.
 *
 * A rename is the player's label, not the tab's identity: everything else --
 * the order lists, the colours, the panel switch, the formula scope -- keys
 * on the id, so calling Trackers "Ki & Grudges" breaks nothing. The GM's
 * inspector view reads the sheet by the original names on purpose, which is
 * why both spellings are always kept.
 */
export function tabName(model, key) {
  const v = model.data.uiPrefs?.tabNames?.[key];
  const s = String(v ?? '').trim();
  return s || null;
}

/** Rename one tab for the player's own view; blank gives its name back. */
export function setTabName(model, key, name) {
  const prefs = model.data.uiPrefs || (model.data.uiPrefs = {});
  if (!prefs.tabNames || typeof prefs.tabNames !== 'object') prefs.tabNames = {};
  const clean = String(name ?? '').trim();
  if (clean) prefs.tabNames[key] = clean;
  else delete prefs.tabNames[key];
  model.recompute();
  return model;
}

/** Put a tab on the bar (at the end, or at `at`) -- a no-op if it is already there. */
export function showTab(model, key, at) {
  const order = model.tabOrder();
  if (order.includes(key)) return model;
  if (at === undefined || at < 0 || at > order.length) order.push(key);
  else order.splice(at, 0, key);
  return model.setTabOrder(order);
}

/** Take a tab off the bar; it waits in the manager with its data intact. */
export function hideTab(model, key) {
  return model.setTabOrder(model.tabOrder().filter((k) => k !== key));
}

/** Move a tab on the bar to sit before the tab at `to` (or at the end). */
export function moveTab(model, key, to) {
  const order = model.tabOrder();
  const from = order.indexOf(key);
  if (from < 0) return model;
  order.splice(from, 1);
  const target = Math.max(0, Math.min(order.length, to > from ? to - 1 : to));
  order.splice(target, 0, key);
  return model.setTabOrder(order);
}
